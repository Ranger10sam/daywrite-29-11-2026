-- Existing backups stay readable. Enforce the limit on future uploads and edits.
-- Allow the full editor limits, including multibyte text and JSON escaping.
alter table public.journal_cloud_pages
  add constraint journal_cloud_page_size
  check (page is null or octet_length(page::text) <= 786432) not valid;
