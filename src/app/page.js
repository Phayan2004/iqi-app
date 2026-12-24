"use client";

import { useEffect, useState } from "react";
import {
  Bell,
  BellRing,
  CheckCircle2,
  XCircle,
  ExternalLink,
  RefreshCw,
  Building2,
  Video,
  Share2,
  FolderOpen,
  Film,
  FileText,
  Loader2,
  ArrowLeft,
  Clock,
  ChevronRight,
  Phone,
  MapPin,
} from "lucide-react";

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function parseCardLinks(specs = "") {
  const driveMatches = specs.match(/https:\/\/drive\.google\.com\/drive\/folders\/[^\s]+/g) || [];
  const videoMatches = specs.match(/https:\/\/drive\.google\.com\/file\/d\/[^\s]+/g) || [];
  const driveUrl = driveMatches.length > 0 ? driveMatches[driveMatches.length - 1] : null;
  const videoUrl = videoMatches.length > 0 ? videoMatches[videoMatches.length - 1] : null;

  const cleanSpecs = specs
    .replace(/📁\s*Drive:\s*https:\/\/drive\.google\.com\/[^\s]+/g, "")
    .replace(/🎬\s*คลิป\s*9:16:\s*https:\/\/drive\.google\.com\/[^\s]+/g, "")
    .replace(/https:\/\/drive\.google\.com\/[^\s]+/g, "")
    .trim();

  return { driveUrl, videoUrl, cleanSpecs };
}

function getImages(item) {
  if (!item?.image_urls) return [];
  if (Array.isArray(item.image_urls)) return item.image_urls.filter(Boolean);
  try {
    const parsed = JSON.parse(item.image_urls);
    return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
  } catch {
    return [];
  }
}

const TABS = [
  { id: "team_a", label: "ทีม A คัดทรัพย์", icon: Building2, statuses: ["01_New_Lead"] },
  { id: "team_b", label: "ทีม B ถ่ายทำ", icon: Video, statuses: ["03_TeamA_Approved", "04_Ready_To_Shoot", "05_Raw_Uploaded"] },
  { id: "team_c", label: "ทีม C โพสต์ขาย", icon: Share2, statuses: ["07_Review_Video", "08_Approved_To_Post", "09_Published"] },
];

