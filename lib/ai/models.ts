// Central Claude model IDs for the app's AI routes.
//
// Kept in ONE place so a model retirement (e.g. claude-sonnet-4-5 was retired
// on 2026-11-30, which 404'd every AI feature) is a one-line change here
// instead of editing 15 route files. Each can also be overridden with a Vercel
// environment variable — no code change / redeploy needed — if a model is ever
// retired again:
//   ANTHROPIC_MODEL_SMART  (defaults to Claude Sonnet 5.5)
//   ANTHROPIC_MODEL_FAST   (defaults to Claude Haiku 5.5)
export const AI_MODELS = {
  /** Higher-quality reasoning: feedback, weekly reviews, science notes, briefings. */
  smart: process.env.ANTHROPIC_MODEL_SMART || 'claude-sonnet-5-5',
  /** Fast, economical drafting of long structured JSON: meal / training plans. */
  fast: process.env.ANTHROPIC_MODEL_FAST || 'claude-haiku-5-5',
} as const
