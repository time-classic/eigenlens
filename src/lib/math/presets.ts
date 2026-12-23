import { Matrix2, MatrixAnalysis } from "./linearAlgebra";

export interface MatrixPreset {
  id: string;
  name: string;
  shortLabel: string;
  matrix: Matrix2;
  badge: string;
  description: string;
  intuition: string;
  realWorldLink: string;
}

export const MATRIX_PRESETS: MatrixPreset[] = [
  {
    id: "symmetric-stretch",
    name: "Symmetric Stretch",
    shortLabel: "Symmetric",
    matrix: { a: 2, b: 1, c: 1, d: 2 },
    badge: "Spectral",
    description: "Perpendicular eigenlines at ±45° with eigenvalues λ₁ = 3 and λ₂ = 1.",
    intuition:
      "Because A = Aᵀ, the Spectral Theorem guarantees two orthogonal eigenvector directions. Along y = x vectors triple in length; along y = −x they stay fixed.",
    realWorldLink: "Covariance matrices in PCA & stress tensors in physics.",
  },
  {
    id: "shear",
    name: "Horizontal Shear",
    shortLabel: "Shear",
    matrix: { a: 1, b: 1, c: 0, d: 1 },
    badge: "Defective",
    description: "Slides horizontal layers sideways while keeping area constant (det = 1).",
    intuition:
      "Every point on the x-axis stays fixed (λ = 1), yet no second linearly independent eigenline exists. This is the classic non-diagonalizable Jordan block.",
    realWorldLink: "Italicizing fonts in graphics & laminar fluid flow.",
  },
  {
    id: "rotation-45",
    name: "45° Pure Rotation",
    shortLabel: "45° Rot",
    matrix: { a: 0.7071, b: -0.7071, c: 0.7071, d: 0.7071 },
    badge: "Complex λ",
    description: "Turns the entire plane counter-clockwise by 45° with det = +1.",
    intuition:
      "Every nonzero vector changes direction, so no real line maps back onto itself. That geometric impossibility is exactly why the eigenvalues are complex conjugates!",
    realWorldLink: "2D/3D camera rigs, robotics kinematics, and Fourier phase shifts.",
  },
  {
    id: "rank-1",
    name: "Rank-1 Collapse",
    shortLabel: "Rank-1",
    matrix: { a: 1, b: 1, c: 1, d: 1 },
    badge: "Singular",
    description: "Flattens 2D space onto the diagonal line y = x (det = 0, rank = 1).",
    intuition:
      "Both basis vectors land on (1, 1), collapsing the unit square's area to zero. Vectors along y = −x vanish into the origin (the nullspace, λ = 0).",
    realWorldLink: "Dimensionality reduction, low-rank LoRA adapters, and information loss.",
  },
  {
    id: "reflection",
    name: "Mirror Reflection",
    shortLabel: "Reflect",
    matrix: { a: 0, b: 1, c: 1, d: 0 },
    badge: "det = −1",
    description: "Swaps x and y coordinates, flipping orientation across the line y = x.",
    intuition:
      "Notice the unit square turns rose-red: det(A) = −1 signals orientation reversal. Vectors on y = x stay fixed (λ = +1), while vectors on y = −x flip backward (λ = −1).",
    realWorldLink: "Householder reflections used inside QR decomposition.",
  },
  {
    id: "inward-spiral",
    name: "Damped Spiral",
    shortLabel: "Spiral",
    matrix: { a: 0.7, b: -0.7, c: 0.7, d: 0.7 },
    badge: "|λ| < 1",
    description: "Rotates 45° and contracts gently (|λ| ≈ 0.99, det ≈ 0.98).",
    intuition:
      "Applying A repeatedly pulls vectors inward along a logarithmic spiral. In dynamical systems xₖ₊₁ = Axₖ, |λ| < 1 guarantees asymptotic stability toward the origin.",
    realWorldLink: "Damped harmonic oscillators & stable control loops.",
  },
  {
    id: "identity",
    name: "Identity (Reset)",
    shortLabel: "Identity",
    matrix: { a: 1, b: 0, c: 0, d: 1 },
    badge: "I₂",
    description: "Standard basis vectors î = (1, 0) and ĵ = (0, 1).",
    intuition:
      "Drag the green î' or blue ĵ' arrowheads directly on the canvas to bend space and watch the eigenvalues, determinant, and SVD ellipse react at 60fps.",
    realWorldLink: "The neutral reference frame of every linear coordinate system.",
  },
];

export interface GeometricChallenge {
  id: string;
  title: string;
  difficulty: "Beginner" | "Intermediate" | "Math Major";
  prompt: string;
  hint: string;
  targetDescription: string;
  evaluate: (analysis: MatrixAnalysis) => { passed: boolean; progressText: string };
}

