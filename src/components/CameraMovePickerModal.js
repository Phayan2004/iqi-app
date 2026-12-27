"use client";

import { useEffect, useState } from "react";
import { X, Sparkles, Check } from "lucide-react";
import { CAMERA_MOVES, CAMERA_MOVE_CATEGORIES } from "@/lib/cameraMoves";
import CameraMoveSimulator from "@/components/CameraMoveSimulator";

export default function CameraMovePickerModal({
  open,
  onClose,
  currentMoveId = "push",
  recommendedMoveId = "push",
  subjectLabel = "เป้าหมายที่ถ่าย",
  shotTitle = "",
  saving = false,
  onSelect,
}) {
  const [category, setCategory] = useState("all");
  const [previewMoveId, setPreviewMoveId] = useState(currentMoveId || "push");

  useEffect(() => {
    if (open) {
      setPreviewMoveId(currentMoveId || recommendedMoveId || "push");
      setCategory("all");
    }
  }, [open, currentMoveId, recommendedMoveId]);

  if (!open) return null;

  const visibleMoves =
    category === "all"
      ? CAMERA_MOVES
      : CAMERA_MOVES.filter((m) => m.category === category);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-slate-800 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3.5">
          <div>
            <h3 className="text-sm font-bold text-white">เลือกท่ากล้อง (21 ท่ามาตรฐาน)</h3>
            {shotTitle && <p className="mt-0.5 text-[11px] text-slate-400">{shotTitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-800 bg-slate-950 p-1.5 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {/* Live Simulator Preview */}
          <CameraMoveSimulator moveId={previewMoveId} subjectLabel={subjectLabel} />

          {/* Category Filter Chips */}
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setCategory("all")}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
                category === "all"
                  ? "bg-emerald-500 text-slate-950"
                  : "border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800"
              }`}
            >
              ทั้งหมด (21)
            </button>
            {CAMERA_MOVE_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
                  category === cat.id
                    ? "bg-emerald-500 text-slate-950"
                    : "border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800"
                }`}
              >
                {cat.label} ({cat.count})
              </button>
            ))}
          </div>

          {/* Moves Grid */}
          <div className="grid grid-cols-2 gap-2">
            {visibleMoves.map((move) => {
              const isSelected = previewMoveId === move.id;
              const isRecommended = recommendedMoveId === move.id;

              return (
                <button
                  key={move.id}
                  type="button"
                  onClick={() => setPreviewMoveId(move.id)}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    isSelected
                      ? "border-emerald-400 bg-emerald-500/15 ring-1 ring-emerald-400/50"
                      : "border-slate-800 bg-slate-950/70 hover:border-slate-700 hover:bg-slate-800/70"
                  }`}
                >
                  <div className="flex items-start justify-between gap-1">
                    <span className="text-xs font-bold text-white">{move.name}</span>
                    {isRecommended && (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                        <Sparkles className="h-2.5 w-2.5" /> AI แนะนำ
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-300 leading-snug">{move.thaiName}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sticky Footer Action */}
        <div className="flex items-center gap-2 border-t border-slate-800 bg-slate-950/90 p-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => onSelect(previewMoveId)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            {saving ? "กำลังบันทึกท่ากล้อง..." : "เลือกท่านี้"}
          </button>
        </div>
      </div>
    </div>
  );
}
