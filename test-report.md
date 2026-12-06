# Laporan Hasil Pengujian — ErgoPulse (Smart Ergonomic Study/Work Companion)

| | |
|---|---|
| **Tanggal / waktu uji** | 6 Desember 2026, 09:45–10:15 WIB |
| **Environment** | Windows 11, Python 3.14.7 (backend `.venv`, FastAPI + Pydantic 2), Node 24.19.0, Vite 6 |
| **Backend yang diuji** | `uvicorn app.main:app` di `http://127.0.0.1:8000` — dijalankan **DENGAN `backend/.env`** → `GET /health` → `"supabase": true`, DeepSeek terkonfigurasi |
| **Frontend yang diuji** | Dev server Vite `http://localhost:5173` (sudah berjalan) + `npm run build` + `npm run lint` + 3 selfcheck bawaan repo |
| **Akun uji** | `demo@ergopulse.app` / `ErgoPulseDemo2026!` (dari `.env`) — **login Supabase nyata BERHASIL** (user `e92c42b6-…-12b6907`) |
| **Metode** | HTTP request nyata (httpx) termasuk login Supabase, tulis-baca DB nyata, pemanggilan LLM live; pytest; selfcheck FE via `node --experimental-strip-types`; `tsc -b && vite build`; `eslint .` |

---

## 1. Ringkasan Eksekutif

- **28 probe HTTP live** (termasuk login Supabase, tulis-baca DB nyata, dan **panggilan AI live**) → **27 PASS · 1 FAIL**.
- **126 test pytest** → **126 PASS** (setelah 1 perbaikan isolasi env, lihat F-4).
- **3 selfcheck FE bawaan repo** (`selfcheck-micro-exercise`, `selfcheck-leaderboard`, `selfcheck-posture`) → **semua PASS**.
- **Pipeline FE**: `tsc -b && vite build` ✓ (7,5 s) · `eslint .` ✓ (exit 0) · 6 route dev server → 200.
- **AI Coach live: BERFUNGSI.** `POST /api/ai-coach` dengan `DEEPSEEK_API_KEY` → `source="ai"`, jawaban Bahasa Indonesia valid 3 poin, latensi terukur **12,39 s** (panggilan kedua 0,28 s).
- **Dua bug baru ditemukan dan sudah diperbaiki saat pengujian ini**: (1) timeout FE 10 detik memutus request AI yang butuh 9–30 detik, (2) badge FE salah label "Gemini 2.5 Flash" padahal provider live DeepSeek.
- **Satu kegagalan tersisa (F-1, MEDIUM, konfigurasi)**: seluruh alur buat/gabung grup (Fitur 7) ditolak RLS karena `SUPABASE_SERVICE_ROLE_KEY` berisi *publishable key*, bukan *service role/secret key*. Bukan bug kode.
- **Status vs laporan 5 Desember**: BUG-1 (`/micro-exercise` tidak ada) **SUDAH DIPERBAIKI** — halaman + route + pemanggilan `POST /api/exercise-logs` kini ada. Fitur 7 (grup + leaderboard) **SUDAH DIBANGUN** (backend + FE). Blokir B1 (data nyata) dan B2 (AI live) dari laporan sebelumnya **kini terbuka dan teruji**.

---

## 2. Hasil Pengujian Live E2E (data & DB nyata)

Sumber kebenaran: `backend/app/main.py` (6 router, 11 path via `GET /openapi.json`). Semua request di bawah dieksekusi nyata terhadap server yang berjalan; payload tersimpan ke Supabase proyek demo.

### 2.1 Publik, CORS, error handler

| ID | Skenario | Status | Hasil |
|---|---|---|---|
| L-01 | `GET /health` | PASS | 200, `"supabase": true` |
| L-02 | `GET /` | PASS | 200, `ErgoPulse API` |
| L-03 | `GET /docs` | PASS | 200 (Swagger) |
| L-04 | `GET /openapi.json` | PASS | 200, 11 path (termasuk 3 endpoint grup baru) |
| L-05 | `GET /endpoint-tidak-ada` | PASS | 404 pesan Indonesia |
| L-06 | `POST /health` | PASS | 405 pesan Indonesia |
| L-07 | OPTIONS origin `evil.example.com` | PASS | 400, diblokir |
| L-08 | OPTIONS origin `localhost:5173` | PASS | 200 + `allow-origin` |
| L-09 | OPTIONS `POST /api/ai-coach` + header Authorization | PASS | 200 (preflight FE aman) |
| C-05 | OPTIONS `https://ergopulse.vercel.app` | PASS | 200 + `allow-origin` (subdomain 1 tingkat) |
| C-06 | OPTIONS `https://evil.com.vercel.app` (nested) | PASS | 400, diblokir |

### 2.2 Auth (JWT Supabase nyata)

| ID | Skenario | Status | Hasil |
|---|---|---|---|
| L-10 | `GET /api/auth/me` tanpa token | PASS | 401 `Token tidak ditemukan…` |
| L-11 | Token ngawur (diverifikasi ke Supabase) | PASS | 401 `Sesi tidak valid…` (4,47 s — cek nyata ke Auth API) |
| L-12 | Scheme `Basic` | PASS | 401 |
| L-13 | **Login Supabase** `demo@ergopulse.app` | PASS | 200 + `access_token` |
| L-14 | `GET /api/auth/me` token nyata | PASS | 200 `{email, full_name: "Demo Mahasiswa ErgoPulse"}` |

