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
  Eye,
} from "lucide-react";
import type { SolvedPly } from "@/lib/types";
import type { Arrow, Square } from "react-chessboard/dist/chessboard/types";

interface ChessBoardPanelProps {
  plies: SolvedPly[];
  selectedPlyIndex: number; // -1 = initial position
  onSelectPly: (index: number) => void;
  onManualMoveOverride: (plyIndex: number, san: string) => void;
  inspectCandidatesMode: boolean;
  onToggleInspectMode: (val: boolean) => void;
}

const INITIAL_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export function ChessBoardPanel({
  plies,
  selectedPlyIndex,
  onSelectPly,
  onManualMoveOverride,
  inspectCandidatesMode,
  onToggleInspectMode,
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

  // Determine FEN and arrows:
  // If inspecting candidates on a selected ply, show fenBefore + colored arrows for candidates
  // Otherwise show fenAfter + highlight squares of the played move
  const showBeforeForCandidates = Boolean(selectedPly && inspectCandidatesMode);

  const positionFen = useMemo(() => {
    if (!selectedPly) return INITIAL_FEN;
    return showBeforeForCandidates ? selectedPly.fenBefore : selectedPly.fenAfter;
  }, [selectedPly, showBeforeForCandidates]);

  const customArrows = useMemo<Arrow[]>(() => {
    if (!selectedPly || !showBeforeForCandidates) return [];
    const arrows: Arrow[] = [];
    const colors = [
      "rgba(16, 185, 129, 0.85)", // emerald (selected/top)
      "rgba(245, 158, 11, 0.85)", // amber (2nd candidate)
      "rgba(56, 189, 248, 0.8)",  // sky (3rd candidate)
      "rgba(168, 85, 247, 0.75)", // purple (4th candidate)
    ];

    selectedPly.candidates.slice(0, 4).forEach((cand, idx) => {
      arrows.push([cand.from as Square, cand.to as Square, colors[idx] || colors[3]]);
    });
    return arrows;
  }, [selectedPly, showBeforeForCandidates]);

  const customSquareStyles = useMemo(() => {
    if (!selectedPly || showBeforeForCandidates) return {};
    return {
      [selectedPly.from]: { backgroundColor: "rgba(16, 185, 129, 0.30)" },
      [selectedPly.to]: { backgroundColor: "rgba(16, 185, 129, 0.45)" },
    };
  }, [selectedPly, showBeforeForCandidates]);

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
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="text-xs font-medium text-slate-300">
          {selectedPly ? (
            <span>
              Move{" "}
              <span className="font-semibold text-white">
                {selectedPly.moveNumber}
                {selectedPly.side === "w" ? "." : "..."} {selectedPly.san}
              </span>
              {showBeforeForCandidates && (
                <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] text-amber-300">
                  Candidate view (drag piece to override)
                </span>
              )}
            </span>
          ) : (
            <span className="text-slate-400">Starting Position</span>
          )}
        </div>

        {selectedPly && (
          <button
            onClick={() => onToggleInspectMode(!inspectCandidatesMode)}
            className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
              inspectCandidatesMode
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                : "bg-slate-800 text-slate-400 hover:text-slate-200"
            }`}
            title="Show board before this move with candidate arrows"
          >
            <Eye className="h-3 w-3" />
            <span>{inspectCandidatesMode ? "Arrows On" : "Arrows"}</span>
          </button>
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
