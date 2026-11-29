import { Chess } from "chess.js";
import type {
  CandidateMoveOption,
  PlyStatus,
  SolvedGame,
  SolvedPly,
  TranscribedPly,
} from "../types";
import { normalizeRawSan } from "./normalize";
import { scoreMoveSan } from "./scorer";

export interface SolverOptions {
  beamWidth?: number;
  maxTransitionsPerState?: number;
  ambiguityCostMargin?: number;
  /** Optional prefix from a previous solve to skip re-solving unchanged earlier plies */
  previousSolved?: SolvedGame;
  /** Earliest ply index whose lock changed (enables prefix reuse for 0..changedFromPly-1) */
  changedFromPly?: number;
}

interface PathStep {
  plyIndex: number;
  san: string;
  from: string;
  to: string;
  promotion?: string;
  fenBefore: string;
  fenAfter: string;
  moveCost: number;
  reason: string;
  isExactOrTrivial: boolean;
}

interface BeamState {
  fen: string;
  totalCost: number;
  steps: PathStep[];
}

function fenKey(fen: string): string {
  // Position + side to move + castling + en passant (ignores halfmove/fullmove clocks)
  return fen.split(" ").slice(0, 4).join(" ");
}

/**
 * Deterministic weighted beam search solver over legal chess.js move trees.
 * Uses lookahead across the entire scoresheet to resolve ambiguous SAN, typos, and illegible cells.
 */
