-- ============================================================
-- HerCoach Jess — Make the plan-pdfs storage bucket public
-- ============================================================
-- Root cause of "check-in / plan documents preview blank or won't open":
-- the app generates PUBLIC URLs for stored PDFs (getPublicUrl on the
-- 'plan-pdfs' bucket — used by the plan, onboarding and diet PDF routes and
-- shared with clients via WhatsApp), but the bucket was created PRIVATE.
-- A /object/public/ URL on a private bucket returns a 400 error body instead
-- of the file, which renders as a blank / broken document.
--
-- Client-facing plan links MUST be openable without a login (that is how the
-- "send to client" / WhatsApp share works), and the object paths are
-- unguessable UUIDs, so the bucket is made public. (If stricter privacy is
-- ever wanted, switch to time-limited signed URLs instead — note those expire,
-- so stored pdf_url links would need regenerating on each open/share.)
--
-- Applied to the live project on 2026-12-09. Idempotent.
-- ============================================================

update storage.buckets set public = true where id = 'plan-pdfs';
