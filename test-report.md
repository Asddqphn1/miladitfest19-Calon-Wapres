# Laporan Hasil Pengujian — ErgoPulse (Smart Ergonomic Study/Work Companion)

| | |
|---|---|
| **Tanggal / waktu uji** | 5 Desember 2026, 12:45–13:20 WIB |
| **Environment** | Windows 11, Python 3.13.1 (FastAPI 0.115.0, Pydantic 2.14.2, uvicorn 0.54.0), Node 24.22.1, Vite 6.4.6 |
| **Backend yang diuji** | `uvicorn app.main:app` di `http://127.0.0.1:8000` (dijalankan TANPA `backend/.env` → `supabase: false`) |
| **Frontend yang diuji** | Dev server Vite di `http://localhost:5173` (sudah berjalan) + `npm run build` + `npm run lint` |
| **Akun uji** | `Aidil@gmail.com` / `123456` — **TIDAK DAPAT DIPAKAI** (lihat BLOCKED-B1) |
| **Metode** | HTTP request nyata (httpx + Invoke-WebRequest), pytest dengan TestClient + dependency override, unit test utilitas FE via esbuild+node, build & lint FE |

---

## 1. Ringkasan Eksekutif

- **Total kasus uji dieksekusi: 154** → **153 PASS · 1 FAIL · 1 BLOCKED** (pass rate **99,4%**).
  - 27 probe HTTP live terhadap server uvicorn yang berjalan.
  - 100 kasus pytest (82 test bawaan repo + 18 test edge-case QA baru di `backend/tests/test_qa_extra.py`).
  - 24 unit test utilitas murni frontend (skema Zod, fallback coach, format timer, geometri postur).
  - 3 pemeriksaan pipeline FE (`tsc -b && vite build`, `eslint .`, serve SPA dev server).
- **Penilaian kesiapan:** Logika inti backend (kalkulasi risiko LBP, streak, MET tracker, fallback AI coach, validasi 422, penanganan error 401/404/405/503, CORS) **sehat dan konsisten — tidak ditemukan bug Critical/High**. Satu temuan fungsional sedang: **route `/micro-exercise` tidak ada** sehingga tombol rekomendasi latihan buntu dan seluruh Fitur 6 sisi frontend belum dibangun. Pengujian end-to-end berbasis data nyata (login Supabase, simpan ke DB) **BLOCKED** karena `backend/.env` dan `frontend/.env` tidak ada di mesin ini.

---

## 2. Inventarisasi Fitur & Endpoint

### 2.1 Backend (sumber: `backend/app/main.py`, 5 router, diverifikasi via `GET /openapi.json`)

| # | Method & Path | Fitur (PRD) | Auth |
|---|---|---|---|
| 1 | `GET /` | Info API | Publik |
| 2 | `GET /health` | Health check (Fitur 1) | Publik |
| 3 | `GET /docs`, `GET /openapi.json` | Dokumentasi otomatis | Publik |
| 4 | `GET /api/auth/me` | Verifikasi JWT Supabase (Fitur 1) | Bearer |
| 5 | `POST /api/lbp-assessments` | Skrining & kalkulator risiko LBP (Fitur 2) | Bearer |
| 6 | `GET /api/lbp-assessments/latest` | Hasil skrining terbaru (Fitur 2) | Bearer |
| 7 | `POST /api/focus-sessions` | Log sesi fokus + daily streak (Fitur 4) | Bearer |
| 8 | `POST /api/ai-coach` | AI Coach Gemini 2.5 Flash + fallback (Fitur 5) | Bearer |
| 9 | `POST /api/exercise-logs` | Micro-Exercise & MET tracker (Fitur 6) | Bearer |

### 2.2 Frontend (sumber: `frontend/src/routes/AppRoutes.tsx`, `pages/`, `components/`)

| # | Halaman / Komponen | Fitur |
|---|---|---|
| 1 | `LoginPage` | Form login Supabase + Quick Demo Login (JWT lokal) + banner .env belum diisi |

