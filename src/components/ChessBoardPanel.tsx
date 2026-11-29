"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Chessboard } from "react-chessboard";
import { Chess } from "chess.js";
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  FlipVertical2,
  Pause,
  Play,
} from "lucide-react";
import type { SolvedPly } from "@/lib/types";
import type { Arrow, Square } from "react-chessboard/dist/chessboard/types";

export const CANDIDATE_ARROW_COLORS = [
  { rgba: "rgba(16, 185, 129, 0.90)", dot: "bg-emerald-400", label: "Green" },
  { rgba: "rgba(245, 158, 11, 0.90)", dot: "bg-amber-400", label: "Amber" },
  { rgba: "rgba(56, 189, 248, 0.90)", dot: "bg-sky-400", label: "Blue" },
  { rgba: "rgba(168, 85, 247, 0.85)", dot: "bg-purple-400", label: "Purple" },
  { rgba: "rgba(244, 63, 94, 0.85)", dot: "bg-rose-400", label: "Pink" },
];

interface ChessBoardPanelProps {
  plies: SolvedPly[];
  selectedPlyIndex: number; // -1 = initial position
  onSelectPly: (index: number) => void;
  onManualMoveOverride: (plyIndex: number, san: string) => void;
  inspectCandidatesMode: boolean;
  onToggleInspectMode: (val: boolean) => void;
  hoveredCandidateSan: string | null;
}