### 2.3 Fitur 2/4/6 — alur data nyata (tulis + baca Supabase)

| ID | Skenario | Status | Hasil |
|---|---|---|---|
| L-15 | `POST /api/lbp-assessments` (7,5 jam, REBA 5, MET 300, nyeri 2) | PASS | 201, **Sedang / skor 45 / badge Kuning** |
| L-16 | `GET /api/lbp-assessments/latest` | PASS | 200, skor & id konsisten (deterministik) |
| L-17 | `sitting_hours: 25` | PASS | 422 pesan Indonesia |
| L-18 | `POST /api/focus-sessions` break selesai | PASS | 201, `stretch_minutes=3`, **streak=2** |
| L-19 | Sesi kedua hari yang sama | PASS | 201, streak tetap 2 (aturan hari benar) |
| L-20 | `duration_min: -1` | PASS | 422 |
| L-21 | `POST /api/exercise-logs` lower-back-relief 10 mnt | PASS | 201, **met_minutes=35** (kolom GENERATED), weekly 35/600 → 6%, streak 2 |
| L-22 | `exercise_id: "zumba"` (di luar katalog) | PASS | 422 |

### 2.4 Fitur 7 — Grup & Leaderboard

| ID | Skenario | Status | Hasil |
|---|---|---|---|
| L-23 | `POST /api/groups` "QA Live Group" | **FAIL** | **503 RLS** — lihat F-1 |
| L-26 | `GET /api/groups/ZZZZZZ/leaderboard` | PASS | 404 `Kode grup tidak ditemukan…` |
| L-27 | `GET /api/groups/ABC/leaderboard` (format salah) | PASS | 422 |

Happy path buat/join/leaderboard **tidak dapat dieksekusi** karena diblokir F-1 (konfigurasi key), bukan logika: 404/422 berjalan benar, dan unit test `test_feature7.py` (fake client) lolos semua.

### 2.5 Fitur 5 — AI Coach (LLM live)

| ID | Skenario | Status | Hasil |
|---|---|---|---|
| L-28 | `POST /api/ai-coach` payload lengkap (7,5j, postur 65%, bungkuk 6x, nyeri 2, MET 450) | PASS | **200, `source="ai"`, latensi 12,39 s** |
| L-29 | `sitting_hours: 7.555` (3 desimal) | PASS | 422 |
| L-30 | Payload minimal (`sitting_hours` saja) | PASS | 200, `source="ai"`, 0,28 s |

Cuplikan jawaban LLM live (DeepSeek `deepseek-v4.1-god` via relay OpenAI-compatible, prompt Indonesia, JSON divalidasi `CoachResponse`):

- **evaluation**: "Duduk 7,5 jam per hari dengan postur baik hanya 65% dan 6 kali peringatan membungkuk menunjukkan risiko nyeri punggung bawah sedang. Nyeri 2/10 yang sudah muncul serta aktivitas fisik di bawah target WHO (450 dari 600 MET-menit) perlu segera diatasi."
- **desk_fix**: "Atur kursi agar punggung bersandar penuh dan kedua kaki menapak lantai, lalu naikkan layar laptop sejajar mata… Berdiri dan berjalan 2-3 menit setiap 30-45 menit duduk."
- **recommended_exercise**: "Lower Back Relief selama 5-10 menit, berisi peregangan cat-cow dan knee-to-chest…"

Rantai provider sesuai desain: DeepSeek (jika `DEEPSEEK_API_KEY` ada) → Gemini → rule-based fallback; fallback terverifikasi di unit test (`source="fallback"` tanpa key / saat LLM error; tidak pernah 500).

---


## 3. Temuan & Perbaikan

### F-1 (MEDIUM, konfigurasi — BELUM teratasi): Fitur 7 ditolak RLS Supabase

- **Bukti**: `POST /api/groups` → 503 `Penyimpanan ditolak kebijakan RLS Supabase…` (0,49 s).
- **Akar masalah**: `backend/.env` mengisi `SUPABASE_SERVICE_ROLE_KEY` dengan **publishable key** (`sb_publishable_…`, setara anon). Client "service role" backend kini setara anon sehingga RLS tetap berlaku; tabel `groups` memang **sengaja tanpa policy INSERT** (desain: service role melewati RLS — lihat `backend/supabase/migration.sql` §4/§5 dan komentar `group_service.py`).
- **Dampak**: buat grup, gabung grup, dan isi leaderboard tidak berfungsi di environment ini (baik dari FE maupun API). Endpoint read-only 404/422 tetap benar.
- **Perbaikan**: isi `SUPABASE_SERVICE_ROLE_KEY` dengan **service role key** proyek (format baru `sb_secret_…` atau JWT `service_role` legacy) dari Supabase Dashboard → Settings → API, lalu restart uvicorn. Tidak ada perubahan kode.

