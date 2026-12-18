export type ThreatLevel = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "INFO";

export type ObjectCategory =
  | "weapon"
  | "person"
  | "suspicious_item"
  | "vehicle"
  | "object";

export type ModelProfile = "precision" | "turbo";

export type CameraSource = "webcam" | "video" | "simulation" | "stream";

export type CameraMode = "static" | "360";

export interface NormalizedBBox {
  /** Left edge in normalized [0..1] coordinates */
  x: number;
  /** Top edge in normalized [0..1] coordinates */
  y: number;
  /** Width in normalized [0..1] coordinates */
  width: number;
  /** Height in normalized [0..1] coordinates */
  height: number;
}

export interface DetectedObject {
  id: string;
  label: string;
  category: ObjectCategory;
  confidence: number;
  bbox: NormalizedBBox;
  inRestrictedZone: boolean;
  threatLevel: ThreatLevel;
}

export interface FaceKeypoint {
  x: number;
  y: number;
  label?: string;
}

export interface DetectedFace {
  id: string;
  bbox: NormalizedBBox;
  confidence: number;
  keypoints: FaceKeypoint[];
}

export interface CapturedFace {
  id: string;
  capturedAt: string;
  confidence: number;
  dataUrl: string;
  threatLevel: ThreatLevel;
  context: string;
  inRestrictedZone: boolean;
}

export interface RestrictedZone {
  id: string;
  name: string;
  bbox: NormalizedBBox;
  active: boolean;
}

export type SecurityEventType =
  | "WEAPON_DETECTED"
  | "INTRUSION_ZONE"
  | "PERSON_DETECTED"
  | "FACE_CAPTURED"
  | "SUSPICIOUS_OBJECT";

export interface SecurityEvent {
  id: string;
  timestamp: string;
  type: SecurityEventType;
  severity: ThreatLevel;
  title: string;
  description: string;
  confidence: number;
  snapshotUrl?: string;
  faceCropUrl?: string;
  label?: string;
}

export interface TelemetryStats {
  fps: number;
  latencyMs: number;
  activeObjects: number;
  activeWeapons: number;
  activePersons: number;
  activeFaces: number;
  delegate: "GPU" | "CPU";
  modelProfile: ModelProfile;
}

