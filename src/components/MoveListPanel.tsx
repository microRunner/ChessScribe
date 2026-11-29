"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { Chess } from "chess.js";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Lock,
  Unlock,
} from "lucide-react";
import type { SolvedGame, SolvedPly } from "@/lib/types";
import { CANDIDATE_ARROW_COLORS } from "./ChessBoardPanel";

interface MoveListPanelProps {
  solved: SolvedGame;
  selectedPlyIndex: number;
  onSelectPly: (plyIndex: number, autoInspect?: boolean) => void;
  onLockMove: (plyIndex: number, san: string, advanceToNextIssue?: boolean) => void;
  onUnlockMove: (plyIndex: number) => void;
  onHoverCandidate: (san: string | null) => void;
}

export function MoveListPanel({
  solved,
  selectedPlyIndex,
  onSelectPly,
  onLockMove,
  onUnlockMove,
  onHoverCandidate,
}: MoveListPanelProps) {
  const selectedPly: SolvedPly | null =
    selectedPlyIndex >= 0 && selectedPlyIndex < solved.plies.length
      ? solved.plies[selectedPlyIndex]
      : null;

  // Only RED (ambiguous) plies require explicit HITL review; yellow (auto_fixed) can still be clicked to override anytime.
  const reviewPlies = useMemo(
    () => solved.plies.filter((p) => p.status === "ambiguous"),
    [solved.plies]
  );

  const currentIssuePos = selectedPly
    ? reviewPlies.findIndex((p) => p.plyIndex === selectedPly.plyIndex)
    : -1;

  const listContainerRef = useRef<HTMLDivElement>(null);
  const plyButtonRefs = useRef<Map<number, HTMLButtonElement>>(new Map());

  // Auto-scroll only the move list container smoothly to center the selected ply
  useEffect(() => {
    if (selectedPlyIndex < 0) return;
    const container = listContainerRef.current;
    const el = plyButtonRefs.current.get(selectedPlyIndex);
    if (container && el) {
      const containerRect = container.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      const targetTop =
        container.scrollTop +
        (elRect.top - containerRect.top) -
        container.clientHeight / 2 +
        elRect.height / 2;
      container.scrollTo({ top: Math.max(0, targetTop), behavior: "smooth" });
    }
  }, [selectedPlyIndex]);

  // All legal moves at selectedPly.fenBefore so user can pick ANY legal move if needed
  const allLegalMoves = useMemo(() => {
    if (!selectedPly) return [];
    try {
      const chess = new Chess(selectedPly.fenBefore);
      return chess.moves().sort();
    } catch {
      return [];
    }
  }, [selectedPly]);

  const hasMultiplePages = useMemo(
    () => solved.plies.some((p) => p.pageIndex > 0),
    [solved.plies]
  );

  // Group plies into full-move rows
  const rows: Array<{
    moveNumber: number;
    white?: SolvedPly;
    black?: SolvedPly;
    startsPage?: number;
  }> = [];
  let lastSeenPage = 0;
  for (const ply of solved.plies) {
    if (ply.side === "w") {
      const startsPage =
        hasMultiplePages && ply.pageIndex > lastSeenPage
          ? ply.pageIndex
          : undefined;
      if (ply.pageIndex > lastSeenPage) lastSeenPage = ply.pageIndex;
      rows.push({ moveNumber: ply.moveNumber, white: ply, startsPage });
    } else {
      const last = rows[rows.length - 1];
      if (last && last.moveNumber === ply.moveNumber && !last.black) {
        last.black = ply;
        if (ply.pageIndex > lastSeenPage) lastSeenPage = ply.pageIndex;
      } else {
        const startsPage =
          hasMultiplePages && ply.pageIndex > lastSeenPage
            ? ply.pageIndex
            : undefined;
        if (ply.pageIndex > lastSeenPage) lastSeenPage = ply.pageIndex;
        rows.push({ moveNumber: ply.moveNumber, black: ply, startsPage });
      }
    }
  }

  const jumpToIssue = (delta: -1 | 1) => {
    if (reviewPlies.length === 0) return;
    if (currentIssuePos >= 0) {
      const nextIdx =
        (currentIssuePos + delta + reviewPlies.length) % reviewPlies.length;
      onSelectPly(reviewPlies[nextIdx].plyIndex, true);
    } else {
      const next =
        delta > 0
          ? reviewPlies.find((p) => p.plyIndex > selectedPlyIndex) || reviewPlies[0]
          : [...reviewPlies]
              .reverse()
              .find((p) => p.plyIndex < selectedPlyIndex) ||
            reviewPlies[reviewPlies.length - 1];
      onSelectPly(next.plyIndex, true);
    }
  };

  const cleanCount = solved.plies.filter(
    (p) => p.status === "clean" || p.status === "locked"
  ).length;

  const badgeClass = (ply: SolvedPly, isSelected: boolean) => {
    const ring = isSelected ? "ring-2 ring-emerald-400" : "";
    if (ply.status === "ambiguous") {
      return `bg-rose-500/20 text-rose-200 border border-rose-500/40 hover:bg-rose-500/30 ${ring}`;
    }
    if (ply.status === "auto_fixed") {
      return `bg-amber-500/15 text-amber-200 border border-amber-500/35 hover:bg-amber-500/25 ${ring}`;
    }
    if (ply.status === "locked") {
      return `bg-sky-500/20 text-sky-200 border border-sky-500/40 hover:bg-sky-500/30 ${ring}`;
    }
    return isSelected
      ? "bg-emerald-500/25 text-emerald-100 border border-emerald-500/50"
      : "text-slate-200 hover:bg-slate-800 border border-transparent";
  };

  return (
    <div className="flex h-full flex-col rounded-xl border border-slate-800 bg-slate-900/80 overflow-hidden">
      {/* Guided HITL Review Stepper Bar */}
      <div className="border-b border-slate-800 bg-slate-900 px-3 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="flex items-center gap-1 text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {cleanCount} ok
            </span>
            {solved.ambiguousCount > 0 && (
              <span className="flex items-center gap-1 text-rose-400 font-semibold">
                <HelpCircle className="h-3.5 w-3.5" />
                {solved.ambiguousCount} needs review
              </span>
            )}
            {solved.autoFixedCount > 0 && (
              <span className="flex items-center gap-1 text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5" />
                {solved.autoFixedCount} auto-fixed
              </span>
            )}
          </div>

          {reviewPlies.length > 0 ? (
            <div className="flex items-center gap-1">
              <button
                onClick={() => jumpToIssue(-1)}
                className="rounded-md border border-slate-700 bg-slate-800 p-1 text-slate-300 hover:bg-slate-700"
                title="Previous ambiguous move"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => jumpToIssue(1)}
                className="flex items-center gap-1 rounded-md bg-rose-500/20 px-2 py-1 text-xs font-semibold text-rose-200 border border-rose-500/40 hover:bg-rose-500/30 transition"
              >
                <span>
                  {currentIssuePos >= 0
                    ? `Review ${currentIssuePos + 1}/${reviewPlies.length}`
                    : `Review (${reviewPlies.length})`}
                </span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300 border border-emerald-500/30">
              Ready to export
            </span>
          )}
        </div>
      </div>

      {/* Clear Guided Move Inspector & Disambiguation Card */}
      {selectedPly && (
        <div
          className={`border-b border-slate-800 p-3 ${
            selectedPly.status === "ambiguous"
              ? "bg-rose-950/25"
              : selectedPly.status === "auto_fixed"
              ? "bg-amber-950/20"
              : "bg-slate-950/70"
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-bold text-white">
                  Move {selectedPly.moveNumber}
                  {selectedPly.side === "w" ? " (White)" : " (Black)"}
                </span>
                {hasMultiplePages && (
                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 border border-emerald-500/30">
                    Page {selectedPly.pageIndex + 1}
                  </span>
                )}
                <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-300">
                  Sheet: &ldquo;{selectedPly.raw || "blank"}&rdquo;
                </span>
                {selectedPly.alternatives.length > 0 && (
                  <span className="text-[11px] text-slate-400">
                    or {selectedPly.alternatives.join(" / ")}
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] text-slate-300">
                {selectedPly.status === "ambiguous"
                  ? "Multiple options or low-confidence repair — pick the right move below (colors match board arrows) or drag a piece on the board:"
                  : selectedPly.status === "auto_fixed"
                  ? `Auto-fixed (${selectedPly.reason}). No review needed — click an option below only if you want to override.`
                  : selectedPly.reason}
              </p>
            </div>

            {selectedPly.status === "locked" ? (
              <button
                onClick={() => onUnlockMove(selectedPly.plyIndex)}
                className="flex shrink-0 items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-700"
                title="Remove manual lock and re-solve automatically"
              >
                <Unlock className="h-3 w-3" />
                <span>Unlock</span>
              </button>
            ) : (
              selectedPly.status === "ambiguous" && (
                <button
                  onClick={() =>
                    onLockMove(selectedPly.plyIndex, selectedPly.san, true)
                  }
                  className="flex shrink-0 items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 transition"
                  title="Accept this move and jump to the next ambiguous move"
                >
                  <Check className="h-3 w-3" />
                  <span>Confirm &amp; Next</span>
                </button>
              )
            )}
          </div>

          {/* Color-matched candidate buttons (ONLY "fits" options that survive to end of game) */}
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {selectedPly.candidates
              .filter((c) => c.survivesToEnd)
              .slice(0, 5)
              .map((cand, idx) => {
                const isCurrent = cand.san === selectedPly.san;
                const palette =
                  CANDIDATE_ARROW_COLORS[idx] ||
                  CANDIDATE_ARROW_COLORS[CANDIDATE_ARROW_COLORS.length - 1];
                return (
                  <button
                    key={cand.san}
                    onMouseEnter={() => onHoverCandidate(cand.san)}
                    onMouseLeave={() => onHoverCandidate(null)}
                    onClick={() =>
                      onLockMove(
                        selectedPly.plyIndex,
                        cand.san,
                        selectedPly.status === "ambiguous"
                      )
                    }
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-mono font-semibold transition ${
                      isCurrent
                        ? "bg-emerald-600/30 text-white border border-emerald-400 shadow-sm"
                        : "bg-slate-800/90 text-slate-200 border border-slate-700 hover:bg-slate-700"
                    }`}
                    title={`${palette.label} arrow — valid through end of game (${cand.reason})`}
                  >
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${palette.dot} shrink-0`}
                    />
                    <span>{cand.san}</span>
                  </button>
                );
              })}

            {/* Escape hatch: pick ANY other legal move in this position */}
            <select
              aria-label="Choose any other legal move"
              value=""
              onChange={(e) => {
                if (e.target.value) {
                  onLockMove(
                    selectedPly.plyIndex,
                    e.target.value,
                    selectedPly.status === "ambiguous"
                  );
                }
              }}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-300 focus:border-emerald-500 focus:outline-none"
            >
              <option value="">Other legal move...</option>
              {allLegalMoves.map((san) => (
                <option key={san} value={san}>
                  {san}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* 2-Column Move Table */}
      <div ref={listContainerRef} className="flex-1 overflow-y-auto p-2 max-h-[450px]">
        <table className="w-full border-collapse text-sm">
          <tbody>
            {rows.map((row) => (
              <React.Fragment key={row.moveNumber}>
                {typeof row.startsPage === "number" && (
                  <tr>
                    <td colSpan={3} className="py-1.5">
                      <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                        <div className="h-px flex-1 bg-emerald-500/30" />
                        <span>Page {row.startsPage + 1}</span>
                        <div className="h-px flex-1 bg-emerald-500/30" />
                      </div>
                    </td>
                  </tr>
                )}
                <tr className="border-b border-slate-800/50 last:border-b-0">
                  <td className="w-10 py-1 pr-2 text-right font-mono text-xs text-slate-500 select-none">
                    {row.moveNumber}.
                  </td>
                  <td className="w-[45%] py-0.5 pr-1">
                    {row.white && (
                      <button
                        ref={(el) => {
                          if (el) plyButtonRefs.current.set(row.white!.plyIndex, el);
                          else plyButtonRefs.current.delete(row.white!.plyIndex);
                        }}
                        onClick={() =>
                          onSelectPly(
                            row.white!.plyIndex,
                            row.white!.status === "ambiguous"
                          )
                        }
                        className={`flex w-full items-center justify-between rounded px-2 py-1 text-left font-mono text-xs transition ${badgeClass(
                          row.white,
                          selectedPlyIndex === row.white.plyIndex
                        )}`}
                      >
                        <span>{row.white.san}</span>
                        {row.white.status === "locked" && (
                          <Lock className="h-3 w-3 opacity-70" />
                        )}
                        {row.white.status === "ambiguous" && (
                          <span className="h-2 w-2 rounded-full bg-rose-400" />
                        )}
                        {row.white.status === "auto_fixed" && (
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                        )}
                      </button>
                    )}
                  </td>
                  <td className="w-[45%] py-0.5 pl-1">
                    {row.black && (
                      <button
                        ref={(el) => {
                          if (el) plyButtonRefs.current.set(row.black!.plyIndex, el);
                          else plyButtonRefs.current.delete(row.black!.plyIndex);
                        }}
                        onClick={() =>
                          onSelectPly(
                            row.black!.plyIndex,
                            row.black!.status === "ambiguous"
                          )
                        }
                        className={`flex w-full items-center justify-between rounded px-2 py-1 text-left font-mono text-xs transition ${badgeClass(
                          row.black,
                          selectedPlyIndex === row.black.plyIndex
                        )}`}
                      >
                        <span className="flex items-center gap-1">
                          <span>{row.black.san}</span>
                          {hasMultiplePages &&
                            row.white &&
                            row.black.pageIndex > row.white.pageIndex && (
                              <span className="rounded bg-emerald-500/20 px-1 text-[9px] font-semibold text-emerald-300">
                                P{row.black.pageIndex + 1}
                              </span>
                            )}
                        </span>
                        {row.black.status === "locked" && (
                          <Lock className="h-3 w-3 opacity-70" />
                        )}
                        {row.black.status === "ambiguous" && (
                          <span className="h-2 w-2 rounded-full bg-rose-400" />
                        )}
                        {row.black.status === "auto_fixed" && (
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                        )}
                      </button>
                    )}
                  </td>
                </tr>
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
