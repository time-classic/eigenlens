"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  CompositionAnalysis,
  IDENTITY_MATRIX,
  Matrix2,
  MatrixAnalysis,
  Vec2,
  clamp,
  evaluateCompositionAnimation,
  evaluateSVDAnimation,
  formatNum,
  lerpMatrix,
  multiplyMatrixVec,
  roundNice,
} from "@/lib/math/linearAlgebra";

export type CanvasMode = "direct" | "svd" | "compose";
export type StudioTheme = "light" | "dark";

export interface CanvasOverlays {
  showGrid: boolean;
  showArea: boolean;
  showHouse: boolean;
  showCircle: boolean;
  showEigen: boolean;
  showProbe: boolean;
  snapGrid: boolean;
}

export interface ComposeConfig {
  matrixB: Matrix2;
  order: "BA" | "AB";
  analysis: CompositionAnalysis;
  showGhost: boolean;
}

interface TransformCanvasProps {
  matrix: Matrix2;
  analysis: MatrixAnalysis;
  t: number;
  mode: CanvasMode;
  theme: StudioTheme;
  compose?: ComposeConfig;
  overlays: CanvasOverlays;
  probeVec: Vec2;
  onMatrixChange: (next: Matrix2) => void;
  onMatrixDragStart: () => void;
  onProbeChange: (next: Vec2) => void;
}

type DragTarget = "iHat" | "jHat" | "probe" | null;

interface CanvasPalette {
  bgCenter: string;
  bgEdge: string;
  staticGrid: string;
  staticAxis: string;
  tickText: string;
  transGridMinor: string;
  transAxisX: string;
  transAxisY: string;
  areaPosFill: string;
  areaPosStroke: string;
  areaNegFill: string;
  areaNegStroke: string;
  areaZeroStroke: string;
  areaPosText: string;
  areaNegText: string;
  houseRefStroke: string;
  houseRefFill: string;
  houseRefFlag: string;
  housePosStroke: string;
  housePosFill: string;
  housePosFlag: string;
  houseNegStroke: string;
  houseNegFill: string;
  houseNegFlag: string;
  ghostFill: string;
  ghostStroke: string;
  ghostHouseStroke: string;
  ghostHouseFill: string;
  ghostFlagFill: string;
  ghostText: string;
  ghostBorder: string;
  unitCircleRef: string;
  ellipseDirect: string;
  ellipseSvd: string;
  ellipseShadow: string;
  svdAxis1: string;
  svdAxis2: string;
  nullLine: string;
  nullText: string;
  nullBorder: string;
  eigenAllRing: string;
  eigenLine1: string;
  eigenLine2: string;
  eigenArrow: string;
  eigenText: string;
  eigenBorder: string;
  complexArc: string;
  complexText: string;
  complexBorder: string;
  probeColor: string;
  probeImgColor: string;
  probeLockColor: string;
  probeLockImgColor: string;
  probeText: string;
  probeBorder: string;
  iHat: string;
  jHat: string;
  handleCenter: string;
  pillBg: string;
  pillBorderDefault: string;
  originDot: string;
  useGlow: boolean;
}

// Crisp Mathematical Paper (Desmos × Brilliant Light)
const LIGHT_PALETTE: CanvasPalette = {
  bgCenter: "#ffffff",
  bgEdge: "#f8fafc",
  staticGrid: "rgba(15, 23, 42, 0.065)",
  staticAxis: "rgba(15, 23, 42, 0.28)",
  tickText: "rgba(71, 85, 105, 0.72)",
  transGridMinor: "rgba(2, 132, 199, 0.22)",
  transAxisX: "rgba(5, 150, 105, 0.65)",
  transAxisY: "rgba(2, 132, 199, 0.65)",
  areaPosFill: "rgba(16, 185, 129, 0.13)",
  areaPosStroke: "rgba(5, 150, 105, 0.55)",
  areaNegFill: "rgba(225, 29, 72, 0.14)",
  areaNegStroke: "rgba(225, 29, 72, 0.6)",
  areaZeroStroke: "rgba(225, 29, 72, 0.85)",
  areaPosText: "#047857",
  areaNegText: "#be123c",
  houseRefStroke: "rgba(100, 116, 139, 0.34)",
  houseRefFill: "rgba(100, 116, 139, 0.04)",
  houseRefFlag: "rgba(100, 116, 139, 0.2)",
  housePosStroke: "#0d9488",
  housePosFill: "rgba(20, 184, 166, 0.14)",
  housePosFlag: "rgba(245, 158, 11, 0.88)",
  houseNegStroke: "#e11d48",
  houseNegFill: "rgba(225, 29, 72, 0.15)",
  houseNegFlag: "rgba(225, 29, 72, 0.78)",
  ghostFill: "rgba(234, 88, 12, 0.08)",
  ghostStroke: "rgba(234, 88, 12, 0.72)",
  ghostHouseStroke: "#ea580c",
  ghostHouseFill: "rgba(249, 115, 22, 0.1)",
  ghostFlagFill: "rgba(234, 88, 12, 0.6)",
  ghostText: "#c2410c",
  ghostBorder: "rgba(234, 88, 12, 0.45)",
  unitCircleRef: "rgba(100, 116, 139, 0.3)",
  ellipseDirect: "#7c3aed",
  ellipseSvd: "#db2777",
  ellipseShadow: "rgba(124, 58, 237, 0.18)",
  svdAxis1: "rgba(219, 39, 119, 0.85)",
  svdAxis2: "rgba(219, 39, 119, 0.52)",
  nullLine: "rgba(225, 29, 72, 0.5)",
  nullText: "#be123c",
  nullBorder: "rgba(225, 29, 72, 0.4)",
  eigenAllRing: "rgba(217, 119, 6, 0.4)",
  eigenLine1: "rgba(217, 119, 6, 0.72)",
  eigenLine2: "rgba(180, 83, 9, 0.56)",
  eigenArrow: "#d97706",
  eigenText: "#b45309",
  eigenBorder: "rgba(217, 119, 6, 0.45)",
  complexArc: "rgba(2, 132, 199, 0.8)",
  complexText: "#0369a1",
  complexBorder: "rgba(2, 132, 199, 0.42)",
  probeColor: "#9333ea",
  probeImgColor: "#7e22ce",
  probeLockColor: "#d97706",
  probeLockImgColor: "#b45309",
  probeText: "#6b21a8",
  probeBorder: "rgba(147, 51, 234, 0.4)",
  iHat: "#047857",
  jHat: "#0369a1",
  handleCenter: "#ffffff",
  pillBg: "rgba(255, 255, 255, 0.94)",
  pillBorderDefault: "rgba(15, 23, 42, 0.16)",
  originDot: "#0f172a",
  useGlow: false,
};