### F-2 (HIGH — SUDAH DIPERBAIKI): Timeout FE memutus jawaban AI

- **Bukti**: latensi AI live terukur **12,39 s**, sementara `fetchAiCoachAdvice` (`frontend/src/lib/api.ts`) memakai `timeoutMs: 10000`. Di browser, request AI **selalu** dibunuh di detik ke-10 → toast "Koneksi ke server FastAPI timeout" + fallback lokal, padahal backend berhasil menjawab.
- **Perbaikan**: `timeoutMs: 65000` (di atas batas 60 s backend) + komentar penyebab. `npm run build` & `npm run lint` lolos setelah perubahan.

### F-3 (LOW — SUDAH DIPERBAIKI): Badge FE salah label provider

- `AiCoachCard` menampilkan badge **"Gemini 2.5 Flash"** untuk setiap `source="ai"`, padahal provider live adalah DeepSeek. Diubah menjadi label netral **"AI Coach (LLM)"**.

### F-4 (LOW — SUDAH DIPERBAIKI): Test QA tidak mengisolasi API key LLM

- `tests/test_qa_extra.py` hanya membuang `GEMINI_API_KEY`; sejak `backend/.env` berisi `DEEPSEEK_API_KEY`, test `test_ai_coach_minimal_payload_uses_defaults` memanggil **LLM live** dan gagal (`assert 'ai' == 'fallback'`).
- **Perbaikan**: nonaktifkan key di level `settings` saat test (`no_llm_keys()` + `os.environ.setdefault("DEEPSEEK_API_KEY", "")`) mengikuti pola `test_feature5.py`. Suite kembali **126/126 PASS** dan bebas jaringan.

### Yang tidak dapat diuji (batasan environment)

- **Kamera/MediaPipe (`PostureCam`)**: butuh browser dengan izin kamera + model `public/mediapipe/`; tidak ada automation browser (Playwright tidak terpasang). Geometri postur terverifikasi via `selfcheck-posture.mjs` (tegak 87°, bungkuk 30°, deviasi kalibrasi terdeteksi).
- **Klik E2E penuh**: tidak ada tool browser automation; alur UI diverifikasi melalui build, lint, 3 selfcheck, 6 route dev server 200, dan kontrak `api.ts` yang cocok dengan respons backend terukur.

---

## 4. Ringkasan Status Fitur

| Fitur | Backend | Frontend | Status |
|---|---|---|---|
| 1. Fondasi (CORS, health, auth JWT) | ✓ | ✓ | **Sehat** (L-01..L-14) |
| 2. Skrining & kalkulator risiko LBP | ✓ | ✓ | **Sehat**, E2E DB nyata (L-15..L-17) |
| 4. Timer adaptif + Active Break + streak | ✓ | ✓ | **Sehat**, streak terverifikasi live (L-18..L-20) |
| 5. AI Ergonomic Coach | ✓ | ✓ | **Sehat** — LLM live `source=ai` (L-28..L-30); FE timeout diperbaiki (F-2) |
| 6. Micro-Exercise & MET tracker | ✓ | ✓ | **Sehat**, met_minutes GENERATED benar (L-21..L-22); BUG-1 lama tutup |
| 7. Grup & Leaderboard | ✓ | ✓ | **Terblokir konfigurasi** (F-1); logika lolos unit test; 404/422 benar |
| 8. On-device AI posture (MediaPipe) | – | ✓ (kode) | Tidak diuji di browser (butuh kamera) |

---

## 5. Perubahan File (hasil sesi ini)

| File | Perubahan |
|---|---|
| `backend/tests/test_qa_extra.py` | Isolasi `DEEPSEEK_API_KEY` (F-4) — test only, kode produksi tidak disentuh |
| `frontend/src/lib/api.ts` | Timeout AI 10 s → 65 s (F-2) |
| `frontend/src/components/AiCoachCard.tsx` | Badge "Gemini 2.5 Flash" → "AI Coach (LLM)" (F-3) |
| `frontend/dist/*` | Hasil rebuild `npm run build` (mengikuti perubahan di atas) |
| `test-report.md` | Laporan ini |

Tidak ada perubahan pada kode produksi backend. Data uji (1 skrining, 2 sesi fokus, 1 log latihan) tersimpan di akun demo proyek Supabase — tidak ada data produksi yang tersentuh.

---

## 6. Reproduksi

```powershell
# Backend test suite (126 test, tanpa jaringan)
cd backend; .\.venv\Scripts\python.exe -m pytest tests -q

# Backend live (dengan .env: Supabase + DeepSeek)
cd backend; .\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000

# Frontend
cd frontend
npm run build; npm run lint
node --experimental-strip-types selfcheck-micro-exercise.mjs
node --experimental-strip-types selfcheck-leaderboard.mjs
node --experimental-strip-types selfcheck-posture.mjs
npm run dev   # http://localhost:5173

# AI live (butuh server + login Supabase untuk token)
POST http://127.0.0.1:8000/api/ai-coach
Authorization: Bearer <access_token>
{"sitting_hours": 7.5, "good_posture_pct": 65, "slouch_count": 6, "pain_scale": 2, "weekly_met": 450}
```

