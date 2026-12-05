# Arsitektur Sistem — ErgoPulse

Dokumen ini menjelaskan desain arsitektur, tumpukan teknologi (*tech stack*), struktur monorepo, alur data antar layanan, serta keputusan teknis (*Architecture Decision Records*) untuk **ErgoPulse** (*Smart Ergonomic Study/Work Companion & Micro-Activity Web App*).

---

## 1. Gambaran Arsitektur Tingkat Tinggi (High-Level Architecture)

ErgoPulse menggunakan pola **Hybrid Client-Heavy & Stateless API Architecture**:
* **Pemrosesan Visual & Real-Time (100% di Browser):** Deteksi postur duduk (MediaPipe Pose) dan peringatan audio berjalan sepenuhnya di perangkat pengguna (*on-device*) demi menjaga privasi (*0 KB video keluar browser*) dan latensi rendah.
* **Autentikasi & Database Terkelola (Supabase):** Menangani identitas pengguna (JWT) dan penyimpanan relasional PostgreSQL.
* **Business Logic & AI Orchestration (FastAPI):** Menangani kalkulasi risiko LBP, pencatatan skor MET, *daily streak*, papan peringkat grup, serta pemanggilan LLM (**Gemini 2.5 Flash**) dengan cadangan *rule-based*.

```text
+-----------------------------------------------------------------------+
|                       CLIENT (Browser - Desktop/Mobile)               |
|  React + TypeScript + Vite + Tailwind CSS + Zustand                   |
|                                                                       |
|  [WebRTC Webcam] ---> [MediaPipe Pose WASM (Local 10-15 FPS)]         |
|                              | (0 KB video keluar browser)            |
|                              v                                        |
|  [Canvas Overlay]   [Zustand Store]   [Web Audio & Notifications API] |
+----------------------+-----------------------------+------------------+
                       |                             |
     (1) Login / JWT   |                             | (2) REST API (JSON + Bearer JWT)
                       v                             v
+----------------------------------+   +--------------------------------+
|        SUPABASE CLOUD            |   |    BACKEND API (FastAPI)       |
|  - Supabase Auth (JWT)           |<--|  - JWT Verification            |
|  - PostgreSQL (6 Tabel + RLS)    |   |  - LBP & MET Calculator        |
|  - Realtime Subscription         |   |  - Streak & Leaderboard Logic  |
+----------------------------------+   |  - AI Coach Router             |
                                       +---------------+----------------+
                                                       | (3) JSON Angka Sesi
                                                       v
                                       +--------------------------------+
                                       |  LLM SERVICE (Gemini 2.5 Flash)|
                                       |  + Rule-Based Local Fallback   |
                                       +--------------------------------+
```

---

## 2. Tech Stack

| Lapisan | Teknologi | Peran Utama |
| :--- | :--- | :--- |
| **Frontend Framework** | React 18, TypeScript, Vite, React Router | Membangun SPA (*Single Page Application*) 4 halaman utama dengan *build* dan HMR cepat. |
| **UI & Styling** | Tailwind CSS, `shadcn/ui`, `lucide-react`, `sonner` | Komponen UI bersih (Modal *Active Break*, Card, Progress Bar, Toast notifikasi). |
| **State & Form** | Zustand, React Hook Form, Zod | Manajemen *state* global ringan tanpa *re-render* berlebih dan validasi form LBP ketat. |
| **On-Device AI (CV)** | `@mediapipe/tasks-vision` (`pose_landmarker_lite.task`) | Estimasi titik bahu, telinga, dan hidung di browser via WASM/WebGL (*self-hosted*). |
| **Browser Native APIs** | WebRTC (`getUserMedia`), Web Audio API, Web Notifications API, Page Visibility API | Akses kamera, bunyi *chime* sintetis, notifikasi pindah tab, dan timer akurat (`Date.now()`). |
| **Backend API** | FastAPI (Python), Uvicorn, Pydantic v2 | REST API asinkron untuk *business logic*, validasi skema ketat, dan Swagger UI (`/docs`). |
| **AI Coach (LLM)** | `google-genai` (Gemini 2.5 Flash) | Menghasilkan evaluasi postur dan saran ergonomi personal dalam format JSON terstruktur. |
| **Database & Auth** | Supabase Cloud (PostgreSQL, Auth JWT, RLS) | Autentikasi pengguna dan penyimpanan 6 tabel utama. |
| **Deployment** | Vercel (FE) & Railway / Render (BE) | Hosting produksi terpisah dari satu repositori GitHub (*monorepo*). |

