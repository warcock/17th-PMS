-- Formal strike-document fields on disciplinary records.
-- Matches the issued strike format: classification, incident date,
-- approving authority, and expiry date.

alter table public.disciplinary_records
  add column if not exists classification text not null default '',
  add column if not exists incident_date date,
  add column if not exists approved_by text not null default '',
  add column if not exists expires_on date;
