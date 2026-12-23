export interface Vec2 {
  x: number;
  y: number;
}

/**
 * 2x2 matrix A = [[a, b], [c, d]]
 * Column 1 = T(i-hat) = (a, c)
 * Column 2 = T(j-hat) = (b, d)
 */
export interface Matrix2 {
  a: number;
  b: number;
  c: number;
  d: number;
}

export type EigenType =
  | "distinct-real"
  | "repeated-scalar"
  | "repeated-defective"
  | "complex-conjugate";

export interface RealEigenpair {
  value: number;
  vector: Vec2; // unit vector
}

export interface EigenAnalysis {
  type: EigenType;
  discriminant: number;
  realPairs: RealEigenpair[];
  orthogonalEigenvectors: boolean;
  allDirectionsAreEigenvectors: boolean;
  complex?: {
    real: number;
    imag: number; // positive imaginary part
    modulus: number;
    rotationAngleRad: number; // signed CCW angle
    rotationAngleDeg: number;
  };
}

export interface SVDAnalysis {
  u: Matrix2; // orthogonal (det = +1 or -1)
  v: Matrix2; // proper rotation (det = +1)
  sigma1: number;
  sigma2: number;
  phiRad: number; // V = R(phi), so V^T = R(-phi)
  psiRad: number; // U = R(psi) * diag(1, hasReflection ? -1 : 1)
  hasReflection: boolean;
  conditionNumber: number | null; // null if singular
}

export type GeometricRegimeId =
  | "identity"
  | "zero"
  | "rank-1-collapse"
  | "pure-rotation"
  | "spiral"
  | "reflection"
  | "shear-defective"
  | "symmetric-stretch"
  | "uniform-scale"
  | "orientation-flip"
  | "general-invertible";

export interface GeometricRegime {
  id: GeometricRegimeId;
  label: string;
  tagline: string;
  accent: "emerald" | "sky" | "amber" | "rose" | "violet";
}

export interface MatrixAnalysis {
  matrix: Matrix2;
  determinant: number;
  trace: number;
  rank: 0 | 1 | 2;
  frobeniusNorm: number;
  isSymmetric: boolean;
  isOrthogonal: boolean;
  isSingular: boolean;
  flipsOrientation: boolean;
  columnSpaceDir: Vec2 | null; // unit direction when rank === 1
  nullSpaceDir: Vec2 | null; // unit direction when rank === 1
  eigen: EigenAnalysis;
  svd: SVDAnalysis;
  regime: GeometricRegime;
}

export const EPS = 1e-6;
export const IDENTITY_MATRIX: Matrix2 = { a: 1, b: 0, c: 0, d: 1 };

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function cleanZero(n: number, eps = 1e-9): number {
  return Math.abs(n) < eps ? 0 : n;
}

export function roundNice(n: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return cleanZero(Math.round(n * factor) / factor, 1e-9);
}

export function formatNum(n: number, decimals = 2): string {
  const cleaned = roundNice(n, decimals);
  if (Object.is(cleaned, -0)) return "0";
  return Number.isInteger(cleaned) ? String(cleaned) : cleaned.toFixed(decimals).replace(/\.?0+$/, "");
}

export function multiplyMatrixVec(m: Matrix2, v: Vec2): Vec2 {
  return {
    x: m.a * v.x + m.b * v.y,
    y: m.c * v.x + m.d * v.y,
  };
}

export function multiplyMatrices(m1: Matrix2, m2: Matrix2): Matrix2 {
  return {
    a: m1.a * m2.a + m1.b * m2.c,
    b: m1.a * m2.b + m1.b * m2.d,
    c: m1.c * m2.a + m1.d * m2.c,
    d: m1.c * m2.b + m1.d * m2.d,
  };
}

export function transposeMatrix(m: Matrix2): Matrix2 {
  return { a: m.a, b: m.c, c: m.b, d: m.d };
}

export function rotationMatrix(rad: number): Matrix2 {
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { a: cos, b: -sin, c: sin, d: cos };
}

export function lerpMatrix(from: Matrix2, to: Matrix2, t: number): Matrix2 {
  return {
    a: from.a + (to.a - from.a) * t,
    b: from.b + (to.b - from.b) * t,
    c: from.c + (to.c - from.c) * t,
    d: from.d + (to.d - from.d) * t,
  };
}

