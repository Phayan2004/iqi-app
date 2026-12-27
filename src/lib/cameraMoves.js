// 21 Standardized Camera Moves for IQI Team B Production Simulator
// Grouped into 4 categories with Schematic (Top-Down / Side View) + 9:16 3-Layer Depth Physics

export const CAMERA_MOVE_CATEGORIES = [
  { id: "walk_slide", label: "เดิน / สไลด์", count: 6 },
  { id: "pan_tilt", label: "แพน / เงย-ก้ม", count: 5 },
  { id: "reveal_arc", label: "เปิดตัว / โค้ง / ผสม", count: 5 },
  { id: "vertical_detail", label: "แนวตั้ง / ดีเทล", count: 5 },
];

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function angleDeg(x1, y1, x2, y2) {
  return (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
}

export const CAMERA_MOVES = [
  // =========================================================================
  // 1. เดิน / สไลด์ (6)
  // =========================================================================
  {
    id: "push",
    name: "Push-In",
    thaiName: "เดินตรงเข้าหาเป้าหมาย",
    category: "walk_slide",
    viewMode: "top",
    obstacleType: null,
    shortTip: "ก้าวนิ่งระดับอก เดินตรงเข้าหาเป้าหมายช้าๆ เพื่อดึงสายตา",
  },
  {
    id: "pull",
    name: "Pull-Back",
    thaiName: "เดินถอยหลังเปิดพื้นที่",
    category: "walk_slide",
    viewMode: "top",
    obstacleType: null,
    shortTip: "เริ่มใกล้เป้าหมายแล้วค่อยๆ เดินถอยเพื่อเปิดให้เห็นสเปซรอบห้อง",
  },
  {
    id: "truck_lr",
    name: "Truck L→R",
    thaiName: "สไลด์ข้าง ซ้าย→ขวา",
    category: "walk_slide",
    viewMode: "top",
    obstacleType: null,
    shortTip: "เลื่อนตัวขนานจากซ้ายไปขวา หันหน้ากล้องตรง ให้ฉากหลังเกิดมิติ Parallax",
  },
  {
    id: "truck_rl",
    name: "Truck R→L",
    thaiName: "สไลด์ข้าง ขวา→ซ้าย",
    category: "walk_slide",
    viewMode: "top",
    obstacleType: null,
    shortTip: "เลื่อนตัวขนานจากขวาไปซ้าย หันหน้ากล้องตรง คุมระดับกล้องให้นิ่ง",
  },
  {
    id: "diag",
    name: "Diagonal Push",
    thaiName: "เดินเฉียง 45° เข้าหาเป้าหมาย",
    category: "walk_slide",
    viewMode: "top",
    obstacleType: null,
    shortTip: "เดินเฉียงเข้ามุมเป้าหมาย โชว์ทั้งด้านหน้าและด้านข้างให้ดูมีมิติ",
  },
  {
    id: "low_push",
    name: "Low-Angle Push",
    thaiName: "เดินมุมต่ำเข้าหาเป้าหมาย",
    category: "walk_slide",
    viewMode: "side",
    obstacleType: null,
    shortTip: "ลดกล้องระดับเข่า-เอวแล้วเดินเข้า ทำให้ห้องดูโปร่งและโอ่อ่าขึ้น",
  },

  // =========================================================================
  // 2. แพน / เงย-ก้ม (5)
  // =========================================================================
  {
    id: "pan_lr",
    name: "Pan L→R",
    thaiName: "แพนกล้อง ซ้าย→ขวา",
    category: "pan_tilt",
    viewMode: "top",
    obstacleType: null,
    shortTip: "ยืนอยู่กับที่ หมุนลำตัว/ข้อมือช้าๆ จากซ้ายไปขวาอย่างสม่ำเสมอ",
  },
  {
    id: "pan_rl",
    name: "Pan R→L",
    thaiName: "แพนกล้อง ขวา→ซ้าย",
    category: "pan_tilt",
    viewMode: "top",
    obstacleType: null,
    shortTip: "ยืนอยู่กับที่ หมุนกล้องช้าๆ จากขวาไปซ้าย ไม่สะบัดช่วงท้าย",
  },
  {
    id: "tilt_up",
    name: "Tilt Up",
    thaiName: "เงยกล้องขึ้นช้าๆ",
    category: "pan_tilt",
    viewMode: "side",
    obstacleType: null,
    shortTip: "ยืนนิ่งแล้วค่อยๆ เงยหน้ากล้องขึ้น โชว์ความสูงฝ้าหรือวิวตึก",
  },
  {
    id: "tilt_down",
    name: "Tilt Down",
    thaiName: "ก้มกล้องลงช้าๆ",
    category: "pan_tilt",
    viewMode: "side",
    obstacleType: null,
    shortTip: "เริ่มจากด้านบนแล้วค่อยๆ ก้มลงสู่เป้าหมาย (ระวังอย่าแช่เพดานว่าง)",
  },
  {
    id: "whip_pan",
    name: "Whip Pan Transition",
    thaiName: "สะบัดกล้องเร็วเปลี่ยนฉาก",
    category: "pan_tilt",
    viewMode: "top",
    obstacleType: null,
    shortTip: "จับเป้าหมายนิ่ง 2 วิ แล้วสะบัดขวาเร็วตอนจบเพื่อตัดต่อเชื่อมช็อตถัดไป",
  },

  // =========================================================================
  // 3. เปิดตัว / โค้ง / ผสม (5)
  // =========================================================================
  {
    id: "reveal",
    name: "Foreground Reveal",
    thaiName: "สไลด์พ้นฉากบังหน้าเปิดตัว",
    category: "reveal_arc",
    viewMode: "top",
    obstacleType: "reveal_wall",
    shortTip: "เริ่มหลังขอบผนัง/ม่าน แล้วสไลด์ออกขวาเพื่อเปิดตัวเป้าหมายอย่างว้าว",
  },
  {
    id: "orbit",
    name: "Orbit / Arc",
    thaiName: "เดินโค้งรอบเป้าหมาย",
    category: "reveal_arc",
    viewMode: "top",
    obstacleType: null,
    shortTip: "เดินเป็นวงโค้งรอบเป้าหมายโดยล็อกหน้ากล้องเล็งเป้าหมายไว้กลางเฟรมตลอด",
  },
  {
    id: "walkthrough",
    name: "POV Walkthrough",
    thaiName: "เดินทะลุกรอบประตูเข้าห้อง",
    category: "reveal_arc",
    viewMode: "top",
    obstacleType: "doorway",
    shortTip: "เดินผ่านกรอบทางเข้าตรงสู่เป้าหมาย ให้ความรู้สึกเหมือนคนดูเดินเข้าห้องจริง",
  },
  {
    id: "push_tilt_up",
    name: "Push-In + Tilt Up",
    thaiName: "เดินเข้าพร้อมเงยขึ้น",
    category: "reveal_arc",
    viewMode: "side",
    obstacleType: null,
    shortTip: "เดินตรงเข้าหาเป้าหมายพร้อมค่อยๆ เงยหน้ากล้อง โชว์ความโปร่งและวิว",
  },
  {
    id: "pull_tilt_down",
    name: "Pull-Back + Tilt Down",
    thaiName: "เดินถอยพร้อมก้มลง",
    category: "reveal_arc",
    viewMode: "side",
    obstacleType: null,
    shortTip: "ถอยหลังพร้อมก้มมุมเล็กน้อย เพื่อเชื่อมวิว/จุดเด่นเข้ากับพื้นที่ใช้สอย",
  },

  // =========================================================================
  // 4. แนวตั้ง / ดีเทล (5)
  // =========================================================================
  {
    id: "pedestal_up",
    name: "Pedestal Up",
    thaiName: "ยกกล้องขึ้นตรงๆ พ้นขอบบัง",
    category: "vertical_detail",
    viewMode: "side",
    obstacleType: "ledge",
    shortTip: "ย่อตัวเริ่มหลังขอบเคาน์เตอร์/ระเบียง แล้วค่อยๆ ยกกล้องขึ้นตรงๆ แนวดิ่ง",
  },
  {
    id: "pedestal_down",
    name: "Pedestal Down",
    thaiName: "ลดกล้องลงตรงๆ แนวดิ่ง",
    category: "vertical_detail",
    viewMode: "side",
    obstacleType: "ledge",
    shortTip: "เริ่มระดับสายตาแล้วค่อยๆ ย่อตัวลดกล้องลงตรงๆ ให้ได้มิติด้านล่าง",
  },
  {
    id: "static",
    name: "Static Detail",
    thaiName: "ตั้งกล้องนิ่งโฟกัสดีเทล",
    category: "vertical_detail",
    viewMode: "top",
    obstacleType: null,
    shortTip: "ถือกล้องนิ่งสนิท (หรือตั้งขาตั้ง) แตะล็อกโฟกัสที่เป้าหมายโชว์ความคมชัด",
  },
  {
    id: "rack_focus",
    name: "Rack Focus",
    thaiName: "ดึงโฟกัส ฉากหน้า → เป้าหมาย",
    category: "vertical_detail",
    viewMode: "top",
    obstacleType: "fg_prop",
    shortTip: "ถือกล้องนิ่ง แตะโฟกัสที่ฉากหน้าใกล้ก่อน แล้วแตะย้ายโฟกัสไปเป้าหมายด้านหลัง",
  },
  {
    id: "top_down",
    name: "Top-Down 90° Slide",
    thaiName: "ถ่ายมุมกด 90° เลื่อนขนาน",
    category: "vertical_detail",
    viewMode: "side",
    obstacleType: null,
    shortTip: "คว่ำกล้องขนานพื้น 90° เหนือเป้าหมาย แล้วเลื่อนแขนเรียบๆ ด้านข้าง",
  },
];

export const CAMERA_MOVE_MAP = Object.fromEntries(CAMERA_MOVES.map((m) => [m.id, m]));
export const CAMERA_MOVE_IDS = CAMERA_MOVES.map((m) => m.id);

export function getCameraMove(moveId) {
  return CAMERA_MOVE_MAP[moveId] || CAMERA_MOVE_MAP.push;
}

/**
 * Computes deterministic frame kinematics for both:
 * - Schematic panel (200 x 170 SVG coordinate space)
 * - 9:16 Phone Viewfinder (3-layer depth physics)
 *
 * @param {string} moveId
 * @param {number} rawT normalized timeline [0..1]
 */
export function computeCameraFrame(moveId, rawT) {
  const move = getCameraMove(moveId);
  const t = Math.max(0, Math.min(1, rawT));
  const e = easeInOut(t);

  // Default state
  const state = {
    viewMode: move.viewMode,
    obstacleType: move.obstacleType,
    // Schematic (200x170)
    targetX: move.viewMode === "side" ? 148 : 100,
    targetY: move.viewMode === "side" ? 96 : 42,
    camX: move.viewMode === "side" ? 42 : 100,
    camY: move.viewMode === "side" ? 96 : 138,
    aimDeg: move.viewMode === "side" ? 0 : -90,
    fovSpread: 28,
    pathD: "",
    arrowEnd: null, // { x, y, angle }
    // Viewfinder 3-layer depth physics
    isFlatLay: false,
    bgX: 0,
    bgY: 0,
    bgScale: 1,
    subjX: 0,
    subjY: 0,
    subjScale: 1,
    sideFaceRatio: 0, // -1 (left face visible) .. +1 (right face visible)
    topFaceRatio: 0, // -1 (underside visible) .. +1 (top visible)
    subjBlur: 0,
    fgPropBlur: 0,
    fgPropVisible: false,
    revealOffsetX: 0, // 0 = covering left half, 1 = slid completely out of frame
    doorwayScale: 1, // 1 = far doorway, 2.8 = passed through edges
    ledgeY: 0, // vertical offset for foreground ledge
    whipStreakOpacity: 0,
    afActive: true,
    focusTarget: "subject", // "subject" | "foreground"
  };

  switch (move.id) {
    case "push": {
      state.camX = 100;
      state.camY = lerp(142, 86, e);
      state.aimDeg = -90;
      state.pathD = "M 100 142 L 100 86";
      state.arrowEnd = { x: 100, y: 86, angle: -90 };
      state.bgScale = lerp(0.95, 1.12, e);
      state.subjScale = lerp(0.76, 1.28, e);
      break;
    }
    case "pull": {
      state.camX = 100;
      state.camY = lerp(84, 144, e);
      state.aimDeg = -90;
      state.pathD = "M 100 84 L 100 144";
      state.arrowEnd = { x: 100, y: 144, angle: 90 };
      state.bgScale = lerp(1.14, 0.94, e);
      state.subjScale = lerp(1.28, 0.74, e);
      break;
    }
    case "truck_lr": {
      state.camX = lerp(42, 158, e);
      state.camY = 128;
      state.aimDeg = -90;
      state.pathD = "M 42 128 L 158 128";
      state.arrowEnd = { x: 158, y: 128, angle: 0 };
      // True parallax: background moves slower than subject
      state.bgX = lerp(10, -10, e);
      state.subjX = lerp(24, -24, e);
      state.sideFaceRatio = lerp(-0.55, 0.55, e);
      break;
    }
    case "truck_rl": {
      state.camX = lerp(158, 42, e);
      state.camY = 128;
      state.aimDeg = -90;
      state.pathD = "M 158 128 L 42 128";
      state.arrowEnd = { x: 42, y: 128, angle: 180 };
      state.bgX = lerp(-10, 10, e);
      state.subjX = lerp(-24, 24, e);
      state.sideFaceRatio = lerp(0.55, -0.55, e);
      break;
    }
    case "diag": {
      state.camX = lerp(40, 86, e);
      state.camY = lerp(142, 82, e);
      state.aimDeg = angleDeg(state.camX, state.camY, state.targetX, state.targetY);
      state.pathD = "M 40 142 L 86 82";
      state.arrowEnd = { x: 86, y: 82, angle: angleDeg(40, 142, 86, 82) };
      state.bgX = lerp(14, -6, e);
      state.bgScale = lerp(0.96, 1.12, e);
      state.subjX = lerp(12, -2, e);
      state.subjScale = lerp(0.76, 1.24, e);
      state.sideFaceRatio = lerp(-0.8, -0.25, e);
      break;
    }
    case "low_push": {
      state.targetX = 152;
      state.targetY = 82;
      state.camX = lerp(34, 96, e);
      state.camY = 132;
      state.aimDeg = angleDeg(state.camX, state.camY, state.targetX, state.targetY);
      state.pathD = "M 34 132 L 96 132";
      state.arrowEnd = { x: 96, y: 132, angle: 0 };
      state.bgY = lerp(10, 18, e);
      state.bgScale = lerp(0.95, 1.15, e);
      state.subjY = lerp(-8, -16, e);
      state.subjScale = lerp(0.8, 1.32, e);
      state.topFaceRatio = -0.6;
      break;
    }
    case "pan_lr": {
      state.camX = 100;
      state.camY = 132;
      state.aimDeg = lerp(-128, -52, e);
      state.pathD = "M 68 96 A 48 48 0 0 1 132 96";
      state.arrowEnd = { x: 132, y: 96, angle: 35 };
      // Equal rotation speed on bg and subject
      const shift = lerp(34, -34, e);
      state.bgX = shift;
      state.subjX = shift;
      break;
    }
    case "pan_rl": {
      state.camX = 100;
      state.camY = 132;
      state.aimDeg = lerp(-52, -128, e);
      state.pathD = "M 132 96 A 48 48 0 0 0 68 96";
      state.arrowEnd = { x: 68, y: 96, angle: 145 };
      const shift = lerp(-34, 34, e);
      state.bgX = shift;
      state.subjX = shift;
      break;
    }
    case "tilt_up": {
      state.targetX = 148;
      state.targetY = 86;
      state.camX = 48;
      state.camY = 104;
      state.aimDeg = lerp(26, -34, e);
      state.pathD = "M 92 128 A 50 50 0 0 0 92 70";
      state.arrowEnd = { x: 92, y: 70, angle: -115 };
      const shiftY = lerp(-36, 36, e);
      state.bgY = shiftY;
      state.subjY = shiftY;
      state.topFaceRatio = lerp(0.35, -0.45, e);
      break;
    }
    case "tilt_down": {
      state.targetX = 148;
      state.targetY = 92;
      state.camX = 48;
      state.camY = 76;
      state.aimDeg = lerp(-26, 30, e);
      state.pathD = "M 92 56 A 50 50 0 0 1 92 114";
      state.arrowEnd = { x: 92, y: 114, angle: 115 };
      const shiftY = lerp(36, -36, e);
      state.bgY = shiftY;
      state.subjY = shiftY;
      state.topFaceRatio = lerp(-0.35, 0.45, e);
      break;
    }
    case "whip_pan": {
      state.camX = 100;
      state.camY = 132;
      // Hold steady 0..0.68, then whip fast right 0.68..1.0
      const whipT = t < 0.68 ? 0 : Math.pow((t - 0.68) / 0.32, 2.2);
      state.aimDeg = lerp(-90, -18, whipT);
      state.pathD = "M 100 84 A 48 48 0 0 1 146 116";
      state.arrowEnd = { x: 146, y: 116, angle: 55 };
      const shift = lerp(0, -82, whipT);
      state.bgX = shift;
      state.subjX = shift;
      state.whipStreakOpacity = whipT > 0.08 ? Math.min(0.95, whipT * 1.15) : 0;
      state.subjBlur = whipT > 0.15 ? whipT * 5.5 : 0;
      state.afActive = whipT < 0.1;
      break;
    }
    case "reveal": {
      // Camera slides right from behind foreground wall to reveal subject
      state.camX = lerp(42, 118, e);
      state.camY = 132;
      state.aimDeg = -90;
      state.pathD = "M 42 132 L 118 132";
      state.arrowEnd = { x: 118, y: 132, angle: 0 };
      state.bgX = lerp(8, -8, e);
      state.subjX = lerp(12, -4, e);
      state.sideFaceRatio = lerp(-0.35, 0.2, e);
      // Wall starts covering left/center of frame and slides right out of view
      state.revealOffsetX = e;
      break;
    }
    case "orbit": {
      // Arc around target keeping camera locked on target
      const theta = lerp(Math.PI * 0.82, Math.PI * 0.18, e);
      const radius = 84;
      state.targetX = 100;
      state.targetY = 54;
      state.camX = state.targetX + Math.cos(theta) * radius;
      state.camY = state.targetY + Math.sin(theta) * radius;
      state.aimDeg = angleDeg(state.camX, state.camY, state.targetX, state.targetY);
      const sx = state.targetX + Math.cos(Math.PI * 0.82) * radius;
      const sy = state.targetY + Math.sin(Math.PI * 0.82) * radius;
      const ex = state.targetX + Math.cos(Math.PI * 0.18) * radius;
      const ey = state.targetY + Math.sin(Math.PI * 0.18) * radius;
      state.pathD = `M ${sx.toFixed(1)} ${sy.toFixed(1)} A ${radius} ${radius} 0 0 0 ${ex.toFixed(1)} ${ey.toFixed(1)}`;
      state.arrowEnd = { x: ex, y: ey, angle: -42 };
      // Background sweeps opposite while subject stays centered & rotates 3D side face
      state.bgX = lerp(-36, 36, e);
      state.subjX = 0;
      state.sideFaceRatio = lerp(-0.95, 0.95, e);
      break;
    }
    case "walkthrough": {
      state.camX = 100;
      state.camY = lerp(152, 78, e);
      state.aimDeg = -90;
      state.pathD = "M 100 152 L 100 78";
      state.arrowEnd = { x: 100, y: 78, angle: -90 };
      state.bgScale = lerp(0.92, 1.18, e);
      state.subjScale = lerp(0.68, 1.24, e);
      state.doorwayScale = lerp(0.92, 2.75, e);
      break;
    }
    case "push_tilt_up": {
      state.targetX = 152;
      state.targetY = 66;
      state.camX = lerp(34, 96, e);
      state.camY = 122;
      state.aimDeg = lerp(8, -32, e);
      state.pathD = "M 34 122 L 96 122";
      state.arrowEnd = { x: 96, y: 122, angle: -18 };
      state.bgScale = lerp(0.95, 1.15, e);
      state.bgY = lerp(-18, 26, e);
      state.subjScale = lerp(0.8, 1.25, e);
      state.subjY = lerp(-20, 22, e);
      state.topFaceRatio = lerp(0.15, -0.5, e);
      break;
    }
    case "pull_tilt_down": {
      state.targetX = 152;
      state.targetY = 104;
      state.camX = lerp(96, 34, e);
      state.camY = 68;
      state.aimDeg = lerp(-12, 26, e);
      state.pathD = "M 96 68 L 34 68";
      state.arrowEnd = { x: 34, y: 68, angle: 162 };
      state.bgScale = lerp(1.16, 0.94, e);
      state.bgY = lerp(22, -22, e);
      state.subjScale = lerp(1.25, 0.78, e);
      state.subjY = lerp(20, -18, e);
      state.topFaceRatio = lerp(-0.2, 0.5, e);
      break;
    }
    case "pedestal_up": {
      state.targetX = 150;
      state.targetY = 80;
      state.camX = 48;
      state.camY = lerp(136, 62, e);
      state.aimDeg = 0;
      state.pathD = "M 48 136 L 48 62";
      state.arrowEnd = { x: 48, y: 62, angle: -90 };
      state.bgY = lerp(-12, 14, e);
      state.subjY = lerp(-14, 16, e);
      state.topFaceRatio = lerp(-0.35, 0.45, e);
      // Foreground ledge moves downward out of frame as camera rises
      state.ledgeY = lerp(0, 120, e);
      break;
    }
    case "pedestal_down": {
      state.targetX = 150;
      state.targetY = 92;
      state.camX = 48;
      state.camY = lerp(56, 134, e);
      state.aimDeg = 0;
      state.pathD = "M 48 56 L 48 134";
      state.arrowEnd = { x: 48, y: 134, angle: 90 };
      state.bgY = lerp(14, -14, e);
      state.subjY = lerp(16, -16, e);
      state.topFaceRatio = lerp(0.45, -0.35, e);
      // Ledge rises up into bottom foreground
      state.ledgeY = lerp(120, 12, e);
      break;
    }
    case "static": {
      state.camX = 100;
      state.camY = 122;
      state.aimDeg = -90;
      state.pathD = "";
      state.arrowEnd = null;
      // Subtle breathing micro-stability + AF lock pulse
      state.subjScale = 1.05 + Math.sin(t * Math.PI * 2) * 0.015;
      break;
    }
    case "rack_focus": {
      state.camX = 100;
      state.camY = 138;
      state.aimDeg = -90;
      state.pathD = "M 100 116 L 100 62";
      state.arrowEnd = { x: 100, y: 62, angle: -90 };
      state.fgPropVisible = true;
      // 0..0.45 foreground sharp / subject blurred -> 0.55..1.0 subject sharp / foreground blurred
      const focusShift = t < 0.35 ? 0 : t > 0.65 ? 1 : easeInOut((t - 0.35) / 0.3);
      state.subjBlur = lerp(4.2, 0, focusShift);
      state.fgPropBlur = lerp(0, 4.5, focusShift);
      state.focusTarget = focusShift < 0.5 ? "foreground" : "subject";
      break;
    }
    case "top_down": {
      state.targetX = 110;
      state.targetY = 136;
      state.camX = lerp(60, 156, e);
      state.camY = 44;
      state.aimDeg = 90;
      state.pathD = "M 60 44 L 156 44";
      state.arrowEnd = { x: 156, y: 44, angle: 0 };
      state.isFlatLay = true;
      state.bgX = lerp(18, -18, e);
      state.subjX = lerp(22, -22, e);
      state.subjScale = 1.06;
      break;
    }
    default:
      break;
  }

  return state;
}