---

## 3. Tabel Ringkasan Hasil Pengujian

Status **PASS** = hasil eksekusi nyata sesuai ekspektasi. "via TC" = dieksekusi lewat FastAPI TestClient dengan dependency override (kode aplikasi asli berjalan; Supabase di-fake), karena live E2E dengan data nyata diblokir environment (tanpa `.env`).

| ID | Fitur / Endpoint (Method & Path) | Skenario Uji | Status | HTTP Code / Ringkasan Hasil | Severity |
|---|---|---|---|---|---|
| H-01 | `GET /` | Happy path info API | PASS | 200 `{"service":"ErgoPulse API","docs":"/docs","health":"/health"}` | - |
| H-02 | `GET /health` | Happy path + flag konfigurasi | PASS | 200 `supabase: false` (tanpa .env) | - |
| H-03 | `GET /docs` | Swagger UI tersedia | PASS | 200 | - |
| H-04 | `GET /openapi.json` | Kontrak API lengkap | PASS | 200, 8 path terdaftar | - |
| H-05 | `GET /endpoint-tidak-ada` | Negative: resource 404 | PASS | 404 `{"detail":"Endpoint atau data tidak ditemukan."}` | - |
| H-06 | `POST /health` | Negative: method salah | PASS | 405 pesan Indonesia | - |
| C-01 | OPTIONS `/health` | CORS origin `localhost:5173` | PASS | 200 + `access-control-allow-origin` | - |
| C-02 | OPTIONS `/health` | CORS origin `*.vercel.app` | PASS | 200 + allow-origin | - |
| C-03 | OPTIONS `/health` | CORS origin asing (`evil.example.com`) | PASS | 400 "Disallowed CORS origin", tanpa header allow-origin | - |
| C-04 | OPTIONS `/health` | CORS nested (`evil.com.vercel.app`) | PASS | 400, diblokir (regex hanya subdomain 1 tingkat) | - |
| A-01 | `GET /api/auth/me` | Negative: tanpa token | PASS | 401 `Token tidak ditemukan...` | - |
| A-02 | `GET /api/auth/me` | Negative: `Authorization: Bearer` (token kosong) | PASS | 401 | - |
| A-03 | `GET /api/auth/me` | Happy path token valid | **BLOCKED** | 503 — Supabase tidak dikonfigurasi (env), bukan bug kode | - |
| A-04 | `GET /api/auth/me` | Negative: scheme `Basic` | PASS | 401 (HTTPBearer menolak non-Bearer) | - |
| P-01..P-05 | 5 endpoint POST/GET ber-data | Negative: tanpa token | PASS | Semuanya 401 dengan `WWW-Authenticate: Bearer` | - |
| V-01..03 | 3 endpoint POST ber-data | Urutan dependensi: token dummy + body invalid | PASS | 503 (auth dieksekusi sebelum validasi nilai; perilaku konsisten) | - |
| X-01 | `POST /api/lbp-assessments` | Edge: body bukan JSON valid, tanpa token | PASS (catatan L3) | 422 `bukan JSON yang valid` (422 muncul sebelum auth) | Low |
| M-01 | `DELETE /api/ai-coach` | Negative: method tidak diizinkan | PASS | 405 | - |
| M-02 | `GET /api/lbp-assessments` | Negative: list tidak tersedia | PASS | 405 | - |
| T-04 | `POST /api/focus-sessions` | Happy path tanpa break; break pertama kali; streak tetap (hari sama); lanjut dari kemarin; reset setelah gap (via TC) | PASS | 201; stretch default 3; streak 1/3/5/1; `profiles` tidak di-query saat break=False | - |
| T-04 | `POST /api/focus-sessions` | Negative: 6 out-of-range + field hilang (via TC) | PASS | 422 semua | - |
| T-04 | Unit `next_streak` | 4 aturan hari (via TC) | PASS | (1,True)/(5,True)/(3,False)/(1,True) | - |
| T-05 | `POST /api/ai-coach` | Tanpa GEMINI_API_KEY → fallback; key ada → `source=ai`; Gemini error → fallback; 6 out-of-range; field wajib hilang (via TC) | PASS | 200 (fallback/ai), 422; tidak pernah 500 | - |
| T-05 | Unit `llm_coach` | Parse JSON, strip markdown fence, tolak respons tidak lengkap/garbage, prompt berisi angka (via TC) | PASS | Semua | - |
| T-06 | `POST /api/exercise-logs` | Happy path + streak + weekly progress; hari sama; multi-log; target kustom; cap 100% (via TC) | PASS | 201, met_minutes 35/15/55, progress 6/9/35/100, urutan query benar | - |
| T-06 | `POST /api/exercise-logs` | Negative: 5 payload invalid + FK/DB/network (via TC) | PASS | 422 / 404 / 503 | - |
| T-06 | Katalog latihan | 4 latihan + nama/MET sama dengan FE (via TC) | PASS | `desk-mobility`, `lower-back-relief`, `energizer-cardio`, `core-spine-stability` | - |
| Q-01..Q-18 | QA edge tambahan (`backend/tests/test_qa_extra.py`) | String numerik diterima; null ditolak; bool→int dikoerasi; REBA pecahan ditolak; boundary max (skor 90); field ekstra diabaikan; `{}`/array ditolak; 3 desimal ditolak; fokus `duration_min` 0 & 1440; `stretch_minutes: 0` eksplisit menang; durasi latihan 1 & 60; exercise_id case-sensitive; coach payload minimal; optional null ditolak; POST duplikat = 2 baris | PASS | 18/18 sesuai perilaku Pydantic 2.14 & logika layanan | L2 |
| F-01..F-24 | Unit utilitas FE (esbuild+node) | Skema LBP (6 kasus), REBA sum, rekomendasi, kepemilikan hasil; login/register Zod (5 kasus); sanitize coach; fallback lokal; format timer (3 kasus); geometri postur (5 kasus: landmark kurang, confidence rendah, tegak 90°, bungkuk <70°, deviasi kalibrasi) | PASS | 24/24 | - |
| FE-BUILD | `npm run build` | `tsc -b && vite build` | PASS | 1701 modules, built 2.55s, tanpa error | - |
| FE-LINT | `npm run lint` | `eslint .` | PASS | exit 0 | - |
| FE-DEV | `http://localhost:5173` (+ `/login`, `/workspace`) | Dev server melayani SPA | PASS | 200 semua route (SPA fallback) | - |
| FE-PREFLIGHT | OPTIONS `/api/ai-coach` | CORS preflight POST + header Authorization | PASS | 200, `allow-origin: http://localhost:5173` | - |
| BUG-1 | Navigasi FE: tombol rekomendasi latihan | Klik kartu latihan di `LbpRiskCard` | **FAIL** | Redirect ke `/workspace` (route `/micro-exercise` tidak ada) | **Medium** |

