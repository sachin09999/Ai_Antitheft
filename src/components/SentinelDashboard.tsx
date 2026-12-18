"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  Video,
  Upload,
  Radio,
  SquareDashedMousePointer,
  Trash2,
  Maximize2,
  Aperture,
  Play,
  Pause,
  X,
  Download,
  AlertCircle,
  Loader2,
} from "lucide-react";
import { VisionDetectorEngine } from "@/lib/vision/detectorEngine";
import {
  captureCompositeSnapshot,
  cropFaceDataUrl,
  renderDetectionOverlay,
} from "@/lib/vision/canvasRenderer";
import { computeIoU, computeOverallThreat } from "@/lib/vision/threatClassifier";
import {
  playFaceCaptureChime,
  playIntrusionAlert,
  playWeaponAlert,
} from "@/lib/audio/alertSound";
import { TopCommandBar } from "./TopCommandBar";
import { RightIntelPanel } from "./RightIntelPanel";
import type {
  CameraSource,
  CapturedFace,
  DetectedObject,
  ModelProfile,
  NormalizedBBox,
  RestrictedZone,
  SecurityEvent,
  TelemetryStats,
  ThreatLevel,
} from "@/types/security";

interface FaceTrackRecord {
  bbox: NormalizedBBox;
  capturedAtMs: number;
}

