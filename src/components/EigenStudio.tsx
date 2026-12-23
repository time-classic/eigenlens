"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  CheckCircle2,
  Compass,
  Eye,
  KeyRound,
  Layers,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Sun,
  Trophy,
  Wand2,
  X,
} from "lucide-react";
import {
  Matrix2,
  Vec2,
  analyzeComposition,
  analyzeMatrix,
  characteristicPolyLatex,
  clamp,
  formatNum,
  matrixToLatex,
  roundNice,
} from "@/lib/math/linearAlgebra";
import { BUILTIN_CHALLENGES, COMPOSITION_PRESETS, MATRIX_PRESETS } from "@/lib/math/presets";
import { buildDemoExplanation } from "@/lib/ai/demoFallback";
import { TutorApiResponse, TutorResult } from "@/lib/ai/tutorTypes";
import { CanvasMode, CanvasOverlays, StudioTheme, TransformCanvas } from "./TransformCanvas";
import { MathTex } from "./MathTex";

type InspectorTab = "tutor" | "compose" | "math" | "challenges";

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
  const [theme, setTheme] = useState<StudioTheme>("light");
  const [matrix, setMatrix] = useState<Matrix2>({ a: 2, b: 1, c: 1, d: 2 });
  const [matrixB, setMatrixB] = useState<Matrix2>({ a: 1, b: 1, c: 0, d: 1 });
  const [composeOrder, setComposeOrder] = useState<"BA" | "AB">("BA");
  const [showComposeGhost, setShowComposeGhost] = useState<boolean>(true);
  const [activeComposePresetId, setActiveComposePresetId] = useState<string | null>(null);
  const [t, setT] = useState<number>(1);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [mode, setMode] = useState<CanvasMode>("direct");
  const [activePresetId, setActivePresetId] = useState<string | null>("symmetric-stretch");
  const [probeVec, setProbeVec] = useState<Vec2>({ x: 1.4, y: 0.4 });

  const [overlays, setOverlays] = useState<CanvasOverlays>({
    showGrid: true,
    showArea: true,
    showHouse: true,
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

  // Load saved theme preference (defaults to crisp Light Paper mode)
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("eigenlens-theme");
      if (saved === "dark" || saved === "light") {
        setTheme(saved);
        document.documentElement.classList.toggle("dark", saved === "dark");
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next: StudioTheme = prev === "light" ? "dark" : "light";
      document.documentElement.classList.toggle("dark", next === "dark");
      try {
        window.localStorage.setItem("eigenlens-theme", next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const analysis = useMemo(() => analyzeMatrix(matrix), [matrix]);
  const compositionAnalysis = useMemo(
    () => analyzeComposition(matrix, matrixB),
    [matrix, matrixB]
  );
  const effectiveMatrix = useMemo(
    () =>
      mode === "compose"
        ? composeOrder === "BA"
          ? compositionAnalysis.ba
          : compositionAnalysis.ab
        : matrix,
    [mode, composeOrder, compositionAnalysis, matrix]
  );
  const effectiveAnalysis = useMemo(
    () => (mode === "compose" ? analyzeMatrix(effectiveMatrix) : analysis),
    [mode, effectiveMatrix, analysis]
  );
  const composeConfig = useMemo(
    () => ({
      matrixB,
      order: composeOrder,
      analysis: compositionAnalysis,
      showGhost: showComposeGhost,
    }),
    [matrixB, composeOrder, compositionAnalysis, showComposeGhost]
  );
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

  // Smooth requestAnimationFrame playback for Direct (I -> A), SVD 3-Step, and Compose (B·A / A·B)
  const startPlayback = useCallback(
    (targetMode: CanvasMode, startFromZero = true) => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      setMode(targetMode);
      setIsPlaying(true);

      const durationMs =
        targetMode === "svd" ? 3600 : targetMode === "compose" ? 2800 : 1500;
      const initialT = startFromZero ? 0 : t >= 0.99 ? 0 : t;
      const startTime = performance.now() - initialT * durationMs;

      const tick = (now: number) => {
        const linear = clamp((now - startTime) / durationMs, 0, 1);
        let eased = linear;
        if (targetMode === "direct") {
          eased = easeInOutCubic(linear);
        } else if (targetMode === "compose") {
          eased =
            linear <= 0.5
              ? 0.5 * easeInOutCubic(linear * 2)
              : 0.5 + 0.5 * easeInOutCubic((linear - 0.5) * 2);
        }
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
    setMode((prev) => (prev === "compose" ? "compose" : "direct"));
    setT(1);
    setActivePresetId(null);
    setActiveComposePresetId(null);
    setHasModifiedMatrix(true);
    setMatrix((prev) => ({ ...prev, [key]: clamp(roundNice(parsed, 2), -4, 4) }));
  };

  const nudgeEntry = (key: keyof Matrix2, delta: number) => {
    stopPlayback();
    setMode((prev) => (prev === "compose" ? "compose" : "direct"));
    setT(1);
    setActivePresetId(null);
    setActiveComposePresetId(null);
    setHasModifiedMatrix(true);
    setMatrix((prev) => ({
      ...prev,
      [key]: clamp(roundNice(prev[key] + delta, 2), -4, 4),
    }));
  };

  const handleManualEntryB = (key: keyof Matrix2, raw: string) => {
    const parsed = Number.parseFloat(raw);
    if (!Number.isFinite(parsed)) return;
    stopPlayback();
    setMode("compose");
    setT(1);
    setActiveComposePresetId(null);
    setMatrixB((prev) => ({ ...prev, [key]: clamp(roundNice(parsed, 2), -4, 4) }));
  };

  const nudgeEntryB = (key: keyof Matrix2, delta: number) => {
    stopPlayback();
    setMode("compose");
    setT(1);
    setActiveComposePresetId(null);
    setMatrixB((prev) => ({
      ...prev,
      [key]: clamp(roundNice(prev[key] + delta, 2), -4, 4),
    }));
  };

  const handleComposePreset = (presetId: string) => {
    const preset = COMPOSITION_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(null);
    setActiveComposePresetId(preset.id);
    setMatrix(preset.matrixA);
    setMatrixB(preset.matrixB);
    setComposeOrder("BA");
    setActiveTab("compose");
    startPlayback("compose", true);
  };

  const handleSwapComposeOrder = () => {
    setComposeOrder((prev) => (prev === "BA" ? "AB" : "BA"));
    startPlayback("compose", true);
  };

  const callTutorApi = async (
    action: "prompt-to-matrix" | "explain-current",
    customPrompt?: string,
    targetMatrixOverride?: Matrix2
  ) => {
    const promptText = (customPrompt ?? promptInput).trim();
    if (action === "prompt-to-matrix" && !promptText) return;
    const matrixPayload = targetMatrixOverride ?? (mode === "compose" ? effectiveMatrix : matrix);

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
          matrix: matrixPayload,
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
      const fallback = buildDemoExplanation(matrixPayload);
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
    <div className="min-h-screen flex flex-col bg-[#f4f6fb] text-slate-900 dark:bg-black dark:text-slate-100 transition-colors duration-200">
      {/* Top Studio Header */}
      <header className="sticky top-0 z-20 border-b border-slate-200/90 bg-white/90 backdrop-blur-xl dark:border-zinc-800/90 dark:bg-black/90">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-50 via-sky-50 to-amber-50 border border-sky-200 shadow-xs dark:from-[#83c167]/20 dark:via-[#58c4dd]/20 dark:to-[#f4d03f]/20 dark:border-[#58c4dd]/40">
              <Compass className="h-5 w-5 text-sky-600 dark:text-[#58c4dd]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                  EigenLens
                </h1>
                <span className="rounded-md border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-mono font-semibold uppercase tracking-wider text-sky-700 dark:border-[#58c4dd]/35 dark:bg-[#58c4dd]/10 dark:text-[#58c4dd]">
                  AI + Math Lab
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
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
                      ? "border-sky-500/70 bg-sky-50 text-sky-700 shadow-xs dark:border-[#58c4dd]/70 dark:bg-[#58c4dd]/15 dark:text-[#86d7ea]"
                      : "border-slate-200 bg-slate-50/70 text-slate-600 hover:border-slate-300 hover:bg-white hover:text-slate-900 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-white"
                  }`}
                  title={preset.description}
                >
                  {preset.shortLabel}
                </button>
              );
            })}
          </div>

          {/* Right Controls: Theme Switcher + DeepSeek Status */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              translate="no"
              onClick={toggleTheme}
              className="notranslate inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-white dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 cursor-pointer"
              title="Switch between Crisp Light Paper and 3Blue1Brown Dark Chalkboard"
            >
              <span className={theme === "light" ? "inline-flex items-center gap-1.5" : "hidden"}>
                <Moon className="h-3.5 w-3.5 text-slate-600" />
                <span>3B1B Dark</span>
              </span>
              <span className={theme === "dark" ? "inline-flex items-center gap-1.5" : "hidden"}>
                <Sun className="h-3.5 w-3.5 text-[#f4d03f]" />
                <span>Light Paper</span>
              </span>
            </button>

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
                  ? "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100/70 dark:border-[#83c167]/45 dark:bg-[#83c167]/15 dark:text-[#a8db92] dark:hover:bg-[#83c167]/25"
                  : "border-slate-200 bg-white text-slate-700 hover:border-sky-400 hover:text-slate-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-[#58c4dd]/60 dark:hover:text-white"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  isDeepSeekReady
                    ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.6)] dark:bg-[#83c167]"
                    : "bg-amber-400"
                }`}
              />
              <KeyRound className="h-3.5 w-3.5" />
              <span key={isDeepSeekReady ? "ds-on" : "ds-demo"}>
                {isDeepSeekReady ? "DeepSeek Connected" : "Demo Engine · Set Key"}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Studio */}
      <main className="mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 gap-4 p-4 lg:grid-cols-12 lg:items-start">
        {/* LEFT: Interactive 2D Canvas + Timeline & Overlay Dock */}
        <section className="flex flex-col gap-3 lg:col-span-7 xl:col-span-8">
          <div className="h-[440px] sm:h-[500px] lg:h-[calc(100vh-210px)] lg:min-h-[460px] lg:max-h-[680px]">
            <TransformCanvas
              matrix={matrix}
              analysis={effectiveAnalysis}
              t={t}
              mode={mode}
              theme={theme}
              compose={composeConfig}
              overlays={overlays}
              probeVec={probeVec}
              onMatrixChange={setMatrix}
              onMatrixDragStart={handleMatrixDragStart}
              onProbeChange={setProbeVec}
            />
          </div>

          {/* Bottom Canvas Playback & Overlay Control Bar */}
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs dark:border-zinc-800 dark:bg-[#0b0d12]">
            <div className="flex flex-wrap items-center gap-3">
              {/* Play / Pause */}
              <button
                type="button"
                translate="no"
                onClick={handleTogglePlay}
                className="notranslate inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-700 dark:bg-[#58c4dd] dark:text-black dark:hover:bg-[#73cfe5] cursor-pointer"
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

              {/* Direct vs SVD 3-Step vs Compose Switch */}
              <div
                translate="no"
                className="notranslate inline-flex rounded-xl border border-slate-200 bg-slate-100/90 p-0.5 text-xs dark:border-zinc-800 dark:bg-black"
              >
                <button
                  type="button"
                  onClick={() => {
                    stopPlayback();
                    setMode("direct");
                    setT(1);
                  }}
                  className={`rounded-lg px-2.5 py-1.5 font-medium transition cursor-pointer ${
                    mode === "direct"
                      ? "bg-white text-slate-900 shadow-xs dark:bg-zinc-800 dark:text-white"
                      : "text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                  }`}
                >
                  <span>Direct (I → A)</span>
                </button>
                <button
                  type="button"
                  onClick={() => startPlayback("svd", true)}
                  className={`rounded-lg px-2.5 py-1.5 font-medium transition cursor-pointer ${
                    mode === "svd"
                      ? "bg-pink-50 text-pink-700 border border-pink-300 shadow-xs dark:bg-pink-500/20 dark:text-pink-200 dark:border-pink-500/40"
                      : "text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                  }`}
                >
                  <span>SVD 3-Step</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("compose");
                    startPlayback("compose", true);
                  }}
                  className={`rounded-lg px-2.5 py-1.5 font-medium transition cursor-pointer ${
                    mode === "compose"
                      ? "bg-orange-50 text-orange-700 border border-orange-300 shadow-xs dark:bg-orange-500/20 dark:text-orange-200 dark:border-orange-500/40"
                      : "text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                  }`}
                >
                  <span>{composeOrder === "BA" ? "Compose B·A" : "Compose A·B"}</span>
                </button>
              </div>

              {/* Scrubber */}
              <div className="flex flex-1 min-w-[160px] items-center gap-2.5">
                <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400 w-10">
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
                className="notranslate inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:border-slate-300 hover:bg-white hover:text-slate-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-white cursor-pointer"
                title="Reset to Identity matrix"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
            </div>

            {/* Overlay Toggles */}
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-2.5 text-[11px] dark:border-zinc-800/80">
              <span className="inline-flex items-center gap-1 text-slate-500 dark:text-zinc-400 mr-1">
                <Eye className="h-3.5 w-3.5" />
                <span>Overlays:</span>
              </span>
              {(
                [
                  ["showGrid", "Grid", "sky"],
                  ["showArea", "Det Area", "emerald"],
                  ["showHouse", "House", "teal"],
                  ["showCircle", "SVD Ellipse", "pink"],
                  ["showEigen", "Eigenlines", "amber"],
                  ["showProbe", "Probe v", "violet"],
                  ["snapGrid", "Snap 0.5", "slate"],
                ] as const
              ).map(([key, label, tone]) => {
                const on = overlays[key];
                const toneActive: Record<string, string> = {
                  sky: "border-sky-300 bg-sky-50 text-sky-800 dark:border-[#58c4dd]/55 dark:bg-[#58c4dd]/15 dark:text-[#86d7ea]",
                  emerald:
                    "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-[#83c167]/55 dark:bg-[#83c167]/15 dark:text-[#a8db92]",
                  teal: "border-teal-300 bg-teal-50 text-teal-800 dark:border-teal-400/55 dark:bg-teal-500/15 dark:text-teal-200",
                  pink: "border-pink-300 bg-pink-50 text-pink-800 dark:border-pink-500/50 dark:bg-pink-500/15 dark:text-pink-200",
                  amber:
                    "border-amber-300 bg-amber-50 text-amber-800 dark:border-[#f4d03f]/55 dark:bg-[#f4d03f]/15 dark:text-[#f7dc6f]",
                  violet:
                    "border-violet-300 bg-violet-50 text-violet-800 dark:border-violet-500/50 dark:bg-violet-500/15 dark:text-violet-200",
                  slate:
                    "border-slate-400 bg-slate-200/80 text-slate-900 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100",
                };
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleOverlay(key)}
                    className={`rounded-full border px-2.5 py-1 font-medium transition cursor-pointer ${
                      on
                        ? toneActive[tone]
                        : "border-slate-200 bg-slate-50 text-slate-400 hover:text-slate-600 dark:border-zinc-800 dark:bg-black/60 dark:text-zinc-500 dark:hover:text-zinc-300"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* RIGHT: Matrix Inspector + DeepSeek AI Tutor / Compose / Eigen & SVD / Challenges */}
        <aside className="flex flex-col gap-3.5 lg:col-span-5 xl:col-span-4 lg:h-[calc(100vh-92px)] lg:min-h-[580px] lg:max-h-[820px]">
          {/* Matrix Editor + Live Invariant Chips */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-[#0b0d12]">
            <div className="flex items-center justify-between mb-3 gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  Matrix A
                </span>
                {analysis.isSymmetric ? (
                  <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-mono font-medium text-emerald-700 dark:border-[#83c167]/40 dark:bg-[#83c167]/10 dark:text-[#a8db92]">
                    A = Aᵀ
                  </span>
                ) : null}
                {analysis.isOrthogonal ? (
                  <span className="rounded-full border border-sky-300 bg-sky-50 px-2 py-0.5 text-[10px] font-mono font-medium text-sky-700 dark:border-[#58c4dd]/40 dark:bg-[#58c4dd]/10 dark:text-[#86d7ea]">
                    Orthogonal
                  </span>
                ) : null}
              </div>
              <div translate="no" className="notranslate flex items-center gap-1.5 text-[11px] font-mono shrink-0">
                <span className="font-semibold text-emerald-600 dark:text-[#83c167]">Col 1 = î&apos;</span>
                <span className="text-slate-300 dark:text-zinc-600">·</span>
                <span className="font-semibold text-sky-600 dark:text-[#58c4dd]">Col 2 = ĵ&apos;</span>
              </div>
            </div>

            {/* 2x2 Interactive Brackets */}
            <div className="flex items-center justify-center gap-2.5 rounded-xl border border-slate-200/90 bg-slate-50/80 p-3 dark:border-zinc-800 dark:bg-black/80">
              <div className="h-24 w-2 rounded-l-lg border-y-2 border-l-2 border-slate-400 dark:border-zinc-500" />
              <div className="grid grid-cols-2 gap-2.5 flex-1 max-w-[260px]">
                {(
                  [
                    {
                      key: "a",
                      colColor:
                        "text-emerald-700 border-emerald-300 focus:border-emerald-500 dark:text-[#a8db92] dark:border-[#83c167]/40 dark:focus:border-[#83c167]",
                    },
                    {
                      key: "b",
                      colColor:
                        "text-sky-700 border-sky-300 focus:border-sky-500 dark:text-[#86d7ea] dark:border-[#58c4dd]/40 dark:focus:border-[#58c4dd]",
                    },
                    {
                      key: "c",
                      colColor:
                        "text-emerald-700 border-emerald-300 focus:border-emerald-500 dark:text-[#a8db92] dark:border-[#83c167]/40 dark:focus:border-[#83c167]",
                    },
                    {
                      key: "d",
                      colColor:
                        "text-sky-700 border-sky-300 focus:border-sky-500 dark:text-[#86d7ea] dark:border-[#58c4dd]/40 dark:focus:border-[#58c4dd]",
                    },
                  ] as const
                ).map(({ key, colColor }) => (
                  <div key={key} className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => nudgeEntry(key, -0.5)}
                      className="flex h-9 w-6 items-center justify-center rounded-lg border border-slate-200 bg-white text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white cursor-pointer"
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
                      className={`h-9 w-full rounded-lg border bg-white px-2 text-center font-mono text-sm font-semibold outline-none transition dark:bg-zinc-950 ${colColor}`}
                    />
                    <button
                      type="button"
                      onClick={() => nudgeEntry(key, 0.5)}
                      className="flex h-9 w-6 items-center justify-center rounded-lg border border-slate-200 bg-white text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white cursor-pointer"
                      aria-label={`Increase ${key}`}
                    >
                      +
                    </button>
                  </div>
                ))}
              </div>
              <div className="h-24 w-2 rounded-r-lg border-y-2 border-r-2 border-slate-400 dark:border-zinc-500" />
            </div>

            {/* 4 Live Mathematical Invariant Chips */}
            <div translate="no" className="notranslate mt-3 grid grid-cols-4 gap-2">
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/90 p-2 text-center dark:border-zinc-800 dark:bg-black/70">
                <div className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">
                  {mode === "compose" ? (composeOrder === "BA" ? "det(BA)" : "det(AB)") : "det(A)"}
                </div>
                <div
                  className={`mt-0.5 font-mono text-sm font-bold ${
                    effectiveAnalysis.isSingular || effectiveAnalysis.flipsOrientation
                      ? "text-rose-600 dark:text-[#fc6255]"
                      : "text-emerald-600 dark:text-[#83c167]"
                  }`}
                >
                  {formatNum(effectiveAnalysis.determinant)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/90 p-2 text-center dark:border-zinc-800 dark:bg-black/70">
                <div className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">
                  {mode === "compose" ? (composeOrder === "BA" ? "tr(BA)" : "tr(AB)") : "tr(A)"}
                </div>
                <div className="mt-0.5 font-mono text-sm font-bold text-slate-800 dark:text-slate-100">
                  {formatNum(effectiveAnalysis.trace)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/90 p-2 text-center dark:border-zinc-800 dark:bg-black/70">
                <div className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">Rank</div>
                <div
                  className={`mt-0.5 font-mono text-sm font-bold ${
                    effectiveAnalysis.rank < 2
                      ? "text-rose-600 dark:text-[#fc6255]"
                      : "text-sky-600 dark:text-[#58c4dd]"
                  }`}
                >
                  {effectiveAnalysis.rank} / 2
                </div>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/90 p-2 text-center dark:border-zinc-800 dark:bg-black/70">
                <div className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">σ₁ / σ₂</div>
                <div className="mt-0.5 font-mono text-sm font-bold text-pink-600 dark:text-pink-300">
                  {formatNum(effectiveAnalysis.svd.sigma1, 1)} / {formatNum(effectiveAnalysis.svd.sigma2, 1)}
                </div>
              </div>
            </div>
          </div>

          {/* 4-Tab Panel: AI Tutor | Compose B·A | Eigen & SVD | Challenges */}
          <div className="flex flex-1 flex-col rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden dark:border-zinc-800 dark:bg-[#0b0d12]">
            <div
              translate="no"
              className="notranslate grid grid-cols-4 border-b border-slate-200/90 bg-slate-100/80 p-1.5 gap-1 dark:border-zinc-800 dark:bg-black/80"
            >
              {(
                [
                  { id: "tutor", label: "AI Tutor", icon: Sparkles },
                  { id: "compose", label: "B·A vs A·B", icon: ArrowLeftRight },
                  { id: "math", label: "Eigen/SVD", icon: Layers },
                  {
                    id: "challenges",
                    label: `${solvedIds.size}/${BUILTIN_CHALLENGES.length} Quiz`,
                    icon: Trophy,
                  },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setActiveTab(id);
                      if (id === "compose" && mode !== "compose") {
                        startPlayback("compose", true);
                      }
                    }}
                    className={`flex items-center justify-center gap-1 rounded-xl py-2 px-1.5 text-[11px] font-semibold transition cursor-pointer ${
                      active
                        ? id === "compose"
                          ? "bg-orange-50 text-orange-700 border border-orange-300 shadow-xs dark:bg-orange-500/20 dark:text-orange-200 dark:border-orange-500/35"
                          : "bg-white text-slate-900 shadow-xs dark:bg-zinc-800 dark:text-white"
                        : "text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200"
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
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      callTutorApi("prompt-to-matrix");
                    }}
                    className="space-y-2"
                  >
                    <label
                      htmlFor="nl-matrix-input"
                      className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-zinc-300"
                    >
                      <span>Describe a transformation (EN / 中文)</span>
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={() => callTutorApi("explain-current")}
                        className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700 hover:bg-sky-100 disabled:opacity-50 dark:border-[#58c4dd]/35 dark:bg-[#58c4dd]/10 dark:text-[#86d7ea] dark:hover:bg-[#58c4dd]/20 cursor-pointer"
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
                        className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-sky-500 focus:bg-white dark:border-zinc-700 dark:bg-black dark:text-slate-100 dark:placeholder:text-zinc-500 dark:focus:border-[#58c4dd] dark:focus:bg-zinc-950"
                      />
                      <button
                        type="submit"
                        translate="no"
                        disabled={aiLoading || !promptInput.trim()}
                        className="notranslate inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-sky-700 disabled:opacity-40 dark:bg-gradient-to-r dark:from-[#58c4dd] dark:to-[#83c167] dark:text-black cursor-pointer"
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
                          className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] text-slate-600 hover:border-slate-300 hover:bg-white hover:text-slate-900 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 transition cursor-pointer"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </form>

                  {/* Structured Tutor Card */}
                  <div className="rounded-xl border border-slate-200/90 bg-slate-50/75 p-3.5 space-y-3 dark:border-zinc-800 dark:bg-black/80">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                        {tutorOutput.title}
                      </h2>
                      <span
                        key={tutorSource}
                        translate="no"
                        className={`notranslate shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-mono font-medium ${
                          tutorSource === "deepseek"
                            ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-[#83c167]/45 dark:bg-[#83c167]/15 dark:text-[#a8db92]"
                            : "border-amber-300 bg-amber-50 text-amber-800 dark:border-[#f4d03f]/40 dark:bg-[#f4d03f]/10 dark:text-[#f7dc6f]"
                        }`}
                      >
                        <span>{tutorSource === "deepseek" ? "DeepSeek Live" : "Demo Engine"}</span>
                      </span>
                    </div>

                    {tutorNotice ? (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200/90">
                        {tutorNotice}
                      </div>
                    ) : null}

                    <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
                      {tutorOutput.intuition}
                    </p>

                    {/* Grounded KaTeX Math Steps */}
                    <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3 overflow-x-auto dark:border-zinc-800 dark:bg-zinc-950">
                      {tutorOutput.mathStepsLatex.map((latex, i) => (
                        <div
                          key={`${i}-${latex.slice(0, 12)}`}
                          className="text-sky-900 dark:text-[#86d7ea] text-xs py-0.5"
                        >
                          <MathTex latex={latex} />
                        </div>
                      ))}
                    </div>

                    {/* Key Takeaway */}
                    <div className="rounded-lg border-l-2 border-emerald-500 bg-emerald-50/70 px-3 py-2 dark:border-[#83c167] dark:bg-[#83c167]/10">
                      <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-emerald-700 dark:text-[#a8db92]">
                        Key Insight
                      </div>
                      <p className="mt-0.5 text-xs text-slate-800 dark:text-zinc-200">
                        {tutorOutput.keyTakeaway}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 gap-2 text-[11px]">
                      <div className="rounded-lg border border-slate-200/80 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-900/60">
                        <span className="font-semibold text-sky-700 dark:text-[#58c4dd]">
                          Real-World Link:{" "}
                        </span>
                        <span className="text-slate-600 dark:text-zinc-300">
                          {tutorOutput.realWorldConnection}
                        </span>
                      </div>
                      <div className="rounded-lg border border-slate-200/80 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-900/60">
                        <span className="font-semibold text-amber-700 dark:text-[#f4d03f]">
                          Try on Canvas:{" "}
                        </span>
                        <span className="text-slate-600 dark:text-zinc-300">
                          {tutorOutput.tryThis}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => startPlayback("svd", true)}
                        className="rounded-lg border border-pink-200 bg-pink-50 px-2.5 py-1.5 text-[11px] font-medium text-pink-700 hover:bg-pink-100 dark:border-pink-500/35 dark:bg-pink-500/10 dark:text-pink-200 dark:hover:bg-pink-500/20 cursor-pointer"
                      >
                        ▶ Watch SVD 3-Step
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setOverlays((prev) => ({ ...prev, showProbe: true }))
                        }
                        className="rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1.5 text-[11px] font-medium text-violet-700 hover:bg-violet-100 dark:border-violet-500/35 dark:bg-violet-500/10 dark:text-violet-200 dark:hover:bg-violet-500/20 cursor-pointer"
                      >
                        + Show Probe Vector v
                      </button>
                    </div>
                  </div>
                </>
              ) : null}

              {/* TAB 2: MATRIX COMPOSITION B·A vs A·B */}
              {activeTab === "compose" ? (
                <div className="space-y-3 text-xs">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400">
                      <span>Classic Non-Commutative Pairs</span>
                      <button
                        type="button"
                        onClick={() => setShowComposeGhost((prev) => !prev)}
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition cursor-pointer ${
                          showComposeGhost
                            ? "border-orange-300 bg-orange-50 text-orange-700 dark:border-orange-400/50 dark:bg-orange-500/15 dark:text-orange-200"
                            : "border-slate-200 bg-slate-100 text-slate-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-500"
                        }`}
                      >
                        <span key={showComposeGhost ? "ghost-on" : "ghost-off"}>
                          {showComposeGhost ? "Ghost Overlay: ON" : "Ghost Overlay: OFF"}
                        </span>
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {COMPOSITION_PRESETS.map((cp) => {
                        const active = activeComposePresetId === cp.id;
                        return (
                          <button
                            key={cp.id}
                            type="button"
                            onClick={() => handleComposePreset(cp.id)}
                            className={`rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-medium transition cursor-pointer ${
                              active
                                ? "border-orange-400 bg-orange-50 text-orange-800 dark:border-orange-400/60 dark:bg-orange-500/15 dark:text-orange-200"
                                : "border-slate-200 bg-slate-50/80 text-slate-700 hover:border-slate-300 hover:bg-white dark:border-zinc-800 dark:bg-black dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-900 dark:hover:text-white"
                            }`}
                          >
                            <div className="truncate">{cp.name}</div>
                            <div className="text-[10px] text-slate-400 dark:text-zinc-500 truncate">
                              {cp.labelA} · {cp.labelB}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Order Toggle + One-Click Swap */}
                  <div className="flex items-center gap-2">
                    <div
                      translate="no"
                      className="notranslate grid flex-1 grid-cols-2 rounded-xl border border-slate-200 bg-slate-100/90 p-0.5 text-[11px] dark:border-zinc-800 dark:bg-black"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setComposeOrder("BA");
                          startPlayback("compose", true);
                        }}
                        className={`rounded-lg py-1.5 font-semibold transition cursor-pointer ${
                          composeOrder === "BA"
                            ? "bg-teal-600 text-white shadow-xs dark:bg-teal-500/20 dark:text-teal-200 dark:border dark:border-teal-500/35"
                            : "text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                        }`}
                      >
                        <span>B·A (A → B)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setComposeOrder("AB");
                          startPlayback("compose", true);
                        }}
                        className={`rounded-lg py-1.5 font-semibold transition cursor-pointer ${
                          composeOrder === "AB"
                            ? "bg-teal-600 text-white shadow-xs dark:bg-teal-500/20 dark:text-teal-200 dark:border dark:border-teal-500/35"
                            : "text-slate-500 hover:text-slate-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                        }`}
                      >
                        <span>A·B (B → A)</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      translate="no"
                      onClick={handleSwapComposeOrder}
                      className="notranslate inline-flex items-center gap-1 rounded-xl border border-orange-300 bg-orange-50 px-3 py-2 text-[11px] font-semibold text-orange-700 hover:bg-orange-100 dark:border-orange-400/45 dark:bg-orange-500/15 dark:text-orange-200 dark:hover:bg-orange-500/25 cursor-pointer"
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                      <span>Swap</span>
                    </button>
                  </div>

                  {/* Second Matrix B Editor */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/75 p-3 space-y-2 dark:border-zinc-800 dark:bg-black/80">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300">
                        Second Matrix B
                      </span>
                      <span translate="no" className="notranslate text-[10px] font-mono text-slate-500 dark:text-zinc-400">
                        det(B) = {formatNum(compositionAnalysis.detB)}
                      </span>
                    </div>
                    <div className="flex items-center justify-center gap-2">
                      <div className="h-20 w-1.5 rounded-l-md border-y-2 border-l-2 border-orange-400/70" />
                      <div className="grid grid-cols-2 gap-2 flex-1 max-w-[245px]">
                        {(["a", "b", "c", "d"] as const).map((key) => (
                          <div key={key} className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => nudgeEntryB(key, -0.5)}
                              className="flex h-8 w-5 items-center justify-center rounded-md border border-slate-200 bg-white text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white cursor-pointer"
                              aria-label={`Decrease B.${key}`}
                            >
                              −
                            </button>
                            <input
                              type="number"
                              step={0.1}
                              min={-4}
                              max={4}
                              value={matrixB[key]}
                              onChange={(e) => handleManualEntryB(key, e.target.value)}
                              className="h-8 w-full rounded-md border border-orange-300 bg-white px-1.5 text-center font-mono text-xs font-semibold text-orange-800 outline-none focus:border-orange-500 dark:border-orange-500/35 dark:bg-zinc-950 dark:text-orange-200 dark:focus:border-orange-400"
                            />
                            <button
                              type="button"
                              onClick={() => nudgeEntryB(key, 0.5)}
                              className="flex h-8 w-5 items-center justify-center rounded-md border border-slate-200 bg-white text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white cursor-pointer"
                              aria-label={`Increase B.${key}`}
                            >
                              +
                            </button>
                          </div>
                        ))}
                      </div>
                      <div className="h-20 w-1.5 rounded-r-md border-y-2 border-r-2 border-orange-400/70" />
                    </div>
                  </div>

                  {/* Side-by-Side BA vs AB Result & Commutator Proof */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/75 p-3 space-y-2.5 dark:border-zinc-800 dark:bg-black/80">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        key={compositionAnalysis.commutes ? "comm-eq" : "comm-neq"}
                        translate="no"
                        className={`notranslate rounded-full border px-2.5 py-0.5 text-[10px] font-mono font-semibold ${
                          compositionAnalysis.commutes
                            ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-[#83c167]/45 dark:bg-[#83c167]/15 dark:text-[#a8db92]"
                            : "border-amber-300 bg-amber-50 text-amber-800 dark:border-[#f4d03f]/45 dark:bg-[#f4d03f]/15 dark:text-[#f7dc6f]"
                        }`}
                      >
                        <span>
                          {compositionAnalysis.commutes
                            ? "BA = AB · Commutes"
                            : `BA ≠ AB · ‖BA − AB‖ = ${formatNum(compositionAnalysis.commutatorNorm)}`}
                        </span>
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-zinc-500">
                        {compositionAnalysis.commutes ? "Order doesn't matter!" : "Order matters!"}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div
                        className={`rounded-lg border p-2 text-center overflow-x-auto ${
                          composeOrder === "BA"
                            ? "border-teal-300 bg-teal-50/80 text-teal-900 dark:border-teal-500/45 dark:bg-teal-500/10 dark:text-teal-100"
                            : "border-orange-200 bg-orange-50/60 text-orange-900 dark:border-orange-500/35 dark:bg-orange-500/5 dark:text-orange-200"
                        }`}
                      >
                        <div className="text-[10px] font-mono text-slate-500 dark:text-zinc-400 mb-1">
                          {composeOrder === "BA" ? "Active · B·A" : "Ghost · B·A"}
                        </div>
                        <MathTex latex={matrixToLatex(compositionAnalysis.ba)} />
                      </div>
                      <div
                        className={`rounded-lg border p-2 text-center overflow-x-auto ${
                          composeOrder === "AB"
                            ? "border-teal-300 bg-teal-50/80 text-teal-900 dark:border-teal-500/45 dark:bg-teal-500/10 dark:text-teal-100"
                            : "border-orange-200 bg-orange-50/60 text-orange-900 dark:border-orange-500/35 dark:bg-orange-500/5 dark:text-orange-200"
                        }`}
                      >
                        <div className="text-[10px] font-mono text-slate-500 dark:text-zinc-400 mb-1">
                          {composeOrder === "AB" ? "Active · A·B" : "Ghost · A·B"}
                        </div>
                        <MathTex latex={matrixToLatex(compositionAnalysis.ab)} />
                      </div>
                    </div>

                    {/* Determinant Multiplicative Law */}
                    <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] text-sky-900 overflow-x-auto dark:border-zinc-800 dark:bg-zinc-950 dark:text-[#86d7ea]">
                      <MathTex
                        latex={`\\det(BA) = \\det(AB) = ${formatNum(compositionAnalysis.detB)} \\times ${formatNum(compositionAnalysis.detA)} = ${formatNum(compositionAnalysis.detProduct)}`}
                      />
                    </div>

                    {activeComposePresetId ? (
                      <p className="text-[11px] leading-relaxed text-slate-600 dark:text-zinc-300">
                        {COMPOSITION_PRESETS.find((p) => p.id === activeComposePresetId)?.takeaway}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setMatrix(effectiveMatrix);
                          setMode("direct");
                          setT(1);
                          setActivePresetId(null);
                          setActiveTab("math");
                        }}
                        className="rounded-lg border border-teal-300 bg-teal-50 px-2.5 py-1.5 text-[11px] font-medium text-teal-800 hover:bg-teal-100 dark:border-teal-500/35 dark:bg-teal-500/10 dark:text-teal-200 dark:hover:bg-teal-500/20 cursor-pointer"
                      >
                        <span>Load {composeOrder === "BA" ? "B·A" : "A·B"} into A</span>
                      </button>
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={() => callTutorApi("explain-current", undefined, effectiveMatrix)}
                        className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] font-medium text-sky-700 hover:bg-sky-100 disabled:opacity-50 dark:border-[#58c4dd]/35 dark:bg-[#58c4dd]/10 dark:text-[#86d7ea] dark:hover:bg-[#58c4dd]/20 cursor-pointer"
                      >
                        <span>Explain Product with AI</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* TAB 3: EXACT EIGEN & SVD BREAKDOWN */}
              {activeTab === "math" ? (
                <div className="space-y-3.5 text-xs">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/75 p-3.5 space-y-2 dark:border-zinc-800 dark:bg-black/80">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                        Characteristic Polynomial
                      </span>
                      {mode === "compose" ? (
                        <span
                          translate="no"
                          className="notranslate rounded-full border border-orange-300 bg-orange-50 px-2 py-0.5 text-[10px] font-mono text-orange-700 dark:border-orange-500/35 dark:bg-orange-500/10 dark:text-orange-200"
                        >
                          {composeOrder === "BA" ? "M = B·A" : "M = A·B"}
                        </span>
                      ) : null}
                    </div>
                    <div className="overflow-x-auto py-1 text-sky-900 dark:text-[#86d7ea]">
                      <MathTex
                        latex={`\\det(${mode === "compose" ? "M" : "A"} - \\lambda I) = ${characteristicPolyLatex(effectiveMatrix)}`}
                      />
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-zinc-400 font-mono">
                      <span>Discriminant Δ = tr² − 4·det = </span>
                      <span
                        className={
                          effectiveAnalysis.eigen.discriminant < -1e-5
                            ? "font-semibold text-sky-700 dark:text-[#58c4dd]"
                            : "font-semibold text-amber-700 dark:text-[#f4d03f]"
                        }
                      >
                        {formatNum(effectiveAnalysis.eigen.discriminant)}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/75 p-3.5 space-y-2.5 dark:border-zinc-800 dark:bg-black/80">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-[#f4d03f]">
                        Eigenvalues &amp; Eigenvectors
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 dark:text-zinc-400">
                        {effectiveAnalysis.eigen.type}
                      </span>
                    </div>

                    {effectiveAnalysis.eigen.complex ? (
                      <div className="space-y-1.5 text-sky-900 dark:text-[#86d7ea]">
                        <MathTex
                          latex={`\\lambda_{1,2} = ${formatNum(effectiveAnalysis.eigen.complex.real)} \\pm ${formatNum(effectiveAnalysis.eigen.complex.imag)}i`}
                        />
                        <div className="text-[11px] text-slate-600 dark:text-zinc-300">
                          <span>Modulus </span>
                          <MathTex
                            latex={`|\\lambda| = ${formatNum(effectiveAnalysis.eigen.complex.modulus)}`}
                          />
                          <span> · Rotation </span>
                          <span className="font-mono font-semibold text-sky-700 dark:text-[#58c4dd]">
                            {formatNum(effectiveAnalysis.eigen.complex.rotationAngleDeg, 1)}°
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {effectiveAnalysis.eigen.realPairs.map((pair, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950"
                          >
                            <MathTex
                              latex={`\\lambda_${idx + 1} = ${formatNum(pair.value)}`}
                              className="text-amber-700 dark:text-[#f4d03f] font-semibold"
                            />
                            <MathTex
                              latex={`\\mathbf{v}_${idx + 1} = \\begin{bmatrix} ${formatNum(pair.vector.x)} \\\\ ${formatNum(pair.vector.y)} \\end{bmatrix}`}
                              className="text-slate-800 dark:text-slate-200"
                            />
                          </div>
                        ))}
                        {effectiveAnalysis.eigen.type === "repeated-defective" ? (
                          <p className="text-[11px] text-amber-800 dark:text-amber-200/85">
                            Algebraic multiplicity 2, geometric multiplicity 1 — only one eigenline exists (non-diagonalizable).
                          </p>
                        ) : null}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/75 p-3.5 space-y-2.5 dark:border-zinc-800 dark:bg-black/80">
                    <div className="flex items-center justify-between">
                      <span
                        translate="no"
                        className="notranslate text-[11px] font-semibold uppercase tracking-wider text-pink-700 dark:text-pink-300"
                      >
                        Exact SVD ({mode === "compose" ? (composeOrder === "BA" ? "BA" : "AB") : "A"} = U Σ Vᵀ)
                      </span>
                      <button
                        type="button"
                        translate="no"
                        onClick={() => {
                          if (mode === "compose") {
                            setMatrix(effectiveMatrix);
                            setActivePresetId(null);
                          }
                          startPlayback("svd", true);
                        }}
                        className="notranslate rounded-md border border-pink-300 bg-pink-50 px-2 py-0.5 text-[10px] font-semibold text-pink-700 hover:bg-pink-100 dark:border-pink-500/40 dark:bg-pink-500/15 dark:text-pink-200 dark:hover:bg-pink-500/25 cursor-pointer"
                      >
                        <span>▶ Animate 3 Steps</span>
                      </button>
                    </div>
                    <div className="overflow-x-auto py-1 text-slate-800 dark:text-slate-200">
                      <MathTex
                        latex={`U = ${matrixToLatex(effectiveAnalysis.svd.u)}, \\; \\Sigma = \\begin{bmatrix} ${formatNum(effectiveAnalysis.svd.sigma1)} & 0 \\\\ 0 & ${formatNum(effectiveAnalysis.svd.sigma2)} \\end{bmatrix}`}
                      />
                    </div>
                    <div className="overflow-x-auto text-slate-700 dark:text-slate-300">
                      <MathTex
                        latex={`V^\\top = ${matrixToLatex({
                          a: effectiveAnalysis.svd.v.a,
                          b: effectiveAnalysis.svd.v.c,
                          c: effectiveAnalysis.svd.v.b,
                          d: effectiveAnalysis.svd.v.d,
                        })}`}
                      />
                    </div>
                    <div className="flex flex-wrap gap-3 text-[11px] font-mono text-slate-500 dark:text-zinc-400 pt-1">
                      <span>
                        <span>κ = </span>
                        <strong className="text-pink-700 dark:text-pink-300">
                          {effectiveAnalysis.svd.conditionNumber
                            ? formatNum(effectiveAnalysis.svd.conditionNumber)
                            : "∞"}
                        </strong>
                      </span>
                      <span>
                        <span>Orientation: </span>
                        <strong
                          className={
                            effectiveAnalysis.svd.hasReflection
                              ? "text-rose-600 dark:text-[#fc6255]"
                              : "text-emerald-600 dark:text-[#83c167]"
                          }
                        >
                          {effectiveAnalysis.svd.hasReflection ? "Flipped (det U = −1)" : "Preserved"}
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* TAB 4: INTERACTIVE DRAG CHALLENGES */}
              {activeTab === "challenges" ? (
                <div className="space-y-3">
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Drag{" "}
                    <span className="font-mono font-semibold text-emerald-600 dark:text-[#83c167]">
                      î&apos;
                    </span>{" "}
                    and{" "}
                    <span className="font-mono font-semibold text-sky-600 dark:text-[#58c4dd]">
                      ĵ&apos;
                    </span>{" "}
                    directly on the canvas to satisfy each geometric condition in real time.
                  </p>

                  {BUILTIN_CHALLENGES.map((ch) => {
                    const liveEval = ch.evaluate(analysis);
                    const solved = solvedIds.has(ch.id) || liveEval.passed;
                    return (
                      <div
                        key={ch.id}
                        className={`rounded-xl border p-3.5 transition ${
                          solved
                            ? "border-emerald-300 bg-emerald-50/70 dark:border-[#83c167]/45 dark:bg-[#83c167]/10"
                            : "border-slate-200 bg-slate-50/70 dark:border-zinc-800 dark:bg-black/80"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                                {ch.title}
                              </h3>
                              <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] text-slate-700 dark:bg-zinc-800 dark:text-zinc-300">
                                {ch.difficulty}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-zinc-300">
                              {ch.prompt}
                            </p>
                          </div>
                          {solved ? (
                            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-[#83c167]" />
                          ) : null}
                        </div>

                        <div
                          className={`mt-2.5 rounded-lg px-2.5 py-1.5 font-mono text-[11px] ${
                            liveEval.passed
                              ? "bg-emerald-100/80 text-emerald-800 dark:bg-[#83c167]/20 dark:text-[#a8db92]"
                              : "bg-white border border-slate-200/80 text-slate-600 dark:border-transparent dark:bg-zinc-900 dark:text-zinc-400"
                          }`}
                        >
                          {liveEval.progressText}
                        </div>

                        <div className="mt-2 flex items-center justify-between">
                          <span className="text-[10px] font-mono text-slate-500 dark:text-zinc-500">
                            Goal: {ch.targetDescription}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedHintId((prev) => (prev === ch.id ? null : ch.id))
                            }
                            className="text-[11px] font-medium text-sky-600 hover:underline dark:text-[#58c4dd] cursor-pointer"
                          >
                            <span key={revealedHintId === ch.id ? "hide" : "show"}>
                              {revealedHintId === ch.id ? "Hide Hint" : "Show Hint"}
                            </span>
                          </button>
                        </div>

                        {revealedHintId === ch.id ? (
                          <p className="mt-2 rounded-lg border border-sky-200 bg-sky-50 p-2 text-[11px] text-sky-900 dark:border-[#58c4dd]/30 dark:bg-[#58c4dd]/10 dark:text-[#86d7ea]">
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

      {/* DeepSeek API Key Modal */}
      {keyModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm dark:bg-black/75">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4 dark:border-zinc-700 dark:bg-[#0b0d12]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-sky-600 dark:text-[#58c4dd]" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  DeepSeek API Configuration
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setKeyModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-zinc-800 dark:hover:text-white cursor-pointer"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
              {hasServerKey
                ? "A server-side DEEPSEEK_API_KEY is already active. You can optionally override it for this browser session below."
                : "EigenLens works out-of-the-box with its deterministic Demo Engine. To enable live DeepSeek reasoning, set DEEPSEEK_API_KEY in .env.local (or Vercel Env Vars), or paste a session key below."}
            </p>

            <div translate="no" className="notranslate space-y-3">
              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                  Provider Preset
                </div>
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
                          ? "border-sky-500 bg-sky-50 text-sky-700 dark:border-[#58c4dd]/60 dark:bg-[#58c4dd]/15 dark:text-[#86d7ea]"
                          : "border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                      }`}
                    >
                      {prov.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="deepseek-key-input"
                  className="text-[11px] font-medium text-slate-500 dark:text-zinc-400"
                >
                  API Key (kept only in browser memory, never saved to disk)
                </label>
                <input
                  id="deepseek-key-input"
                  type="password"
                  value={keyDraft}
                  onChange={(e) => setKeyDraft(e.target.value)}
                  placeholder="sk-..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-sky-500 focus:bg-white dark:border-zinc-700 dark:bg-black dark:text-slate-100 dark:focus:border-[#58c4dd] dark:focus:bg-zinc-950"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label
                    htmlFor="deepseek-url-input"
                    className="text-[11px] font-medium text-slate-500 dark:text-zinc-400"
                  >
                    Base URL
                  </label>
                  <input
                    id="deepseek-url-input"
                    type="text"
                    value={baseUrlDraft}
                    onChange={(e) => setBaseUrlDraft(e.target.value)}
                    placeholder="https://api.deepseek.com"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-[11px] text-slate-800 outline-none focus:border-sky-500 focus:bg-white dark:border-zinc-700 dark:bg-black dark:text-slate-200 dark:focus:border-[#58c4dd] dark:focus:bg-zinc-950"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="deepseek-model-input"
                    className="text-[11px] font-medium text-slate-500 dark:text-zinc-400"
                  >
                    Model ID
                  </label>
                  <input
                    id="deepseek-model-input"
                    type="text"
                    value={modelDraft}
                    onChange={(e) => setModelDraft(e.target.value)}
                    placeholder="deepseek-chat"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-[11px] text-slate-800 outline-none focus:border-sky-500 focus:bg-white dark:border-zinc-700 dark:bg-black dark:text-slate-200 dark:focus:border-[#58c4dd] dark:focus:bg-zinc-950"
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
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-500 hover:text-slate-900 dark:border-zinc-800 dark:text-zinc-400 dark:hover:text-white cursor-pointer"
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
                className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 dark:bg-[#58c4dd] dark:text-black dark:hover:bg-[#73cfe5] cursor-pointer"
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
