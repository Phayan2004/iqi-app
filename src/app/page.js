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
  const [expandedScripts, setExpandedScripts] = useState({});

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  };

  const toggleScript = (code) => {
    setExpandedScripts((prev) => ({ ...prev, [code]: !prev[code] }));
  };

  const loadProperties = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/properties");
      const json = await res.json();
      setProperties(json.properties || []);
    } catch {
      showToast("ไม่สามารถโหลดข้อมูลทรัพย์ได้");
    } finally {
      setLoading(false);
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

  const updateStatus = async (property_code, status, label) => {
    try {
      const res = await fetch("/api/properties/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ property_code, status }),
      });
      if (!res.ok) throw new Error("Update failed");
      showToast(`อัปเดต ${property_code} → ${label} เรียบร้อย`);
      loadProperties();
    } catch {
      showToast("อัปเดตสถานะไม่สำเร็จ");
    }
  };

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
            onClick={loadProperties}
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
            const { driveUrl, videoUrl, cleanSpecs } = parseCardLinks(item.specs_summary || "");
            const isScriptOpen = !!expandedScripts[item.property_code];

            return (
              <div key={item.property_code} className="rounded-2xl border border-slate-800 bg-slate-900 p-4 shadow-sm">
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
                    {item.ai_score > 0 && (
                      <span className="text-[11px] text-amber-300">AI Score {item.ai_score}/100</span>
                    )}
                  </div>
                </div>

                {cleanSpecs && (
                  <p className="mt-2 text-xs text-slate-300 whitespace-pre-line">{cleanSpecs}</p>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-emerald-300">
                    {item.ddproperty_check_status || "ไม่พบบน DDproperty"}
                  </span>
                  {item.owner_phone && (
                    <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-slate-300">
                      ติดต่อ: {item.owner_phone}
                    </span>
                  )}
                  {item.source_url && (
                    <a
                      href={item.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-full bg-blue-500/15 px-2.5 py-1 text-blue-300 hover:bg-blue-500/25"
                    >
                      ดูโพสต์ FB <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {driveUrl && (
                    <a
                      href={driveUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-3 py-1 font-semibold text-amber-300 hover:bg-amber-500/30"
                    >
                      <FolderOpen className="h-3.5 w-3.5" /> เปิดโฟลเดอร์ Drive
                    </a>
                  )}
                  {videoUrl && (
                    <a
                      href={videoUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-full bg-violet-500/25 px-3 py-1 font-semibold text-violet-200 hover:bg-violet-500/35"
                    >
                      <Film className="h-3.5 w-3.5" /> ดูคลิป 9:16
                    </a>
                  )}
                  {activeTab !== "team_a" && item.ai_score_reason && (
                    <button
                      onClick={() => toggleScript(item.property_code)}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800 px-3 py-1 font-medium text-slate-200 hover:bg-slate-700"
                    >
                      <FileText className="h-3.5 w-3.5" /> {isScriptOpen ? "ซ่อนสคริปต์" : "ดู Shot List / สคริปต์"}
                    </button>
                  )}
                </div>

                {isScriptOpen && item.ai_score_reason && (
                  <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs leading-relaxed text-slate-200 whitespace-pre-line">
                    {item.ai_score_reason}
                  </div>
                )}

                <div className="mt-4 flex gap-2">
                  {activeTab === "team_a" && (
                    <>
                      <button
                        onClick={() => updateStatus(item.property_code, "03_TeamA_Approved", "อนุมัติส่งทีม B")}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                      >
                        <CheckCircle2 className="h-4 w-4" /> อนุมัติ (ส่งทีม B)
                      </button>
                      <button
                        onClick={() => updateStatus(item.property_code, "02_TeamA_Rejected", "ตัดทิ้ง")}
                        className="flex items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-xs font-semibold text-rose-300 hover:bg-slate-700"
                      >
                        <XCircle className="h-4 w-4" /> ตัดทิ้ง
                      </button>
                    </>
                  )}
                  {activeTab === "team_b" && (
                    <button
                      onClick={() => updateStatus(item.property_code, "05_Raw_Uploaded", "ส่ง AI ตัดต่อแล้ว")}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-sky-400"
                    >
                      ยืนยันอัปโหลดคลิปดิบ → ส่ง AI ตัดต่อ
                    </button>
                  )}
                  {activeTab === "team_c" && (
                    <button
                      onClick={() => updateStatus(item.property_code, "09_Published", "โพสต์สำเร็จ")}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-violet-500 py-2.5 text-xs font-bold text-white hover:bg-violet-400"
                    >
                      ยืนยันโพสต์ลงทุกช่องทางแล้ว
                    </button>
                  )}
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
