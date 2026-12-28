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
  Shield,
  Play,
  Copy,
  Check,
  AlertTriangle,
} from "lucide-react";
import IQILogo from "@/components/IQILogo";
import TeamBProductionView from "@/components/TeamBProductionView";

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

function parseCardLinks(itemOrSpecs) {
  const isObj = itemOrSpecs && typeof itemOrSpecs === "object";
  const specs = isObj ? itemOrSpecs.specs_summary || "" : String(itemOrSpecs || "");
  const driveMatches = specs.match(/https:\/\/drive\.google\.com\/drive\/folders\/[^\s]+/g) || [];
  const videoMatches = specs.match(/https:\/\/drive\.google\.com\/file\/d\/[^\s]+/g) || [];

  const driveUrl =
    (isObj && itemOrSpecs.drive_folder_url) ||
    (driveMatches.length > 0 ? driveMatches[driveMatches.length - 1] : null);
  const videoUrl =
    (isObj && itemOrSpecs.final_video_url) ||
    (videoMatches.length > 0 ? videoMatches[videoMatches.length - 1] : null);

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

const TEAM_B_STATUSES = [
  "03_TeamA_Approved",
  "04_Ready_To_Shoot",
  "05_Raw_Uploaded",
  "07_Review_Video",
];

const TABS = [
  { id: "team_a", label: "ทีม A คัดทรัพย์", icon: Building2, statuses: ["01_New_Lead"] },
  { id: "team_b", label: "ทีม B ถ่ายทำ", icon: Video, statuses: TEAM_B_STATUSES },
  { id: "team_c", label: "ทีม C โพสต์ขาย", icon: Share2, statuses: ["08_Approved_To_Post", "09_Published"] },
];

function getTeamBStepBadge(item) {
  if (item.status === "03_TeamA_Approved") {
    return { text: "กำลังสร้าง Storyboard & Drive...", color: "bg-amber-100 text-amber-800 border border-amber-300" };
  }
  if (item.status === "05_Raw_Uploaded") {
    return { text: "Step 2: AI กำลังตัดต่อ 9:16", color: "bg-sky-100 text-sky-800 border border-sky-300" };
  }
  if (item.status === "07_Review_Video") {
    return { text: "Step 3: พร้อมตรวจคลิป & ส่งทีม C", color: "bg-[#73E66B]/30 text-[#1B3A19] border border-[#4E8C49]/40" };
  }
  const shots = Array.isArray(item.storyboard_plan?.shots) ? item.storyboard_plan.shots : [];
  if (shots.length > 0) {
    const done = shots.filter((s) => s.status === "uploaded").length;
    return {
      text: `Step 1: ถ่าย & อัปโหลด (${done}/${shots.length} ช็อต)`,
      color: "bg-[#E2F3E0] text-[#1B3A19] border border-[#66B966]/40",
    };
  }
  return { text: "Step 1: พร้อมถ่ายทำ", color: "bg-[#E2F3E0] text-[#1B3A19] border border-[#66B966]/40" };
}

export default function IQIApp() {
  const [activeTab, setActiveTab] = useState("team_a");
  const [properties, setProperties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pushReady, setPushReady] = useState(false);
  const [toast, setToast] = useState("");
  const [busyCode, setBusyCode] = useState(null);

  const [selectedCode, setSelectedCode] = useState(null);
  const [rawCheck, setRawCheck] = useState({ loading: false, has_files: false, count: 0 });
  const [copiedText, setCopiedText] = useState(false);

  const [activeJob, setActiveJob] = useState(null);
  const [countdown, setCountdown] = useState(0);

  // Admin Team A Scan controls
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [adminSecret, setAdminSecret] = useState("");
  const [scanningTeamA, setScanningTeamA] = useState(false);
  const [scanResult, setScanResult] = useState(null);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 4000);
  };

  const handlePropertyUpdated = (updatedProp) => {
    if (!updatedProp?.property_code) return;
    setProperties((prev) =>
      prev.map((p) =>
        p.property_code === updatedProp.property_code ? { ...p, ...updatedProp } : p
      )
    );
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
    try {
      const saved = window.sessionStorage.getItem("iqi_admin_secret");
      if (saved) setAdminSecret(saved);
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    const item = selectedCode ? properties.find((p) => p.property_code === selectedCode) : null;
    if (item && item.status === "04_Ready_To_Shoot") {
      checkRawFiles(item.property_code);
    }
  }, [selectedCode]);

  useEffect(() => {
    if (!activeJob || activeJob.done || activeJob.failed) return;

    const timer = setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    const poller = setInterval(async () => {
      const list = await loadProperties(true);
      const updated = list.find((p) => p.property_code === activeJob.property_code);
      if (!updated) return;

      const { driveUrl, videoUrl } = parseCardLinks(updated);
      const isFinished =
        (activeJob.type === "setup_drive" &&
          (updated.status === "04_Ready_To_Shoot" || !!driveUrl)) ||
        (activeJob.type === "render_video" &&
          ["07_Review_Video", "08_Approved_To_Post", "09_Published"].includes(updated.status));

      const isReverted =
        (activeJob.type === "setup_drive" && updated.status === "01_New_Lead") ||
        (activeJob.type === "render_video" && updated.status === "04_Ready_To_Shoot");

      if (isFinished) {
        setActiveJob((prev) =>
          prev ? { ...prev, done: true, item: updated, driveUrl, videoUrl } : null
        );
      } else if (isReverted) {
        setActiveJob((prev) =>
          prev ? { ...prev, failed: true, item: updated } : null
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
        showToast("ยังไม่ได้ตั้งค่า NEXT_PUBLIC_VAPID_PUBLIC_KEY บนระบบ");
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

  const runTeamAScanNow = async () => {
    if (scanningTeamA) return;
    if (!adminSecret.trim()) {
      showToast("กรุณาใส่ Admin Secret ก่อนกดสแกนทีม A");
      return;
    }

    try {
      window.sessionStorage.setItem("iqi_admin_secret", adminSecret.trim());
    } catch {
      // Ignore storage error
    }

    setScanningTeamA(true);
    setScanResult(null);
    try {
      const res = await fetch("/api/pipeline/team-a-source", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-secret": adminSecret.trim(),
        },
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      setScanResult(json);
      showToast(`สแกนทีม A เสร็จสิ้น: พบทรัพย์ใหม่ ${json.created_count || 0} รายการ`);
      await loadProperties(true);
      setActiveTab("team_a");
    } catch (err) {
      setScanResult({ ok: false, error: err.message });
      showToast("สแกนทีม A ไม่สำเร็จ: " + err.message);
    } finally {
      setScanningTeamA(false);
    }
  };

  const handleCopyText = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(true);
      showToast("คัดลอกข้อความเรียบร้อยแล้ว");
      setTimeout(() => setCopiedText(false), 2000);
    } catch {
      showToast("ไม่สามารถคัดลอกอัตโนมัติได้ กรุณากดค้างเพื่อคัดลอก");
    }
  };

  const openRenderTracker = (item) => {
    setSelectedCode(null);
    setCountdown(75);
    setActiveJob({
      type: "render_video",
      property_code: item.property_code,
      item,
      title: "Step 2: AI กำลังตัดต่อคลิป Rough Cut 9:16",
      subtitle:
        "ระบบกำลังเรียงช็อตจาก 01_Raw_Clips ใส่ซับไตเติลให้ตรงเสียงพากย์ และอัปโหลดลง 02_Final_Video เพื่อรอทีม B ตรวจใน Step 3",
      totalSeconds: 75,
      targetTab: "team_b",
      done: false,
      failed: false,
    });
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

      const json = await res.json().catch(() => ({}));
      if (json.property) {
        handlePropertyUpdated(json.property);
      }

      if (status === "03_TeamA_Approved") {
        setSelectedCode(null);
        setCountdown(25);
        setActiveJob({
          type: "setup_drive",
          property_code: item.property_code,
          item,
          title: "กำลังสร้างโฟลเดอร์ Drive และ Smart Storyboard",
          subtitle:
            "ระบบกำลังสร้างโฟลเดอร์ 01_Raw_Clips / 02_Final_Video และให้ Gemini วิเคราะห์รูปจริงสร้าง Storyboard + ท่ากล้อง 21 ท่า",
          totalSeconds: 25,
          targetTab: "team_b",
          done: false,
          failed: false,
        });
      } else if (status === "05_Raw_Uploaded") {
        openRenderTracker(item);
      } else if (status === "08_Approved_To_Post") {
        showToast(`ส่ง ${item.property_code} ต่อทีม C เรียบร้อย! ระบบกำลังสร้างแคปชัน 3 ช่องทาง`);
        setSelectedCode(null);
        setActiveTab("team_c");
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

  // Dedicated Processing Page (prevents duplicate clicks while backend runs)
  if (activeJob) {
    const progress = activeJob.done
      ? 100
      : Math.min(95, Math.round(((activeJob.totalSeconds - countdown) / activeJob.totalSeconds) * 100));

    return (
      <div className="mx-auto max-w-xl min-h-screen bg-[#F2F9F1] p-4">
        <button
          onClick={() => {
            setActiveTab(activeJob.failed ? activeTab : activeJob.targetTab);
            setActiveJob(null);
            loadProperties();
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#66B966]/35 bg-white px-3.5 py-2 text-xs font-bold text-[#1B3A19] shadow-sm hover:bg-[#E2F3E0]"
        >
          <ArrowLeft className="h-4 w-4 text-[#4E8C49]" /> กลับไปหน้าหลัก
        </button>

        <div className="mt-5 overflow-hidden rounded-3xl border border-[#66B966]/30 bg-white shadow-md">
          {/* Brand 3-tone top bar */}
          <div className="grid h-2 grid-cols-3">
            <div className="bg-[#66B966]" />
            <div className="bg-[#4E8C49]" />
            <div className="bg-[#73E66B]" />
          </div>

          <div className="p-6 text-center">
            <div className="mx-auto mb-3 flex justify-center">
              <IQILogo size={48} />
            </div>
            <span className="inline-block rounded-lg bg-[#E2F3E0] px-3 py-1 font-brand-display text-xs font-bold text-[#4E8C49]">
              {activeJob.property_code}
            </span>
            <h2 className="mt-2 font-brand-display text-2xl font-bold text-[#1B3A19]">
              {activeJob.item.project_name}
            </h2>
            <p className="mt-1 text-xs text-[#4E8C49]">
              {activeJob.item.zone || "ไม่ระบุทำเล"} · ฿{Number(activeJob.item.price_thb || 0).toLocaleString("th-TH")}
            </p>

            <div className="my-7 flex flex-col items-center">
              {activeJob.done ? (
                <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#73E66B]/25 text-[#4E8C49]">
                  <CheckCircle2 className="h-12 w-12" />
                </div>
              ) : activeJob.failed ? (
                <div className="flex h-20 w-20 items-center justify-center rounded-full bg-rose-100 text-rose-600">
                  <AlertTriangle className="h-12 w-12" />
                </div>
              ) : (
                <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[#E2F3E0] text-[#4E8C49]">
                  <Loader2 className="h-11 w-11 animate-spin" />
                </div>
              )}

              <h3 className="mt-4 font-brand-display text-lg font-bold text-[#1B3A19]">
                {activeJob.done
                  ? activeJob.type === "render_video"
                    ? "ตัดต่อคลิป 9:16 เสร็จแล้ว! พร้อมตรวจใน Step 3"
                    : "สร้างโฟลเดอร์ Drive + Smart Storyboard เสร็จแล้ว!"
                  : activeJob.failed
                  ? "เกิดข้อผิดพลาดระหว่างประมวลผล"
                  : activeJob.title}
              </h3>
              <p className="mt-2 max-w-sm text-xs leading-relaxed text-slate-600">
                {activeJob.done
                  ? activeJob.type === "render_video"
                    ? "กดเปิดหน้าตรวจคลิปด้านล่างเพื่อดูตัวอย่าง 9:16 และกดส่งต่อทีม C หรือถ่ายเพิ่มได้เลย"
                    : "ระบบสร้างโฟลเดอร์และวาง Storyboard รายช็อตเรียบร้อย พร้อมถ่ายทำได้เลย"
                  : activeJob.failed
                  ? "ระบบคืนสถานะเดิมให้เรียบร้อยแล้ว กรุณาตรวจสอบค่า API Key / ไฟล์ใน Drive แล้วลองใหม่อีกครั้ง"
                  : activeJob.subtitle}
              </p>

              {!activeJob.done && !activeJob.failed && (
                <div className="mt-5 w-full max-w-xs">
                  <div className="mb-2 flex items-center justify-between text-xs text-[#1B3A19]">
                    <span className="inline-flex items-center gap-1 font-medium">
                      <Clock className="h-3.5 w-3.5 text-[#4E8C49]" />
                      {countdown > 0 ? `รอประมาณ ${countdown} วินาที` : "ใกล้เสร็จแล้ว กำลังรอไฟล์ตอบกลับ..."}
                    </span>
                    <span className="font-brand-display font-bold text-[#4E8C49]">{progress}%</span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-[#E2F3E0]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#4E8C49] via-[#66B966] to-[#73E66B] transition-all duration-500"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <p className="mt-3 text-[11px] font-medium text-[#4E8C49]">
                    ไม่ต้องกดซ้ำ ระบบเช็กสถานะให้อัตโนมัติทุก 4 วินาที
                  </p>
                </div>
              )}
            </div>

            {activeJob.done && (
              <div className="space-y-2.5">
                {activeJob.driveUrl && activeJob.type === "setup_drive" && (
                  <a
                    href={activeJob.driveUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#F7941D] py-3 text-sm font-bold text-white shadow-sm hover:bg-[#e08312]"
                  >
                    <FolderOpen className="h-4 w-4" /> เปิดโฟลเดอร์ Google Drive
                  </a>
                )}
                {activeJob.videoUrl && activeJob.type === "render_video" && (
                  <a
                    href={activeJob.videoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#66B966] py-3 text-sm font-bold text-white shadow-sm hover:bg-[#4E8C49]"
                  >
                    <Film className="h-4 w-4" /> เปิดดูคลิป 9:16 ใน Google Drive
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
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#4E8C49] py-3 text-sm font-bold text-white shadow-sm hover:bg-[#3f753b]"
                >
                  {activeJob.type === "render_video"
                    ? "เปิดหน้า Step 3 ตรวจคลิป & ส่งทีม C"
                    : "เปิดหน้า Storyboard ทีม B"}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Property Detail Page
  const selectedItem = selectedCode ? properties.find((p) => p.property_code === selectedCode) : null;
  if (selectedItem) {
    const { driveUrl, videoUrl, cleanSpecs } = parseCardLinks(selectedItem);
    const images = getImages(selectedItem);

    // Team B Guided 3-Step Storyboard + Simulator + Shot-by-Shot Upload + Video Review
    if (TEAM_B_STATUSES.includes(selectedItem.status)) {
      return (
        <TeamBProductionView
          item={selectedItem}
          driveUrl={driveUrl}
          videoUrl={videoUrl}
          cleanSpecs={cleanSpecs}
          images={images}
          rawCheck={rawCheck}
          busyCode={busyCode}
          toast={toast}
          onBack={() => setSelectedCode(null)}
          onCheckRaw={checkRawFiles}
          onUpdateStatus={updateStatus}
          onOpenRenderTracker={openRenderTracker}
          onPropertyUpdated={handlePropertyUpdated}
          showToast={showToast}
        />
      );
    }

    // Team A & Team C Detail View
    return (
      <div className="mx-auto max-w-xl min-h-screen bg-[#F2F9F1] pb-12">
        <header className="sticky top-0 z-20 flex items-center justify-between bg-gradient-to-r from-[#4E8C49] via-[#66B966] to-[#4E8C49] px-4 py-3 text-white shadow-md">
          <button
            onClick={() => setSelectedCode(null)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 text-xs font-bold text-white backdrop-blur hover:bg-white/25"
          >
            <ArrowLeft className="h-4 w-4" /> กลับรายการ
          </button>
          <span className="rounded-lg bg-white px-2.5 py-1 font-brand-display text-xs font-bold text-[#4E8C49] shadow-sm">
            {selectedItem.property_code}
          </span>
        </header>

        {toast && (
          <div className="mx-4 mt-3 rounded-xl border border-[#4E8C49]/40 bg-[#E2F3E0] px-4 py-2.5 text-xs font-semibold text-[#1B3A19]">
            {toast}
          </div>
        )}

        <div className="space-y-4 p-4">
          {images.length > 0 ? (
            <div className="flex gap-2.5 overflow-x-auto pb-2 snap-x">
              {images.map((src, idx) => (
                <a
                  key={idx}
                  href={src}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 snap-center overflow-hidden rounded-2xl border border-[#66B966]/30 bg-white shadow-sm"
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
            <div className="rounded-2xl border border-dashed border-[#66B966]/50 bg-white p-5 text-center text-xs text-slate-600">
              ยังไม่มีรูปจากโพสต์ Facebook สำหรับรายการนี้
              {selectedItem.source_url && (
                <div className="mt-2">
                  <a
                    href={selectedItem.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-bold text-[#4E8C49] underline"
                  >
                    เปิดดูรูปในโพสต์ Facebook ต้นฉบับ <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}
            </div>
          )}

          <div className="rounded-2xl border border-[#66B966]/25 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-brand-display text-xl font-bold text-[#1B3A19]">
                  {selectedItem.project_name}
                </h2>
                <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[#4E8C49]">
                  <MapPin className="h-3.5 w-3.5 text-[#66B966]" />
                  {selectedItem.zone || "ไม่ระบุทำเล"} · {selectedItem.property_type}
                </p>
              </div>
              <div className="text-right">
                <div className="font-brand-display text-2xl font-bold text-[#4E8C49]">
                  ฿{Number(selectedItem.price_thb || 0).toLocaleString("th-TH")}
                </div>
                {selectedItem.ai_score > 0 && (
                  <span className="inline-block rounded-md bg-[#F7941D]/15 px-2 py-0.5 text-[11px] font-bold text-[#c96e08]">
                    AI Score {selectedItem.ai_score}/100
                  </span>
                )}
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              {selectedItem.owner_name && (
                <span className="rounded-lg bg-[#E2F3E0] px-2.5 py-1 font-medium text-[#1B3A19]">
                  ผู้โพสต์: {selectedItem.owner_name}
                </span>
              )}
              {selectedItem.owner_phone && (
                <a
                  href={`tel:${selectedItem.owner_phone}`}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#4E8C49] px-2.5 py-1 font-bold text-white hover:bg-[#3f753b]"
                >
                  <Phone className="h-3 w-3" /> {selectedItem.owner_phone}
                </a>
              )}
              {selectedItem.source_url && (
                <a
                  href={selectedItem.source_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#66B966]/40 bg-[#F2F9F1] px-2.5 py-1 font-bold text-[#4E8C49] hover:bg-[#E2F3E0]"
                >
                  เปิดโพสต์ FB ต้นฉบับ <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>

            {cleanSpecs && (
              <div className="mt-3 border-t border-[#66B966]/20 pt-3">
                <p className="text-[11px] font-bold text-[#4E8C49]">สรุปสเปกทรัพย์</p>
                <p className="mt-1 text-xs leading-relaxed text-[#1B3A19] whitespace-pre-line">{cleanSpecs}</p>
              </div>
            )}

            {selectedItem.raw_post_text && (
              <div className="mt-3 border-t border-[#66B966]/20 pt-3">
                <p className="text-[11px] font-bold text-[#4E8C49]">ข้อความเต็มจากโพสต์ Facebook</p>
                <p className="mt-1 rounded-xl bg-[#F2F9F1] p-3 text-xs leading-relaxed text-slate-700 whitespace-pre-line">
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
                  className="flex items-center justify-center gap-2 rounded-xl bg-[#F7941D] py-3 text-xs font-bold text-white shadow-sm hover:bg-[#e08312]"
                >
                  <FolderOpen className="h-4 w-4" /> เปิดโฟลเดอร์ Google Drive
                </a>
              )}
              {videoUrl && (
                <a
                  href={videoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-center gap-2 rounded-xl bg-[#4E8C49] py-3 text-xs font-bold text-white shadow-sm hover:bg-[#3f753b]"
                >
                  <Film className="h-4 w-4" /> เปิดดูคลิป 9:16
                </a>
              )}
            </div>
          )}

          {selectedItem.ai_score_reason && (
            <div className="rounded-2xl border border-[#66B966]/25 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#4E8C49]">
                  <FileText className="h-4 w-4" />{" "}
                  {selectedItem.status === "01_New_Lead" ? "เหตุผลคะแนน AI" : "ชุดแคปชันพร้อมโพสต์ (ทีม C)"}
                </div>
                <button
                  onClick={() => handleCopyText(selectedItem.ai_score_reason)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#66B966]/40 bg-[#F2F9F1] px-2.5 py-1 text-[11px] font-bold text-[#1B3A19] hover:bg-[#E2F3E0]"
                >
                  {copiedText ? <Check className="h-3.5 w-3.5 text-[#4E8C49]" /> : <Copy className="h-3.5 w-3.5 text-[#4E8C49]" />}
                  {copiedText ? "คัดลอกแล้ว" : "คัดลอกทั้งหมด"}
                </button>
              </div>
              <div className="mt-2.5 rounded-xl bg-[#F2F9F1] p-3.5 text-xs leading-relaxed text-[#1B3A19] whitespace-pre-line">
                {selectedItem.ai_score_reason}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-[#66B966]/25 bg-white p-4 shadow-sm">
            {selectedItem.status === "01_New_Lead" && (
              <div className="flex gap-2">
                <button
                  disabled={busyCode === selectedItem.property_code}
                  onClick={() => updateStatus(selectedItem, "03_TeamA_Approved", "อนุมัติส่งทีม B")}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#4E8C49] py-3 text-xs font-bold text-white shadow-sm hover:bg-[#3f753b] disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" /> อนุมัติ (ส่งทีม B)
                </button>
                <button
                  disabled={busyCode === selectedItem.property_code}
                  onClick={() => updateStatus(selectedItem, "02_TeamA_Rejected", "ตัดทิ้ง")}
                  className="flex items-center justify-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-600 hover:bg-rose-100 disabled:opacity-50"
                >
                  <XCircle className="h-4 w-4" /> ตัดทิ้ง
                </button>
              </div>
            )}

            {["08_Approved_To_Post", "09_Published"].includes(selectedItem.status) && (
              <button
                disabled={busyCode === selectedItem.property_code || selectedItem.status === "09_Published"}
                onClick={() => updateStatus(selectedItem, "09_Published", "โพสต์สำเร็จ")}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#4E8C49] py-3 text-sm font-bold text-white shadow-sm hover:bg-[#3f753b] disabled:opacity-50"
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
    <div className="mx-auto max-w-xl min-h-screen bg-[#F2F9F1] pb-24">
      {/* Brand 3-Tone Green Top Header */}
      <header className="sticky top-0 z-20 shadow-md">
        <div className="grid h-1.5 grid-cols-3">
          <div className="bg-[#66B966]" />
          <div className="bg-[#4E8C49]" />
          <div className="bg-[#73E66B]" />
        </div>
        <div className="flex items-center justify-between bg-gradient-to-r from-[#4E8C49] via-[#66B966] to-[#4E8C49] px-4 py-3 text-white">
          <div className="flex items-center gap-3">
            <IQILogo size={42} />
            <div>
              <h1 className="font-brand-display text-xl font-bold uppercase tracking-tight text-white">
                IQI AI HUB
              </h1>
              <p className="text-[11px] font-medium text-white/90">
                IQI Thailand · Real Estate Pipeline
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setShowAdminPanel((v) => !v)}
              className={`rounded-xl p-2 transition ${
                showAdminPanel
                  ? "bg-[#73E66B] text-[#1B3A19] shadow-sm"
                  : "bg-white/15 text-white hover:bg-white/25"
              }`}
              title="Admin: Run Team A Scan"
            >
              <Shield className="h-4 w-4" />
            </button>
            <button
              onClick={() => loadProperties()}
              className="rounded-xl bg-white/15 p-2 text-white hover:bg-white/25"
              title="รีเฟรช"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              onClick={enableNotifications}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition shadow-sm ${
                pushReady
                  ? "bg-[#73E66B] text-[#1B3A19]"
                  : "bg-white text-[#4E8C49] hover:bg-[#F2F9F1]"
              }`}
            >
              {pushReady ? <BellRing className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
              {pushReady ? "แจ้งเตือนเปิด" : "เปิดแจ้งเตือน"}
            </button>
          </div>
        </div>
      </header>

      {/* Admin Pipeline Control Drawer */}
      {showAdminPanel && (
        <div className="mx-4 mt-3 rounded-2xl border border-[#4E8C49]/30 bg-white p-4 shadow-md">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-brand-display text-sm font-bold text-[#4E8C49]">
              <Shield className="h-4 w-4" /> ADMIN PIPELINE CONTROL (TEAM A)
            </span>
            <button
              onClick={() => setShowAdminPanel(false)}
              className="text-xs font-semibold text-slate-500 hover:text-[#1B3A19]"
            >
              ซ่อน
            </button>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            รันสแกนกลุ่ม Facebook + คัดกรอง Gemini + เช็ก DDproperty โดยตรงจากแอป
          </p>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input
              type="password"
              value={adminSecret}
              onChange={(e) => setAdminSecret(e.target.value)}
              placeholder="ใส่ PIPELINE_ADMIN_SECRET"
              className="flex-1 rounded-xl border border-[#66B966]/40 bg-[#F2F9F1] px-3 py-2 text-xs text-[#1B3A19] placeholder:text-slate-400 focus:border-[#4E8C49] focus:bg-white focus:outline-none"
            />
            <button
              disabled={scanningTeamA}
              onClick={runTeamAScanNow}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#4E8C49] px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#3f753b] disabled:opacity-50"
            >
              {scanningTeamA ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังสแกน...
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" /> Run Team A Scan Now
                </>
              )}
            </button>
          </div>

          {scanResult && (
            <div
              className={`mt-3 rounded-xl border p-3 text-xs ${
                scanResult.ok
                  ? "border-[#66B966]/40 bg-[#E2F3E0] text-[#1B3A19]"
                  : "border-rose-300 bg-rose-50 text-rose-700"
              }`}
            >
              {scanResult.ok ? (
                <div className="space-y-1">
                  <div className="font-bold text-[#4E8C49]">
                    สแกนเสร็จสิ้น · เพิ่มทรัพย์ใหม่ {scanResult.created_count || 0} รายการ
                  </div>
                  <div className="text-slate-700">
                    โพสต์ที่ดึงได้: {scanResult.scanned || 0} · ซ้ำเดิม: {scanResult.deduplicated || 0} · ไม่ผ่านเกณฑ์ AI:{" "}
                    {scanResult.rejected_by_ai || 0} · พบบน DDproperty: {scanResult.rejected_ddproperty || 0}
                  </div>
                  {Array.isArray(scanResult.created_codes) && scanResult.created_codes.length > 0 && (
                    <div className="font-brand-display font-bold text-[#4E8C49]">
                      รหัสใหม่: {scanResult.created_codes.join(", ")}
                    </div>
                  )}
                </div>
              ) : (
                <div>ข้อผิดพลาด: {scanResult.error}</div>
              )}
            </div>
          )}
        </div>
      )}

      {toast && (
        <div className="mx-4 mt-3 rounded-xl border border-[#4E8C49]/35 bg-[#E2F3E0] px-4 py-2.5 text-xs font-semibold text-[#1B3A19] shadow-sm">
          {toast}
        </div>
      )}

      <main className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h2 className="font-brand-display text-lg font-bold text-[#1B3A19]">
            {currentTab.label}{" "}
            <span className="ml-1 rounded-full bg-[#66B966]/20 px-2.5 py-0.5 text-xs font-bold text-[#4E8C49]">
              {filtered.length} รายการ
            </span>
          </h2>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-[#66B966]/25 bg-white p-8 text-center text-sm font-medium text-[#4E8C49] shadow-sm">
            กำลังโหลดข้อมูลจากฐานข้อมูล IQI...
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#66B966]/50 bg-white p-8 text-center">
            <p className="font-brand-display text-base font-bold text-[#1B3A19]">
              ยังไม่มีรายการในคิว {currentTab.label}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              เมื่อมีทรัพย์เข้าขั้นตอนของทีมนี้ ระบบจะเด้งแจ้งเตือนและขึ้นมาที่นี่ทันที
            </p>
          </div>
        ) : (
          filtered.map((item) => {
            const { cleanSpecs } = parseCardLinks(item);
            const images = getImages(item);
            const coverImg = images[0] || null;
            const teamBBadge = activeTab === "team_b" ? getTeamBStepBadge(item) : null;

            return (
              <div
                key={item.property_code}
                onClick={() => setSelectedCode(item.property_code)}
                className="cursor-pointer overflow-hidden rounded-2xl border border-[#66B966]/25 bg-white shadow-sm transition hover:border-[#4E8C49]/60 hover:shadow-md"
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
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-block rounded-md bg-[#4E8C49] px-2 py-0.5 font-brand-display text-[11px] font-bold text-white">
                          {item.property_code}
                        </span>
                        {teamBBadge && (
                          <span className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold ${teamBBadge.color}`}>
                            {teamBBadge.text}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1.5 font-brand-display text-lg font-bold text-[#1B3A19]">
                        {item.project_name}
                      </h3>
                      <p className="text-xs font-medium text-[#4E8C49]">
                        {item.zone || "ไม่ระบุทำเล"} · {item.property_type}
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="font-brand-display text-xl font-bold text-[#4E8C49]">
                        ฿{Number(item.price_thb || 0).toLocaleString("th-TH")}
                      </div>
                      {images.length > 0 && (
                        <span className="text-[11px] font-medium text-slate-500">{images.length} รูปภาพ</span>
                      )}
                    </div>
                  </div>

                  {cleanSpecs && (
                    <p className="mt-2 line-clamp-2 text-xs text-slate-600">{cleanSpecs}</p>
                  )}

                  <div className="mt-4 flex gap-2" onClick={(e) => e.stopPropagation()}>
                    {activeTab === "team_a" ? (
                      <>
                        <button
                          disabled={busyCode === item.property_code}
                          onClick={() => updateStatus(item, "03_TeamA_Approved", "อนุมัติส่งทีม B")}
                          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#4E8C49] py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#3f753b] disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-4 w-4" /> อนุมัติ (ส่งทีม B)
                        </button>
                        <button
                          onClick={() => setSelectedCode(item.property_code)}
                          className="flex items-center justify-center gap-1 rounded-xl border border-[#66B966]/40 bg-[#F2F9F1] px-3.5 py-2.5 text-xs font-bold text-[#1B3A19] hover:bg-[#E2F3E0]"
                        >
                          ดูข้อมูล
                        </button>
                      </>
                    ) : activeTab === "team_b" ? (
                      <button
                        onClick={() => setSelectedCode(item.property_code)}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#E2F3E0] py-2.5 text-xs font-bold text-[#1B3A19] border border-[#66B966]/40 hover:bg-[#73E66B]/30"
                      >
                        {item.status === "07_Review_Video"
                          ? "เปิดตรวจคลิป 9:16 & ส่งต่อทีม C"
                          : "เปิด Storyboard & อัปโหลดรายช็อต"}{" "}
                        <ChevronRight className="h-4 w-4 text-[#4E8C49]" />
                      </button>
                    ) : (
                      <button
                        onClick={() => setSelectedCode(item.property_code)}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#E2F3E0] py-2.5 text-xs font-bold text-[#1B3A19] border border-[#66B966]/40 hover:bg-[#73E66B]/30"
                      >
                        เปิดดูคลิป 9:16 & แคปชันโพสต์ขาย <ChevronRight className="h-4 w-4 text-[#4E8C49]" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </main>

      {/* Bottom Tab Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-20 border-t border-[#66B966]/30 bg-white/95 shadow-[0_-4px_16px_rgba(78,140,73,0.08)] backdrop-blur">
        <div className="mx-auto grid max-w-xl grid-cols-3">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex flex-col items-center gap-1 py-2.5 text-xs font-bold transition ${
                  active ? "text-[#4E8C49]" : "text-slate-400 hover:text-[#66B966]"
                }`}
              >
                {active && (
                  <span className="absolute top-0 left-6 right-6 h-1 rounded-b-full bg-[#73E66B]" />
                )}
                <Icon className="h-5 w-5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
