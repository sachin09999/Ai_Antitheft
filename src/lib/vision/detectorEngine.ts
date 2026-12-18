import {
  FaceDetector,
  FilesetResolver,
  ObjectDetector,
} from "@mediapipe/tasks-vision";
import type {
  DetectedFace,
  DetectedObject,
  ModelProfile,
  NormalizedBBox,
  RestrictedZone,
} from "@/types/security";
import {
  classifyLabel,
  evaluateObjectThreat,
  isBboxInZone,
} from "./threatClassifier";

export interface DetectionFrameResult {
  objects: DetectedObject[];
  faces: DetectedFace[];
  latencyMs: number;
}

const MODEL_PATHS: Record<ModelProfile, string> = {
  precision: "/models/efficientdet_lite2.tflite",
  turbo: "/models/efficientdet_lite0.tflite",
};

const FACE_MODEL_PATH = "/models/blaze_face_short_range.tflite";
const WASM_PATH = "/wasm";

/**
 * Dual-model MediaPipe Vision engine (ObjectDetector + BlazeFace FaceDetector).
 * Loads locally bundled WASM and TFLite models with automatic GPU -> CPU fallback.
 */
export class VisionDetectorEngine {
  private objectDetector: ObjectDetector | null = null;
  private faceDetector: FaceDetector | null = null;
  private delegate: "GPU" | "CPU" = "GPU";
  private profile: ModelProfile = "precision";
  private scoreThreshold = 0.42;
  private initialized = false;
  private initPromise: Promise<void> | null = null;

  public getDelegate(): "GPU" | "CPU" {
    return this.delegate;
  }

  public getProfile(): ModelProfile {
    return this.profile;
  }

  public isReady(): boolean {
    return this.initialized;
  }

  public async init(
    profile: ModelProfile = "precision",
    scoreThreshold = 0.42
  ): Promise<void> {
    if (this.initPromise) {
      return this.initPromise;
    }

    this.profile = profile;
    this.scoreThreshold = scoreThreshold;

    this.initPromise = this.loadModels(profile, scoreThreshold).finally(() => {
      this.initPromise = null;
    });

    return this.initPromise;
  }

  private async loadModels(
    profile: ModelProfile,
    scoreThreshold: number
  ): Promise<void> {
    const vision = await FilesetResolver.forVisionTasks(WASM_PATH);

    const tryLoad = async (delegate: "GPU" | "CPU") => {
      const [objDet, faceDet] = await Promise.all([
        ObjectDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: MODEL_PATHS[profile],
            delegate,
          },
          runningMode: "VIDEO",
          scoreThreshold,
          maxResults: 20,
        }),
        FaceDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: FACE_MODEL_PATH,
            delegate,
          },
          runningMode: "VIDEO",
          minDetectionConfidence: 0.55,
        }),
      ]);
      return { objDet, faceDet };
    };

    this.dispose();

    const supportsWebGL2 =
      typeof document !== "undefined" &&
      Boolean(document.createElement("canvas").getContext("webgl2"));

    if (supportsWebGL2) {
      try {
        const { objDet, faceDet } = await tryLoad("GPU");
        this.objectDetector = objDet;
        this.faceDetector = faceDet;
        this.delegate = "GPU";
        this.initialized = true;
        return;
      } catch {
        // Fallback to CPU delegate below
      }
    }

    const { objDet, faceDet } = await tryLoad("CPU");
    this.objectDetector = objDet;
    this.faceDetector = faceDet;
    this.delegate = "CPU";
    this.initialized = true;
  }

  public async setProfile(profile: ModelProfile): Promise<void> {
    if (profile === this.profile && this.initialized) return;
    this.initialized = false;
    await this.init(profile, this.scoreThreshold);
  }

  public async setScoreThreshold(threshold: number): Promise<void> {
    this.scoreThreshold = threshold;
    if (this.objectDetector) {
      await this.objectDetector.setOptions({ scoreThreshold: threshold });
    }
  }

  /**
   * Runs synchronized object + face detection on a video or canvas frame.
   */
  public detectFrame(
    source: HTMLVideoElement | HTMLCanvasElement,
    timestampMs: number,
    sourceWidth: number,
    sourceHeight: number,
    zones: RestrictedZone[],
    isArmed: boolean
  ): DetectionFrameResult {
    if (
      !this.initialized ||
      !this.objectDetector ||
      !this.faceDetector ||
      sourceWidth <= 0 ||
      sourceHeight <= 0
    ) {
      return { objects: [], faces: [], latencyMs: 0 };
    }

    const t0 = performance.now();

    const objResult = this.objectDetector.detectForVideo(source, timestampMs);
    const faceResult = this.faceDetector.detectForVideo(source, timestampMs);

    const objects: DetectedObject[] = (objResult.detections ?? []).map(
      (det, idx) => {
        const topCat = det.categories?.[0];
        const rawLabel = topCat?.categoryName ?? "unknown";
        const confidence = topCat?.score ?? 0;
        const box = det.boundingBox;

        const bbox: NormalizedBBox = box
          ? {
              x: Math.max(0, Math.min(1, box.originX / sourceWidth)),
              y: Math.max(0, Math.min(1, box.originY / sourceHeight)),
              width: Math.max(0, Math.min(1, box.width / sourceWidth)),
              height: Math.max(0, Math.min(1, box.height / sourceHeight)),
            }
          : { x: 0, y: 0, width: 0, height: 0 };

        const category = classifyLabel(rawLabel);
        const inRestrictedZone = zones.some((z) => isBboxInZone(bbox, z));
        const threatLevel = evaluateObjectThreat(
          category,
          inRestrictedZone,
          isArmed
        );

        return {
          id: `obj-${idx}-${rawLabel}`,
          label: rawLabel,
          category,
          confidence,
          bbox,
          inRestrictedZone,
          threatLevel,
        };
      }
    );

    const faces: DetectedFace[] = (faceResult.detections ?? []).map(
      (det, idx) => {
        const box = det.boundingBox;
        const confidence = det.categories?.[0]?.score ?? 0.85;

        const bbox: NormalizedBBox = box
          ? {
              x: Math.max(0, Math.min(1, box.originX / sourceWidth)),
              y: Math.max(0, Math.min(1, box.originY / sourceHeight)),
              width: Math.max(0, Math.min(1, box.width / sourceWidth)),
              height: Math.max(0, Math.min(1, box.height / sourceHeight)),
            }
          : { x: 0, y: 0, width: 0, height: 0 };

        const keypoints = (det.keypoints ?? []).map((kp) => ({
          x: kp.x,
          y: kp.y,
          label: kp.label,
        }));

        return {
          id: `face-${idx}`,
          bbox,
          confidence,
          keypoints,
        };
      }
    );

    const latencyMs = Math.round(performance.now() - t0);
    return { objects, faces, latencyMs };
  }

  public dispose(): void {
    this.objectDetector?.close();
    this.faceDetector?.close();
    this.objectDetector = null;
    this.faceDetector = null;
    this.initialized = false;
  }
}

