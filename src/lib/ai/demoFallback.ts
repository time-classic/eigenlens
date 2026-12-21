import {
  Matrix2,
  analyzeMatrix,
  characteristicPolyLatex,
  clamp,
  formatNum,
  matrixToLatex,
  roundNice,
} from "../math/linearAlgebra";
import { TutorResult } from "./tutorTypes";

function extractNumbers(text: string): number[] {
  const matches = text.match(/-?\d+(?:\.\d+)?/g);
  return matches ? matches.map(Number).filter((n) => Number.isFinite(n)) : [];
}

/**
 * Deterministic natural-language -> 2x2 matrix synthesizer used as a fast offline
 * Demo Engine whenever DEEPSEEK_API_KEY is not configured or unavailable.
 */
export function buildDemoPromptToMatrix(rawPrompt: string): TutorResult {
  const text = rawPrompt.trim();
  const lower = text.toLowerCase();
  const nums = extractNumbers(text);

  let matrix: Matrix2 = { a: 2, b: 1, c: 1, d: 2 };
  let title = "Symmetric Stretch Matrix";
  let recommendedMode: "direct" | "svd" = "direct";
  let realWorldConnection = "Principal Component Analysis (PCA) stretches data along orthogonal covariance eigenvectors.";

  // Explicit 4-entry matrix like [[2,1],[1,2]] or "2 1 1 2"
  if (nums.length === 4 && !lower.includes("deg") && !lower.includes("度")) {
    matrix = {
      a: clamp(roundNice(nums[0], 2), -4, 4),
      b: clamp(roundNice(nums[1], 2), -4, 4),
      c: clamp(roundNice(nums[2], 2), -4, 4),
      d: clamp(roundNice(nums[3], 2), -4, 4),
    };
    title = "Custom Parsed 2×2 Matrix";
    realWorldConnection = "Every 2×2 linear layer, Jacobian approximation, or 2D graphics transform acts by moving the basis vectors.";
  } else if (
    lower.includes("collapse") ||
    lower.includes("squash") ||
    lower.includes("flatten") ||
    lower.includes("rank 1") ||
    lower.includes("rank-1") ||
    lower.includes("singular") ||
    lower.includes("project") ||
    text.includes("压缩") ||
    text.includes("奇异") ||
    text.includes("投影") ||
    text.includes("秩为1") ||
    text.includes("直线")
  ) {
    if (lower.includes("x-axis") || lower.includes("x axis") || text.includes("x轴")) {
      matrix = { a: 1, b: 0, c: 0, d: 0 };
      title = "Orthogonal Projection onto the x-Axis";
    } else if (lower.includes("y-axis") || lower.includes("y axis") || text.includes("y轴")) {
      matrix = { a: 0, b: 0, c: 0, d: 1 };
      title = "Orthogonal Projection onto the y-Axis";
    } else if (lower.includes("y = -x") || lower.includes("y=-x")) {
      matrix = { a: 0.5, b: -0.5, c: -0.5, d: 0.5 };
      title = "Projection onto y = −x";
    } else {
      matrix = { a: 1, b: 1, c: 1, d: 1 };
      title = "Rank-1 Collapse onto y = x";
    }
    recommendedMode = "svd";
    realWorldConnection = "Low-rank bottlenecks (like LoRA and autoencoders) compress higher-dimensional inputs onto lower-dimensional subspaces.";
  } else if (
    lower.includes("spiral") ||
    text.includes("螺旋") ||
    ((lower.includes("rotat") || text.includes("旋转")) &&
      (lower.includes("scale") ||
        lower.includes("stretch") ||
        lower.includes("shrink") ||
        text.includes("缩放") ||
        text.includes("放大") ||
        text.includes("缩小")))
  ) {
    const angleDeg = nums.find((n) => Math.abs(n) >= 10) ?? 45;
    const scale = nums.find((n) => Math.abs(n) > 0 && Math.abs(n) < 10) ?? (lower.includes("shrink") || text.includes("缩小") ? 0.7 : 1.5);
    const rad = (angleDeg * Math.PI) / 180;
    const c = roundNice(scale * Math.cos(rad), 2);
    const s = roundNice(scale * Math.sin(rad), 2);
    matrix = { a: clamp(c, -4, 4), b: clamp(-s, -4, 4), c: clamp(s, -4, 4), d: clamp(c, -4, 4) };
    title = `${angleDeg}° Rotation + ${scale}× Scaling`;
    realWorldConnection = "Discrete dynamical systems and spiral trajectories in control engineering have complex eigenvalues with modulus ≠ 1.";
  } else if (lower.includes("rotat") || text.includes("旋转") || text.includes("转")) {
    const angleDeg = nums[0] ?? 45;
    const rad = (angleDeg * Math.PI) / 180;
    const c = roundNice(Math.cos(rad), 2);
    const s = roundNice(Math.sin(rad), 2);
    matrix = { a: c, b: -s, c: s, d: c };
    title = `Pure ${angleDeg}° Rotation`;
    realWorldConnection = "2D/3D graphics engines and robotics use orthogonal rotation matrices because they preserve distances and angles.";
  } else if (
    lower.includes("shear") ||
    text.includes("错切") ||
    text.includes("切变") ||
    lower.includes("defective") ||
    lower.includes("one eigenvector") ||
    text.includes("一个特征")
  ) {
    const k = clamp(roundNice(nums[0] ?? 1.2, 2), -3, 3);
    const vertical = lower.includes("vertical") || text.includes("垂直") || text.includes("竖");
    matrix = vertical ? { a: 1, b: 0, c: k, d: 1 } : { a: 1, b: k, c: 0, d: 1 };
    title = vertical ? `Vertical Shear (k = ${k})` : `Horizontal Shear (k = ${k})`;
    recommendedMode = "svd";
    realWorldConnection = "Shears preserve area (det = 1) and show up in italic typography rendering and viscous fluid deformation.";
  } else if (
    lower.includes("reflect") ||
    lower.includes("mirror") ||
    lower.includes("flip") ||
    text.includes("反射") ||
    text.includes("镜像") ||
    text.includes("翻转")
  ) {
    if (lower.includes("x-axis") || lower.includes("x axis") || text.includes("x轴")) {
      matrix = { a: 1, b: 0, c: 0, d: -1 };
      title = "Reflection Across the x-Axis";
    } else if (lower.includes("y-axis") || lower.includes("y axis") || text.includes("y轴")) {
      matrix = { a: -1, b: 0, c: 0, d: 1 };
      title = "Reflection Across the y-Axis";
    } else {
      matrix = { a: 0, b: 1, c: 1, d: 0 };
      title = "Mirror Reflection Across y = x";
    }
    realWorldConnection = "Householder reflections are the numerical workhorse inside stable QR and SVD solvers.";
  } else if (lower.includes("svd") || lower.includes("ellipse") || text.includes("奇异值")) {
    matrix = { a: 1.8, b: 1.1, c: -0.6, d: 0.9 };
    title = "Anisotropic Transform for SVD";
    recommendedMode = "svd";
    realWorldConnection = "SVD decomposes any matrix into align → stretch → rotate, powering image compression and recommender systems.";
  } else if (lower.includes("scale") || lower.includes("stretch") || text.includes("拉伸") || text.includes("放大")) {
    const sx = clamp(roundNice(nums[0] ?? 2, 2), -4, 4);
    const sy = clamp(roundNice(nums[1] ?? 0.5, 2), -4, 4);
    matrix = { a: sx, b: 0, c: 0, d: sy };
    title = `Axis-Aligned Scaling (${sx}×, ${sy}×)`;
    realWorldConnection = "Diagonal scaling models independent feature normalization along coordinate axes.";
  }

  return buildDemoExplanation(matrix, {
    titleOverride: title,
    recommendedMode,
    realWorldOverride: realWorldConnection,
  });
}

