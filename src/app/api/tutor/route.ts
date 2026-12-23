import { NextRequest, NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { analyzeMatrix, formatNum } from "@/lib/math/linearAlgebra";
import { buildDemoExplanation, buildDemoPromptToMatrix } from "@/lib/ai/demoFallback";
import {
  TutorApiResponse,
  TutorRequestSchema,
  TutorResultSchema,
} from "@/lib/ai/tutorTypes";

const DEFAULT_BASE_URL = "https://api.deepseek.com";
const DEFAULT_MODEL = "deepseek-chat";

// Lightweight per-IP sliding-window rate limiter to protect the server-side API key
const RATE_WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 15;
const MAX_TRACKED_IPS = 500;
const ipBuckets = new Map<string, number[]>();

function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim() || "unknown";
  }
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

function checkRateLimit(ip: string, now = Date.now()): { allowed: boolean; retryAfterSec: number } {
  const cutoff = now - RATE_WINDOW_MS;
  const existing = ipBuckets.get(ip) ?? [];
  const recent = existing.filter((ts) => ts > cutoff);

  if (recent.length >= MAX_REQUESTS_PER_WINDOW) {
    ipBuckets.set(ip, recent);
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_WINDOW_MS - now) / 1000));
    return { allowed: false, retryAfterSec };
  }

  recent.push(now);
  ipBuckets.set(ip, recent);

  if (ipBuckets.size > MAX_TRACKED_IPS) {
    for (const [key, timestamps] of ipBuckets) {
      const pruned = timestamps.filter((ts) => ts > cutoff);
      if (pruned.length === 0) ipBuckets.delete(key);
      else ipBuckets.set(key, pruned);
    }
  }

  return { allowed: true, retryAfterSec: 0 };
}