function normalizeCanonical(v: Vec2): Vec2 | null {
  const len = Math.hypot(v.x, v.y);
  if (len < 1e-10) return null;
  let x = v.x / len;
  let y = v.y / len;
  // Canonicalize sign so eigenvector lines stay stable during interactive dragging
  if (x < -1e-7 || (Math.abs(x) <= 1e-7 && y < 0)) {
    x = -x;
    y = -y;
  }
  return { x: cleanZero(x), y: cleanZero(y) };
}

function solveEigenvectorForRealLambda(m: Matrix2, lambda: number): Vec2 | null {
  // Nullspace of (A - lambda I) = [[a - l, b], [c, d - l]]
  const r1: Vec2 = { x: -m.b, y: m.a - lambda };
  const r2: Vec2 = { x: m.d - lambda, y: -m.c };
  const n1 = Math.hypot(r1.x, r1.y);
  const n2 = Math.hypot(r2.x, r2.y);
  return normalizeCanonical(n1 >= n2 ? r1 : r2);
}

export function computeEigenAnalysis(m: Matrix2): EigenAnalysis {
  const trace = m.a + m.d;
  const det = m.a * m.d - m.b * m.c;
  const discriminant = trace * trace - 4 * det;

  // Scalar multiple of identity: a === d and b === c === 0
  if (Math.abs(m.a - m.d) < EPS && Math.abs(m.b) < EPS && Math.abs(m.c) < EPS) {
    const val = cleanZero(m.a);
    return {
      type: "repeated-scalar",
      discriminant: 0,
      realPairs: [
        { value: val, vector: { x: 1, y: 0 } },
        { value: val, vector: { x: 0, y: 1 } },
      ],
      orthogonalEigenvectors: true,
      allDirectionsAreEigenvectors: true,
    };
  }

  if (discriminant > EPS) {
    const sqrtD = Math.sqrt(discriminant);
    const l1 = cleanZero((trace + sqrtD) / 2);
    const l2 = cleanZero((trace - sqrtD) / 2);
    const v1 = solveEigenvectorForRealLambda(m, l1);
    const v2 = solveEigenvectorForRealLambda(m, l2);
    const realPairs: RealEigenpair[] = [];
    if (v1) realPairs.push({ value: l1, vector: v1 });
    if (v2) realPairs.push({ value: l2, vector: v2 });

    const orthogonal =
      realPairs.length === 2
        ? Math.abs(
            realPairs[0].vector.x * realPairs[1].vector.x +
              realPairs[0].vector.y * realPairs[1].vector.y
          ) < 1e-3
        : false;

    return {
      type: "distinct-real",
      discriminant,
      realPairs,
      orthogonalEigenvectors: orthogonal,
      allDirectionsAreEigenvectors: false,
    };
  }

  if (Math.abs(discriminant) <= EPS) {
    const lambda = cleanZero(trace / 2);
    const v = solveEigenvectorForRealLambda(m, lambda);
    return {
      type: "repeated-defective",
      discriminant: 0,
      realPairs: v ? [{ value: lambda, vector: v }] : [],
      orthogonalEigenvectors: false,
      allDirectionsAreEigenvectors: false,
    };
  }

  // Complex conjugate eigenvalues: alpha +/- beta*i
  const real = cleanZero(trace / 2);
  const imag = Math.sqrt(-discriminant) / 2;
  const modulus = Math.hypot(real, imag);
  const sign = m.c >= 0 ? 1 : -1;
  const rotationAngleRad = sign * Math.atan2(imag, real);
  const rotationAngleDeg = (rotationAngleRad * 180) / Math.PI;

  return {
    type: "complex-conjugate",
    discriminant,
    realPairs: [],
    orthogonalEigenvectors: false,
    allDirectionsAreEigenvectors: false,
    complex: {
      real,
      imag,
      modulus,
      rotationAngleRad,
      rotationAngleDeg,
    },
  };
}

/**
 * Exact closed-form 2x2 SVD: A = U * Sigma * V^T
 * - V = R(phi) is always a proper rotation (det(V) = +1)
 * - sigma1 >= sigma2 >= 0
 * - U = R(psi) * diag(1, hasReflection ? -1 : 1)
 */
