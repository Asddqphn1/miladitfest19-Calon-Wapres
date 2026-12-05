# Design System & UI/UX Specification — ErgoPulse

Dokumen ini menjadi panduan visual, alur pengalaman pengguna (*UI/UX Flow*), sistem desain (*Design System*), spesifikasi komponen, serta keputusan desain teknis untuk **ErgoPulse**.

---

## 1. Arah Visual & Tema (*Calm Digital Health*)

ErgoPulse mengusung tema **Calm Clinical Wellness** — memadukan kesan medis yang kredibel dan bersih dengan nuansa *wellness* yang menenangkan. Karena aplikasi ini dibuka berjam-jam di sebelah jendela kerja/kuliah pengguna, antarmuka dirancang agar **tidak melelahkan mata (*low visual fatigue*)**, bebas dari warna mencolok yang agresif, dan menggunakan ruang kosong (*whitespace*) yang lega.

* **Prinsip Utama:**
  1. **Calm & Non-Intrusive:** Peringatan membungkuk harus terasa seperti pengingat lembut dari fisioterapis, bukan alarm darurat yang bikin panik.
  2. **Trust & Privacy First:** Elemen privasi (*"100% On-Device AI"*) dan status kamera ditampilkan secara eksplisit agar pengguna nyaman menyalakan *webcam*.
  3. **Glanceable Metrics:** Angka penting (timer fokus, sudut postur, skor MET, *streak*) harus terbaca dalam 1 detik dengan hierarki tipografi yang tegas.

---

## 2. UI/UX User Flow

Alur navigasi dirancang linear dan minim friksi agar pengguna baru (dan dewan juri saat demo 5 menit) dapat merasakan seluruh nilai produk tanpa tersesat.

```text
[Login / Quick Demo Login]
          │
          ▼
[Skrining Baseline LBP] ──(Bisa dilewati, muncul banner pengingat di Workspace)
          │
          ▼ (Output: Badge Risiko LBP + AI Coach Card)
┌─────────────────────────────────────────────────────────────┐
│                  WORKSPACE (Halaman Utama)                  │
│  [1. Kalibrasi 5 dtk] ──► [2. Live Posture + Timer 45:00]   │
│         │                         │                         │
│   (Jika bungkuk <70° ≥5 dtk)      │ (Saat Timer = 00:00)    │
│         ▼                         ▼                         │
│  [Soft Amber Border +     [FULLSCREEN OVERLAY:              │
│   Web Audio Chime]         ACTIVE BREAK (3 Gerakan)]        │
│                                   │                         │
│                           (Selesai Break)                   │
│                                   ▼                         │
│                    [Update Streak + AI Coach Card]          │
└─────────────────────────────────────────────────────────────┘
          │                                       │
          ▼                                       ▼
[Micro-Exercise & MET Tracker]         [Peer-Support Leaderboard]
(Pilih 4 latihan 5-15 mnt ->           (Buat/Gabung Kode 6 Digit ->
 Konversi MET-menit mingguan)           Peringkat MET & Daily Streak)
```

---

## 3. Design System (Tailwind CSS Tokens)

### A. Palet Warna (*Health & Wellness Palette*)

| Peran Warna | Nama & Kode Hex | Kelas Tailwind | Penggunaan Spesifik |
| :--- | :--- | :--- | :--- |
| **Primary (Brand)** | Medical Teal `#0D9488` | `teal-600` (hover: `teal-700`) | Tombol utama (*Mulai Fokus*, *Kalibrasi*), tab aktif, *progress bar* utama. |
| **Primary Soft** | Mint Wash `#CCFBF1` / `#F0FDFA` | `teal-100` / `teal-50` | Latar ikon, badge *"100% On-Device AI"*, *highlight* kartu aktif. |
| **Background** | Clinical Off-White `#F8FAFC` | `slate-50` | Latar belakang utama halaman agar mata tidak silau oleh putih murni. |
| **Surface (Card)** | Pure White `#FFFFFF` | `white` + `border-slate-200` | Kartu *Workspace*, form LBP, kartu latihan, dan tabel *Leaderboard*. |
| **Text Primary** | Deep Slate `#0F172A` | `slate-900` | Judul, angka timer, dan metrik utama. |
| **Text Secondary** | Muted Slate `#64748B` | `slate-500` | Label form, subjudul, keterangan durasi & MET. |
| **Status: Good** | Wellness Emerald `#10B981` | `emerald-500` / `emerald-50` | Status postur tegak (`Ergonomis`), risiko LBP Rendah, *streak* aktif. |
| **Status: Warning** | Soft Amber `#F59E0B` | `amber-500` / `amber-50` | Peringatan postur membungkuk (`Slouching`), risiko LBP Sedang. |
| **Status: Danger** | Clinical Rose `#E11D48` | `rose-600` / `rose-50` | Risiko LBP Tinggi, validasi form *error*, batas duduk >6 jam terlampaui. |

