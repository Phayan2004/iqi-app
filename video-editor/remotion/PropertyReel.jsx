import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  OffthreadVideo,
  Sequence,
  Series,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { loadFont } from "@remotion/google-fonts/NotoSansThai";

const { fontFamily } = loadFont("normal", {
  weights: ["400", "500", "600", "700", "800"],
  subsets: ["thai", "latin"],
});

const CINEMATIC_GRADE = "contrast(1.06) saturate(1.08) brightness(1.02)";

// Helper: Animate first numeric token in a string from 0 -> target value
function animateNumericLabel(label = "", progress = 1) {
  const str = String(label || "");
  const match = str.match(/(\d[\d,]*(?:\.\d+)?)/);
  if (!match) return str;

  const rawNumStr = match[1];
  const hasComma = rawNumStr.includes(",");
  const decimalMatch = rawNumStr.match(/\.(\d+)/);
  const decimals = decimalMatch ? decimalMatch[1].length : 0;
  const targetVal = parseFloat(rawNumStr.replace(/,/g, ""));
  if (!Number.isFinite(targetVal)) return str;

  const currentVal = targetVal * Math.max(0, Math.min(1, progress));
  let formatted =
    decimals > 0
      ? currentVal.toFixed(decimals)
      : String(Math.round(currentVal));

  if (hasComma) {
    const parts = formatted.split(".");
    parts[0] = Number(parts[0]).toLocaleString("en-US");
    formatted = parts.join(".");
  }

  return str.slice(0, match.index) + formatted + str.slice(match.index + rawNumStr.length);
}

// Split a subtitle into 1-2 balanced kinetic phrases for TikTok/Reels pacing
function splitIntoPhrases(text = "") {
  const clean = String(text || "").trim();
  if (!clean) return [];
  if (clean.length <= 36) return [clean];

  const bySpace = clean.split(/\s+/);
  if (bySpace.length >= 4) {
    const mid = Math.ceil(bySpace.length / 2);
    return [bySpace.slice(0, mid).join(" "), bySpace.slice(mid).join(" ")];
  }
  const midChar = Math.floor(clean.length / 2);
  return [clean.slice(0, midChar), clean.slice(midChar)];
}