export function computeSVD(m: Matrix2): SVDAnalysis {
  // Symmetric Gram matrix A^T A = [[p, q], [q, r]]
  const p = m.a * m.a + m.c * m.c;
  const q = m.a * m.b + m.c * m.d;
  const r = m.b * m.b + m.d * m.d;

  let phi = Math.abs(2 * q) < 1e-12 && Math.abs(p - r) < 1e-12 ? 0 : 0.5 * Math.atan2(2 * q, p - r);
  let v = rotationMatrix(phi);
  let bMat = multiplyMatrices(m, v);

  let s1 = Math.hypot(bMat.a, bMat.c);
  let s2 = Math.hypot(bMat.b, bMat.d);

  // Ensure sigma1 >= sigma2 by rotating V by +pi/2 if needed (preserves det(V) = +1)
  if (s2 > s1 + 1e-12) {
    phi += Math.PI / 2;
    // Normalize phi into (-pi, pi]
    if (phi > Math.PI) phi -= 2 * Math.PI;
    v = rotationMatrix(phi);
    bMat = multiplyMatrices(m, v);
    s1 = Math.hypot(bMat.a, bMat.c);
    s2 = Math.hypot(bMat.b, bMat.d);
  }

  // Zero matrix case
  if (s1 < 1e-10) {
    return {
      u: { ...IDENTITY_MATRIX },
      v: { ...IDENTITY_MATRIX },
      sigma1: 0,
      sigma2: 0,
      phiRad: 0,
      psiRad: 0,
      hasReflection: false,
      conditionNumber: null,
    };
  }

  const psi = Math.atan2(bMat.c, bMat.a);
  const cosPsi = Math.cos(psi);
  const sinPsi = Math.sin(psi);

  // Proper orthogonal partner to u1 = (cosPsi, sinPsi) is (-sinPsi, cosPsi)
  const u2ProperX = -sinPsi;
  const u2ProperY = cosPsi;
  const signedS2 = bMat.b * u2ProperX + bMat.d * u2ProperY;
  const hasReflection = signedS2 < -1e-9;

  const u: Matrix2 = hasReflection
    ? { a: cosPsi, b: -u2ProperX, c: sinPsi, d: -u2ProperY }
    : { a: cosPsi, b: u2ProperX, c: sinPsi, d: u2ProperY };

  const sigma1 = cleanZero(s1, 1e-10);
  const sigma2 = cleanZero(Math.abs(signedS2), 1e-10);

  return {
    u,
    v,
    sigma1,
    sigma2,
    phiRad: cleanZero(phi, 1e-10),
    psiRad: cleanZero(psi, 1e-10),
    hasReflection,
    conditionNumber: sigma2 > EPS ? sigma1 / sigma2 : null,
  };
}

export interface SVDStageState {
  matrix: Matrix2;
  stage: 1 | 2 | 3;
  stageLabel: string;
  stageProgress: number;
}

/**
 * Evaluates the continuous 3-stage geometric SVD animation for t in [0, 1]:
 * Stage 1 [0, 1/3]: Rotate by V^T = R(-phi)
 * Stage 2 [1/3, 2/3]: Scale axes by Sigma (and flip y if det < 0)
 * Stage 3 [2/3, 1]: Rotate by U_rot = R(psi)
 */
export function evaluateSVDAnimation(svd: SVDAnalysis, tRaw: number): SVDStageState {
  const t = clamp(tRaw, 0, 1);
  const signedS2 = svd.hasReflection ? -svd.sigma2 : svd.sigma2;

  if (t <= 1 / 3) {
    const u = t * 3;
    const mat = rotationMatrix(-svd.phiRad * u);
    return {
      matrix: mat,
      stage: 1,
      stageLabel: "1. Align axes (Vᵀ)",
      stageProgress: u,
    };
  }

  const vt = rotationMatrix(-svd.phiRad);

  if (t <= 2 / 3) {
    const u = (t - 1 / 3) * 3;
    const sx = 1 + (svd.sigma1 - 1) * u;
    const sy = 1 + (signedS2 - 1) * u;
    const sigmaT: Matrix2 = { a: sx, b: 0, c: 0, d: sy };
    return {
      matrix: multiplyMatrices(sigmaT, vt),
      stage: 2,
      stageLabel: svd.hasReflection ? "2. Scale Σ & Flip" : "2. Stretch / Squash (Σ)",
      stageProgress: u,
    };
  }

  const u = (t - 2 / 3) * 3;
  const sigmaFull: Matrix2 = { a: svd.sigma1, b: 0, c: 0, d: signedS2 };
  const uRot = rotationMatrix(svd.psiRad * u);
  return {
    matrix: multiplyMatrices(uRot, multiplyMatrices(sigmaFull, vt)),
    stage: 3,
    stageLabel: "3. Final Rotation (U)",
    stageProgress: u,
  };
}

