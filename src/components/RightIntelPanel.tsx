"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Download,
  Eye,
  ScanFace,
  ShieldAlert,
  UserCheck,
  Crosshair,
  Clock,
} from "lucide-react";
import type {
  CapturedFace,
  DetectedObject,
  SecurityEvent,
  ThreatLevel,
} from "@/types/security";

interface RightIntelPanelProps {
  capturedFaces: CapturedFace[];
  events: SecurityEvent[];
  activeObjects: DetectedObject[];
  zoneBreachCount: number;
  onInspectImage: (url: string, title: string, subtitle: string) => void;
}

const SEVERITY_STYLES: Record<ThreatLevel, string> = {
  CRITICAL: "border-rose-500/50 bg-rose-500/15 text-rose-300",
  HIGH: "border-amber-500/50 bg-amber-500/15 text-amber-300",
  MEDIUM: "border-yellow-500/40 bg-yellow-500/10 text-yellow-300",
  LOW: "border-cyan-500/40 bg-cyan-500/10 text-cyan-300",
  INFO: "border-slate-700 bg-slate-800/60 text-slate-300",
};

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function RightIntelPanel({
  capturedFaces,
  events,
  activeObjects,
  zoneBreachCount,
  onInspectImage,
}: RightIntelPanelProps) {
  const [tab, setTab] = useState<"faces" | "alerts" | "objects">("faces");

  const weaponCount = activeObjects.filter(
    (o) => o.category === "weapon"
  ).length;
  const personCount = activeObjects.filter(
    (o) => o.category === "person"
  ).length;

  return (
    <aside className="flex h-full flex-col gap-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800/90 bg-slate-900/60 p-3 backdrop-blur">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Active Persons</span>
            <UserCheck className="h-3.5 w-3.5 text-cyan-400" />
          </div>
          <p className="mt-1 font-mono text-2xl font-bold text-white">
            {personCount}
          </p>
        </div>

        <div
          className={`rounded-xl border p-3 backdrop-blur ${
            weaponCount > 0
              ? "border-rose-500/60 bg-rose-950/30"
              : "border-slate-800/90 bg-slate-900/60"
          }`}
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Weapons</span>
            <AlertTriangle
              className={`h-3.5 w-3.5 ${
                weaponCount > 0 ? "text-rose-400 animate-pulse" : "text-slate-500"
              }`}
            />
          </div>
          <p
            className={`mt-1 font-mono text-2xl font-bold ${
              weaponCount > 0 ? "text-rose-400" : "text-white"
            }`}
          >
            {weaponCount}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-slate-900/60 p-3 backdrop-blur">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Faces Captured</span>
            <ScanFace className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-300">
            {capturedFaces.length}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-slate-900/60 p-3 backdrop-blur">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Zone Breaches</span>
            <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
          </div>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-300">
            {zoneBreachCount}
          </p>
        </div>
      </div>

      {/* Main Intel Container */}
      <div className="flex min-h-[460px] flex-1 flex-col overflow-hidden rounded-2xl border border-slate-800/90 bg-slate-900/60 backdrop-blur-xl">
        {/* Tabs */}
        <div className="grid grid-cols-3 border-b border-slate-800/90 bg-slate-950/60 p-1">
          <button
            type="button"
            onClick={() => setTab("faces")}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              tab === "faces"
                ? "bg-slate-800 text-emerald-300 shadow"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <ScanFace className="h-3.5 w-3.5" />
            Faces ({capturedFaces.length})
          </button>

          <button
            type="button"
            onClick={() => setTab("alerts")}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              tab === "alerts"
                ? "bg-slate-800 text-rose-300 shadow"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            Alerts ({events.length})
          </button>

          <button
            type="button"
            onClick={() => setTab("objects")}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              tab === "objects"
                ? "bg-slate-800 text-cyan-300 shadow"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            Live ({activeObjects.length})
          </button>
        </div>

        {/* Tab Content */}
        <div className="flex-1 overflow-y-auto p-3">
          {tab === "faces" && (
            <>
              {capturedFaces.length === 0 ? (
                <div className="flex h-64 flex-col items-center justify-center text-center text-slate-500">
                  <ScanFace className="mb-2 h-9 w-9 text-slate-600" />
                  <p className="text-sm font-medium text-slate-400">
                    No faces captured yet
                  </p>
                  <p className="mt-1 max-w-[220px] text-xs text-slate-500">
                    BlazeFace automatically crops &amp; logs faces from the live
                    stream with threat context.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-2">
                  {capturedFaces.map((face) => (
                    <div
                      key={face.id}
                      className="group relative overflow-hidden rounded-xl border border-slate-800 bg-slate-950/70 transition hover:border-emerald-500/50"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onInspectImage(
                            face.dataUrl,
                            `Biometric Face Capture (${Math.round(
                              face.confidence * 100
                            )}%)`,
                            `${face.context} · ${formatTime(face.capturedAt)}`
                          )
                        }
                        className="block w-full overflow-hidden"
                      >
                        <img
                          src={face.dataUrl}
                          alt="Captured face"
                          className="aspect-square w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                      </button>

                      <div className="absolute right-1.5 top-1.5 flex gap-1 opacity-0 transition group-hover:opacity-100">
                        <a
                          href={face.dataUrl}
                          download={`face-${face.id}.jpg`}
                          className="rounded-md bg-slate-900/85 p-1 text-slate-200 hover:text-emerald-300"
                          title="Download face crop"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </a>
                      </div>

                      <div className="p-2">
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
                              SEVERITY_STYLES[face.threatLevel]
                            }`}
                          >
                            {face.threatLevel}
                          </span>
                          <span className="font-mono text-[10px] text-emerald-400">
                            {Math.round(face.confidence * 100)}%
                          </span>
                        </div>
                        <p className="mt-1 truncate text-[11px] text-slate-300">
                          {face.context}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 font-mono text-[10px] text-slate-500">
                          <Clock className="h-2.5 w-2.5" />
                          {formatTime(face.capturedAt)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === "alerts" && (
            <>
              {events.length === 0 ? (
                <div className="flex h-64 flex-col items-center justify-center text-center text-slate-500">
                  <ShieldAlert className="mb-2 h-9 w-9 text-slate-600" />
                  <p className="text-sm font-medium text-slate-400">
                    No security incidents
                  </p>
                  <p className="mt-1 max-w-[230px] text-xs text-slate-500">
                    Weapons, restricted zone intrusions, and suspicious items
                    appear here with evidence snapshots.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {events.map((ev) => (
                    <div
                      key={ev.id}
                      className="rounded-xl border border-slate-800/90 bg-slate-950/70 p-3 transition hover:border-slate-700"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span
                            className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                              SEVERITY_STYLES[ev.severity]
                            }`}
                          >
                            {ev.severity}
                          </span>
                          <h4 className="mt-1 text-xs font-semibold text-white">
                            {ev.title}
                          </h4>
                        </div>
                        <span className="shrink-0 font-mono text-[10px] text-slate-500">
                          {formatTime(ev.timestamp)}
                        </span>
                      </div>

                      <p className="mt-1 text-xs text-slate-400">
                        {ev.description}
                      </p>

                      {ev.snapshotUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            onInspectImage(
                              ev.snapshotUrl!,
                              ev.title,
                              `${ev.description} · ${formatTime(ev.timestamp)}`
                            )
                          }
                          className="group relative mt-2 block w-full overflow-hidden rounded-lg border border-slate-800"
                        >
                          <img
                            src={ev.snapshotUrl}
                            alt={ev.title}
                            className="h-24 w-full object-cover transition group-hover:scale-[1.02]"
                          />
                          <span className="absolute bottom-1.5 right-1.5 flex items-center gap-1 rounded bg-slate-950/85 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
                            <Eye className="h-3 w-3" /> Inspect
                          </span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tab === "objects" && (
            <>
              {activeObjects.length === 0 ? (
                <div className="flex h-64 flex-col items-center justify-center text-center text-slate-500">
                  <Crosshair className="mb-2 h-9 w-9 text-slate-600" />
                  <p className="text-sm font-medium text-slate-400">
                    No active entities in frame
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {activeObjects.map((obj) => (
                    <div
                      key={obj.id}
                      className="flex items-center justify-between rounded-xl border border-slate-800/90 bg-slate-950/70 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-semibold uppercase text-white">
                            {obj.label}
                          </span>
                          {obj.inRestrictedZone && (
                            <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-rose-300">
                              IN ZONE
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[10px] text-slate-500">
                          {obj.category.toUpperCase()}
                        </span>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full rounded-full ${
                              obj.threatLevel === "CRITICAL"
                                ? "bg-rose-500"
                                : obj.threatLevel === "HIGH"
                                  ? "bg-amber-400"
                                  : "bg-cyan-400"
                            }`}
                            style={{
                              width: `${Math.round(obj.confidence * 100)}%`,
                            }}
                          />
                        </div>
                        <span className="w-9 text-right font-mono text-xs font-semibold text-slate-200">
                          {Math.round(obj.confidence * 100)}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </aside>
  );
}

