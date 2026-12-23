-- Folio Reader — Supabase Storage Setup (Free Tier, No Credit Card Required)
-- Already applied to project `folio-reader` (`muhakjgyeqouigggaiph`, region `ap-south-1`).
--
-- SECURITY NOTE (Spark Free Plan Trade-Off):
-- Because Firebase Auth does not include a `role: 'authenticated'` JWT claim without
-- deploying a Cloud Function (which requires Firebase Blaze billing), these policies
-- allow `anon` + `authenticated` access strictly scoped to the `folio-books` bucket,
-- `books/` and `covers/` folders, 50 MB size cap, and EPUB/PDF/image MIME allowlist.
-- Book IDs are unguessable UUIDv4 values; ownership & shared/private catalog visibility
-- are enforced in Cloud Firestore Security Rules (`books/{bookId}`).
--
-- If you later upgrade Firebase to Blaze and add a `role: 'authenticated'` custom claim
-- + Supabase Firebase Third-Party Auth, tighten these policies by removing `anon`.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'folio-books',
  'folio-books',
  false,
  52428800,
  array[
    'application/epub+zip',
    'application/pdf',
    'application/octet-stream',
    'image/webp',
    'image/jpeg',
    'image/png'
  ]
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "folio_books_select_anon" on storage.objects;
create policy "folio_books_select_anon"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'folio-books' and (storage.foldername(name))[1] in ('books', 'covers'));

drop policy if exists "folio_books_insert_anon" on storage.objects;
create policy "folio_books_insert_anon"
  on storage.objects for insert
  to anon, authenticated
  with check (bucket_id = 'folio-books' and (storage.foldername(name))[1] in ('books', 'covers'));

drop policy if exists "folio_books_update_anon" on storage.objects;
create policy "folio_books_update_anon"
  on storage.objects for update
  to anon, authenticated
  using (bucket_id = 'folio-books' and (storage.foldername(name))[1] in ('books', 'covers'))
  with check (bucket_id = 'folio-books' and (storage.foldername(name))[1] in ('books', 'covers'));

drop policy if exists "folio_books_delete_anon" on storage.objects;
create policy "folio_books_delete_anon"
  on storage.objects for delete
  to anon, authenticated
  using (bucket_id = 'folio-books' and (storage.foldername(name))[1] in ('books', 'covers'));
