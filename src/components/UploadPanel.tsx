"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Upload,
  Camera,
  RotateCw,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Sparkles,
  FileCode2,
  Loader2,
  KeyRound,
  Plus,
  X,
} from "lucide-react";
import {
  fileToDataUrl,
  processImageDataUrl,
  type PreparedPageImage,
} from "@/lib/vision/imageUtils";

interface UploadPanelProps {
  pages: PreparedPageImage[];
  onChangePages: (pages: PreparedPageImage[]) => void;
  selectedModel: string;
  onChangeModel: (model: string) => void;
  pinRequired: boolean;
  accessPin: string;
  onChangeAccessPin: (pin: string) => void;
  onTranscribeImages: () => Promise<void>;
  onParseRawText: (rawText: string) => void;
  isTranscribing: boolean;
  error: string | null;
}

const VISION_MODELS = [
  { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen (Recommended — Best Accuracy & Speed)" },
  { id: "gemini-4-neon", label: "Gemini 4 Neon (High Accuracy)" },
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash" },
  { id: "gemini-3.5-flash", label: "Gemini 3.5 Flash (Budget)" },
];

const SAMPLE_NOISY_SCORESHEET = `[Event "Home"]
[Result "1-0"]

1. e4 e5 2. nf3 nf6 3. Bc4 Nxe4 4. Qe2 Nf6 5. Qxe5+ Be7
6. Ng5 0-0 7. d3 d6 8. 2g3 Bg4 9. Bf4 l5 10. Bb3 Bb4+
11. Nc3 Qe8+ 12. Kf1 Dxc3 13. bxc3 Qe2+ 14. Kg1 Re8 15. f3 Bh5
16. Re1 Qe7 17. Rxe7 Rxe7 18. h3 h6 19. Kh2 hxg5 20. Bxg5 Nc6
21. Bxd5 Ne5 22. d4 N96 23. Bxf6 9xf6 24. Re1 Rxe1 25. Qxe1 Kf8
26. Bxb7 Rb8 27. Bc6 Rb2 28. Qe8+ Kg7 29. Bd5 Kh6 30. Qe3+ Kg7
31. Qe8 Kh6 32. Kg3 c5 33. Bxf7 Rxc2 34. Bxg6 Bxg6 35. Qd8 Rxc3
36. Kg4 cxd4 37. Qh8 Bh7 38. Qxf6+ Bg6 39. Qxd4 Rd3 40. Qxa7 Bh5+
41. Kg3 Re8 42. a4 Rg8+ 43. Kh2 Rg7 44. Qe3+ Rg5 45. h4 Kg6
46. Qxg5+ Kf7 47. Qxh5+ Ke7 48. Qg6 Kd7 49. Qf6 Kc7 50. Qe6 Kd8
51. Qe7`;

export function UploadPanel({
  pages,
  onChangePages,
  selectedModel,
  onChangeModel,
  pinRequired,
  accessPin,
  onChangeAccessPin,
  onTranscribeImages,
  onParseRawText,
  isTranscribing,
  error,
}: UploadPanelProps) {
  const [tab, setTab] = useState<"photo" | "text">("photo");
  const [rawText, setRawText] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraFlashNotice, setCameraFlashNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
    setCameraFlashNotice(null);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  // Attach active stream once the camera modal mounts
  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => {});
    }
  }, [cameraOpen]);

  const openRearCamera = async () => {
    setCameraError(null);
    if (
      typeof navigator !== "undefined" &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === "function"
    ) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 2048 },
            height: { ideal: 1536 },
          },
          audio: false,
        });
        streamRef.current = stream;
        setCameraOpen(true);
        return;
      } catch {
        // Permission denied or camera unavailable — fall back to native capture input
        setCameraError(
          "Direct camera access was blocked — falling back to system picker."
        );
      }
    }
    cameraInputRef.current?.click();
  };

  const snapPhotoFromCamera = async (keepOpen = false) => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const rawUrl = canvas.toDataURL("image/jpeg", 0.92);
    if (!keepOpen) {
      stopCamera();
    }

    const capturedPageNum = pages.length + 1;
    const processed = await processImageDataUrl(rawUrl, 0);
    onChangePages([
      ...pages,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: `scoresheet-page-${capturedPageNum}.jpg`,
        dataUrl: processed.dataUrl,
        base64: processed.base64,
        mimeType: processed.mimeType,
        rotation: 0,
      },
    ]);

    if (keepOpen) {
      setCameraFlashNotice(
        `Page ${capturedPageNum} captured! Frame Page ${capturedPageNum + 1} and tap Capture.`
      );
    }
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const added: PreparedPageImage[] = [];
    for (const file of Array.from(fileList)) {
      if (!file.type.startsWith("image/")) continue;
      const rawUrl = await fileToDataUrl(file);
      const processed = await processImageDataUrl(rawUrl, 0);
      added.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: file.name,
        dataUrl: processed.dataUrl,
        base64: processed.base64,
        mimeType: processed.mimeType,
        rotation: 0,
      });
    }
    onChangePages([...pages, ...added]);
  };

  const rotatePage = async (index: number) => {
    const target = pages[index];
    const processed = await processImageDataUrl(target.dataUrl, 90);
    const next = [...pages];
    next[index] = {
      ...target,
      dataUrl: processed.dataUrl,
      base64: processed.base64,
      rotation: (target.rotation + 90) % 360,
    };
    onChangePages(next);
  };

  const movePage = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= pages.length) return;
    const next = [...pages];
    [next[index], next[target]] = [next[target], next[index]];
    onChangePages(next);
  };

  const removePage = (index: number) => {
    onChangePages(pages.filter((_, i) => i !== index));
  };

  return (
    <div className="mx-auto max-w-3xl rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-xl">
      {/* Tabs */}
      <div className="mb-5 flex gap-2 border-b border-slate-800 pb-3">
        <button
          onClick={() => setTab("photo")}
          className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
            tab === "photo"
              ? "bg-emerald-600/20 text-emerald-300 border border-emerald-500/40"
              : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          }`}
        >
          <Upload className="h-4 w-4" />
          <span>Upload Scoresheet Photo(s)</span>
        </button>
        <button
          onClick={() => setTab("text")}
          className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
            tab === "text"
              ? "bg-emerald-600/20 text-emerald-300 border border-emerald-500/40"
              : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
          }`}
        >
          <FileCode2 className="h-4 w-4" />
          <span>Paste Raw / Noisy Moves</span>
        </button>
      </div>

      {tab === "photo" ? (
        <div>
          <div
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleFiles(e.dataTransfer.files);
            }}
            className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-700 bg-slate-950/60 px-6 py-10 text-center transition hover:border-emerald-500/60 hover:bg-slate-950"
          >
            <Upload className="mb-3 h-10 w-10 text-emerald-400" />
            <p className="text-sm font-semibold text-slate-200">
              Drop scoresheet photos here, or click to select
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Supports 1 or multiple pages (1, 2, or 3-column tournament sheets). Photos are auto-resized before upload.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
                className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition"
              >
                <Upload className="h-3.5 w-3.5 text-emerald-400" />
                <span>Choose File(s)</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void openRearCamera();
                }}
                className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-600/20 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-600/30 transition"
              >
                <Camera className="h-3.5 w-3.5 text-emerald-400" />
                <span>Take Photo</span>
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(e) => {
                void handleFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(e) => {
                void handleFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </div>

          {pages.length > 0 && (
            <div className="mt-5">
              <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
                <span>
                  {pages.length} page{pages.length > 1 ? "s" : ""} ready (ordered left to right)
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {pages.map((p, idx) => (
                  <div
                    key={p.id}
                    className="group relative overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-2"
                  >
                    <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
                      <span className="font-semibold text-emerald-400">
                        Page {idx + 1}
                      </span>
                      <span className="truncate max-w-[110px]">{p.name}</span>
                    </div>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={p.dataUrl}
                      alt={p.name}
                      className="h-40 w-full rounded-lg object-cover"
                    />
                    <div className="mt-2 flex items-center justify-between gap-1">
                      <div className="flex gap-1">
                        <button
                          onClick={() => movePage(idx, -1)}
                          disabled={idx === 0}
                          className="rounded bg-slate-800 p-1 text-slate-300 hover:bg-slate-700 disabled:opacity-30"
                          title="Move earlier"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => movePage(idx, 1)}
                          disabled={idx === pages.length - 1}
                          className="rounded bg-slate-800 p-1 text-slate-300 hover:bg-slate-700 disabled:opacity-30"
                          title="Move later"
                        >
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="flex gap-1">
                        <button
                          onClick={() => void rotatePage(idx)}
                          className="rounded bg-slate-800 p-1 text-slate-300 hover:bg-slate-700"
                          title="Rotate 90°"
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => removePage(idx)}
                          className="rounded bg-rose-500/20 p-1 text-rose-300 hover:bg-rose-500/30"
                          title="Remove"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}

                {/* Dedicated "+ Add Page N" tile for long multi-page games */}
                <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-700/80 bg-slate-950/40 p-3 text-center">
                  <div className="mb-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
                    <Plus className="h-4 w-4" />
                  </div>
                  <span className="text-xs font-semibold text-slate-200">
                    Add Page {pages.length + 1}
                  </span>
                  <span className="mt-0.5 text-[11px] text-slate-500">
                    Long game? Add continuation sheet
                  </span>
                  <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 transition"
                    >
                      <Upload className="h-3 w-3 text-emerald-400" />
                      <span>Upload</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void openRearCamera()}
                      className="flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-600/20 px-2.5 py-1 text-[11px] font-medium text-emerald-200 hover:bg-emerald-600/30 transition"
                    >
                      <Camera className="h-3 w-3 text-emerald-400" />
                      <span>Camera</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <label className="flex items-center gap-2 text-xs text-slate-400">
                  <span className="shrink-0 font-medium">Vision Model:</span>
                  <select
                    value={selectedModel}
                    onChange={(e) => onChangeModel(e.target.value)}
                    disabled={isTranscribing}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
                  >
                    {VISION_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>

                {pinRequired && (
                  <label className="flex items-center gap-2 text-xs text-slate-400">
                    <KeyRound className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                    <span className="shrink-0 font-medium">Access PIN:</span>
                    <input
                      type="password"
                      value={accessPin}
                      onChange={(e) => onChangeAccessPin(e.target.value)}
                      placeholder="Enter PIN (saved locally)"
                      disabled={isTranscribing}
                      className="w-40 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
                    />
                  </label>
                )}
              </div>

              <button
                onClick={() => void onTranscribeImages()}
                disabled={isTranscribing}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-lg hover:bg-emerald-500 disabled:opacity-60 transition"
              >
                {isTranscribing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>
                      {pages.length > 1
                        ? `Reading ${pages.length} pages with Gemini Vision & solving...`
                        : "Reading handwriting with Gemini Vision & solving..."}
                    </span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>
                      {pages.length > 1
                        ? `Analyze Scoresheet (${pages.length} Pages)`
                        : "Analyze Scoresheet"}
                    </span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs text-slate-400">
              Paste raw/noisy chess moves (use <code className="text-emerald-300">?</code> for illegible cells). Runs purely in your browser with no API key needed.
            </p>
            <button
              onClick={() => setRawText(SAMPLE_NOISY_SCORESHEET)}
              className="rounded-md bg-slate-800 px-2.5 py-1 text-xs font-medium text-emerald-300 hover:bg-slate-700"
            >
              Load Sample Game
            </button>
          </div>
          <textarea
            rows={8}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="1. e4 e5 2. nf3 nf6 3. Bc4 Nxe4 4. Qe2 ? ..."
            className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
          />
          <button
            onClick={() => onParseRawText(rawText)}
            disabled={!rawText.trim()}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 transition"
          >
            <Sparkles className="h-4 w-4" />
            <span>Solve &amp; Validate Moves</span>
          </button>
        </div>
      )}

      {cameraError && (
        <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
          {cameraError}
        </div>
      )}

      {error && (
        <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Live Rear-Camera Capture Modal */}
      {cameraOpen && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black/95">
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-white">
                Capture Page {pages.length + 1}
              </span>
              {pages.length > 0 && (
                <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-medium text-emerald-300 border border-emerald-500/40">
                  {pages.length} captured
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={stopCamera}
              className="rounded-lg bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700"
              title="Close camera"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {cameraFlashNotice && (
            <div className="border-b border-emerald-500/30 bg-emerald-950/60 px-4 py-2 text-center text-xs font-medium text-emerald-200">
              {cameraFlashNotice}
            </div>
          )}
          <div className="relative flex flex-1 items-center justify-center overflow-hidden p-2">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="max-h-full max-w-full rounded-lg object-contain"
            />
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 border-t border-slate-800 bg-slate-950 p-4">
            <button
              type="button"
              onClick={stopCamera}
              className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              {pages.length > 0 ? "Done" : "Cancel"}
            </button>
            <button
              type="button"
              onClick={() => void snapPhotoFromCamera(true)}
              className="flex items-center gap-1.5 rounded-xl border border-emerald-500/50 bg-emerald-600/20 px-4 py-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-600/30"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Capture &amp; Add Page {pages.length + 2}</span>
            </button>
            <button
              type="button"
              onClick={() => void snapPhotoFromCamera(false)}
              className="flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg hover:bg-emerald-500"
            >
              <Camera className="h-4 w-4" />
              <span>Capture &amp; Finish</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