---

## 3. Struktur Folder Monorepo

Seluruh kode disimpan dalam **1 repositori GitHub** agar mudah dipantau dan dikolaborasikan oleh tim 3 orang (FE, BE, AI/UI).

```text
ergopulse/
├── frontend/                         # React + Vite + TS (Deploy ke Vercel)
│   ├── public/
│   │   └── mediapipe/                # Self-hosted model & WASM files
│   │       ├── wasm/                 # File runtime WASM MediaPipe
│   │       └── pose_landmarker_lite.task
│   ├── src/
│   │   ├── assets/                   # Ilustrasi SVG/Lottie 3 gerakan Active Break
│   │   ├── components/
│   │   │   ├── ui/                   # Komponen shadcn/ui (button, card, dialog, dll.)
│   │   │   ├── PostureCam.tsx        # WebRTC + MediaPipe + Canvas loop
│   │   │   ├── AdaptiveTimer.tsx     # Timer berbasis Date.now() + Demo Mode
│   │   │   ├── ActiveBreakModal.tsx  # Overlay peregangan 2-3 menit
│   │   │   └── AiCoachCard.tsx       # Kartu saran dari FastAPI /api/ai-coach
│   │   ├── pages/
│   │   │   ├── LoginPage.tsx         # Supabase Auth + Quick Demo Login
│   │   │   ├── WorkspacePage.tsx     # Halaman utama (Cam + Timer + Progress)
│   │   │   ├── ScreeningLbpPage.tsx  # Form 4 parameter + hasil risiko LBP
│   │   │   ├── MicroExercisePage.tsx # Katalog 4 latihan + MET Tracker
│   │   │   └── LeaderboardPage.tsx   # Grup kode 6 digit + peringkat mingguan
│   │   ├── stores/
│   │   │   └── useAppStore.ts        # Zustand (postureStatus, demoMode, timerState)
│   │   ├── lib/
│   │   │   ├── api.ts                # HTTP client ke FastAPI (otomatis sisipkan Bearer JWT)
│   │   │   ├── supabase.ts           # Inisialisasi Supabase client (khusus Auth)
│   │   │   └── audioAlert.ts         # Generator bunyi lembut via Web Audio API
│   │   └── types/
│   │       └── index.ts              # Kontrak tipe data FE <-> BE
│   ├── vercel.json                   # SPA rewrite rule agar refresh route tidak 404
│   └── .env.example                  # VITE_API_URL, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
│
└── backend/                          # FastAPI Python (Deploy ke Railway / Render)
    ├── app/
    │   ├── main.py                   # Entry point, CORS middleware, /health
    │   ├── core/
    │   │   ├── config.py             # Manajemen environment variables
    │   │   └── auth.py               # Verifikasi Supabase JWT & Dependency Injection user
    │   ├── schemas/                  # Pydantic models (Request & Response contracts)
    │   │   ├── lbp.py
    │   │   ├── session.py
    │   │   ├── exercise.py
    │   │   ├── group.py
    │   │   └── coach.py
    │   ├── routers/                  # Definisi endpoint REST API
    │   │   ├── lbp.py                # POST /api/lbp-assessments
    │   │   ├── sessions.py           # POST /api/focus-sessions
    │   │   ├── exercises.py          # POST /api/exercise-logs
    │   │   ├── groups.py             # POST /api/groups, /join, GET /leaderboard
    │   │   └── ai_coach.py           # POST /api/ai-coach
    │   └── services/                 # Pure business logic (mudah diuji)
    │       ├── lbp_calc.py           # Rumus deterministik risiko LBP & target WHO
    │       ├── streak_service.py     # Logika pembaruan daily streak
    │       └── llm_coach.py          # Integrasi Gemini 2.5 Flash + Rule-Based Fallback
    ├── requirements.txt
    └── .env.example                  # SUPABASE_URL, SUPABASE_SERVICE_KEY, GEMINI_API_KEY
```