// True 3Blue1Brown / Manim Pitch-Black Chalkboard Palette
const DARK_MANIM_PALETTE: CanvasPalette = {
  bgCenter: "#050608",
  bgEdge: "#000000",
  staticGrid: "rgba(255, 255, 255, 0.08)",
  staticAxis: "rgba(255, 255, 255, 0.3)",
  tickText: "rgba(203, 213, 225, 0.48)",
  transGridMinor: "rgba(88, 196, 221, 0.24)", // Manim BLUE_C
  transAxisX: "rgba(131, 193, 103, 0.72)", // Manim GREEN_C
  transAxisY: "rgba(88, 196, 221, 0.72)", // Manim BLUE_C
  areaPosFill: "rgba(244, 208, 63, 0.16)", // Manim YELLOW tint
  areaPosStroke: "rgba(244, 208, 63, 0.65)",
  areaNegFill: "rgba(252, 98, 85, 0.22)", // Manim RED_C
  areaNegStroke: "rgba(252, 98, 85, 0.72)",
  areaZeroStroke: "rgba(252, 98, 85, 0.9)",
  areaPosText: "#f7dc6f",
  areaNegText: "#fc6255",
  houseRefStroke: "rgba(255, 255, 255, 0.24)",
  houseRefFill: "rgba(255, 255, 255, 0.03)",
  houseRefFlag: "rgba(255, 255, 255, 0.16)",
  housePosStroke: "#5cd0b3", // Manim TEAL_C
  housePosFill: "rgba(92, 208, 179, 0.14)",
  housePosFlag: "rgba(255, 255, 0, 0.85)",
  houseNegStroke: "#fc6255",
  houseNegFill: "rgba(252, 98, 85, 0.2)",
  houseNegFlag: "rgba(252, 98, 85, 0.8)",
  ghostFill: "rgba(255, 134, 47, 0.1)",
  ghostStroke: "rgba(255, 134, 47, 0.78)",
  ghostHouseStroke: "#ff862f", // Manim ORANGE
  ghostHouseFill: "rgba(255, 134, 47, 0.11)",
  ghostFlagFill: "rgba(255, 134, 47, 0.65)",
  ghostText: "#ffad66",
  ghostBorder: "rgba(255, 134, 47, 0.55)",
  unitCircleRef: "rgba(255, 255, 255, 0.24)",
  ellipseDirect: "#c58af9",
  ellipseSvd: "#ff69b4",
  ellipseShadow: "rgba(197, 138, 249, 0.4)",
  svdAxis1: "rgba(255, 105, 180, 0.88)",
  svdAxis2: "rgba(255, 105, 180, 0.55)",
  nullLine: "rgba(252, 98, 85, 0.55)",
  nullText: "#fc6255",
  nullBorder: "rgba(252, 98, 85, 0.5)",
  eigenAllRing: "rgba(244, 208, 63, 0.42)",
  eigenLine1: "rgba(244, 208, 63, 0.72)", // Manim YELLOW
  eigenLine2: "rgba(240, 172, 95, 0.58)", // Manim GOLD
  eigenArrow: "#f4d03f",
  eigenText: "#f7dc6f",
  eigenBorder: "rgba(244, 208, 63, 0.55)",
  complexArc: "rgba(88, 196, 221, 0.85)",
  complexText: "#58c4dd",
  complexBorder: "rgba(88, 196, 221, 0.52)",
  probeColor: "#c58af9",
  probeImgColor: "#b36bff",
  probeLockColor: "#f4d03f",
  probeLockImgColor: "#ffff00",
  probeText: "#e9d5ff",
  probeBorder: "rgba(197, 138, 249, 0.5)",
  iHat: "#83c167", // Authentic Manim GREEN_C
  jHat: "#58c4dd", // Authentic Manim BLUE_C
  handleCenter: "#000000",
  pillBg: "rgba(0, 0, 0, 0.86)",
  pillBorderDefault: "rgba(255, 255, 255, 0.22)",
  originDot: "#ffffff",
  useGlow: true,
};

