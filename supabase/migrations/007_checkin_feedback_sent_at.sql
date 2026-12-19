-- ============================================================
-- HerCoach Jess — Track when the per-check-in feedback was sent to the client
-- Backs the "Mark as sent" button on the Check-ins tab, so Jess can see at a
-- glance which weeks she has already sent a reply for (vs just drafted / saved).
-- Separate column from feedback_updated_at because saving a draft is not the
-- same event as sending it to the client on WhatsApp.
-- Run this in the Supabase SQL Editor (Dashboard > SQL Editor).
-- Idempotent: safe to run more than once.
-- ============================================================

alter table public.checkin_submissions
  add column if not exists feedback_sent_at timestamptz;