export const BUILTIN_CHALLENGES: GeometricChallenge[] = [
  {
    id: "singular-nonzero",
    title: "Collapse Space Without Zero Columns",
    difficulty: "Beginner",
    prompt:
      "Drag î' and ĵ' so the matrix becomes singular (|det(A)| < 0.08), while keeping BOTH columns longer than 0.8.",
    hint: "Make î' and ĵ' lie on the exact same line through the origin (linearly dependent!).",
    targetDescription: "|det(A)| < 0.08 and ‖î'‖, ‖ĵ'‖ > 0.8",
    evaluate: (analysis) => {
      const m = analysis.matrix;
      const len1 = Math.hypot(m.a, m.c);
      const len2 = Math.hypot(m.b, m.d);
      const absDet = Math.abs(analysis.determinant);
      const passed = absDet < 0.08 && len1 > 0.8 && len2 > 0.8;
      return {
        passed,
        progressText: passed
          ? "Solved! Linearly dependent columns crush 2D area to zero."
          : `|det| = ${absDet.toFixed(2)} (need < 0.08), ‖î'‖ = ${len1.toFixed(1)}, ‖ĵ'‖ = ${len2.toFixed(1)}`,
      };
    },
  },
  {
    id: "flip-double",
    title: "Mirror & Double the Area",
    difficulty: "Beginner",
    prompt:
      "Flip the orientation of the plane and double the unit square's area so that det(A) is within 0.15 of −2.0.",
    hint: "Drag ĵ' to the clockwise side of î' (making the shaded parallelogram turn rose-red) and stretch its area to 2.",
    targetDescription: "det(A) ∈ [−2.15, −1.85]",
    evaluate: (analysis) => {
      const det = analysis.determinant;
      const passed = Math.abs(det + 2) <= 0.15;
      return {
        passed,
        progressText: passed
          ? `Solved! det(A) = ${det.toFixed(2)} — orientation flipped and area doubled.`
          : `Current det(A) = ${det.toFixed(2)} (target: −2.00 ± 0.15)`,
      };
    },
  },
  {
    id: "kill-real-eigens",
    title: "Banish All Real Eigenvectors",
    difficulty: "Intermediate",
    prompt:
      "Create a matrix with complex eigenvalues (zero real eigenlines) and positive area det(A) ≥ 0.8.",
    hint: "Think rotation! Put î' near (0, 1) and ĵ' near (−1, 0), or rotate both vectors together counter-clockwise.",
    targetDescription: "Complex eigenvalues & det(A) ≥ 0.8",
    evaluate: (analysis) => {
      const passed = analysis.eigen.type === "complex-conjugate" && analysis.determinant >= 0.8;
      return {
        passed,
        progressText: passed
          ? `Solved! Complex eigenvalues with rotation ≈ ${analysis.eigen.complex?.rotationAngleDeg.toFixed(0)}°.`
          : analysis.eigen.type === "complex-conjugate"
            ? `Eigenvalues are complex, but det = ${analysis.determinant.toFixed(2)} (need ≥ 0.8).`
            : `Still has real eigenvalues (Δ = ${analysis.eigen.discriminant.toFixed(2)} ≥ 0). Rotate î' and ĵ' together!`,
      };
    },
  },
  {
    id: "orthogonal-eigenlines",
    title: "Craft a Symmetric Spectral Matrix",
    difficulty: "Math Major",
    prompt:
      "Build a non-diagonal symmetric matrix (|b − c| < 0.08 and |b| > 0.4) with two distinct real eigenvalues.",
    hint: "Keep the off-diagonal entries equal (b ≈ c ≠ 0) so the eigenlines snap to 90° perpendicularity.",
    targetDescription: "|b − c| < 0.08, |b| > 0.4, distinct real λ",
    evaluate: (analysis) => {
      const m = analysis.matrix;
      const diff = Math.abs(m.b - m.c);
      const offDiag = Math.abs(m.b);
      const passed =
        diff < 0.08 && offDiag > 0.4 && analysis.eigen.type === "distinct-real";
      return {
        passed,
        progressText: passed
          ? "Solved! Symmetric matrices always have orthogonal real eigenvectors."
          : `|b − c| = ${diff.toFixed(2)} (need < 0.08), |b| = ${offDiag.toFixed(2)} (need > 0.4)`,
      };
    },
  },
];

export interface CompositionPreset {
  id: string;
  name: string;
  matrixA: Matrix2;
  matrixB: Matrix2;
  labelA: string;
  labelB: string;
  takeaway: string;
}

export const COMPOSITION_PRESETS: CompositionPreset[] = [
  {
    id: "rot-shear",
    name: "90° Rot + Shear",
    matrixA: { a: 0, b: -1, c: 1, d: 0 },
    matrixB: { a: 1, b: 1, c: 0, d: 1 },
    labelA: "Rotate 90°",
    labelB: "Shear (k=1)",
    takeaway:
      "Rotating first then shearing horizontally tilts the vertical house sideways; shearing first then rotating tilts it along a completely different axis.",
  },
  {
    id: "reflect-rot",
    name: "Reflect + 45° Rot",
    matrixA: { a: 0, b: 1, c: 1, d: 0 },
    matrixB: { a: 0.7071, b: -0.7071, c: 0.7071, d: 0.7071 },
    labelA: "Mirror y=x",
    labelB: "Rotate 45°",
    takeaway:
      "Reflections reverse clock-wise sense: rotating before vs after a mirror flip rotates in opposite directions!",
  },
  {
    id: "stretch-rot",
    name: "Stretch + 45° Rot",
    matrixA: { a: 2, b: 0, c: 0, d: 0.5 },
    matrixB: { a: 0.7071, b: -0.7071, c: 0.7071, d: 0.7071 },
    labelA: "Scale (2, 0.5)",
    labelB: "Rotate 45°",
    takeaway:
      "Scaling x/y first then rotating produces a tilted skinny ellipse; rotating first then scaling squashes along the horizontal/vertical axes instead.",
  },
  {
    id: "two-rotations",
    name: "30° + 60° Rot (Commutes)",
    matrixA: { a: 0.866, b: -0.5, c: 0.5, d: 0.866 },
    matrixB: { a: 0.5, b: -0.866, c: 0.866, d: 0.5 },
    labelA: "Rotate 30°",
    labelB: "Rotate 60°",
    takeaway:
      "2D rotations share the same origin axis and ALWAYS commute (SO(2) is abelian): B·A and A·B land on the exact same 90° house!",
  },
];