---

## 4. Alur Data Antar Service (Data Flow)

### A. Alur Autentikasi & Otorisasi
1. Pengguna login lewat `LoginPage.tsx` (atau menekan *Quick Demo Login*) menggunakan `@supabase/supabase-js`.
2. Supabase Auth mengembalikan **JWT Access Token** yang disimpan di sesi browser.
3. Setiap kali Frontend memanggil endpoint FastAPI melalui `lib/api.ts`, token disisipkan pada header `Authorization: Bearer <JWT>`.
4. FastAPI memvalidasi token tersebut di `core/auth.py` untuk mengekstrak `user_id` secara aman sebelum menulis/membaca data ke Supabase PostgreSQL.

### B. Alur Pemantauan Postur (100% On-Device / Privacy-First)
1. `PostureCam.tsx` meminta izin kamera via `navigator.mediaDevices.getUserMedia()`.
2. Video *stream* dibaca di dalam `requestAnimationFrame` yang dibatasi (*throttled*) setiap **70–100 ms (10–15 FPS)**.
3. MediaPipe Pose Landmarker (dari `public/mediapipe/`) memproses *frame* di memori browser dan mengembalikan koordinat *landmark* telinga dan bahu.
4. Garis kerangka digambar langsung ke elemen `<canvas>` melalui `useRef`.
5. Jika sudut/rasio membungkuk melewati ambang batas (`< 70°` atau deviasi `> 20°` dari kalibrasi `theta_base`) selama $\ge 5$ detik (*debounce*), Zustand mengubah `postureStatus` menjadi `SLOUCHING`, memicu bingkai peringatan dan `audioAlert.ts`.
6. **Tidak ada data gambar/video yang dikirim melalui jaringan.**

### C. Alur Sesi Fokus, Active Break & Pencatatan MET
1. `AdaptiveTimer.tsx` menghitung waktu mundur berbasis selisih `Date.now() - startTime`.
2. Saat mencapai `00:00`, `ActiveBreakModal.tsx` terbuka otomatis memandu 3 gerakan peregangan.
3. Setelah pengguna menekan *"Selesai Break"* (atau menyelesaikan latihan di `MicroExercisePage.tsx`), Frontend mengirim payload JSON ringan (`duration_min`, `good_posture_pct`, `slouch_count`, `break_completed`) ke `POST /api/focus-sessions` atau `POST /api/exercise-logs`.
4. FastAPI menghitung konversi $\text{MET-menit} = \text{MET} \times \text{Durasi}$, menyimpan log ke PostgreSQL, dan memperbarui `daily_streak` pengguna.

### D. Alur AI Ergonomic Coach (Dengan Fallback)
1. Setelah skrining LBP atau sesi fokus selesai, Frontend mengirim ringkasan angka statistik (`sitting_hours`, `good_posture_pct`, `slouch_count`, `pain_scale`, `weekly_met`) ke `POST /api/ai-coach`.
2. FastAPI meneruskan prompt terstruktur ke **Gemini 2.5 Flash** dengan konfigurasi `response_mime_type: "application/json"`.
3. Jika Gemini merespons normal, FastAPI mengembalikan 3 poin saran (`evaluation`, `desk_fix`, `recommended_exercise`) dengan flag `source: "ai"`.
4. Jika terjadi *timeout*, *rate limit*, atau gangguan jaringan, blok `except` langsung mengeksekusi fungsi `rule_based_fallback()` sehingga Frontend tetap menerima respons `200 OK` yang relevan (`source: "fallback"`).

---

## 5. Keputusan Teknis (Architecture Decision Records)

