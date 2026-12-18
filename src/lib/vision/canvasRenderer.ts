import type {
  DetectedFace,
  DetectedObject,
  NormalizedBBox,
  RestrictedZone,
  ThreatLevel,
} from "@/types/security";

const THREAT_COLORS: Record<ThreatLevel, string> = {
  CRITICAL: "#ff2e4c",
  HIGH: "#ff8a00",
  MEDIUM: "#f5c518",
  LOW: "#00d2ff",
  INFO: "#64748b",
};

/**
 * Draws a corner-bracketed tactical bounding box onto a 2D canvas.
 */
function drawCornerBrackets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  lineWidth = 2.5
) {
  const cornerLen = Math.min(20, Math.max(8, Math.min(w, h) * 0.22));
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();

  // Top-left
  ctx.moveTo(x, y + cornerLen);
  ctx.lineTo(x, y);
  ctx.lineTo(x + cornerLen, y);

  // Top-right
  ctx.moveTo(x + w - cornerLen, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + cornerLen);

  // Bottom-right
  ctx.moveTo(x + w, y + h - cornerLen);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w - cornerLen, y + h);

  // Bottom-left
  ctx.moveTo(x + cornerLen, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + h - cornerLen);

  ctx.stroke();
}

/**
 * Renders restricted zones, detected objects, and detected faces onto the overlay canvas.
 */