### B. Tipografi

* **Font Utama:** `Plus Jakarta Sans` (atau `Inter` sebagai *fallback* sistem) — memiliki keterbacaan tinggi untuk antarmuka kesehatan modern.
* **Angka & Timer:** Wajib menggunakan kelas Tailwind **`tabular-nums`** (`font-variant-numeric: tabular-nums`) pada semua timer, sudut derajat (`74°`), FPS, dan skor MET agar angka tidak bergeser (*jitter*) saat berubah tiap detik.

| Level | Ukuran & Weight | Kelas Tailwind | Contoh Penggunaan |
| :--- | :--- | :--- | :--- |
| **Display Timer** | 48px–56px / Bold | `text-5xl font-bold tracking-tight tabular-nums` | Hitung mundur *Adaptive Timer* (`45:00`) dan *Active Break*. |
| **Page Title (H1)** | 24px / SemiBold | `text-2xl font-semibold text-slate-900` | Judul halaman (*Live Workspace*, *Kalkulator Risiko LBP*). |
| **Card Title (H2)** | 18px / SemiBold | `text-lg font-semibold text-slate-900` | Judul panel kamera, judul kartu latihan, nama grup. |
| **Body** | 14px / Regular | `text-sm text-slate-600 leading-relaxed` | Instruksi peregangan, evaluasi *AI Ergonomic Coach*. |
| **Badge / Caption** | 12px / Medium | `text-xs font-medium` | Label *"100% On-Device AI"*, satuan `MET-menit/minggu`. |

### C. Spacing, Radius & Elevation

* **Border Radius:** Gunakan sudut membulat lembut untuk kesan ramah (*friendly health app*): `rounded-2xl` (16px) untuk kartu utama & modal, `rounded-xl` (12px) untuk tombol & input, serta `rounded-full` untuk *badge* status dan *pill* indikator.
* **Elevation:** Hindari *drop-shadow* tebal. Gunakan kombinasi `border border-slate-200/80 shadow-sm` agar antarmuka terasa ringan dan modern.
* **Grid Layout:** *Workspace* desktop menggunakan 12-kolom (`grid-cols-1 lg:grid-cols-12 gap-6`): 7 kolom untuk *Live Posture Cam* + *Adaptive Timer*, dan 5 kolom untuk *Daily Sitting Progress*, *AI Coach Card*, serta *Mini Streak*.

---

## 4. Inventaris Komponen (Component Architecture)

Dibangun di atas primitif **`shadcn/ui`** dan ikon **`lucide-react`** untuk menjaga konsistensi dan kecepatan *development*.

### A. Navigasi & Global Shell
* **`TopNavbar`:** Logo ErgoPulse (ikon denyut/tulang belakang warna `teal-600`), 4 menu utama (*Workspace*, *Skrining LBP*, *Micro-Exercise*, *Leaderboard*), tombol **Demo Mode Toggle** (`15 dtk` — diberi warna aksen ungu/teal lembut agar mudah diakses saat presentasi), dan menu profil/logout.

### B. Komponen Domain Utama
1. **`PostureCamCard`:**
   * Menampilkan `<video>` (mirror horizontal `scale-x-[-1]`) dengan `<canvas>` *overlay* transparan di atasnya untuk menggambar titik bahu–telinga.
   * **Header Kartu:** Pill status dinamis (`Postur Ergonomis` hijau / `Peringatan Membungkuk` kuning / `Kamera Nonaktif` abu) + badge kecil **`ShieldCheck` 100% On-Device AI** dan indikator FPS.
   * **Footer Kartu:** Tombol *"Kalibrasi Postur (5 dtk)"* dan indikator sudut/deviasi *real-time*.
2. **`AdaptiveTimerCard`:**
   * Lingkaran *progress* SVG (atau *progress bar* bersih) mengelilingi angka `45:00` (`tabular-nums`).
   * Tombol kontrol *Start / Pause / Reset*.
   * Bar bawah: **Akumulasi Duduk Harian** (contoh: `2j 15m / 6j 00m batas aman`) dengan warna berubah ke `amber-500` saat $>4$ jam dan `rose-600` saat $\ge 6$ jam.
3. **`ActiveBreakOverlay` (Fullscreen Modal):**
   * Latar belakang lembut (`bg-teal-950/90 backdrop-blur-md`) untuk memutus fokus kerja sejenak.
   * Menampilkan *stepper* 3 gerakan (*Seated Spinal Twist* $\rightarrow$ *Standing Cat-Cow* $\rightarrow$ *Hip Flexor Stretch*), ilustrasi SVG/Lottie di tengah, instruksi maks. 2 kalimat, timer mundur, tombol *"Tunda 5 Menit (maks 1x)"*, dan *"Selesai Break"*.
