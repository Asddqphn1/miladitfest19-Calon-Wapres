# PRD ErgoPulse (Revisi): Panduan Kerja & Build Checklist

**Proyek:** ErgoPulse (Smart Ergonomic Study/Work Companion & Micro-Activity Web App)  
**Kompetisi:** Hackathon Web Innovation MILAD IT FEST 19, Universitas Islam Riau (Subtema SDG 3: Good Health and Well-Being)  
**Tim:** 3 Orang (1 Frontend Dev, 1 Backend/FastAPI & Supabase Dev, 1 AI/Computer Vision & UI/UX)  
**Arsitektur:** Monorepo (`frontend/` React + Vite + TS | `backend/` FastAPI Python)  
**Target Deploy:** Vercel (Frontend) + Railway/Render (Backend FastAPI) + Supabase Cloud (PostgreSQL & Auth)

---

## 1. Gambaran Produk & Target MVP

ErgoPulse mengatasi tingginya prevalensi *Low Back Pain* (LBP) dan perilaku sedenter pada mahasiswa serta pekerja kantoran akibat duduk statis $>6$ jam/hari, postur membungkuk ($<70^\circ$), dan rendahnya aktivitas fisik (terutama pada kelompok perempuan).

Aplikasi ini berjalan langsung di *browser* laptop/PC dengan menggabungkan **AI Computer Vision 100% client-side** (0 KB video keluar browser) untuk mendeteksi postur duduk, **Adaptive Ergonomic Timer + Active Break**, **Kalkulator Risiko LBP & Micro-Exercise (MET)**, **Peer-Support Leaderboard**, serta **AI Ergonomic Coach** berbasis LLM di sisi backend untuk memberikan saran perbaikan postur personal.

**Ukuran Sukses saat Demo (Pitching Day):**
* **Alur Utuh di Produksi:** Aplikasi hidup di URL produksi (Vercel + Railway/Render + Supabase) dan mampu melewati urutan: Login $\rightarrow$ Skrining LBP $\rightarrow$ Kalibrasi 5 detik $\rightarrow$ Deteksi bungkuk $<70^\circ$ $\rightarrow$ *Active Break* $\rightarrow$ *AI Ergonomic Coach* $\rightarrow$ Log *Micro-Exercise* $\rightarrow$ Pembaruan *Leaderboard* dalam $<5$ menit tanpa *error* konsol.
* **Pembuktian Privasi Langsung:** Saat *DevTools Network Tab* dibuka, terbukti **0 KB payload video/gambar** keluar dari browser (hanya JSON angka statistik dan teks ke FastAPI).
* **Demo Mode Aktif:** Tersedia *toggle* **Demo Mode** di header untuk memangkas timer fokus 45 menit menjadi 15 detik (dan gerakan *Active Break* menjadi 5 detik) agar juri melihat alur penuh tanpa menunggu lama.

---

## 2. Arsitektur & Tech Stack Terbaru