const INITIAL_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export function ChessBoardPanel({
  plies,
  selectedPlyIndex,
  onSelectPly,
  onManualMoveOverride,
  inspectCandidatesMode,
  onToggleInspectMode,
  hoveredCandidateSan,
}: ChessBoardPanelProps) {
  const [orientation, setOrientation] = useState<"white" | "black">("white");
  const [isPlaying, setIsPlaying] = useState(false);

  const selectedPly =
    selectedPlyIndex >= 0 && selectedPlyIndex < plies.length
      ? plies[selectedPlyIndex]
      : null;

  // Auto-play timer
  useEffect(() => {
    if (!isPlaying) return;
    if (selectedPlyIndex >= plies.length - 1) {
      setIsPlaying(false);
      return;
    }
    const timer = setTimeout(() => {
      onSelectPly(selectedPlyIndex + 1);
    }, 900);
    return () => clearTimeout(timer);
  }, [isPlaying, selectedPlyIndex, plies.length, onSelectPly]);

  // Keyboard navigation (Left / Right arrows)
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setIsPlaying(false);
        onSelectPly(Math.max(-1, selectedPlyIndex - 1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setIsPlaying(false);
        onSelectPly(Math.min(plies.length - 1, selectedPlyIndex + 1));
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [selectedPlyIndex, plies.length, onSelectPly]);

  const showBeforeForCandidates = Boolean(selectedPly && inspectCandidatesMode);

  const positionFen = useMemo(() => {
    if (!selectedPly) return INITIAL_FEN;
    return showBeforeForCandidates ? selectedPly.fenBefore : selectedPly.fenAfter;
  }, [selectedPly, showBeforeForCandidates]);

  const customArrows = useMemo<Arrow[]>(() => {
    if (!selectedPly || !showBeforeForCandidates) return [];
    const arrows: Arrow[] = [];

    selectedPly.candidates.slice(0, 5).forEach((cand, idx) => {
      const palette =
        CANDIDATE_ARROW_COLORS[idx] ||
        CANDIDATE_ARROW_COLORS[CANDIDATE_ARROW_COLORS.length - 1];
      if (hoveredCandidateSan && cand.san !== hoveredCandidateSan) {
        // Dim non-hovered arrows so the hovered move stands out clearly
        arrows.push([cand.from as Square, cand.to as Square, "rgba(148, 163, 184, 0.25)"]);
      } else {
        arrows.push([cand.from as Square, cand.to as Square, palette.rgba]);
      }
    });
    return arrows;
  }, [selectedPly, showBeforeForCandidates, hoveredCandidateSan]);

  const customSquareStyles = useMemo(() => {
    if (!selectedPly) return {};
    if (showBeforeForCandidates) {
      if (hoveredCandidateSan) {
        const hovered = selectedPly.candidates.find(
          (c) => c.san === hoveredCandidateSan
        );
        if (hovered) {
          return {
            [hovered.from]: { backgroundColor: "rgba(250, 204, 21, 0.35)" },
            [hovered.to]: { backgroundColor: "rgba(250, 204, 21, 0.50)" },
          };
        }
      }
      return {};
    }
    return {
      [selectedPly.from]: { backgroundColor: "rgba(16, 185, 129, 0.30)" },
      [selectedPly.to]: { backgroundColor: "rgba(16, 185, 129, 0.45)" },
    };
  }, [selectedPly, showBeforeForCandidates, hoveredCandidateSan]);

  const handlePieceDrop = (sourceSquare: Square, targetSquare: Square): boolean => {
    if (!selectedPly || !showBeforeForCandidates) return false;
    try {
      const chess = new Chess(selectedPly.fenBefore);
      const move = chess.move({
        from: sourceSquare,
        to: targetSquare,
        promotion: "q",
      });
      if (!move) return false;
      onManualMoveOverride(selectedPly.plyIndex, move.san);
      return true;
    } catch {
      return false;
    }
  };

  return (
    <div className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/80 p-3">
      {/* Clear Before/After State Header */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs">
          {selectedPly ? (
            showBeforeForCandidates ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                  BEFORE {selectedPly.moveNumber}
                  {selectedPly.side === "w" ? ". White" : "... Black"}
                </span>
                <span className="text-[11px] text-slate-400">
                  Drag any piece to override
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <span className="rounded bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                  AFTER {selectedPly.moveNumber}
                  {selectedPly.side === "w" ? "." : "..."} {selectedPly.san}
                </span>
              </div>
            )
          ) : (
            <span className="text-slate-400 font-medium">Starting Position</span>
          )}
        </div>

        {selectedPly && (
          <div className="flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-[11px]">
            <button
              onClick={() => onToggleInspectMode(true)}
              className={`rounded-md px-2 py-0.5 font-medium transition ${
                inspectCandidatesMode
                  ? "bg-amber-500/25 text-amber-200"
                  : "text-slate-400 hover:text-slate-200"
              }`}
              title="View board before this move with candidate arrows"
            >
              Pick Move
            </button>
            <button
              onClick={() => onToggleInspectMode(false)}
              className={`rounded-md px-2 py-0.5 font-medium transition ${
                !inspectCandidatesMode
                  ? "bg-emerald-500/25 text-emerald-200"
                  : "text-slate-400 hover:text-slate-200"
              }`}
              title="View board after this move"
            >
              Result
            </button>
          </div>
        )}
      </div>

      <div className="mx-auto w-full max-w-[440px] overflow-hidden rounded-lg border border-slate-800 shadow-xl">
        <Chessboard
          id="ChessNotationBoard"
          position={positionFen}
          boardOrientation={orientation}
          customArrows={customArrows}
          customSquareStyles={customSquareStyles}
          arePiecesDraggable={showBeforeForCandidates}
          onPieceDrop={handlePieceDrop}
          customDarkSquareStyle={{ backgroundColor: "#4b6584" }}
          customLightSquareStyle={{ backgroundColor: "#d1d8e0" }}
          animationDuration={150}
        />
      </div>

      {/* Replay Controls */}
      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            onClick={() => {
              setIsPlaying(false);
              onSelectPly(-1);
            }}
            className="rounded-lg bg-slate-800 p-2 text-slate-300 hover:bg-slate-700 hover:text-white"
            title="Start"
          >
            <ChevronFirst className="h-4 w-4" />
          </button>
          <button
            onClick={() => {
              setIsPlaying(false);
              onSelectPly(Math.max(-1, selectedPlyIndex - 1));
            }}
            className="rounded-lg bg-slate-800 p-2 text-slate-300 hover:bg-slate-700 hover:text-white"
            title="Previous move (Left Arrow)"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            onClick={() => {
              if (inspectCandidatesMode) onToggleInspectMode(false);
              if (selectedPlyIndex >= plies.length - 1) onSelectPly(-1);
              setIsPlaying((p) => !p);
            }}
            className="rounded-lg bg-emerald-600/90 px-3 py-2 text-white hover:bg-emerald-500"
            title={isPlaying ? "Pause" : "Play game"}
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
          <button
            onClick={() => {
              setIsPlaying(false);
              onSelectPly(Math.min(plies.length - 1, selectedPlyIndex + 1));
            }}
            className="rounded-lg bg-slate-800 p-2 text-slate-300 hover:bg-slate-700 hover:text-white"
            title="Next move (Right Arrow)"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            onClick={() => {
              setIsPlaying(false);
              onSelectPly(plies.length - 1);
            }}
            className="rounded-lg bg-slate-800 p-2 text-slate-300 hover:bg-slate-700 hover:text-white"
            title="End"
          >
            <ChevronLast className="h-4 w-4" />
          </button>
        </div>

        <button
          onClick={() =>
            setOrientation((o) => (o === "white" ? "black" : "white"))
          }
          className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-2.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-700 hover:text-white"
          title="Flip board"
        >
          <FlipVertical2 className="h-3.5 w-3.5" />
          <span>Flip</span>
        </button>
      </div>
    </div>
  );
}
