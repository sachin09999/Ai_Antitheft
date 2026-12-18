import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { CapturedFace, SecurityEvent } from "@/types/security";

interface SecurityStore {
  events: SecurityEvent[];
  faces: CapturedFace[];
}

const DATA_DIR = path.join(process.cwd(), "data");
const STORE_PATH = path.join(DATA_DIR, "security-store.json");
const MAX_EVENTS = 150;
const MAX_FACES = 80;

let memoryStore: SecurityStore = { events: [], faces: [] };

async function readStore(): Promise<SecurityStore> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf-8");
    const parsed = JSON.parse(raw) as Partial<SecurityStore>;
    return {
      events: Array.isArray(parsed.events) ? parsed.events : [],
      faces: Array.isArray(parsed.faces) ? parsed.faces : [],
    };
  } catch {
    return memoryStore;
  }
}

async function writeStore(store: SecurityStore): Promise<void> {
  memoryStore = store;
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(STORE_PATH, JSON.stringify(store), "utf-8");
  } catch {
    // Fallback to in-memory store if filesystem is not writable
  }
}

export async function GET() {
  const store = await readStore();
  return NextResponse.json(store);
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      event?: SecurityEvent;
      face?: CapturedFace;
    };

    const store = await readStore();

    if (body.event) {
      store.events = [body.event, ...store.events].slice(0, MAX_EVENTS);
    }

    if (body.face) {
      store.faces = [body.face, ...store.faces].slice(0, MAX_FACES);
    }

    await writeStore(store);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid payload" },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  await writeStore({ events: [], faces: [] });
  return NextResponse.json({ ok: true });
}