export function renderDetectionOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  objects: DetectedObject[],
  faces: DetectedFace[],
  zones: RestrictedZone[],
  draftZone: NormalizedBBox | null,
  pulsePhase: number
): void {
  ctx.clearRect(0, 0, width, height);

  // 1. Restricted Zones
  for (const zone of zones) {
    if (!zone.active) continue;
    const zx = zone.bbox.x * width;
    const zy = zone.bbox.y * height;
    const zw = zone.bbox.width * width;
    const zh = zone.bbox.height * height;

    const breached = objects.some((o) => o.inRestrictedZone);

    ctx.save();
    ctx.fillStyle = breached
      ? `rgba(255, 46, 76, ${0.14 + 0.08 * Math.sin(pulsePhase)})`
      : "rgba(255, 138, 0, 0.08)";
    ctx.fillRect(zx, zy, zw, zh);

    ctx.setLineDash([8, 6]);
    ctx.lineWidth = breached ? 2.5 : 1.75;
    ctx.strokeStyle = breached ? "#ff2e4c" : "#ff8a00";
    ctx.strokeRect(zx, zy, zw, zh);
    ctx.restore();

    // Zone badge
    const tag = breached ? `⚠ ${zone.name} [BREACH]` : `${zone.name} [ARMED]`;
    ctx.font = "600 11px ui-monospace, SFMono-Regular, monospace";
    const textW = ctx.measureText(tag).width + 12;
    ctx.fillStyle = breached ? "rgba(255, 46, 76, 0.9)" : "rgba(15, 23, 42, 0.85)";
    ctx.fillRect(zx, Math.max(0, zy - 20), textW, 18);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(tag, zx + 6, Math.max(12, zy - 7));
  }

  // Draft zone while user drags
  if (draftZone) {
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = "#38bdf8";
    ctx.fillStyle = "rgba(56, 189, 248, 0.14)";
    ctx.lineWidth = 2;
    const dx = draftZone.x * width;
    const dy = draftZone.y * height;
    const dw = draftZone.width * width;
    const dh = draftZone.height * height;
    ctx.fillRect(dx, dy, dw, dh);
    ctx.strokeRect(dx, dy, dw, dh);
    ctx.restore();
  }

  // 2. Detected Objects
  for (const obj of objects) {
    const x = obj.bbox.x * width;
    const y = obj.bbox.y * height;
    const w = obj.bbox.width * width;
    const h = obj.bbox.height * height;
    const color = THREAT_COLORS[obj.threatLevel];

    // Subtle fill for critical/high threats
    if (obj.threatLevel === "CRITICAL" || obj.threatLevel === "HIGH") {
      ctx.fillStyle =
        obj.threatLevel === "CRITICAL"
          ? "rgba(255, 46, 76, 0.14)"
          : "rgba(255, 138, 0, 0.10)";
      ctx.fillRect(x, y, w, h);
    } else {
      ctx.strokeStyle = `${color}55`;
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, w, h);
    }

    drawCornerBrackets(ctx, x, y, w, h, color, obj.threatLevel === "CRITICAL" ? 3 : 2.2);

    const pct = Math.round(obj.confidence * 100);
    const prefix =
      obj.category === "weapon"
        ? "⚠ WEAPON: "
        : obj.inRestrictedZone
          ? "INTRUDER: "
          : "";
    const labelText = `${prefix}${obj.label.toUpperCase()} ${pct}%`;

    ctx.font = "700 11px ui-monospace, SFMono-Regular, monospace";
    const metrics = ctx.measureText(labelText);
    const pillW = metrics.width + 12;
    const pillH = 19;
    const pillY = y >= pillH + 2 ? y - pillH - 2 : y + 2;

    ctx.fillStyle = color;
    ctx.fillRect(x, pillY, pillW, pillH);

    ctx.fillStyle = obj.threatLevel === "MEDIUM" ? "#090d16" : "#ffffff";
    ctx.fillText(labelText, x + 6, pillY + 13);
  }

  // 3. Detected Faces + Keypoints
  for (const face of faces) {
    const x = face.bbox.x * width;
    const y = face.bbox.y * height;
    const w = face.bbox.width * width;
    const h = face.bbox.height * height;

    drawCornerBrackets(ctx, x, y, w, h, "#10b981", 2);

    // Keypoints (eyes, nose, mouth, ears)
    ctx.fillStyle = "#34d399";
    for (const kp of face.keypoints) {
      ctx.beginPath();
      ctx.arc(kp.x * width, kp.y * height, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    const faceTag = `FACE ${Math.round(face.confidence * 100)}%`;
    ctx.font = "700 10px ui-monospace, SFMono-Regular, monospace";
    const fw = ctx.measureText(faceTag).width + 10;
    const fy = y + h + 16 < height ? y + h + 2 : Math.max(0, y - 18);
    ctx.fillStyle = "rgba(16, 185, 129, 0.9)";
    ctx.fillRect(x, fy, fw, 16);
    ctx.fillStyle = "#042f2e";
    ctx.fillText(faceTag, x + 5, fy + 11);
  }
}

/**
 * Crops a face region (with padding) from a video/canvas source into a crisp JPEG Data URL.
 */
export function cropFaceDataUrl(
  source: HTMLVideoElement | HTMLCanvasElement,
  sourceWidth: number,
  sourceHeight: number,
  bbox: NormalizedBBox,
  paddingRatio = 0.28
): string | null {
  if (sourceWidth <= 0 || sourceHeight <= 0) return null;

  const padW = bbox.width * paddingRatio;
  const padH = bbox.height * paddingRatio;

  const sx = Math.max(0, (bbox.x - padW) * sourceWidth);
  const sy = Math.max(0, (bbox.y - padH) * sourceHeight);
  const sw = Math.min(
    sourceWidth - sx,
    (bbox.width + padW * 2) * sourceWidth
  );
  const sh = Math.min(
    sourceHeight - sy,
    (bbox.height + padH * 2) * sourceHeight
  );

  if (sw < 16 || sh < 16) return null;

  const offscreen = document.createElement("canvas");
  offscreen.width = 160;
  offscreen.height = 160;
  const octx = offscreen.getContext("2d");
  if (!octx) return null;

  octx.drawImage(source, sx, sy, sw, sh, 0, 0, 160, 160);
  return offscreen.toDataURL("image/jpeg", 0.88);
}

/**
 * Captures a full-frame snapshot combining the video frame and overlay canvas.
 */
export function captureCompositeSnapshot(
  source: HTMLVideoElement | HTMLCanvasElement,
  overlay: HTMLCanvasElement,
  width: number,
  height: number
): string | null {
  if (width <= 0 || height <= 0) return null;
  const canvas = document.createElement("canvas");
  canvas.width = Math.min(width, 960);
  canvas.height = Math.round((height / width) * canvas.width);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  ctx.drawImage(overlay, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.82);
}

