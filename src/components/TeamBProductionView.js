"use client";

import { useState } from "react";
import {
  ArrowLeft,
  FolderOpen,
  Film,
  Sparkles,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Upload,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Sliders,
  MapPin,
  Phone,
  ExternalLink,
  RotateCcw,
  Send,
  Clock,
  Mic,
  Lightbulb,
  Images,
} from "lucide-react";
import IQILogo from "@/components/IQILogo";
import CameraMoveSimulator from "@/components/CameraMoveSimulator";
import CameraMovePickerModal from "@/components/CameraMovePickerModal";

function extractDriveFileId(url = "") {
  if (!url) return null;
  const m1 = String(url).match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (m1) return m1[1];
  const m2 = String(url).match(/[?&]id=([a-zA-Z0-9_-]+)/);
  return m2 ? m2[1] : null;
}

const STEPS = [
  { id: 1, label: "1. ถ่าย & อัปโหลดรายช็อต" },
  { id: 2, label: "2. AI ตัดต่อ" },
  { id: 3, label: "3. ตรวจคลิป & ส่งทีม C" },
];

export default function TeamBProductionView({
  item,
  driveUrl,
  videoUrl,
  cleanSpecs,
  images,
  rawCheck,
  busyCode,
  toast,
  onBack,
  onCheckRaw,
  onUpdateStatus,
  onOpenRenderTracker,
  onPropertyUpdated,
  showToast,
}) {
  const [showRefDrawer, setShowRefDrawer] = useState(false);
  const [generatingBoard, setGeneratingBoard] = useState(false);

  const [pickerShot, setPickerShot] = useState(null);
  const [savingMove, setSavingMove] = useState(false);
  const [uploadState, setUploadState] = useState({});

  const plan = item.storyboard_plan || null;
  const shots = Array.isArray(plan?.shots) ? plan.shots : [];
  const uploadedShotsCount = shots.filter((s) => s.status === "uploaded").length;
  const pendingShotsCount = Math.max(0, shots.length - uploadedShotsCount);

  const isSettingUpDrive = item.status === "03_TeamA_Approved" && !driveUrl;
  const isRendering = item.status === "05_Raw_Uploaded";
  const isReviewing = item.status === "07_Review_Video";
  const currentStep = isReviewing ? 3 : isRendering ? 2 : 1;

  const canStartEdit =
    !isSettingUpDrive &&
    !isRendering &&
    (uploadedShotsCount >= 1 || rawCheck.has_files);

  const handleGenerateStoryboard = async () => {
    if (generatingBoard) return;
    setGeneratingBoard(true);
    try {
      const res = await fetch("/api/properties/storyboard/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          property_code: item.property_code,
          preserve_uploads: true,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "สร้าง Storyboard ไม่สำเร็จ");
      }
      if (json.property) {
        onPropertyUpdated(json.property);
      }
      showToast(
        `สร้าง Smart Storyboard สำเร็จ (${json.storyboard_plan?.shots?.length || 0} ช็อต · วิเคราะห์ ${json.images_analyzed || 0} รูป)`
      );
    } catch (err) {
      showToast("สร้าง Storyboard ไม่สำเร็จ: " + err.message);
    } finally {
      setGeneratingBoard(false);
    }
  };

  const handleSaveMove = async (newMoveId) => {
    if (!pickerShot || savingMove) return;
    setSavingMove(true);
    try {
      const res = await fetch("/api/properties/storyboard/shot", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          property_code: item.property_code,
          shot_number: pickerShot.shot_number,
          selected_move: newMoveId,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "บันทึกท่ากล้องไม่สำเร็จ");
      }
      onPropertyUpdated({
        ...item,
        storyboard_plan: json.storyboard_plan,
      });
      setPickerShot(null);
      showToast(`อัปเดตท่ากล้องช็อต ${pickerShot.shot_number} เรียบร้อย`);
    } catch (err) {
      showToast("เปลี่ยนท่ากล้องไม่สำเร็จ: " + err.message);
    } finally {
      setSavingMove(false);
    }
  };

  const uploadViaLegacyServer = (shot, file) => {
    const shotNum = shot.shot_number;
    return new Promise((resolve, reject) => {
      const formData = new FormData();
      formData.append("property_code", item.property_code);
      formData.append("shot_number", String(shotNum));
      formData.append("slot_key", shot.slot_key || `${String(shotNum).padStart(2, "0")}_shot`);
      formData.append("file", file);

      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/properties/upload-shot");

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
          const pct = Math.min(92, Math.round((e.loaded / e.total) * 90));
          setUploadState((prev) => ({
            ...prev,
            [shotNum]: { uploading: true, percent: pct, error: null },
          }));
        }
      };

      xhr.onload = () => {
        try {
          const json = JSON.parse(xhr.responseText || "{}");
          if (xhr.status >= 200 && xhr.status < 300 && json.ok) {
            resolve(json);
          } else {
            reject(new Error(json.error || `HTTP ${xhr.status}`));
          }
        } catch (err) {
          reject(err);
        }
      };

      xhr.onerror = () => reject(new Error("การเชื่อมต่อขัดข้องระหว่างอัปโหลด"));
      xhr.send(formData);
    });
  };

  const uploadDirectToDrive = async (shot, file) => {
    const shotNum = shot.shot_number;
    const slotKey = shot.slot_key || `${String(shotNum).padStart(2, "0")}_shot`;

    const initRes = await fetch("/api/properties/upload-shot/init", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        property_code: item.property_code,
        shot_number: shotNum,
        slot_key: slotKey,
        file_name: file.name,
        mime_type: file.type || "video/mp4",
        file_size: file.size,
      }),
    });
    const initJson = await initRes.json();
    if (!initRes.ok || !initJson.ok || !initJson.upload_url) {
      throw new Error(initJson.error || `Init failed (HTTP ${initRes.status})`);
    }

    const driveMeta = await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", initJson.upload_url);
      xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
          const pct = Math.min(94, Math.max(5, Math.round((e.loaded / e.total) * 92)));
          setUploadState((prev) => ({
            ...prev,
            [shotNum]: { uploading: true, percent: pct, error: null },
          }));
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const parsed = JSON.parse(xhr.responseText || "{}");
            if (!parsed.id) {
              reject(new Error("Google Drive did not return file id"));
            } else {
              resolve(parsed);
            }
          } catch (err) {
            reject(err);
          }
        } else {
          reject(new Error(`Google Drive direct upload failed (HTTP ${xhr.status})`));
        }
      };

      xhr.onerror = () => reject(new Error("Direct Drive upload network/CORS error"));
      xhr.send(file);
    });

    setUploadState((prev) => ({
      ...prev,
      [shotNum]: { uploading: true, percent: 96, error: null },
    }));

    const completeRes = await fetch("/api/properties/upload-shot/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        property_code: item.property_code,
        shot_number: shotNum,
        slot_key: slotKey,
        drive_file_id: driveMeta.id,
        drive_file_name: driveMeta.name || initJson.file_name,
      }),
    });
    const completeJson = await completeRes.json();
    if (!completeRes.ok || !completeJson.ok) {
      throw new Error(completeJson.error || `Complete failed (HTTP ${completeRes.status})`);
    }
    return completeJson;
  };

  const handleUploadShot = async (shot, file) => {
    if (!file) return;

    const shotNum = shot.shot_number;
    setUploadState((prev) => ({
      ...prev,
      [shotNum]: { uploading: true, percent: 3, error: null },
    }));

    try {
      let result;
      try {
        result = await uploadDirectToDrive(shot, file);
      } catch (directErr) {
        if (file.size <= 4 * 1024 * 1024) {
          result = await uploadViaLegacyServer(shot, file);
        } else {
          throw directErr;
        }
      }

      setUploadState((prev) => ({
        ...prev,
        [shotNum]: { uploading: false, percent: 100, error: null },
      }));
      if (result?.storyboard_plan) {
        onPropertyUpdated({
          ...item,
          storyboard_plan: result.storyboard_plan,
        });
      }
      showToast(`อัปโหลดช็อต ${shotNum} (${result?.drive_file_name || file.name}) สำเร็จ!`);
    } catch (err) {
      setUploadState((prev) => ({
        ...prev,
        [shotNum]: { uploading: false, percent: 0, error: err.message },
      }));
      showToast(`อัปโหลดช็อต ${shotNum} ไม่สำเร็จ: ${err.message}`);
    }
  };

  const driveVideoFileId = extractDriveFileId(videoUrl);

  return (
    <div className="mx-auto max-w-xl min-h-screen bg-[#F2F9F1] pb-16">
      {/* Sticky Brand Header */}
      <header className="sticky top-0 z-20 shadow-md">
        <div className="grid h-1.5 grid-cols-3">
          <div className="bg-[#66B966]" />
          <div className="bg-[#4E8C49]" />
          <div className="bg-[#73E66B]" />
        </div>
        <div className="flex items-center justify-between bg-gradient-to-r from-[#4E8C49] via-[#66B966] to-[#4E8C49] px-4 py-3 text-white">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/25"
          >
            <ArrowLeft className="h-4 w-4" /> กลับรายการ
          </button>
          <div className="flex items-center gap-2">
            <IQILogo size={28} />
            <span className="rounded-lg bg-white px-2.5 py-1 font-brand-display text-xs font-bold text-[#4E8C49] shadow-sm">
              {item.property_code}
            </span>
          </div>
        </div>
      </header>

      {toast && (
        <div className="mx-4 mt-3 rounded-xl border border-[#4E8C49]/40 bg-[#E2F3E0] px-4 py-2.5 text-xs font-semibold text-[#1B3A19]">
          {toast}
        </div>
      )}

      <div className="space-y-4 p-4">
        {/* 3-Step Guided Stepper */}
        <div className="rounded-2xl border border-[#66B966]/25 bg-white p-2.5 shadow-sm">
          <div className="grid grid-cols-3 gap-1.5">
            {STEPS.map((step) => {
              const isDone = currentStep > step.id;
              const isActive = currentStep === step.id;
              return (
                <div
                  key={step.id}
                  className={`rounded-xl px-2 py-2 text-center text-[11px] font-bold transition ${
                    isActive
                      ? "bg-[#4E8C49] text-white shadow-sm"
                      : isDone
                      ? "bg-[#73E66B]/30 text-[#1B3A19] border border-[#66B966]/40"
                      : "bg-[#F2F9F1] text-slate-400 border border-[#66B966]/15"
                  }`}
                >
                  {step.label}
                </div>
              );
            })}
          </div>
        </div>

        {/* Compact Top Property Summary + Drive Fallback + Collapsible FB Reference */}
        <div className="rounded-2xl border border-[#66B966]/25 bg-white p-4 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-brand-display text-xl font-bold text-[#1B3A19] leading-snug">
                {item.project_name}
              </h2>
              <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[#4E8C49]">
                <MapPin className="h-3.5 w-3.5 text-[#66B966]" />
                {item.zone || "ไม่ระบุทำเล"} · {item.property_type}
              </p>
            </div>
            <div className="text-right">
              <div className="font-brand-display text-2xl font-bold text-[#4E8C49]">
                ฿{Number(item.price_thb || 0).toLocaleString("th-TH")}
              </div>
              {shots.length > 0 && (
                <span className="text-[11px] font-semibold text-[#66B966]">
                  อัปโหลดแล้ว {uploadedShotsCount}/{shots.length} ช็อต
                </span>
              )}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {driveUrl && (
              <a
                href={driveUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#F7941D] px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#e08312]"
              >
                <FolderOpen className="h-3.5 w-3.5" /> โฟลเดอร์ Drive (สำรอง)
              </a>
            )}
            <button
              type="button"
              onClick={() => setShowRefDrawer((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#66B966]/40 bg-[#F2F9F1] px-3 py-2 text-xs font-bold text-[#1B3A19] hover:bg-[#E2F3E0]"
            >
              <Images className="h-3.5 w-3.5 text-[#4E8C49]" />
              ดูรูปและโพสต์ต้นฉบับจาก Facebook
              {showRefDrawer ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          </div>

          {/* Collapsible Facebook Reference Drawer */}
          {showRefDrawer && (
            <div className="mt-3.5 space-y-3 border-t border-[#66B966]/20 pt-3.5">
              {images.length > 0 ? (
                <div className="flex gap-2 overflow-x-auto pb-1 snap-x">
                  {images.map((src, idx) => (
                    <a
                      key={idx}
                      href={src}
                      target="_blank"
                      rel="noreferrer"
                      className="shrink-0 snap-center overflow-hidden rounded-xl border border-[#66B966]/25 bg-white"
                    >
                      <img
                        src={src}
                        alt={`${item.project_name} ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="h-40 w-52 object-cover"
                        onError={(e) => {
                          e.currentTarget.style.display = "none";
                        }}
                      />
                    </a>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">ไม่มีรูปภาพจากโพสต์ Facebook</p>
              )}

              <div className="flex flex-wrap gap-2 text-xs">
                {item.owner_name && (
                  <span className="rounded-lg bg-[#E2F3E0] px-2.5 py-1 font-medium text-[#1B3A19]">
                    เจ้าของ: {item.owner_name}
                  </span>
                )}
                {item.owner_phone && (
                  <a
                    href={`tel:${item.owner_phone}`}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#4E8C49] px-2.5 py-1 font-bold text-white"
                  >
                    <Phone className="h-3 w-3" /> {item.owner_phone}
                  </a>
                )}
                {item.source_url && (
                  <a
                    href={item.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-[#66B966]/40 bg-[#F2F9F1] px-2.5 py-1 font-bold text-[#4E8C49]"
                  >
                    เปิดโพสต์ FB ต้นฉบับ <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              {cleanSpecs && (
                <div className="rounded-xl bg-[#F2F9F1] p-3 text-xs text-[#1B3A19] whitespace-pre-line">
                  {cleanSpecs}
                </div>
              )}

              {item.raw_post_text && (
                <div className="rounded-xl bg-[#F2F9F1] p-3 text-xs leading-relaxed text-slate-600 whitespace-pre-line">
                  {item.raw_post_text}
                </div>
              )}
            </div>
          )}
        </div>

        {/* STEP 3: IN-APP VIDEO REVIEW & HANDOFF TO TEAM C (07_Review_Video) */}
        {isReviewing && (
          <div className="rounded-2xl border border-[#4E8C49]/35 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Film className="h-5 w-5 text-[#4E8C49]" />
                <div>
                  <h3 className="font-brand-display text-base font-bold text-[#1B3A19]">
                    ตรวจคลิป Rough Cut 9:16
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    เช็กภาพ ซับไตเติล และจังหวะการตัดต่อก่อนส่งต่อทีม C
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-[#73E66B]/30 px-2.5 py-1 font-brand-display text-[11px] font-bold text-[#1B3A19]">
                STEP 3/3
              </span>
            </div>

            {driveVideoFileId ? (
              <div className="mt-4 mx-auto max-w-[280px] overflow-hidden rounded-2xl border-2 border-[#66B966]/40 bg-black shadow-lg">
                <div className="relative aspect-[9/16] w-full">
                  <iframe
                    src={`https://drive.google.com/file/d/${driveVideoFileId}/preview`}
                    className="h-full w-full border-0"
                    allow="autoplay; fullscreen"
                    title={`Preview ${item.property_code}`}
                  />
                </div>
              </div>
            ) : videoUrl ? (
              <div className="mt-4 rounded-xl border border-[#66B966]/30 bg-[#F2F9F1] p-4 text-center text-xs text-[#1B3A19]">
                พร้อมดูคลิปแล้ว กรุณากดปุ่มด้านล่างเพื่อเปิดดูไฟล์วิดีโอ
              </div>
            ) : (
              <div className="mt-4 rounded-xl border border-dashed border-[#66B966]/40 bg-[#F2F9F1] p-6 text-center text-xs text-slate-500">
                ไม่พบลิงก์ไฟล์วิดีโอในระบบ กรุณากดเปิดโฟลเดอร์ Drive เพื่อตรวจสอบ
              </div>
            )}

            {videoUrl && (
              <a
                href={videoUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-[#66B966]/40 bg-[#F2F9F1] py-2.5 text-xs font-bold text-[#4E8C49] hover:bg-[#E2F3E0]"
              >
                <ExternalLink className="h-3.5 w-3.5" /> เปิดดูเต็มจอ / ดาวน์โหลดจาก Google Drive
              </a>
            )}

            <div className="mt-4 space-y-2.5">
              <button
                disabled={busyCode === item.property_code}
                onClick={() =>
                  onUpdateStatus(item, "08_Approved_To_Post", "ส่งต่อทีม C สร้างแคปชันแล้ว")
                }
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#4E8C49] py-3.5 text-sm font-bold text-white shadow-sm hover:bg-[#3f753b] disabled:opacity-50"
              >
                <Send className="h-4 w-4" /> ผ่าน → ส่งต่อทีม C
              </button>

              <button
                disabled={busyCode === item.property_code}
                onClick={() =>
                  onUpdateStatus(
                    item,
                    "04_Ready_To_Shoot",
                    "กลับสู่หน้าถ่ายเพิ่ม (เก็บช็อตที่อัปโหลดแล้วไว้ครบ)"
                  )
                }
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#F7941D]/50 bg-[#F7941D]/10 py-3 text-xs font-bold text-[#b86304] hover:bg-[#F7941D]/20 disabled:opacity-50"
              >
                <RotateCcw className="h-4 w-4" /> ถ่ายเพิ่ม / ให้ AI ตัดใหม่
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: AI RENDERING IN PROGRESS (05_Raw_Uploaded) */}
        {isRendering && (
          <div className="rounded-2xl border border-[#66B966]/35 bg-white p-6 text-center space-y-3 shadow-sm">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#E2F3E0] text-[#4E8C49]">
              <Loader2 className="h-8 w-8 animate-spin" />
            </div>
            <h3 className="font-brand-display text-lg font-bold text-[#1B3A19]">
              STEP 2: AI กำลังตัดต่อคลิป 9:16
            </h3>
            <p className="text-xs leading-relaxed text-slate-600">
              ระบบกำลังเรียงไฟล์ตามลำดับช็อต (01_, 02_, ...) ใส่ซับไตเติลภาษาไทยให้ตรงเสียงพากย์ และอัปโหลดลง{" "}
              <span className="font-mono font-bold text-[#4E8C49]">02_Final_Video</span>
            </p>
            <button
              onClick={() => onOpenRenderTracker(item)}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#4E8C49] px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#3f753b]"
            >
              <Clock className="h-4 w-4" /> ดูตัวนับถอยหลัง & รอตรวจคลิป
            </button>
          </div>
        )}

        {/* STEP 1: SMART STORYBOARD & SHOT-BY-SHOT UPLOAD */}
        {!isReviewing && !isRendering && (
          <>
            {isSettingUpDrive ? (
              <div className="rounded-2xl border border-[#F7941D]/40 bg-amber-50 p-5 text-center space-y-2">
                <Loader2 className="mx-auto h-7 w-7 animate-spin text-[#F7941D]" />
                <p className="text-xs font-bold text-amber-900">
                  กำลังสร้างโฟลเดอร์ Drive และให้ Gemini วิเคราะห์รูปสร้าง Storyboard...
                </p>
                <p className="text-[11px] text-amber-700">ห้ามกดซ้ำ ระบบจะอัปเดตให้อัตโนมัติ</p>
              </div>
            ) : (
              <>
                {plan ? (
                  <div className="space-y-3">
                    {plan.hook_summary && (
                      <div className="rounded-2xl border border-[#66B966]/40 bg-gradient-to-br from-[#E2F3E0] to-white p-3.5 shadow-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-brand-display text-sm font-bold text-[#4E8C49]">
                            <Sparkles className="h-4 w-4 text-[#66B966]" /> AI HOOK 2–3 วินาทีแรก
                          </span>
                          <button
                            type="button"
                            disabled={generatingBoard}
                            onClick={handleGenerateStoryboard}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#66B966]/40 bg-white px-2.5 py-1 text-[10px] font-bold text-[#1B3A19] hover:bg-[#F2F9F1] disabled:opacity-50"
                          >
                            <RefreshCw className={`h-3 w-3 text-[#4E8C49] ${generatingBoard ? "animate-spin" : ""}`} />
                            {generatingBoard ? "กำลังวิเคราะห์..." : "ให้ AI สร้างใหม่"}
                          </button>
                        </div>
                        <p className="mt-1.5 text-xs font-medium leading-relaxed text-[#1B3A19]">
                          {plan.hook_summary}
                        </p>
                      </div>
                    )}

                    {Array.isArray(plan.ai_warnings) && plan.ai_warnings.length > 0 && (
                      <div className="rounded-2xl border border-[#F7941D]/45 bg-amber-50 p-3.5">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                          <AlertTriangle className="h-4 w-4 text-[#F7941D]" /> ข้อควรระวังก่อนถ่าย (AI ตรวจจากรูป + PDPA)
                        </div>
                        <ul className="mt-2 space-y-1 text-xs text-amber-950/90 list-disc pl-4">
                          {plan.ai_warnings.map((w, idx) => (
                            <li key={idx}>{w}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-[#66B966]/60 bg-white p-5 text-center space-y-3 shadow-sm">
                    <Sparkles className="mx-auto h-7 w-7 text-[#4E8C49]" />
                    <div>
                      <h3 className="font-brand-display text-base font-bold text-[#1B3A19]">
                        ยังไม่มี Smart Storyboard สำหรับรายการนี้
                      </h3>
                      <p className="mt-1 text-xs text-slate-600">
                        ให้ Gemini วิเคราะห์รูปจริงจากโพสต์ Facebook เพื่อสร้าง Shot List 5–8 ช็อตพร้อมตัวจำลองท่ากล้อง 21 ท่า
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={generatingBoard}
                      onClick={handleGenerateStoryboard}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#4E8C49] px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#3f753b] disabled:opacity-50"
                    >
                      {generatingBoard ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" /> กำลังวิเคราะห์รูปและสร้าง Storyboard...
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-4 w-4" /> สร้าง Smart Storyboard ด้วย AI
                        </>
                      )}
                    </button>
                  </div>
                )}

                {/* Upload Progress Bar */}
                {shots.length > 0 && (
                  <div className="rounded-2xl border border-[#66B966]/25 bg-white p-3.5 shadow-sm">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#1B3A19]">
                        ความคืบหน้าการอัปโหลดรายช็อต
                      </span>
                      <span className="font-brand-display text-sm font-bold text-[#4E8C49]">
                        อัปโหลดแล้ว {uploadedShotsCount}/{shots.length} ช็อต
                      </span>
                    </div>
                    <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-[#E2F3E0]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#4E8C49] via-[#66B966] to-[#73E66B] transition-all duration-300"
                        style={{
                          width: `${Math.round((uploadedShotsCount / shots.length) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Shot-by-Shot Storyboard Cards */}
                <div className="space-y-4">
                  {shots.map((shot) => {
                    const st = uploadState[shot.shot_number] || {
                      uploading: false,
                      percent: 0,
                      error: null,
                    };
                    const isUploaded = shot.status === "uploaded";

                    return (
                      <div
                        key={shot.shot_number}
                        className={`rounded-2xl border bg-white p-4 space-y-3 shadow-sm transition ${
                          isUploaded ? "border-[#4E8C49] ring-1 ring-[#73E66B]/50" : "border-[#66B966]/25"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="rounded-md bg-[#4E8C49] px-2 py-0.5 font-brand-display text-[11px] font-bold text-white">
                                ช็อต {shot.shot_number}/{shots.length}
                              </span>
                              <span className="rounded-md bg-[#E2F3E0] px-2 py-0.5 font-brand-display text-[11px] font-bold text-[#1B3A19]">
                                {shot.duration_sec}s
                              </span>
                              <span className="rounded-md bg-[#F2F9F1] px-2 py-0.5 text-[10px] font-mono text-slate-500">
                                {shot.slot_key}
                              </span>
                            </div>
                            <h3 className="mt-1.5 font-brand-display text-base font-bold text-[#1B3A19]">
                              {shot.title}
                            </h3>
                          </div>

                          {isUploaded ? (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#73E66B]/30 px-2.5 py-1 text-[10px] font-bold text-[#1B3A19] border border-[#4E8C49]/35">
                              <CheckCircle2 className="h-3 w-3 text-[#4E8C49]" /> อัปโหลดแล้ว
                            </span>
                          ) : (
                            <span className="inline-flex shrink-0 items-center rounded-full bg-[#F2F9F1] px-2.5 py-1 text-[10px] font-semibold text-slate-500 border border-[#66B966]/25">
                              รอถ่าย/อัปโหลด
                            </span>
                          )}
                        </div>

                        {shot.voiceover_line && (
                          <div className="rounded-xl border border-[#66B966]/25 bg-[#F2F9F1] p-3">
                            <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#4E8C49]">
                              <Mic className="h-3 w-3" /> บทพูด / ซับไตเติลช็อตนี้
                            </div>
                            <p className="mt-1 text-xs font-medium leading-relaxed text-[#1B3A19]">
                              “{shot.voiceover_line}”
                            </p>
                          </div>
                        )}

                        <div className="space-y-1.5 text-xs">
                          {shot.shooting_tip && (
                            <div className="flex items-start gap-1.5 text-slate-700">
                              <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4E8C49]" />
                              <span>{shot.shooting_tip}</span>
                            </div>
                          )}
                          {shot.warning_tip && (
                            <div className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-amber-900 border border-[#F7941D]/35">
                              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F7941D]" />
                              <span>{shot.warning_tip}</span>
                            </div>
                          )}
                        </div>

                        <CameraMoveSimulator
                          moveId={shot.selected_move || shot.recommended_move || "push"}
                          subjectLabel={shot.subject_label || shot.title}
                          compact
                        />

                        {st.uploading && (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px] font-semibold text-[#4E8C49]">
                              <span className="inline-flex items-center gap-1">
                                <Loader2 className="h-3 w-3 animate-spin" /> กำลังอัปโหลดขึ้น Google Drive...
                              </span>
                              <span className="font-brand-display">{st.percent}%</span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2F3E0]">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-[#4E8C49] to-[#73E66B] transition-all duration-200"
                                style={{ width: `${st.percent}%` }}
                              />
                            </div>
                          </div>
                        )}

                        {st.error && (
                          <p className="text-[11px] font-medium text-rose-600">อัปโหลดผิดพลาด: {st.error}</p>
                        )}

                        {isUploaded && shot.drive_file_name && !st.uploading && (
                          <div className="flex items-center gap-1.5 rounded-lg bg-[#E2F3E0] px-2.5 py-1.5 text-[11px] font-medium text-[#1B3A19] border border-[#66B966]/35">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#4E8C49]" />
                            <span className="truncate font-mono">{shot.drive_file_name}</span>
                          </div>
                        )}

                        <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                          <button
                            type="button"
                            onClick={() => setPickerShot(shot)}
                            className="flex items-center justify-center gap-1.5 rounded-xl border border-[#66B966]/45 bg-[#F2F9F1] py-2.5 text-xs font-bold text-[#1B3A19] hover:bg-[#E2F3E0]"
                          >
                            <Sliders className="h-3.5 w-3.5 text-[#4E8C49]" /> เปลี่ยนท่ากล้อง (21 ท่า)
                          </button>

                          <label
                            className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold transition shadow-sm ${
                              st.uploading
                                ? "bg-slate-200 text-slate-500 pointer-events-none"
                                : isUploaded
                                ? "border border-[#4E8C49] bg-[#E2F3E0] text-[#1B3A19] hover:bg-[#73E66B]/30"
                                : "bg-[#66B966] text-white hover:bg-[#4E8C49]"
                            }`}
                          >
                            <Upload className="h-3.5 w-3.5" />
                            {st.uploading
                              ? `กำลังอัปโหลด ${st.percent}%`
                              : isUploaded
                              ? "อัปโหลดเปลี่ยนไฟล์ช็อตนี้"
                              : "ถ่าย / อัปโหลดคลิปช็อตนี้"}
                            <input
                              type="file"
                              accept="video/*,image/*"
                              className="hidden"
                              disabled={st.uploading}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) handleUploadShot(shot, file);
                                e.target.value = "";
                              }}
                            />
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Bottom Action Card */}
                <div className="rounded-2xl border border-[#66B966]/25 bg-white p-4 space-y-3 shadow-sm">
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[#66B966]/25 bg-[#F2F9F1] px-3 py-2 text-[11px] text-[#1B3A19]">
                    <span>
                      {rawCheck.loading
                        ? "กำลังเช็กไฟล์ใน 01_Raw_Clips..."
                        : rawCheck.has_files
                        ? `พบไฟล์ใน Drive แล้ว (${rawCheck.count} ไฟล์)`
                        : "อัปโหลดเองผ่านแอป Drive? กดเช็กไฟล์ได้ที่นี่"}
                    </span>
                    <button
                      type="button"
                      disabled={rawCheck.loading}
                      onClick={() => onCheckRaw(item.property_code)}
                      className="inline-flex shrink-0 items-center gap-1 font-bold text-[#4E8C49] hover:underline"
                    >
                      <RefreshCw className={`h-3 w-3 ${rawCheck.loading ? "animate-spin" : ""}`} />
                      เช็กไฟล์ใน Drive
                    </button>
                  </div>

                  {!canStartEdit ? (
                    <div className="rounded-xl border border-[#F7941D]/40 bg-amber-50 p-3 text-center text-xs text-amber-900">
                      กรุณาอัปโหลดคลิปหรือรูปอย่างน้อย <b>1 ช็อต</b> ด้านบน (หรืออัปโหลดลง{" "}
                      <b>01_Raw_Clips</b>) ปุ่มส่ง AI ตัดต่อจึงจะเปิดให้กดครับ
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {shots.length > 0 && pendingShotsCount > 0 && (
                        <div className="rounded-xl border border-[#F7941D]/40 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                          ⚠️ ยังมี <b>{pendingShotsCount} ช็อต</b> ที่ยังไม่ได้อัปโหลด (อัปโหลดแล้ว{" "}
                          {uploadedShotsCount}/{shots.length}) — คุณสามารถส่ง AI ตัดต่อเฉพาะช็อตที่อัปโหลดแล้วได้ทันที
                        </div>
                      )}

                      <button
                        disabled={busyCode === item.property_code}
                        onClick={() =>
                          onUpdateStatus(item, "05_Raw_Uploaded", "ส่ง AI ตัดต่อ Rough Cut 9:16")
                        }
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#4E8C49] py-3.5 text-sm font-bold text-white shadow-md hover:bg-[#3f753b] disabled:opacity-50"
                      >
                        <Film className="h-4 w-4" /> ยืนยันอัปโหลดครบ → ส่ง AI ตัดต่อ
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </div>

      {/* 21 Camera Move Picker Modal */}
      <CameraMovePickerModal
        open={Boolean(pickerShot)}
        onClose={() => setPickerShot(null)}
        currentMoveId={pickerShot?.selected_move || pickerShot?.recommended_move || "push"}
        recommendedMoveId={pickerShot?.recommended_move || "push"}
        subjectLabel={pickerShot?.subject_label || pickerShot?.title || "เป้าหมายที่ถ่าย"}
        shotTitle={
          pickerShot ? `ช็อต ${pickerShot.shot_number}: ${pickerShot.title}` : ""
        }
        saving={savingMove}
        onSelect={handleSaveMove}
      />
    </div>
  );
}
