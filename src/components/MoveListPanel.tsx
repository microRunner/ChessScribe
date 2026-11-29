"use client";

import React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Lock,
  Unlock,
  SkipForward,
} from "lucide-react";
import type { SolvedGame, SolvedPly } from "@/lib/types";

interface MoveListPanelProps {
  solved: SolvedGame;
  selectedPlyIndex: number;
  onSelectPly: (plyIndex: number, autoInspect?: boolean) => void;
  onLockMove: (plyIndex: number, san: string) => void;
  onUnlockMove: (plyIndex: number) => void;
}

export function MoveListPanel({
  solved,
  selectedPlyIndex,
  onSelectPly,
  onLockMove,
  onUnlockMove,
}: MoveListPanelProps) {
  const selectedPly: SolvedPly | null =
    selectedPlyIndex >= 0 && selectedPlyIndex < solved.plies.length
      ? solved.plies[selectedPlyIndex]
      : null;

  // Group plies into full-move rows
  const rows: Array<{ moveNumber: number; white?: SolvedPly; black?: SolvedPly }> = [];
  for (const ply of solved.plies) {
    if (ply.side === "w") {
      rows.push({ moveNumber: ply.moveNumber, white: ply });
    } else {
      const last = rows[rows.length - 1];
      if (last && last.moveNumber === ply.moveNumber && !last.black) {
        last.black = ply;
      } else {
        rows.push({ moveNumber: ply.moveNumber, black: ply });
      }
    }
  }

  const jumpToNextIssue = () => {
    const issuePlies = solved.plies.filter(
      (p) => p.status === "ambiguous" || p.status === "auto_fixed"
    );
    if (issuePlies.length === 0) return;
    const next =
      issuePlies.find((p) => p.plyIndex > selectedPlyIndex) || issuePlies[0];
    onSelectPly(next.plyIndex, true);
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
      {/* Status Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="flex items-center gap-1 text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {cleanCount} clean
          </span>
          {solved.autoFixedCount > 0 && (
            <span className="flex items-center gap-1 text-amber-400">
              <AlertTriangle className="h-3.5 w-3.5" />
              {solved.autoFixedCount} auto-fixed
            </span>
          )}
          {solved.ambiguousCount > 0 && (
            <span className="flex items-center gap-1 text-rose-400 font-semibold">
              <HelpCircle className="h-3.5 w-3.5" />
              {solved.ambiguousCount} ambiguous
            </span>
          )}
        </div>

        {solved.issueCount > 0 && (
          <button
            onClick={jumpToNextIssue}
            className="flex items-center gap-1 rounded-md bg-amber-500/20 px-2.5 py-1 text-xs font-medium text-amber-200 border border-amber-500/40 hover:bg-amber-500/30 transition"
          >
            <SkipForward className="h-3.5 w-3.5" />
            <span>Next Issue</span>
          </button>
        )}
      </div>

      {/* Inline Disambiguation / Move Inspector Card */}
      {selectedPly && (
        <div className="border-b border-slate-800 bg-slate-950/70 p-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-white">
                  {selectedPly.moveNumber}
                  {selectedPly.side === "w" ? "." : "..."} {selectedPly.san}
                </span>
                <span className="text-slate-400">
                  OCR: &ldquo;{selectedPly.raw || "(blank)"}&rdquo;
                </span>
                {selectedPly.alternatives.length > 0 && (
                  <span className="text-slate-500">
                    (alts: {selectedPly.alternatives.join(", ")})
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {selectedPly.reason}
              </p>
            </div>

            {selectedPly.status === "locked" && (
              <button
                onClick={() => onUnlockMove(selectedPly.plyIndex)}
                className="flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-700"
                title="Remove manual lock and re-solve automatically"
              >
                <Unlock className="h-3 w-3" />
                <span>Unlock</span>
              </button>
            )}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {selectedPly.candidates.map((cand, idx) => {
              const isCurrent = cand.san === selectedPly.san;
              return (
                <button
                  key={cand.san}
                  onClick={() => onLockMove(selectedPly.plyIndex, cand.san)}
                  className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-mono font-medium transition ${
                    isCurrent
                      ? "bg-emerald-600 text-white shadow-sm"
                      : cand.survivesToEnd
                      ? "bg-amber-500/20 text-amber-200 border border-amber-500/40 hover:bg-amber-500/30"
                      : "bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700"
                  }`}
                  title={
                    cand.survivesToEnd
                      ? `Valid through end of game (${cand.reason})`
                      : `Alternative legal move — clicking re-solves downstream (${cand.reason})`
                  }
                >
                  <span>{cand.san}</span>
                  {cand.survivesToEnd && !isCurrent && idx > 0 && (
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 2-Column Move Table */}
      <div className="flex-1 overflow-y-auto p-2 max-h-[480px]">
        <table className="w-full border-collapse text-sm">
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.moveNumber}
                className="border-b border-slate-800/50 last:border-b-0"
              >
                <td className="w-10 py-1 pr-2 text-right font-mono text-xs text-slate-500 select-none">
                  {row.moveNumber}.
                </td>
                <td className="w-[45%] py-0.5 pr-1">
                  {row.white && (
                    <button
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
                      <span>{row.black.san}</span>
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
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