export default function IQIApp() {
  const [activeTab, setActiveTab] = useState("team_a");
  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pushReady, setPushReady] = useState(false);
  const [toast, setToast] = useState("");
  const [busyCode, setBusyCode] = useState(null);

  const [selectedCode, setSelectedCode] = useState(null);
  const [rawCheck, setRawCheck] = useState({ loading: false, has_files: false, count: 0 });

  const [activeJob, setActiveJob] = useState(null);
  const [countdown, setCountdown] = useState(0);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  };

  const checkRawFiles = async (code) => {
    if (!code) return;
    setRawCheck({ loading: true, has_files: false, count: 0 });
    try {
      const res = await fetch("/api/properties/check-raw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ property_code: code }),
      });
      const json = await res.json();
      setRawCheck({ loading: false, has_files: !!json.has_files, count: json.count || 0 });
    } catch {
      setRawCheck({ loading: false, has_files: false, count: 0 });
    }
  };

  const loadProperties = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch("/api/properties", { cache: "no-store" });
      const json = await res.json();
      const list = json.properties || [];
      setProperties(list);
      return list;
    } catch {
      if (!silent) showToast("ไม่สามารถโหลดข้อมูลทรัพย์ได้");
      return [];
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadProperties();
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      setPushReady(true);
    }
  }, []);

  useEffect(() => {
    const item = selectedCode ? properties.find((p) => p.property_code === selectedCode) : null;
    if (item && item.status === "04_Ready_To_Shoot") {
      checkRawFiles(item.property_code);
    }
  }, [selectedCode]);

  useEffect(() => {
    if (!activeJob || activeJob.done) return;

    const timer = setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    const poller = setInterval(async () => {
      const list = await loadProperties(true);
      const updated = list.find((p) => p.property_code === activeJob.property_code);
      if (!updated) return;

      const { driveUrl, videoUrl } = parseCardLinks(updated.specs_summary || "");
      const isFinished =
        (activeJob.type === "setup_drive" && (updated.status === "04_Ready_To_Shoot" || !!driveUrl)) ||
        (activeJob.type === "render_video" && (updated.status === "07_Review_Video" || !!videoUrl));

      if (isFinished) {
        setActiveJob((prev) =>
          prev ? { ...prev, done: true, item: updated, driveUrl, videoUrl } : null
        );
      }
    }, 4000);

    return () => {
      clearInterval(timer);
      clearInterval(poller);
    };
  }, [activeJob]);

  const enableNotifications = async () => {
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        showToast("บน iPhone กรุณากด แชร์ → เพิ่มไปยังหน้าจอโฮม ก่อนเปิดแจ้งเตือนครับ");
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        showToast("กรุณากดอนุญาต (Allow) เพื่อรับแจ้งเตือนจาก IQI");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!vapidKey) {
        showToast("ยังไม่ได้ตั้งค่า NEXT_PUBLIC_VAPID_PUBLIC_KEY บน Vercel");
        return;
      }
      const subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      });

      const res = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subscription,
          role: activeTab,
          device_label: navigator.userAgent.slice(0, 50),
        }),
      });
      if (!res.ok) throw new Error("Subscribe failed");
      setPushReady(true);
      showToast(`เปิดรับแจ้งเตือนสำหรับ ${TABS.find((t) => t.id === activeTab)?.label} สำเร็จ!`);
    } catch (err) {
      showToast("เปิดแจ้งเตือนไม่สำเร็จ: " + err.message);
    }
  };

  const updateStatus = async (item, status, label) => {
    if (busyCode === item.property_code) return;
    setBusyCode(item.property_code);
    try {
      const res = await fetch("/api/properties/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ property_code: item.property_code, status }),
      });
      if (!res.ok) throw new Error("Update failed");

      if (status === "03_TeamA_Approved") {
        setSelectedCode(null);
        setCountdown(20);
        setActiveJob({
          type: "setup_drive",
          property_code: item.property_code,
          item,
          title: "กำลังสร้างโฟลเดอร์ Drive และสคริปต์ถ่ายทำ",
          subtitle: "ระบบกำลังสร้างโฟลเดอร์ 01_Raw_Clips / 02_Final_Video และให้ Gemini เขียน Shot List",
          totalSeconds: 20,
          targetTab: "team_b",
          done: false,
        });
      } else if (status === "05_Raw_Uploaded") {
        setSelectedCode(null);
        setCountdown(60);
        setActiveJob({
          type: "render_video",
          property_code: item.property_code,
          item,
          title: "AI กำลังตัดต่อคลิป Rough Cut 9:16",
          subtitle: "ระบบกำลังดึงไฟล์จาก 01_Raw_Clips ไปเรนเดอร์ผ่าน Shotstack และเซฟลง 02_Final_Video",
          totalSeconds: 60,
          targetTab: "team_c",
          done: false,
        });
      } else {
        showToast(`อัปเดต ${item.property_code} → ${label} เรียบร้อย`);
      }

      loadProperties(true);
    } catch {
      showToast("อัปเดตสถานะไม่สำเร็จ");
    } finally {
      setBusyCode(null);
    }
  };

  if (activeJob) {
    const progress = activeJob.done
      ? 100
      : Math.min(95, Math.round(((activeJob.totalSeconds - countdown) / activeJob.totalSeconds) * 100));

    return (
      <div className="mx-auto max-w-xl min-h-screen bg-slate-950 p-4">
        <button
          onClick={() => {
            setActiveTab(activeJob.targetTab);
            setActiveJob(null);
            loadProperties();
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
        >
          <ArrowLeft className="h-4 w-4" /> กลับไปหน้าหลัก
        </button>

        <div className="mt-6 rounded-3xl border border-slate-800 bg-slate-900 p-6 text-center shadow-lg">
          <span className="inline-block rounded-md bg-slate-800 px-2.5 py-1 text-xs font-mono text-emerald-400">
            {activeJob.property_code}
          </span>
          <h2 className="mt-2 text-xl font-bold text-white">{activeJob.item.project_name}</h2>
          <p className="mt-1 text-xs text-slate-400">
            {activeJob.item.zone || "ไม่ระบุทำเล"} · ฿{Number(activeJob.item.price_thb || 0).toLocaleString("th-TH")}
          </p>

          <div className="my-8 flex flex-col items-center">
            {activeJob.done ? (
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
                <CheckCircle2 className="h-12 w-12" />
              </div>
            ) : (
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-sky-500/15 text-sky-400">
                <Loader2 className="h-11 w-11 animate-spin" />
              </div>
            )}

            <h3 className="mt-5 text-base font-bold text-white">
              {activeJob.done ? "ดำเนินการเสร็จเรียบร้อยแล้ว!" : activeJob.title}
            </h3>
            <p className="mt-2 max-w-sm text-xs leading-relaxed text-slate-400">
              {activeJob.done
                ? "ระบบบันทึกข้อมูลและลิงก์ทั้งหมดเรียบร้อย พร้อมทำงานต่อได้เลย"
                : activeJob.subtitle}
            </p>

            {!activeJob.done && (
              <div className="mt-5 w-full max-w-xs">
                <div className="mb-2 flex items-center justify-between text-xs text-slate-300">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-sky-400" />
                    {countdown > 0 ? `รอประมาณ ${countdown} วินาที` : "ใกล้เสร็จแล้ว กำลังรอไฟล์ตอบกลับ..."}
                  </span>
                  <span className="font-mono text-sky-300">{progress}%</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-sky-500 transition-all duration-500"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="mt-3 text-[11px] text-amber-300">
                  ไม่ต้องกดซ้ำ ระบบเช็กสถานะให้อัตโนมัติทุก 4 วินาที
                </p>
              </div>
            )}
          </div>

          {activeJob.done && (
            <div className="space-y-2.5">
              {activeJob.driveUrl && (
                <a
                  href={activeJob.driveUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 py-3 text-sm font-bold text-slate-950 hover:bg-amber-300"
                >
                  <FolderOpen className="h-4 w-4" /> เปิดโฟลเดอร์ Google Drive
                </a>
              )}
              {activeJob.videoUrl && (
                <a
                  href={activeJob.videoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-500 py-3 text-sm font-bold text-white hover:bg-violet-400"
                >
                  <Film className="h-4 w-4" /> เปิดดูคลิป 9:16 ที่ตัดเสร็จแล้ว
                </a>
              )}
              <button
                onClick={() => {
                  const code = activeJob.property_code;
                  setActiveTab(activeJob.targetTab);
                  setActiveJob(null);
                  setSelectedCode(code);
                  loadProperties();
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400"
              >
                เปิดหน้ารายละเอียดบ้านหลังนี้
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const selectedItem = selectedCode ? properties.find((p) => p.property_code === selectedCode) : null;
  if (selectedItem) {
    const { driveUrl, videoUrl, cleanSpecs } = parseCardLinks(selectedItem.specs_summary || "");
    const images = getImages(selectedItem);
    const isSettingUpDrive = selectedItem.status === "03_TeamA_Approved" && !driveUrl;
    const isRenderingVideo = selectedItem.status === "05_Raw_Uploaded";

    return (
      <div className="mx-auto max-w-xl min-h-screen bg-slate-950 pb-12">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-800 bg-slate-950/90 px-4 py-3 backdrop-blur">
          <button
            onClick={() => setSelectedCode(null)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" /> กลับรายการ
          </button>
          <span className="rounded-md bg-slate-800 px-2.5 py-1 text-xs font-mono text-emerald-400">
            {selectedItem.property_code}
          </span>
        </header>

        <div className="space-y-4 p-4">
          {images.length > 0 ? (
            <div className="flex gap-2.5 overflow-x-auto pb-2 snap-x">
              {images.map((src, idx) => (
                <a
                  key={idx}
                  href={src}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 snap-center overflow-hidden rounded-2xl border border-slate-800 bg-slate-900"
                >
                  <img
                    src={src}
                    alt={`${selectedItem.project_name} ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="h-56 w-72 object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                </a>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 p-5 text-center text-xs text-slate-400">
              ยังไม่มีรูปจากโพสต์ Facebook สำหรับรายการนี้
              {selectedItem.source_url && (
                <div className="mt-2">
                  <a
                    href={selectedItem.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-blue-400 underline"
                  >
                    เปิดดูรูปในโพสต์ Facebook ต้นฉบับ <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}
            </div>
          )}

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-white">{selectedItem.project_name}</h2>
                <p className="mt-1 inline-flex items-center gap-1 text-xs text-slate-400">
                  <MapPin className="h-3.5 w-3.5 text-emerald-400" />
                  {selectedItem.zone || "ไม่ระบุทำเล"} · {selectedItem.property_type}
                </p>
              </div>
              <div className="text-right">
                <div className="text-lg font-extrabold text-emerald-400">
                  ฿{Number(selectedItem.price_thb || 0).toLocaleString("th-TH")}
                </div>
                {selectedItem.ai_score > 0 && (
                  <span className="text-[11px] text-amber-300">AI Score {selectedItem.ai_score}/100</span>
                )}
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              {selectedItem.owner_name && (
                <span className="rounded-lg bg-slate-800 px-2.5 py-1 text-slate-200">
                  ผู้โพสต์: {selectedItem.owner_name}
                </span>
              )}
              {selectedItem.owner_phone && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-emerald-300">
                  <Phone className="h-3 w-3" /> {selectedItem.owner_phone}
                </span>
              )}
              {selectedItem.source_url && (
                <a
                  href={selectedItem.source_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-500/20 px-2.5 py-1 font-medium text-blue-300 hover:bg-blue-500/30"
                >
                  เปิดโพสต์ FB ต้นฉบับ <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>

            {cleanSpecs && (
              <div className="mt-3 border-t border-slate-800 pt-3">
                <p className="text-[11px] font-semibold text-slate-400">สรุปสเปกทรัพย์</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-200 whitespace-pre-line">{cleanSpecs}</p>
              </div>
            )}

            {selectedItem.raw_post_text && (
              <div className="mt-3 border-t border-slate-800 pt-3">
                <p className="text-[11px] font-semibold text-slate-400">ข้อความเต็มจากโพสต์ Facebook</p>
                <p className="mt-1 rounded-xl bg-slate-950/70 p-3 text-xs leading-relaxed text-slate-300 whitespace-pre-line">
                  {selectedItem.raw_post_text}
                </p>
              </div>
            )}
          </div>

          {(driveUrl || videoUrl) && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {driveUrl && (
                <a
                  href={driveUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-center gap-2 rounded-xl bg-amber-400 py-3 text-xs font-bold text-slate-950 hover:bg-amber-300"
                >
                  <FolderOpen className="h-4 w-4" /> เปิดโฟลเดอร์ Google Drive
                </a>
              )}
              {videoUrl && (
                <a
                  href={videoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-center gap-2 rounded-xl bg-violet-500 py-3 text-xs font-bold text-white hover:bg-violet-400"
                >
                  <Film className="h-4 w-4" /> เปิดดูคลิป 9:16
                </a>
              )}
            </div>
          )}

          {selectedItem.ai_score_reason && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                <FileText className="h-4 w-4" /> Shot List / สคริปต์ / แคปชัน
              </div>
              <div className="mt-2.5 rounded-xl bg-slate-950/80 p-3.5 text-xs leading-relaxed text-slate-200 whitespace-pre-line">
                {selectedItem.ai_score_reason}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
            {selectedItem.status === "01_New_Lead" && (
              <div className="flex gap-2">
                <button
                  disabled={busyCode === selectedItem.property_code}
                  onClick={() => updateStatus(selectedItem, "03_TeamA_Approved", "อนุมัติส่งทีม B")}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-3 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" /> อนุมัติ (ส่งทีม B)
                </button>
                <button
                  disabled={busyCode === selectedItem.property_code}
                  onClick={() => updateStatus(selectedItem, "02_TeamA_Rejected", "ตัดทิ้ง")}
                  className="flex items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-xs font-semibold text-rose-300 hover:bg-slate-700 disabled:opacity-50"
                >
                  <XCircle className="h-4 w-4" /> ตัดทิ้ง
                </button>
              </div>
            )}

            {["03_TeamA_Approved", "04_Ready_To_Shoot", "05_Raw_Uploaded"].includes(selectedItem.status) && (
              isSettingUpDrive ? (
                <button
                  disabled
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/15 py-3 text-xs font-semibold text-amber-300 cursor-not-allowed"
                >
                  <Loader2 className="h-4 w-4 animate-spin" /> กำลังสร้างโฟลเดอร์ Drive... (ห้ามกดซ้ำ)
                </button>
              ) : isRenderingVideo ? (
                <button
                  onClick={() => {
                    setCountdown(45);
                    setActiveJob({
                      type: "render_video",
                      property_code: selectedItem.property_code,
                      item: selectedItem,
                      title: "AI กำลังตัดต่อคลิป Rough Cut 9:16",
                      subtitle: "ระบบกำลังเรนเดอร์คลิปในพื้นหลัง รอที่หน้านี้ได้เลย",
                      totalSeconds: 60,
                      targetTab: "team_c",
                      done: false,
                    });
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/15 py-3 text-xs font-semibold text-sky-300 hover:bg-sky-500/25"
                >
                  <Loader2 className="h-4 w-4 animate-spin" /> AI กำลังตัดต่อคลิป... (กดดูตัวนับถอยหลัง)
                </button>
              ) : rawCheck.loading ? (
                <div className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 py-3 text-xs text-slate-300">
                  <Loader2 className="h-4 w-4 animate-spin" /> กำลังตรวจสอบไฟล์ในโฟลเดอร์ 01_Raw_Clips...
                </div>
              ) : !rawCheck.has_files ? (
                <div className="space-y-2.5 text-center">
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                    ยังไม่มีรูปหรือคลิปในโฟลเดอร์ <b>01_Raw_Clips</b> กรุณาอัปโหลดไฟล์ลง Google Drive ก่อน ปุ่มส่งตัดต่อจึงจะเปิดให้กดครับ
                  </div>
                  <button
                    onClick={() => checkRawFiles(selectedItem.property_code)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> ตรวจสอบไฟล์ใน Drive อีกครั้ง
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                    <span>พบไฟล์พร้อมตัดต่อใน 01_Raw_Clips แล้ว ({rawCheck.count} ไฟล์)</span>
                    <button onClick={() => checkRawFiles(selectedItem.property_code)} className="underline">
                      เช็กใหม่
                    </button>
                  </div>
                  <button
                    disabled={busyCode === selectedItem.property_code}
                    onClick={() => updateStatus(selectedItem, "05_Raw_Uploaded", "ส่ง AI ตัดต่อแล้ว")}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-500 py-3 text-sm font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                  >
                    ยืนยันอัปโหลดคลิปดิบ → ส่ง AI ตัดต่อ
                  </button>
                </div>
              )
            )}

            {["07_Review_Video", "08_Approved_To_Post", "09_Published"].includes(selectedItem.status) && (
              <button
                disabled={busyCode === selectedItem.property_code || selectedItem.status === "09_Published"}
                onClick={() => updateStatus(selectedItem, "09_Published", "โพสต์สำเร็จ")}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-violet-500 py-3 text-sm font-bold text-white hover:bg-violet-400 disabled:opacity-50"
              >
                {selectedItem.status === "09_Published" ? "โพสต์เรียบร้อยแล้ว ✓" : "ยืนยันโพสต์ลงทุกช่องทางแล้ว"}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const currentTab = TABS.find((t) => t.id === activeTab);
  const filtered = properties.filter((p) => currentTab.statuses.includes(p.status));

  return (
    <div className="mx-auto max-w-xl min-h-screen pb-24">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-800 bg-slate-950/90 px-4 py-3 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500 font-black text-slate-950 shadow">
            IQI
          </div>
          <div>
            <h1 className="text-base font-bold leading-tight text-white">IQI AI Hub</h1>
            <p className="text-xs text-slate-400">Real Estate Pipeline</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => loadProperties()}
            className="rounded-lg border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:bg-slate-800"
            title="รีเฟรช"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button
            onClick={enableNotifications}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
              pushReady
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                : "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
            }`}
          >
            {pushReady ? <BellRing className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
            {pushReady ? "แจ้งเตือนเปิดอยู่" : "เปิดแจ้งเตือน"}
          </button>
        </div>
      </header>

      {toast && (
        <div className="mx-4 mt-3 rounded-xl border border-emerald-500/40 bg-emerald-950/80 px-4 py-2.5 text-sm text-emerald-200">
          {toast}
        </div>
      )}

      <main className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-300">
            {currentTab.label} ({filtered.length} รายการ)
          </h2>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
            กำลังโหลดข้อมูลจากฐานข้อมูล IQI...
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-8 text-center">
            <p className="text-sm font-medium text-slate-300">ยังไม่มีรายการในคิว {currentTab.label}</p>
            <p className="mt-1 text-xs text-slate-500">
              เมื่อมีทรัพย์เข้าขั้นตอนของทีมนี้ ระบบจะเด้งแจ้งเตือนและขึ้นมาที่นี่ทันที
            </p>
          </div>
        ) : (
          filtered.map((item) => {
            const { cleanSpecs } = parseCardLinks(item.specs_summary || "");
            const images = getImages(item);
            const coverImg = images[0] || null;

            return (
              <div
                key={item.property_code}
                onClick={() => setSelectedCode(item.property_code)}
                className="cursor-pointer overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-sm transition hover:border-slate-700"
              >
                {coverImg && (
                  <img
                    src={coverImg}
                    alt={item.project_name}
                    referrerPolicy="no-referrer"
                    className="h-44 w-full object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                )}

                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="inline-block rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-mono text-emerald-400">
                        {item.property_code}
                      </span>
                      <h3 className="mt-1 text-base font-bold text-white">{item.project_name}</h3>
                      <p className="text-xs text-slate-400">{item.zone || "ไม่ระบุทำเล"} · {item.property_type}</p>
                    </div>
                    <div className="text-right">
                      <div className="text-base font-extrabold text-emerald-400">
                        ฿{Number(item.price_thb || 0).toLocaleString("th-TH")}
                      </div>
                      {images.length > 0 && (
                        <span className="text-[11px] text-slate-400">{images.length} รูปภาพ</span>
                      )}
                    </div>
                  </div>

                  {cleanSpecs && (
                    <p className="mt-2 line-clamp-2 text-xs text-slate-300">{cleanSpecs}</p>
                  )}

                  <div className="mt-4 flex gap-2" onClick={(e) => e.stopPropagation()}>
                    {activeTab === "team_a" ? (
                      <>
                        <button
                          disabled={busyCode === item.property_code}
                          onClick={() => updateStatus(item, "03_TeamA_Approved", "อนุมัติส่งทีม B")}
                          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-4 w-4" /> อนุมัติ (ส่งทีม B)
                        </button>
                        <button
                          onClick={() => setSelectedCode(item.property_code)}
                          className="flex items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                        >
                          ดูข้อมูล
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => setSelectedCode(item.property_code)}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-800 py-2.5 text-xs font-bold text-emerald-300 border border-slate-700 hover:bg-slate-700"
                      >
                        เปิดดูรายละเอียด / โฟลเดอร์ / สคริปต์ <ChevronRight className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </main>

      <nav className="fixed bottom-0 left-0 right-0 z-20 border-t border-slate-800 bg-slate-950/95 backdrop-blur">
        <div className="mx-auto grid max-w-xl grid-cols-3">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center gap-1 py-3 text-[11px] font-semibold transition ${
                  active ? "text-emerald-400" : "text-slate-500 hover:text-slate-300"
                }`}
              >
                <Icon className="h-5 w-5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
