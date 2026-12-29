-- The catalog counts the full book once, including books stored in two parts.
alter table public.books
  drop constraint books_file_size_bytes_check,
  add constraint books_file_size_bytes_check
    check (file_size_bytes > 0 and file_size_bytes <= 104857600);

-- Preserve the existing trigger and its Google Drive exemption.
create or replace function public.enforce_supabase_storage_quota()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  max_quota constant bigint := 250 * 1024 * 1024;
  used_bytes bigint;
begin
  if new.storage_provider = 'supabase' then
    -- Serialize concurrent uploads for this account before summing its books.
    perform pg_advisory_xact_lock(hashtextextended(new.uploaded_by::text, 0));
    select coalesce(sum(file_size_bytes), 0)
      into used_bytes
      from public.books
      where uploaded_by = new.uploaded_by
        and storage_provider = 'supabase'
        and (tg_op = 'INSERT' or id <> new.id);

    if used_bytes + new.file_size_bytes > max_quota then
      raise exception 'Folio Cloud storage exceeds 250 MB per account (% bytes already used).', used_bytes;
    end if;
  end if;
  return new;
end;
$$;