---

## 4. Detail Temuan Bug & Kegagalan

### 4.1 BUG-1 (Medium): Route `/micro-exercise` tidak ada — tombol rekomendasi latihan buntu

- **Lokasi:** `frontend/src/components/lbp/LbpRiskCard.tsx:119` (`<Link to="/micro-exercise">`) vs `frontend/src/routes/AppRoutes.tsx` (tidak ada route `/micro-exercise`).
- **Langkah reproduksi:**
  1. Jalankan FE (`npm run dev`) dan login (atau Quick Demo Login).
  2. Buka `/screening-lbp`, isi form skrining valid (mis. duduk 7.5 jam, nyeri 2) → hasil risiko tampil.
  3. Pada kartu risiko, klik salah satu rekomendasi latihan (mis. "Lower Back Relief").
- **Expected:** dibawa ke halaman Katalog Micro-Exercise untuk memulai latihan (PRD Fitur 6).
- **Actual:** route `/micro-exercise` jatuh ke `<Route path="*">` → `RootRedirect` → diarahkan balik ke `/workspace`. Halaman latihan tidak pernah muncul. Karena itu juga `POST /api/exercise-logs` tidak pernah dipanggil dari FE (diverifikasi grep seluruh `src/`): MET tracker hanya hidup di backend.
- **Dugaan akar masalah:** Fitur 6 sisi frontend belum dibangun (halaman + timer latihan), tetapi tautan pada kartu rekomendasi sudah dibuat menuju route yang belum ada.

