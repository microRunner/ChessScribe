"use client";

import React, { useEffect, useState } from "react";
import { RotateCcw, History, Crown, Loader2, CheckCircle2, Image as ImageIcon, FilePlus2, X, HelpCircle } from "lucide-react";
import type { PgnHeaders, SolvedGame, TranscribedScoresheet } from "@/lib/types";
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
import { UserGuideModal } from "@/components/UserGuideModal";

interface SavedGameEntry {
  id: string;
  savedAt: string;
  label: string;
  pgn: string;
}

const HISTORY_KEY = "chess_notation_analyzer_history_v1";
const ACCESS_PIN_KEY = "chessscribe_access_pin_v1";

export default function HomePage() {
  const [pages, setPages] = useState<PreparedPageImage[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>("gemini-4-hydrogen");
  const [scoresheet, setScoresheet] = useState<TranscribedScoresheet | null>(null);
  const [solved, setSolved] = useState<SolvedGame | null>(null);
  const [headers, setHeaders] = useState<PgnHeaders>(DEFAULT_PGN_HEADERS);
  const [lockedMoves, setLockedMoves] = useState<Map<number, string>>(new Map());
  const [selectedPlyIndex, setSelectedPlyIndex] = useState<number>(-1);
  const [inspectCandidatesMode, setInspectCandidatesMode] = useState<boolean>(false);
  const [hoveredCandidateSan, setHoveredCandidateSan] = useState<string | null>(null);
  const [activePageIndex, setActivePageIndex] = useState<number>(0);
  const [isTranscribing, setIsTranscribing] = useState<boolean>(false);
  const [pinRequired, setPinRequired] = useState<boolean>(false);
  const [accessPin, setAccessPin] = useState<string>("");
  const [isRecalculating, setIsRecalculating] = useState<boolean>(false);
  const [recalcToast, setRecalcToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<SavedGameEntry[]>([]);
  const [currentHistoryId, setCurrentHistoryId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState<boolean>(false);
  const [showMobilePhotoDrawer, setShowMobilePhotoDrawer] = useState<boolean>(false);
  const [showGuide, setShowGuide] = useState<boolean>(false);

  // Load recent games & saved Access PIN from localStorage, and check if server requires PIN
  useEffect(() => {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (raw) setHistory(JSON.parse(raw));
      const savedPin = localStorage.getItem(ACCESS_PIN_KEY);
      if (savedPin) setAccessPin(savedPin);
    } catch {
      // ignore storage errors
    }

    fetch("/api/transcribe")
      .then((r) => r.json())
      .then((d: { pinRequired?: boolean }) => {
        if (d.pinRequired) setPinRequired(true);
      })
      .catch(() => {
        // ignore status check error
      });
  }, []);

  const handleChangeAccessPin = (pin: string) => {
    setAccessPin(pin);
    try {
      if (pin) localStorage.setItem(ACCESS_PIN_KEY, pin);
      else localStorage.removeItem(ACCESS_PIN_KEY);
    } catch {
      // ignore storage errors
    }
  };

  // Auto-dismiss recalculation toast
  useEffect(() => {
    if (!recalcToast) return;
    const t = setTimeout(() => setRecalcToast(null), 3500);
    return () => clearTimeout(t);
  }, [recalcToast]);

  // Save or update solved PGN in localStorage history
  const saveToHistory = (h: PgnHeaders, pgnText: string, existingId?: string | null) => {
    try {
      const id = existingId || `${Date.now()}`;
      const entry: SavedGameEntry = {
        id,
        savedAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        label: `${h.white} vs ${h.black} (${h.result})`,
        pgn: pgnText,
      };
      setHistory((prev) => {
        const filtered = prev.filter((e) => e.id !== id && e.pgn !== pgnText);
        const next = [entry, ...filtered].slice(0, 10);
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
        return next;
      });
      setCurrentHistoryId(id);
    } catch {
      // ignore storage quota errors
    }
  };

  // Keep Recent history in sync whenever HITL edits or PGN headers change
  useEffect(() => {
    if (!solved || solved.plies.length === 0 || !currentHistoryId) return;
    saveToHistory(headers, exportPgn(headers, solved), currentHistoryId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [solved, headers]);

  const applyScoresheet = (sheet: TranscribedScoresheet) => {
    const merged = mergeHeaders(sheet.headers);
    setScoresheet(sheet);
    setHeaders(merged);
    setLockedMoves(new Map());
    setActivePageIndex(0);

    const initialSolved = solveScoresheet(sheet.plies);
    setSolved(initialSolved);
    const firstAmbiguous = initialSolved.plies.find(
      (p) => p.status === "ambiguous"
    );
    if (firstAmbiguous) {
      setSelectedPlyIndex(firstAmbiguous.plyIndex);
      setInspectCandidatesMode(true);
    } else {
      setSelectedPlyIndex(initialSolved.plies.length - 1);
      setInspectCandidatesMode(false);
    }

    if (initialSolved.plies.length > 0) {
      saveToHistory(merged, exportPgn(merged, initialSolved), null);
    }
  };

  const handleTranscribeImages = async () => {
    if (pages.length === 0) return;
    setIsTranscribing(true);
    setError(null);
    try {
      const reqHeaders: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (accessPin.trim()) {
        reqHeaders["x-access-code"] = accessPin.trim();
      }
      const res = await fetch("/api/transcribe", {
        method: "POST",
        headers: reqHeaders,
        body: JSON.stringify({
          images: pages.map((p) => ({ base64: p.base64, mimeType: p.mimeType })),
          model: selectedModel,
        }),
      });
      // Read as text first: if the platform (e.g. Cloud Run timeout) returns plain text,
      // show it as a readable error instead of a JSON parse failure.
      const rawText = await res.text();
      let data: { error?: string; requiresPin?: boolean } & Partial<TranscribedScoresheet>;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error(
          res.status === 504 || /timeout/i.test(rawText)
            ? "The server timed out waiting for the vision model. Please try again."
            : `Server error (${res.status}): ${rawText.slice(0, 160)}`
        );
      }
      if (data.requiresPin) {
        setPinRequired(true);
      }
      if (!res.ok) {
        throw new Error(data.error || `Failed to transcribe scoresheet (${res.status})`);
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

  const runRecalculate = (
    sheet: TranscribedScoresheet,
    nextLocks: Map<number, string>,
    changedPlyIndex: number,
    toastPrefix: string,
    advanceToNextIssue: boolean
  ) => {
    setIsRecalculating(true);
    setHoveredCandidateSan(null);

    // Yield one frame so React paints the "Recalculating..." indicator immediately
    requestAnimationFrame(() => {
      setTimeout(() => {
        const t0 = performance.now();
        const nextSolved = solveScoresheet(sheet.plies, nextLocks, {
          previousSolved: solved ?? undefined,
          changedFromPly: changedPlyIndex,
        });
        const elapsedMs = Math.max(1, Math.round(performance.now() - t0));

        setSolved(nextSolved);
        setIsRecalculating(false);

        const remCount = nextSolved.ambiguousCount;
        setRecalcToast(
          `${toastPrefix} • Recalculated in ${elapsedMs}ms (${
            remCount === 0
              ? "all ambiguities resolved!"
              : `${remCount} left to review`
          })`
        );

        if (advanceToNextIssue) {
          const remainingAmbiguous = nextSolved.plies.filter(
            (p) => p.status === "ambiguous"
          );
          const nextIssue =
            remainingAmbiguous.find((p) => p.plyIndex > changedPlyIndex) ||
            remainingAmbiguous[0];
          if (nextIssue) {
            setSelectedPlyIndex(nextIssue.plyIndex);
            setInspectCandidatesMode(true);
            setActivePageIndex(nextIssue.pageIndex);
            return;
          }
        }
        setInspectCandidatesMode(false);
      }, 0);
    });
  };

  const handleLockMove = (
    plyIndex: number,
    san: string,
    advanceToNextIssue = false
  ) => {
    if (!scoresheet) return;
    const nextLocks = new Map(lockedMoves);
    nextLocks.set(plyIndex, san);
    setLockedMoves(nextLocks);
    const moveNum = Math.floor(plyIndex / 2) + 1;
    const dot = plyIndex % 2 === 0 ? "." : "...";
    runRecalculate(
      scoresheet,
      nextLocks,
      plyIndex,
      `Set ${moveNum}${dot} ${san}`,
      advanceToNextIssue
    );
  };

  const handleUnlockMove = (plyIndex: number) => {
    if (!scoresheet) return;
    const nextLocks = new Map(lockedMoves);
    nextLocks.delete(plyIndex);
    setLockedMoves(nextLocks);
    const moveNum = Math.floor(plyIndex / 2) + 1;
    const dot = plyIndex % 2 === 0 ? "." : "...";
    runRecalculate(
      scoresheet,
      nextLocks,
      plyIndex,
      `Unlocked ${moveNum}${dot}`,
      false
    );
  };

  const handleSelectPly = (plyIndex: number, autoInspect = false) => {
    setSelectedPlyIndex(plyIndex);
    setInspectCandidatesMode(autoInspect);
    if (solved && plyIndex >= 0 && plyIndex < solved.plies.length) {
      setActivePageIndex(solved.plies[plyIndex].pageIndex);
    }
  };

  const handleEditPages = () => {
    setScoresheet(null);
    setSolved(null);
    setCurrentHistoryId(null);
    setShowMobilePhotoDrawer(false);
    setLockedMoves(new Map());
    setSelectedPlyIndex(-1);
    setRecalcToast(null);
    setError(null);
  };

  const handleReset = () => {
    setPages([]);
    setScoresheet(null);
    setSolved(null);
    setCurrentHistoryId(null);
    setShowMobilePhotoDrawer(false);
    setLockedMoves(new Map());
    setSelectedPlyIndex(-1);
    setRecalcToast(null);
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
          <button
            onClick={() => setShowGuide(true)}
            className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
            title="Open quick user guide"
          >
            <HelpCircle className="h-3.5 w-3.5 text-emerald-400" />
            <span>Guide</span>
          </button>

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

          {scoresheet && pages.length > 0 && (
            <button
              onClick={handleEditPages}
              className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
              title="Go back to add Page 2 or reorder/rotate pages"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              <span>Add / Edit Pages</span>
            </button>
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
          pinRequired={pinRequired}
          accessPin={accessPin}
          onChangeAccessPin={handleChangeAccessPin}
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

          {isRecalculating && (
            <div className="flex items-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 text-xs font-medium text-sky-200">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
              <span>Recalculating downstream moves...</span>
            </div>
          )}

          {!isRecalculating && recalcToast && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-200">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              <span>{recalcToast}</span>
            </div>
          )}

          {scoresheet.warnings && scoresheet.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              <strong>Notes:</strong> {scoresheet.warnings.join(" • ")}
            </div>
          )}

          {/* Mobile quick toggle button for original scoresheet photo */}
          {pages.length > 0 && (
            <div className="flex justify-end lg:hidden">
              <button
                onClick={() => setShowMobilePhotoDrawer(true)}
                className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-slate-800"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>
                  {pages.length > 1
                    ? `View Scoresheet (Page ${activePageIndex + 1}/${pages.length})`
                    : "View Scoresheet Photo"}
                </span>
              </button>
            </div>
          )}

          {/* Responsive 3-Pane Workspace */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="sticky top-2 z-10 lg:static lg:col-span-5">
              <ChessBoardPanel
                plies={solved.plies}
                selectedPlyIndex={selectedPlyIndex}
                onSelectPly={(idx) => handleSelectPly(idx, false)}
                onManualMoveOverride={(plyIdx, san) =>
                  handleLockMove(plyIdx, san, true)
                }
                inspectCandidatesMode={inspectCandidatesMode}
                onToggleInspectMode={setInspectCandidatesMode}
                hoveredCandidateSan={hoveredCandidateSan}
              />
            </div>

            <div className="lg:col-span-4">
              <MoveListPanel
                solved={solved}
                selectedPlyIndex={selectedPlyIndex}
                onSelectPly={handleSelectPly}
                onLockMove={handleLockMove}
                onUnlockMove={handleUnlockMove}
                onHoverCandidate={setHoveredCandidateSan}
              />
            </div>

            <div className="hidden lg:block lg:col-span-3">
              <ScoresheetViewer
                pages={pages}
                activePageIndex={activePageIndex}
                onSelectPage={setActivePageIndex}
              />
            </div>
          </div>

          {/* Mobile Slide-Over Drawer for Scoresheet Photo */}
          {showMobilePhotoDrawer && (
            <div className="fixed inset-0 z-50 flex flex-col bg-slate-950/90 backdrop-blur-sm lg:hidden">
              <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
                <span className="text-sm font-semibold text-white">
                  Original Scoresheet
                </span>
                <button
                  onClick={() => setShowMobilePhotoDrawer(false)}
                  className="rounded-lg bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-auto p-3">
                <ScoresheetViewer
                  pages={pages}
                  activePageIndex={activePageIndex}
                  onSelectPage={setActivePageIndex}
                />
              </div>
            </div>
          )}
        </div>
      )}
      <UserGuideModal open={showGuide} onClose={() => setShowGuide(false)} />
    </main>
  );
}