| No | Keputusan | Alternatif yang Ditolak | Alasan Teknis |
| :--- | :--- | :--- | :--- |
| **1** | **React + Vite + TS (SPA)** | Next.js App Router | ErgoPulse adalah aplikasi *client-heavy* di balik login (WebRTC, WASM, Canvas) yang tidak membutuhkan SEO/SSR. Vite menghilangkan risiko *hydration mismatch* dan *error* `window is not defined`, sekaligus mempercepat *build* tim selama hackathon. |
| **2** | **MediaPipe Pose Client-Side (`lite`)** | OpenCV di Backend Python | Memenuhi janji privasi **0 KB video keluar browser** (dapat dibuktikan langsung di DevTools Network Tab), menghindari *lag* jaringan Wi-Fi lokasi lomba, dan mencegah server backend kehabisan RAM (*Out of Memory*). Varian `lite` dipilih agar *loading* $<2$ detik dan beban CPU $<30\%$. |
| **3** | **Self-Host File WASM & Model di `/public`** | Load dari CDN (JSDelivr/Google) | Wi-Fi aula hackathon sering tidak stabil. Menyimpan file `.wasm` dan `.task` secara lokal di `frontend/public/mediapipe/` menjamin model AI tetap termuat instan dan mendukung skenario *fallback* `localhost`. |
| **4** | **Pisahkan Loop Canvas (`useRef`) dari State (`Zustand`)** | Simpan koordinat di `useState` / React Context | Menyimpan koordinat pose 10–15 kali per detik di `useState` akan memicu *re-render* React terus-menerus dan membuat browser macet. `useRef` menangani gambar kanvas secara imperatif, sementara Zustand hanya di-update saat status berubah (`GOOD` $\leftrightarrow$ `SLOUCHING`). |
| **5** | **FastAPI (Python) + Supabase** | Pure Supabase Client di FE | Memisahkan *business logic* sensitif (kalkulasi LBP, *streak*, *leaderboard*) dan menjaga `GEMINI_API_KEY` tetap aman di sisi server (tidak pernah terekspos di *bundle* Vite). FastAPI juga menyediakan Swagger UI (`/docs`) agar tim BE bisa menguji endpoint secara independen. |
| **6** | **Native Web Audio API (`OscillatorNode`)** | File audio `.mp3` eksternal | Menghindari kegagalan *fetch* file audio saat jaringan lambat. Nada *chime* lembut disintesis langsung oleh browser dengan beberapa baris kode. |
| **7** | **Timer Berbasis `Date.now()`** | `setInterval` murni | Browser memperlambat (*throttle*) `setInterval` saat pengguna membuka tab lain. Menghitung selisih *timestamp* nyata menjamin timer fokus 45 menit tetap akurat di latar belakang. |

---

## 6. Keamanan, Privasi & Topologi Deployment

* **Privacy-by-Design:** Kamera hanya aktif di halaman *Workspace*. Saat komponen di-*unmount* atau pengguna berpindah halaman, `MediaStreamTrack.stop()` wajib dipanggil agar lampu indikator kamera laptop langsung padam.
* **Keamanan API & Database:**
  * **CORS:** FastAPI hanya mengizinkan origin `http://localhost:5173` dan domain produksi Vercel.
  * **Row Level Security (RLS):** Aktif di seluruh 6 tabel Supabase (`profiles`, `lbp_assessments`, `focus_sessions`, `exercise_logs`, `groups`, `group_members`).
* **Mitigasi Deployment Hackathon:**
  * **Vercel SPA Rewrite:** File `frontend/vercel.json` wajib berisi aturan *rewrite* semua *path* ke `/index.html` agar *refresh* di `/leaderboard` tidak menghasilkan `404`.
  * **Anti Cold-Start Backend:** Deploy FastAPI di **Railway** (atau lakukan *ping* berkala ke `GET /health` sebelum sesi demo jika menggunakan Render Free Tier) agar respons API pertama saat presentasi tidak mengalami jeda 30–50 detik.