| Lapisan | Teknologi Pilihan | Peran & Alasan Pemilihan |
| :--- | :--- | :--- |
| **Frontend Core** | **React + TypeScript + Vite** + React Router | *Build* & HMR sangat cepat, 100% bebas *bug* SSR untuk WebRTC/WASM, *type-safe*. |
| **UI & Styling** | **Tailwind CSS + `shadcn/ui` + `lucide-react` + `sonner`** | Komponen siap pakai yang bersih (Modal, Card, Progress Bar, Toast) untuk mempercepat pengerjaan UI. |
| **State & Form** | **Zustand** + **React Hook Form + Zod** | Zustand mengisolasi *state* postur agar tidak memicu *re-render* berat; Zod memvalidasi form LBP secara ketat. |
| **AI / Computer Vision (Client-Side)** | **`@mediapipe/tasks-vision`** (`pose_landmarker_lite.task`) | Deteksi bahu, telinga, dan hidung 100% lokal di browser (di-*throttle* 10–15 FPS). **Wajib di-*self-host* di `frontend/public/mediapipe/`** agar aman saat Wi-Fi lomba lambat. |
| **Browser Native APIs** | WebRTC (`getUserMedia`), Web Audio API (`OscillatorNode`), Web Notifications API, Page Visibility API, `Date.now()` | Akses kamera & mematikan lampu kamera otomatis (`track.stop()`), bunyi *chime* sintetis tanpa file MP3, notifikasi pindah tab, dan timer akurat. |
| **Backend API** | **FastAPI (Python)** + Uvicorn + Pydantic | Pusat *business logic* (skor LBP, kalkulasi MET, *streak*, generator kode grup 6 digit, *leaderboard*) serta dokumentasi otomatis di `/docs`. |
| **AI Ergonomic Coach (Server-Side)** | **`google-genai` (Gemini 2.5 Flash)** + *Rule-Based Fallback* | Menerima ringkasan JSON angka sesi/skrining dari FastAPI dan mengembalikan saran ergonomi personal (3 poin JSON) dengan cadangan otomatis jika API gagal. |
| **Database & Auth** | **Supabase Cloud** (PostgreSQL + Supabase Auth JWT + RLS) | Autentikasi cepat di FE (`@supabase/supabase-js`) dan penyimpanan 6 tabel utama yang diakses aman oleh FastAPI (`supabase-py`). |
| **Deployment** | **Vercel** (FE + `vercel.json` SPA rewrite) & **Railway / Render** (BE) | Hosting cepat dari 1 repositori GitHub. |

---

## 3. Struktur Monorepo & Kontrak API

### Struktur Folder (1 Repo GitHub)
```text
ergopulse/
├── frontend/                     # React + Vite + TS (Deploy ke Vercel)
│   ├── public/mediapipe/         # Self-host wasm/ & pose_landmarker_lite.task
│   ├── vercel.json               # Rewrite SPA agar refresh route tidak 404
│   └── src/
│       ├── components/           # PostureCam, AdaptiveTimer, ActiveBreakModal, AiCoachCard
│       ├── pages/                # Login, Workspace, ScreeningLBP, MicroExercise, Leaderboard
│       ├── stores/               # useAppStore.ts (Zustand)
│       └── lib/                  # api.ts, supabase.ts, audioAlert.ts
└── backend/                      # FastAPI Python (Deploy ke Railway/Render)
    ├── requirements.txt
    └── app/
        ├── main.py               # Entry point, CORS, health check
        ├── core/                 # config.py, supabase.py (JWT verifier)
        ├── schemas/              # Pydantic models
        ├── routers/              # lbp.py, sessions.py, exercises.py, groups.py, ai_coach.py
        └── services/             # lbp_calc.py, streak.py, llm_coach.py
```

### Kontrak Endpoint FastAPI
1. `GET /health` — Cek status server (juga untuk *keep-alive ping* sebelum demo).
2. `POST /api/lbp-assessments` — Hitung skor risiko LBP (Rendah/Sedang/Tinggi) dan simpan ke DB.
3. `POST /api/focus-sessions` — Simpan log sesi fokus, persentase postur baik, jumlah bungkuk, dan status *Active Break*; perbarui *daily streak*.
4. `POST /api/exercise-logs` — Simpan log *Micro-Exercise*, hitung $\text{MET-menit} = \text{MET} \times \text{Durasi}$, dan perbarui *streak*.
5. `POST /api/groups` & `POST /api/groups/join` — Buat grup (kode 6 karakter unik) atau gabung grup aktif.
6. `GET /api/groups/{code}/leaderboard` — Ambil papan peringkat mingguan anggota grup.
7. `POST /api/ai-coach` — Kirim ringkasan angka sesi/skrining ke Gemini 2.5 Flash (+ *rule-based fallback*) untuk saran ergonomi personal.

---

## 4. Daftar Fitur yang Harus Di-Build Satu per Satu (Step-by-Step Build List)

Bagian ini adalah panduan kerja berurutan. **Selesaikan dan uji satu fitur sampai hijau sebelum lanjut ke fitur berikutnya.**

