# Database Schema Specification — ErgoPulse

Dokumen ini menjadi *single source of truth* untuk struktur database **PostgreSQL (Supabase Cloud)** proyek **ErgoPulse**. Seluruh *query* di FastAPI (`supabase-py`) dan kontrak tipe data di Frontend wajib mengacu pada nama tabel, kolom, dan *constraint* di bawah ini.

---

## 1. Entity Relationship Diagram (ERD)

```text
auth.users (Supabase Auth)
    │ 1
    │
    │ 1
┌───────────────────┐
│     profiles      │
└─────────┬─────────┘
          │ 1
          ├──────────────────────────┬──────────────────────────┬──────────────────────────┐
          │ N                        │ N                        │ N                        │ 1 (Opsional)
          ▼                          ▼                          ▼                          ▼
┌───────────────────┐      ┌───────────────────┐      ┌───────────────────┐      ┌───────────────────┐
│  lbp_assessments  │      │  focus_sessions   │      │   exercise_logs   │      │   group_members   │
└───────────────────┘      └───────────────────┘      └───────────────────┘      └─────────┬─────────┘
                                                                                           │ N
                                                                                           │
                                                                                           │ 1
                                                                                 ┌─────────┴─────────┐
                                                                                 │      groups       │
                                                                                 └───────────────────┘
```

**Catatan Relasi Penting:**
* `profiles.id` berelasi **1-to-1** dengan `auth.users.id` (otomatis dibuat via *Database Trigger* saat registrasi).
* `group_members.user_id` memiliki *constraint* `UNIQUE` agar sesuai dengan aturan PRD: **1 pengguna hanya dapat tergabung di 1 grup aktif sekaligus** (untuk pindah grup, hapus baris lama lalu masukkan baris baru).

---

## 2. Rincian Struktur 6 Tabel Utama

### 1. `profiles`
Menyimpan data profil pengguna, target aktivitas mingguan, dan pelacak *daily streak*.

| Kolom | Tipe Data | Constraint | Default | Keterangan |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | `PRIMARY KEY`, `REFERENCES auth.users(id) ON DELETE CASCADE` | — | ID unik pengguna dari Supabase Auth |
| `full_name` | `text` | `NOT NULL` | `'Pengguna ErgoPulse'` | Nama tampilan di *Workspace* & *Leaderboard* |
| `role` | `text` | `CHECK (role IN ('mahasiswa', 'pekerja'))` | `'mahasiswa'` | Segmen pengguna |
| `gender` | `text` | `CHECK (gender IN ('L', 'P'))` | `NULL` | Opsional, untuk konteks analisis |
| `weekly_met_target` | `integer` | `NOT NULL`, `CHECK (weekly_met_target >= 100)` | `600` | Target standar WHO ($\ge 600$ MET-menit/minggu) |
| `daily_streak` | `integer` | `NOT NULL`, `CHECK (daily_streak >= 0)` | `0` | Jumlah hari berturut-turut aktif |
| `last_active_date` | `date` | `NULL` | `NULL` | Tanggal terakhir menyelesaikan *break*/latihan |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` | Waktu pembuatan profil |
| `updated_at` | `timestamptz` | `NOT NULL` | `now()` | Waktu pembaruan terakhir |

---

### 2. `lbp_assessments`
Menyimpan riwayat skrining risiko *Low Back Pain* (LBP) pengguna.

| Kolom | Tipe Data | Constraint | Default | Keterangan |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | `PRIMARY KEY` | `gen_random_uuid()` | ID asesmen |
| `user_id` | `uuid` | `NOT NULL`, `REFERENCES profiles(id) ON DELETE CASCADE` | — | Pemilik asesmen |
| `sitting_hours` | `numeric(4,1)` | `NOT NULL`, `CHECK (sitting_hours >= 0 AND sitting_hours <= 24)` | — | Durasi duduk harian (jam) |
| `reba_score` | `integer` | `NOT NULL`, `CHECK (reba_score >= 1 AND reba_score <= 15)` | — | Skor postur REBA sederhana |
| `ipaq_met` | `numeric(8,2)` | `NOT NULL`, `CHECK (ipaq_met >= 0)` | — | Skor aktivitas mingguan awal (MET-menit) |
| `pain_scale` | `integer` | `NOT NULL`, `CHECK (pain_scale >= 0 AND pain_scale <= 10)` | `0` | Skala nyeri punggung bawah (0–10) |
| `risk_level` | `text` | `NOT NULL`, `CHECK (risk_level IN ('Rendah', 'Sedang', 'Tinggi'))` | — | Hasil kalkulasi deterministik |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` | Waktu skrining |

