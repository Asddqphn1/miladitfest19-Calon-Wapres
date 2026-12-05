-- ==========================================================
-- ErgoPulse — Migrasi Database Supabase (Fitur 1)
-- Sumber: docs/schema.md §5 (single source of truth).
-- Jalankan di Supabase Dashboard -> SQL Editor -> Run.
-- Skrip idempotent: aman dijalankan ulang.
-- ==========================================================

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
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.profiles (id, full_name)
    VALUES (
        NEW.id,
        COALESCE(
            NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''),
            NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
            'Pengguna ErgoPulse'
        )
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ==========================================
-- 4. VIEW LEADERBOARD MINGGUAN (7 HARI TERAKHIR)
-- ==========================================

CREATE OR REPLACE VIEW public.weekly_leaderboard_view
WITH (security_invoker = true) AS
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

DROP POLICY IF EXISTS "Users manage own profile" ON public.profiles;
CREATE POLICY "Users manage own profile" ON public.profiles
    FOR ALL USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users manage own assessments" ON public.lbp_assessments;
CREATE POLICY "Users manage own assessments" ON public.lbp_assessments
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own focus sessions" ON public.focus_sessions;
CREATE POLICY "Users manage own focus sessions" ON public.focus_sessions
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own exercise logs" ON public.exercise_logs;
CREATE POLICY "Users manage own exercise logs" ON public.exercise_logs
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Authenticated users can read groups" ON public.groups;
DROP POLICY IF EXISTS "Users can read joined groups" ON public.groups;
CREATE POLICY "Users can read joined groups" ON public.groups
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.group_members gm
            WHERE gm.group_id = groups.id AND gm.user_id = auth.uid()
        )
    );

DROP POLICY IF EXISTS "Users manage own group membership" ON public.group_members;
CREATE POLICY "Users manage own group membership" ON public.group_members
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