4. **`LbpScreeningForm` & `LbpRiskCard`:**
   * Form 4 bagian dengan validasi Zod *inline* tepat di bawah *field* jika salah.
   * Kartu hasil menampilkan kategori risiko (**Rendah / Sedang / Tinggi**), perbandingan skor MET terhadap target WHO ($\ge 600$ MET-menit/minggu), dan 2 tombol pintasan latihan yang direkomendasikan.
5. **`AiCoachCard`:**
   * Kartu khusus beraksen `border-teal-200 bg-teal-50/50` dengan ikon `Sparkles`.
   * Menampilkan 3 blok ringkas hasil `/api/ai-coach`: **Evaluasi Sesi**, **Perbaikan Setup Meja**, dan **Rekomendasi Latihan**, lengkap dengan *skeleton loader* saat *fetching*.
6. **`MicroExerciseCard` & `ExercisePlayerModal`:**
   * Kartu katalog 4 latihan (*Desk Mobility Flow*, *Lower Back Relief*, *Energizer Cardio Break*, *Core & Spine Stability*) menampilkan durasi, nilai MET, dan estimasi tambahan MET-menit.
7. **`LeaderboardPanel`:**
   * Header kode grup 6 digit (misal `ERG94X`) dengan tombol *Copy* 1 klik dan modal *Gabung Grup*.
   * Daftar peringkat mingguan dengan ikon mahkota/medali untuk 3 besar, badge api (`Flame`) untuk *Daily Streak*, serta total MET-menit minggu ini.

---

## 5. Technical Design Decisions (UI/UX Engineering)

| No | Keputusan Desain Teknis | Alasan & Dampak ke Pengalaman Pengguna |
| :--- | :--- | :--- |
| **1** | **Peringatan Postur Menggunakan Soft Amber Pulse + Nada Web Audio Halus** | Warna merah menyala (*hard red*) atau *popup* yang memblokir layar akan mengganggu konsentrasi mahasiswa/pekerja dan membuat mereka mematikan aplikasi. Bingkai `ring-4 ring-amber-400/70 animate-pulse` di sekitar pratinjau kamera + bunyi *chime* lembut (cooldown 30 detik) efektif mengingatkan tanpa memicu stres. |
| **2** | **Gambar Landmark MediaPipe di `<canvas>` (Bukan Elemen DOM/SVG React)** | Menggambar titik bahu dan garis leher 10–15 kali per detik via DOM/SVG akan membebani *reconciliation* React. Menggunakan `<canvas>` imperatif di atas `<video>` lewat `useRef` menjaga antarmuka tetap mulus di 60 FPS saat pengguna mengetik atau mengklik tombol lain. |
| **3** | **Wajib `tabular-nums` pada Semua Metrik Dinamis** | Timer mundur, skor sudut (`72°`), dan pembacaan FPS berubah terus-menerus. Tanpa `tabular-nums`, lebar karakter angka berubah-ubah dan membuat teks di sebelahnya bergoyang (*layout shift*). |
| **4** | **Graceful Degradation Saat Kamera Ditolak / Ruangan Gelap** | Jika pengguna menolak izin kamera (`NotAllowedError`), `PostureCamCard` tidak boleh rusak atau menampilkan kotak hitam kosong. Komponen otomatis berubah menjadi kartu informatif (*"Mode Timer Ergonomi Aktif — Kamera Dimatikan"*) dengan tombol *"Coba Aktifkan Kamera"* agar pengguna tetap bisa memakai timer dan *Active Break*. |
| **5** | **Desktop-First untuk Workspace, Mobile-Friendly untuk Exercise & Leaderboard** | Secara kontekstual, pemantauan postur *webcam* terjadi di depan laptop/PC (`>= 1280px`). Namun saat melakukan peregangan *Micro-Exercise* sambil berdiri atau mengecek *Leaderboard* bersama teman, pengguna sering membuka HP—sehingga dua halaman tersebut dirancang responsif penuh untuk layar *mobile*. |
| **6** | **Badge Privasi Persisten & Pintasan Demo Tersembunyi** | Badge *"100% On-Device AI"* diletakkan permanen di sudut *PostureCamCard* untuk menjawab kekhawatiran privasi secara instan. Sementara itu, sakelar *Demo Mode* diletakkan rapi di *navbar* dan *Simulated Posture Mode* disembunyikan di pintasan `Ctrl+Shift+S` agar tidak mengotori UI pengguna asli namun siap menyelamatkan demo di panggung. |