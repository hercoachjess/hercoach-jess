'use client'

import type { CheckinSubmission } from '@/types'
import { formatDate } from '@/lib/utils'

/**
 * Pulls the most recent check-in that has an ai_weekly_review attached
 * and renders its snapshot + relevant recommendations as a context card.
 *
 * Shown at the top of the Meal Plan and Training Plan tabs so Jess sees
 * the latest coaching read without having to switch to the Check-ins tab
 * before drafting a new plan. The `focus` prop filters the recommendation
 * bullets to the ones that mention the relevant domain.
 *
 * - focus="nutrition" surfaces bullets that mention food, meals, kcal,
 *   protein, macros, portions, snacks, etc.
 * - focus="training" surfaces bullets that mention training, sessions,
 *   exercises, reps, sets, weights, cardio, intensity, recovery.
 * - focus="all" shows everything (used on the Progress tab timeline).
 */
export default function LatestCheckinReviewCard({
  checkins,
  focus,
}: {
  checkins: CheckinSubmission[]
  focus: 'nutrition' | 'training' | 'all'
}) {
  const latest = checkins.find((c) => c.ai_weekly_review && c.ai_weekly_review.snapshot?.length)
  if (!latest || !latest.ai_weekly_review) return null

  const review = latest.ai_weekly_review

  const recs = focus === 'all'
    ? review.recommendations
    : review.recommendations.filter((r) => matchesFocus(r, focus))
  const flags = focus === 'all'
    ? review.flags
    : review.flags.filter((f) => matchesFocus(f, focus))
  const targets = focus === 'nutrition' ? review.suggested_targets : null

  // Nothing relevant for this tab — hide the whole card. Jess doesn't need a
  // "no relevant notes" box cluttering her screen.
  if (recs.length === 0 && flags.length === 0 && !targets && review.snapshot.length === 0) {
    return null
  }

  return (
    <div className="rounded-sm border border-[rgba(200,154,106,0.3)] bg-[rgba(200,154,106,0.04)] p-4">
      <div className="flex items-baseline justify-between gap-2 flex-wrap mb-2">
        <p className="text-xs text-[#c89a6a] tracking-widest uppercase">
          From the latest check-in · Week {latest.week_number ?? '—'}
        </p>
        <span className="text-[11px] text-[#8a8680]">{formatDate(latest.created_at)}</span>
      </div>

      {review.snapshot.length > 0 && (
        <div className="mb-3">
          <p className="text-[10px] text-[#8a8680] tracking-wider uppercase mb-1">Summary</p>
          <ul className="flex flex-col gap-0.5">
            {review.snapshot.slice(0, 4).map((line, i) => (
              <li key={i} className="text-xs text-[#e0d8cc] leading-relaxed">· {line}</li>
            ))}
          </ul>
        </div>
      )}

      {flags.length > 0 && (
        <div className="mb-3 px-3 py-2 border-l-2 border-[#c89a6a] bg-[rgba(200,154,106,0.05)]">
          <p className="text-[10px] text-[#c89a6a] tracking-wider uppercase mb-1">Flags</p>
          <ul className="flex flex-col gap-0.5">
            {flags.map((f, i) => (
              <li key={i} className="text-xs text-[#e0d8cc] leading-relaxed">{f}</li>
            ))}
          </ul>
        </div>
      )}

      {recs.length > 0 && (
        <div className="mb-3">
          <p className="text-[10px] text-[#8a8680] tracking-wider uppercase mb-1">
            {focus === 'all' ? 'Recommendations' : `Recommended ${focus} changes`}
          </p>
          <ul className="flex flex-col gap-0.5">
            {recs.map((r, i) => (
              <li key={i} className="text-xs text-[#e0d8cc] leading-relaxed">· {r}</li>
            ))}
          </ul>
        </div>
      )}

      {targets && (
        <div className="rounded-sm border border-[rgba(125,168,125,0.3)] bg-[rgba(125,168,125,0.06)] p-3 mt-2">
          <p className="text-[10px] text-[#7da87d] tracking-wider uppercase mb-1">
            Suggested new macros from this check-in
          </p>
          <p className="text-xs text-[#f0ece4]">
            {targets.kcal} kcal · {targets.protein_g}g P · {targets.fat_g}g F · {targets.carbs_g}g C
          </p>
          <p className="text-[11px] text-[#b8b4ac] italic leading-relaxed mt-1">{targets.rationale}</p>
          <p className="text-[11px] text-[#8a8680] italic mt-1">
            Apply from the check-in itself if you want this to take effect.
          </p>
        </div>
      )}

      <p className="text-[11px] text-[#8a8680] italic mt-2">
        Open the Check-ins tab to see the full review or the message to the client.
      </p>
    </div>
  )
}

const NUTRITION_WORDS = [
  'food', 'meal', 'snack', 'kcal', 'calorie', 'protein', 'carb', 'fat ', 'macro',
  'portion', 'hydration', 'water', 'fibre', 'fiber', 'alcohol', 'nutrition',
  'deficit', 'surplus', 'hunger', 'cravings', 'adherence',
]
const TRAINING_WORDS = [
  'training', 'session', 'workout', 'exercise', 'rep', 'set ', 'weight ',
  'cardio', 'intensity', 'recover', 'sleep', 'stress', 'rest day', 'step',
  'warm-up', 'cool-down', 'mobility', 'strength',
]
function matchesFocus(text: string, focus: 'nutrition' | 'training'): boolean {
  const t = text.toLowerCase()
  const words = focus === 'nutrition' ? NUTRITION_WORDS : TRAINING_WORDS
  return words.some((w) => t.includes(w))
}