### 4.2 Temuan Low (tidak mengganggu rilis, layak dirapikan)

- **L1 — Label timer tidak konsisten:** `AdaptiveTimer.tsx:196` menampilkan "Target 5 mnt" untuk mode normal, padahal `FOCUS_DURATION_MS = 1 * 60 * 1000` (1 menit, `focusTimer.ts:5`). PRD menyebut 45 menit; nilai 1 menit tampak sengaja untuk demo, tetapi labelnya tidak diubah. Perbaikan: samakan label dengan konstanta.
- **L2 — Pydantic menerima `bool` untuk field `int`:** `reba_score: true` diterima dan dikoerasi menjadi `1` (diverifikasi langsung: Pydantic 2.14.2 lax mode, `True→1`, `False→0`, `5.5→ValidationError`). Dampak kecil; bila ingin ketat tambahkan `field` validator atau strict mode.
- **L3 — Urutan validasi vs auth tidak konsisten:** body JSON yang secara sintaksis rusak menghasilkan `422` **sebelum** pengecekan auth (probe X-01: 422 tanpa token), sedangkan nilai invalid dengan JSON valid menghasilkan `401` lebih dulu (probe V-01..03). Tidak ada kebocoran data; hanya inkonsistensi urutan.

### 4.3 Yang secara eksplisit TIDAK ditemukan bermasalah

- Kalkulasi risiko LBP: seluruh bobot, threshold 30/60, batas WHO, determinisme — sesuai dokumen (termasuk kasus batas skor maksimum 90 ketika MET tinggi).
- Streak: 4 aturan hari (pertama/kemarin/hari ini/putus) benar, dan `profiles` tidak di-query saat `break_completed=false`.
- Validasi 422: field, pesan Indonesia (termasuk "di belakang koma"), dan penanganan `{}`/array/field ekstra benar.
- Penanganan error DB: FK → 404, RLS → 503, DB down/network → 503; tidak ada 500 yang bocor.
- CORS: origin diizinkan tepat (localhost:5173 + `*.vercel.app` satu tingkat), origin asing diblokir.
- Geometri postur FE: landmark tidak lengkap/confidence rendah ditolak; tegak = 90°; bungkuk <70°; deviasi kalibrasi >20° terdeteksi.

| T-02 | `POST /api/lbp-assessments` | Happy path (via TC) | PASS | 201, risk Sedang/skor 45, badge Kuning, 2 rekomendasi, payload DB persis kontrak skema | - |
| T-02 | `POST /api/lbp-assessments` | Negative: 7 kombinasi out-of-range (via TC) | PASS | 422 + field & pesan Indonesia tepat | - |
| T-02 | `POST /api/lbp-assessments` | Edge: 2 desimal, field hilang, `{}`, array (via TC) | PASS | 422 semua | - |
| T-02 | `POST /api/lbp-assessments` | Edge: FK profil tidak ada / RLS / DB down / network (via TC) | PASS | 404 / 503 / 503 / 503 dengan pesan Indonesia | - |
| T-02 | `GET /api/lbp-assessments/latest` | Happy path + 404 kosong (via TC) | PASS | 200 (hitung ulang deterministik, skor 65 → Tinggi) / 404 | - |
| T-02 | Kalkulator LBP (unit) | Best/worst/medium case, batas skor 30/60, batas WHO 600/599.99, determinisme (via TC) | PASS | Semua skor & badge sesuai bobot dokumen | - |

