"use client";

import React from "react";
import {
  Shield,
  ShieldAlert,
  Volume2,
  VolumeX,
  Cpu,
  Zap,
  Trash2,
  Activity,
} from "lucide-react";
import type { ModelProfile, ThreatLevel } from "@/types/security";

interface TopCommandBarProps {
  isArmed: boolean;
  onToggleArmed: () => void;
  threatLevel: ThreatLevel;
  modelProfile: ModelProfile;
  onChangeProfile: (profile: ModelProfile) => void;
  confidence: number;
  onChangeConfidence: (val: number) => void;
  audioEnabled: boolean;
  onToggleAudio: () => void;
  onClearHistory: () => void;
  modelReady: boolean;
  delegate: "GPU" | "CPU";
}

const THREAT_BADGE: Record<
  ThreatLevel,
  { label: string; classes: string; dot: string }
> = {
  CRITICAL: {
    label: "CRITICAL // WEAPON",
    classes:
      "border-rose-500/60 bg-rose-500/15 text-rose-300 shadow-[0_0_20px_rgba(244,63,94,0.3)] animate-pulse",
    dot: "bg-rose-500",
  },
  HIGH: {
    label: "HIGH // INTRUSION",
    classes: "border-amber-500/60 bg-amber-500/15 text-amber-300",
    dot: "bg-amber-500",
  },
  MEDIUM: {
    label: "ELEVATED // ACTIVITY",
    classes: "border-yellow-500/50 bg-yellow-500/10 text-yellow-300",
    dot: "bg-yellow-400",
  },
  LOW: {
    label: "MONITORING",
    classes: "border-cyan-500/40 bg-cyan-500/10 text-cyan-300",
    dot: "bg-cyan-400",
  },
  INFO: {
    label: "PERIMETER SECURE",
    classes: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
    dot: "bg-emerald-400",
  },
};

export function TopCommandBar({
  isArmed,
  onToggleArmed,
  threatLevel,
  modelProfile,
  onChangeProfile,
  confidence,
  onChangeConfidence,
  audioEnabled,
  onToggleAudio,
  onClearHistory,
  modelReady,
  delegate,
}: TopCommandBarProps) {
  const badge = THREAT_BADGE[threatLevel];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#070b14]/90 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 lg:px-6">
        {/* Brand & Engine Status */}
        <div className="flex items-center gap-3">
          <div className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/30 bg-gradient-to-br from-cyan-500/20 to-slate-900 shadow-inner">
            <Shield className="h-5 w-5 text-cyan-400" />
            <span
              className={`absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border border-[#070b14] ${
                modelReady ? "bg-emerald-400" : "bg-amber-400 animate-ping"
              }`}
            />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold tracking-wider text-white sm:text-base">
                AEGIS <span className="text-cyan-400">SENTINEL AI</span>
              </h1>
              <span className="hidden rounded border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-300 sm:inline-block">
                {modelReady ? `READY · ${delegate}` : "LOADING AI..."}
              </span>
            </div>
            <p className="font-mono text-[11px] text-slate-400">
              REAL-TIME WEAPON, INTRUSION &amp; BIOMETRIC FACE ENGINE
            </p>
          </div>
        </div>

        {/* Center Threat Status Pill */}
        <div
          className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 font-mono text-xs font-semibold tracking-wider ${badge.classes}`}
        >
          <span className={`h-2 w-2 rounded-full ${badge.dot}`} />
          {badge.label}
        </div>

        {/* Right Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Model Profile Toggle */}
          <div className="flex items-center rounded-lg border border-slate-800 bg-slate-900/80 p-0.5">
            <button
              type="button"
              onClick={() => onChangeProfile("precision")}
              title="EfficientDet-Lite2: Highest precision & weapon accuracy"
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                modelProfile === "precision"
                  ? "bg-cyan-500/20 text-cyan-300 shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Cpu className="h-3.5 w-3.5" />
              Precision
            </button>
            <button
              type="button"
              onClick={() => onChangeProfile("turbo")}
              title="EfficientDet-Lite0: Maximum FPS & lowest latency"
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                modelProfile === "turbo"
                  ? "bg-emerald-500/20 text-emerald-300 shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              Turbo
            </button>
          </div>

          {/* Confidence Slider */}
          <div className="hidden items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-1.5 md:flex">
            <Activity className="h-3.5 w-3.5 text-slate-400" />
            <span className="font-mono text-[11px] text-slate-400">CONF</span>
            <input
              type="range"
              min={0.25}
              max={0.85}
              step={0.05}
              value={confidence}
              onChange={(e) => onChangeConfidence(parseFloat(e.target.value))}
              className="h-1 w-20 cursor-pointer accent-cyan-400"
            />
            <span className="w-8 text-right font-mono text-[11px] font-semibold text-cyan-300">
              {Math.round(confidence * 100)}%
            </span>
          </div>

          {/* Audio Siren Toggle */}
          <button
            type="button"
            onClick={onToggleAudio}
            title={audioEnabled ? "Mute audio alerts" : "Enable audio alerts"}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              audioEnabled
                ? "border-cyan-500/40 bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20"
                : "border-slate-800 bg-slate-900/80 text-slate-400 hover:text-slate-200"
            }`}
          >
            {audioEnabled ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
          </button>

          {/* Arm / Disarm System */}
          <button
            type="button"
            onClick={onToggleArmed}
            className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold tracking-wide transition ${
              isArmed
                ? "border-rose-500/50 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                : "border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700"
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            {isArmed ? "ARMED" : "DISARMED"}
          </button>

          {/* Clear Logs */}
          <button
            type="button"
            onClick={onClearHistory}
            title="Clear captured faces and incident history"
            className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1.5 text-xs text-slate-400 transition hover:border-rose-500/40 hover:text-rose-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
}

