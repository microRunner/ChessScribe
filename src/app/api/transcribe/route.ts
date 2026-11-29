import { NextRequest, NextResponse } from "next/server";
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

export async function POST(req: NextRequest) {
  try {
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
    const modelName = body.model || process.env.GEMINI_MODEL || "gemini-4-hydrogen";

    const parts: Array<
      { text: string } | { inlineData: { data: string; mimeType: string } }
    > = [
      {
        text: `Transcribe this ${body.images.length}-page handwritten chess scoresheet in sequential move order. Page indices are 0 through ${body.images.length - 1}.`,
      },
    ];

    for (let i = 0; i < body.images.length; i++) {
      parts.push({ text: `--- Page ${i} ---` });
      parts.push({
        inlineData: {
          data: body.images[i].base64,
          mimeType: body.images[i].mimeType || "image/jpeg",
        },
      });
    }

    const runTranscription = async (targetModel: string) => {
      const response = await ai.models.generateContent({
        model: targetModel,
        contents: [{ role: "user", parts }],
        config: {
          systemInstruction: SCORESHEET_SYSTEM_PROMPT,
          responseMimeType: "application/json",
          responseSchema: SCORESHEET_RESPONSE_SCHEMA,
          temperature: 0.1,
        },
      });

      const text = response.text;
      if (!text) return null;

      const parsed = JSON.parse(text) as {
        headers?: TranscribedScoresheet["headers"];
        plies?: Array<Omit<TranscribedPly, "plyIndex">>;
        warnings?: string[];
      };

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
            "The vision model could not read moves from this image (returned 0–1 moves). Try rotating/cropping closer or switching the Vision Model to Gemini 3.8 Flash.",
        },
        { status: 502 }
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