| 2 | `RegisterPage` | Registrasi (full_name, role, gender, email, password + konfirmasi) + info konfirmasi email |
| 3 | `ScreeningLbpPage` | Form skrining 4 parameter (Zod), kartu risiko LBP, rekomendasi 2 latihan, AI Coach card, ringkasan profil |
| 4 | `WorkspacePage` | Adaptive Timer, Active Break modal, PostureCam (MediaPipe), streak, JWT viewer, health check card |
| 5 | `RouteGuards` | `ProtectedRoute` / `PublicOnlyRoute` + redirect root |

### 2.3 Yang TIDAK ditemukan dibangun (sesuai PRD §4)

- **Fitur 6 (sisi FE):** halaman `/micro-exercise` (4 kartu latihan + timer) — tidak ada di routes; `POST /api/exercise-logs` tidak pernah dipanggil dari FE (hasil grep seluruh `src/`).
- **Fitur 7:** endpoint `POST /api/groups`, `POST /api/groups/join`, `GET /api/groups/{code}/leaderboard` dan UI leaderboard — belum ada (skema DB `groups`, `group_members`, view `weekly_leaderboard_view` sudah ada di `backend/supabase/migration.sql`).
- **Fitur 8:** indikator "100% On-Device AI" + FPS, Web Notifications, seeding — belum ada.

---

## 5. Daftar Item Terblokir (`BLOCKED`)

### B1 — Seluruh jalur data nyata (Supabase) tidak dapat diuji E2E

- **Item terblokir:** `GET /api/auth/me` dengan token asli; `POST /api/lbp-assessments`, `GET /api/lbp-assessments/latest`, `POST /api/focus-sessions`, `POST /api/exercise-logs` dengan penyimpanan nyata; alur Login/Register Supabase di FE; seluruh alur produksi (login → skrining → kalibrasi → break → coach → leaderboard).
- **Gejala terukur:** `GET /health` → `supabase: false`; request dengan `Authorization: Bearer <token apa pun>` → `503 "Database belum dikonfigurasi. Lengkapi SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY pada backend/.env..."`.
- **Prasyarat agar dapat diuji:**
  1. Buat file `backend/.env` berisi `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (dan opsional `GEMINI_API_KEY`) dari proyek Supabase aktif; restart uvicorn.
  2. Buat file `frontend/.env` berisi `VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
  3. Jalankan `backend/supabase/migration.sql` di proyek Supabase tersebut (6 tabel + RLS + trigger profil + view leaderboard).
  4. Pastikan akun `Aidil@gmail.com` / `123456` benar-benar ada di proyek Supabase itu, atau pakai akun yang terdaftar. Tanpa langkah ini akun tersebut tidak bisa login (bukan bug aplikasi; memang tidak ada backend auth yang terhubung).

### B2 — Integrasi Gemini 2.5 Flash live

- **Status:** perilaku fallback terverifikasi lewat test (tanpa key → `source=fallback`, error LLM → fallback, respons valid → `source=ai`). Pemanggilan Gemini **sungguhan** tidak dijalankan karena `GEMINI_API_KEY` kosong.
- **Prasyarat:** isi `GEMINI_API_KEY` di `backend/.env`, lalu `POST /api/ai-coach` dengan token valid.

### B3 — Uji browser E2E (klik nyata)

- Tidak ada tool browser automation (Playwright/Puppeteer tidak terpasang) dan akun/token tidak tersedia; interaksi DOM diverifikasi secara tidak langsung: dev server 200 pada semua route, `tsc`+`vite build` sukses, dan 24 unit test logika UI (skema form, timer, postur, fallback). Kamera/MediaPipe tidak dites (butuh izin kamera + model `public/mediapipe/` di browser).

---

## 6. Rekomendasi Perbaikan Prioritas

