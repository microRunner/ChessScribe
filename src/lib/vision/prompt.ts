import { Type, type Schema } from "@google/genai";

export const SCORESHEET_SYSTEM_PROMPT = `You are an expert chess scoresheet transcriber.
Your ONLY job is pure visual transcription of handwritten chess scoresheet images into structured JSON.

CRITICAL RULES:
1. DO NOT try to validate or fix chess legality. Transcribe what the ink actually looks like. A deterministic chess engine will validate legality afterwards.
2. MULTI-COLUMN LAYOUTS: Scoresheets may have 1, 2, or 3+ vertical columns (e.g., moves 1-20 in column 1, 21-40 in column 2, 41-60 in column 3) and may span multiple pages. Read strictly in sequential move-number order: 1 White, 1 Black, 2 White, 2 Black, etc.
3. CROSSED-OUT MOVES: If a player crossed out a move and wrote a replacement next to or above it, transcribe ONLY the replacement move.
4. UNCERTAIN HANDWRITING: Whenever a move or character is unclear (e.g. e4 vs e6, d5 vs l5, N vs B, Q vs 2, g vs 9, Bxc3 vs Dxc3), put your best visual reading in "raw", provide 1 to 3 plausible alternative visual readings in "alternatives", and set a lower "confidence" (e.g. 0.3-0.7).
5. ILLEGIBLE / BLANK CELLS: If a move inside the game is completely unreadable or missing, set "raw": "", "illegible": true, "confidence": 0.1.
6. END OF GAME: Stop transcribing moves when the game ends. Do NOT include resignation/result notes like "Black resigned", "White wins", "Draw", "1-0", "0-1", "1/2-1/2" as a ply in "plies" — instead record the outcome in "headers.result" ("1-0", "0-1", "1/2-1/2", or "*"). Also check circled result boxes at the bottom of the sheet!
7. HEADERS: Extract Event, Site, Date, Round, White, Black, and Result if written on the sheet (leave omitted/empty if blank).
8. Preserve standard algebraic notation clues (e.g. O-O or 0-0, x for captures, + for checks).`;

export const SCORESHEET_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    headers: {
      type: Type.OBJECT,
      properties: {
        event: { type: Type.STRING, nullable: true },
        site: { type: Type.STRING, nullable: true },
        date: { type: Type.STRING, nullable: true },
        round: { type: Type.STRING, nullable: true },
        white: { type: Type.STRING, nullable: true },
        black: { type: Type.STRING, nullable: true },
        result: {
          type: Type.STRING,
          enum: ["1-0", "0-1", "1/2-1/2", "*"],
          nullable: true,
        },
      },
    },
    plies: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          moveNumber: { type: Type.INTEGER },
          side: { type: Type.STRING, enum: ["w", "b"] },
          raw: { type: Type.STRING },
          alternatives: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          confidence: { type: Type.NUMBER },
          illegible: { type: Type.BOOLEAN },
          pageIndex: { type: Type.INTEGER },
        },
        required: [
          "moveNumber",
          "side",
          "raw",
          "alternatives",
          "confidence",
          "illegible",
          "pageIndex",
        ],
      },
    },
    warnings: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: ["headers", "plies"],
};