function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  lineWidth: number,
  options?: { dashed?: boolean; glow?: boolean; headSize?: number }
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 1.5) return;

  const angle = Math.atan2(dy, dx);
  const head = Math.min(options?.headSize ?? 11, len * 0.45);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  if (options?.dashed) {
    ctx.setLineDash([6, 5]);
  }
  if (options?.glow) {
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
  }

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2 - Math.cos(angle) * head * 0.65, y2 - Math.sin(angle) * head * 0.65);
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(
    x2 - head * Math.cos(angle - Math.PI / 6.5),
    y2 - head * Math.sin(angle - Math.PI / 6.5)
  );
  ctx.lineTo(
    x2 - head * Math.cos(angle + Math.PI / 6.5),
    y2 - head * Math.sin(angle + Math.PI / 6.5)
  );
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPillLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  textColor: string,
  bgColor: string,
  borderColor: string
) {
  ctx.save();
  ctx.font = "600 11px var(--font-mono), ui-monospace, SFMono-Regular, monospace";
  const metrics = ctx.measureText(text);
  const padX = 7;
  const h = 20;
  const w = metrics.width + padX * 2;
  const rx = x - w / 2;
  const ry = y - h / 2;

  ctx.fillStyle = bgColor;
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(rx, ry, w, h, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}

// Asymmetric reference house inside [0, 1] x [0, 1] (right chimney + right pennant + left door)
const HOUSE_BODY: Vec2[] = [
  { x: 0.12, y: 0.06 },
  { x: 0.88, y: 0.06 },
  { x: 0.88, y: 0.56 },
  { x: 0.5, y: 0.9 },
  { x: 0.12, y: 0.56 },
];
const HOUSE_CHIMNEY: Vec2[] = [
  { x: 0.65, y: 0.77 },
  { x: 0.65, y: 0.95 },
  { x: 0.78, y: 0.95 },
  { x: 0.78, y: 0.65 },
];
const HOUSE_FLAG_POLE: Vec2[] = [
  { x: 0.715, y: 0.95 },
  { x: 0.715, y: 1.12 },
];
const HOUSE_FLAG_PENNANT: Vec2[] = [
  { x: 0.715, y: 1.12 },
  { x: 0.93, y: 1.06 },
  { x: 0.715, y: 1.0 },
];
const HOUSE_DOOR: Vec2[] = [
  { x: 0.23, y: 0.06 },
  { x: 0.23, y: 0.37 },
  { x: 0.43, y: 0.37 },
  { x: 0.43, y: 0.06 },
];
const HOUSE_WINDOW: Vec2[] = [
  { x: 0.57, y: 0.25 },
  { x: 0.76, y: 0.25 },
  { x: 0.76, y: 0.44 },
  { x: 0.57, y: 0.44 },
];

function drawAsymmetricHouse(
  ctx: CanvasRenderingContext2D,
  mat: Matrix2,
  worldToScreen: (wx: number, wy: number) => Vec2,
  style: {
    stroke: string;
    fill: string;
    flagFill: string;
    lineWidth: number;
    dashed?: boolean;
    glow?: boolean;
  }
) {
  const tracePath = (pts: Vec2[], close: boolean) => {
    ctx.beginPath();
    pts.forEach((pt, idx) => {
      const mapped = multiplyMatrixVec(mat, pt);
      const s = worldToScreen(mapped.x, mapped.y);
      if (idx === 0) ctx.moveTo(s.x, s.y);
      else ctx.lineTo(s.x, s.y);
    });
    if (close) ctx.closePath();
  };

  ctx.save();
  ctx.strokeStyle = style.stroke;
  ctx.fillStyle = style.fill;
  ctx.lineWidth = style.lineWidth;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  if (style.dashed) ctx.setLineDash([5, 4]);
  if (style.glow) {
    ctx.shadowColor = style.stroke;
    ctx.shadowBlur = 9;
  }

  tracePath(HOUSE_CHIMNEY, true);
  ctx.fill();
  ctx.stroke();

  tracePath(HOUSE_BODY, true);
  ctx.fill();
  ctx.stroke();

  tracePath(HOUSE_DOOR, false);
  ctx.stroke();
  tracePath(HOUSE_WINDOW, true);
  ctx.stroke();

  tracePath(HOUSE_FLAG_POLE, false);
  ctx.stroke();
  ctx.fillStyle = style.flagFill;
  tracePath(HOUSE_FLAG_PENNANT, true);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

export function TransformCanvas({
  matrix,
  analysis,
  t,
  mode,
  theme,
  compose,
  overlays,
  probeVec,
  onMatrixChange,
  onMatrixDragStart,
  onProbeChange,
}: TransformCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ width: 760, height: 540 });
  const [dragTarget, setDragTarget] = useState<DragTarget>(null);
  const [hoverTarget, setHoverTarget] = useState<DragTarget>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const w = Math.floor(el.clientWidth);
      const h = Math.floor(el.clientHeight);
      if (w > 0 && h > 0) {
        setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pal = theme === "dark" ? DARK_MANIM_PALETTE : LIGHT_PALETTE;

  const svdState = mode === "svd" ? evaluateSVDAnimation(analysis.svd, t) : null;
  const composeState =
    mode === "compose" && compose
      ? compose.order === "BA"
        ? evaluateCompositionAnimation(matrix, compose.matrixB, t, "A", "B")
        : evaluateCompositionAnimation(compose.matrixB, matrix, t, "B", "A")
      : null;

  const displayMatrix: Matrix2 =
    mode === "svd" && svdState
      ? svdState.matrix
      : mode === "compose" && composeState
        ? composeState.matrix
        : lerpMatrix(IDENTITY_MATRIX, matrix, t);

  const scale = clamp(Math.min(size.width, size.height) / 8.8, 44, 94);
  const cx = size.width / 2;
  const cy = size.height / 2;

  const worldToScreen = useCallback(
    (wx: number, wy: number) => ({
      x: cx + wx * scale,
      y: cy - wy * scale,
    }),
    [cx, cy, scale]
  );

  const screenToWorld = useCallback(
    (sx: number, sy: number) => ({
      x: (sx - cx) / scale,
      y: (cy - sy) / scale,
    }),
    [cx, cy, scale]
  );

  const probeImage = multiplyMatrixVec(displayMatrix, probeVec);
  const probeLen = Math.hypot(probeVec.x, probeVec.y);
  const probeImgLen = Math.hypot(probeImage.x, probeImage.y);
  let probeEigenLock: { kind: "eigen" | "null"; lambda: number } | null = null;
  if (overlays.showProbe && t > 0.98 && probeLen > 0.25) {
    if (probeImgLen < 0.06 && analysis.isSingular) {
      probeEigenLock = { kind: "null", lambda: 0 };
    } else if (probeImgLen > 0.06) {
      const cross = Math.abs(probeVec.x * probeImage.y - probeVec.y * probeImage.x);
      const sinTheta = cross / (probeLen * probeImgLen);
      if (sinTheta < 0.045) {
        const dot = probeVec.x * probeImage.x + probeVec.y * probeImage.y;
        probeEigenLock = { kind: "eigen", lambda: dot / (probeLen * probeLen) };
      }
    }
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(size.width * dpr);
    canvas.height = Math.floor(size.height * dpr);

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Backdrop
    const bgGrad = ctx.createRadialGradient(
      cx,
      cy,
      20,
      cx,
      cy,
      Math.max(size.width, size.height) * 0.72
    );
    bgGrad.addColorStop(0, pal.bgCenter);
    bgGrad.addColorStop(1, pal.bgEdge);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, size.width, size.height);

    const gridRange = 8;

    // 2. Static reference background grid
    ctx.save();
    for (let i = -gridRange; i <= gridRange; i++) {
      const p1 = worldToScreen(i, -gridRange);
      const p2 = worldToScreen(i, gridRange);
      const q1 = worldToScreen(-gridRange, i);
      const q2 = worldToScreen(gridRange, i);

      ctx.strokeStyle = i === 0 ? pal.staticAxis : pal.staticGrid;
      ctx.lineWidth = i === 0 ? 1.3 : 1;

      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(q1.x, q1.y);
      ctx.lineTo(q2.x, q2.y);
      ctx.stroke();
    }

    ctx.font = "500 10px var(--font-mono), ui-monospace, monospace";
    ctx.fillStyle = pal.tickText;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let i = -4; i <= 4; i++) {
      if (i === 0) continue;
      const px = worldToScreen(i, 0);
      ctx.fillText(String(i), px.x, cy + 6);
      const py = worldToScreen(0, i);
      ctx.fillText(String(i), cx - 14, py.y - 5);
    }
    ctx.restore();

    // 3. Transformed coordinate grid
    if (overlays.showGrid) {
      ctx.save();
      for (let i = -gridRange; i <= gridRange; i++) {
        const vStart = multiplyMatrixVec(displayMatrix, { x: i, y: -gridRange });
        const vEnd = multiplyMatrixVec(displayMatrix, { x: i, y: gridRange });
        const vs = worldToScreen(vStart.x, vStart.y);
        const ve = worldToScreen(vEnd.x, vEnd.y);

        ctx.strokeStyle = i === 0 ? pal.transAxisY : pal.transGridMinor;
        ctx.lineWidth = i === 0 ? 1.75 : 1;
        ctx.beginPath();
        ctx.moveTo(vs.x, vs.y);
        ctx.lineTo(ve.x, ve.y);
        ctx.stroke();

        const hStart = multiplyMatrixVec(displayMatrix, { x: -gridRange, y: i });
        const hEnd = multiplyMatrixVec(displayMatrix, { x: gridRange, y: i });
        const hs = worldToScreen(hStart.x, hStart.y);
        const he = worldToScreen(hEnd.x, hEnd.y);

        ctx.strokeStyle = i === 0 ? pal.transAxisX : pal.transGridMinor;
        ctx.lineWidth = i === 0 ? 1.75 : 1;
        ctx.beginPath();
        ctx.moveTo(hs.x, hs.y);
        ctx.lineTo(he.x, he.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. Unit Square Area Parallelogram
    const origin = worldToScreen(0, 0);
    const e1W = multiplyMatrixVec(displayMatrix, { x: 1, y: 0 });
    const e2W = multiplyMatrixVec(displayMatrix, { x: 0, y: 1 });
    const e12W = { x: e1W.x + e2W.x, y: e1W.y + e2W.y };

    const e1S = worldToScreen(e1W.x, e1W.y);
    const e2S = worldToScreen(e2W.x, e2W.y);
    const e12S = worldToScreen(e12W.x, e12W.y);

    const liveDet = displayMatrix.a * displayMatrix.d - displayMatrix.b * displayMatrix.c;

    if (overlays.showArea) {
      ctx.save();
      const isNegative = liveDet < -1e-4;
      const isZero = Math.abs(liveDet) <= 1e-4;

      ctx.beginPath();
      ctx.moveTo(origin.x, origin.y);
      ctx.lineTo(e1S.x, e1S.y);
      ctx.lineTo(e12S.x, e12S.y);
      ctx.lineTo(e2S.x, e2S.y);
      ctx.closePath();

      if (isZero) {
        ctx.strokeStyle = pal.areaZeroStroke;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
      } else {
        ctx.fillStyle = isNegative ? pal.areaNegFill : pal.areaPosFill;
        ctx.strokeStyle = isNegative ? pal.areaNegStroke : pal.areaPosStroke;
        ctx.lineWidth = 1.4;
        ctx.fill();
        ctx.stroke();
      }

      if (!overlays.showHouse) {
        const centerS = worldToScreen(
          e1W.x * 0.62 + e2W.x * 0.34,
          e1W.y * 0.62 + e2W.y * 0.34
        );
        if (Math.hypot(centerS.x - origin.x, centerS.y - origin.y) > 16) {
          drawPillLabel(
            ctx,
            isNegative
              ? `det ${formatNum(liveDet)} (flip)`
              : `area ${formatNum(Math.abs(liveDet))}`,
            centerS.x,
            centerS.y + 12,
            isNegative || isZero ? pal.areaNegText : pal.areaPosText,
            pal.pillBg,
            isNegative || isZero ? pal.areaNegStroke : pal.areaPosStroke
          );
        }
      }
      ctx.restore();
    }

    // 4b. Asymmetric Reference House Overlay
    if (overlays.showHouse) {
      if (t > 0.04) {
        drawAsymmetricHouse(ctx, IDENTITY_MATRIX, worldToScreen, {
          stroke: pal.houseRefStroke,
          fill: pal.houseRefFill,
          flagFill: pal.houseRefFlag,
          lineWidth: 1.15,
          dashed: true,
        });
      }

      const houseFlipped = liveDet < -1e-4;
      const houseZero = Math.abs(liveDet) <= 1e-4;
      drawAsymmetricHouse(ctx, displayMatrix, worldToScreen, {
        stroke: houseFlipped || houseZero ? pal.houseNegStroke : pal.housePosStroke,
        fill: houseFlipped ? pal.houseNegFill : pal.housePosFill,
        flagFill: houseFlipped ? pal.houseNegFlag : pal.housePosFlag,
        lineWidth: 2.1,
        glow: pal.useGlow,
      });
    }

    // 4c. Compose Mode: Reversed-Order Ghost Silhouette
    if (mode === "compose" && compose && compose.showGhost) {
      const altMat = compose.order === "BA" ? compose.analysis.ab : compose.analysis.ba;
      const altLabel = compose.order === "BA" ? "Alt: A·B" : "Alt: B·A";

      const ge1W = multiplyMatrixVec(altMat, { x: 1, y: 0 });
      const ge2W = multiplyMatrixVec(altMat, { x: 0, y: 1 });
      const ge12W = { x: ge1W.x + ge2W.x, y: ge1W.y + ge2W.y };
      const ge1S = worldToScreen(ge1W.x, ge1W.y);
      const ge2S = worldToScreen(ge2W.x, ge2W.y);
      const ge12S = worldToScreen(ge12W.x, ge12W.y);

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(origin.x, origin.y);
      ctx.lineTo(ge1S.x, ge1S.y);
      ctx.lineTo(ge12S.x, ge12S.y);
      ctx.lineTo(ge2S.x, ge2S.y);
      ctx.closePath();
      ctx.fillStyle = pal.ghostFill;
      ctx.strokeStyle = pal.ghostStroke;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      drawAsymmetricHouse(ctx, altMat, worldToScreen, {
        stroke: pal.ghostHouseStroke,
        fill: pal.ghostHouseFill,
        flagFill: pal.ghostFlagFill,
        lineWidth: 1.85,
        dashed: true,
      });

      const ghostTop = multiplyMatrixVec(altMat, { x: 0.55, y: 1.15 });
      const ghostTopS = worldToScreen(ghostTop.x, ghostTop.y);
      drawPillLabel(
        ctx,
        compose.analysis.commutes ? `${altLabel} (same!)` : altLabel,
        ghostTopS.x,
        ghostTopS.y - 10,
        pal.ghostText,
        pal.pillBg,
        pal.ghostBorder
      );
    }

    // 5. Unit Circle -> Transformed SVD Ellipse
    if (overlays.showCircle) {
      ctx.save();
      ctx.strokeStyle = pal.unitCircleRef;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      const steps = 96;
      ctx.strokeStyle = mode === "svd" ? pal.ellipseSvd : pal.ellipseDirect;
      ctx.lineWidth = 2.1;
      if (pal.useGlow) {
        ctx.shadowColor = pal.ellipseShadow;
        ctx.shadowBlur = 10;
      }
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const theta = (i / steps) * Math.PI * 2;
        const p = multiplyMatrixVec(displayMatrix, {
          x: Math.cos(theta),
          y: Math.sin(theta),
        });
        const ps = worldToScreen(p.x, p.y);
        if (i === 0) ctx.moveTo(ps.x, ps.y);
        else ctx.lineTo(ps.x, ps.y);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.shadowBlur = 0;

      const v1 = { x: analysis.svd.v.a, y: analysis.svd.v.c };
      const v2 = { x: analysis.svd.v.b, y: analysis.svd.v.d };
      const mv1 = multiplyMatrixVec(displayMatrix, v1);
      const mv2 = multiplyMatrixVec(displayMatrix, v2);
      const mv1S = worldToScreen(mv1.x, mv1.y);
      const mv2S = worldToScreen(mv2.x, mv2.y);

      if (Math.hypot(mv1.x, mv1.y) > 0.08) {
        drawArrow(ctx, origin.x, origin.y, mv1S.x, mv1S.y, pal.svdAxis1, 1.7, {
          dashed: true,
          headSize: 8,
        });
      }
      if (Math.hypot(mv2.x, mv2.y) > 0.08) {
        drawArrow(ctx, origin.x, origin.y, mv2S.x, mv2S.y, pal.svdAxis2, 1.5, {
          dashed: true,
          headSize: 7,
        });
      }
      ctx.restore();
    }

    // 6. Rank-1 Nullspace highlight
    if (analysis.rank === 1 && analysis.nullSpaceDir && t > 0.6) {
      ctx.save();
      const nd = analysis.nullSpaceDir;
      const p1 = worldToScreen(-nd.x * 7, -nd.y * 7);
      const p2 = worldToScreen(nd.x * 7, nd.y * 7);
      ctx.strokeStyle = pal.nullLine;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([3, 6]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.setLineDash([]);

      const labelPos = worldToScreen(nd.x * 2.4, nd.y * 2.4);
      drawPillLabel(ctx, "Null(A) → 0", labelPos.x, labelPos.y, pal.nullText, pal.pillBg, pal.nullBorder);
      ctx.restore();
    }

    // 7. Eigenvector Span Lines & Complex Rotation Arc
    if (overlays.showEigen) {
      ctx.save();
      if (analysis.eigen.allDirectionsAreEigenvectors) {
        ctx.strokeStyle = pal.eigenAllRing;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(origin.x, origin.y, scale * 1.45, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        const p = worldToScreen(0, 1.75);
        drawPillLabel(
          ctx,
          `Every line is an eigenline (λ = ${formatNum(analysis.eigen.realPairs[0]?.value ?? 1)})`,
          p.x,
          p.y,
          pal.eigenText,
          pal.pillBg,
          pal.eigenBorder
        );
      } else if (analysis.eigen.realPairs.length > 0) {
        analysis.eigen.realPairs.forEach((pair, idx) => {
          const { vector, value } = pair;
          const s1 = worldToScreen(-vector.x * 8, -vector.y * 8);
          const s2 = worldToScreen(vector.x * 8, vector.y * 8);

          ctx.save();
          ctx.strokeStyle = idx === 0 ? pal.eigenLine1 : pal.eigenLine2;
          ctx.lineWidth = 1.8;
          ctx.setLineDash([8, 6]);
          ctx.beginPath();
          ctx.moveTo(s1.x, s1.y);
          ctx.lineTo(s2.x, s2.y);
          ctx.stroke();
          ctx.restore();

          const mapped = multiplyMatrixVec(displayMatrix, vector);
          const mappedS = worldToScreen(mapped.x, mapped.y);
          if (Math.hypot(mapped.x, mapped.y) > 0.08) {
            drawArrow(ctx, origin.x, origin.y, mappedS.x, mappedS.y, pal.eigenArrow, 2.3, {
              glow: pal.useGlow,
              headSize: 9,
            });
          }

          const labelAnchor =
            Math.hypot(mapped.x, mapped.y) > 0.7
              ? worldToScreen(mapped.x * 1.12, mapped.y * 1.12)
              : worldToScreen(vector.x * 2.1, vector.y * 2.1);

          drawPillLabel(
            ctx,
            `λ${idx === 0 ? "₁" : "₂"} = ${formatNum(value)}`,
            labelAnchor.x,
            labelAnchor.y - (idx === 0 ? 14 : -14),
            pal.eigenText,
            pal.pillBg,
            pal.eigenBorder
          );
        });
      } else if (analysis.eigen.complex) {
        const rad = analysis.eigen.complex.rotationAngleRad;
        const arcR = scale * 0.72;
        ctx.strokeStyle = pal.complexArc;
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.arc(origin.x, origin.y, arcR, 0, -rad, rad > 0);
        ctx.stroke();

        const midRad = rad * 0.5;
        const labelS = worldToScreen(Math.cos(midRad) * 1.18, Math.sin(midRad) * 1.18);
        drawPillLabel(
          ctx,
          `Complex λ · ${formatNum(analysis.eigen.complex.rotationAngleDeg, 0)}°`,
          labelS.x,
          labelS.y,
          pal.complexText,
          pal.pillBg,
          pal.complexBorder
        );
      }
      ctx.restore();
    }

    // 8. Probe Vector v and Image Av
    if (overlays.showProbe) {
      const probeS = worldToScreen(probeVec.x, probeVec.y);
      const imgS = worldToScreen(probeImage.x, probeImage.y);
      const isLocked = probeEigenLock !== null;
      const vColor = isLocked ? pal.probeLockColor : pal.probeColor;
      const avColor = isLocked ? pal.probeLockImgColor : pal.probeImgColor;

      drawArrow(ctx, origin.x, origin.y, probeS.x, probeS.y, vColor, 2.2, {
        dashed: true,
        headSize: 10,
      });
      drawArrow(ctx, origin.x, origin.y, imgS.x, imgS.y, avColor, 2.8, {
        glow: pal.useGlow,
        headSize: 11,
      });

      ctx.save();
      ctx.beginPath();
      ctx.arc(
        probeS.x,
        probeS.y,
        hoverTarget === "probe" || dragTarget === "probe" ? 9 : 6.5,
        0,
        Math.PI * 2
      );
      ctx.fillStyle = pal.handleCenter;
      ctx.strokeStyle = vColor;
      ctx.lineWidth = 2.2;
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      drawPillLabel(
        ctx,
        `v (${formatNum(probeVec.x, 1)}, ${formatNum(probeVec.y, 1)})`,
        probeS.x + 28,
        probeS.y - 16,
        isLocked ? pal.eigenText : pal.probeText,
        pal.pillBg,
        isLocked ? pal.eigenBorder : pal.probeBorder
      );
      if (Math.hypot(imgS.x - probeS.x, imgS.y - probeS.y) > 22) {
        drawPillLabel(
          ctx,
          `Av (${formatNum(probeImage.x, 1)}, ${formatNum(probeImage.y, 1)})`,
          imgS.x + 30,
          imgS.y + 16,
          isLocked ? pal.eigenText : pal.probeText,
          pal.pillBg,
          isLocked ? pal.eigenBorder : pal.probeBorder
        );
      }
    }

    // 9. Basis Vectors i-hat' and j-hat'
    drawArrow(ctx, origin.x, origin.y, e1S.x, e1S.y, pal.iHat, 3.2, {
      glow: pal.useGlow,
      headSize: 13,
    });
    drawArrow(ctx, origin.x, origin.y, e2S.x, e2S.y, pal.jHat, 3.2, {
      glow: pal.useGlow,
      headSize: 13,
    });

    const drawHandle = (pos: Vec2, color: string, active: boolean, label: string, offset: Vec2) => {
      ctx.save();
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, active ? 10 : 7, 0, Math.PI * 2);
      ctx.fillStyle = active ? color : pal.handleCenter;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      if (pal.useGlow) {
        ctx.shadowColor = color;
        ctx.shadowBlur = active ? 14 : 7;
      }
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      drawPillLabel(ctx, label, pos.x + offset.x, pos.y + offset.y, color, pal.pillBg, `${color}66`);
    };

    drawHandle(
      e1S,
      pal.iHat,
      dragTarget === "iHat" || hoverTarget === "iHat",
      `î' (${formatNum(e1W.x)}, ${formatNum(e1W.y)})`,
      { x: 0, y: e1W.y >= 0 ? -22 : 22 }
    );
    drawHandle(
      e2S,
      pal.jHat,
      dragTarget === "jHat" || hoverTarget === "jHat",
      `ĵ' (${formatNum(e2W.x)}, ${formatNum(e2W.y)})`,
      { x: 0, y: e2W.y >= 0 ? -22 : 22 }
    );

    ctx.beginPath();
    ctx.arc(origin.x, origin.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = pal.originDot;
    ctx.fill();

    ctx.restore();
  }, [
    analysis,
    compose,
    cx,
    cy,
    displayMatrix,
    dragTarget,
    hoverTarget,
    mode,
    overlays,
    pal,
    probeEigenLock,
    probeImage,
    probeVec,
    scale,
    size,
    t,
    worldToScreen,
  ]);

  const hitTestHandle = (sx: number, sy: number): DragTarget => {
    const e1W = multiplyMatrixVec(displayMatrix, { x: 1, y: 0 });
    const e2W = multiplyMatrixVec(displayMatrix, { x: 0, y: 1 });
    const e1S = worldToScreen(e1W.x, e1W.y);
    const e2S = worldToScreen(e2W.x, e2W.y);

    const dist1 = Math.hypot(sx - e1S.x, sy - e1S.y);
    const dist2 = Math.hypot(sx - e2S.x, sy - e2S.y);
    const distProbe = overlays.showProbe
      ? Math.hypot(
          sx - worldToScreen(probeVec.x, probeVec.y).x,
          sy - worldToScreen(probeVec.x, probeVec.y).y
        )
      : Infinity;

    const minDist = Math.min(dist1, dist2, distProbe);
    if (minDist > 24) return null;
    if (minDist === distProbe) return "probe";
    return minDist === dist1 ? "iHat" : "jHat";
  };

  const applySnap = (val: number) => {
    const clamped = clamp(val, -4, 4);
    if (overlays.snapGrid) {
      return roundNice(Math.round(clamped * 2) / 2, 2);
    }
    return roundNice(clamped, 2);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const hit = hitTestHandle(sx, sy);
    if (!hit) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    setDragTarget(hit);
    if (hit === "iHat" || hit === "jHat") {
      onMatrixDragStart();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (!dragTarget) {
      setHoverTarget(hitTestHandle(sx, sy));
      return;
    }

    const w = screenToWorld(sx, sy);
    const nx = applySnap(w.x);
    const ny = applySnap(w.y);

    if (dragTarget === "iHat") {
      onMatrixChange({ ...matrix, a: nx, c: ny });
    } else if (dragTarget === "jHat") {
      onMatrixChange({ ...matrix, b: nx, d: ny });
    } else if (dragTarget === "probe") {
      onProbeChange({
        x: clamp(roundNice(w.x, 2), -3.8, 3.8),
        y: clamp(roundNice(w.y, 2), -3.8, 3.8),
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragTarget) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture already released
      }
      setDragTarget(null);
    }
  };

  const accentBadgeClass: Record<string, string> = {
    emerald:
      "border-emerald-300 bg-emerald-50/95 text-emerald-800 dark:border-[#83c167]/45 dark:bg-[#83c167]/15 dark:text-[#a8db92]",
    sky: "border-sky-300 bg-sky-50/95 text-sky-800 dark:border-[#58c4dd]/45 dark:bg-[#58c4dd]/15 dark:text-[#86d7ea]",
    amber:
      "border-amber-300 bg-amber-50/95 text-amber-800 dark:border-[#f4d03f]/45 dark:bg-[#f4d03f]/15 dark:text-[#f7dc6f]",
    rose: "border-rose-300 bg-rose-50/95 text-rose-800 dark:border-[#fc6255]/45 dark:bg-[#fc6255]/15 dark:text-[#ff8a80]",
    violet:
      "border-violet-300 bg-violet-50/95 text-violet-800 dark:border-violet-400/45 dark:bg-violet-500/15 dark:text-violet-200",
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full select-none overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_8px_30px_rgba(15,23,42,0.06)] dark:border-zinc-800 dark:bg-black dark:shadow-[0_0_50px_rgba(88,196,221,0.07)]"
    >
      <canvas
        ref={canvasRef}
        className={`absolute inset-0 block h-full w-full touch-none ${
          dragTarget
            ? "cursor-grabbing"
            : hoverTarget
              ? "cursor-grab"
              : "cursor-crosshair"
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />

      {/* Top-Left Live Geometric Regime HUD */}
      <div className="pointer-events-none absolute top-3.5 left-3.5 flex flex-col gap-2 max-w-[74%]">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold backdrop-blur-md shadow-xs ${
              accentBadgeClass[analysis.regime.accent]
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            <span>{analysis.regime.label}</span>
          </span>
          {mode === "svd" && svdState ? (
            <span
              key="svd-stage"
              translate="no"
              className="notranslate inline-flex items-center gap-1.5 rounded-full border border-pink-300 bg-pink-50/95 px-3 py-1 text-xs font-mono font-medium text-pink-700 backdrop-blur-md dark:border-pink-400/40 dark:bg-pink-500/15 dark:text-pink-200"
            >
              <span>SVD {svdState.stageLabel}</span>
            </span>
          ) : null}
          {mode === "compose" && compose && composeState ? (
            <>
              <span
                key="compose-stage"
                translate="no"
                className="notranslate inline-flex items-center gap-1.5 rounded-full border border-orange-300 bg-orange-50/95 px-3 py-1 text-xs font-mono font-medium text-orange-800 backdrop-blur-md dark:border-orange-400/45 dark:bg-orange-500/15 dark:text-orange-200"
              >
                <span>{composeState.stageLabel}</span>
              </span>
              <span
                key={compose.analysis.commutes ? "commutes" : "non-commutes"}
                translate="no"
                className={`notranslate inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-mono font-semibold backdrop-blur-md ${
                  compose.analysis.commutes
                    ? "border-emerald-300 bg-emerald-50/95 text-emerald-800 dark:border-[#83c167]/50 dark:bg-[#83c167]/15 dark:text-[#a8db92]"
                    : "border-amber-300 bg-amber-50/95 text-amber-800 dark:border-[#f4d03f]/50 dark:bg-[#f4d03f]/15 dark:text-[#f7dc6f]"
                }`}
              >
                <span>
                  {compose.analysis.commutes
                    ? "B·A = A·B · Commutes!"
                    : `B·A ≠ A·B · ‖BA−AB‖ = ${formatNum(compose.analysis.commutatorNorm)}`}
                </span>
              </span>
            </>
          ) : null}
        </div>
        <p className="hidden sm:inline-block w-fit rounded-lg border border-slate-200/90 bg-white/90 px-2.5 py-1 text-[11px] text-slate-600 shadow-xs backdrop-blur-md dark:border-zinc-800 dark:bg-black/80 dark:text-slate-300">
          <span>
            {mode === "compose" && compose
              ? compose.order === "BA"
                ? "Teal = B·A (apply A first, then B) · Orange dashed = reversed order A·B"
                : "Teal = A·B (apply B first, then A) · Orange dashed = reversed order B·A"
              : analysis.regime.tagline}
          </span>
        </p>
      </div>

      {/* Top-Right Eigenvector Lock Toast */}
      {probeEigenLock ? (
        <div
          key="eigen-lock"
          translate="no"
          className="notranslate pointer-events-none absolute top-3.5 right-3.5 animate-pulse rounded-full border border-amber-400 bg-amber-50/95 px-3.5 py-1.5 text-xs font-mono font-semibold text-amber-800 shadow-md backdrop-blur-md dark:border-[#f4d03f]/70 dark:bg-[#f4d03f]/20 dark:text-[#f7dc6f]"
        >
          <span>
            {probeEigenLock.kind === "null"
              ? "✦ NULLSPACE LOCK · Av ≈ 0"
              : `✦ EIGENVECTOR LOCK · Av ≈ ${formatNum(probeEigenLock.lambda)}v`}
          </span>
        </div>
      ) : (
        <div
          key="drag-hint"
          className="pointer-events-none absolute top-3.5 right-3.5 hidden md:flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/90 px-3 py-1 text-[11px] text-slate-500 shadow-xs backdrop-blur-md dark:border-zinc-800 dark:bg-black/80 dark:text-slate-400"
        >
          <span>Drag</span>
          <span translate="no" className="notranslate font-mono font-semibold text-emerald-600 dark:text-[#83c167]">
            î&apos;
          </span>
          <span>or</span>
          <span translate="no" className="notranslate font-mono font-semibold text-sky-600 dark:text-[#58c4dd]">
            ĵ&apos;
          </span>
          <span>directly on canvas</span>
        </div>
      )}
    </div>
  );
}