export interface CompositionStageState {
  matrix: Matrix2;
  stage: 1 | 2;
  stageLabel: string;
  stageProgress: number;
}

export interface CompositionAnalysis {
  ba: Matrix2; // B * A (apply A first, then B)
  ab: Matrix2; // A * B (apply B first, then A)
  commutator: Matrix2; // BA - AB
  commutatorNorm: number; // Frobenius norm ||BA - AB||_F
  commutes: boolean;
  detA: number;
  detB: number;
  detProduct: number;
}

/**
 * Evaluates a continuous 2-stage composition animation for applying `first` then `second`
 * (representing the product `second * first`) over t in [0, 1]:
 * Stage 1 [0, 0.5]: I -> first
 * Stage 2 [0.5, 1]: first -> second * first
 */
export function evaluateCompositionAnimation(
  first: Matrix2,
  second: Matrix2,
  tRaw: number,
  firstName = "A",
  secondName = "B"
): CompositionStageState {
  const t = clamp(tRaw, 0, 1);
  if (t <= 0.5) {
    const u = t * 2;
    return {
      matrix: lerpMatrix(IDENTITY_MATRIX, first, u),
      stage: 1,
      stageLabel: `1. Apply ${firstName}`,
      stageProgress: u,
    };
  }

  const u = (t - 0.5) * 2;
  const secondPartial = lerpMatrix(IDENTITY_MATRIX, second, u);
  return {
    matrix: multiplyMatrices(secondPartial, first),
    stage: 2,
    stageLabel: `2. Apply ${secondName} (${secondName}·${firstName})`,
    stageProgress: u,
  };
}

export function analyzeComposition(a: Matrix2, b: Matrix2): CompositionAnalysis {
  const ba = multiplyMatrices(b, a);
  const ab = multiplyMatrices(a, b);
  const commutator: Matrix2 = {
    a: cleanZero(ba.a - ab.a, 1e-8),
    b: cleanZero(ba.b - ab.b, 1e-8),
    c: cleanZero(ba.c - ab.c, 1e-8),
    d: cleanZero(ba.d - ab.d, 1e-8),
  };
  const commutatorNorm = cleanZero(
    Math.hypot(commutator.a, commutator.b, commutator.c, commutator.d),
    1e-8
  );
  const detA = cleanZero(a.a * a.d - a.b * a.c, 1e-8);
  const detB = cleanZero(b.a * b.d - b.b * b.c, 1e-8);
  return {
    ba,
    ab,
    commutator,
    commutatorNorm,
    commutes: commutatorNorm < 1e-2,
    detA,
    detB,
    detProduct: cleanZero(detA * detB, 1e-8),
  };
}

function classifyRegime(
  m: Matrix2,
  det: number,
  rank: 0 | 1 | 2,
  isSymmetric: boolean,
  isOrthogonal: boolean,
  eigen: EigenAnalysis
): GeometricRegime {
  if (rank === 0) {
    return {
      id: "zero",
      label: "Zero Collapse",
      tagline: "Every vector in 2D collapses to the origin.",
      accent: "rose",
    };
  }

  if (
    Math.abs(m.a - 1) < 1e-3 &&
    Math.abs(m.b) < 1e-3 &&
    Math.abs(m.c) < 1e-3 &&
    Math.abs(m.d - 1) < 1e-3
  ) {
    return {
      id: "identity",
      label: "Identity Transform",
      tagline: "Space stays untouched; every vector is an eigenvector with λ = 1.",
      accent: "emerald",
    };
  }

  if (rank === 1) {
    return {
      id: "rank-1-collapse",
      label: "Rank-1 Projection / Collapse",
      tagline: "det(A) = 0 — the entire 2D plane flattens onto a single 1D line.",
      accent: "rose",
    };
  }

  if (eigen.type === "repeated-scalar") {
    return {
      id: "uniform-scale",
      label: "Uniform Scaling",
      tagline: `Every direction scales identically by ${formatNum(m.a)}×.`,
      accent: "emerald",
    };
  }

  if (isOrthogonal && det > 0) {
    return {
      id: "pure-rotation",
      label: "Pure Rotation (Orthogonal)",
      tagline: "Preserves all lengths, angles, and area (det = +1) with no real eigenlines.",
      accent: "sky",
    };
  }

  if (isOrthogonal && det < 0) {
    return {
      id: "reflection",
      label: "Reflection (Mirror Flip)",
      tagline: "Preserves lengths while flipping orientation (det = −1) across its λ = +1 mirror line.",
      accent: "violet",
    };
  }

  if (eigen.type === "complex-conjugate") {
    return {
      id: "spiral",
      label: "Rotation + Scaling Spiral",
      tagline: "Complex eigenvalues mean no real vector stays on its own span line.",
      accent: "sky",
    };
  }

  if (eigen.type === "repeated-defective") {
    return {
      id: "shear-defective",
      label: "Defective Shear",
      tagline: "Repeated eigenvalue with only ONE eigenline — non-diagonalizable!",
      accent: "amber",
    };
  }

  if (isSymmetric) {
    return {
      id: "symmetric-stretch",
      label: "Symmetric Stretch (Spectral)",
      tagline: "Symmetric matrix: guaranteed real eigenvalues and perpendicular eigenlines.",
      accent: "emerald",
    };
  }

  if (det < 0) {
    return {
      id: "orientation-flip",
      label: "Orientation-Reversing Map",
      tagline: "Negative determinant flips the plane inside-out like a mirrored sheet.",
      accent: "rose",
    };
  }

  return {
    id: "general-invertible",
    label: "Invertible Linear Map",
    tagline: `Full-rank transform scaling areas by ${formatNum(Math.abs(det))}× with two distinct eigenlines.`,
    accent: "amber",
  };
}

