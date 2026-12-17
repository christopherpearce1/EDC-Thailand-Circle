-- Run once after schema.sql (adds two columns used for stale-PDF detection).
alter table plan_choices add column if not exists updated_at timestamptz not null default now();
alter table pdf_downloads add column if not exists snapshot_hash text;
