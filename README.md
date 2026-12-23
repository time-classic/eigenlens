# EigenLens — Interactive Linear Algebra & AI Geometric Lab

> **Live Demo**: https://eigenlens.vercel.app · Built for **ForgeHacks December 2026** (`AI + Education` track).

**EigenLens** turns abstract 2×2 matrices into tactile, 60fps geometric intuition—pairing a **deterministic client-side mathematical engine** (exact eigen-decomposition, signed area determinant, rank/nullspace detection, and continuous 3-step SVD animation) with a **DeepSeek AI geometric tutor** that bridges natural language and rigorous linear algebra without arithmetic hallucinations.

## Key Features

- **Direct 60fps Canvas Manipulation**: Drag transformed basis vectors $\hat{i}'$ and $\hat{j}'$ directly on a 3Blue1Brown-inspired coordinate plane and watch the warped grid, signed determinant parallelogram, SVD ellipse, asymmetric reference house, and eigenvector span lines update instantaneously.
- **Asymmetric Reference Figure Overlay**: A built-in asymmetric house (right chimney, pennant flag, left door) sits inside the unit square—making orientation flips ($\det < 0$ turning rose-red and mirrored), shears, and rotations unmistakable at a glance.
- **Matrix Composition & Non-Commutativity Lab (`B·A vs A·B`)**: Animate two-stage transformations (`Apply A → Apply B` vs `Apply B → Apply A`) alongside an orange dashed ghost silhouette of the reversed order, live commutator norm $\|BA - AB\|_F$, and multiplicative determinant verification $\det(BA) = \det(B)\det(A) = \det(AB)$.
- **3-Step Geometric SVD Animation ($A = U\Sigma V^\top$)**: Scrub or animate any matrix through its exact three-stage decomposition — `1. Align axes (Vᵀ)` → `2. Stretch / Squash (Σ)` → `3. Final Rotation (U)` — including clean handling of reflections ($\det < 0$) and rank-1 collapses.
- **Eigenvector Lock Discovery**: Turn on the draggable purple probe vector $\mathbf{v}$ and sweep it around the plane; when $A\mathbf{v}$ aligns with $\mathbf{v}$, EigenLens triggers a live **Eigenvector Lock** indicator.
- **DeepSeek AI Geometric Tutor (Anti-Hallucination Architecture)**:
  - **Natural Language → Live Matrix**: Describe a geometric effect in English or Chinese (e.g., *"Collapse 2D space onto y = x"*, *"Rotate 45° and stretch by 1.5×"*) and watch the matrix animate immediately.
  - **Grounded Live Matrix Explanation**: Sends deterministic invariants computed by our math engine to DeepSeek (`deepseek-chat`) so the AI focuses purely on geometric intuition, KaTeX derivations, and real-world ML/physics connections.
  - **Zero-Key Demo Engine Fallback**: Works immediately out-of-the-box without an API key via a built-in deterministic geometric NLP & explanation engine.
- **Interactive Drag Challenges**: 4 real-time graded canvas challenges (singular rank-1 matrix, negative determinant area doubling, banning real eigenvectors, symmetric spectral theorem).

## Tech Stack

- **Framework**: Next.js (App Router), React 19, TypeScript, Tailwind CSS v4
- **Math & Visualization**: Custom closed-form 2×2 Linear Algebra & SVD engine, HiDPI HTML5 Canvas, KaTeX
- **AI & Validation**: DeepSeek API (`deepseek-chat` JSON mode) + Zod schema validation + deterministic local fallback
- **Observability & Hosting**: `@vercel/functions` Custom Metrics + Vercel

## Quick Start

```bash
pnpm install
cp .env.example .env.local
# Optional: add DEEPSEEK_API_KEY in .env.local for live DeepSeek reasoning
pnpm dev
```

Open `http://localhost:3000` in your browser.

### Verification Commands

```bash
pnpm test:math   # Verify SVD reconstruction, animation endpoints, and eigenpairs across 13 test matrices
pnpm typecheck   # TypeScript strict type check
pnpm build       # Production Next.js build
```

## Deploying to Vercel

1. Push this repository to GitHub.
2. Import the repository in [Vercel](https://vercel.com/new).
3. Add `DEEPSEEK_API_KEY` under **Project Settings → Environment Variables** (optional — Demo Engine works even without a key).
4. Deploy!