export function analyzeMatrix(m: Matrix2): MatrixAnalysis {
  const det = cleanZero(m.a * m.d - m.b * m.c, 1e-8);
  const trace = cleanZero(m.a + m.d, 1e-8);
  const frobeniusNorm = Math.hypot(m.a, m.b, m.c, m.d);
  const svd = computeSVD(m);

  let rank: 0 | 1 | 2 = 2;
  if (svd.sigma1 < 1e-4) {
    rank = 0;
  } else if (svd.sigma2 < 1e-4) {
    rank = 1;
  }

  const isSymmetric = Math.abs(m.b - m.c) < 1e-3;

  // Check A^T A = I
  const ata00 = m.a * m.a + m.c * m.c;
  const ata01 = m.a * m.b + m.c * m.d;
  const ata11 = m.b * m.b + m.d * m.d;
  const isOrthogonal =
    Math.abs(ata00 - 1) < 2e-2 && Math.abs(ata11 - 1) < 2e-2 && Math.abs(ata01) < 2e-2;

  let columnSpaceDir: Vec2 | null = null;
  let nullSpaceDir: Vec2 | null = null;
  if (rank === 1) {
    const col1: Vec2 = { x: m.a, y: m.c };
    const col2: Vec2 = { x: m.b, y: m.d };
    columnSpaceDir = normalizeCanonical(
      Math.hypot(col1.x, col1.y) >= Math.hypot(col2.x, col2.y) ? col1 : col2
    );
    const n1: Vec2 = { x: -m.b, y: m.a };
    const n2: Vec2 = { x: m.d, y: -m.c };
    nullSpaceDir = normalizeCanonical(
      Math.hypot(n1.x, n1.y) >= Math.hypot(n2.x, n2.y) ? n1 : n2
    );
  }

  const eigen = computeEigenAnalysis(m);
  const regime = classifyRegime(m, det, rank, isSymmetric, isOrthogonal, eigen);

  return {
    matrix: m,
    determinant: det,
    trace,
    rank,
    frobeniusNorm,
    isSymmetric,
    isOrthogonal,
    isSingular: rank < 2,
    flipsOrientation: det < -1e-6,
    columnSpaceDir,
    nullSpaceDir,
    eigen,
    svd,
    regime,
  };
}

export function matrixToLatex(m: Matrix2): string {
  return `\\begin{bmatrix} ${formatNum(m.a)} & ${formatNum(m.b)} \\\\ ${formatNum(m.c)} & ${formatNum(m.d)} \\end{bmatrix}`;
}

export function characteristicPolyLatex(m: Matrix2): string {
  const tr = roundNice(m.a + m.d, 2);
  const det = roundNice(m.a * m.d - m.b * m.c, 2);
  const trTerm =
    Math.abs(tr) < 1e-6
      ? ""
      : tr > 0
        ? ` - ${formatNum(tr)}\\lambda`
        : ` + ${formatNum(-tr)}\\lambda`;
  const detTerm =
    Math.abs(det) < 1e-6
      ? ""
      : det > 0
        ? ` + ${formatNum(det)}`
        : ` - ${formatNum(-det)}`;
  return `\\lambda^2${trTerm}${detTerm} = 0`;
}
