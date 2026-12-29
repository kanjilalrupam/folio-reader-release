# Folio Reader — Cloud Ebook PWA

An offline-first Progressive Web App ebook reader powered by **React + TypeScript + Vite**, **`foliate-js`** (EPUB), **`pdf.js`** (PDF), **IndexedDB (Dexie)**, and an **All-in-One Supabase backend** (Auth, Postgres, Realtime, Storage — free tier, no credit card required), hosted on **Firebase Hosting**.

## Live App & Cloud Projects
- **Hosting URL:** `https://folio-reader-rk26.web.app` (Firebase Hosting)
- **Supabase Project:** `folio-reader` (`muhakjgyeqouigggaiph`, region `ap-south-1` Mumbai)
- **Folio Cloud** allows 250 MB per user and 100 MB per book. Google Drive uploads are excluded from the cloud quota.
- **Storage bucket** `folio-books` holds objects up to 50 MB. Larger books use two objects, `books/{bookId}.{ext}` and `books/{bookId}.{ext}.part2`, with one catalog entry for the full file size.
- Apply [the quota migration](supabase/migrations/20261229000000_raise_cloud_quota.sql) to the existing authenticated Supabase project. Storage policies match both parts by book ID. The legacy `storage-setup.sql` grants anonymous access and should not be run on this project.

## Book Store

Choose **Browse free books** on the landing page or **Store** in the app. Browse by genre, filter by **EPUB** or **PDF**, or search by title or author. Select a format on a book to save and open it. Each format has its own library entry and reading progress. Guests save books in the browser. Signed-in readers use their preferred storage and new imports are private.

- **Standard Ebooks** — Curated and searchable US public-domain editions from `org:standardebooks` on GitHub (`api.github.com`) packaged directly in the browser as EPUB3 from `src/epub/` via `cdn.jsdelivr.net`. Each edition preserves its CC0 dedication, stylesheet, cover SVG, and navigation TOC.
- **Open Library** — Live catalog search via `openlibrary.org/search.json` showing access status (*Read free*, *Borrow*, *Preview*, or *Catalog*) and linking out to Open Library and Internet Archive lending. The **Indian authors** genre also combines recent fiction and nonfiction picks with a newest-first Open Library query.
- **Open editions** — The 2025 editions of Sundeep Agarwal’s *Practice Python Projects* and *Understanding Python re(gex)?* come from the author's [Practice Python Projects](https://github.com/learnbyexample/practice_python_projects) and [Python regular expressions](https://github.com/learnbyexample/py_regular_expressions) repositories. Folio adapts their Markdown to text-only EPUBs without illustrations under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Code examples retain the MIT license. The separate PDF previews are author-provided samples.
- **Project Gutenberg via GITenberg** — Search uses GitHub’s public repository search API (`api.github.com`), which has anonymous rate limits. Folio reads rights and format records from `cdn.jsdelivr.net`. Imports require a record marked public domain in the USA. Check local copyright rules elsewhere. Folio downloads original PDFs when available and converts supported plain text up to 5 MB into EPUBs with the original license.
- **Green Tea Press and FuturePress** — Selected native EPUBs and PDFs come from pinned revisions on `raw.githubusercontent.com`. The browser checks the file integrity before import. See `src/lib/publisherBooks.ts` for titles, license information and checksums. These curated editions are included in search. Some licenses limit use to noncommercial purposes.
- **External catalogs** — The **Book sources** directory also links directly to [Manybooks](https://manybooks.net/) (genre-sorted archive of 50,000+ free ebooks and discounted titles, with search links) and [BDeBooks](https://bdebooks.com/en/ebooks/) (free PDF and EPUB ebook library with audiobooks).

No catalog API key or server proxy is needed. Search results can include unavailable editions. The format filter applies to the current page. Run `node --experimental-strip-types --test tests/*.test.mjs` (or `node --test tests/*.test.mjs` on Node 24+) for offline tests. To check offline reading, use the production PWA, save both formats of *Pride and Prejudice*, then reopen each without a connection.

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