1. **[Medium, bisa dikerjakan sekarang] Bangun halaman `/micro-exercise` + daftarkan route-nya**, atau sementara ganti `<Link to="/micro-exercise">` menjadi tombol non-navigasi sampai halaman ada. Halaman ini juga yang harus memanggil `POST /api/exercise-logs` agar MET tracker hidup (endpoint backend sudah teruji siap pakai). Perkiraan: setengah hari untuk halaman + timer sederhana; kartu katalog dan format respons backend sudah tersedia.
2. **[Wajib sebelum rilis/demo] Lengkapi `backend/.env` dan `frontend/.env` + jalankan `migration.sql`**, lalu ulangi pengujian B1 di mesin nyata (atau langsung di URL produksi Vercel/Railway). Ini membuka 100% jalur data yang kini BLOCKED.
3. **[Low] Samakan label timer** (`AdaptiveTimer.tsx:196`) dengan `FOCUS_DURATION_MS` (mis. "Target 1 mnt") atau ubah konstanta ke durasi PRD (45 menit) dan sesuaikan copy.
4. **[Low, opsional] Perketat tipe bilangan bulat** (`reba_score`, `slouch_count`, `pain_scale`) agar `true/false` tidak dikoerasi, mis. `Field(strict=True)` atau validator eksplisit.
5. **[Rencana Fitur 7] Implementasikan `POST /api/groups`, `POST /api/groups/join`, `GET /api/groups/{code}/leaderboard`** (skema DB + view `weekly_leaderboard_view` sudah disiapkan di `migration.sql`) beserta UI leaderboard.
6. **[Rutin] Jadikan `backend/tests/test_qa_extra.py` bagian suite CI** — 18 kasus edge (type confusion, boundary, duplikasi) akan menangkap regresi validasi di masa depan.

---

## 7. Reproduksi & Kebersihan Environment

### Perintah reproduksi

```powershell
# 1) Backend test suite (termasuk 18 test QA baru)
cd backend
python -m pip install -r requirements.txt
python -m pytest tests -q          # hasil: 100 passed

# 2) Backend live (tanpa .env, seperti saat pengujian)
python -m uvicorn app.main:app --port 8000

# 3) Probe HTTP manual
curl.exe -i http://127.0.0.1:8000/health
curl.exe -i http://127.0.0.1:8000/api/auth/me
curl.exe -i -X POST http://127.0.0.1:8000/api/lbp-assessments -H "Content-Type: application/json" -d "{\"sitting_hours\":7.5,\"reba_score\":5,\"ipaq_met\":300}"
curl.exe -i -X OPTIONS http://127.0.0.1:8000/health -H "Origin: https://evil.example.com" -H "Access-Control-Request-Method: GET"

# 4) Frontend
cd frontend
npm run build                      # tsc strict + vite build
npm run lint                       # eslint, exit 0
npm run dev                        # http://localhost:5173
```

### Kebersihan environment

- Server uvicorn yang dijalankan untuk pengujian (port 8000) **sudah dihentikan** setelah pengujian.
- Dev server FE di port 5173 yang sudah berjalan sebelum pengujian **dibiarkan apa adanya** (milik environment pengguna).
- File scratch pengujian (`_qa_*.py`, `_qa_*.txt`, `_qa_*.json`, `frontend/qa-utils-test.*`) **dihapus**. Yang dipertahankan hanya `backend/tests/test_qa_extra.py` (18 test regresi, mengikuti konvensi folder `tests/`) dan laporan ini.
- Tidak ada data dummy yang tersimpan di database: pengujian data memakai fake client in-memory (dependency override), bukan Supabase nyata. **Tidak ada kode produksi yang diubah.**
- Dependensi Python yang belum ada (`supabase`, `postgrest`, `google-genai`) dipasang via `python -m pip install -r backend/requirements.txt` agar server bisa dijalankan; ini instalasi environment, bukan perubahan source.