export function buildDemoExplanation(
  matrix: Matrix2,
  options?: {
    titleOverride?: string;
    recommendedMode?: "direct" | "svd";
    realWorldOverride?: string;
  }
): TutorResult {
  const a = analyzeMatrix(matrix);
  const title = options?.titleOverride ?? a.regime.label;

  const steps: string[] = [
    `A = ${matrixToLatex(matrix)}, \\quad \\det(A) = ${formatNum(a.determinant)}, \\quad \\operatorname{tr}(A) = ${formatNum(a.trace)}`,
    characteristicPolyLatex(matrix),
  ];

  let intuition = "";
  let keyTakeaway = "";
  let tryThis = "";
  let realWorldConnection =
    options?.realWorldOverride ??
    "Linear maps form the building blocks of neural network layers, 3D graphics transforms, and differential equations.";

  if (a.rank === 0) {
    steps.push(`\\lambda_1 = \\lambda_2 = 0, \\quad \\operatorname{rank}(A) = 0`);
    intuition =
      "Both transformed basis vectors sit at the origin (0, 0). Every vector in the entire 2D plane is annihilated to zero, destroying all geometric information.";
    keyTakeaway = "Rank 0 means zero area and complete collapse to the origin.";
    tryThis = "Drag î' away from the origin to lift the rank from 0 to 1, then drag ĵ' off that line to reach full rank 2.";
  } else if (a.rank === 1) {
    steps.push(
      `\\operatorname{rank}(A) = 1, \\quad \\sigma_1 = ${formatNum(a.svd.sigma1)}, \\; \\sigma_2 = 0`
    );
    intuition =
      "The transformed basis vectors î' and ĵ' are collinear, so the unit square squashes down to zero area (det = 0). Every input vector lands on the single 1D column-space line, while vectors along the nullspace vanish to the origin.";
    keyTakeaway = "det(A) = 0 always means dimensional collapse — the transformation is non-invertible.";
    tryThis = "Switch to SVD 3-Step mode and watch Stage 2 squash the y-axis by σ₂ = 0 before rotating into the output line.";
    realWorldConnection =
      options?.realWorldOverride ??
      "Rank-1 matrices are the atomic pieces of image compression, LoRA fine-tuning, and truncated SVD.";
  } else if (a.eigen.type === "complex-conjugate" && a.eigen.complex) {
    const { real, imag, modulus, rotationAngleDeg } = a.eigen.complex;
    steps.push(
      `\\lambda = ${formatNum(real)} \\pm ${formatNum(imag)}i, \\quad |\\lambda| = ${formatNum(modulus)}, \\; \\theta \\approx ${formatNum(rotationAngleDeg, 1)}^\\circ`
    );
    steps.push(`\\sigma_1 = ${formatNum(a.svd.sigma1)}, \\quad \\sigma_2 = ${formatNum(a.svd.sigma2)}`);
    intuition = `Because the discriminant Δ = ${formatNum(a.eigen.discriminant)} < 0, there are NO real eigenvector lines on the plane—every nonzero vector rotates by roughly ${formatNum(rotationAngleDeg, 1)}° and scales by a factor of ${formatNum(modulus)}.`;
    keyTakeaway = "Complex eigenvalues are not mysterious: in 2D they literally mean rotation plus scaling.";
    tryThis = "Enable the purple probe vector v and drag it around the circle—notice Av never lines up with v!";
    realWorldConnection =
      options?.realWorldOverride ??
      "Oscillatory dynamics in robotics, RLC circuits, and Fourier transforms are governed by complex eigenpairs.";
  } else if (a.eigen.type === "repeated-defective" && a.eigen.realPairs[0]) {
    const l = a.eigen.realPairs[0].value;
    steps.push(`\\lambda_1 = \\lambda_2 = ${formatNum(l)} \\text{ (geometric multiplicity } 1\\text{)}`);
    steps.push(`\\sigma_1 = ${formatNum(a.svd.sigma1)}, \\quad \\sigma_2 = ${formatNum(a.svd.sigma2)}`);
    intuition = `This matrix has a repeated eigenvalue λ = ${formatNum(l)} with only ONE surviving eigenline. Space slides parallel to that line without rotating it, making the matrix non-diagonalizable (a Jordan block), even though SVD still cleanly decomposes it!`;
    keyTakeaway = "Even when eigendecomposition fails (defective shear), SVD always exists as Rotate → Stretch → Rotate.";
    tryThis = "Toggle SVD 3-Step mode and press Play to see how a shear is secretly just a rotation, a stretch, and another rotation.";
  } else {
    const pairs = a.eigen.realPairs;
    if (pairs.length === 2) {
      steps.push(`\\lambda_1 = ${formatNum(pairs[0].value)}, \\quad \\lambda_2 = ${formatNum(pairs[1].value)}`);
    }
    steps.push(
      `\\sigma_1 = ${formatNum(a.svd.sigma1)}, \\quad \\sigma_2 = ${formatNum(a.svd.sigma2)}, \\quad \\kappa(A) = ${a.svd.conditionNumber ? formatNum(a.svd.conditionNumber) : "\\infty"}`
    );
    const flipNote = a.flipsOrientation
      ? " Because det(A) < 0, the shaded unit square turns rose-red, showing that the plane was mirrored inside-out."
      : ` The unit square scales its area by |det(A)| = ${formatNum(Math.abs(a.determinant))}× while preserving orientation.`;
    const symNote = a.isSymmetric
      ? " Notice the two golden eigenlines meet at a crisp 90° angle—a visual proof of the Spectral Theorem for symmetric matrices."
      : "";
    intuition = `Vectors lying along the golden eigenlines never get knocked off their span; they simply stretch or reverse by λ₁ and λ₂.${flipNote}${symNote}`;
    keyTakeaway = a.flipsOrientation
      ? "Negative determinant = orientation reversal (at least one eigenvalue flips direction)."
      : a.isSymmetric
        ? "Symmetric matrices guarantee real eigenvalues and perpendicular eigenvectors."
        : "Eigenvectors reveal the invariant axes where a matrix acts like simple scalar multiplication.";
    tryThis = "Drag the purple probe vector v until it lies on a golden dashed eigenline—watch Av lock right onto the same ray!";
  }

  return {
    title,
    matrix,
    intuition,
    keyTakeaway,
    mathStepsLatex: steps.slice(0, 4),
    realWorldConnection,
    tryThis,
    recommendedMode: options?.recommendedMode ?? (a.rank === 1 || a.eigen.type === "repeated-defective" ? "svd" : "direct"),
  };
}
