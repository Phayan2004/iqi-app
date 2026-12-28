import React from "react";
import { Composition } from "remotion";
import { PropertyReel } from "./PropertyReel.jsx";

const FPS = 30;

const SAMPLE_DEFAULT_PROPS = {
  propertyCode: "RE-0564",
  projectName: "RYE ตลาดพลู",
  hookHeadline: "คอนโดแต่งครบ ใกล้ BTS ตลาดพลู",
  priceLabel: "฿12,000/ด.",
  areaLabel: "30 ตร.ม.",
  floorLabel: "ชั้น 4",
  locationLabel: "ตลาดพลู · ธนบุรี",
  ownerPhone: "080-473-5999",
  highlights: ["ใกล้ BTS ตลาดพลู", "เฟอร์นิเจอร์ครบ", "พร้อมเข้าอยู่ทันที"],
  transitStops: [
    { label: "RYE ตลาดพลู", sub: "โครงการ" },
    { label: "BTS ตลาดพลู", sub: "3 นาที" },
    { label: "สาทร / สีลม", sub: "15 นาที" },
  ],
  ctaContact: "ทักแชทแจ้งรหัส RE-0564",
  closingDurationSec: 3.0,
  voiceoverFile: null,
  bgmFile: null,
  sfxWhooshFile: null,
  sfxPopFile: null,
  closingBackdropFile: null,
  closingBackdropType: "none",
  clips: [
    {
      id: "sample_1",
      src: null,
      mediaType: "placeholder",
      durationInFrames: 90,
      hasAudio: false,
      zoneTag: "ห้องนั่งเล่น",
      subtitleText: "คอนโดแต่งครบ 30 ตร.ม. ใกล้ BTS ตลาดพลู พร้อมเข้าอยู่ทันที",
      highlightWords: ["แต่งครบ", "BTS ตลาดพลู"],
      specBadges: ["เฟอร์นิเจอร์ครบชุด", "แสงธรรมชาติโปร่งโล่ง"],
    },
    {
      id: "sample_2",
      src: null,
      mediaType: "placeholder",
      durationInFrames: 90,
      hasAudio: false,
      zoneTag: "ครัว Built-in",
      subtitleText: "โซนครัว Built-in พร้อมเครื่องใช้ไฟฟ้าครบ ใช้งานสะดวกทุกวัน",
      highlightWords: ["ครัว Built-in", "เครื่องใช้ไฟฟ้าครบ"],
      specBadges: ["ครัว Built-in + เตา", "ตู้เย็น + ไมโครเวฟ"],
    },
  ],
};

export const RemotionRoot = () => {
  return (
    <Composition
      id="PropertyReel"
      component={PropertyReel}
      fps={FPS}
      width={1080}
      height={1920}
      durationInFrames={270}
      defaultProps={SAMPLE_DEFAULT_PROPS}
      calculateMetadata={({ props }) => {
        const clipFrames = (props.clips || []).reduce(
          (sum, c) => sum + Math.max(15, Math.round(Number(c.durationInFrames) || 90)),
          0
        );
        const closingFrames = Math.max(
          75,
          Math.round((Number(props.closingDurationSec) || 3.0) * FPS)
        );
        return {
          durationInFrames: Math.max(120, clipFrames + closingFrames),
          fps: FPS,
          width: 1080,
          height: 1920,
        };
      }}
    />
  );
};
