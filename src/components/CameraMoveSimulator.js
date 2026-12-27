"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Play, Pause, Gauge } from "lucide-react";
import { computeCameraFrame, getCameraMove } from "@/lib/cameraMoves";

function truncateLabel(text = "", maxLen = 18) {
  const clean = String(text || "เป้าหมายที่ถ่าย").trim();
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
}

export default function CameraMoveSimulator({
  moveId = "push",
  subjectLabel = "เป้าหมายที่ถ่าย",
  compact = false,
}) {
  const uid = useId().replace(/:/g, "");
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1.0); // 1.0 or 0.65
  const [progress, setProgress] = useState(0);

  const rafRef = useRef(null);
  const lastTsRef = useRef(null);
  const progressRef = useRef(0);

  const move = getCameraMove(moveId);

  useEffect(() => {
    progressRef.current = 0;
    setProgress(0);
    lastTsRef.current = null;
  }, [moveId]);

  useEffect(() => {
    if (!playing) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      lastTsRef.current = null;
      return;
    }

    const cycleMs = 3400;
    const tick = (ts) => {
      if (lastTsRef.current === null) {
        lastTsRef.current = ts;
      }
      const delta = ts - lastTsRef.current;
      lastTsRef.current = ts;

      let next = progressRef.current + (delta * speed) / cycleMs;
      if (next >= 1) next = next % 1;
      progressRef.current = next;
      setProgress(next);

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, speed, moveId]);

  const frame = computeCameraFrame(move.id, progress);
  const displayLabel = truncateLabel(subjectLabel, compact ? 15 : 20);

  // Camera FOV triangle polygon in local coordinates (origin at camera, pointing +X)
  const fovLen = 68;
  const halfAngleRad = ((frame.fovSpread || 28) * Math.PI) / 180;
  const fx = Math.cos(halfAngleRad) * fovLen;
  const fy = Math.sin(halfAngleRad) * fovLen;
  const fovPoints = `0,0 ${fx.toFixed(1)},${(-fy).toFixed(1)} ${fx.toFixed(1)},${fy.toFixed(1)}`;

  // Pseudo-3D box geometry inside 9:16 viewfinder (135 x 240)
  const boxW = 58;
  const boxH = 54;
  const boxCx = 67.5 + frame.subjX;
  const boxCy = 118 + frame.subjY;
  const sideDepth = Math.round(frame.sideFaceRatio * 18); // signed
  const topDepth = Math.round(frame.topFaceRatio * 14); // signed

  // Viewfinder coordinates in local box space (before scale transform around center)
  const x0 = -boxW / 2;
  const y0 = -boxH / 2;
  const x1 = boxW / 2;
  const y1 = boxH / 2;

  const sidePolygon =
    sideDepth > 1
      ? `${x1},${y0} ${x1 + sideDepth},${y0 - Math.abs(sideDepth) * 0.25} ${x1 + sideDepth},${y1 - Math.abs(sideDepth) * 0.25} ${x1},${y1}`
      : sideDepth < -1
      ? `${x0},${y0} ${x0 + sideDepth},${y0 - Math.abs(sideDepth) * 0.25} ${x0 + sideDepth},${y1 - Math.abs(sideDepth) * 0.25} ${x0},${y1}`
      : null;

  const topPolygon =
    topDepth > 1
      ? `${x0},${y0} ${x1},${y0} ${x1 - topDepth * 0.25},${y0 - topDepth} ${x0 + topDepth * 0.25},${y0 - topDepth}`
      : topDepth < -1
      ? `${x0},${y1} ${x1},${y1} ${x1 - Math.abs(topDepth) * 0.25},${y1 + Math.abs(topDepth)} ${x0 + Math.abs(topDepth) * 0.25},${y1 + Math.abs(topDepth)}`
      : null;

  const subjBlurFilterId = `subjBlur_${uid}`;
  const fgBlurFilterId = `fgBlur_${uid}`;
  const phoneClipId = `phoneClip_${uid}`;

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-950/90 p-3">
      {/* Header badge row */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-300 border border-emerald-500/30">
            {move.name}
          </span>
          <span className="text-xs font-semibold text-slate-200">{move.thaiName}</span>
        </div>
        <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-sky-300 border border-slate-800">
          {frame.viewMode === "side" ? "Side View (มุมข้าง)" : "Top-Down View (มุมบน)"}
        </span>
      </div>

      {/* 2-Panel Visualizer */}
      <div className={`grid gap-2.5 ${compact ? "grid-cols-[1.2fr_0.8fr]" : "grid-cols-1 sm:grid-cols-[1.35fr_0.85fr]"}`}>
        {/* LEFT PANEL: Schematic */}
        <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-slate-900/90 p-2">
          <div className="mb-1 flex items-center justify-between text-[10px] text-slate-400">
            <span>แผนผังการเคลื่อนกล้อง</span>
            <span className="font-mono text-slate-500">{frame.viewMode === "side" ? "SIDE" : "TOP"}</span>
          </div>

          <svg viewBox="0 0 200 170" className={`w-full ${compact ? "h-36" : "h-44"} select-none`}>
            {/* Subtle schematic grid */}
            <defs>
              <pattern id={`grid_${uid}`} width="20" height="20" patternUnits="userSpaceOnUse">
                <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#1e293b" strokeWidth="0.7" />
              </pattern>
            </defs>
            <rect width="200" height="170" fill={`url(#grid_${uid})`} rx="8" />

            {/* Side-view floor line */}
            {frame.viewMode === "side" && (
              <line x1="8" y1="152" x2="192" y2="152" stroke="#334155" strokeWidth="1.5" strokeDasharray="3 3" />
            )}

            {/* Generic Obstacles (ONLY when relevant to the move) */}
            {frame.obstacleType === "reveal_wall" && (
              <g>
                <rect x="24" y="88" width="56" height="10" rx="3" fill="#475569" stroke="#94a3b8" strokeWidth="1" />
                <text x="52" y="83" textAnchor="middle" fill="#cbd5e1" fontSize="8" fontWeight="600">
                  ฉากบังหน้า
                </text>
              </g>
            )}

            {frame.obstacleType === "doorway" && (
              <g>
                <rect x="28" y="102" width="44" height="8" rx="2" fill="#475569" stroke="#94a3b8" strokeWidth="1" />
                <rect x="128" y="102" width="44" height="8" rx="2" fill="#475569" stroke="#94a3b8" strokeWidth="1" />
                <text x="150" y="96" textAnchor="middle" fill="#cbd5e1" fontSize="8" fontWeight="600">
                  กรอบทางเข้า
                </text>
              </g>
            )}

            {frame.obstacleType === "ledge" && (
              <g>
                <rect x="82" y="104" width="12" height="48" rx="2" fill="#475569" stroke="#94a3b8" strokeWidth="1" />
                <text x="88" y="98" textAnchor="middle" fill="#cbd5e1" fontSize="8" fontWeight="600">
                  ขอบบัง
                </text>
              </g>
            )}

            {frame.obstacleType === "fg_prop" && (
              <g>
                <rect
                  x="76"
                  y="94"
                  width="20"
                  height="14"
                  rx="3"
                  fill="#64748b"
                  stroke={frame.focusTarget === "foreground" ? "#38bdf8" : "#94a3b8"}
                  strokeWidth={frame.focusTarget === "foreground" ? "1.8" : "1"}
                />
                <text x="126" y="104" textAnchor="start" fill="#cbd5e1" fontSize="8" fontWeight="600">
                  ฉากหน้าใกล้
                </text>
              </g>
            )}

            {/* Motion Path (dashed) + Arrowhead */}
            {frame.pathD && (
              <path
                d={frame.pathD}
                fill="none"
                stroke="#38bdf8"
                strokeWidth="1.8"
                strokeDasharray="4 3"
                opacity="0.75"
              />
            )}
            {frame.arrowEnd && (
              <g transform={`translate(${frame.arrowEnd.x}, ${frame.arrowEnd.y}) rotate(${frame.arrowEnd.angle})`}>
                <polygon points="4,0 -4,-3.5 -4,3.5" fill="#38bdf8" />
              </g>
            )}

            {/* Object-Agnostic Emerald Target Box */}
            <g transform={`translate(${frame.targetX}, ${frame.targetY})`}>
              <rect
                x="-34"
                y="-15"
                width="68"
                height="30"
                rx="6"
                fill="rgba(16, 185, 129, 0.22)"
                stroke="#10b981"
                strokeWidth="1.8"
              />
              <circle cx="0" cy="0" r="2.2" fill="#34d399" />
              <text x="0" y="-19" textAnchor="middle" fill="#6ee7b7" fontSize="8.5" fontWeight="700">
                {displayLabel}
              </text>
            </g>

            {/* Moving Camera + Blue FOV Cone */}
            <g transform={`translate(${frame.camX}, ${frame.camY}) rotate(${frame.aimDeg})`}>
              <polygon
                points={fovPoints}
                fill="rgba(56, 189, 248, 0.22)"
                stroke="rgba(56, 189, 248, 0.55)"
                strokeWidth="1"
              />
              {/* Camera body */}
              <rect x="-9" y="-6.5" width="14" height="13" rx="3" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.6" />
              {/* Lens */}
              <polygon points="5,-3.5 10,-5.5 10,5.5 5,3.5" fill="#38bdf8" />
              <circle cx="-2" cy="0" r="2.2" fill="#e2e8f0" />
            </g>
          </svg>
        </div>

        {/* RIGHT PANEL: 9:16 Phone Viewfinder (3-Layer Depth Physics) */}
        <div className="flex flex-col items-center justify-center rounded-xl border border-slate-800 bg-slate-900/90 p-2">
          <div className="mb-1 flex w-full items-center justify-between text-[10px] text-slate-400">
            <span>ภาพในจอมือถือ 9:16</span>
            <span className="inline-flex items-center gap-1 text-[9px] text-rose-400 font-mono">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse" /> REC
            </span>
          </div>

          <svg viewBox="0 0 135 240" className={`${compact ? "h-36" : "h-44"} w-auto select-none`}>
            <defs>
              <clipPath id={phoneClipId}>
                <rect x="4" y="4" width="127" height="232" rx="14" />
              </clipPath>
              <filter id={subjBlurFilterId}>
                <feGaussianBlur stdDeviation={frame.subjBlur.toFixed(2)} />
              </filter>
              <filter id={fgBlurFilterId}>
                <feGaussianBlur stdDeviation={frame.fgPropBlur.toFixed(2)} />
              </filter>
            </defs>

            {/* Phone Bezel */}
            <rect x="2" y="2" width="131" height="236" rx="16" fill="#020617" stroke="#334155" strokeWidth="2" />

            {/* Clipped 9:16 Viewport */}
            <g clipPath={`url(#${phoneClipId})`}>
              {/* LAYER 1: Background Perspective Wall/Floor Grid (or Flat-Lay Grid for top_down) */}
              <g
                transform={`translate(${67.5 + frame.bgX}, ${120 + frame.bgY}) scale(${frame.bgScale}) translate(-67.5, -120)`}
              >
                <rect x="-60" y="-60" width="255" height="360" fill="#0b1220" />
                {frame.isFlatLay ? (
                  // 90° Top-Down flat surface grid
                  <g stroke="#1e293b" strokeWidth="1">
                    {Array.from({ length: 14 }).map((_, i) => (
                      <line key={`v${i}`} x1={-40 + i * 18} y1="-40" x2={-40 + i * 18} y2="280" />
                    ))}
                    {Array.from({ length: 18 }).map((_, i) => (
                      <line key={`h${i}`} x1="-40" y1={-40 + i * 18} x2="180" y2={-40 + i * 18} />
                    ))}
                  </g>
                ) : (
                  // Perspective Room Wall + Floor Grid
                  <g stroke="#1e293b" strokeWidth="1">
                    {/* Back wall rectangle */}
                    <rect x="8" y="34" width="119" height="114" fill="#0f172a" stroke="#334155" strokeWidth="1" />
                    {/* Vertical wall lines */}
                    <line x1="38" y1="34" x2="38" y2="148" />
                    <line x1="67.5" y1="34" x2="67.5" y2="148" />
                    <line x1="97" y1="34" x2="97" y2="148" />
                    {/* Horizontal wall lines */}
                    <line x1="8" y1="72" x2="127" y2="72" />
                    <line x1="8" y1="110" x2="127" y2="110" />
                    {/* Perspective floor radiating lines */}
                    <line x1="8" y1="148" x2="-40" y2="260" stroke="#334155" />
                    <line x1="38" y1="148" x2="18" y2="260" />
                    <line x1="67.5" y1="148" x2="67.5" y2="260" />
                    <line x1="97" y1="148" x2="117" y2="260" />
                    <line x1="127" y1="148" x2="175" y2="260" stroke="#334155" />
                    {/* Floor horizontals */}
                    <line x1="-25" y1="176" x2="160" y2="176" />
                    <line x1="-35" y1="210" x2="170" y2="210" />
                    {/* Ceiling perspective */}
                    <line x1="8" y1="34" x2="-35" y2="-30" stroke="#1e293b" />
                    <line x1="127" y1="34" x2="170" y2="-30" stroke="#1e293b" />
                  </g>
                )}
              </g>

              {/* LAYER 2: Pseudo-3D Emerald Target Box + Dynamic Rotating Side/Top Face + AF Brackets */}
              <g
                transform={`translate(${boxCx}, ${boxCy}) scale(${frame.subjScale})`}
                filter={frame.subjBlur > 0.15 ? `url(#${subjBlurFilterId})` : undefined}
              >
                {/* Ground shadow */}
                {!frame.isFlatLay && (
                  <ellipse cx="0" cy={y1 + 10} rx="30" ry="5" fill="rgba(0,0,0,0.45)" />
                )}

                {/* Dynamic Side Face (rotates into view on orbit, diag, truck) */}
                {sidePolygon && (
                  <polygon points={sidePolygon} fill="#047857" stroke="#10b981" strokeWidth="1" />
                )}

                {/* Dynamic Top/Bottom Face (rotates into view on tilt, pedestal, low_push) */}
                {topPolygon && (
                  <polygon points={topPolygon} fill="#059669" stroke="#34d399" strokeWidth="1" />
                )}

                {/* Main Front Face */}
                <rect
                  x={x0}
                  y={y0}
                  width={boxW}
                  height={boxH}
                  rx="6"
                  fill="rgba(16, 185, 129, 0.28)"
                  stroke="#34d399"
                  strokeWidth="1.8"
                />

                {/* Target Label */}
                <text x="0" y="3" textAnchor="middle" fill="#ecfdf5" fontSize="8.5" fontWeight="700">
                  {truncateLabel(subjectLabel, 11)}
                </text>

                {/* AF Focus Corner Brackets */}
                {frame.afActive && (
                  <g
                    stroke={frame.focusTarget === "subject" ? "#34d399" : "#64748b"}
                    strokeWidth="1.5"
                    fill="none"
                  >
                    <path d={`M ${x0 - 6} ${y0 - 1} L ${x0 - 6} ${y0 - 6} L ${x0 - 1} ${y0 - 6}`} />
                    <path d={`M ${x1 + 1} ${y0 - 6} L ${x1 + 6} ${y0 - 6} L ${x1 + 6} ${y0 - 1}`} />
                    <path d={`M ${x0 - 6} ${y1 + 1} L ${x0 - 6} ${y1 + 6} L ${x0 - 1} ${y1 + 6}`} />
                    <path d={`M ${x1 + 1} ${y1 + 6} L ${x1 + 6} ${y1 + 6} L ${x1 + 6} ${y1 + 1}`} />
                  </g>
                )}
              </g>

              {/* LAYER 3: Contextual Foreground Occluders & FX */}
              {/* 3A. Foreground Reveal Wall sliding right out of frame */}
              {frame.obstacleType === "reveal_wall" && (
                <g transform={`translate(${frame.revealOffsetX * 145}, 0)`}>
                  <rect x="-12" y="0" width="94" height="240" fill="#1e293b" stroke="#475569" strokeWidth="2" />
                  <line x1="76" y1="0" x2="76" y2="240" stroke="#64748b" strokeWidth="1" />
                  <text
                    x="38"
                    y="124"
                    textAnchor="middle"
                    fill="#94a3b8"
                    fontSize="8.5"
                    fontWeight="600"
                  >
                    ฉากบังหน้า
                  </text>
                </g>
              )}

              {/* 3B. Walkthrough Doorway zooming past edges */}
              {frame.obstacleType === "doorway" && (
                <g
                  transform={`translate(67.5, 120) scale(${frame.doorwayScale}) translate(-67.5, -120)`}
                  opacity={Math.max(0, 1.3 - frame.doorwayScale * 0.45)}
                >
                  <rect x="0" y="0" width="24" height="240" fill="#1e293b" stroke="#475569" strokeWidth="1.5" />
                  <rect x="111" y="0" width="24" height="240" fill="#1e293b" stroke="#475569" strokeWidth="1.5" />
                  <rect x="0" y="0" width="135" height="26" fill="#1e293b" stroke="#475569" strokeWidth="1.5" />
                </g>
              )}

              {/* 3C. Pedestal Vertical Ledge */}
              {frame.obstacleType === "ledge" && (
                <g transform={`translate(0, ${frame.ledgeY})`}>
                  <rect x="0" y="138" width="135" height="120" fill="#1e293b" stroke="#64748b" strokeWidth="2" />
                  <text x="67.5" y="160" textAnchor="middle" fill="#94a3b8" fontSize="8.5" fontWeight="600">
                    ขอบบัง
                  </text>
                </g>
              )}

              {/* 3D. Rack Focus Foreground Prop */}
              {frame.fgPropVisible && (
                <g filter={frame.fgPropBlur > 0.15 ? `url(#${fgBlurFilterId})` : undefined}>
                  <rect
                    x="12"
                    y="148"
                    width="44"
                    height="62"
                    rx="8"
                    fill="#334155"
                    stroke={frame.focusTarget === "foreground" ? "#38bdf8" : "#64748b"}
                    strokeWidth="2"
                  />
                  <text x="34" y="182" textAnchor="middle" fill="#e2e8f0" fontSize="7.5" fontWeight="600">
                    ฉากหน้า
                  </text>
                </g>
              )}

              {/* 3E. Whip Pan Horizontal Speed Streaks */}
              {frame.whipStreakOpacity > 0.02 && (
                <g opacity={frame.whipStreakOpacity}>
                  {[38, 66, 98, 130, 162, 192].map((y, idx) => (
                    <line
                      key={y}
                      x1={idx % 2 === 0 ? "4" : "24"}
                      y1={y}
                      x2={idx % 2 === 0 ? "130" : "118"}
                      y2={y}
                      stroke="#38bdf8"
                      strokeWidth={idx % 2 === 0 ? "2.4" : "1.4"}
                      strokeLinecap="round"
                    />
                  ))}
                </g>
              )}

              {/* Subtle 9:16 Rule-of-Thirds guides */}
              <g stroke="rgba(255,255,255,0.08)" strokeWidth="0.6">
                <line x1="45" y1="4" x2="45" y2="236" />
                <line x1="90" y1="4" x2="90" y2="236" />
                <line x1="4" y1="82" x2="131" y2="82" />
                <line x1="4" y1="158" x2="131" y2="158" />
              </g>
            </g>
          </svg>
        </div>
      </div>

      {/* Controls Bar: Play/Pause, 1.0x / 0.65x Speed Toggle, Timeline Scrubber */}
      <div className="mt-2.5 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setPlaying((p) => !p)}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-800"
          title={playing ? "หยุดชั่วคราว" : "เล่นต่อ"}
        >
          {playing ? <Pause className="h-3.5 w-3.5 text-emerald-400" /> : <Play className="h-3.5 w-3.5 text-emerald-400" />}
          {playing ? "พัก" : "เล่น"}
        </button>

        <button
          type="button"
          onClick={() => setSpeed((s) => (s === 1.0 ? 0.65 : 1.0))}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] font-mono font-semibold text-sky-300 hover:bg-slate-800"
          title="สลับความเร็วจำลอง"
        >
          <Gauge className="h-3.5 w-3.5" />
          {speed === 1.0 ? "1.0x" : "0.65x"}
        </button>

        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(progress * 100)}
          onChange={(e) => {
            const next = Number(e.target.value) / 100;
            setPlaying(false);
            progressRef.current = next;
            setProgress(next);
          }}
          className="h-1.5 flex-1 cursor-pointer appearance-none rounded-lg bg-slate-800 accent-emerald-400"
          aria-label="Timeline scrubber"
        />

        <span className="w-8 text-right font-mono text-[10px] text-slate-400">
          {Math.round(progress * 100)}%
        </span>
      </div>

      {/* Concise Camera Tip */}
      <p className="mt-2 text-[11px] leading-relaxed text-slate-400">{move.shortTip}</p>
    </div>
  );
}
