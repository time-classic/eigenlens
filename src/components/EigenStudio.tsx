"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Compass,
  Eye,
  KeyRound,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Trophy,
  Wand2,
  X,
} from "lucide-react";
import {
  Matrix2,
  Vec2,
  analyzeMatrix,
  characteristicPolyLatex,
  clamp,
  formatNum,
  matrixToLatex,
  roundNice,
} from "@/lib/math/linearAlgebra";
import { BUILTIN_CHALLENGES, MATRIX_PRESETS } from "@/lib/math/presets";
import { buildDemoExplanation } from "@/lib/ai/demoFallback";
import { TutorApiResponse, TutorResult } from "@/lib/ai/tutorTypes";
import { CanvasOverlays, TransformCanvas } from "./TransformCanvas";
import { MathTex } from "./MathTex";

type InspectorTab = "tutor" | "math" | "challenges";

const QUICK_PROMPTS = [
  "Collapse 2D space onto the line y = x",
  "Rotate 45° and stretch by 1.5×",
  "A shear matrix with det = 1 and only one eigenline",
  "Mirror flip across y = x",
];

function easeInOutCubic(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function EigenStudio() {
  const [matrix, setMatrix] = useState<Matrix2>({ a: 2, b: 1, c: 1, d: 2 });
  const [t, setT] = useState<number>(1);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [mode, setMode] = useState<"direct" | "svd">("direct");
  const [activePresetId, setActivePresetId] = useState<string | null>("symmetric-stretch");
  const [probeVec, setProbeVec] = useState<Vec2>({ x: 1.4, y: 0.4 });

  const [overlays, setOverlays] = useState<CanvasOverlays>({
    showGrid: true,
    showArea: true,
    showCircle: true,
    showEigen: true,
    showProbe: false,
    snapGrid: false,
  });

  const [activeTab, setActiveTab] = useState<InspectorTab>("tutor");
  const [promptInput, setPromptInput] = useState<string>("");
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [tutorOutput, setTutorOutput] = useState<TutorResult>(() =>
    buildDemoExplanation({ a: 2, b: 1, c: 1, d: 2 }, { titleOverride: "Symmetric Stretch (Spectral)" })
  );
  const [tutorSource, setTutorSource] = useState<"deepseek" | "demo">("demo");
  const [tutorNotice, setTutorNotice] = useState<string | null>(null);

  // DeepSeek key configuration state (server env OR optional client in-memory key)
  const [hasServerKey, setHasServerKey] = useState<boolean>(false);
  const [customApiKey, setCustomApiKey] = useState<string>("");
  const [customBaseUrl, setCustomBaseUrl] = useState<string>("https://api.deepseek.com");
  const [customModel, setCustomModel] = useState<string>("deepseek-chat");
  const [keyModalOpen, setKeyModalOpen] = useState<boolean>(false);
  const [keyDraft, setKeyDraft] = useState<string>("");
  const [baseUrlDraft, setBaseUrlDraft] = useState<string>("https://api.deepseek.com");
  const [modelDraft, setModelDraft] = useState<string>("deepseek-chat");

  // Challenges state
  const [solvedIds, setSolvedIds] = useState<Set<string>>(() => new Set());
  const [revealedHintId, setRevealedHintId] = useState<string | null>(null);
  const [hasModifiedMatrix, setHasModifiedMatrix] = useState<boolean>(false);

  const analysis = useMemo(() => analyzeMatrix(matrix), [matrix]);
  const rafRef = useRef<number | null>(null);

  // Check whether server has DEEPSEEK_API_KEY configured
  useEffect(() => {
    let active = true;
    fetch("/api/tutor")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { hasServerKey?: boolean } | null) => {
        if (active && data?.hasServerKey) {
          setHasServerKey(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Track solved drag challenges once the user has interacted or opened Challenges
  useEffect(() => {
    if (!hasModifiedMatrix && activeTab !== "challenges") return;
    const newlySolved: string[] = [];
    for (const ch of BUILTIN_CHALLENGES) {
      if (!solvedIds.has(ch.id) && ch.evaluate(analysis).passed) {
        newlySolved.push(ch.id);
      }
    }
    if (newlySolved.length > 0) {
      setSolvedIds((prev) => {
        const next = new Set(prev);
        for (const id of newlySolved) next.add(id);
        return next;
      });
    }
  }, [analysis, solvedIds, hasModifiedMatrix, activeTab]);

  // Smooth requestAnimationFrame playback for Direct (I -> A) and SVD 3-Step
  const startPlayback = useCallback(
    (targetMode: "direct" | "svd", startFromZero = true) => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      setMode(targetMode);
      setIsPlaying(true);

      const durationMs = targetMode === "svd" ? 3600 : 1500;
      const initialT = startFromZero ? 0 : t >= 0.99 ? 0 : t;
      const startTime = performance.now() - initialT * durationMs;

      const tick = (now: number) => {
        const linear = clamp((now - startTime) / durationMs, 0, 1);
        const eased = targetMode === "svd" ? linear : easeInOutCubic(linear);
        setT(eased);
        if (linear < 1) {
          rafRef.current = requestAnimationFrame(tick);
        } else {
          setIsPlaying(false);
          rafRef.current = null;
        }
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    [t]
  );

  const stopPlayback = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setIsPlaying(false);
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleTogglePlay = () => {
    if (isPlaying) {
      stopPlayback();
    } else {
      startPlayback(mode, t >= 0.99);
    }
  };

  const handlePresetClick = (presetId: string) => {
    const preset = MATRIX_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(preset.id);
    setMatrix(preset.matrix);
    setTutorOutput(
      buildDemoExplanation(preset.matrix, {
        titleOverride: preset.name,
        realWorldOverride: preset.realWorldLink,
      })
    );
    setTutorSource("demo");
    setTutorNotice(null);
    startPlayback("direct", true);
  };

  const handleMatrixDragStart = useCallback(() => {
    stopPlayback();
    setMode("direct");
    setT(1);
    setActivePresetId(null);
    setHasModifiedMatrix(true);
  }, [stopPlayback]);

  const handleManualEntry = (key: keyof Matrix2, raw: string) => {
    const parsed = Number.parseFloat(raw);
    if (!Number.isFinite(parsed)) return;
    stopPlayback();
    setMode("direct");
    setT(1);
    setActivePresetId(null);
    setHasModifiedMatrix(true);
    setMatrix((prev) => ({ ...prev, [key]: clamp(roundNice(parsed, 2), -4, 4) }));
  };

  const nudgeEntry = (key: keyof Matrix2, delta: number) => {
    stopPlayback();
    setMode("direct");
    setT(1);
    setActivePresetId(null);
    setHasModifiedMatrix(true);
    setMatrix((prev) => ({
      ...prev,
      [key]: clamp(roundNice(prev[key] + delta, 2), -4, 4),
    }));
  };

  const callTutorApi = async (action: "prompt-to-matrix" | "explain-current", customPrompt?: string) => {
    const promptText = (customPrompt ?? promptInput).trim();
    if (action === "prompt-to-matrix" && !promptText) return;

    setAiLoading(true);
    setTutorNotice(null);
    setActiveTab("tutor");

    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (customApiKey.trim()) {
        headers["x-deepseek-key"] = customApiKey.trim();
        if (customBaseUrl.trim()) headers["x-deepseek-base-url"] = customBaseUrl.trim();
        if (customModel.trim()) headers["x-deepseek-model"] = customModel.trim();
      }

      const res = await fetch("/api/tutor", {
        method: "POST",
        headers,
        body: JSON.stringify({
          action,
          prompt: promptText,
          matrix,
        }),
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const data = (await res.json()) as TutorApiResponse;
      setTutorOutput(data.result);
      setTutorSource(data.source);
      setTutorNotice(data.notice ?? null);

      if (action === "prompt-to-matrix" && data.result.matrix) {
        setActivePresetId(null);
        setMatrix(data.result.matrix);
        const nextMode = data.result.recommendedMode ?? "direct";
        startPlayback(nextMode, true);
      }
    } catch {
      const fallback = buildDemoExplanation(matrix);
      setTutorOutput(fallback);
      setTutorSource("demo");
      setTutorNotice("Network hiccup — displaying deterministic math analysis locally.");
    } finally {
      setAiLoading(false);
    }
  };

  const toggleOverlay = (key: keyof CanvasOverlays) => {
    setOverlays((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const isDeepSeekReady = hasServerKey || customApiKey.trim().length > 0;

  return (
    <div className="min-h-screen flex flex-col bg-[#060913] text-slate-100">
      {/* Top Studio Header */}
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-[#060913]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400/20 via-sky-500/20 to-amber-400/20 border border-sky-400/35 shadow-[0_0_20px_rgba(56,189,248,0.2)]">
              <Compass className="h-5 w-5 text-sky-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-white">EigenLens</h1>
                <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-mono uppercase tracking-wider text-sky-300">
                  AI + Math Lab
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Interactive Linear Algebra, Eigenlines &amp; 3-Step SVD Studio
              </p>
            </div>
          </div>

          {/* Curated Preset Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 max-w-full">
            {MATRIX_PRESETS.map((preset) => {
              const active = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handlePresetClick(preset.id)}
                  className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                    active
                      ? "border-sky-400/60 bg-sky-500/15 text-sky-200 shadow-[0_0_16px_rgba(56,189,248,0.18)]"
                      : "border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700 hover:bg-slate-800/80 hover:text-white"
                  }`}
                  title={preset.description}
                >
                  {preset.shortLabel}
                </button>
              );
            })}
          </div>

          {/* DeepSeek Status / Key Button */}
          <button
            type="button"
            onClick={() => {
              setKeyDraft(customApiKey);
              setBaseUrlDraft(customBaseUrl);
              setModelDraft(customModel);
              setKeyModalOpen(true);
            }}
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all cursor-pointer ${
              isDeepSeekReady
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                : "border-slate-700 bg-slate-900/80 text-slate-300 hover:border-sky-500/50 hover:text-white"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                isDeepSeekReady ? "bg-emerald-400 shadow-[0_0_8px_#34d399]" : "bg-amber-400"
              }`}
            />
            <KeyRound className="h-3.5 w-3.5" />
            <span key={isDeepSeekReady ? "ds-on" : "ds-demo"}>
              {isDeepSeekReady ? "DeepSeek Connected" : "Demo Engine · Set DeepSeek Key"}
            </span>
          </button>
        </div>
      </header>

      {/* Main Split Studio */}
      <main className="mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 gap-4 p-4 lg:grid-cols-12 lg:items-start">
        {/* LEFT: Interactive 2D Canvas + Timeline & Overlay Dock */}
        <section className="flex flex-col gap-3 lg:col-span-7 xl:col-span-8">
          <div className="h-[440px] sm:h-[500px] lg:h-[calc(100vh-210px)] lg:min-h-[460px] lg:max-h-[680px]">
            <TransformCanvas
              matrix={matrix}
              analysis={analysis}
              t={t}
              mode={mode}
              overlays={overlays}
              probeVec={probeVec}
              onMatrixChange={setMatrix}
              onMatrixDragStart={handleMatrixDragStart}
              onProbeChange={setProbeVec}
            />
          </div>

          {/* Bottom Canvas Playback & Overlay Control Bar */}
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-800/90 bg-[#0b1120] p-3.5">
            <div className="flex flex-wrap items-center gap-3">
              {/* Play / Pause — isolated elements + notranslate prevents browser auto-translate insertBefore crash */}
              <button
                type="button"
                translate="no"
                onClick={handleTogglePlay}
                className="notranslate inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 shadow-[0_0_20px_rgba(56,189,248,0.3)] transition hover:bg-sky-400 cursor-pointer"
              >
                <span className={isPlaying ? "inline-flex items-center gap-1.5" : "hidden"}>
                  <Pause className="h-3.5 w-3.5" />
                  <span>Pause</span>
                </span>
                <span className={isPlaying ? "hidden" : "inline-flex items-center gap-1.5"}>
                  <Play className="h-3.5 w-3.5" />
                  <span>Animate</span>
                </span>
              </button>

              {/* Direct vs SVD 3-Step Switch */}
              <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950/80 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    stopPlayback();
                    setMode("direct");
                    setT(1);
                  }}
                  className={`rounded-lg px-2.5 py-1.5 font-medium transition cursor-pointer ${
                    mode === "direct"
                      ? "bg-slate-800 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Direct (I → A)
                </button>
                <button
                  type="button"
                  onClick={() => startPlayback("svd", true)}
                  className={`rounded-lg px-2.5 py-1.5 font-medium transition cursor-pointer ${
                    mode === "svd"
                      ? "bg-pink-500/20 text-pink-200 border border-pink-500/35"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  SVD 3-Step (Vᵀ → Σ → U)
                </button>
              </div>

              {/* Scrubber */}
              <div className="flex flex-1 min-w-[160px] items-center gap-2.5">
                <span className="font-mono text-[11px] text-slate-400 w-10">
                  t={t.toFixed(2)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={t}
                  onChange={(e) => {
                    stopPlayback();
                    setT(Number.parseFloat(e.target.value));
                  }}
                  aria-label="Animation progress t"
                  className="eigen-slider flex-1"
                />
              </div>

              {/* Quick Reset */}
              <button
                type="button"
                translate="no"
                onClick={() => handlePresetClick("identity")}
                className="notranslate inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 hover:border-slate-700 hover:text-white cursor-pointer"
                title="Reset to Identity matrix"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
            </div>

            {/* Overlay Toggles */}
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/70 pt-2.5 text-[11px]">
              <span className="inline-flex items-center gap-1 text-slate-400 mr-1">
                <Eye className="h-3.5 w-3.5" />
                <span>Overlays:</span>
              </span>
              {(
                [
                  ["showGrid", "Grid", "sky"],
                  ["showArea", "Det Area", "emerald"],
                  ["showCircle", "SVD Ellipse", "pink"],
                  ["showEigen", "Eigenlines", "amber"],
                  ["showProbe", "Probe Vector v", "violet"],
                  ["snapGrid", "Snap 0.5", "slate"],
                ] as const
              ).map(([key, label, tone]) => {
                const on = overlays[key];
                const toneActive: Record<string, string> = {
                  sky: "border-sky-500/50 bg-sky-500/15 text-sky-200",
                  emerald: "border-emerald-500/50 bg-emerald-500/15 text-emerald-200",
                  pink: "border-pink-500/50 bg-pink-500/15 text-pink-200",
                  amber: "border-amber-500/50 bg-amber-500/15 text-amber-200",
                  violet: "border-violet-500/50 bg-violet-500/15 text-violet-200",
                  slate: "border-slate-500/60 bg-slate-700/40 text-slate-100",
                };
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleOverlay(key)}
                    className={`rounded-full border px-2.5 py-1 font-medium transition cursor-pointer ${
                      on
                        ? toneActive[tone]
                        : "border-slate-800 bg-slate-950/60 text-slate-500 hover:text-slate-300"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* RIGHT: Matrix Inspector + DeepSeek AI Tutor / Eigen & SVD / Challenges */}
        <aside className="flex flex-col gap-3.5 lg:col-span-5 xl:col-span-4 lg:h-[calc(100vh-92px)] lg:min-h-[580px] lg:max-h-[820px]">
          {/* Matrix Editor + Live Invariant Chips */}
          <div className="rounded-2xl border border-slate-800/90 bg-[#0b1120] p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Transformation Matrix A
                </span>
                {analysis.isSymmetric ? (
                  <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-mono text-emerald-300">
                    A = Aᵀ
                  </span>
                ) : null}
                {analysis.isOrthogonal ? (
                  <span className="rounded-full border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[10px] font-mono text-sky-300">
                    Orthogonal
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-2 text-[11px] font-mono">
                <span className="text-emerald-400">Col 1 = î&apos;</span>
                <span className="text-slate-600">·</span>
                <span className="text-sky-400">Col 2 = ĵ&apos;</span>
              </div>
            </div>

            {/* 2x2 Interactive Brackets */}
            <div className="flex items-center justify-center gap-2.5 rounded-xl border border-slate-800/80 bg-[#060913]/80 p-3">
              <div className="h-24 w-2 rounded-l-lg border-y-2 border-l-2 border-slate-500/70" />
              <div className="grid grid-cols-2 gap-2.5 flex-1 max-w-[260px]">
                {(
                  [
                    { key: "a", colColor: "text-emerald-300 border-emerald-500/35 focus:border-emerald-400" },
                    { key: "b", colColor: "text-sky-300 border-sky-500/35 focus:border-sky-400" },
                    { key: "c", colColor: "text-emerald-300 border-emerald-500/35 focus:border-emerald-400" },
                    { key: "d", colColor: "text-sky-300 border-sky-500/35 focus:border-sky-400" },
                  ] as const
                ).map(({ key, colColor }) => (
                  <div key={key} className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => nudgeEntry(key, -0.5)}
                      className="flex h-9 w-6 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-xs text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
                      aria-label={`Decrease ${key}`}
                    >
                      −
                    </button>
                    <input
                      type="number"
                      step={0.1}
                      min={-4}
                      max={4}
                      value={matrix[key]}
                      onChange={(e) => handleManualEntry(key, e.target.value)}
                      className={`h-9 w-full rounded-lg border bg-slate-950 px-2 text-center font-mono text-sm font-semibold outline-none transition ${colColor}`}
                    />
                    <button
                      type="button"
                      onClick={() => nudgeEntry(key, 0.5)}
                      className="flex h-9 w-6 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-xs text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
                      aria-label={`Increase ${key}`}
                    >
                      +
                    </button>
                  </div>
                ))}
              </div>
              <div className="h-24 w-2 rounded-r-lg border-y-2 border-r-2 border-slate-500/70" />
            </div>

            {/* 4 Live Mathematical Invariant Chips */}
            <div translate="no" className="notranslate mt-3 grid grid-cols-4 gap-2">
              <div className="rounded-xl border border-slate-800/80 bg-slate-950/70 p-2 text-center">
                <div className="text-[11px] font-mono text-slate-400">det(A)</div>
                <div
                  className={`mt-0.5 font-mono text-sm font-bold ${
                    analysis.isSingular
                      ? "text-rose-400"
                      : analysis.flipsOrientation
                        ? "text-rose-300"
                        : "text-emerald-300"
                  }`}
                >
                  {formatNum(analysis.determinant)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800/80 bg-slate-950/70 p-2 text-center">
                <div className="text-[11px] font-mono text-slate-400">tr(A)</div>
                <div className="mt-0.5 font-mono text-sm font-bold text-slate-100">
                  {formatNum(analysis.trace)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800/80 bg-slate-950/70 p-2 text-center">
                <div className="text-[11px] font-mono text-slate-400">Rank</div>
                <div
                  className={`mt-0.5 font-mono text-sm font-bold ${
                    analysis.rank < 2 ? "text-rose-400" : "text-sky-300"
                  }`}
                >
                  {analysis.rank} / 2
                </div>
              </div>
              <div className="rounded-xl border border-slate-800/80 bg-slate-950/70 p-2 text-center">
                <div className="text-[11px] font-mono text-slate-400">σ₁ / σ₂</div>
                <div className="mt-0.5 font-mono text-sm font-bold text-pink-300">
                  {formatNum(analysis.svd.sigma1, 1)} / {formatNum(analysis.svd.sigma2, 1)}
                </div>
              </div>
            </div>
          </div>

          {/* 3-Tab Panel: AI Tutor | Eigen & SVD | Challenges */}
          <div className="flex flex-1 flex-col rounded-2xl border border-slate-800/90 bg-[#0b1120] overflow-hidden">
            <div className="grid grid-cols-3 border-b border-slate-800/90 bg-slate-950/60 p-1.5 gap-1">
              {(
                [
                  { id: "tutor", label: "AI Tutor", icon: Sparkles },
                  { id: "math", label: "Eigen & SVD", icon: Layers },
                  {
                    id: "challenges",
                    label: `Challenges (${solvedIds.size}/${BUILTIN_CHALLENGES.length})`,
                    icon: Trophy,
                  },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className={`flex items-center justify-center gap-1.5 rounded-xl py-2 px-2 text-xs font-semibold transition cursor-pointer ${
                      active
                        ? "bg-slate-800/90 text-white shadow-sm"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* TAB 1: DEEPSEEK AI GEOMETRIC TUTOR */}
              {activeTab === "tutor" ? (
                <>
                  {/* Natural Language -> Matrix Form */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      callTutorApi("prompt-to-matrix");
                    }}
                    className="space-y-2"
                  >
                    <label
                      htmlFor="nl-matrix-input"
                      className="flex items-center justify-between text-xs font-medium text-slate-300"
                    >
                      <span>Describe a transformation (EN / 中文)</span>
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={() => callTutorApi("explain-current")}
                        className="inline-flex items-center gap-1 rounded-md border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-300 hover:bg-sky-500/20 disabled:opacity-50 cursor-pointer"
                      >
                        <Wand2 className="h-3 w-3" />
                        <span>Explain Live Matrix</span>
                      </button>
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="nl-matrix-input"
                        type="text"
                        value={promptInput}
                        onChange={(e) => setPromptInput(e.target.value)}
                        placeholder="e.g. Squash 2D onto y=x, or rotate 60° and shrink..."
                        className="flex-1 rounded-xl border border-slate-700/80 bg-[#060913] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-400"
                      />
                      <button
                        type="submit"
                        translate="no"
                        disabled={aiLoading || !promptInput.trim()}
                        className="notranslate inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 to-emerald-400 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:opacity-95 disabled:opacity-40 cursor-pointer"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span key={aiLoading ? "loading" : "go"}>{aiLoading ? "..." : "Go"}</span>
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_PROMPTS.map((q) => (
                        <button
                          key={q}
                          type="button"
                          disabled={aiLoading}
                          onClick={() => {
                            setPromptInput(q);
                            callTutorApi("prompt-to-matrix", q);
                          }}
                          className="rounded-full border border-slate-800 bg-slate-900/70 px-2.5 py-1 text-[10px] text-slate-400 hover:border-slate-700 hover:text-slate-200 transition cursor-pointer"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </form>

                  {/* Structured Tutor Card */}
                  <div className="rounded-xl border border-slate-800 bg-[#060913]/90 p-3.5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-sm font-semibold text-white">{tutorOutput.title}</h2>
                      <span
                        key={tutorSource}
                        translate="no"
                        className={`notranslate shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-mono ${
                          tutorSource === "deepseek"
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                            : "border-amber-500/35 bg-amber-500/10 text-amber-200"
                        }`}
                      >
                        <span>{tutorSource === "deepseek" ? "DeepSeek Live" : "Demo Engine"}</span>
                      </span>
                    </div>

                    {tutorNotice ? (
                      <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-2.5 py-1.5 text-[11px] text-amber-200/85">
                        {tutorNotice}
                      </div>
                    ) : null}

                    <p className="text-xs leading-relaxed text-slate-300">{tutorOutput.intuition}</p>

                    {/* Grounded KaTeX Math Steps */}
                    <div className="space-y-1.5 rounded-xl border border-slate-800/80 bg-slate-950/80 p-3 overflow-x-auto">
                      {tutorOutput.mathStepsLatex.map((latex, i) => (
                        <div key={`${i}-${latex.slice(0, 12)}`} className="text-sky-200 text-xs py-0.5">
                          <MathTex latex={latex} />
                        </div>
                      ))}
                    </div>

                    {/* Key Takeaway */}
                    <div className="rounded-lg border-l-2 border-emerald-400 bg-emerald-500/5 px-3 py-2">
                      <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-300">
                        Key Insight
                      </div>
                      <p className="mt-0.5 text-xs text-slate-200">{tutorOutput.keyTakeaway}</p>
                    </div>

                    <div className="grid grid-cols-1 gap-2 text-[11px]">
                      <div className="rounded-lg border border-slate-800/80 bg-slate-900/50 p-2.5">
                        <span className="font-semibold text-sky-300">Real-World Link: </span>
                        <span className="text-slate-300">{tutorOutput.realWorldConnection}</span>
                      </div>
                      <div className="rounded-lg border border-slate-800/80 bg-slate-900/50 p-2.5">
                        <span className="font-semibold text-amber-300">Try on Canvas: </span>
                        <span className="text-slate-300">{tutorOutput.tryThis}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => startPlayback("svd", true)}
                        className="rounded-lg border border-pink-500/35 bg-pink-500/10 px-2.5 py-1.5 text-[11px] font-medium text-pink-200 hover:bg-pink-500/20 cursor-pointer"
                      >
                        ▶ Watch SVD 3-Step
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setOverlays((prev) => ({ ...prev, showProbe: true }))
                        }
                        className="rounded-lg border border-violet-500/35 bg-violet-500/10 px-2.5 py-1.5 text-[11px] font-medium text-violet-200 hover:bg-violet-500/20 cursor-pointer"
                      >
                        + Show Probe Vector v
                      </button>
                    </div>
                  </div>
                </>
              ) : null}

              {/* TAB 2: EXACT EIGEN & SVD BREAKDOWN */}
              {activeTab === "math" ? (
                <div className="space-y-3.5 text-xs">
                  {/* Characteristic Equation */}
                  <div className="rounded-xl border border-slate-800 bg-[#060913] p-3.5 space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Characteristic Polynomial
                    </div>
                    <div className="overflow-x-auto py-1 text-sky-200">
                      <MathTex latex={`\\det(A - \\lambda I) = ${characteristicPolyLatex(matrix)}`} />
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono">
                      Discriminant Δ = tr² − 4·det ={" "}
                      <span
                        className={
                          analysis.eigen.discriminant < -1e-5
                            ? "text-sky-300"
                            : "text-amber-300"
                        }
                      >
                        {formatNum(analysis.eigen.discriminant)}
                      </span>
                    </div>
                  </div>

                  {/* Eigenpairs */}
                  <div className="rounded-xl border border-slate-800 bg-[#060913] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                        Eigenvalues &amp; Eigenvectors
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">
                        {analysis.eigen.type}
                      </span>
                    </div>

                    {analysis.eigen.complex ? (
                      <div className="space-y-1.5 text-sky-200">
                        <MathTex
                          latex={`\\lambda_{1,2} = ${formatNum(analysis.eigen.complex.real)} \\pm ${formatNum(analysis.eigen.complex.imag)}i`}
                        />
                        <div className="text-[11px] text-slate-300">
                          Modulus <MathTex latex={`|\\lambda| = ${formatNum(analysis.eigen.complex.modulus)}`} /> ·
                          Rotation <span className="font-mono text-sky-300">{formatNum(analysis.eigen.complex.rotationAngleDeg, 1)}°</span>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {analysis.eigen.realPairs.map((pair, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/70 px-3 py-2"
                          >
                            <MathTex
                              latex={`\\lambda_${idx + 1} = ${formatNum(pair.value)}`}
                              className="text-amber-300 font-semibold"
                            />
                            <MathTex
                              latex={`\\mathbf{v}_${idx + 1} = \\begin{bmatrix} ${formatNum(pair.vector.x)} \\\\ ${formatNum(pair.vector.y)} \\end{bmatrix}`}
                              className="text-slate-200"
                            />
                          </div>
                        ))}
                        {analysis.eigen.type === "repeated-defective" ? (
                          <p className="text-[11px] text-amber-200/85">
                            Algebraic multiplicity 2, geometric multiplicity 1 — only one eigenline exists (non-diagonalizable).
                          </p>
                        ) : null}
                      </div>
                    )}
                  </div>

                  {/* Exact SVD A = U Sigma V^T */}
                  <div className="rounded-xl border border-slate-800 bg-[#060913] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-pink-300">
                        Exact SVD (A = U Σ Vᵀ)
                      </span>
                      <button
                        type="button"
                        onClick={() => startPlayback("svd", true)}
                        className="rounded-md border border-pink-500/40 bg-pink-500/15 px-2 py-0.5 text-[10px] font-semibold text-pink-200 hover:bg-pink-500/25 cursor-pointer"
                      >
                        ▶ Animate 3 Steps
                      </button>
                    </div>
                    <div className="overflow-x-auto py-1 text-slate-200">
                      <MathTex
                        latex={`U = ${matrixToLatex(analysis.svd.u)}, \\; \\Sigma = \\begin{bmatrix} ${formatNum(analysis.svd.sigma1)} & 0 \\\\ 0 & ${formatNum(analysis.svd.sigma2)} \\end{bmatrix}`}
                      />
                    </div>
                    <div className="overflow-x-auto text-slate-300">
                      <MathTex
                        latex={`V^\\top = ${matrixToLatex({
                          a: analysis.svd.v.a,
                          b: analysis.svd.v.c,
                          c: analysis.svd.v.b,
                          d: analysis.svd.v.d,
                        })}`}
                      />
                    </div>
                    <div className="flex flex-wrap gap-3 text-[11px] font-mono text-slate-400 pt-1">
                      <span>
                        κ(A) ={" "}
                        <strong className="text-pink-300">
                          {analysis.svd.conditionNumber ? formatNum(analysis.svd.conditionNumber) : "∞"}
                        </strong>
                      </span>
                      <span>
                        Orientation:{" "}
                        <strong className={analysis.svd.hasReflection ? "text-rose-300" : "text-emerald-300"}>
                          {analysis.svd.hasReflection ? "Flipped (det U = −1)" : "Preserved"}
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* TAB 3: INTERACTIVE DRAG CHALLENGES */}
              {activeTab === "challenges" ? (
                <div className="space-y-3">
                  <p className="text-xs text-slate-400">
                    Drag <span className="font-mono text-emerald-400">î&apos;</span> and{" "}
                    <span className="font-mono text-sky-400">ĵ&apos;</span> directly on the canvas to satisfy each geometric condition in real time.
                  </p>

                  {BUILTIN_CHALLENGES.map((ch) => {
                    const liveEval = ch.evaluate(analysis);
                    const solved = solvedIds.has(ch.id) || liveEval.passed;
                    return (
                      <div
                        key={ch.id}
                        className={`rounded-xl border p-3.5 transition ${
                          solved
                            ? "border-emerald-500/45 bg-emerald-500/10"
                            : "border-slate-800 bg-[#060913]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="text-xs font-semibold text-white">{ch.title}</h3>
                              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                                {ch.difficulty}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                              {ch.prompt}
                            </p>
                          </div>
                          {solved ? (
                            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                          ) : null}
                        </div>

                        <div
                          className={`mt-2.5 rounded-lg px-2.5 py-1.5 font-mono text-[11px] ${
                            liveEval.passed
                              ? "bg-emerald-500/15 text-emerald-200"
                              : "bg-slate-900/90 text-slate-400"
                          }`}
                        >
                          {liveEval.progressText}
                        </div>

                        <div className="mt-2 flex items-center justify-between">
                          <span className="text-[10px] font-mono text-slate-500">
                            Goal: {ch.targetDescription}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedHintId((prev) => (prev === ch.id ? null : ch.id))
                            }
                            className="text-[11px] text-sky-400 hover:underline cursor-pointer"
                          >
                            <span key={revealedHintId === ch.id ? "hide" : "show"}>
                              {revealedHintId === ch.id ? "Hide Hint" : "Show Hint"}
                            </span>
                          </button>
                        </div>

                        {revealedHintId === ch.id ? (
                          <p className="mt-2 rounded-lg border border-sky-500/25 bg-sky-500/5 p-2 text-[11px] text-sky-200">
                            💡 {ch.hint}
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </div>
        </aside>
      </main>

      {/* DeepSeek API Key Modal (Optional Client-Side Session Key) */}
      {keyModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#0b1120] p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-sky-400" />
                <h2 className="text-sm font-semibold text-white">DeepSeek API Configuration</h2>
              </div>
              <button
                type="button"
                onClick={() => setKeyModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-slate-300">
              {hasServerKey
                ? "A server-side DEEPSEEK_API_KEY is already active. You can optionally override it for this browser session below."
                : "EigenLens works out-of-the-box with its deterministic Demo Engine. To enable live DeepSeek reasoning, set DEEPSEEK_API_KEY in .env.local (or Vercel Env Vars), or paste a session key below."}
            </p>

            <div translate="no" className="notranslate space-y-3">
              {/* Provider Quick Presets */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-400">Provider Preset</div>
                <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                  {(
                    [
                      {
                        name: "DeepSeek Official",
                        url: "https://api.deepseek.com",
                        model: "deepseek-chat",
                      },
                      {
                        name: "SiliconFlow",
                        url: "https://api.siliconflow.cn/v1",
                        model: "deepseek-ai/DeepSeek-V3",
                      },
                      {
                        name: "Aliyun Bailian",
                        url: "https://dashscope.aliyuncs.com/compatible-mode/v1",
                        model: "deepseek-v3",
                      },
                    ] as const
                  ).map((prov) => (
                    <button
                      key={prov.name}
                      type="button"
                      onClick={() => {
                        setBaseUrlDraft(prov.url);
                        setModelDraft(prov.model);
                      }}
                      className={`rounded-lg border px-2 py-1.5 font-medium transition cursor-pointer ${
                        baseUrlDraft === prov.url
                          ? "border-sky-400/60 bg-sky-500/15 text-sky-200"
                          : "border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {prov.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="deepseek-key-input" className="text-[11px] font-medium text-slate-400">
                  API Key (kept only in browser memory, never saved to disk)
                </label>
                <input
                  id="deepseek-key-input"
                  type="password"
                  value={keyDraft}
                  onChange={(e) => setKeyDraft(e.target.value)}
                  placeholder="sk-..."
                  className="w-full rounded-xl border border-slate-700 bg-[#060913] px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-sky-400"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="deepseek-url-input" className="text-[11px] font-medium text-slate-400">
                    Base URL
                  </label>
                  <input
                    id="deepseek-url-input"
                    type="text"
                    value={baseUrlDraft}
                    onChange={(e) => setBaseUrlDraft(e.target.value)}
                    placeholder="https://api.deepseek.com"
                    className="w-full rounded-xl border border-slate-700 bg-[#060913] px-2.5 py-2 font-mono text-[11px] text-slate-200 outline-none focus:border-sky-400"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="deepseek-model-input" className="text-[11px] font-medium text-slate-400">
                    Model ID
                  </label>
                  <input
                    id="deepseek-model-input"
                    type="text"
                    value={modelDraft}
                    onChange={(e) => setModelDraft(e.target.value)}
                    placeholder="deepseek-chat"
                    className="w-full rounded-xl border border-slate-700 bg-[#060913] px-2.5 py-2 font-mono text-[11px] text-slate-200 outline-none focus:border-sky-400"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  setCustomApiKey("");
                  setKeyDraft("");
                  setKeyModalOpen(false);
                }}
                className="rounded-lg border border-slate-800 px-3 py-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Use Demo Engine
              </button>
              <button
                type="button"
                onClick={() => {
                  setCustomApiKey(keyDraft.trim());
                  setCustomBaseUrl(baseUrlDraft.trim() || "https://api.deepseek.com");
                  setCustomModel(modelDraft.trim() || "deepseek-chat");
                  setKeyModalOpen(false);
                }}
                className="rounded-lg bg-sky-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 cursor-pointer"
              >
                Save Session Key
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
