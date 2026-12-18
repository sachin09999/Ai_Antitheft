import type {
  DetectedObject,
  NormalizedBBox,
  ObjectCategory,
  RestrictedZone,
  ThreatLevel,
} from "@/types/security";

const WEAPON_LABELS = new Set([
  "knife",
  "scissors",
  "baseball bat",
]);

const SUSPICIOUS_ITEM_LABELS = new Set([
  "backpack",
  "handbag",
  "suitcase",
]);

const VEHICLE_LABELS = new Set([
  "car",
  "motorcycle",
  "truck",
  "bus",
  "bicycle",
]);

/**
 * Classifies a raw COCO/EfficientDet label into a security category.
 */
export function classifyLabel(rawLabel: string): ObjectCategory {
  const label = rawLabel.toLowerCase().trim();
  if (WEAPON_LABELS.has(label)) return "weapon";
  if (label === "person") return "person";
  if (SUSPICIOUS_ITEM_LABELS.has(label)) return "suspicious_item";
  if (VEHICLE_LABELS.has(label)) return "vehicle";
  return "object";
}

/**
 * Computes whether a bounding box overlaps with an active restricted zone.
 */
export function isBboxInZone(
  bbox: NormalizedBBox,
  zone: RestrictedZone
): boolean {
  if (!zone.active) return false;
  const xOverlap =
    bbox.x < zone.bbox.x + zone.bbox.width &&
    bbox.x + bbox.width > zone.bbox.x;
  const yOverlap =
    bbox.y < zone.bbox.y + zone.bbox.height &&
    bbox.y + bbox.height > zone.bbox.y;
  return xOverlap && yOverlap;
}

/**
 * Evaluates threat level for a single detected object.
 */
export function evaluateObjectThreat(
  category: ObjectCategory,
  inRestrictedZone: boolean,
  isArmed: boolean
): ThreatLevel {
  if (category === "weapon") return "CRITICAL";
  if (category === "person") {
    if (inRestrictedZone && isArmed) return "HIGH";
    if (isArmed) return "MEDIUM";
    return "LOW";
  }
  if (category === "suspicious_item") {
    return inRestrictedZone && isArmed ? "MEDIUM" : "LOW";
  }
  if (category === "vehicle" && inRestrictedZone && isArmed) {
    return "MEDIUM";
  }
  return "INFO";
}

/**
 * Computes the highest threat level across all active detections.
 */
export function computeOverallThreat(
  objects: DetectedObject[],
  isArmed: boolean
): ThreatLevel {
  if (objects.some((o) => o.category === "weapon")) return "CRITICAL";
  if (
    isArmed &&
    objects.some((o) => o.category === "person" && o.inRestrictedZone)
  ) {
    return "HIGH";
  }
  if (isArmed && objects.some((o) => o.category === "person")) {
    return "MEDIUM";
  }
  if (objects.some((o) => o.category === "suspicious_item" && o.inRestrictedZone)) {
    return "MEDIUM";
  }
  return "INFO";
}

/**
 * Checks whether two normalized bounding boxes represent roughly the same spatial region
 * (used to avoid capturing duplicate face thumbnails every frame).
 */
export function computeIoU(a: NormalizedBBox, b: NormalizedBBox): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);

  const interArea = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  if (interArea === 0) return 0;

  const unionArea =
    a.width * a.height + b.width * b.height - interArea;
  return unionArea > 0 ? interArea / unionArea : 0;
}

