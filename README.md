# Folio Reader — Cloud Ebook PWA

An offline-first Progressive Web App ebook reader powered by **React + TypeScript + Vite**, **`foliate-js`** (EPUB), **`pdf.js`** (PDF), **IndexedDB (Dexie)**, and an **All-in-One Supabase backend** (Auth, Postgres, Realtime, Storage — free tier, no credit card required), hosted on **Firebase Hosting**.

## Live App & Cloud Projects
- **Hosting URL:** `https://folio-reader-rk26.web.app` (Firebase Hosting)
- **Supabase Project:** `folio-reader` (`muhakjgyeqouigggaiph`, region `ap-south-1` Mumbai)
- **Folio Cloud** allows 250 MB per user and 100 MB per book. Google Drive uploads are excluded from the cloud quota.
- **Storage bucket** `folio-books` holds objects up to 50 MB. Larger books use two objects, `books/{bookId}.{ext}` and `books/{bookId}.{ext}.part2`, with one catalog entry for the full file size.
- Apply [the quota migration](supabase/migrations/20261229000000_raise_cloud_quota.sql) to the existing authenticated Supabase project. Storage policies match both parts by book ID. The legacy `storage-setup.sql` grants anonymous access and should not be run on this project.

## Architecture
- **`public.books`** — Central catalog (`books/{bookId}.{ext}` & `covers/{bookId}.webp`), globally deduplicated by SHA-256. Shared books are readable by all signed-in users; private books & edits/deletes are uploader-only.
- **`public.profiles`** — User display name, email, and reading preferences (including `pageFlip`).
- **`public.user_library`** — Per-user shelf state, reading status, and exact EPUB CFI / PDF page progress.
- **`public.reading_history`** — Cross-device reading history (device label, chapter, progress, duration).
- **`public.annotations`** — Highlights, notes, and bookmarks with Markdown/JSON export.
- **IndexedDB (`Dexie.js`)** — Offline-first cache so downloaded books open instantaneously with zero egress.

## One-Time Google OAuth Setup (Optional)
Email/Password auth works immediately. To enable **Continue with Google**:
1. Open **Supabase Dashboard → Authentication → Sign In / Providers → Google**.
2. Paste your Google OAuth Client ID & Secret and add redirect URL:
   - `https://muhakjgyeqouigggaiph.supabase.co/auth/v1/callback`
3. Under **Authentication → URL Configuration**, set **Site URL** to `https://folio-reader-rk26.web.app` and add `http://localhost:5173` to Redirect URLs.

## Vercel Deployment
1. Push this repo to GitHub and import it in [Vercel](https://vercel.com/new).
2. `vercel.json` is already configured (Vite build, SPA rewrites, SW `no-cache`, security headers).
3. Add these **Environment Variables** in Vercel Project Settings:
   - `VITE_SUPABASE_URL` = `https://muhakjgyeqouigggaiph.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = *(your Supabase publishable key from `.env.local`)*
   - `VITE_SUPABASE_BUCKET` = `folio-books`
4. Add your Vercel domain (`https://*.vercel.app/**` and your exact Vercel production URL) to **Supabase → Authentication → URL Configuration → Redirect URLs** and **Google Cloud → OAuth Client → Authorized JavaScript origins**.

## Build & Deploy (Firebase Hosting)
```bash
npm run build
npx -y firebase-tools@latest deploy --only hosting --project folio-reader-rk26
```
