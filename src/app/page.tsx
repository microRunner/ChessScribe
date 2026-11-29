"use client";

import React, { useEffect, useMemo, useState } from "react";
import { RotateCcw, History, Crown } from "lucide-react";
import type { PgnHeaders, TranscribedScoresheet } from "@/lib/types";
import type { PreparedPageImage } from "@/lib/vision/imageUtils";
import { solveScoresheet } from "@/lib/solver/beamSearch";
import {
  DEFAULT_PGN_HEADERS,
  exportPgn,
  mergeHeaders,
  parseRawMovesText,
} from "@/lib/solver/pgnExport";
import { UploadPanel } from "@/components/UploadPanel";
import { ChessBoardPanel } from "@/components/ChessBoardPanel";
import { MoveListPanel } from "@/components/MoveListPanel";
import { ScoresheetViewer } from "@/components/ScoresheetViewer";
import { ExportBar } from "@/components/ExportBar";

interface SavedGameEntry {
  id: string;
  savedAt: string;
  label: string;
  pgn: string;
}

const HISTORY_KEY = "chess_notation_analyzer_history_v1";

export default function HomePage() {
  const [pages, setPages] = useState<PreparedPageImage[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>("gemini-4-hydrogen");
  const [scoresheet, setScoresheet] = useState<TranscribedScoresheet | null>(null);
  const [headers, setHeaders] = useState<PgnHeaders>(DEFAULT_PGN_HEADERS);
  const [lockedMoves, setLockedMoves] = useState<Map<number, string>>(new Map());
  const [selectedPlyIndex, setSelectedPlyIndex] = useState<number>(-1);
  const [inspectCandidatesMode, setInspectCandidatesMode] = useState<boolean>(false);
  const [activePageIndex, setActivePageIndex] = useState<number>(0);
  const [isTranscribing, setIsTranscribing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<SavedGameEntry[]>([]);
  const [showHistory, setShowHistory] = useState<boolean>(false);

  // Load recent games from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (raw) setHistory(JSON.parse(raw));
    } catch {
      // ignore storage errors
    }
  }, []);

  // Deterministic client-side beam search (re-runs instantaneously on any move lock!)
  const solved = useMemo(() => {
    if (!scoresheet) return null;
    return solveScoresheet(scoresheet.plies, lockedMoves);
  }, [scoresheet, lockedMoves]);

  // Save solved PGN to localStorage history when a new sheet is solved
  const saveToHistory = (h: PgnHeaders, pgnText: string) => {
    try {
      const entry: SavedGameEntry = {
        id: `${Date.now()}`,
        savedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        label: `${h.white} vs ${h.black} (${h.result})`,
        pgn: pgnText,
      };
      setHistory((prev) => {
        const next = [entry, ...prev.filter((e) => e.pgn !== pgnText)].slice(0, 10);
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
        return next;
      });
    } catch {
      // ignore storage quota errors
    }
  };

  const applyScoresheet = (sheet: TranscribedScoresheet) => {
    const merged = mergeHeaders(sheet.headers);
    setScoresheet(sheet);
    setHeaders(merged);
    setLockedMoves(new Map());
    setActivePageIndex(0);

    const initialSolved = solveScoresheet(sheet.plies);
    const firstIssue = initialSolved.plies.find(
      (p) => p.status === "ambiguous" || p.status === "auto_fixed"
    );
    if (firstIssue) {
      setSelectedPlyIndex(firstIssue.plyIndex);
      setInspectCandidatesMode(firstIssue.status === "ambiguous");
    } else {
      setSelectedPlyIndex(initialSolved.plies.length - 1);
      setInspectCandidatesMode(false);
    }

    if (initialSolved.plies.length > 0) {
      saveToHistory(merged, exportPgn(merged, initialSolved));
    }
  };

  const handleTranscribeImages = async () => {
    if (pages.length === 0) return;
    setIsTranscribing(true);
    setError(null);
    try {
      const res = await fetch("/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          images: pages.map((p) => ({ base64: p.base64, mimeType: p.mimeType })),
          model: selectedModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to transcribe scoresheet");
      }
      applyScoresheet(data as TranscribedScoresheet);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transcription failed");
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleParseRawText = (rawText: string) => {
    setError(null);
    const sheet = parseRawMovesText(rawText);
    if (sheet.plies.length === 0) {
      setError("No chess moves were found in the pasted text.");
      return;
    }
    applyScoresheet(sheet);
  };

  const handleLockMove = (plyIndex: number, san: string) => {
    setLockedMoves((prev) => {
      const next = new Map(prev);
      next.set(plyIndex, san);
      return next;
    });
    setInspectCandidatesMode(false);
  };

  const handleUnlockMove = (plyIndex: number) => {
    setLockedMoves((prev) => {
      const next = new Map(prev);
      next.delete(plyIndex);
      return next;
    });
  };

  const handleSelectPly = (plyIndex: number, autoInspect = false) => {
    setSelectedPlyIndex(plyIndex);
    setInspectCandidatesMode(autoInspect);
    if (solved && plyIndex >= 0 && plyIndex < solved.plies.length) {
      setActivePageIndex(solved.plies[plyIndex].pageIndex);
    }
  };

  const handleReset = () => {
    setScoresheet(null);
    setLockedMoves(new Map());
    setSelectedPlyIndex(-1);
    setError(null);
  };

  return (
    <main className="mx-auto min-h-screen max-w-[1440px] px-4 py-5">
      {/* Top Navbar */}
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400">
            <Crown className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-white">
              ChessScribe
            </h1>
            <p className="text-xs text-slate-400">
              Handwritten scoresheets → validated, Lichess-ready PGN
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {history.length > 0 && (
            <div className="relative">
              <button
                onClick={() => setShowHistory((v) => !v)}
                className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                <History className="h-3.5 w-3.5 text-slate-400" />
                <span>Recent ({history.length})</span>
              </button>
              {showHistory && (
                <div className="absolute right-0 z-30 mt-2 w-72 rounded-xl border border-slate-800 bg-slate-900 p-2 shadow-2xl">
                  <div className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Recent Local Games
                  </div>
                  {history.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => {
                        setShowHistory(false);
                        handleParseRawText(item.pgn);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs text-slate-200 hover:bg-slate-800"
                    >
                      <span className="truncate">{item.label}</span>
                      <span className="ml-2 shrink-0 text-[10px] text-slate-500">
                        {item.savedAt}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {scoresheet && (
            <button
              onClick={handleReset}
              className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>New Scoresheet</span>
            </button>
          )}
        </div>
      </header>

      {!scoresheet || !solved ? (
        <UploadPanel
          pages={pages}
          onChangePages={setPages}
          selectedModel={selectedModel}
          onChangeModel={setSelectedModel}
          onTranscribeImages={handleTranscribeImages}
          onParseRawText={handleParseRawText}
          isTranscribing={isTranscribing}
          error={error}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <ExportBar
            headers={headers}
            onChangeHeaders={setHeaders}
            solved={solved}
          />

          {scoresheet.warnings && scoresheet.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              <strong>Notes:</strong> {scoresheet.warnings.join(" • ")}
            </div>
          )}

          {/* Responsive 3-Pane Workspace */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <ChessBoardPanel
                plies={solved.plies}
                selectedPlyIndex={selectedPlyIndex}
                onSelectPly={(idx) => handleSelectPly(idx, false)}
                onManualMoveOverride={handleLockMove}
                inspectCandidatesMode={inspectCandidatesMode}
                onToggleInspectMode={setInspectCandidatesMode}
              />
            </div>

            <div className="lg:col-span-4">
              <MoveListPanel
                solved={solved}
                selectedPlyIndex={selectedPlyIndex}
                onSelectPly={handleSelectPly}
                onLockMove={handleLockMove}
                onUnlockMove={handleUnlockMove}
              />
            </div>

            <div className="lg:col-span-3">
              <ScoresheetViewer
                pages={pages}
                activePageIndex={activePageIndex}
                onSelectPage={setActivePageIndex}
              />
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
