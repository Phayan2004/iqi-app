# IQI Local Hybrid Video Editor (9:16 ไร้ลายน้ำ · Gemini Vision + Remotion + FFmpeg)

ระบบตัดต่อวิดีโออสังหาริมทรัพย์แนวตั้ง **9:16 (1080×1920, 30fps)** แบบรันบนเครื่อง (Local) **ไม่มีลายน้ำ** ใช้ไฟล์ `.env.local` เดิมร่วมกับแอป Next.js (Supabase, Google Drive/Sheets OAuth2, Gemini API) โดยไม่กระทบ Vercel routes

---

## 1. สิ่งที่ต้องมี (ติดตั้งครั้งเดียว)

1. **FFmpeg & FFprobe** — เช็กด้วยคำสั่ง `ffmpeg -version` (ถ้ายังไม่มีให้ติดตั้งด้วยคำสั่งเดียว):
   ```powershell
   winget install --id Gyan.FFmpeg -e --source winget
   ```
2. **ติดตั้งแพ็กเกจ Remotion ของโฟลเดอร์ `video-editor/`** (แยกจาก root เพื่อให้ Vercel deploy เร็ว):
   ```powershell
   cd video-editor
   npm install
   cd ..
   ```
3. **(ไม่บังคับ) เพลงพื้นหลัง BGM**: วางไฟล์ MP3 ชื่อ `video-editor/assets/bgm.mp3` ระบบจะเปิดคลอเบาๆ และ **Auto-Duck** ลดเสียงอัตโนมัติเมื่อมีเสียงพูดหรือ Voiceover (หากมีไฟล์เสียง Voiceover อยู่ใน `01_Raw_Clips` ระบบจะดึงมาปรับระดับเสียงให้เองด้วย)

---

## 2. วิธีรันตัดต่ออัตโนมัติ (คำสั่งเดียวจบ)

รันจากโฟลเดอร์หลักของโปรเจกต์ (`iqi-app`):

```powershell
npm run auto-edit -- --code RE-0525
```

ระบบจะทำงานครบทั้ง 4 ขั้นตอนโดยอัตโนมัติ:
1. **Pull Assets (`pull_assets.js`)**: ดึงข้อมูลทรัพย์ + `storyboard_plan` จาก Supabase และโหลดไฟล์ดิบทั้งหมดจาก Google Drive โฟลเดอร์ `01_Raw_Clips` ลง `video-editor/work/RE-0525/raw/`
2. **Gemini Vision Shot-Selector (`analyze_clips.js`)**: ตรวจความยาวด้วย `ffprobe` + ดึงคีย์เฟรมส่งให้ Gemini Vision เลือกช่วงภาพนิ่งสวย (`trim_start_sec` / `trim_end_sec`), ตัดช่วงเพดานว่าง/กล้องสั่น/ของรก, จัดลำดับ `best_order` เปิดด้วย Hook ที่ดีที่สุด และเขียนซับไตเติลที่ตรงกับภาพจริงลง `video-editor/work/RE-0525/edit_plan.json`
3. **Remotion Full-Bleed Render (`remotion/PropertyReel.jsx`)**: ตัดต่อเต็มจอ 9:16 (ไม่มีแถบเขียวหนาบนล่าง), แบดจ์ IQI + Spec Pill แบบโปร่งใส, Hard Cut คมๆ ไม่มีแสงวาบขาว, ซับไตเติล `Noto Sans Thai` อยู่ใน Safe Zone และ Closing CTA Card ปิดท้าย 2.8 วิ ได้ไฟล์ที่ `video-editor/out/RE-0525_final_9x16.mp4`
4. **Upload Back (`render_and_upload.js`)**: อัปโหลด MP4 ขึ้น Google Drive โฟลเดอร์ `02_Final_Video` และอัปเดตสถานะใน Supabase + Google Sheet เป็น `07_Review_Video` พร้อมส่งแจ้งเตือนทีม B เข้าไปพรีวิวและกด **"ผ่าน → ส่งต่อทีม C"** ในแอป IQI ได้ทันที

---

## 3. โหมดทำงานร่วมกับ Claude / ปรับแต่งก่อนเรนเดอร์ใหม่

### ขั้นตอน A: วิเคราะห์ก่อน ยังไม่เรนเดอร์
```powershell
npm run auto-edit -- --code RE-0525 --analyze-only
```
จากนั้นเปิดไฟล์ `video-editor/work/RE-0525/edit_plan.json` แล้วสั่ง Claude หรือแก้ไขเองได้เลย เช่น:
- *"ช่วยปรับคลิปแรกใน `edit_plan.json` ให้ตัดเริ่มที่ 1.2 วิ และปรับซับไตเติลช็อต 2 ให้สั้นกระชับขึ้น"*
- *"สลับลำดับ `best_order` เอาช็อตวิวระเบียงขึ้นเปิดก่อน"*
- *"ใน `video-editor/remotion/PropertyReel.jsx` ช่วยขยายขนาดตัวหนังสือซับไตเติลเป็น 44px และเปลี่ยนสี Spec Pill เป็นทอง-ดำ"*

### ขั้นตอน B: เรนเดอร์ใหม่ทันทีจาก `edit_plan.json` ที่แก้แล้ว (ไม่ต้องโหลดใหม่)
```powershell
# ทดสอบเรนเดอร์ดูไฟล์ในเครื่องก่อน (ยังไม่อัปโหลดขึ้น Drive)
npm run auto-edit -- --code RE-0525 --reuse-plan --skip-upload

# เมื่อพอใจแล้ว เรนเดอร์และอัปโหลดส่งให้ทีม B ตรวจในแอป
npm run auto-edit -- --code RE-0525 --reuse-plan
```

### เปิด Remotion Studio พรีวิวแบบ Interactive
```powershell
cd video-editor
npm run studio
```