function sanitizeApiKey(raw?: string | null): string {
  if (!raw) return "";
  return raw
    .trim()
    .replace(/^['"]+|['"]+$/g, "")
    .replace(/^Bearer\s+/i, "")
    .replace(/[\r\n\t]+/g, "")
    .trim();
}

function sanitizeHttpsBaseUrl(raw?: string | null): string | null {
  if (!raw?.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host.startsWith("127.") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.") ||
      host === "0.0.0.0" ||
      host.includes(":")
    ) {
      return null;
    }
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

function getDeepSeekConfig(req: NextRequest) {
  const userKey = sanitizeApiKey(req.headers.get("x-deepseek-key"));
  const envKey = sanitizeApiKey(process.env.DEEPSEEK_API_KEY);
  const apiKey = userKey || envKey || "";

  const userBaseUrl = sanitizeHttpsBaseUrl(req.headers.get("x-deepseek-base-url"));
  const envBaseUrl = sanitizeHttpsBaseUrl(process.env.DEEPSEEK_BASE_URL);
  const baseUrl = userBaseUrl || envBaseUrl || DEFAULT_BASE_URL;

  const userModel = req.headers.get("x-deepseek-model")?.trim();
  const envModel = process.env.DEEPSEEK_MODEL?.trim();
  const model = userModel || envModel || DEFAULT_MODEL;

  const endpoint = baseUrl.endsWith("/chat/completions")
    ? baseUrl
    : `${baseUrl}/chat/completions`;

  return { apiKey, baseUrl, endpoint, model, isUsingUserKey: Boolean(userKey) };
}

export async function GET() {
  return NextResponse.json({
    hasServerKey: Boolean(process.env.DEEPSEEK_API_KEY?.trim()),
    model: process.env.DEEPSEEK_MODEL?.trim() || DEFAULT_MODEL,
  });
}

export async function POST(req: NextRequest) {
  const startedAt = performance.now();
  let actionTag = "unknown";
  let providerTag: "deepseek" | "demo" = "demo";

  try {
    const body = await req.json();
    const parsed = TutorRequestSchema.safeParse(body);
    if (!parsed.success) {
      metric("eigenlens.ai.requests", 1, { action: "invalid", provider: "none", outcome: "bad_request" });
      return NextResponse.json(
        { error: "Invalid request payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { action, prompt = "", matrix } = parsed.data;
    actionTag = action;

    const { apiKey, endpoint, model, isUsingUserKey } = getDeepSeekConfig(req);
    const analysis = analyzeMatrix(matrix);

    // If no DeepSeek key is configured, serve the deterministic local Demo Engine cleanly.
    if (!apiKey) {
      const demoResult =
        action === "prompt-to-matrix" && prompt.trim().length > 0
          ? buildDemoPromptToMatrix(prompt)
          : buildDemoExplanation(matrix);

      metric("eigenlens.ai.requests", 1, { action, provider: "demo", outcome: "success" });
      const payload: TutorApiResponse = {
        result: demoResult,
        source: "demo",
        model: "deterministic-math-engine",
        notice: "Running in local Demo Engine mode. Add DEEPSEEK_API_KEY (or click API Key) for live DeepSeek reasoning.",
      };
      return NextResponse.json(payload);
    }

    // Apply lightweight per-IP rate limit only when using the shared server-side key
    if (!isUsingUserKey) {
      const clientIp = getClientIp(req);
      const { allowed, retryAfterSec } = checkRateLimit(clientIp);
      if (!allowed) {
        metric("eigenlens.ai.requests", 1, {
          action,
          provider: "deepseek",
          outcome: "rate_limited",
        });
        const demoResult =
          action === "prompt-to-matrix" && prompt.trim().length > 0
            ? buildDemoPromptToMatrix(prompt)
            : buildDemoExplanation(matrix);
        const payload: TutorApiResponse = {
          result: demoResult,
          source: "demo",
          model: "deterministic-math-engine",
          notice: `Rate limit reached (${MAX_REQUESTS_PER_WINDOW} AI calls/min) — showing local Demo Engine. Live AI resets in ~${retryAfterSec}s.`,
        };
        return NextResponse.json(payload, {
          headers: { "Retry-After": String(retryAfterSec) },
        });
      }
    }

    providerTag = "deepseek";

    const verifiedFacts = {
      matrix,
      determinant: formatNum(analysis.determinant, 3),
      trace: formatNum(analysis.trace, 3),
      rank: analysis.rank,
      isSymmetric: analysis.isSymmetric,
      isOrthogonal: analysis.isOrthogonal,
      regime: analysis.regime.label,
      eigenType: analysis.eigen.type,
      realEigenpairs: analysis.eigen.realPairs.map((p) => ({
        lambda: formatNum(p.value, 3),
        vector: [formatNum(p.vector.x, 3), formatNum(p.vector.y, 3)],
      })),
      complexEigen: analysis.eigen.complex
        ? {
            real: formatNum(analysis.eigen.complex.real, 3),
            imag: formatNum(analysis.eigen.complex.imag, 3),
            modulus: formatNum(analysis.eigen.complex.modulus, 3),
            rotationDeg: formatNum(analysis.eigen.complex.rotationAngleDeg, 1),
          }
        : null,
      svd: {
        sigma1: formatNum(analysis.svd.sigma1, 3),
        sigma2: formatNum(analysis.svd.sigma2, 3),
        hasReflection: analysis.svd.hasReflection,
      },
    };

    const systemPrompt = [
      "You are EigenLens, an expert linear algebra geometric tutor inspired by 3Blue1Brown.",
      "You MUST respond with a single valid JSON object matching this exact schema (no markdown fences, no extra keys):",
      "{",
      '  "title": "short catchy title (max 8 words)",',
      '  "matrix": { "a": number, "b": number, "c": number, "d": number },',
      '  "intuition": "2-3 crisp sentences explaining what happens geometrically to 2D space, area, and eigenlines",',
      '  "keyTakeaway": "one memorable punchline sentence",',
      '  "mathStepsLatex": ["LaTeX formula 1 (without surrounding $)", "LaTeX formula 2", "LaTeX formula 3"],',
      '  "realWorldConnection": "1 crisp sentence linking this matrix to ML, graphics, physics, or data science",',
      '  "tryThis": "1 concrete action the student can try right now on the interactive canvas",',
      '  "recommendedMode": "direct" or "svd"',
      "}",
      "Rules:",
      "- Keep all matrix entries strictly between -4 and 4 and round to at most 2 decimals.",
      "- NEVER invent wrong arithmetic. When explaining the current matrix, trust the provided Verified Engine Facts verbatim.",
      "- Write mathStepsLatex as pure KaTeX-compatible LaTeX strings (no $ delimiters, escape backslashes properly in JSON).",
      "- Match the user's language (English by default; if the user wrote Chinese, explain clearly in concise English or bilingual terms while keeping math crisp).",
    ].join("\n");

    const userMessage =
      action === "prompt-to-matrix"
        ? `User request: "${prompt.trim()}"\nCurrent matrix on screen: ${JSON.stringify(matrix)}.\nDesign the best 2x2 matrix A = [[a, b], [c, d]] (columns are T(i-hat)=(a,c), T(j-hat)=(b,d)) that visually illustrates the user's request, and explain its geometry clearly.`
        : `Explain the exact geometry of the user's live matrix using these Verified Engine Facts (do not alter the matrix entries):\n${JSON.stringify(verifiedFacts, null, 2)}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 16000);

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.3,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userMessage },
          ],
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        let detail = "";
        try {
          const rawErr = await response.text();
          const parsedErr = JSON.parse(rawErr) as { error?: { message?: string }; message?: string };
          detail = parsedErr?.error?.message || parsedErr?.message || rawErr.slice(0, 140);
        } catch {
          // ignore body parse failure
        }
        throw new Error(detail ? `HTTP ${response.status}: ${detail}` : `DeepSeek HTTP ${response.status}`);
      }

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawContent = data.choices?.[0]?.message?.content;
      if (!rawContent) {
        throw new Error("Empty response content from DeepSeek");
      }

      const cleaned = rawContent
        .trim()
        .replace(/^```(?:json)?/i, "")
        .replace(/```$/i, "")
        .trim();

      const jsonObj = JSON.parse(cleaned);
      const validated = TutorResultSchema.safeParse(jsonObj);
      if (!validated.success) {
        throw new Error("DeepSeek output did not match strict schema");
      }

      // For explain-current, always preserve the exact on-screen matrix.
      const finalResult =
        action === "explain-current"
          ? { ...validated.data, matrix }
          : validated.data;

      metric("eigenlens.ai.requests", 1, { action, provider: "deepseek", outcome: "success" });

      const payload: TutorApiResponse = {
        result: finalResult,
        source: "deepseek",
        model,
      };
      return NextResponse.json(payload);
    } catch (upstreamError) {
      clearTimeout(timeoutId);
      const errMsg =
        upstreamError instanceof Error ? upstreamError.message : "Upstream DeepSeek call failed";

      metric("eigenlens.ai.requests", 1, { action, provider: "deepseek", outcome: "fallback" });

      const fallbackResult =
        action === "prompt-to-matrix" && prompt.trim().length > 0
          ? buildDemoPromptToMatrix(prompt)
          : buildDemoExplanation(matrix);

      const payload: TutorApiResponse = {
        result: fallbackResult,
        source: "demo",
        model: "deterministic-math-engine",
        notice: `DeepSeek unavailable (${errMsg}) — seamlessly switched to local Demo Engine.`,
      };
      return NextResponse.json(payload);
    }
  } catch (err) {
    metric("eigenlens.ai.requests", 1, { action: actionTag, provider: providerTag, outcome: "error" });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unexpected server error" },
      { status: 500 }
    );
  } finally {
    metric("eigenlens.ai.duration_ms", performance.now() - startedAt, {
      action: actionTag,
      provider: providerTag,
    });
  }
}
