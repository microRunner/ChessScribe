import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { GoogleGenAI } from "@google/genai";
import {
  SCORESHEET_RESPONSE_SCHEMA,
  SCORESHEET_SYSTEM_PROMPT,
} from "@/lib/vision/prompt";
import { isGameResultText } from "@/lib/solver/normalize";
import type { TranscribedPly, TranscribedScoresheet } from "@/lib/types";

interface TranscribeRequestBody {
  images: Array<{
    base64: string;
    mimeType: string;
  }>;
  model?: string;
}

// Simple per-instance IP rate limiter (default: 10 requests per 10 minutes per IP)
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REQUESTS = Number(process.env.RATE_LIMIT_MAX || 10);
const ipHits = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (ipHits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQUESTS) {
    ipHits.set(ip, recent);
    return true;
  }
  recent.push(now);
  ipHits.set(ip, recent);
  return false;
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Lightweight status endpoint so the UI knows whether an Access PIN is required.
 */
export async function GET() {
  return NextResponse.json({
    pinRequired: Boolean(process.env.APP_ACCESS_CODE?.trim()),
  });
}

export async function POST(req: NextRequest) {
  try {
    // 1. Optional Access PIN check (set APP_ACCESS_CODE in Cloud Run env vars)
    const requiredPin = process.env.APP_ACCESS_CODE?.trim();
    if (requiredPin) {
      const providedPin = (req.headers.get("x-access-code") || "").trim();
      if (!providedPin || !safeEqual(providedPin, requiredPin)) {
        return NextResponse.json(
          {
            error: "Invalid or missing Access PIN. Enter your ChessScribe PIN to analyze photos.",
            requiresPin: true,
          },
          { status: 401 }
        );
      }
    }

    // 2. Per-IP rate limiting
    const forwarded = req.headers.get("x-forwarded-for");
    const clientIp =
      forwarded?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "unknown";
    if (isRateLimited(clientIp)) {
      return NextResponse.json(
        {
          error: `Rate limit reached (max ${RATE_MAX_REQUESTS} scans per 10 minutes). Please wait a few minutes and try again.`,
        },
        { status: 429 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY to .env.local and restart the dev server (or use the 'Paste Raw Moves' tab to test the solver without an API key).",
        },
        { status: 500 }
      );
    }

    const body = (await req.json()) as TranscribeRequestBody;
    if (!body.images || !Array.isArray(body.images) || body.images.length === 0) {
      return NextResponse.json(
        { error: "At least one scoresheet image is required." },
        { status: 400 }
      );
    }

    const ai = new GoogleGenAI({ apiKey });
    const modelName = body.model || process.env.GEMINI_MODEL || "gemini-3.8-flash";

    const isMultiPage = body.images.length > 1;
    const parts: Array<
      { text: string } | { inlineData: { data: string; mimeType: string } }
    > = [
      {
        text: isMultiPage
          ? `Transcribe this ${body.images.length}-page handwritten chess scoresheet as ONE continuous game in sequential move order. Page indices are 0 through ${body.images.length - 1}. Continue move numbers seamlessly from Page 0 into Page 1+ (even if printed row numbers on Page 1+ restart at 1), tag each ply with its accurate pageIndex, and check the final page for the game result.`
          : `Transcribe this 1-page handwritten chess scoresheet in sequential move order. Use pageIndex 0 for all plies.`,
      },
    ];

    for (let i = 0; i < body.images.length; i++) {
      parts.push({
        text: isMultiPage
          ? `--- Page ${i} (pageIndex=${i}, ${i === 0 ? "start of game" : "continuation"}) ---`
          : `--- Page ${i} ---`,
      });
      parts.push({
        inlineData: {
          data: body.images[i].base64,
          mimeType: body.images[i].mimeType || "image/jpeg",
        },
      });
    }

    // Cloud Run kills requests at 300s and returns a plain-text 504. Keep each Gemini
    // attempt well under that so primary + one fallback still fit, and we always reply with JSON.
    const ATTEMPT_TIMEOUT_MS = isMultiPage ? 120_000 : 100_000;

    const runTranscription = async (targetModel: string) => {
      const t0 = Date.now();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`Timed out after ${ATTEMPT_TIMEOUT_MS / 1000}s`)),
          ATTEMPT_TIMEOUT_MS
        );
      });

      let response;
      try {
        response = await Promise.race([
          ai.models.generateContent({
            model: targetModel,
            contents: [{ role: "user", parts }],
            config: {
              systemInstruction: SCORESHEET_SYSTEM_PROMPT,
              responseMimeType: "application/json",
              responseSchema: SCORESHEET_RESPONSE_SCHEMA,
              temperature: 0.1,
              // Long 2-page games (100+ moves / 200+ plies) need generous output headroom so JSON never truncates.
              maxOutputTokens: 32768,
              // Disable hidden thinking tokens: Gemini does pure visual transcription
              // while our deterministic chess.js solver handles all chess logic.
              // This cuts latency from 75-300s down to ~25-40s and lowers API cost.
              thinkingConfig: { thinkingBudget: 0 },
            },
          }),
          timeout,
        ]);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(
          `[/api/transcribe] model=${targetModel} failed after ${Date.now() - t0}ms: ${msg}`
        );
        return null;
      } finally {
        clearTimeout(timer);
      }
      console.log(
        `[/api/transcribe] model=${targetModel} responded in ${Date.now() - t0}ms`
      );

      const text = response.text;
      if (!text) return null;

      let parsed: {
        headers?: TranscribedScoresheet["headers"];
        plies?: Array<Omit<TranscribedPly, "plyIndex">>;
        warnings?: string[];
      };
      try {
        parsed = JSON.parse(text);
      } catch {
        console.error(`[/api/transcribe] model=${targetModel} returned invalid JSON`);
        return null;
      }

      // Sanitize plies: strip any trailing resignation/result text that slipped into plies
      const rawPlies = parsed.plies || [];
      const cleanedPlies: TranscribedPly[] = [];

      for (const p of rawPlies) {
        const rawStr = (p.raw || "").trim();
        if (isGameResultText(rawStr)) {
          break;
        }
        const isPlaceholder =
          rawStr === "*" || rawStr === "?" || rawStr === "???";
        const idx = cleanedPlies.length;
        cleanedPlies.push({
          plyIndex: idx,
          moveNumber: Math.floor(idx / 2) + 1,
          side: idx % 2 === 0 ? "w" : "b",
          raw: isPlaceholder ? "" : rawStr,
          alternatives: Array.isArray(p.alternatives)
            ? p.alternatives.map((a) => String(a).trim()).filter(Boolean)
            : [],
          confidence:
            typeof p.confidence === "number"
              ? Math.max(0, Math.min(1, p.confidence))
              : isPlaceholder
              ? 0.1
              : 0.8,
          illegible: Boolean(p.illegible) || isPlaceholder,
          pageIndex:
            typeof p.pageIndex === "number"
              ? Math.max(0, Math.min(body.images.length - 1, p.pageIndex))
              : 0,
        });
      }

      console.log(
        `[/api/transcribe] model=${targetModel} rawPlies=${rawPlies.length} cleanedPlies=${cleanedPlies.length}`
      );

      return {
        headers: parsed.headers || {},
        plies: cleanedPlies,
        warnings: parsed.warnings || [],
      };
    };

    let result = await runTranscription(modelName);

    // Guard against intermittent empty/truncated vision responses:
    // if fewer than 2 plies were returned, automatically retry once with fallback model
    if (!result || result.plies.length < 2) {
      const fallbackModel =
        modelName === "gemini-3.8-flash"
          ? "gemini-3.5-flash"
          : "gemini-3.8-flash";
      console.warn(
        `[/api/transcribe] ${modelName} returned only ${result?.plies.length ?? 0} plies; retrying with ${fallbackModel}...`
      );
      const retryResult = await runTranscription(fallbackModel);
      if (retryResult && retryResult.plies.length > (result?.plies.length ?? 0)) {
        result = {
          ...retryResult,
          warnings: [
            ...(retryResult.warnings || []),
            `Auto-retried with ${fallbackModel} after ${modelName} returned an incomplete read.`,
          ],
        };
      }
    }

    if (!result || result.plies.length < 2) {
      return NextResponse.json(
        {
          error:
            "The vision model didn't return moves in time (or returned 0–1 moves), even after retrying with a fallback model. Please try again in a minute, or switch the Vision Model.",
        },
        { status: 504 }
      );
    }

    return NextResponse.json(result);
  } catch (err) {
    console.error("[/api/transcribe] Error:", err);
    const message =
      err instanceof Error ? err.message : "Failed to transcribe scoresheet";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