---

### 3. `focus_sessions`
Mencatat log setiap sesi fokus di *Workspace* dan status penyelesaian *Active Break*.

| Kolom | Tipe Data | Constraint | Default | Keterangan |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | `PRIMARY KEY` | `gen_random_uuid()` | ID sesi |
| `user_id` | `uuid` | `NOT NULL`, `REFERENCES profiles(id) ON DELETE CASCADE` | — | Pemilik sesi |
| `duration_min` | `integer` | `NOT NULL`, `CHECK (duration_min >= 0)` | — | Durasi duduk fokus (menit) |
| `good_posture_pct` | `numeric(5,2)` | `NOT NULL`, `CHECK (good_posture_pct >= 0 AND good_posture_pct <= 100)` | `100` | Persentase postur tegak selama sesi |
| `slouch_count` | `integer` | `NOT NULL`, `CHECK (slouch_count >= 0)` | `0` | Frekuensi peringatan membungkuk |
| `break_completed` | `boolean` | `NOT NULL` | `false` | `true` jika pengguna menuntaskan *Active Break* |
| `stretch_minutes` | `integer` | `NOT NULL`, `CHECK (stretch_minutes >= 0)` | `0` | Tambahan menit peregangan (default `3` jika *break* selesai) |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` | Waktu selesai sesi |

---

### 4. `exercise_logs`
Mencatat riwayat *Micro-Exercise* dan konversi otomatis ke satuan MET-menit.

| Kolom | Tipe Data | Constraint | Default | Keterangan |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | `PRIMARY KEY` | `gen_random_uuid()` | ID log latihan |
| `user_id` | `uuid` | `NOT NULL`, `REFERENCES profiles(id) ON DELETE CASCADE` | — | Pemilik log |
| `exercise_id` | `text` | `NOT NULL` | — | Slug latihan (`desk-mobility`, `lower-back-relief`, dll.) |
| `exercise_name` | `text` | `NOT NULL` | — | Nama latihan untuk tampilan riwayat |
| `duration_min` | `integer` | `NOT NULL`, `CHECK (duration_min > 0)` | — | Durasi latihan (5–15 menit) |
| `met_value` | `numeric(4,2)` | `NOT NULL`, `CHECK (met_value > 0)` | — | Nilai intensitas MET (3.0 – 5.0) |
| `met_minutes` | `numeric(8,2)` | `GENERATED ALWAYS AS (duration_min * met_value) STORED` | — | Dihitung otomatis oleh PostgreSQL |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` | Waktu selesai latihan |

---

### 5. `groups`
Menyimpan data grup *Peer-Support* berbasis kode undangan 6 karakter.

| Kolom | Tipe Data | Constraint | Default | Keterangan |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | `PRIMARY KEY` | `gen_random_uuid()` | ID grup |
| `name` | `text` | `NOT NULL`, `CHECK (char_length(name) >= 2)` | — | Nama grup (misal: *Tim Skripsi TI UIR*) |
| `invite_code` | `varchar(6)` | `NOT NULL`, `UNIQUE`, `CHECK (invite_code ~ '^[A-Z0-9]{6}$')` | — | Kode unik 6 karakter kapital (misal: `ERG94X`) |
| `created_by` | `uuid` | `REFERENCES profiles(id) ON DELETE SET NULL` | — | Pembuat grup |
| `created_at` | `timestamptz` | `NOT NULL` | `now()` | Waktu pembuatan grup |

