/**
 * SAN normalization and handwriting-aware edit distance for chess notation.
 */

const CONFUSION_PAIRS: Array<[string, string, number]> = [
  // Digits often confused in handwriting
  ["4", "6", 0.35],
  ["1", "7", 0.35],
  ["3", "5", 0.4],
  ["3", "8", 0.45],
  ["2", "7", 0.45],
  ["5", "6", 0.45],
  ["6", "8", 0.45],
  ["2", "3", 0.5],
  ["9", "5", 0.3],
  ["9", "8", 0.3],
  ["9", "6", 0.35],
  ["9", "4", 0.4],
  // Files often confused in handwriting
  ["c", "e", 0.35],
  ["a", "d", 0.4],
  ["d", "l", 0.3],
  ["g", "9", 0.25],
  ["g", "q", 0.35],
  ["h", "b", 0.4],
  ["h", "n", 0.45],
  ["f", "t", 0.3],
  ["e", "o", 0.45],
  ["a", "o", 0.45],
  // Piece letters often confused in handwriting
  ["N", "B", 0.45],
  ["N", "R", 0.45],
  ["N", "K", 0.5],
  ["B", "R", 0.45],
  ["B", "D", 0.25],
  ["Q", "2", 0.3],
  ["Q", "G", 0.35],
  ["Q", "O", 0.35],
  ["K", "R", 0.45],
  ["K", "X", 0.5],
  ["b", "6", 0.4],
  ["g", "y", 0.4],
];

const CONFUSION_MAP = new Map<string, number>();
for (const [a, b, cost] of CONFUSION_PAIRS) {
  CONFUSION_MAP.set(`${a}|${b}`, cost);
  CONFUSION_MAP.set(`${b}|${a}`, cost);
  // Case-insensitive variants slightly more expensive
  const la = a.toLowerCase();
  const lb = b.toLowerCase();
  if (!CONFUSION_MAP.has(`${la}|${lb}`)) {
    CONFUSION_MAP.set(`${la}|${lb}`, Math.min(0.6, cost + 0.1));
    CONFUSION_MAP.set(`${lb}|${la}`, Math.min(0.6, cost + 0.1));
  }
}

export function normalizeRawSan(raw: string): string {
  let s = raw.trim();
  if (!s) return "";

  // Strip surrounding quotes, trailing punctuation/annotations (!, ?, !?, ?!, ., ,)
  s = s.replace(/^["'`]+|["'`]+$/g, "");
  s = s.replace(/[!?.,;:]+$/g, "").trim();

  // Normalize castling variants: 0-0, o-o, O-o, 0-0-0, etc.
  const castleCheck = s.replace(/[+#]+$/, "");
  const suffix = s.slice(castleCheck.length);
  if (/^[0oO]-[0oO]-[0oO]$/.test(castleCheck)) {
    return "O-O-O" + suffix;
  }
  if (/^[0oO]-[0oO]$/.test(castleCheck)) {
    return "O-O" + suffix;
  }

  // Normalize capture symbol × or X (between valid move chars)
  s = s.replace(/[×X]/g, "x");

  // Fix reversed disambiguators common in handwritten sheets:
  // e.g. "bNd2" -> "Nbd2", "8Rxg5" -> "R8xg5", "4Rg5" -> "R4g5"
  s = s.replace(/^([a-h1-8])([NBRQ])(x?[a-h][1-8][+#]?)$/, "$2$1$3");

  // Fix common handwriting OCR artifacts for piece letters:
  // Lowercase piece letters that cannot be pawn files: n, r, q, k at start
  if (/^[nrqk]/.test(s)) {
    s = s[0].toUpperCase() + s.slice(1);
  }
  // Lowercase 'b' followed by a file+rank (e.g. "bf4", "bc6", "bxf7" when not pawn? Keep "bxc3" ambiguous!)
  // If "bf4" or "bg5" or "be7" (second char is a file not 'x' and not a digit, and length >= 3):
  // In chess, pawn moves never look like "bf4" (only "b4" or "bxc3"). So "bf4" MUST be "Bf4"!
  if (/^b[a-h][1-8]/.test(s)) {
    s = "B" + s.slice(1);
  }

  // Common OCR digit-for-letter in square names: e.g. "N96" -> "Ng6", "9xf6" -> "gxf6", "2g3" -> "Qg3"
  s = s.replace(/^([NBRQK])9([1-8])/, "$1g$2");
  s = s.replace(/^9x([a-h][1-8])/, "gx$1");
  s = s.replace(/^2([a-h]?x?[a-h][1-8])/, "Q$1");
  s = s.replace(/^D(x?[a-h][1-8])/, "B$1");

  // Normalize promotion like "e8Q" -> "e8=Q"
  s = s.replace(/^([a-h](?:x[a-h])?[18])([NBRQ])([+#]?)$/, "$1=$2$3");

  return s;
}

/**
 * Removes capture 'x', check '+', and checkmate '#' decorations.
 */
export function stripDecorations(san: string): string {
  return san.replace(/[x+#]/g, "");
}

/**
 * Strips file/rank disambiguation from piece moves:
 * "Ngf3" -> "Nf3", "R1e2" -> "Re2", "Qh4xe1+" -> "Qe1".
 * Keeps pawn moves and castling intact (without x/+/\#).
 */
export function stripDisambiguation(san: string): string {
  const clean = stripDecorations(san);
  if (clean === "O-O" || clean === "O-O-O") return clean;
  // Piece move: Piece + optional disambiguator ([a-h]?[1-8]?) + dest ([a-h][1-8])
  const match = clean.match(/^([NBRQK])([a-h]?[1-8]?)([a-h][1-8])$/);
  if (match) {
    return `${match[1]}${match[3]}`;
  }
  return clean;
}

/**
 * Weighted Levenshtein edit distance tuned for handwritten chess SAN.
 */
export function handwritingEditDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const ca = a[i - 1];
      const cb = b[j - 1];
      let subCost = 0;
      if (ca !== cb) {
        if (ca.toLowerCase() === cb.toLowerCase()) {
          subCost = 0.2;
        } else {
          subCost = CONFUSION_MAP.get(`${ca}|${cb}`) ?? 1.0;
        }
      }
      dp[i][j] = Math.min(
        dp[i - 1][j] + 0.9, // deletion
        dp[i][j - 1] + 0.9, // insertion
        dp[i - 1][j - 1] + subCost
      );
    }
  }

  return dp[m][n];
}

/**
 * Checks whether a raw string looks like explicit end-of-game text rather than a chess move.
 * Note: does NOT match standalone "*" since models/users sometimes write "*" for an illegible move.
 */
export function isGameResultText(raw: string): boolean {
  const s = raw.trim().toLowerCase();
  if (!s) return false;
  return (
    /^(1-0|0-1|1\/2-1\/2|½-½)$/.test(s) ||
    /(resign|draw|agreed|checkmate|timeout|flag|white wins|black wins)/.test(s)
  );
}