### Fase 1: Fondasi & Infrastruktur (Setup Awal)
* [ ] **Fitur 1 — Monorepo, Deploy Awal & Auth:**
  * *Backend:* Setup FastAPI, CORS (izinkan `localhost:5173` & URL Vercel), buat 6 tabel di Supabase (`profiles`, `lbp_assessments`, `focus_sessions`, `exercise_logs`, `groups`, `group_members`) beserta RLS.
  * *Frontend:* Setup React + Vite + TS + Tailwind + `shadcn/ui` + `vercel.json`. Buat halaman **Login/Register** (Supabase Auth) dan tombol **Quick Demo Login** (1 klik masuk akun demo).
  * *Kriteria Selesai:* Login berhasil, token JWT tersimpan, dan `GET /health` FastAPI merespons `200 OK` dari frontend.

### Fase 2: Fitur Inti (Core Value — Bobot Penilaian Terbesar)
* [ ] **Fitur 2 — Skrining Baseline & Kalkulator Risiko LBP:**
  * *Frontend:* Form 4 parameter (durasi duduk harian, 3 pertanyaan postur REBA sederhana, aktivitas mingguan IPAQ/GPAQ, skala nyeri 0–10) dengan validasi Zod (tolak angka negatif, kosong, atau duduk $>24$ jam).
  * *Backend:* Endpoint `POST /api/lbp-assessments` menghitung skor deterministik $\rightarrow$ mengeluarkan badge **Rendah** (Hijau), **Sedang** (Kuning), atau **Tinggi** (Merah), perbandingan skor MET terhadap target WHO ($\ge 600$ MET-menit/minggu), dan 2 rekomendasi latihan.
  * *Kriteria Selesai:* Hasil tersimpan ke Supabase dan tampil di ringkasan profil pengguna.

* [ ] **Fitur 3 — AI Webcam Posture Guard (100% Client-Side):**
  * *AI/FE:* Muat `@mediapipe/tasks-vision` dari folder lokal `public/mediapipe/`. Jalankan inferensi di `requestAnimationFrame` dengan *throttle* 100 ms (10 FPS) dan gambar titik bahu-telinga di `<canvas>` (jangan simpan koordinat mentah ke `useState`).
  * *Kalibrasi 5 Detik:* Tombol *"Mulai Kalibrasi"* menghitung rata-rata sudut/rasio jarak vertikal telinga–bahu sebagai acuan `theta_base`.
  * *Deteksi & Peringatan:* Jika membungkuk ($<70^\circ$ atau melenceng $>20^\circ$ dari `theta_base`) selama $\ge 5$ detik (*debounce*), ubah status Zustand ke `Slouching`, nyalakan bingkai kuning/merah lembut, dan bunyikan *chime* Web Audio API (cooldown 30 detik).
  * *Edge Cases & Fallback:* Tangani izin kamera ditolak (mode timer tanpa kamera), cahaya gelap (*confidence* $<0.5$ selama $>3$ detik $\rightarrow$ jeda alarm), matikan kamera via `MediaStreamTrack.stop()` saat keluar halaman, dan tanam pintasan rahasia `Ctrl+Shift+S` (**Simulated Posture Mode**) untuk cadangan panggung.
  * *Kriteria Selesai:* Deteksi bungkuk jalan mulus, CPU $<30\%$, dan Network Tab menunjukkan 0 KB video keluar.

* [ ] **Fitur 4 — Adaptive Ergonomic Timer & Layar Active Break:**
  * *Frontend:* Timer fokus default `45:00` (*Start, Pause, Reset*) berbasis `Date.now()` agar akurat meski pindah tab, dilengkapi sakelar **Demo Mode (15 detik)** di header dan *progress bar* akumulasi duduk harian vs batas 6 jam (360 menit).
  * *Active Break Overlay:* Saat timer mencapai `00:00`, munculkan modal layar penuh memandu 3 gerakan berurutan (*Seated Spinal Twist*, *Standing Cat-Cow*, *Hip Flexor Stretch*) lengkap dengan ilustrasi SVG/Lottie dan hitung mundur (40–60 detik/gerakan, atau 5 detik di *Demo Mode*). Sediakan tombol *"Tunda 5 Menit"* (maks. 1x) dan *"Selesai Break"*.
  * *Backend:* Endpoint `POST /api/focus-sessions` menyimpan log sesi dan memperbarui *daily streak* pengguna.
  * *Kriteria Selesai:* Transisi dari Timer $\rightarrow$ *Active Break* $\rightarrow$ simpan DB berjalan mulus tanpa *error*.