---

### 6. `group_members`
Tabel relasi keanggotaan grup (dibatasi 1 grup aktif per pengguna).

| Kolom | Tipe Data | Constraint | Default | Keterangan |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `uuid` | `PRIMARY KEY` | `gen_random_uuid()` | ID keanggotaan |
| `group_id` | `uuid` | `NOT NULL`, `REFERENCES groups(id) ON DELETE CASCADE` | — | Referensi ke `groups.id` |
| `user_id` | `uuid` | `NOT NULL`, `UNIQUE`, `REFERENCES profiles(id) ON DELETE CASCADE` | — | `UNIQUE` memastikan 1 user = 1 grup aktif |
| `joined_at` | `timestamptz` | `NOT NULL` | `now()` | Waktu bergabung |

---

## 3. View & Indexing untuk Performa Query

1. **Index Wajib:**
   * `idx_focus_sessions_user_date` pada `focus_sessions(user_id, created_at DESC)` — mempercepat kalkulasi total duduk harian (*Daily Sitting Time*).
   * `idx_exercise_logs_user_date` pada `exercise_logs(user_id, created_at DESC)` — mempercepat agregasi MET 7 hari terakhir.
   * `idx_group_members_group_id` pada `group_members(group_id)` — mempercepat *join* papan peringkat.

2. **Database View (`weekly_leaderboard_view`):**
   Menyederhanakan *query* `GET /api/groups/{code}/leaderboard` di FastAPI. View ini otomatis menjumlahkan `met_minutes` dari `exercise_logs` dan `stretch_minutes` dari `focus_sessions` dalam **7 hari terakhir** untuk setiap anggota grup, lalu mengurutkannya berdasarkan `weekly_met DESC, weekly_stretch_min DESC, daily_streak DESC`.

---

## 4. Aturan Row Level Security (RLS)

RLS diaktifkan pada seluruh 6 tabel untuk mencegah akses lintas pengguna dari sisi *client*:
* `profiles`, `lbp_assessments`, `focus_sessions`, `exercise_logs`: Pengguna hanya boleh `SELECT`, `INSERT`, dan `UPDATE` baris dengan `auth.uid() = user_id` (atau `id`).
* `groups` & `group_members`: Pengguna yang terautentikasi boleh membaca grup yang mereka ikuti dan memperbarui keanggotaan dirinya sendiri.
* **Catatan FastAPI:** Backend FastAPI menggunakan `SUPABASE_SERVICE_ROLE_KEY` setelah memverifikasi JWT pengguna secara eksplisit di `core/auth.py` agar dapat melakukan agregasi *leaderboard* lintas anggota dalam satu grup yang sama secara aman.

---

## 5. Skrip Migrasi SQL Siap Jalan (Supabase SQL Editor)

Skrip ini bersifat *idempotent* (`IF NOT EXISTS` / `CREATE OR REPLACE`) sehingga aman dijalankan saat inisialisasi awal tanpa merusak tabel yang sudah ada.

