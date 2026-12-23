import assert from "node:assert/strict";
import {
  Matrix2,
  analyzeComposition,
  analyzeMatrix,
  evaluateCompositionAnimation,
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

// Composition & Non-Commutativity tests
const rot90: Matrix2 = { a: 0, b: -1, c: 1, d: 0 };
const shearX: Matrix2 = { a: 1, b: 1, c: 0, d: 1 };
const compNonComm = analyzeComposition(rot90, shearX);
assert.equal(compNonComm.commutes, false);
assert.ok(compNonComm.commutatorNorm > 0.5, "Rot90 and Shear must not commute");
assertClose(
  compNonComm.ba.a * compNonComm.ba.d - compNonComm.ba.b * compNonComm.ba.c,
  compNonComm.detProduct,
  1e-5,
  "det(BA) == det(B)*det(A)"
);
assertClose(
  compNonComm.ab.a * compNonComm.ab.d - compNonComm.ab.b * compNonComm.ab.c,
  compNonComm.detProduct,
  1e-5,
  "det(AB) == det(A)*det(B)"
);

const compStart = evaluateCompositionAnimation(rot90, shearX, 0);
const compMid = evaluateCompositionAnimation(rot90, shearX, 0.5);
const compEnd = evaluateCompositionAnimation(rot90, shearX, 1);
assertMatrixClose(compStart.matrix, { a: 1, b: 0, c: 0, d: 1 }, 1e-6, "Compose t=0");
assertMatrixClose(compMid.matrix, rot90, 1e-6, "Compose t=0.5 == first");
assertMatrixClose(compEnd.matrix, compNonComm.ba, 1e-6, "Compose t=1 == second*first");

const rot30: Matrix2 = { a: Math.cos(Math.PI / 6), b: -Math.sin(Math.PI / 6), c: Math.sin(Math.PI / 6), d: Math.cos(Math.PI / 6) };
const rot60: Matrix2 = { a: Math.cos(Math.PI / 3), b: -Math.sin(Math.PI / 3), c: Math.sin(Math.PI / 3), d: Math.cos(Math.PI / 3) };
const compComm = analyzeComposition(rot30, rot60);
assert.equal(compComm.commutes, true);

console.log(`All ${TEST_MATRICES.length} matrix suites + composition tests passed.`);