### Fase 3: Fitur Pendukung & Diferensiator AI
* [ ] **Fitur 5 — AI Ergonomic Coach (FastAPI + Gemini 2.5 Flash):**
  * *Backend:* Endpoint `POST /api/ai-coach` menerima ringkasan angka sesi/skrining (`sitting_hours`, `good_posture_pct`, `slouch_count`, `pain_scale`, `weekly_met`) dan mengembalikan JSON 3 poin: `evaluation`, `desk_fix`, dan `recommended_exercise`. Wajib dibungkus `try/catch` dengan *rule-based fallback* agar tidak pernah `500 Internal Server Error`.
  * *Frontend:* Kartu **AI Ergonomic Coach** yang muncul otomatis setelah skrining LBP atau selesai sesi fokus, lengkap dengan *loading skeleton*.
  * *Kriteria Selesai:* Saran personal muncul dalam $<3$ detik dan tetap tampil rapi walau API Key dimatikan/offline.

* [ ] **Fitur 6 — Katalog Micro-Exercise & GPAQ/IPAQ MET Tracker:**
  * *Frontend:* 4 kartu latihan tanpa alat: *Desk Mobility Flow* (5 mnt, 3.0 MET), *Lower Back Relief* (10 mnt, 3.5 MET), *Energizer Cardio Break* (10 mnt, 5.0 MET), dan *Core & Spine Stability* (15 mnt, 4.0 MET) dengan timer latihan interaktif (mendukung percepatan *Demo Mode*).
  * *Backend:* Endpoint `POST /api/exercise-logs` menghitung MET-menit, menyimpan log, dan memperbarui *progress bar* target mingguan pengguna.
  * *Kriteria Selesai:* Menyelesaikan 1 latihan langsung menambah skor MET mingguan di *dashboard*.

* [ ] **Fitur 7 — Peer-Support & Streak Leaderboard:**
  * *Backend:* Endpoint `POST /api/groups` (generate kode 6 karakter unik seperti `ERG94X`), `POST /api/groups/join` (validasi kode, 404 jika salah), dan `GET /api/groups/{code}/leaderboard` (urutkan berdasarkan MET mingguan tertinggi, lalu menit peregangan).
  * *Frontend:* UI buat/salin kode grup, input gabung grup (dengan toast `sonner` jika kode salah), daftar peringkat mingguan dengan penanda 3 besar dan angka *Daily Streak*.
  * *Kriteria Selesai:* Data peringkat langsung terbarui setelah akun demo menyelesaikan *Active Break* atau *Micro-Exercise*.

### Fase 4: Poles, Seeding & Persiapan Demo
* [ ] **Fitur 8 — Polish, Seeding Data & Pengujian Produksi:**
  * Tambahkan indikator **"100% On-Device AI"** + FPS di pojok *Workspace* dan Web Notifications API saat pindah tab.
  * *Seeding* 1 akun demo matang + 1 grup berisi 4–5 akun *dummy* di Supabase agar *Leaderboard* terlihat hidup saat demo.
  * Uji semua *edge case* di URL produksi (Vercel + Railway/Render), rekam video cadangan 30 detik deteksi AI di ruangan terang, lalu lakukan **Code Freeze**.

---

## 5. Batas Ruang Lingkup (Out-of-Scope Hackathon)

Agar tim tidak kehabisan waktu, fitur berikut **dilarang** dikerjakan selama sprint:
* Mengirim atau menyimpan rekaman video/gambar webcam ke server FastAPI atau Supabase Storage.
* Integrasi *smartwatch* (Apple Health, Garmin, Fitbit).
* Fitur *chat* di dalam grup *leaderboard*.
* Deteksi pose AI untuk gerakan *Micro-Exercise* (AI pose hanya untuk posisi duduk di *Workspace*).
* Aplikasi mobile *native* atau ekstensi browser.