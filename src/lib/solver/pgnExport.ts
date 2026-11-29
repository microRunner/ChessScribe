import type {
  PgnHeaders,
  SolvedGame,
  TranscribedPly,
  TranscribedScoresheet,
} from "../types";
import { isGameResultText } from "./normalize";

export const DEFAULT_PGN_HEADERS: PgnHeaders = {
  event: "Casual Game",
  site: "?",
  date: new Date().toISOString().slice(0, 10).replace(/-/g, "."),
  round: "?",
  white: "White",
  black: "Black",
  result: "*",
};

export function mergeHeaders(partial?: Partial<PgnHeaders>): PgnHeaders {
  return {
    event: partial?.event?.trim() || DEFAULT_PGN_HEADERS.event,
    site: partial?.site?.trim() || DEFAULT_PGN_HEADERS.site,
    date: partial?.date?.trim() || DEFAULT_PGN_HEADERS.date,
    round: partial?.round?.trim() || DEFAULT_PGN_HEADERS.round,
    white: partial?.white?.trim() || DEFAULT_PGN_HEADERS.white,
    black: partial?.black?.trim() || DEFAULT_PGN_HEADERS.black,
    result: partial?.result || DEFAULT_PGN_HEADERS.result,
  };
}

/**
 * Generates a clean, Lichess-compatible PGN string.
 */
export function exportPgn(headers: PgnHeaders, solved: SolvedGame): string {
  const headerLines = [
    `[Event "${headers.event || "?"}"]`,
    `[Site "${headers.site || "?"}"]`,
    `[Date "${headers.date || "????.??.??"}"]`,
    `[Round "${headers.round || "?"}"]`,
    `[White "${headers.white || "?"}"]`,
    `[Black "${headers.black || "?"}"]`,
    `[Result "${headers.result || "*"}"]`,
  ];

  const moveTokens: string[] = [];
  for (const ply of solved.plies) {
    if (ply.side === "w") {
      moveTokens.push(`${ply.moveNumber}. ${ply.san}`);
    } else {
      moveTokens.push(ply.san);
    }
  }
  moveTokens.push(headers.result || "*");

  // Wrap move text neatly around 80 characters per line
  const lines: string[] = [];
  let current = "";
  for (const tok of moveTokens) {
    if (!current) {
      current = tok;
    } else if (current.length + 1 + tok.length > 80) {
      lines.push(current);
      current = tok;
    } else {
      current += " " + tok;
    }
  }
  if (current) lines.push(current);

  return `${headerLines.join("\n")}\n\n${lines.join("\n")}\n`;
}

/**
 * Parses pasted raw/noisy move text (e.g. "1. e4 e5 2. nf3 nf6 3. Bc4 Nxe4 ...")
 * into a TranscribedScoresheet for direct testing or manual entry.
 */
export function parseRawMovesText(text: string): TranscribedScoresheet {
  // Strip PGN header tags if user pasted a noisy PGN
  const headers: Partial<PgnHeaders> = {};
  const headerRegex = /^\[(\w+)\s+"([^"]*)"\]$/gm;
  let match: RegExpExecArray | null;
  while ((match = headerRegex.exec(text)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[2];
    if (key === "white") headers.white = val;
    else if (key === "black") headers.black = val;
    else if (key === "event") headers.event = val;
    else if (key === "site") headers.site = val;
    else if (key === "date") headers.date = val;
    else if (key === "round") headers.round = val;
    else if (key === "result" && (val === "1-0" || val === "0-1" || val === "1/2-1/2" || val === "*")) {
      headers.result = val;
    }
  }

  const body = text
    .replace(/^\[[^\]]*\]$/gm, " ")
    .replace(/\{[^}]*\}/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const rawTokens = body.split(" ").filter(Boolean);
  const plies: TranscribedPly[] = [];

  for (const tok of rawTokens) {
    // Strip move numbers like "1.", "12...", or standalone "1."
    const cleaned = tok.replace(/^\d+\.+/, "").trim();
    if (!cleaned) continue;

    if (isGameResultText(cleaned)) {
      if (cleaned === "1-0" || cleaned === "0-1" || cleaned === "1/2-1/2") {
        headers.result = cleaned;
      }
      break;
    }

    const plyIndex = plies.length;
    const isIllegible = cleaned === "?" || cleaned === "???" || cleaned === "_";
    plies.push({
      plyIndex,
      moveNumber: Math.floor(plyIndex / 2) + 1,
      side: plyIndex % 2 === 0 ? "w" : "b",
      raw: isIllegible ? "" : cleaned,
      alternatives: [],
      confidence: isIllegible ? 0.1 : 0.85,
      illegible: isIllegible,
      pageIndex: 0,
    });
  }

  return { headers, plies };
}
