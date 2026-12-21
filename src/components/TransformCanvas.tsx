"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  IDENTITY_MATRIX,
  Matrix2,
  MatrixAnalysis,
  Vec2,
  clamp,
  evaluateSVDAnimation,
  formatNum,
  lerpMatrix,
  multiplyMatrixVec,
  roundNice,
} from "@/lib/math/linearAlgebra";

export interface CanvasOverlays {
  showGrid: boolean;
  showArea: boolean;
  showCircle: boolean;
  showEigen: boolean;
  showProbe: boolean;
  snapGrid: boolean;
}

interface TransformCanvasProps {
  matrix: Matrix2;
  analysis: MatrixAnalysis;
  t: number;
  mode: "direct" | "svd";
  overlays: CanvasOverlays;
  probeVec: Vec2;
  onMatrixChange: (next: Matrix2) => void;
  onMatrixDragStart: () => void;
  onProbeChange: (next: Vec2) => void;
}

type DragTarget = "iHat" | "jHat" | "probe" | null;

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
    ctx.shadowBlur = 12;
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
  bgColor = "rgba(6, 9, 19, 0.85)",
  borderColor = "rgba(148, 163, 184, 0.25)"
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

export function TransformCanvas({
  matrix,
  analysis,
  t,
  mode,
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

  // Measure container content box cleanly with ResizeObserver (no border feedback loop)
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

  const svdState = mode === "svd" ? evaluateSVDAnimation(analysis.svd, t) : null;
  const displayMatrix: Matrix2 =
    mode === "svd" && svdState ? svdState.matrix : lerpMatrix(IDENTITY_MATRIX, matrix, t);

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

  // Check if probe vector is aligned with an eigenvector or in nullspace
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

  // Render canvas at HiDPI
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

    // 1. Deep subtle radial backdrop
    const bgGrad = ctx.createRadialGradient(cx, cy, 20, cx, cy, Math.max(size.width, size.height) * 0.7);
    bgGrad.addColorStop(0, "#0b1328");
    bgGrad.addColorStop(1, "#050811");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, size.width, size.height);

    const gridRange = 8;

    // 2. Faint static background reference grid
    ctx.save();
    for (let i = -gridRange; i <= gridRange; i++) {
      const p1 = worldToScreen(i, -gridRange);
      const p2 = worldToScreen(i, gridRange);
      const q1 = worldToScreen(-gridRange, i);
      const q2 = worldToScreen(gridRange, i);

      ctx.strokeStyle = i === 0 ? "rgba(148, 163, 184, 0.24)" : "rgba(148, 163, 184, 0.06)";
      ctx.lineWidth = i === 0 ? 1.25 : 1;

      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(q1.x, q1.y);
      ctx.lineTo(q2.x, q2.y);
      ctx.stroke();
    }

    // Coordinate tick numbers along static axes
    ctx.font = "500 10px var(--font-mono), ui-monospace, monospace";
    ctx.fillStyle = "rgba(148, 163, 184, 0.35)";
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
        // Vertical line x = i transformed
        const vStart = multiplyMatrixVec(displayMatrix, { x: i, y: -gridRange });
        const vEnd = multiplyMatrixVec(displayMatrix, { x: i, y: gridRange });
        const vs = worldToScreen(vStart.x, vStart.y);
        const ve = worldToScreen(vEnd.x, vEnd.y);

        ctx.strokeStyle =
          i === 0 ? "rgba(56, 189, 248, 0.48)" : "rgba(56, 189, 248, 0.14)";
        ctx.lineWidth = i === 0 ? 1.6 : 1;
        ctx.beginPath();
        ctx.moveTo(vs.x, vs.y);
        ctx.lineTo(ve.x, ve.y);
        ctx.stroke();

        // Horizontal line y = i transformed
        const hStart = multiplyMatrixVec(displayMatrix, { x: -gridRange, y: i });
        const hEnd = multiplyMatrixVec(displayMatrix, { x: gridRange, y: i });
        const hs = worldToScreen(hStart.x, hStart.y);
        const he = worldToScreen(hEnd.x, hEnd.y);

        ctx.strokeStyle =
          i === 0 ? "rgba(52, 211, 153, 0.48)" : "rgba(56, 189, 248, 0.14)";
        ctx.lineWidth = i === 0 ? 1.6 : 1;
        ctx.beginPath();
        ctx.moveTo(hs.x, hs.y);
        ctx.lineTo(he.x, he.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. Unit Square Area Parallelogram (det visualization)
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
        ctx.strokeStyle = "rgba(251, 113, 133, 0.85)";
        ctx.lineWidth = 2.5;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
      } else {
        ctx.fillStyle = isNegative
          ? "rgba(251, 113, 133, 0.19)"
          : "rgba(52, 211, 153, 0.16)";
        ctx.strokeStyle = isNegative
          ? "rgba(251, 113, 133, 0.6)"
          : "rgba(52, 211, 153, 0.52)";
        ctx.lineWidth = 1.4;
        ctx.fill();
        ctx.stroke();
      }

      // Area label tucked off-diagonal inside parallelogram to avoid overlapping eigenline vectors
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
          isNegative || isZero ? "#fda4af" : "#6ee7b7",
          "rgba(6, 9, 19, 0.85)",
          isNegative || isZero ? "rgba(251, 113, 133, 0.45)" : "rgba(52, 211, 153, 0.4)"
        );
      }
      ctx.restore();
    }

    // 5. Unit Circle -> Transformed SVD Ellipse
    if (overlays.showCircle) {
      ctx.save();
      // Faint original unit circle
      ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(origin.x, origin.y, scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Transformed circle (ellipse)
      const steps = 96;
      ctx.strokeStyle = mode === "svd" ? "#f472b6" : "rgba(167, 139, 250, 0.88)";
      ctx.lineWidth = 2.1;
      ctx.shadowColor = mode === "svd" ? "rgba(244, 114, 182, 0.45)" : "rgba(167, 139, 250, 0.35)";
      ctx.shadowBlur = 10;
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

      // Show SVD principal axes (v1, v2 mapped through displayMatrix)
      const v1 = { x: analysis.svd.v.a, y: analysis.svd.v.c };
      const v2 = { x: analysis.svd.v.b, y: analysis.svd.v.d };
      const mv1 = multiplyMatrixVec(displayMatrix, v1);
      const mv2 = multiplyMatrixVec(displayMatrix, v2);
      const mv1S = worldToScreen(mv1.x, mv1.y);
      const mv2S = worldToScreen(mv2.x, mv2.y);

      if (Math.hypot(mv1.x, mv1.y) > 0.08) {
        drawArrow(ctx, origin.x, origin.y, mv1S.x, mv1S.y, "rgba(244, 114, 182, 0.85)", 1.7, {
          dashed: true,
          headSize: 8,
        });
      }
      if (Math.hypot(mv2.x, mv2.y) > 0.08) {
        drawArrow(ctx, origin.x, origin.y, mv2S.x, mv2S.y, "rgba(244, 114, 182, 0.55)", 1.5, {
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
      ctx.strokeStyle = "rgba(251, 113, 133, 0.45)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([3, 6]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.setLineDash([]);

      const labelPos = worldToScreen(nd.x * 2.4, nd.y * 2.4);
      drawPillLabel(
        ctx,
        "Null(A) → 0",
        labelPos.x,
        labelPos.y,
        "#fda4af",
        "rgba(6, 9, 19, 0.85)",
        "rgba(251, 113, 133, 0.45)"
      );
      ctx.restore();
    }

    // 7. Eigenvector Span Lines & Complex Rotation Arc
    if (overlays.showEigen) {
      ctx.save();
      if (analysis.eigen.allDirectionsAreEigenvectors) {
        ctx.strokeStyle = "rgba(251, 191, 36, 0.35)";
        ctx.lineWidth = 1.5;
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
          "#fcd34d",
          "rgba(6, 9, 19, 0.85)",
          "rgba(251, 191, 36, 0.4)"
        );
      } else if (analysis.eigen.realPairs.length > 0) {
        analysis.eigen.realPairs.forEach((pair, idx) => {
          const { vector, value } = pair;
          const s1 = worldToScreen(-vector.x * 8, -vector.y * 8);
          const s2 = worldToScreen(vector.x * 8, vector.y * 8);

          ctx.save();
          ctx.strokeStyle =
            idx === 0 ? "rgba(251, 191, 36, 0.62)" : "rgba(245, 158, 11, 0.48)";
          ctx.lineWidth = 1.75;
          ctx.setLineDash([8, 6]);
          ctx.beginPath();
          ctx.moveTo(s1.x, s1.y);
          ctx.lineTo(s2.x, s2.y);
          ctx.stroke();
          ctx.restore();

          // Show unit eigenvector transformed under displayMatrix
          const mapped = multiplyMatrixVec(displayMatrix, vector);
          const mappedS = worldToScreen(mapped.x, mapped.y);
          if (Math.hypot(mapped.x, mapped.y) > 0.08) {
            drawArrow(ctx, origin.x, origin.y, mappedS.x, mappedS.y, "#fbbf24", 2.2, {
              glow: true,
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
            "#fde68a",
            "rgba(6, 9, 19, 0.88)",
            "rgba(251, 191, 36, 0.5)"
          );
        });
      } else if (analysis.eigen.complex) {
        // Complex eigenvalues: draw curved rotation indicator around origin
        const rad = analysis.eigen.complex.rotationAngleRad;
        const arcR = scale * 0.72;
        ctx.strokeStyle = "rgba(56, 189, 248, 0.75)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        // Canvas angles are clockwise, math angles are CCW so negate
        ctx.arc(origin.x, origin.y, arcR, 0, -rad, rad > 0);
        ctx.stroke();

        const midRad = rad * 0.5;
        const labelS = worldToScreen(
          Math.cos(midRad) * 1.15,
          Math.sin(midRad) * 1.15
        );
        drawPillLabel(
          ctx,
          `Complex λ · ${formatNum(analysis.eigen.complex.rotationAngleDeg, 0)}°`,
          labelS.x,
          labelS.y,
          "#7dd3fc",
          "rgba(6, 9, 19, 0.88)",
          "rgba(56, 189, 248, 0.48)"
        );
      }
      ctx.restore();
    }

    // 8. Probe Vector v (dashed) and Image Av (solid)
    if (overlays.showProbe) {
      const probeS = worldToScreen(probeVec.x, probeVec.y);
      const imgS = worldToScreen(probeImage.x, probeImage.y);
      const isLocked = probeEigenLock !== null;
      const vColor = isLocked ? "#fbbf24" : "#c084fc";
      const avColor = isLocked ? "#fde047" : "#a855f7";

      drawArrow(ctx, origin.x, origin.y, probeS.x, probeS.y, vColor, 2.2, {
        dashed: true,
        headSize: 10,
      });
      drawArrow(ctx, origin.x, origin.y, imgS.x, imgS.y, avColor, 2.8, {
        glow: true,
        headSize: 11,
      });

      // Draggable knob on v
      ctx.save();
      ctx.beginPath();
      ctx.arc(probeS.x, probeS.y, hoverTarget === "probe" || dragTarget === "probe" ? 9 : 6.5, 0, Math.PI * 2);
      ctx.fillStyle = "#060913";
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
        isLocked ? "#fde68a" : "#e9d5ff",
        "rgba(6, 9, 19, 0.88)",
        isLocked ? "rgba(251, 191, 36, 0.55)" : "rgba(192, 132, 252, 0.45)"
      );
      if (Math.hypot(imgS.x - probeS.x, imgS.y - probeS.y) > 22) {
        drawPillLabel(
          ctx,
          `Av (${formatNum(probeImage.x, 1)}, ${formatNum(probeImage.y, 1)})`,
          imgS.x + 30,
          imgS.y + 16,
          isLocked ? "#fef08a" : "#d8b4fe",
          "rgba(6, 9, 19, 0.88)",
          isLocked ? "rgba(251, 191, 36, 0.55)" : "rgba(168, 85, 247, 0.55)"
        );
      }
    }

    // 9. Basis Vectors i-hat' (Emerald) and j-hat' (Sky)
    drawArrow(ctx, origin.x, origin.y, e1S.x, e1S.y, "#34d399", 3.2, {
      glow: true,
      headSize: 13,
    });
    drawArrow(ctx, origin.x, origin.y, e2S.x, e2S.y, "#38bdf8", 3.2, {
      glow: true,
      headSize: 13,
    });

    // Interactive drag handles for i-hat' and j-hat'
    const drawHandle = (pos: Vec2, color: string, active: boolean, label: string, offset: Vec2) => {
      ctx.save();
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, active ? 10 : 7, 0, Math.PI * 2);
      ctx.fillStyle = active ? color : "rgba(6, 9, 19, 0.9)";
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.shadowColor = color;
      ctx.shadowBlur = active ? 16 : 8;
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      drawPillLabel(
        ctx,
        label,
        pos.x + offset.x,
        pos.y + offset.y,
        color,
        "rgba(6, 9, 19, 0.9)",
        color + "88"
      );
    };

    drawHandle(
      e1S,
      "#34d399",
      dragTarget === "iHat" || hoverTarget === "iHat",
      `î' (${formatNum(e1W.x)}, ${formatNum(e1W.y)})`,
      { x: 0, y: e1W.y >= 0 ? -22 : 22 }
    );
    drawHandle(
      e2S,
      "#38bdf8",
      dragTarget === "jHat" || hoverTarget === "jHat",
      `ĵ' (${formatNum(e2W.x)}, ${formatNum(e2W.y)})`,
      { x: 0, y: e2W.y >= 0 ? -22 : 22 }
    );

    // Origin dot
    ctx.beginPath();
    ctx.arc(origin.x, origin.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = "#f8fafc";
    ctx.fill();

    ctx.restore();
  }, [
    analysis,
    cx,
    cy,
    displayMatrix,
    dragTarget,
    hoverTarget,
    mode,
    overlays,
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
      onProbeChange({ x: clamp(roundNice(w.x, 2), -3.8, 3.8), y: clamp(roundNice(w.y, 2), -3.8, 3.8) });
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
    emerald: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
    sky: "border-sky-500/40 bg-sky-500/10 text-sky-300",
    amber: "border-amber-500/40 bg-amber-500/10 text-amber-300",
    rose: "border-rose-500/40 bg-rose-500/10 text-rose-300",
    violet: "border-violet-500/40 bg-violet-500/10 text-violet-300",
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full select-none overflow-hidden rounded-2xl border border-slate-800/90 bg-[#060913] shadow-[0_0_50px_rgba(14,165,233,0.06)]"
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
      <div className="pointer-events-none absolute top-3.5 left-3.5 flex flex-col gap-2 max-w-[72%]">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold backdrop-blur-md ${
              accentBadgeClass[analysis.regime.accent]
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            <span>{analysis.regime.label}</span>
          </span>
          {mode === "svd" && svdState ? (
            <span
              translate="no"
              className="notranslate inline-flex items-center gap-1.5 rounded-full border border-pink-400/40 bg-pink-500/15 px-3 py-1 text-xs font-mono font-medium text-pink-200 backdrop-blur-md"
            >
              <span>SVD {svdState.stageLabel}</span>
            </span>
          ) : null}
        </div>
        <p className="hidden sm:inline-block w-fit rounded-lg bg-slate-950/70 px-2.5 py-1 text-[11px] text-slate-300/90 backdrop-blur-md border border-slate-800/70">
          <span>{analysis.regime.tagline}</span>
        </p>
      </div>

      {/* Top-Right Eigenvector Lock Toast */}
      {probeEigenLock ? (
        <div
          key="eigen-lock"
          translate="no"
          className="notranslate pointer-events-none absolute top-3.5 right-3.5 animate-pulse rounded-full border border-amber-400/60 bg-amber-500/20 px-3.5 py-1.5 text-xs font-mono font-semibold text-amber-200 shadow-[0_0_24px_rgba(251,191,36,0.35)] backdrop-blur-md"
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
          className="pointer-events-none absolute top-3.5 right-3.5 hidden md:flex items-center gap-1.5 rounded-full border border-slate-800/80 bg-slate-950/75 px-3 py-1 text-[11px] text-slate-400 backdrop-blur-md"
        >
          <span>Drag</span>
          <span translate="no" className="notranslate font-mono text-emerald-400">î&apos;</span>
          <span>or</span>
          <span translate="no" className="notranslate font-mono text-sky-400">ĵ&apos;</span>
          <span>directly on canvas</span>
        </div>
      )}
    </div>
  );
}
