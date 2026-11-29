import type { Move } from "chess.js";
import type { TranscribedPly } from "../types";
import {
  handwritingEditDistance,
  normalizeRawSan,
  stripDecorations,
  stripDisambiguation,
} from "./normalize";

export interface MoveScoreResult {
  cost: number;
  reason: string;
  isExactOrTrivial: boolean;
}

function scoreAgainstToken(
  legalSan: string,
  token: string
): { cost: number; reason: string; isExactOrTrivial: boolean } {
  const norm = normalizeRawSan(token);
  if (!norm) {
    return { cost: 1.8, reason: "Empty token fallback", isExactOrTrivial: false };
  }

  // 1. Exact match
  if (legalSan === norm) {
    return { cost: 0.0, reason: "Exact match", isExactOrTrivial: true };
  }

  // 2. Exact match ignoring check/mate symbols (+, #)
  const legalNoCheck = legalSan.replace(/[+#]+$/, "");
  const normNoCheck = norm.replace(/[+#]+$/, "");
  if (legalNoCheck === normNoCheck) {
    return {
      cost: 0.05,
      reason: "Matched (check/mate symbol normalized)",
      isExactOrTrivial: true,
    };
  }

  // 3. Exact match ignoring x, +, # (e.g. "Bc6" -> "Bxc6+")
  const legalCore = stripDecorations(legalSan);
  const normCore = stripDecorations(norm);
  if (legalCore === normCore) {
    return {
      cost: 0.2,
      reason: "Matched (capture/check decoration normalized)",
      isExactOrTrivial: true,
    };
  }

  // 4. Case-insensitive core match (e.g. "bxc3" vs "Bxc3" when Bishop takes c3)
  if (legalCore.toLowerCase() === normCore.toLowerCase()) {
    return {
      cost: 0.25,
      reason: "Matched (piece/pawn case normalized)",
      isExactOrTrivial: false,
    };
  }

  // 5. Ambiguous SAN match: user wrote "Nf3", legal move is "Ngf3" or "Ndf3"
  const legalNoDisamb = stripDisambiguation(legalSan);
  const normNoDisamb = stripDisambiguation(norm);
  if (legalNoDisamb === normNoDisamb) {
    return {
      cost: 0.12,
      reason: `Ambiguous SAN "${token}" → ${legalSan}`,
      isExactOrTrivial: false,
    };
  }

  if (legalNoDisamb.toLowerCase() === normNoDisamb.toLowerCase()) {
    return {
      cost: 0.35,
      reason: `Ambiguous/case SAN "${token}" → ${legalSan}`,
      isExactOrTrivial: false,
    };
  }

  // 6. Handwriting-aware edit distance on stripped cores & disambiguated forms
  const distCore = handwritingEditDistance(normCore, legalCore);
  const distNoDisamb = handwritingEditDistance(normNoDisamb, legalNoDisamb);
  const bestDist = Math.min(distCore, distNoDisamb + 0.1);

  // Bonus if destination square matches exactly (very common when piece letter is misread, e.g., Bf4 vs Nf4)
  const legalDest = legalCore.slice(-2);
  const normDest = normCore.slice(-2);
  const sameDest =
    /^[a-h][1-8]$/.test(legalDest) && legalDest === normDest;

  if (bestDist <= 0.65) {
    return {
      cost: 0.75 + bestDist * 0.5,
      reason: `Close handwriting match ("${token}" → ${legalSan})`,
      isExactOrTrivial: false,
    };
  }

  if (sameDest && bestDist <= 1.2) {
    return {
      cost: 1.0 + bestDist * 0.45,
      reason: `Same destination square ("${token}" → ${legalSan})`,
      isExactOrTrivial: false,
    };
  }

  if (bestDist <= 1.25) {
    return {
      cost: 1.25 + bestDist * 0.5,
      reason: `Likely typo/OCR fix ("${token}" → ${legalSan})`,
      isExactOrTrivial: false,
    };
  }

  // Unmatched fallback
  const maxLen = Math.max(normCore.length, legalCore.length, 1);
  return {
    cost: 2.8 + (bestDist / maxLen) * 1.5,
    reason: `Forced legal repair ("${token}" → ${legalSan})`,
    isExactOrTrivial: false,
  };
}

/**
 * Scores a legal SAN string against a transcribed ply (raw + alternatives + confidence + illegible).
 */
export function scoreMoveSan(
  legalSan: string,
  ply: TranscribedPly
): MoveScoreResult {

  // If the cell was marked illegible or blank, allow any legal move with a uniform moderate cost
  // so subsequent plies can uniquely determine what was played.
  const hasRaw = ply.raw.trim().length > 0;
  if (ply.illegible && !hasRaw && ply.alternatives.length === 0) {
    return {
      cost: 1.5,
      reason: "Deduced for illegible/blank move",
      isExactOrTrivial: false,
    };
  }

  let best: MoveScoreResult = hasRaw
    ? scoreAgainstToken(legalSan, ply.raw)
    : { cost: 1.6, reason: "Blank cell fallback", isExactOrTrivial: false };

  // Check ranked visual alternatives from Gemini
  for (let i = 0; i < ply.alternatives.length; i++) {
    const alt = ply.alternatives[i];
    if (!alt || !alt.trim()) continue;
    const altScore = scoreAgainstToken(legalSan, alt);
    const altPenalty = 0.3 + i * 0.15;
    const totalAltCost = altScore.cost + altPenalty;
    if (totalAltCost < best.cost) {
      best = {
        cost: totalAltCost,
        reason:
          altScore.cost <= 0.25
            ? `Matched visual alternative "${alt}"`
            : `Near visual alternative "${alt}" → ${legalSan}`,
        isExactOrTrivial: false,
      };
    }
  }

  // If marked illegible with a tentative guess, cap the maximum deviation penalty
  if (ply.illegible && best.cost > 1.7) {
    best = {
      cost: 1.7,
      reason: `Illegible cell repaired to ${legalSan}`,
      isExactOrTrivial: false,
    };
  }

  // Low visual confidence softens deviation penalties slightly
  const conf = Math.max(0, Math.min(1, ply.confidence ?? 0.8));
  if (best.cost > 0.25 && conf < 0.7) {
    const discount = (0.7 - conf) * 0.45;
    best = {
      ...best,
      cost: Math.max(0.3, best.cost - discount),
    };
  }

  return best;
}

/**
 * Convenience wrapper for chess.js Move objects.
 */
export function scoreMove(
  legalMove: Move,
  ply: TranscribedPly
): MoveScoreResult {
  return scoreMoveSan(legalMove.san, ply);
}