```sql
-- ==========================================
-- 1. TABEL UTAMA
-- ==========================================

CREATE TABLE IF NOT EXISTS public.profiles (
    id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name text NOT NULL DEFAULT 'Pengguna ErgoPulse',
    role text CHECK (role IN ('mahasiswa', 'pekerja')) DEFAULT 'mahasiswa',
    gender text CHECK (gender IN ('L', 'P')),
    weekly_met_target integer NOT NULL DEFAULT 600 CHECK (weekly_met_target >= 100),
    daily_streak integer NOT NULL DEFAULT 0 CHECK (daily_streak >= 0),
    last_active_date date,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.lbp_assessments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    sitting_hours numeric(4,1) NOT NULL CHECK (sitting_hours >= 0 AND sitting_hours <= 24),
    reba_score integer NOT NULL CHECK (reba_score >= 1 AND reba_score <= 15),
    ipaq_met numeric(8,2) NOT NULL CHECK (ipaq_met >= 0),
    pain_scale integer NOT NULL DEFAULT 0 CHECK (pain_scale >= 0 AND pain_scale <= 10),
    risk_level text NOT NULL CHECK (risk_level IN ('Rendah', 'Sedang', 'Tinggi')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.focus_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    duration_min integer NOT NULL CHECK (duration_min >= 0),
    good_posture_pct numeric(5,2) NOT NULL DEFAULT 100 CHECK (good_posture_pct >= 0 AND good_posture_pct <= 100),
    slouch_count integer NOT NULL DEFAULT 0 CHECK (slouch_count >= 0),
    break_completed boolean NOT NULL DEFAULT false,
    stretch_minutes integer NOT NULL DEFAULT 0 CHECK (stretch_minutes >= 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.exercise_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    exercise_id text NOT NULL,
    exercise_name text NOT NULL,
    duration_min integer NOT NULL CHECK (duration_min > 0),
    met_value numeric(4,2) NOT NULL CHECK (met_value > 0),
    met_minutes numeric(8,2) GENERATED ALWAYS AS (duration_min * met_value) STORED,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.groups (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (char_length(name) >= 2),
    invite_code varchar(6) NOT NULL UNIQUE CHECK (invite_code ~ '^[A-Z0-9]{6}$'),
    created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.group_members (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
    user_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
    joined_at timestamptz NOT NULL DEFAULT now()
);

-- ==========================================
-- 2. INDEXING
-- ==========================================

CREATE INDEX IF NOT EXISTS idx_focus_sessions_user_date ON public.focus_sessions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_exercise_logs_user_date ON public.exercise_logs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lbp_assessments_user_date ON public.lbp_assessments(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_group_members_group_id ON public.group_members(group_id);

-- ==========================================
-- 3. TRIGGER AUTO-CREATE PROFILE SAAT SIGNUP
-- ==========================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
    INSERT INTO public.profiles (id, full_name)
    VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1))
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ==========================================
-- 4. VIEW LEADERBOARD MINGGUAN (7 HARI TERAKHIR)
-- ==========================================

CREATE OR REPLACE VIEW public.weekly_leaderboard_view AS
SELECT
    g.id AS group_id,
    g.invite_code,
    g.name AS group_name,
    p.id AS user_id,
    p.full_name,
    p.daily_streak,
    COALESCE(ex.weekly_met, 0) AS weekly_met,
    COALESCE(fs.weekly_stretch_min, 0) AS weekly_stretch_min
FROM public.group_members gm
JOIN public.groups g ON g.id = gm.group_id
JOIN public.profiles p ON p.id = gm.user_id
LEFT JOIN (
    SELECT user_id, SUM(met_minutes) AS weekly_met
    FROM public.exercise_logs
    WHERE created_at >= now() - interval '7 days'
    GROUP BY user_id
) ex ON ex.user_id = p.id
LEFT JOIN (
    SELECT user_id, SUM(stretch_minutes) AS weekly_stretch_min
    FROM public.focus_sessions
    WHERE created_at >= now() - interval '7 days'
    GROUP BY user_id
) fs ON fs.user_id = p.id
ORDER BY weekly_met DESC, weekly_stretch_min DESC, p.daily_streak DESC;

-- ==========================================
-- 5. AKTIVASI ROW LEVEL SECURITY (RLS)
-- ==========================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lbp_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.focus_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exercise_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own profile" ON public.profiles
    FOR ALL USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

CREATE POLICY "Users manage own assessments" ON public.lbp_assessments
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users manage own focus sessions" ON public.focus_sessions
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users manage own exercise logs" ON public.exercise_logs
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Authenticated users can read groups" ON public.groups
    FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Users manage own group membership" ON public.group_members
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
```