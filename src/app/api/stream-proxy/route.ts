import { NextRequest } from "next/server";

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

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return new Response(
      "Only http:// and https:// stream URLs are supported by the browser proxy. For rtsp:// cameras, use an HTTP/MJPEG/HLS bridge.",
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
