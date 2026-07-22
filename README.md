# FitDoc — Adaptive Gym Tracker & Planner

Struktur proyek yang dihasilkan:

```
fitdoc/
├── supabase/schema.sql          # Langkah 1 — DDL + RLS
├── types/database.ts            # Langkah 2 — TypeScript types
├── lib/adaptive-engine.ts       # Langkah 3 — Adaptive Engine
├── lib/supabase/client.ts       # Supabase browser client
├── lib/supabase/server.ts       # Supabase server client (Server Components/Actions)
├── lib/supabase/middleware.ts   # Session refresh + route-protection helper
├── middleware.ts                # Root middleware — wires up the helper above
├── components/workout/
│   ├── RestTimer.tsx            # Timer istirahat 90–180s + pulse indicator
│   └── ExerciseCard.tsx         # Set logger + Last Performance + saran overload
├── components/planner/
│   └── WeekPreview.tsx          # Grid 7 hari: split terjadwal vs rest day
├── app/workout/page.tsx         # Langkah 4 — Halaman Workout Tracker
├── app/planner/page.tsx         # Weekly Planner — input hari & fatigue, generate split
├── app/login/page.tsx           # Auth — form Magic Link
├── app/auth/callback/route.ts   # Auth — tukar code magic link jadi session
├── app/api/recommendation/route.ts  # Server route: Gemini + fallback rule-based
├── tailwind.config.ts           # Token desain (dark, aksen "vital" & "clinical")
├── package.json
└── .env.local.example
```

### Alur Auth (Magic Link)

1. User buka `/planner` atau `/workout` tanpa sesi → `middleware.ts` redirect ke `/login?next=/planner`.
2. Di `/login`, user isi email → `supabase.auth.signInWithOtp()` mengirim email berisi link ke `/auth/callback?code=...&next=/planner`.
3. `app/auth/callback/route.ts` menukar `code` tersebut menjadi session (`exchangeCodeForSession`) lalu redirect ke `next`.
4. `middleware.ts` berjalan di setiap request untuk me-refresh cookie session Supabase, sekaligus menjaga `/workout` & `/planner` tetap terproteksi.

**Penting:** di Supabase dashboard → **Authentication → URL Configuration**, tambahkan ke **Redirect URLs**:
- `http://localhost:3000/auth/callback` (development)
- `https://<domain-vercel-anda>/auth/callback` (production)

---

## Langkah 5 — Panduan Deployment (Gratis: Supabase + Vercel)

### A. Setup Supabase

1. Buat akun di [supabase.com](https://supabase.com) → **New Project**. Pilih region terdekat (mis. Singapore untuk latensi terbaik dari Indonesia). Simpan **Database Password** yang dibuat.
2. Buka **SQL Editor** di dashboard Supabase → **New query** → tempel seluruh isi `supabase/schema.sql` → **Run**. Ini akan membuat semua tabel, enum, index, RLS policy, seed exercises, dan trigger auto-profile.
3. Buka **Authentication → Providers** → pastikan **Email** aktif. Untuk pengalaman "magic link" (tanpa password, cocok untuk dokter yang buru-buru), buka **Authentication → Email Templates** dan aktifkan **Magic Link** sebagai metode login utama di kode auth Anda (`supabase.auth.signInWithOtp({ email })`).
4. Buka **Project Settings → API**. Catat dua nilai ini untuk langkah berikutnya:
   - `Project URL` → jadi `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` key → jadi `NEXT_PUBLIC_SUPABASE_ANON_KEY`

### B. Setup Gemini API (opsional, gratis)

1. Buka [aistudio.google.com/app/apikey](https://aistudio.google.com/app/apikey) → **Create API key**.
2. Simpan sebagai `GEMINI_API_KEY`. Karena `getAIRecommendation()` di `lib/adaptive-engine.ts` sudah punya fallback rule-based, aplikasi tetap berjalan normal walau key ini kosong atau kuota habis.

### C. Jalankan secara lokal

```bash
npm install
cp .env.local.example .env.local
# isi .env.local dengan 3 nilai di atas
npm run dev
```

### D. Deploy ke Vercel (gratis)

1. Push project ini ke repo GitHub.
2. Buka [vercel.com](https://vercel.com) → **Add New → Project** → import repo tersebut.
3. Saat konfigurasi, buka bagian **Environment Variables** dan tambahkan tiga variabel yang sama seperti di `.env.local`:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `GEMINI_API_KEY` (server-only — jangan beri prefix `NEXT_PUBLIC_`)
4. Klik **Deploy**. Vercel otomatis build (`next build`) dan memberi URL produksi (`https://fitdoc-xxxx.vercel.app`).
5. **Redirect URL untuk Magic Link:** kembali ke Supabase → **Authentication → URL Configuration** → tambahkan URL produksi Vercel Anda ke **Redirect URLs**, supaya link login yang dikirim ke email mengarah ke domain yang benar (bukan `localhost`).
6. Setiap `git push` ke branch utama akan otomatis re-deploy (CI/CD bawaan Vercel) — cocok untuk iterasi cepat tanpa server sendiri.

Total biaya berjalan di tier gratis: Supabase Free Tier (500MB DB, cukup untuk ribuan sesi latihan) + Vercel Hobby + Gemini free tier.
