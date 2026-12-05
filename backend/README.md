# ErgoPulse Backend — Fitur 1 (Fondasi, CORS, Auth, 6 Tabel Supabase)

## 1. Setup

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
# atau, jika memakai uv: uv sync
```

## 2. Buat 6 tabel + RLS di Supabase

1. Buka Supabase Dashboard → **SQL Editor** → **New query**.
2. Paste seluruh isi `supabase/migration.sql` lalu klik **Run**.
3. Pastikan output sukses; cek tabel di **Table Editor**: `profiles`, `lbp_assessments`, `focus_sessions`, `exercise_logs`, `groups`, `group_members`.

Skrip sudah mencakup index, trigger auto-create profile saat signup, view `weekly_leaderboard_view`, dan kebijakan RLS untuk keenam tabel. Skrip idempotent, aman dijalankan ulang.

## 3. Konfigurasi environment

Salin `.env.example` menjadi `.env`, lalu isi:

```
SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service_role key dari Project Settings -> API>
CORS_ORIGINS=http://localhost:5173
```

`SUPABASE_SERVICE_ROLE_KEY` bersifat rahasia dan hanya boleh ada di backend. Origin Vercel produksi (`https://*.vercel.app`) otomatis diizinkan oleh CORS.

## 4. Jalankan server

```powershell
python -m uvicorn app.main:app --reload --port 8000
```

- Swagger UI: http://127.0.0.1:8000/docs
- Health check: http://127.0.0.1:8000/health

## 5. Uji cepat

```powershell
# Health (harus 200 OK)
curl http://127.0.0.1:8000/health

# Preflight CORS dari frontend
curl -i -X OPTIONS http://127.0.0.1:8000/health -H "Origin: http://localhost:5173" -H "Access-Control-Request-Method: GET"

# Endpoint terproteksi tanpa token (harus 401)
curl -i http://127.0.0.1:8000/api/auth/me

# Endpoint terproteksi dengan JWT dari login Supabase (harus 200)
curl http://127.0.0.1:8000/api/auth/me -H "Authorization: Bearer <access_token>"
```

Tes otomatis:

```powershell
python tests/test_feature1.py
# atau: python -m pytest tests/test_feature1.py -q
```
