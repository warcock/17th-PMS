-- ═══════════════════════════════════════════════════════════════════════════
-- SASP Personnel Management System — Rename "Marines" subdivision to "K9"
-- The subdivision id ('sub-marines') is intentionally left unchanged: it is
-- referenced by subdivision_memberships, subdivision_leadership and SOP links,
-- and is never shown publicly — only the display name changes.
-- ═══════════════════════════════════════════════════════════════════════════

update public.subdivisions
set name = 'K9'
where id = 'sub-marines' or name = 'Marines';