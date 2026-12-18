import { NextRequest } from "next/server";
import { spawn } from "node:child_process";

function createFfmpegMjpegResponse(
  streamUrl: string,
  protocol: string,
  signal: AbortSignal
): Response {
  const args: string[] = [
    "-loglevel",
    "warning",
    "-fflags",
    "nobuffer",
    "-flags",
    "low_delay",
    "-analyzeduration",
    "1000000",
    "-probesize",
    "1000000",
  ];

  if (protocol === "rtsp:") {
    args.push("-rtsp_transport", "tcp");
  } else if (protocol === "rtmp:" || protocol === "rtmps:") {
    args.push("-rtmp_live", "live");
  }

  args.push(
    "-i",
    streamUrl,
    "-an",
    "-vf",
    "scale='min(1280,iw)':-2",
    "-f",
    "mpjpeg",
    "-boundary_tag",
    "ffmpeg",
    "-q:v",
    "5",
    "-r",
    "15",
    "-flush_packets",
    "1",
    "pipe:1"
  );

  const ffmpeg = spawn("ffmpeg", args, {
    stdio: ["ignore", "pipe", "pipe"],
  });

  ffmpeg.stderr.on("data", (chunk: Buffer) => {
    console.error(`[stream-proxy ffmpeg] ${chunk.toString().trim()}`);
  });

  let closed = false;
  const cleanup = () => {
    if (closed) return;
    closed = true;
    try {
      ffmpeg.kill("SIGKILL");
    } catch {
      // Ignore if already exited
    }
  };

  signal.addEventListener("abort", cleanup, { once: true });

  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      ffmpeg.stdout.on("data", (chunk: Buffer) => {
        if (!closed) {
          controller.enqueue(new Uint8Array(chunk));
        }
      });

      ffmpeg.stdout.on("end", () => {
        if (!closed) {
          closed = true;
          controller.close();
        }
      });

      ffmpeg.on("error", (err) => {
        if (!closed) {
          closed = true;
          controller.error(err);
        }
      });

      ffmpeg.on("close", () => {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Already closed
          }
        }
      });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "multipart/x-mixed-replace; boundary=ffmpeg",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}

export async function GET(req: NextRequest) {
  const target = req.nextUrl.searchParams.get("url");
  if (!target) {
    return new Response("Missing url parameter", { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(target);
  } catch {
    return new Response("Invalid URL", { status: 400 });
  }

  if (
    parsed.protocol === "rtmp:" ||
    parsed.protocol === "rtmps:" ||
    parsed.protocol === "rtsp:"
  ) {
    return createFfmpegMjpegResponse(
      parsed.toString(),
      parsed.protocol,
      req.signal
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return new Response(
      "Supported protocols: http://, https://, rtmp://, rtmps://, rtsp://",
      { status: 400 }
    );
  }

  try {
    const headers: HeadersInit = {};
    const range = req.headers.get("range");
    if (range) {
      headers["Range"] = range;
    }

    const upstream = await fetch(parsed.toString(), {
      headers,
      cache: "no-store",
    });

    const respHeaders = new Headers();
    const contentType =
      upstream.headers.get("content-type") || "application/octet-stream";
    respHeaders.set("Content-Type", contentType);
    respHeaders.set("Access-Control-Allow-Origin", "*");
    respHeaders.set("Cache-Control", "no-store");

    const contentRange = upstream.headers.get("content-range");
    if (contentRange) respHeaders.set("Content-Range", contentRange);
    const acceptRanges = upstream.headers.get("accept-ranges");
    if (acceptRanges) respHeaders.set("Accept-Ranges", acceptRanges);

    return new Response(upstream.body, {
      status: upstream.status,
      headers: respHeaders,
    });
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "Failed to connect to stream";
    return new Response(`Stream proxy error: ${msg}`, { status: 502 });
  }
}
