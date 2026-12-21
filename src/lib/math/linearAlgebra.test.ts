import assert from "node:assert/strict";
import {
  Matrix2,
  analyzeMatrix,
  evaluateSVDAnimation,
  multiplyMatrices,
  multiplyMatrixVec,
  transposeMatrix,
} from "./linearAlgebra";

function assertClose(actual: number, expected: number, tol = 1e-4, label = "") {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${label}: expected ${expected}, got ${actual} (diff ${Math.abs(actual - expected)})`
  );
}

function assertMatrixClose(actual: Matrix2, expected: Matrix2, tol = 1e-4, label = "") {
  assertClose(actual.a, expected.a, tol, `${label}.a`);
  assertClose(actual.b, expected.b, tol, `${label}.b`);
  assertClose(actual.c, expected.c, tol, `${label}.c`);
  assertClose(actual.d, expected.d, tol, `${label}.d`);
}

const TEST_MATRICES: Array<{ name: string; m: Matrix2 }> = [
  { name: "Identity", m: { a: 1, b: 0, c: 0, d: 1 } },
  { name: "Zero", m: { a: 0, b: 0, c: 0, d: 0 } },
  { name: "Symmetric Stretch", m: { a: 2, b: 1, c: 1, d: 2 } },
  { name: "Horizontal Shear", m: { a: 1, b: 1, c: 0, d: 1 } },
  { name: "Vertical Shear", m: { a: 1, b: 0, c: -2, d: 1 } },
  { name: "45deg Rotation", m: { a: Math.SQRT1_2, b: -Math.SQRT1_2, c: Math.SQRT1_2, d: Math.SQRT1_2 } },
  { name: "-60deg Rotation", m: { a: 0.5, b: Math.sqrt(3) / 2, c: -Math.sqrt(3) / 2, d: 0.5 } },
  { name: "Rank-1 Diagonal", m: { a: 1, b: 1, c: 1, d: 1 } },
  { name: "Rank-1 Vertical", m: { a: 0, b: 0, c: 2, d: -3 } },
  { name: "Reflection y=x", m: { a: 0, b: 1, c: 1, d: 0 } },
  { name: "Reflection + Stretch", m: { a: 2, b: 0.5, c: 1.5, d: -1.5 } },
  { name: "Damped Spiral", m: { a: 0.7, b: -0.7, c: 0.7, d: 0.7 } },
  { name: "Anisotropic Negative Det", m: { a: -1.5, b: 2.2, c: 0.8, d: 1.1 } },
];

for (const { name, m } of TEST_MATRICES) {
  const analysis = analyzeMatrix(m);

  // 1. Verify SVD reconstruction: U * Sigma * V^T == A
  const sigma: Matrix2 = { a: analysis.svd.sigma1, b: 0, c: 0, d: analysis.svd.sigma2 };
  const reconstructed = multiplyMatrices(
    multiplyMatrices(analysis.svd.u, sigma),
    transposeMatrix(analysis.svd.v)
  );
  assertMatrixClose(reconstructed, m, 1e-6, `[${name}] SVD U*Sigma*V^T`);

  // 2. Verify SVD animation endpoints: t=0 -> I, t=1 -> A
  const svdStart = evaluateSVDAnimation(analysis.svd, 0);
  const svdEnd = evaluateSVDAnimation(analysis.svd, 1);
  assertMatrixClose(svdStart.matrix, { a: 1, b: 0, c: 0, d: 1 }, 1e-6, `[${name}] SVD t=0`);
  assertMatrixClose(svdEnd.matrix, m, 1e-6, `[${name}] SVD t=1`);

  // 3. Verify sigma1 >= sigma2 >= 0 and |det(A)| == sigma1 * sigma2
  assert.ok(analysis.svd.sigma1 >= analysis.svd.sigma2 - 1e-9, `[${name}] sigma1 >= sigma2`);
  assert.ok(analysis.svd.sigma2 >= -1e-9, `[${name}] sigma2 >= 0`);
  assertClose(
    Math.abs(analysis.determinant),
    analysis.svd.sigma1 * analysis.svd.sigma2,
    1e-5,
    `[${name}] |det| == sigma1 * sigma2`
  );

  // 4. Verify real eigenpairs satisfy A*v == lambda*v
  for (const pair of analysis.eigen.realPairs) {
    const av = multiplyMatrixVec(m, pair.vector);
    assertClose(av.x, pair.value * pair.vector.x, 1e-5, `[${name}] Av.x == lv.x`);
    assertClose(av.y, pair.value * pair.vector.y, 1e-5, `[${name}] Av.y == lv.y`);
  }
}

// Specific mathematical classification assertions
const sym = analyzeMatrix({ a: 2, b: 1, c: 1, d: 2 });
assert.equal(sym.eigen.type, "distinct-real");
assert.equal(sym.eigen.orthogonalEigenvectors, true);

const shear = analyzeMatrix({ a: 1, b: 1, c: 0, d: 1 });
assert.equal(shear.eigen.type, "repeated-defective");
assert.equal(shear.eigen.realPairs.length, 1);

const rot = analyzeMatrix({ a: 0, b: -1, c: 1, d: 0 });
assert.equal(rot.eigen.type, "complex-conjugate");
assertClose(rot.eigen.complex?.rotationAngleDeg ?? 0, 90, 1e-3, "90deg rotation angle");

const rank1 = analyzeMatrix({ a: 1, b: 1, c: 1, d: 1 });
assert.equal(rank1.rank, 1);
assert.equal(rank1.isSingular, true);

console.log(`All ${TEST_MATRICES.length} matrix suites passed (SVD, animation endpoints, eigenpairs, regimes).`);