export function solveScoresheet(
  plies: TranscribedPly[],
  lockedMoves: ReadonlyMap<number, string> = new Map(),
  options: SolverOptions = {}
): SolvedGame {
  const beamWidth = options.beamWidth ?? 18;
  const maxTransitionsPerState = options.maxTransitionsPerState ?? 5;
  const ambiguityCostMargin = options.ambiguityCostMargin ?? 0.35;
  const beamPruneMargin = 2.6;

  const initialChess = new Chess();
  const initialFen = initialChess.fen();

  if (plies.length === 0) {
    return {
      plies: [],
      totalCost: 0,
      finalFen: initialFen,
      issueCount: 0,
      ambiguousCount: 0,
      autoFixedCount: 0,
    };
  }

  // Prefix-resume optimization: if the user locked a move at changedFromPly > 0
  // and we have a previousSolved game whose prefix 0..changedFromPly-1 is unchanged,
  // reuse that prefix and only run beam search from changedFromPly onward!
  let startPly = 0;
  let reusedPrefix: SolvedPly[] = [];
  let startFen = initialFen;
  let startCost = 0;

  if (
    options.previousSolved &&
    typeof options.changedFromPly === "number" &&
    options.changedFromPly > 0 &&
    options.changedFromPly < options.previousSolved.plies.length
  ) {
    startPly = options.changedFromPly;
    reusedPrefix = options.previousSolved.plies.slice(0, startPly);
    startFen = options.previousSolved.plies[startPly].fenBefore;
    startCost = reusedPrefix.reduce((sum, p) => sum + p.moveCost, 0);
  }

  let beam: BeamState[] = [
    {
      fen: startFen,
      totalCost: startCost,
      steps: [],
    },
  ];

  let stoppedEarlyAtPly: number | undefined;

  for (let t = startPly; t < plies.length; t++) {
    const ply = plies[t];
    const lockedSan = lockedMoves.get(ply.plyIndex);
    const nextCandidates: BeamState[] = [];

    for (const state of beam) {
      const chess = new Chess(state.fen);

      if (lockedSan) {
        try {
          const matched = chess.move(lockedSan);
          if (matched) {
            const fenAfter = chess.fen();
            nextCandidates.push({
              fen: fenAfter,
              totalCost: state.totalCost,
              steps: [
                ...state.steps,
                {
                  plyIndex: ply.plyIndex,
                  san: matched.san,
                  from: matched.from,
                  to: matched.to,
                  promotion: matched.promotion,
                  fenBefore: state.fen,
                  fenAfter,
                  moveCost: 0,
                  reason: "Locked by user",
                  isExactOrTrivial: true,
                },
              ],
            });
          }
        } catch {
          // lockedSan not legal in this branch
        }
        continue;
      }

      // Fast path: if raw OCR is a high-confidence, unambiguous exact legal move,
      // try chess.move(normRaw) + chess.move(normAlt) directly without generating all 35 legal moves!
      // (chess.js rejects illegal moves and ambiguous SAN like "Nf3" when 2 knights can reach f3,
      // so those automatically fall through to full legal-move scoring below.)
      const normRaw = normalizeRawSan(ply.raw);
      if (normRaw && !ply.illegible && (ply.confidence ?? 0.8) >= 0.7) {
        try {
          const exactMove = chess.move(normRaw);
          if (exactMove) {
            const fenAfter = chess.fen();
            chess.undo();
            nextCandidates.push({
              fen: fenAfter,
              totalCost: state.totalCost,
              steps: [
                ...state.steps,
                {
                  plyIndex: ply.plyIndex,
                  san: exactMove.san,
                  from: exactMove.from,
                  to: exactMove.to,
                  promotion: exactMove.promotion,
                  fenBefore: state.fen,
                  fenAfter,
                  moveCost: 0,
                  reason: "Exact match",
                  isExactOrTrivial: true,
                },
              ],
            });

            // Also test any visual alternatives directly via chess.move()
            const seenSans = new Set<string>([exactMove.san]);
            for (let i = 0; i < ply.alternatives.length; i++) {
              const normAlt = normalizeRawSan(ply.alternatives[i]);
              if (!normAlt) continue;
              try {
                const altMove = chess.move(normAlt);
                if (altMove && !seenSans.has(altMove.san)) {
                  seenSans.add(altMove.san);
                  const altFen = chess.fen();
                  chess.undo();
                  const altCost = 0.3 + i * 0.15;
                  nextCandidates.push({
                    fen: altFen,
                    totalCost: state.totalCost + altCost,
                    steps: [
                      ...state.steps,
                      {
                        plyIndex: ply.plyIndex,
                        san: altMove.san,
                        from: altMove.from,
                        to: altMove.to,
                        promotion: altMove.promotion,
                        fenBefore: state.fen,
                        fenAfter: altFen,
                        moveCost: altCost,
                        reason: `Matched visual alternative "${ply.alternatives[i]}"`,
                        isExactOrTrivial: false,
                      },
                    ],
                  });
                } else if (altMove) {
                  chess.undo();
                }
              } catch {
                // alternative not directly legal
              }
            }
            continue;
          }
        } catch {
          // Not directly legal or ambiguous — fall through to full move scoring
        }
      }

      const legalSans = chess.moves();
      if (legalSans.length === 0) {
        continue;
      }

      // Score all legal SAN strings (much faster than verbose Move object allocation)
      const scored = legalSans.map((san) => ({
        san,
        ...scoreMoveSan(san, ply),
      }));

      scored.sort((a, b) => a.cost - b.cost);

      // Keep top N transitions, or more if there's an illegible cell / close ties
      const bestMoveCost = scored[0].cost;
      const limit = ply.illegible
        ? Math.min(legalSans.length, 32)
        : maxTransitionsPerState;

      let kept = 0;
      for (const item of scored) {
        if (kept >= limit && item.cost > bestMoveCost + 0.15) break;
        // Skip clearly terrible moves when we already have an exact/near-exact match
        if (kept >= 1 && bestMoveCost <= 0.05 && item.cost > 1.2) break;
        if (kept >= 3 && bestMoveCost <= 0.2 && item.cost > 1.8) break;

        const moveObj = chess.move(item.san);
        if (!moveObj) continue;
        const fenAfter = chess.fen();
        chess.undo();

        nextCandidates.push({
          fen: fenAfter,
          totalCost: state.totalCost + item.cost,
          steps: [
            ...state.steps,
            {
              plyIndex: ply.plyIndex,
              san: moveObj.san,
              from: moveObj.from,
              to: moveObj.to,
              promotion: moveObj.promotion,
              fenBefore: state.fen,
              fenAfter,
              moveCost: item.cost,
              reason: item.reason,
              isExactOrTrivial: item.isExactOrTrivial,
            },
          ],
        });
        kept++;
      }
    }

    if (nextCandidates.length === 0) {
      stoppedEarlyAtPly = t;
      break;
    }

    // Sort by cumulative cost
    nextCandidates.sort((a, b) => a.totalCost - b.totalCost);

    // Deduplicate by normalized FEN, keeping lowest-cost path to each board state,
    // and prune hopeless branches far behind the leading state for speed.
    const bestNextCost = nextCandidates[0].totalCost;
    const bestByFen = new Map<string, BeamState>();
    const pruned: BeamState[] = [];

    const recentIllegible =
      ply.illegible || (t > 0 && plies[t - 1].illegible);
    const effectiveBeamWidth = recentIllegible ? Math.max(beamWidth, 32) : beamWidth;
    for (const cand of nextCandidates) {
      if (pruned.length >= 1 && cand.totalCost > bestNextCost + beamPruneMargin) {
        break;
      }
      const key = fenKey(cand.fen);
      if (!bestByFen.has(key)) {
        bestByFen.set(key, cand);
        pruned.push(cand);
        if (pruned.length >= effectiveBeamWidth) break;
      }
    }

    beam = pruned;
  }

  const bestPath = beam[0];
  const bestTotalCost = bestPath.totalCost;

  // Surviving competing paths within ambiguityCostMargin of best path
  const competingPaths = beam.filter(
    (s) => s.totalCost <= bestTotalCost + ambiguityCostMargin
  );

  let ambiguousCount = 0;
  let autoFixedCount = 0;

  const solvedTail: SolvedPly[] = bestPath.steps.map((step, localIdx) => {
    const ply = plies[startPly + localIdx];
    const isLocked = lockedMoves.has(ply.plyIndex);

    // Gather all moves used at this ply across competing surviving paths ("fits" options)
    const survivingMoveMap = new Map<string, CandidateMoveOption>();
    for (const path of competingPaths) {
      const pStep = path.steps[localIdx];
      if (!pStep) continue;
      if (pStep.fenBefore !== step.fenBefore) continue;
      const existing = survivingMoveMap.get(pStep.san);
      if (!existing || path.totalCost < existing.pathTotalCost) {
        survivingMoveMap.set(pStep.san, {
          san: pStep.san,
          from: pStep.from,
          to: pStep.to,
          promotion: pStep.promotion,
          moveCost: pStep.moveCost,
          pathTotalCost: path.totalCost,
          survivesToEnd: true,
          reason: pStep.reason,
        });
      }
    }

    const candidates: CandidateMoveOption[] = Array.from(
      survivingMoveMap.values()
    ).sort((a, b) => a.pathTotalCost - b.pathTotalCost);

    // Determine ply status
    let status: PlyStatus;
    const hasCompetingSurvivingMove = survivingMoveMap.size > 1;

    if (isLocked) {
      status = "locked";
    } else if (hasCompetingSurvivingMove || step.moveCost >= 2.2) {
      status = "ambiguous";
    } else if (!step.isExactOrTrivial || step.moveCost >= 0.25) {
      status = "auto_fixed";
    } else {
      status = "clean";
    }

    return {
      plyIndex: ply.plyIndex,
      moveNumber: ply.moveNumber,
      side: ply.side,
      san: step.san,
      from: step.from,
      to: step.to,
      fenBefore: step.fenBefore,
      fenAfter: step.fenAfter,
      raw: ply.raw,
      alternatives: ply.alternatives,
      confidence: ply.confidence,
      illegible: ply.illegible,
      pageIndex: ply.pageIndex,
      moveCost: step.moveCost,
      reason: step.reason,
      status,
      candidates,
    };
  });

  const solvedPlies = [...reusedPrefix, ...solvedTail];
  for (const p of solvedPlies) {
    if (p.status === "ambiguous") ambiguousCount++;
    else if (p.status === "auto_fixed") autoFixedCount++;
  }

  return {
    plies: solvedPlies,
    totalCost: bestTotalCost,
    finalFen: bestPath.fen,
    issueCount: ambiguousCount + autoFixedCount,
    ambiguousCount,
    autoFixedCount,
    stoppedEarlyAtPly,
  };
}
