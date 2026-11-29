import { Chess, type Move } from "chess.js";
import type {
  CandidateMoveOption,
  PlyStatus,
  SolvedGame,
  SolvedPly,
  TranscribedPly,
} from "../types";
import { scoreMove } from "./scorer";

export interface SolverOptions {
  beamWidth?: number;
  maxTransitionsPerState?: number;
  ambiguityCostMargin?: number;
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
  const beamWidth = options.beamWidth ?? 32;
  const maxTransitionsPerState = options.maxTransitionsPerState ?? 6;
  const ambiguityCostMargin = options.ambiguityCostMargin ?? 0.35;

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

  let beam: BeamState[] = [
    {
      fen: initialFen,
      totalCost: 0,
      steps: [],
    },
  ];

  let stoppedEarlyAtPly: number | undefined;

  for (let t = 0; t < plies.length; t++) {
    const ply = plies[t];
    const lockedSan = lockedMoves.get(ply.plyIndex);
    const nextCandidates: BeamState[] = [];

    for (const state of beam) {
      const chess = new Chess(state.fen);
      const legalMoves = chess.moves({ verbose: true }) as Move[];
      if (legalMoves.length === 0) {
        continue;
      }

      if (lockedSan) {
        const matched = legalMoves.find((m) => m.san === lockedSan);
        if (!matched) continue;
        chess.move(matched);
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
        continue;
      }

      // Score all legal moves from this state
      const scored = legalMoves.map((m) => ({
        move: m,
        ...scoreMove(m, ply),
      }));

      scored.sort((a, b) => a.cost - b.cost);

      // Keep top N transitions, or more if there's an illegible cell / close ties
      const bestMoveCost = scored[0].cost;
      const limit = ply.illegible ? Math.min(legalMoves.length, 24) : maxTransitionsPerState;

      let kept = 0;
      for (const item of scored) {
        if (kept >= limit && item.cost > bestMoveCost + 0.15) break;
        // Skip clearly terrible moves when we already have an exact/near-exact match
        if (kept >= 1 && bestMoveCost <= 0.05 && item.cost > 1.2) break;
        if (kept >= 3 && bestMoveCost <= 0.2 && item.cost > 1.8) break;

        chess.move(item.move);
        const fenAfter = chess.fen();
        chess.undo();

        nextCandidates.push({
          fen: fenAfter,
          totalCost: state.totalCost + item.cost,
          steps: [
            ...state.steps,
            {
              plyIndex: ply.plyIndex,
              san: item.move.san,
              from: item.move.from,
              to: item.move.to,
              promotion: item.move.promotion,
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

    // Deduplicate by normalized FEN, keeping lowest-cost path to each board state
    const bestByFen = new Map<string, BeamState>();
    const pruned: BeamState[] = [];

    for (const cand of nextCandidates) {
      const key = fenKey(cand.fen);
      if (!bestByFen.has(key)) {
        bestByFen.set(key, cand);
        pruned.push(cand);
        if (pruned.length >= beamWidth) break;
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

  const solvedPlies: SolvedPly[] = bestPath.steps.map((step, idx) => {
    const ply = plies[idx];
    const isLocked = lockedMoves.has(ply.plyIndex);

    // Gather all moves used at this ply across competing surviving paths
    const survivingMoveMap = new Map<string, CandidateMoveOption>();
    for (const path of competingPaths) {
      const pStep = path.steps[idx];
      if (!pStep) continue;
      // Only include as direct alternative if it starts from the same board position as bestPath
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

    // Also add top local legal candidates (up to 4 total) for easy user inspection/override
    const boardBefore = new Chess(step.fenBefore);
    const localMoves = (boardBefore.moves({ verbose: true }) as Move[])
      .map((m) => ({ move: m, ...scoreMove(m, ply) }))
      .sort((a, b) => a.cost - b.cost);

    const candidates: CandidateMoveOption[] = Array.from(survivingMoveMap.values()).sort(
      (a, b) => a.pathTotalCost - b.pathTotalCost
    );

    for (const lm of localMoves) {
      if (candidates.length >= 5) break;
      if (survivingMoveMap.has(lm.move.san)) continue;
      candidates.push({
        san: lm.move.san,
        from: lm.move.from,
        to: lm.move.to,
        promotion: lm.move.promotion,
        moveCost: lm.cost,
        pathTotalCost: bestTotalCost + lm.cost,
        survivesToEnd: false,
        reason: lm.reason,
      });
    }

    // Determine ply status
    let status: PlyStatus;
    const hasCompetingSurvivingMove = survivingMoveMap.size > 1;

    if (isLocked) {
      status = "locked";
    } else if (hasCompetingSurvivingMove || step.moveCost >= 2.2) {
      status = "ambiguous";
      ambiguousCount++;
    } else if (!step.isExactOrTrivial || step.moveCost >= 0.25) {
      status = "auto_fixed";
      autoFixedCount++;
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
