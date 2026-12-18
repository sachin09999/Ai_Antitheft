import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "aegis-ai-intrusion-detection",
    timestamp: new Date().toISOString(),
    models: [
      "efficientdet_lite2.tflite",
      "efficientdet_lite0.tflite",
      "blaze_face_short_range.tflite",
    ],
  });
}