// Render phrase with Gold (#FBBF24) numbers/prices and Emerald (#34D399) selling keywords
function renderHighlightedPhrase(phrase, highlightWords = []) {
  const escapedHighlights = (highlightWords || [])
    .filter((w) => typeof w === "string" && w.trim().length >= 2)
    .map((w) => w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

  // Match numbers/prices/units OR BTS/MRT/ARL OR Gemini highlightWords
  const numberPattern = "(?:฿?\\d[\\d,]*(?:\\.\\d+)?\\s*(?:ลบ\\.|ล้าน|ตร\\.ม\\.|เมตร|ม\\.|บาท|นาที|สถานี|ห้อง|ชั้น|\\/ด\\.)?)";
  const transitPattern = "(?:BTS|MRT|ARL|BRT)";
  const combinedParts = [numberPattern, transitPattern, ...escapedHighlights];
  const regex = new RegExp(`(${combinedParts.join("|")})`, "gi");

  const segments = phrase.split(regex).filter(Boolean);
  const goldTest = new RegExp(`^(${numberPattern}|${transitPattern})$`, "i");
  const emeraldSet = new Set((highlightWords || []).map((w) => String(w).trim().toLowerCase()));

  return segments.map((seg, idx) => {
    const isGold = goldTest.test(seg.trim());
    const isEmerald = !isGold && emeraldSet.has(seg.trim().toLowerCase());
    const color = isGold ? "#FBBF24" : isEmerald ? "#34D399" : "#FFFFFF";

    return (
      <span
        key={idx}
        style={{
          color,
          display: "inline",
        }}
      >
        {seg}
      </span>
    );
  });
}

// ---------------------------------------------------------------------------
// 1. Animated Hook Intro Overlay (0.0s - 2.8s / frames 0..84)
// ---------------------------------------------------------------------------
const AnimatedHookIntro = ({
  propertyCode,
  projectName,
  hookHeadline,
  areaLabel,
  floorLabel,
  priceLabel,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const HOOK_END = 84; // 2.8s @ 30fps
  if (frame > HOOK_END + 6) return null;

  const enterSpring = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 135 },
  });

  const exitOpacity = interpolate(frame, [HOOK_END - 10, HOOK_END], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const exitY = interpolate(frame, [HOOK_END - 10, HOOK_END], [0, -24], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const pills = [
    areaLabel ? { icon: "📐", label: areaLabel, accent: "emerald" } : null,
    floorLabel ? { icon: "🏢", label: floorLabel, accent: "emerald" } : null,
    priceLabel ? { icon: "💎", label: priceLabel, accent: "gold" } : null,
  ].filter(Boolean);

  return (
    <div
      style={{
        position: "absolute",
        left: 44,
        right: 44,
        top: 230,
        opacity: enterSpring * exitOpacity,
        transform: `translateY(${(1 - enterSpring) * 32 + exitY}px) scale(${0.95 + enterSpring * 0.05})`,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          position: "relative",
          overflow: "hidden",
          borderRadius: 32,
          backgroundColor: "rgba(3, 14, 24, 0.66)",
          backdropFilter: "blur(20px)",
          WebkitBackdropFilter: "blur(20px)",
          border: "1.5px solid rgba(52, 211, 153, 0.55)",
          padding: "30px 34px 32px 34px",
          boxShadow: "0 20px 56px rgba(0, 0, 0, 0.55)",
        }}
      >
        {/* Top luminous gradient hairline */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: 4,
            background: "linear-gradient(90deg, #34D399 0%, #FBBF24 65%, rgba(52,211,153,0.15) 100%)",
          }}
        />

        {/* Mini Tag */}
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 10,
            borderRadius: 999,
            backgroundColor: "rgba(16, 185, 129, 0.16)",
            border: "1px solid rgba(52, 211, 153, 0.45)",
            padding: "7px 20px",
            color: "#6EE7B7",
            fontSize: 22,
            fontWeight: 800,
            letterSpacing: 2.2,
          }}
        >
          <span>✦</span>
          <span>EXCLUSIVE LISTING · IQI</span>
        </div>

        {/* Bold Kinetic Headline */}
        <div
          style={{
            marginTop: 18,
            color: "#FFFFFF",
            fontSize: 54,
            fontWeight: 800,
            lineHeight: 1.22,
            textShadow: "0 4px 18px rgba(0, 0, 0, 0.65)",
          }}
        >
          {hookHeadline || projectName}
        </div>

        {/* Project Name Subtitle */}
        {hookHeadline && projectName && hookHeadline !== projectName && (
          <div
            style={{
              marginTop: 8,
              color: "#CBD5E1",
              fontSize: 30,
              fontWeight: 600,
            }}
          >
            {projectName} · {propertyCode}
          </div>
        )}

        {/* Sequential Animated Price / Area / Floor Counter Pills */}
        {pills.length > 0 && (
          <div
            style={{
              marginTop: 24,
              display: "flex",
              flexWrap: "wrap",
              gap: 14,
            }}
          >
            {pills.map((pill, idx) => {
              const delay = 4 + idx * 4;
              const pillSpring = spring({
                frame: Math.max(0, frame - delay),
                fps,
                config: { damping: 14, stiffness: 185 },
              });
              const countProg = interpolate(frame, [delay, delay + 12], [0, 1], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              });
              const isGold = pill.accent === "gold";

              return (
                <div
                  key={idx}
                  style={{
                    opacity: pillSpring,
                    transform: `translateY(${(1 - pillSpring) * 18}px) scale(${0.88 + pillSpring * 0.12})`,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 10,
                    borderRadius: 18,
                    padding: "12px 22px",
                    backgroundColor: isGold
                      ? "rgba(251, 191, 36, 0.18)"
                      : "rgba(15, 23, 42, 0.72)",
                    border: isGold
                      ? "1.5px solid rgba(251, 191, 36, 0.72)"
                      : "1.5px solid rgba(52, 211, 153, 0.45)",
                    color: isGold ? "#FDE68A" : "#ECFDF5",
                    fontSize: 31,
                    fontWeight: 800,
                  }}
                >
                  <span>{pill.icon}</span>
                  <span>{animateNumericLabel(pill.label, countProg)}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 2. Animated Location / Transit Route Strip (3.2s - 5.4s beat over real footage)
// ---------------------------------------------------------------------------
const TransitRouteStrip = ({ transitStops = [], startFrame = 96, endFrame = 166 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  if (!Array.isArray(transitStops) || transitStops.length < 2) return null;
  if (frame < startFrame || frame > endFrame + 8) return null;

  const localFrame = frame - startFrame;
  const enterSpring = spring({
    frame: localFrame,
    fps,
    config: { damping: 16, stiffness: 130 },
  });
  const exitOpacity = interpolate(frame, [endFrame - 10, endFrame], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Animated SVG route line drawing left -> right
  const lineDraw = interpolate(localFrame, [6, 34], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  // Pulsing pin ripple
  const pulseCycle = (localFrame % 30) / 30;
  const rippleScale = 1 + pulseCycle * 1.4;
  const rippleOpacity = 0.75 * (1 - pulseCycle);

  return (
    <div
      style={{
        position: "absolute",
        left: 44,
        right: 44,
        top: 210,
        opacity: enterSpring * exitOpacity,
        transform: `translateY(${(1 - enterSpring) * -18}px)`,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          borderRadius: 26,
          backgroundColor: "rgba(2, 12, 24, 0.64)",
          backdropFilter: "blur(16px)",
          WebkitBackdropFilter: "blur(16px)",
          border: "1.5px solid rgba(52, 211, 153, 0.42)",
          padding: "20px 28px 22px 28px",
          boxShadow: "0 16px 40px rgba(0, 0, 0, 0.45)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            marginBottom: 16,
          }}
        >
          {/* Pulsing Location Pin */}
          <svg width="28" height="28" viewBox="0 0 28 28">
            <circle
              cx="14"
              cy="14"
              r={5 * rippleScale}
              fill="none"
              stroke="#34D399"
              strokeWidth="2"
              opacity={rippleOpacity}
            />
            <circle cx="14" cy="14" r="5.5" fill="#34D399" />
          </svg>
          <span
            style={{
              color: "#6EE7B7",
              fontSize: 22,
              fontWeight: 800,
              letterSpacing: 1.4,
            }}
          >
            LOCATION & TRANSIT CONNECTION
          </span>
        </div>

        {/* SVG Animated Route Line + Station Nodes */}
        <div style={{ position: "relative" }}>
          <svg
            width="100%"
            height="34"
            viewBox="0 0 900 34"
            style={{ display: "block", marginBottom: 8 }}
          >
            {/* Track background */}
            <line
              x1="44"
              y1="17"
              x2="856"
              y2="17"
              stroke="rgba(148, 163, 184, 0.28)"
              strokeWidth="4"
              strokeLinecap="round"
            />
            {/* Animated glowing route line */}
            <line
              x1="44"
              y1="17"
              x2="856"
              y2="17"
              stroke="#34D399"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeDasharray="820"
              strokeDashoffset={820 * lineDraw}
            />
            {/* Station Dots */}
            {transitStops.map((_, idx) => {
              const cx =
                transitStops.length === 2
                  ? idx === 0
                    ? 44
                    : 856
                  : idx === 0
                  ? 44
                  : idx === 1
                  ? 450
                  : 856;
              const isMid = idx === 1;
              return (
                <g key={idx}>
                  <circle cx={cx} cy="17" r="11" fill="#020617" stroke={isMid ? "#FBBF24" : "#34D399"} strokeWidth="4" />
                  <circle cx={cx} cy="17" r="4.5" fill={isMid ? "#FBBF24" : "#34D399"} />
                </g>
              );
            })}
          </svg>

          {/* Station Labels */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            {transitStops.map((stop, idx) => (
              <div
                key={idx}
                style={{
                  flex: 1,
                  textAlign:
                    idx === 0
                      ? "left"
                      : idx === transitStops.length - 1
                      ? "right"
                      : "center",
                }}
              >
                <div style={{ color: "#FFFFFF", fontSize: 25, fontWeight: 800, lineHeight: 1.2 }}>
                  {stop.label}
                </div>
                {stop.sub && (
                  <div style={{ color: "#FDE68A", fontSize: 21, fontWeight: 600, marginTop: 3 }}>
                    {stop.sub}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 3. Individual Clip Slide (Full-Bleed + Grade + Zone Tag + Left Callouts + Kinetic Subtitles)
// ---------------------------------------------------------------------------
const ClipSlide = ({ clip, index, isHeroHook, hasVoiceover }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const total = Math.max(1, clip.durationInFrames || 90);

  // Subtle Ken Burns motion on images AND gentle cinematic zoom on hero hook video
  const kenBurnsScale = isHeroHook
    ? interpolate(frame, [0, total], [1.0, 1.06], { extrapolateRight: "clamp" })
    : clip.mediaType === "image"
    ? index % 2 === 0
      ? interpolate(frame, [0, total], [1.0, 1.055], { extrapolateRight: "clamp" })
      : interpolate(frame, [0, total], [1.055, 1.0], { extrapolateRight: "clamp" })
    : interpolate(frame, [0, total], [1.0, 1.025], { extrapolateRight: "clamp" });

  const driftX =
    clip.mediaType === "image"
      ? interpolate(frame, [0, total], [index % 2 === 0 ? -10 : 10, index % 2 === 0 ? 10 : -10], {
          extrapolateRight: "clamp",
        })
      : 0;

  // Dynamic Top-Right Zone Tag slide-in on every shot
  const zoneSpring = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 160 },
  });

  // Kinetic Phrase Subtitles (split into 1-2 punchy phrases across clip duration)
  const phrases = splitIntoPhrases(clip.subtitleText || "");
  const phraseDur = phrases.length > 0 ? Math.max(15, Math.floor(total / phrases.length)) : total;
  const activePhraseIdx = Math.min(phrases.length - 1, Math.floor(frame / phraseDur));
  const phraseLocalFrame = frame - activePhraseIdx * phraseDur;
  const activePhrase = phrases[activePhraseIdx] || "";

  const phraseSpring = spring({
    frame: phraseLocalFrame,
    fps,
    config: { damping: 15, stiffness: 210 },
  });

  const mediaSrc = clip.src ? staticFile(clip.src) : null;

  // Hide left callout chips during the big Hook Intro card (first 2.6s of clip 0) so screen stays sleek
  const showSpecCallouts =
    Array.isArray(clip.specBadges) &&
    clip.specBadges.length > 0 &&
    (!isHeroHook || frame > 76);

  return (
    <AbsoluteFill style={{ backgroundColor: "#020617", overflow: "hidden" }}>
      {/* Full-Bleed 100% 9:16 Footage + Gentle Color Grade */}
      {clip.mediaType === "video" && mediaSrc ? (
        <OffthreadVideo
          src={mediaSrc}
          volume={hasVoiceover ? 0.1 : 0.75}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: CINEMATIC_GRADE,
            transform: `scale(${kenBurnsScale})`,
          }}
        />
      ) : clip.mediaType === "image" && mediaSrc ? (
        <Img
          src={mediaSrc}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: CINEMATIC_GRADE,
            transform: `scale(${kenBurnsScale}) translateX(${driftX}px)`,
          }}
        />
      ) : (
        <AbsoluteFill
          style={{
            background: "linear-gradient(155deg, #0f172a 0%, #064e3b 55%, #020617 100%)",
          }}
        />
      )}

      {/* Feathered transparent vignettes for text legibility (NO solid bars) */}
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(2,6,23,0.42) 0%, rgba(2,6,23,0) 20%, rgba(2,6,23,0) 64%, rgba(2,6,23,0.68) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* Top-Right Dynamic Zone Tag Pill (slides in per shot) */}
      {clip.zoneTag && (
        <div
          style={{
            position: "absolute",
            top: 90,
            right: 44,
            opacity: zoneSpring,
            transform: `translateX(${(1 - zoneSpring) * 44}px)`,
            display: "inline-flex",
            alignItems: "center",
            gap: 10,
            borderRadius: 999,
            backgroundColor: "rgba(2, 12, 24, 0.62)",
            backdropFilter: "blur(14px)",
            WebkitBackdropFilter: "blur(14px)",
            border: "1.5px solid rgba(52, 211, 153, 0.55)",
            padding: "10px 24px",
            boxShadow: "0 8px 24px rgba(0, 0, 0, 0.35)",
          }}
        >
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: 999,
              backgroundColor: "#34D399",
              boxShadow: "0 0 10px #34D399",
            }}
          />
          <span style={{ color: "#FFFFFF", fontSize: 25, fontWeight: 700 }}>
            {clip.zoneTag}
          </span>
        </div>
      )}

      {/* Left-Edge Dynamic Spec Callout Chips (synced to shot's spec_badges) */}
      {showSpecCallouts && (
        <div
          style={{
            position: "absolute",
            left: 44,
            bottom: activePhrase ? 430 : 270,
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            gap: 12,
            maxWidth: 740,
          }}
        >
          {clip.specBadges.map((badge, bIdx) => {
            const chipFrame = Math.max(0, (isHeroHook ? frame - 76 : frame) - (5 + bIdx * 6));
            const chipSpring = spring({
              frame: chipFrame,
              fps,
              config: { damping: 16, stiffness: 170 },
            });

            return (
              <div
                key={bIdx}
                style={{
                  opacity: chipSpring,
                  transform: `translateX(${(1 - chipSpring) * -48}px)`,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 14,
                  borderRadius: 16,
                  backgroundColor: "rgba(2, 12, 24, 0.66)",
                  backdropFilter: "blur(14px)",
                  WebkitBackdropFilter: "blur(14px)",
                  border: "1px solid rgba(255, 255, 255, 0.16)",
                  borderLeft: "5px solid #34D399",
                  padding: "12px 24px 12px 18px",
                  color: "#F8FAFC",
                  fontSize: 28,
                  fontWeight: 700,
                  boxShadow: "0 10px 26px rgba(0, 0, 0, 0.4)",
                }}
              >
                <span style={{ color: "#34D399", fontSize: 24 }}>✦</span>
                <span>{badge}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Kinetic Phrase Subtitles (TikTok / Reels Style — Crisp Stroke + Gold/Emerald Highlights, NO Big Black Box) */}
      {activePhrase && (
        <div
          style={{
            position: "absolute",
            left: 44,
            right: 132, // Safe from right-side TikTok/Reels icons
            bottom: 240, // Safe above TikTok/Reels bottom description bar
            opacity: phraseSpring,
            transform: `translateY(${(1 - phraseSpring) * 18}px) scale(${0.93 + phraseSpring * 0.07})`,
            transformOrigin: "left bottom",
          }}
        >
          <div
            style={{
              fontSize: 48,
              fontWeight: 800,
              lineHeight: 1.32,
              color: "#FFFFFF",
              WebkitTextStroke: "8px rgba(2, 6, 23, 0.88)",
              paintOrder: "stroke fill",
              textShadow: "0 6px 22px rgba(0, 0, 0, 0.85)",
              letterSpacing: 0.2,
            }}
          >
            {renderHighlightedPhrase(activePhrase, clip.highlightWords)}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// 4. Luxury End Card / CTA (Last 3.0s)
// ---------------------------------------------------------------------------
const LuxuryEndCard = ({
  propertyCode,
  projectName,
  locationLabel,
  priceLabel,
  ownerPhone,
  highlights = [],
  ctaContact,
  backdropFile,
  backdropType,
  durationInFrames,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const zoom = interpolate(frame, [0, durationInFrames], [1.05, 1.15], {
    extrapolateRight: "clamp",
  });
  const cardSpring = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 125 },
  });
  const priceSpring = spring({
    frame: Math.max(0, frame - 8),
    fps,
    config: { damping: 14, stiffness: 150 },
  });
  const priceCount = interpolate(frame, [6, 30], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const backdropSrc = backdropFile ? staticFile(backdropFile) : null;

  return (
    <AbsoluteFill style={{ backgroundColor: "#021813", overflow: "hidden" }}>
      {/* Blurred slow-zoom backdrop of the best hook shot */}
      {backdropSrc && backdropType === "image" ? (
        <Img
          src={backdropSrc}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: `scale(${zoom})`,
            filter: "blur(22px) brightness(0.36) saturate(1.15)",
          }}
        />
      ) : backdropSrc && backdropType === "video" ? (
        <OffthreadVideo
          src={backdropSrc}
          muted
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: `scale(${zoom})`,
            filter: "blur(22px) brightness(0.36) saturate(1.15)",
          }}
        />
      ) : (
        <AbsoluteFill
          style={{
            background: "radial-gradient(circle at 50% 35%, #064e3b 0%, #020617 100%)",
          }}
        />
      )}

      {/* Deep emerald atmospheric gradient */}
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(180deg, rgba(2, 24, 19, 0.45) 0%, rgba(2, 6, 23, 0.8) 100%)",
        }}
      />

      {/* Center Frosted Luxury CTA Card */}
      <AbsoluteFill
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "0 56px",
        }}
      >
        <div
          style={{
            position: "relative",
            overflow: "hidden",
            width: "100%",
            borderRadius: 42,
            backgroundColor: "rgba(3, 20, 18, 0.78)",
            backdropFilter: "blur(22px)",
            WebkitBackdropFilter: "blur(22px)",
            border: "1.5px solid rgba(52, 211, 153, 0.5)",
            padding: "56px 46px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            gap: 18,
            opacity: cardSpring,
            transform: `scale(${0.92 + cardSpring * 0.08}) translateY(${(1 - cardSpring) * 24}px)`,
            boxShadow: "0 28px 80px rgba(0, 0, 0, 0.6)",
          }}
        >
          {/* Gold-Emerald Top Accent Line */}
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              height: 5,
              background: "linear-gradient(90deg, #34D399 0%, #FBBF24 50%, #34D399 100%)",
            }}
          />

          <div
            style={{
              borderRadius: 999,
              border: "1.5px solid rgba(52, 211, 153, 0.6)",
              backgroundColor: "rgba(16, 185, 129, 0.14)",
              color: "#6EE7B7",
              fontSize: 25,
              fontWeight: 800,
              letterSpacing: 2.5,
              padding: "10px 28px",
            }}
          >
            ✦ EXCLUSIVE LISTING · IQI THAILAND
          </div>

          <div
            style={{
              marginTop: 6,
              color: "#FFFFFF",
              fontSize: 56,
              fontWeight: 800,
              lineHeight: 1.22,
            }}
          >
            {projectName}
          </div>

          {locationLabel && (
            <div style={{ color: "#CBD5E1", fontSize: 33, fontWeight: 500 }}>
              📍 {locationLabel}
            </div>
          )}

          {/* Large Animated Price Reveal */}
          <div
            style={{
              marginTop: 8,
              opacity: priceSpring,
              transform: `scale(${0.86 + priceSpring * 0.14})`,
              color: "#34D399",
              fontSize: 80,
              fontWeight: 800,
              lineHeight: 1.1,
              textShadow: "0 6px 28px rgba(52, 211, 153, 0.38)",
            }}
          >
            {animateNumericLabel(priceLabel, priceCount)}
          </div>

          {/* Key Highlights Row */}
          {Array.isArray(highlights) && highlights.length > 0 && (
            <div
              style={{
                marginTop: 10,
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "center",
                gap: 12,
              }}
            >
              {highlights.slice(0, 3).map((hl, i) => (
                <div
                  key={i}
                  style={{
                    borderRadius: 999,
                    backgroundColor: "rgba(15, 23, 42, 0.72)",
                    border: "1px solid rgba(255, 255, 255, 0.16)",
                    padding: "9px 22px",
                    color: "#E2E8F0",
                    fontSize: 25,
                    fontWeight: 600,
                  }}
                >
                  ✓ {hl}
                </div>
              ))}
            </div>
          )}

          {/* Clear Contact Pills (โทร / LINE / ทักแชท) */}
          <div
            style={{
              marginTop: 22,
              width: "100%",
              display: "flex",
              flexDirection: "column",
              gap: 14,
            }}
          >
            <div
              style={{
                background: "linear-gradient(90deg, #10B981 0%, #34D399 100%)",
                color: "#021813",
                borderRadius: 999,
                padding: "20px 36px",
                fontSize: 33,
                fontWeight: 800,
                boxShadow: "0 12px 32px rgba(16, 185, 129, 0.4)",
              }}
            >
              📩 {ctaContact || `ทักแชทนัดชม · รหัส ${propertyCode}`}
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "center",
                gap: 14,
              }}
            >
              <div
                style={{
                  flex: 1,
                  borderRadius: 999,
                  backgroundColor: "rgba(15, 23, 42, 0.8)",
                  border: "1.5px solid rgba(251, 191, 36, 0.55)",
                  color: "#FDE68A",
                  padding: "14px 20px",
                  fontSize: 26,
                  fontWeight: 700,
                }}
              >
                📞 {ownerPhone ? `โทร ${ownerPhone}` : "โทรนัดชม"}
              </div>
              <div
                style={{
                  flex: 1,
                  borderRadius: 999,
                  backgroundColor: "rgba(15, 23, 42, 0.8)",
                  border: "1.5px solid rgba(52, 211, 153, 0.55)",
                  color: "#6EE7B7",
                  padding: "14px 20px",
                  fontSize: 26,
                  fontWeight: 700,
                }}
              >
                💬 LINE · {propertyCode}
              </div>
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------------------
// Main Composition: PropertyReel (1080x1920, 30fps)
// ---------------------------------------------------------------------------
export const PropertyReel = ({
  propertyCode,
  projectName,
  hookHeadline,
  priceLabel,
  areaLabel,
  floorLabel,
  locationLabel,
  ownerPhone = "",
  highlights = [],
  transitStops = [],
  ctaContact,
  closingDurationSec = 3.0,
  voiceoverFile = null,
  bgmFile = null,
  sfxWhooshFile = null,
  sfxPopFile = null,
  closingBackdropFile = null,
  closingBackdropType = "none",
  clips = [],
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  // Compute start frames of each clip (for SFX placement & total footage duration)
  let running = 0;
  const clipOffsets = clips.map((c) => {
    const start = running;
    const dur = Math.max(15, Math.round(Number(c.durationInFrames) || 90));
    running += dur;
    return { start, dur };
  });
  const footageFrames = running;
  const closingFrames = Math.max(75, Math.round(closingDurationSec * fps));

  // Persistent Top-Left Frosted IQI Brand Header
  const brandOpacity = interpolate(
    frame,
    [0, 10, Math.max(10, footageFrames - 8), footageFrames],
    [0, 1, 1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  // Auto-duck BGM volume smoothly
  const hasAnyClipAudio = clips.some((c) => c.hasAudio);
  const getBgmVolume = (f) => {
    const fadeIn = interpolate(f, [0, 18], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const fadeOut = interpolate(
      f,
      [Math.max(0, durationInFrames - 24), durationInFrames],
      [1, 0],
      { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
    );
    const isClosing = f >= footageFrames;
    const baseLevel = isClosing
      ? 0.22
      : voiceoverFile
      ? 0.08
      : hasAnyClipAudio
      ? 0.1
      : 0.18;
    return baseLevel * fadeIn * fadeOut;
  };

  // Show Transit Route Strip around 3.2s..5.5s (only if footage is long enough)
  const transitStart = Math.min(96, Math.max(86, footageFrames - 80));
  const transitEnd = Math.min(footageFrames - 10, transitStart + 68);

  return (
    <AbsoluteFill style={{ fontFamily, backgroundColor: "#020617" }}>
      {/* Main Hard-Cut Video Sequence + Luxury End Card */}
      <Series>
        {clips.map((clip, idx) => (
          <Series.Sequence
            key={clip.id || idx}
            durationInFrames={clipOffsets[idx].dur}
          >
            <ClipSlide
              clip={clip}
              index={idx}
              isHeroHook={idx === 0}
              hasVoiceover={Boolean(voiceoverFile)}
            />
          </Series.Sequence>
        ))}

        <Series.Sequence durationInFrames={closingFrames}>
          <LuxuryEndCard
            propertyCode={propertyCode}
            projectName={projectName}
            locationLabel={locationLabel}
            priceLabel={priceLabel}
            ownerPhone={ownerPhone}
            highlights={highlights}
            ctaContact={ctaContact}
            backdropFile={closingBackdropFile}
            backdropType={closingBackdropType}
            durationInFrames={closingFrames}
          />
        </Series.Sequence>
      </Series>

      {/* Persistent Minimal Brand Header (Top-Left Frosted IQI Badge) */}
      {frame < footageFrames && (
        <div
          style={{
            position: "absolute",
            top: 90,
            left: 44,
            opacity: brandOpacity,
            display: "inline-flex",
            alignItems: "center",
            gap: 12,
            borderRadius: 999,
            backgroundColor: "rgba(2, 12, 24, 0.62)",
            backdropFilter: "blur(14px)",
            WebkitBackdropFilter: "blur(14px)",
            border: "1.5px solid rgba(255, 255, 255, 0.18)",
            padding: "9px 22px 9px 12px",
            boxShadow: "0 8px 24px rgba(0, 0, 0, 0.35)",
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              borderRadius: 999,
              backgroundColor: "#10B981",
              color: "#021813",
              fontSize: 22,
              fontWeight: 800,
              padding: "4px 14px",
              letterSpacing: 0.6,
            }}
          >
            IQI
          </div>
          <span
            style={{
              color: "#F8FAFC",
              fontSize: 24,
              fontWeight: 700,
              letterSpacing: 0.5,
            }}
          >
            {propertyCode}
          </span>
        </div>
      )}

      {/* 1. Animated Glassmorphism Hook Intro (0.0s - 2.8s) */}
      <AnimatedHookIntro
        propertyCode={propertyCode}
        projectName={projectName}
        hookHeadline={hookHeadline}
        areaLabel={areaLabel}
        floorLabel={floorLabel}
        priceLabel={priceLabel}
      />

      {/* 2. Animated Location / Transit Route Strip (~3.2s - 5.5s beat) */}
      {transitEnd > transitStart + 25 && (
        <TransitRouteStrip
          transitStops={transitStops}
          startFrame={transitStart}
          endFrame={transitEnd}
        />
      )}

      {/* Optional Normalized Voiceover Track */}
      {voiceoverFile && <Audio src={staticFile(voiceoverFile)} volume={1.0} />}

      {/* Optional Auto-Ducked Background Music */}
      {bgmFile && <Audio src={staticFile(bgmFile)} volume={getBgmVolume} loop />}

      {/* Optional Subtle Whoosh SFX on Hook & Hard Cuts (graceful fallback if omitted) */}
      {sfxWhooshFile &&
        clipOffsets.map((off, idx) => (
          <Sequence key={`whoosh_${idx}`} from={off.start} durationInFrames={24}>
            <Audio src={staticFile(sfxWhooshFile)} volume={0.16} />
          </Sequence>
        ))}

      {/* Optional Subtle Pop SFX when Hook Counter Pills Pop In */}
      {sfxPopFile && (
        <Sequence from={10} durationInFrames={18}>
          <Audio src={staticFile(sfxPopFile)} volume={0.14} />
        </Sequence>
      )}
    </AbsoluteFill>
  );
};