export function SentinelDashboard() {
  const engineRef = useRef<VisionDetectorEngine | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const simCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  // Cooldown trackers
  const recentFacesRef = useRef<FaceTrackRecord[]>([]);
  const lastWeaponAlertRef = useRef<number>(0);
  const lastIntrusionAlertRef = useRef<number>(0);
  const lastTimestampRef = useRef<number>(-1);
  const fpsFramesRef = useRef<{ count: number; lastReset: number }>({
    count: 0,
    lastReset: 0,
  });

  // UI & System state
  const [modelReady, setModelReady] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);
  const [modelProfile, setModelProfile] = useState<ModelProfile>("precision");
  const [confidence, setConfidence] = useState<number>(0.42);
  const [isArmed, setIsArmed] = useState<boolean>(true);
  const [audioEnabled, setAudioEnabled] = useState<boolean>(true);
  const [delegate, setDelegate] = useState<"GPU" | "CPU">("GPU");

  // Source state
  const [sourceType, setSourceType] = useState<CameraSource>("webcam");
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>("");
  const [resolution, setResolution] = useState<"720p" | "1080p">("720p");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [streamUrl, setStreamUrl] = useState<string>("");
  const [videoFileUrl, setVideoFileUrl] = useState<string | null>(null);

  // Detection & Telemetry state
  const [activeObjects, setActiveObjects] = useState<DetectedObject[]>([]);
  const [threatLevel, setThreatLevel] = useState<ThreatLevel>("INFO");
  const [telemetry, setTelemetry] = useState<TelemetryStats>({
    fps: 0,
    latencyMs: 0,
    activeObjects: 0,
    activeWeapons: 0,
    activePersons: 0,
    activeFaces: 0,
    delegate: "GPU",
    modelProfile: "precision",
  });

  // Zones & Drawing
  const [zones, setZones] = useState<RestrictedZone[]>([]);
  const [isDrawingZone, setIsDrawingZone] = useState<boolean>(false);
  const [draftZone, setDraftZone] = useState<NormalizedBBox | null>(null);
  const drawStartRef = useRef<{ x: number; y: number } | null>(null);

  // Persistence & Intel
  const [capturedFaces, setCapturedFaces] = useState<CapturedFace[]>([]);
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [zoneBreachCount, setZoneBreachCount] = useState<number>(0);

  // Modal state
  const [inspectedMedia, setInspectedMedia] = useState<{
    url: string;
    title: string;
    subtitle: string;
  } | null>(null);

  // Refs for latest state inside RAF loop
  const zonesRef = useRef(zones);
  zonesRef.current = zones;
  const isArmedRef = useRef(isArmed);
  isArmedRef.current = isArmed;
  const audioEnabledRef = useRef(audioEnabled);
  audioEnabledRef.current = audioEnabled;
  const draftZoneRef = useRef(draftZone);
  draftZoneRef.current = draftZone;

  const persistItem = useCallback(
    (payload: { event?: SecurityEvent; face?: CapturedFace }) => {
      void fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }).catch(() => {});
    },
    []
  );

  // Load persisted history on mount
  useEffect(() => {
    void fetch("/api/events")
      .then((res) => res.json())
      .then((data: { events?: SecurityEvent[]; faces?: CapturedFace[] }) => {
        if (Array.isArray(data.events)) setEvents(data.events);
        if (Array.isArray(data.faces)) setCapturedFaces(data.faces);
      })
      .catch(() => {});
  }, []);

  // Initialize Vision Engine
  useEffect(() => {
    const engine = new VisionDetectorEngine();
    engineRef.current = engine;

    engine
      .init("precision", 0.42)
      .then(() => {
        setModelReady(true);
        setDelegate(engine.getDelegate());
      })
      .catch((err: unknown) => {
        setModelError(
          err instanceof Error ? err.message : "Failed to load AI models"
        );
      });

    return () => {
      engine.dispose();
    };
  }, []);

  // Enumerate cameras
  const refreshCameras = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((d) => d.kind === "videoinput");
      setCameras(videoInputs);
      if (videoInputs.length > 0 && !selectedCameraId) {
        setSelectedCameraId(videoInputs[0].deviceId);
      }
    } catch {
      // Ignore enumeration errors before permission
    }
  }, [selectedCameraId]);

  const stopMediaStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsStreaming(false);
  }, []);

  const startWebcam = useCallback(async () => {
    stopMediaStream();
    setCameraError(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        "Camera API unavailable in this browser context (requires HTTPS or localhost)."
      );
      return;
    }

    try {
      const constraints: MediaStreamConstraints = {
        video: {
          deviceId: selectedCameraId ? { exact: selectedCameraId } : undefined,
          width: { ideal: resolution === "1080p" ? 1920 : 1280 },
          height: { ideal: resolution === "1080p" ? 1080 : 720 },
          facingMode: selectedCameraId ? undefined : "environment",
        },
        audio: false,
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setIsStreaming(true);
      await refreshCameras();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Unable to access camera. Check permissions or try Video Upload / Simulation.";
      setCameraError(msg);
      setIsStreaming(false);
    }
  }, [resolution, selectedCameraId, stopMediaStream, refreshCameras]);

  // Start webcam automatically when sourceType === 'webcam'
  useEffect(() => {
    if (sourceType === "webcam") {
      void startWebcam();
    } else if (sourceType === "simulation") {
      stopMediaStream();
      setCameraError(null);
      setIsStreaming(true);
    } else {
      stopMediaStream();
    }

    return () => {
      if (sourceType === "webcam") {
        stopMediaStream();
      }
    };
  }, [sourceType, startWebcam, stopMediaStream]);

  // Handle model profile change
  const handleProfileChange = async (profile: ModelProfile) => {
    setModelProfile(profile);
    if (!engineRef.current) return;
    setModelReady(false);
    try {
      await engineRef.current.setProfile(profile);
      setDelegate(engineRef.current.getDelegate());
      setModelReady(true);
    } catch (err: unknown) {
      setModelError(
        err instanceof Error ? err.message : "Failed to switch AI profile"
      );
    }
  };

  // Handle confidence threshold change
  const handleConfidenceChange = async (val: number) => {
    setConfidence(val);
    if (engineRef.current) {
      await engineRef.current.setScoreThreshold(val);
    }
  };

  // Handle video file upload
  const handleVideoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (videoFileUrl) URL.revokeObjectURL(videoFileUrl);
    const url = URL.createObjectURL(file);
    setVideoFileUrl(url);
    setSourceType("video");
    setCameraError(null);
    setTimeout(() => {
      if (videoRef.current) {
        videoRef.current.srcObject = null;
        videoRef.current.src = url;
        videoRef.current.loop = true;
        void videoRef.current.play();
        setIsStreaming(true);
      }
    }, 50);
  };

  // Handle stream URL connect
  const handleConnectStream = (e: React.FormEvent) => {
    e.preventDefault();
    if (!streamUrl.trim()) return;
    setCameraError(null);
    if (videoRef.current) {
      videoRef.current.srcObject = null;
      videoRef.current.crossOrigin = "anonymous";
      videoRef.current.src = streamUrl.trim();
      videoRef.current
        .play()
        .then(() => setIsStreaming(true))
        .catch(() => {
          setCameraError(
            "Unable to play stream URL. Ensure it supports CORS and browser video playback (MP4/WebM/HLS)."
          );
        });
    }
  };

  // Draw simulation canvas frame
  const drawSimulationFrame = useCallback(
    (canvas: HTMLCanvasElement, timeMs: number) => {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;

      // Dark surveillance corridor backdrop
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, "#0b1120");
      grad.addColorStop(1, "#020617");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Perspective floor grid
      ctx.strokeStyle = "rgba(56, 189, 248, 0.14)";
      ctx.lineWidth = 1;
      for (let i = 0; i <= 12; i++) {
        const x = (w / 12) * i;
        ctx.beginPath();
        ctx.moveTo(w * 0.5 + (x - w * 0.5) * 0.35, h * 0.42);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let j = 0; j < 7; j++) {
        const y = h * 0.45 + Math.pow(j / 6, 1.5) * (h * 0.55);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Radar sweep
      const sweepX = ((timeMs * 0.15) % (w + 200)) - 100;
      const sweepGrad = ctx.createLinearGradient(sweepX - 80, 0, sweepX + 20, 0);
      sweepGrad.addColorStop(0, "rgba(16, 185, 129, 0)");
      sweepGrad.addColorStop(1, "rgba(16, 185, 129, 0.12)");
      ctx.fillStyle = sweepGrad;
      ctx.fillRect(sweepX - 80, 0, 100, h);

      ctx.fillStyle = "rgba(148, 163, 184, 0.65)";
      ctx.font = "600 14px ui-monospace, monospace";
      ctx.fillText(
        "SIMULATED CCTV FEED // SWITCH TO WEBCAM OR UPLOAD VIDEO FOR LIVE NEURAL DETECTION",
        24,
        36
      );
      ctx.fillText(
        `UTC ${new Date().toISOString().replace("T", " ").slice(0, 19)}`,
        24,
        h - 24
      );
    },
    []
  );

  // Main real-time detection loop
  useEffect(() => {
    let active = true;

    const loop = (now: number) => {
      if (!active) return;

      const overlay = overlayCanvasRef.current;
      const engine = engineRef.current;
      const video = videoRef.current;
      const simCanvas = simCanvasRef.current;

      let sourceEl: HTMLVideoElement | HTMLCanvasElement | null = null;
      let srcW = 0;
      let srcH = 0;

      if (sourceType === "simulation" && simCanvas) {
        if (simCanvas.width !== 1280) {
          simCanvas.width = 1280;
          simCanvas.height = 720;
        }
        drawSimulationFrame(simCanvas, now);
        sourceEl = simCanvas;
        srcW = simCanvas.width;
        srcH = simCanvas.height;
      } else if (
        video &&
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        video.videoHeight > 0
      ) {
        sourceEl = video;
        srcW = video.videoWidth;
        srcH = video.videoHeight;
      }

      if (overlay && sourceEl && srcW > 0 && srcH > 0) {
        if (overlay.width !== srcW || overlay.height !== srcH) {
          overlay.width = srcW;
          overlay.height = srcH;
        }
        const octx = overlay.getContext("2d");

        if (octx && engine?.isReady()) {
          // Ensure strictly increasing timestamp for MediaPipe VIDEO mode
          const ts =
            now > lastTimestampRef.current
              ? now
              : lastTimestampRef.current + 1;
          lastTimestampRef.current = ts;

          const result = engine.detectFrame(
            sourceEl,
            ts,
            srcW,
            srcH,
            zonesRef.current,
            isArmedRef.current
          );

          renderDetectionOverlay(
            octx,
            srcW,
            srcH,
            result.objects,
            result.faces,
            zonesRef.current,
            draftZoneRef.current,
            now * 0.006
          );

          const frameThreat = computeOverallThreat(
            result.objects,
            isArmedRef.current
          );
          setActiveObjects(result.objects);
          setThreatLevel(frameThreat);

          // FPS calculation
          fpsFramesRef.current.count += 1;
          if (now - fpsFramesRef.current.lastReset >= 500) {
            const elapsed = (now - fpsFramesRef.current.lastReset) / 1000;
            const currentFps = Math.round(fpsFramesRef.current.count / elapsed);
            fpsFramesRef.current.count = 0;
            fpsFramesRef.current.lastReset = now;

            setTelemetry({
              fps: currentFps,
              latencyMs: result.latencyMs,
              activeObjects: result.objects.length,
              activeWeapons: result.objects.filter(
                (o) => o.category === "weapon"
              ).length,
              activePersons: result.objects.filter(
                (o) => o.category === "person"
              ).length,
              activeFaces: result.faces.length,
              delegate: engine.getDelegate(),
              modelProfile: engine.getProfile(),
            });
          }

          // Automated Biometric Face Capture (with spatial+temporal dedup)
          if (result.faces.length > 0) {
            const nowMs = Date.now();
            recentFacesRef.current = recentFacesRef.current.filter(
              (r) => nowMs - r.capturedAtMs < 3800
            );

            for (const face of result.faces) {
              const alreadyCaptured = recentFacesRef.current.some(
                (r) => computeIoU(r.bbox, face.bbox) > 0.32
              );
              if (!alreadyCaptured) {
                const cropUrl = cropFaceDataUrl(
                  sourceEl,
                  srcW,
                  srcH,
                  face.bbox
                );
                if (cropUrl) {
                  recentFacesRef.current.push({
                    bbox: face.bbox,
                    capturedAtMs: nowMs,
                  });

                  const inZone = zonesRef.current.some((z) => {
                    const cx = face.bbox.x + face.bbox.width / 2;
                    const cy = face.bbox.y + face.bbox.height / 2;
                    return (
                      z.active &&
                      cx >= z.bbox.x &&
                      cx <= z.bbox.x + z.bbox.width &&
                      cy >= z.bbox.y &&
                      cy <= z.bbox.y + z.bbox.height
                    );
                  });

                  const newFace: CapturedFace = {
                    id: `face-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
                    capturedAt: new Date(nowMs).toISOString(),
                    confidence: face.confidence,
                    dataUrl: cropUrl,
                    threatLevel:
                      frameThreat === "CRITICAL"
                        ? "CRITICAL"
                        : inZone && isArmedRef.current
                          ? "HIGH"
                          : "LOW",
                    context:
                      frameThreat === "CRITICAL"
                        ? "Weapon Alert Context"
                        : inZone
                          ? "Restricted Zone Entry"
                          : "Live Stream Capture",
                    inRestrictedZone: inZone,
                  };

                  setCapturedFaces((prev) => [newFace, ...prev].slice(0, 80));
                  persistItem({ face: newFace });

                  if (audioEnabledRef.current && frameThreat === "INFO") {
                    playFaceCaptureChime();
                  }
                }
              }
            }
          }

          // Weapon Alert Trigger
          const weapons = result.objects.filter((o) => o.category === "weapon");
          if (weapons.length > 0 && Date.now() - lastWeaponAlertRef.current > 4000) {
            lastWeaponAlertRef.current = Date.now();
            const topWeapon = weapons[0];
            const snap = captureCompositeSnapshot(sourceEl, overlay, srcW, srcH);

            const ev: SecurityEvent = {
              id: `ev-${Date.now()}`,
              timestamp: new Date().toISOString(),
              type: "WEAPON_DETECTED",
              severity: "CRITICAL",
              title: `Weapon Detected: ${topWeapon.label.toUpperCase()}`,
              description: `High-priority threat (${Math.round(
                topWeapon.confidence * 100
              )}% confidence) detected in live feed.`,
              confidence: topWeapon.confidence,
              snapshotUrl: snap ?? undefined,
              label: topWeapon.label,
            };

            setEvents((prev) => [ev, ...prev].slice(0, 150));
            persistItem({ event: ev });
            if (audioEnabledRef.current) playWeaponAlert();
          }

          // Restricted Zone Intrusion Trigger
          const intruders = result.objects.filter(
            (o) => o.category === "person" && o.inRestrictedZone
          );
          if (
            isArmedRef.current &&
            intruders.length > 0 &&
            Date.now() - lastIntrusionAlertRef.current > 4500
          ) {
            lastIntrusionAlertRef.current = Date.now();
            const snap = captureCompositeSnapshot(sourceEl, overlay, srcW, srcH);

            const ev: SecurityEvent = {
              id: `ev-${Date.now()}-zone`,
              timestamp: new Date().toISOString(),
              type: "INTRUSION_ZONE",
              severity: "HIGH",
              title: "Restricted Zone Breach",
              description: `${intruders.length} person(s) entered an armed perimeter zone.`,
              confidence: intruders[0].confidence,
              snapshotUrl: snap ?? undefined,
            };

            setZoneBreachCount((c) => c + 1);
            setEvents((prev) => [ev, ...prev].slice(0, 150));
            persistItem({ event: ev });
            if (audioEnabledRef.current) playIntrusionAlert();
          }
        }
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      active = false;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [sourceType, drawSimulationFrame, persistItem]);

  // Zone Drawing Handlers
  const getNormalizedCoords = (
    e: React.MouseEvent<HTMLCanvasElement>
  ): { x: number; y: number } | null => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawingZone) return;
    const pt = getNormalizedCoords(e);
    if (!pt) return;
    drawStartRef.current = pt;
    setDraftZone({ x: pt.x, y: pt.y, width: 0, height: 0 });
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawingZone || !drawStartRef.current) return;
    const pt = getNormalizedCoords(e);
    if (!pt) return;
    const start = drawStartRef.current;
    setDraftZone({
      x: Math.min(start.x, pt.x),
      y: Math.min(start.y, pt.y),
      width: Math.abs(pt.x - start.x),
      height: Math.abs(pt.y - start.y),
    });
  };

  const handleCanvasMouseUp = () => {
    if (!isDrawingZone || !draftZone) return;
    if (draftZone.width > 0.04 && draftZone.height > 0.04) {
      const newZone: RestrictedZone = {
        id: `zone-${Date.now()}`,
        name: `ZONE-${zones.length + 1}`,
        bbox: draftZone,
        active: true,
      };
      setZones((prev) => [...prev, newZone]);
    }
    drawStartRef.current = null;
    setDraftZone(null);
    setIsDrawingZone(false);
  };

  const handleManualSnapshot = () => {
    const overlay = overlayCanvasRef.current;
    const sourceEl =
      sourceType === "simulation" ? simCanvasRef.current : videoRef.current;
    if (!overlay || !sourceEl) return;

    const snap = captureCompositeSnapshot(
      sourceEl,
      overlay,
      overlay.width,
      overlay.height
    );
    if (!snap) return;

    const ev: SecurityEvent = {
      id: `snap-${Date.now()}`,
      timestamp: new Date().toISOString(),
      type: "PERSON_DETECTED",
      severity: "INFO",
      title: "Manual Evidence Snapshot",
      description: `Captured operator snapshot (${activeObjects.length} objects in frame).`,
      confidence: 1,
      snapshotUrl: snap,
    };
    setEvents((prev) => [ev, ...prev].slice(0, 150));
    persistItem({ event: ev });
  };

  const handleClearHistory = async () => {
    setEvents([]);
    setCapturedFaces([]);
    setZoneBreachCount(0);
    await fetch("/api/events", { method: "DELETE" }).catch(() => {});
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      void containerRef.current.requestFullscreen();
    } else {
      void document.exitFullscreen();
    }
  };

  return (
    <div className="tactical-grid flex min-h-screen flex-col">
      <TopCommandBar
        isArmed={isArmed}
        onToggleArmed={() => setIsArmed((a) => !a)}
        threatLevel={threatLevel}
        modelProfile={modelProfile}
        onChangeProfile={handleProfileChange}
        confidence={confidence}
        onChangeConfidence={handleConfidenceChange}
        audioEnabled={audioEnabled}
        onToggleAudio={() => setAudioEnabled((a) => !a)}
        onClearHistory={handleClearHistory}
        modelReady={modelReady}
        delegate={delegate}
      />

      <main className="mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 gap-5 p-4 lg:grid-cols-12 lg:p-6">
        {/* Left/Center Camera Viewport (8 cols) */}
        <section className="flex flex-col gap-3.5 lg:col-span-8">
          {/* Source & Camera Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-800/90 bg-slate-900/60 p-2.5 backdrop-blur-xl">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSourceType("webcam")}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  sourceType === "webcam"
                    ? "bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/40"
                    : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                }`}
              >
                <Camera className="h-3.5 w-3.5" />
                Live Webcam
              </button>

              <label
                className={`flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  sourceType === "video"
                    ? "bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/40"
                    : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                Upload Video
                <input
                  type="file"
                  accept="video/*"
                  onChange={handleVideoUpload}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={() => setSourceType("stream")}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  sourceType === "stream"
                    ? "bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/40"
                    : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                }`}
              >
                <Video className="h-3.5 w-3.5" />
                Stream URL
              </button>

              <button
                type="button"
                onClick={() => setSourceType("simulation")}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  sourceType === "simulation"
                    ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                    : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                }`}
              >
                <Radio className="h-3.5 w-3.5" />
                Simulation
              </button>
            </div>

            {/* Camera Device & Resolution */}
            {sourceType === "webcam" && (
              <div className="flex items-center gap-2">
                {cameras.length > 0 && (
                  <select
                    value={selectedCameraId}
                    onChange={(e) => setSelectedCameraId(e.target.value)}
                    className="max-w-[170px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-200 outline-none focus:border-cyan-500"
                  >
                    {cameras.map((cam, i) => (
                      <option key={cam.deviceId} value={cam.deviceId}>
                        {cam.label || `Camera ${i + 1}`}
                      </option>
                    ))}
                  </select>
                )}
                <select
                  value={resolution}
                  onChange={(e) =>
                    setResolution(e.target.value as "720p" | "1080p")
                  }
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-200 outline-none focus:border-cyan-500"
                >
                  <option value="720p">720p</option>
                  <option value="1080p">1080p</option>
                </select>
              </div>
            )}
          </div>

          {/* Stream URL input bar */}
          {sourceType === "stream" && (
            <form
              onSubmit={handleConnectStream}
              className="flex gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-2"
            >
              <input
                type="url"
                value={streamUrl}
                onChange={(e) => setStreamUrl(e.target.value)}
                placeholder="https://example.com/security-feed.mp4"
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-lg bg-cyan-500 px-4 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400"
              >
                Connect
              </button>
            </form>
          )}

          {/* Live Video & Overlay Canvas Container */}
          <div
            ref={containerRef}
            className="relative aspect-video w-full overflow-hidden rounded-2xl border border-slate-800/90 bg-slate-950 shadow-2xl"
          >
            {/* Video Element */}
            <video
              ref={videoRef}
              playsInline
              muted
              className={`h-full w-full object-contain ${
                sourceType === "simulation" ? "hidden" : "block"
              }`}
            />

            {/* Simulation Canvas */}
            <canvas
              ref={simCanvasRef}
              className={`h-full w-full object-contain ${
                sourceType === "simulation" ? "block" : "hidden"
              }`}
            />

            {/* Detection & Zone Overlay Canvas */}
            <canvas
              ref={overlayCanvasRef}
              onMouseDown={handleCanvasMouseDown}
              onMouseMove={handleCanvasMouseMove}
              onMouseUp={handleCanvasMouseUp}
              className={`absolute inset-0 h-full w-full object-contain ${
                isDrawingZone ? "cursor-crosshair" : "pointer-events-none"
              }`}
            />

            {/* Top-Left Live HUD */}
            <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 rounded-lg border border-slate-700/70 bg-slate-950/80 px-2.5 py-1 font-mono text-[11px] text-white backdrop-blur">
                <span
                  className={`h-2 w-2 rounded-full ${
                    isStreaming ? "bg-rose-500 animate-pulse" : "bg-slate-500"
                  }`}
                />
                {isStreaming ? "LIVE" : "STANDBY"}
              </div>
              <div className="rounded-lg border border-slate-700/70 bg-slate-950/80 px-2.5 py-1 font-mono text-[11px] text-cyan-300 backdrop-blur">
                {telemetry.fps} FPS · {telemetry.latencyMs}ms
              </div>
              <div className="hidden rounded-lg border border-slate-700/70 bg-slate-950/80 px-2.5 py-1 font-mono text-[11px] text-emerald-300 backdrop-blur sm:block">
                {modelProfile === "precision"
                  ? "EFFICIENTDET-LITE2"
                  : "EFFICIENTDET-LITE0"}{" "}
                + BLAZEFACE
              </div>
            </div>

            {/* Drawing Zone Banner */}
            {isDrawingZone && (
              <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full border border-cyan-400/60 bg-cyan-950/90 px-4 py-1 font-mono text-xs text-cyan-200 shadow-lg">
                CLICK &amp; DRAG ON FEED TO DRAW RESTRICTED ZONE
              </div>
            )}

            {/* Loading / Error States */}
            {(!modelReady || modelError || cameraError) && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 p-6 text-center backdrop-blur-sm">
                {!modelReady && !modelError && (
                  <>
                    <Loader2 className="mb-3 h-9 w-9 animate-spin text-cyan-400" />
                    <p className="text-sm font-semibold text-white">
                      Initializing Neural Vision Engine...
                    </p>
                    <p className="mt-1 font-mono text-xs text-slate-400">
                      Loading EfficientDet &amp; BlazeFace WASM/WebGL models
                    </p>
                  </>
                )}

                {modelError && (
                  <div className="max-w-md rounded-xl border border-rose-500/40 bg-rose-950/40 p-4">
                    <AlertCircle className="mx-auto mb-2 h-7 w-7 text-rose-400" />
                    <p className="text-sm font-semibold text-rose-200">
                      AI Engine Error
                    </p>
                    <p className="mt-1 text-xs text-rose-300/80">
                      {modelError}
                    </p>
                  </div>
                )}

                {modelReady && cameraError && (
                  <div className="max-w-md rounded-xl border border-amber-500/40 bg-slate-900/95 p-5">
                    <AlertCircle className="mx-auto mb-2 h-7 w-7 text-amber-400" />
                    <p className="text-sm font-semibold text-white">
                      Camera Unavailable
                    </p>
                    <p className="mt-1 text-xs text-slate-400">{cameraError}</p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => void startWebcam()}
                        className="rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
                      >
                        Retry Webcam
                      </button>
                      <button
                        type="button"
                        onClick={() => setSourceType("simulation")}
                        className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                      >
                        Switch to Simulation
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bottom Viewport Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800/90 bg-slate-900/60 px-3.5 py-2.5 backdrop-blur-xl">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIsDrawingZone((d) => !d)}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  isDrawingZone
                    ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                    : "border-slate-700 bg-slate-800/80 text-slate-200 hover:border-cyan-500/50"
                }`}
              >
                <SquareDashedMousePointer className="h-3.5 w-3.5" />
                {isDrawingZone ? "Cancel Draw" : "Draw Restricted Zone"}
              </button>

              {zones.length > 0 && (
                <button
                  type="button"
                  onClick={() => setZones([])}
                  className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-rose-300 transition hover:border-rose-500/50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear Zones ({zones.length})
                </button>
              )}

              {sourceType === "video" && videoRef.current && (
                <button
                  type="button"
                  onClick={() => {
                    if (!videoRef.current) return;
                    if (videoRef.current.paused) {
                      void videoRef.current.play();
                    } else {
                      videoRef.current.pause();
                    }
                  }}
                  className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  {videoRef.current.paused ? (
                    <Play className="h-3.5 w-3.5" />
                  ) : (
                    <Pause className="h-3.5 w-3.5" />
                  )}
                  Play / Pause
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleManualSnapshot}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/50 hover:text-emerald-300"
              >
                <Aperture className="h-3.5 w-3.5" />
                Snapshot
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs text-slate-300 transition hover:bg-slate-700"
                title="Fullscreen viewport"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* Right Intelligence & Face Capture Panel (4 cols) */}
        <div className="lg:col-span-4">
          <RightIntelPanel
            capturedFaces={capturedFaces}
            events={events}
            activeObjects={activeObjects}
            zoneBreachCount={zoneBreachCount}
            onInspectImage={(url, title, subtitle) =>
              setInspectedMedia({ url, title, subtitle })
            }
          />
        </div>
      </main>

      {/* Evidence / Face Lightbox Modal */}
      {inspectedMedia && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setInspectedMedia(null)}
        >
          <div
            className="relative w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  {inspectedMedia.title}
                </h3>
                <p className="font-mono text-xs text-slate-400">
                  {inspectedMedia.subtitle}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={inspectedMedia.url}
                  download={`aegis-evidence-${Date.now()}.jpg`}
                  className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-200 hover:text-cyan-300"
                >
                  <Download className="h-4 w-4" />
                </a>
                <button
                  type="button"
                  onClick={() => setInspectedMedia(null)}
                  className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-200 hover:text-rose-300"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex max-h-[75vh] items-center justify-center bg-black p-3">
              <img
                src={inspectedMedia.url}
                alt={inspectedMedia.title}
                className="max-h-[68vh] rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

