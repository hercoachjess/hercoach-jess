'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import Modal from '@/components/ui/Modal'
import { formatDate, formatDateTime } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import { previewPdf, downloadPdf, pdfFilename } from '@/lib/pdf-client'
import type {
  CheckinSubmission,
  CheckinPayload,
  BodyMeasurements,
  Client,
  OnboardingSubmission,
  MealPlan,
  TrainingPlan,
  DietSubmission,
  WeeklyReview,
  MacroTargets,
} from '@/types'

interface Props {
  checkins: CheckinSubmission[]
  clientId: string
  client?: Client
  onboarding?: OnboardingSubmission | null
  mealPlan?: MealPlan | null
  trainingPlan?: TrainingPlan | null
  dietSubmissions?: DietSubmission[]
}

// Match a check-in to that week's food diary: the diary whose week_start is
// within 6 days before → 1 day after the check-in date (diaries are Monday-
// dated, check-ins can land a day either side).
function findWeekDiary(checkinIso: string, diaries: DietSubmission[]): DietSubmission | null {
  const c = new Date(checkinIso).getTime()
  let best: DietSubmission | null = null
  let bestGap = Infinity
  for (const d of diaries) {
    const ws = new Date(d.week_start + 'T00:00:00').getTime()
    const gapDays = (c - ws) / (1000 * 60 * 60 * 24)
    if (gapDays >= -1 && gapDays <= 7 && Math.abs(gapDays) < bestGap) {
      best = d
      bestGap = Math.abs(gapDays)
    }
  }
  return best
}

// Editable check-in fields with display labels, drives the Edit modal UI.
// Free-text fields render as textareas, the others as text inputs.
const CHECKIN_FIELDS: { key: keyof CheckinPayload; label: string; long?: boolean }[] = [
  { key: 'weight_kg',           label: 'Weight (kg)' },
  { key: 'clothes_fit',         label: 'Clothes fit' },
  { key: 'body_feel',           label: 'Body feel' },
  { key: 'nutrition_adherence', label: 'Nutrition adherence' },
  { key: 'hunger',              label: 'Hunger' },
  { key: 'cravings',            label: 'Cravings', long: true },
  { key: 'threw_off',           label: 'What threw them off', long: true },
  { key: 'training_sessions',   label: 'Training sessions' },
  { key: 'training_feel',       label: 'How training felt' },
  { key: 'prs',                 label: 'PBs / improvements', long: true },
  { key: 'discomfort',          label: 'Discomfort / pain', long: true },
  { key: 'sleep_quality',       label: 'Sleep quality' },
  { key: 'stress_level',        label: 'Stress level' },
  { key: 'energy',              label: 'Energy' },
  { key: 'water_intake',        label: 'Water intake' },
  { key: 'biggest_win',         label: 'Biggest win', long: true },
  { key: 'hardest_part',        label: 'Hardest part', long: true },
  { key: 'mood',                label: 'Mood' },
  { key: 'questions_for_jess',  label: 'Questions / notes for Jess', long: true },
]

const MEASUREMENT_FIELDS: { key: keyof BodyMeasurements; label: string }[] = [
  { key: 'waist_cm', label: 'Waist (cm)' },
  { key: 'hips_cm',  label: 'Hips (cm)' },
  { key: 'chest_cm', label: 'Chest (cm)' },
  { key: 'thigh_cm', label: 'Thigh (cm)' },
  { key: 'arm_cm',   label: 'Arm (cm)' },
]

export default function CheckinsTab({ checkins, client, onboarding, mealPlan, trainingPlan, dietSubmissions = [] }: Props) {
  const router = useRouter()
  const [expanded, setExpanded] = useState<string | null>(checkins[0]?.id ?? null)
  // Weekly review state, per check-in. One AI generator does the whole lot:
  // snapshot + working_well + flags + recommendations + suggested_targets
  // + an editable client_message that lands in the feedback textarea.
  const [reviewState, setReviewState] = useState<Record<string, { loading: boolean; error?: string; copied?: boolean; applied?: boolean }>>({})
  const [includeDiary, setIncludeDiary] = useState<Record<string, boolean>>({})
  const [summaryState, setSummaryState] = useState<Record<string, { loading: boolean; error?: string }>>({})
  const [responseDrafts, setResponseDrafts] = useState<Record<string, string>>({})
  const [savingResponse, setSavingResponse] = useState<Record<string, boolean>>({})
  const [editing, setEditing] = useState<CheckinSubmission | null>(null)
  const [editPayload, setEditPayload] = useState<CheckinPayload | null>(null)
  const [editMeasurements, setEditMeasurements] = useState<BodyMeasurements>({})
  const [savingEdit, setSavingEdit] = useState(false)
  const [editError, setEditError] = useState('')
  const [actionError, setActionError] = useState('')

  // "Feedback to client" — the saveable, PDF-able feedback per check-in.
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({})
  const [feedbackAmend, setFeedbackAmend] = useState<Record<string, string>>({})
  const [feedbackBusy, setFeedbackBusy] = useState<Record<string, 'generate' | 'amend' | 'save' | 'export' | 'preview' | 'sending' | null>>({})
  const [feedbackError, setFeedbackError] = useState<Record<string, string>>({})
  const [feedbackSaved, setFeedbackSaved] = useState<Record<string, boolean>>({})
  const [autoSaveBusy, setAutoSaveBusy] = useState<Record<string, boolean>>({})
  // Per-check-in debounce timers for auto-save on typing. Kept in a ref so
  // state updates don't reset the timer on every keystroke.
  const autoSaveTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  // Apply-macros confirmation modal state: before/after preview for one click.
  const [macroConfirm, setMacroConfirm] = useState<
    | { checkin: CheckinSubmission; suggested: NonNullable<WeeklyReview['suggested_targets']>; current: MacroTargets }
    | null
  >(null)
  const [macroApplying, setMacroApplying] = useState(false)
  // Preview/download of the raw check-in submission document.
  const [checkinDocBusy, setCheckinDocBusy] = useState<Record<string, 'preview' | 'download' | null>>({})
  const [checkinDocError, setCheckinDocError] = useState<Record<string, string>>({})
  const oneWeekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)

  // Mark a check-in as reviewed, clears the notification + (if not yet cached)
  // generates the AI summary in the background so it's ready for next week.
  async function markReviewed(checkin: CheckinSubmission) {
    setActionError('')
    const supabase = createClient()
    const { error } = await supabase
      .from('checkin_submissions')
      .update({ coach_reviewed_at: new Date().toISOString() })
      .eq('id', checkin.id)
    if (error) { setActionError(`Couldn't mark reviewed: ${error.message}`); return }
    if (!checkin.ai_summary || checkin.ai_summary.length === 0) {
      // Fire-and-refresh, don't block the click on summary generation.
      generateSummary(checkin)
    } else {
      router.refresh()
    }
  }

  async function unmarkReviewed(checkin: CheckinSubmission) {
    setActionError('')
    const supabase = createClient()
    const { error } = await supabase
      .from('checkin_submissions')
      .update({ coach_reviewed_at: null })
      .eq('id', checkin.id)
    if (error) { setActionError(`Couldn't update: ${error.message}`); return }
    router.refresh()
  }

  async function saveResponseSent(checkin: CheckinSubmission, value: string) {
    setSavingResponse((s) => ({ ...s, [checkin.id]: true }))
    setActionError('')
    const supabase = createClient()
    const { error } = await supabase
      .from('checkin_submissions')
      .update({ coach_response_sent: value })
      .eq('id', checkin.id)
    setSavingResponse((s) => ({ ...s, [checkin.id]: false }))
    if (error) { setActionError(`Couldn't save your reply: ${error.message}`); return }
    router.refresh()
  }

  // ── Feedback to client (generate / amend / save / export) ──
  // The current on-screen draft for a check-in: local edit if present,
  // otherwise whatever's saved on the check-in.
  function feedbackValue(checkin: CheckinSubmission): string {
    return feedbackDrafts[checkin.id] ?? checkin.coach_feedback ?? ''
  }
  // Core write — used both by the explicit Save button and by the typing-
  // debounce auto-save. Returns the Supabase error, if any, so the caller
  // can surface it to Jess without duplicating supabase.update plumbing.
  async function persistFeedback(checkin: CheckinSubmission, body: string) {
    const supabase = createClient()
    const { error } = await supabase
      .from('checkin_submissions')
      .update({ coach_feedback: body, feedback_updated_at: new Date().toISOString() })
      .eq('id', checkin.id)
    return error
  }
  function setFeedbackValue(checkin: CheckinSubmission, value: string) {
    setFeedbackDrafts((d) => ({ ...d, [checkin.id]: value }))
    setFeedbackSaved((s) => ({ ...s, [checkin.id]: false }))
    // Debounced auto-save: fires ~800ms after the last keystroke, so the
    // draft is never lost if Jess backgrounds the tab mid-edit. The
    // explicit Save button still works (and doubles as a "confirm it saved"
    // UI cue for her), but she no longer HAS to remember to click it.
    const existing = autoSaveTimers.current[checkin.id]
    if (existing) clearTimeout(existing)
    autoSaveTimers.current[checkin.id] = setTimeout(async () => {
      setAutoSaveBusy((b) => ({ ...b, [checkin.id]: true }))
      const err = await persistFeedback(checkin, value)
      setAutoSaveBusy((b) => ({ ...b, [checkin.id]: false }))
      if (err) {
        setFeedbackError((e) => ({ ...e, [checkin.id]: `Auto-save failed: ${err.message}. Click Save to retry.` }))
      } else {
        setFeedbackSaved((s) => ({ ...s, [checkin.id]: true }))
        router.refresh()
      }
    }, 800)
  }
  // Cancel any pending debounced auto-save when the tab unmounts, so we
  // don't write a stale draft after Jess has navigated away.
  useEffect(() => {
    const timers = autoSaveTimers.current
    return () => {
      for (const id of Object.keys(timers)) clearTimeout(timers[id])
    }
  }, [])

  // No standalone "generateFeedback" any more — the single "AI coaching
  // review" generator seeds the feedback textarea with its client_message.
  // amendFeedback below still uses /api/ai/checkin-feedback in amend-mode
  // to rewrite a draft against Jess's natural-language instructions.

  async function amendFeedback(checkin: CheckinSubmission, previous: CheckinSubmission | null) {
    const instructions = (feedbackAmend[checkin.id] ?? '').trim()
    const draft = feedbackValue(checkin).trim()
    if (!instructions) { setFeedbackError((e) => ({ ...e, [checkin.id]: 'Tell the AI what to change first.' })); return }
    if (!draft) { setFeedbackError((e) => ({ ...e, [checkin.id]: 'Generate or write some feedback first, then amend it.' })); return }
    setFeedbackBusy((b) => ({ ...b, [checkin.id]: 'amend' }))
    setFeedbackError((e) => ({ ...e, [checkin.id]: '' }))
    try {
      const res = await fetch('/api/ai/checkin-feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientName: client?.full_name ?? '',
          clientGoal: client?.goal ?? '',
          currentCheckin: checkin,
          previousCheckin: previous,
          areas: [],
          currentDraft: draft,
          amendInstructions: instructions,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to amend feedback.')
      setFeedbackValue(checkin, data.draft ?? draft)
      setFeedbackAmend((a) => ({ ...a, [checkin.id]: '' }))
    } catch (e: unknown) {
      setFeedbackError((er) => ({ ...er, [checkin.id]: e instanceof Error ? e.message : 'Failed to amend feedback.' }))
    } finally {
      setFeedbackBusy((b) => ({ ...b, [checkin.id]: null }))
    }
  }

  async function saveFeedback(checkin: CheckinSubmission) {
    // Cancel any pending debounced save so it doesn't fire right after this
    // explicit one and duplicate the write.
    const t = autoSaveTimers.current[checkin.id]
    if (t) { clearTimeout(t); delete autoSaveTimers.current[checkin.id] }
    setFeedbackBusy((b) => ({ ...b, [checkin.id]: 'save' }))
    setFeedbackError((e) => ({ ...e, [checkin.id]: '' }))
    const error = await persistFeedback(checkin, feedbackValue(checkin))
    setFeedbackBusy((b) => ({ ...b, [checkin.id]: null }))
    if (error) { setFeedbackError((e) => ({ ...e, [checkin.id]: `Couldn't save: ${error.message}` })); return }
    setFeedbackSaved((s) => ({ ...s, [checkin.id]: true }))
    router.refresh()
  }

  // Mark the feedback as sent to the client (timestamp only — WhatsApp is
  // outside this app, so Jess clicks this once she's actually sent it). The
  // timestamp drives the "Sent 12 Dec" badge on the check-in card.
  async function markFeedbackSent(checkin: CheckinSubmission) {
    setFeedbackBusy((b) => ({ ...b, [checkin.id]: 'sending' }))
    setFeedbackError((e) => ({ ...e, [checkin.id]: '' }))
    const supabase = createClient()
    const { error } = await supabase
      .from('checkin_submissions')
      .update({ feedback_sent_at: new Date().toISOString() })
      .eq('id', checkin.id)
    setFeedbackBusy((b) => ({ ...b, [checkin.id]: null }))
    if (error) { setFeedbackError((e) => ({ ...e, [checkin.id]: `Couldn't mark as sent: ${error.message}` })); return }
    router.refresh()
  }

  async function exportFeedbackPdf(checkin: CheckinSubmission, preview: boolean) {
    const body = feedbackValue(checkin).trim()
    if (!body) { setFeedbackError((e) => ({ ...e, [checkin.id]: 'There is no feedback to export yet.' })); return }
    setFeedbackBusy((b) => ({ ...b, [checkin.id]: preview ? 'preview' : 'export' }))
    setFeedbackError((e) => ({ ...e, [checkin.id]: '' }))
    const fetcher = () => fetch('/api/pdf/checkin-feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId: checkin.client_id, checkinId: checkin.id, feedback: body }),
    })
    const filename = pdfFilename({ kind: 'checkin-feedback', clientName: client?.full_name, week: checkin.week_number, date: checkin.created_at })
    try {
      if (preview) await previewPdf(fetcher, filename)
      else await downloadPdf(fetcher, filename)
    } catch (e: unknown) {
      setFeedbackError((er) => ({ ...er, [checkin.id]: e instanceof Error ? e.message : 'Export failed.' }))
    } finally {
      setFeedbackBusy((b) => ({ ...b, [checkin.id]: null }))
    }
  }

  // Preview / download / share the raw check-in SUBMISSION as a branded PDF.
  async function checkinDocAction(checkin: CheckinSubmission, action: 'preview' | 'download') {
    setCheckinDocBusy((b) => ({ ...b, [checkin.id]: action }))
    setCheckinDocError((e) => ({ ...e, [checkin.id]: '' }))
    const fetcher = () => fetch('/api/pdf/checkin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId: checkin.client_id, checkinId: checkin.id }),
    })
    const filename = pdfFilename({ kind: 'checkin', clientName: client?.full_name, week: checkin.week_number, date: checkin.created_at })
    try {
      if (action === 'preview') await previewPdf(fetcher, filename)
      else await downloadPdf(fetcher, filename)
    } catch (e: unknown) {
      setCheckinDocError((er) => ({ ...er, [checkin.id]: e instanceof Error ? e.message : 'Could not open the check-in document.' }))
    } finally {
      setCheckinDocBusy((b) => ({ ...b, [checkin.id]: null }))
    }
  }

  async function generateSummary(checkin: CheckinSubmission) {
    setSummaryState((s) => ({ ...s, [checkin.id]: { loading: true } }))
    try {
      const res = await fetch('/api/ai/checkin-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ checkin }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      const supabase = createClient()
      await supabase
        .from('checkin_submissions')
        .update({ ai_summary: data.summary })
        .eq('id', checkin.id)
      setSummaryState((s) => ({ ...s, [checkin.id]: { loading: false } }))
      router.refresh()
    } catch (e: unknown) {
      setSummaryState((s) => ({ ...s, [checkin.id]: { loading: false, error: e instanceof Error ? e.message : 'Failed to generate.' } }))
    }
  }

  async function generateReview(checkin: CheckinSubmission) {
    if (!client) return
    setReviewState((s) => ({ ...s, [checkin.id]: { loading: true } }))
    const idx = checkins.findIndex((c) => c.id === checkin.id)
    const previousCheckin = idx >= 0 && idx + 1 < checkins.length ? checkins[idx + 1] : null
    const older = idx >= 0 ? checkins.slice(idx + 1) : []
    const priorSummaries = older
      .filter((c) => c.ai_summary && c.ai_summary.length > 0)
      .slice(0, 4)
      .map((c) => ({ week_number: c.week_number, date: c.created_at.slice(0, 10), bullets: c.ai_summary as string[] }))

    const weekDiary = findWeekDiary(checkin.created_at, dietSubmissions)
    const useDiary = weekDiary ? includeDiary[checkin.id] !== false : false

    try {
      const res = await fetch('/api/ai/weekly-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client: {
            full_name: client.full_name,
            goal: client.goal,
            sex: client.sex,
            current_weight_kg: client.current_weight_kg,
            starting_weight_kg: client.starting_weight_kg,
            primary_goal_kcal: client.primary_goal_kcal,
            protein_target_g: client.protein_target_g,
            fat_target_g: client.fat_target_g,
            carbs_target_g: client.carbs_target_g,
          },
          checkin,
          previousCheckin,
          priorSummaries,
          onboardingPayload: onboarding?.payload ?? null,
          mealPlan: mealPlan
            ? { targets: mealPlan.targets, coach_notes: mealPlan.coach_notes, meal_count: mealPlan.meals?.length ?? 0 }
            : null,
          trainingPlan: trainingPlan
            ? {
                level: trainingPlan.level,
                days_per_week: trainingPlan.days_per_week,
                intensity: trainingPlan.intensity,
                training_style: trainingPlan.training_style,
                session_count: trainingPlan.sessions?.length ?? 0,
              }
            : null,
          foodDiary: useDiary && weekDiary ? weekDiary.payload : null,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      const supabase = createClient()
      const alreadyHasFeedback = (checkin.coach_feedback ?? '').trim().length > 0
      const hasLocalDraft = (feedbackDrafts[checkin.id] ?? '').trim().length > 0
      const shouldSeed = data.review?.client_message && !alreadyHasFeedback && !hasLocalDraft
      // Write the review AND (when seeding) the AI draft message to
      // coach_feedback in one row update. Persisting the draft on generate
      // means closing the tab doesn't lose the AI-suggested starting point
      // — next time Jess opens the check-in it's already in the textarea
      // and marked saved, ready to edit.
      const update: Record<string, unknown> = { ai_weekly_review: data.review }
      if (shouldSeed) {
        update.coach_feedback = data.review.client_message
        update.feedback_updated_at = new Date().toISOString()
      }
      const { error } = await supabase
        .from('checkin_submissions')
        .update(update)
        .eq('id', checkin.id)
      if (error) throw new Error(error.message)
      if (shouldSeed) {
        setFeedbackDrafts((d) => ({ ...d, [checkin.id]: data.review.client_message }))
        setFeedbackSaved((s) => ({ ...s, [checkin.id]: true }))
      }
      setReviewState((s) => ({ ...s, [checkin.id]: { loading: false } }))
      router.refresh()
    } catch (e: unknown) {
      setReviewState((s) => ({ ...s, [checkin.id]: { loading: false, error: e instanceof Error ? e.message : 'Failed to generate review.' } }))
    }
  }

  // Open the apply-macros confirmation modal — captures the current client
  // targets so the modal can render a clear before vs after comparison.
  // Jess asked for a confirmation step here so a misclick on a small screen
  // never silently rewrites a client's whole meal plan.
  function openMacroConfirm(checkin: CheckinSubmission, suggested: NonNullable<WeeklyReview['suggested_targets']>) {
    if (!client) return
    const current: MacroTargets = mealPlan?.targets ?? {
      kcal: client.primary_goal_kcal ?? 0,
      protein_g: client.protein_target_g ?? 0,
      fat_g: client.fat_target_g ?? 0,
      carbs_g: client.carbs_target_g ?? 0,
    }
    setMacroConfirm({ checkin, suggested, current })
  }

  // Confirmed in the modal — write the new targets to the client and (if
  // present) their meal plan, so the change is live and the meal plan can
  // be rescaled.
  async function confirmApplyMacros() {
    if (!macroConfirm || !client) return
    const { checkin, suggested: t } = macroConfirm
    setMacroApplying(true)
    setReviewState((s) => ({ ...s, [checkin.id]: { ...(s[checkin.id] || { loading: false }), applied: false, error: undefined } }))
    const supabase = createClient()
    const { error: clientErr } = await supabase
      .from('clients')
      .update({
        primary_goal_kcal: t.kcal,
        protein_target_g: t.protein_g,
        fat_target_g: t.fat_g,
        carbs_target_g: t.carbs_g,
      })
      .eq('id', client.id)
    if (clientErr) {
      setMacroApplying(false)
      setReviewState((s) => ({ ...s, [checkin.id]: { ...(s[checkin.id] || { loading: false }), error: `Couldn't apply: ${clientErr.message}` } }))
      return
    }
    if (mealPlan?.id) {
      const { error: mpErr } = await supabase
        .from('meal_plans')
        .update({ targets: { kcal: t.kcal, protein_g: t.protein_g, fat_g: t.fat_g, carbs_g: t.carbs_g }, updated_at: new Date().toISOString() })
        .eq('id', mealPlan.id)
      if (mpErr) {
        setMacroApplying(false)
        setReviewState((s) => ({ ...s, [checkin.id]: { ...(s[checkin.id] || { loading: false }), error: `Targets saved to client, but meal plan update failed: ${mpErr.message}` } }))
        return
      }
    }
    setReviewState((s) => ({ ...s, [checkin.id]: { ...(s[checkin.id] || { loading: false }), applied: true } }))
    setMacroApplying(false)
    setMacroConfirm(null)
    router.refresh()
  }


  function openEdit(checkin: CheckinSubmission) {
    setEditing(checkin)
    setEditPayload({ ...checkin.payload })
    setEditMeasurements({ ...(checkin.body_measurements ?? {}) })
    setEditError('')
  }

  async function saveEdit() {
    if (!editing || !editPayload) return
    setSavingEdit(true); setEditError('')
    // Trim empty measurement entries so we don't write {waist_cm: null} when blank.
    const cleanedMeasurements: BodyMeasurements = {}
    for (const f of MEASUREMENT_FIELDS) {
      const v = editMeasurements[f.key]
      if (v != null && v !== ('' as unknown as number)) cleanedMeasurements[f.key] = Number(v)
    }
    const supabase = createClient()
    const { error: e } = await supabase
      .from('checkin_submissions')
      .update({
        payload: editPayload,
        body_measurements: cleanedMeasurements,
      })
      .eq('id', editing.id)
    setSavingEdit(false)
    if (e) { setEditError(e.message); return }
    setEditing(null)
    setEditPayload(null)
    setEditMeasurements({})
    router.refresh()
  }

  if (checkins.length === 0) {
    return <div className="text-center py-20 text-[#b8b4ac] text-sm">No check-ins yet.</div>
  }

  return (
    <div className="flex flex-col gap-3">
      {actionError && (
        <div className="px-4 py-3 rounded-sm border border-[rgba(176,96,96,0.4)] bg-[rgba(176,96,96,0.08)]">
          <p className="text-sm text-[#b06060]">{actionError}</p>
        </div>
      )}
      {checkins.map((checkin, idx) => {
        const isNew = new Date(checkin.created_at) > oneWeekAgo
        const isOpen = expanded === checkin.id
        const p = checkin.payload
        const measurements = checkin.body_measurements ?? {}
        const photos = checkin.photos ?? []
        const reviewed = !!checkin.coach_reviewed_at
        // The next item in the array is the chronologically PREVIOUS check-in
        // (because the list is sorted desc). Its cached AI summary is what we
        // show at the top of this one for context.
        const previousCheckin = idx + 1 < checkins.length ? checkins[idx + 1] : null
        const previousSummary = previousCheckin?.ai_summary && previousCheckin.ai_summary.length > 0 ? previousCheckin.ai_summary : null
        const review = checkin.ai_weekly_review ?? null
        const rState = reviewState[checkin.id]
        const weekDiary = findWeekDiary(checkin.created_at, dietSubmissions)

        return (
          <Card key={checkin.id}>
            <button className="w-full flex items-center justify-between px-5 py-4 text-left gap-3" onClick={() => setExpanded(isOpen ? null : checkin.id)}>
              <div className="flex items-center gap-3 flex-wrap min-w-0">
                <span className="text-sm font-medium text-[#f0ece4]">Week {checkin.week_number ?? '—'}</span>
                <span className="text-xs text-[#b8b4ac]">{formatDate(checkin.created_at)}</span>
                {!reviewed && isNew && <Badge variant="active">Needs review</Badge>}
                {reviewed && <Badge variant="paid">Reviewed</Badge>}
                {checkin.feedback_sent_at && <Badge variant="paid">Sent {formatDate(checkin.feedback_sent_at)}</Badge>}
                {photos.length > 0 && <Badge variant="default">{photos.length} photo{photos.length === 1 ? '' : 's'}</Badge>}
              </div>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="1.2" className={`transition-transform ${isOpen ? 'rotate-90' : ''}`}>
                <path d="M5 2l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>

            {isOpen && (
              <div className="px-5 pb-5 flex flex-col gap-5 border-t border-[rgba(255,255,255,0.24)]">
                {/* This check-in as a branded document — preview or download. */}
                <div className="pt-4 flex items-center gap-2 flex-wrap">
                  <span className="text-xs text-[#b8b4ac] tracking-widest uppercase mr-1">Check-in document</span>
                  <Button size="sm" variant="outline" loading={checkinDocBusy[checkin.id] === 'preview'} onClick={() => checkinDocAction(checkin, 'preview')}>
                    Preview
                  </Button>
                  <Button size="sm" variant="ghost" loading={checkinDocBusy[checkin.id] === 'download'} onClick={() => checkinDocAction(checkin, 'download')}>
                    Download
                  </Button>
                  {checkinDocError[checkin.id] && <span className="text-xs text-[#b06060]">{checkinDocError[checkin.id]}</span>}
                </div>
                {/* Previous week's summary, top of card for quick context.
                    Only shown when a cached summary exists from last time. */}
                {previousSummary && previousCheckin && (
                  <div className="pt-4 px-3 py-2 border-l-2 border-[#7da87d] bg-[rgba(125,168,125,0.05)]">
                    <p className="text-xs text-[#7da87d] tracking-wider uppercase mb-1">
                      Last week (Week {previousCheckin.week_number} · {formatDate(previousCheckin.created_at)})
                    </p>
                    <ul className="flex flex-col gap-0.5">
                      {previousSummary.map((line, i) => (
                        <li key={i} className="text-xs text-[#e0d8cc] leading-relaxed">{line}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* AI coaching review — one generator does the lot:
                    summary points for Jess + an editable message to send. */}
                {client && (
                  <div className="pt-4 rounded-sm border border-[rgba(200,154,106,0.3)] bg-[rgba(200,154,106,0.04)] p-4">
                    <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
                      <div>
                        <p className="text-xs text-[#c89a6a] tracking-widest uppercase">AI coaching review</p>
                        <p className="text-[11px] text-[#8a8680] italic leading-relaxed mt-0.5">
                          Summary points for you, plus a full message to send that you can edit and export as a PDF.
                        </p>
                      </div>
                      <div className="flex items-center gap-3 flex-wrap">
                        {weekDiary && (
                          <label className="flex items-center gap-1.5 text-xs text-[#b8b4ac] cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={includeDiary[checkin.id] !== false}
                              onChange={(e) => setIncludeDiary((d) => ({ ...d, [checkin.id]: e.target.checked }))}
                            />
                            Include this week&apos;s food diary
                          </label>
                        )}
                        <Button size="sm" variant="outline" loading={rState?.loading} onClick={() => generateReview(checkin)}>
                          {review ? 'Regenerate' : 'Generate review'}
                        </Button>
                      </div>
                    </div>

                    {rState?.error && <p className="text-xs text-[#b06060] mb-2">{rState.error}</p>}

                    {!review && !rState?.loading && (
                      <p className="text-xs text-[#8a8680] italic leading-relaxed">
                        Pulls this check-in, the trend, their current plan &amp; goals{weekDiary ? ', and this week’s food diary,' : ''} into one read-out:
                        what&apos;s working, what to watch, specific changes, and a draft message you can edit and send.
                        {!weekDiary && ' (No food diary logged for this week.)'}
                      </p>
                    )}

                    {review && (
                      <div className="flex flex-col gap-4">
                        <ReviewList title="Summary points" items={review.snapshot} colour="#e0d8cc" />
                        <ReviewList title="Working well" items={review.working_well} colour="#7da87d" />
                        {review.flags.length > 0 && <ReviewList title="Flags" items={review.flags} colour="#c89a6a" />}
                        <ReviewList title="Recommended changes" items={review.recommendations} colour="#e0d8cc" />

                        {review.suggested_targets && (
                          <div className="rounded-sm border border-[rgba(125,168,125,0.3)] bg-[rgba(125,168,125,0.06)] p-3">
                            <p className="text-xs text-[#7da87d] tracking-wider uppercase mb-1.5">Suggested new macros</p>
                            <p className="text-sm text-[#f0ece4] mb-1">
                              {review.suggested_targets.kcal} kcal · {review.suggested_targets.protein_g}g P · {review.suggested_targets.fat_g}g F · {review.suggested_targets.carbs_g}g C
                            </p>
                            <p className="text-xs text-[#b8b4ac] italic leading-relaxed mb-3">{review.suggested_targets.rationale}</p>
                            {rState?.applied ? (
                              <p className="text-xs text-[#7da87d]">✓ Applied to client &amp; meal plan. Rescale the meals in the Meal Plan tab.</p>
                            ) : (
                              <Button size="sm" onClick={() => openMacroConfirm(checkin, review.suggested_targets!)}>
                                Apply these macros
                              </Button>
                            )}
                          </div>
                        )}

                        <p className="text-[11px] text-[#8a8680] italic">
                          Generated {formatDateTime(review.generated_at)}{review.used_food_diary ? ' · included food diary' : ''}
                        </p>
                      </div>
                    )}

                    {/* Message to client — editable, saveable, amendable,
                        exportable. Pre-fills from the AI's client_message
                        on generate, Jess always edits before sending. */}
                    <div className="mt-5 pt-4 border-t border-[rgba(200,154,106,0.3)]">
                      <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
                        <p className="text-xs text-[#b8b4ac] tracking-widest uppercase">Message to client</p>
                        <div className="flex items-center gap-3">
                          {checkin.feedback_sent_at && (
                            <span className="text-xs text-[#7da87d]">Sent {formatDate(checkin.feedback_sent_at)} ✓</span>
                          )}
                          {autoSaveBusy[checkin.id]
                            ? <span className="text-xs text-[#8a8680] italic">Saving…</span>
                            : feedbackSaved[checkin.id]
                              ? <span className="text-xs text-[#7da87d]">Saved ✓</span>
                              : checkin.feedback_updated_at
                                ? <span className="text-xs text-[#8a8680] italic">Saved {formatDate(checkin.feedback_updated_at)}</span>
                                : null}
                        </div>
                      </div>
                      {feedbackError[checkin.id] && <p className="text-xs text-[#b06060] mb-2">{feedbackError[checkin.id]}</p>}

                      <textarea
                        className="input-underline text-sm leading-relaxed w-full"
                        rows={10}
                        value={feedbackValue(checkin)}
                        placeholder={review ? "Edit the AI's draft before sending, or rewrite it entirely. Saved on this check-in and used to build the PDF." : "Generate a review above to pre-fill a draft, or write your own. Saved on this check-in and used to build the PDF."}
                        onChange={(e) => setFeedbackValue(checkin, e.target.value)}
                      />

                      <div className="mt-3 flex flex-col gap-2">
                        <textarea
                          className="input-underline text-sm w-full"
                          rows={2}
                          value={feedbackAmend[checkin.id] ?? ''}
                          placeholder={'Ask AI to tweak the message, e.g. "make it warmer", "add a line about her sleep", "shorten it"'}
                          onChange={(e) => setFeedbackAmend((a) => ({ ...a, [checkin.id]: e.target.value }))}
                        />
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            loading={feedbackBusy[checkin.id] === 'amend'}
                            disabled={!(feedbackAmend[checkin.id] ?? '').trim()}
                            onClick={() => amendFeedback(checkin, previousCheckin)}
                          >
                            Amend with AI
                          </Button>
                          <div className="flex gap-2 flex-wrap">
                            <Button size="sm" variant="ghost" loading={feedbackBusy[checkin.id] === 'preview'} onClick={() => exportFeedbackPdf(checkin, true)}>
                              Preview PDF
                            </Button>
                            <Button size="sm" variant="ghost" loading={feedbackBusy[checkin.id] === 'export'} onClick={() => exportFeedbackPdf(checkin, false)}>
                              Download PDF
                            </Button>
                            <Button size="sm" variant="ghost" loading={feedbackBusy[checkin.id] === 'save'} onClick={() => saveFeedback(checkin)}>
                              Save
                            </Button>
                            <Button
                              size="sm"
                              loading={feedbackBusy[checkin.id] === 'sending'}
                              disabled={!feedbackValue(checkin).trim()}
                              onClick={() => markFeedbackSent(checkin)}
                            >
                              {checkin.feedback_sent_at ? 'Mark as sent again' : 'Mark as sent'}
                            </Button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Body & weight */}
                <Section title="Body">
                  {p.weight_kg != null && <Row label="Weight" value={`${p.weight_kg} kg`} />}
                  {p.clothes_fit && <Row label="Clothes" value={p.clothes_fit} />}
                  {p.body_feel && <Row label="Body feel" value={p.body_feel} />}
                </Section>

                {/* Body measurements, optional, only show if any were provided */}
                {Object.keys(measurements).length > 0 && (
                  <Section title="Tape measurements (cm)">
                    {measurements.waist_cm != null && <Row label="Waist" value={`${measurements.waist_cm} cm`} />}
                    {measurements.hips_cm != null && <Row label="Hips" value={`${measurements.hips_cm} cm`} />}
                    {measurements.chest_cm != null && <Row label="Chest" value={`${measurements.chest_cm} cm`} />}
                    {measurements.thigh_cm != null && <Row label="Thigh" value={`${measurements.thigh_cm} cm`} />}
                    {measurements.arm_cm != null && <Row label="Arm" value={`${measurements.arm_cm} cm`} />}
                  </Section>
                )}

                {/* Photos, private, click to view large */}
                {photos.length > 0 && (
                  <div className="pt-4">
                    <p className="text-xs text-[#b8b4ac] tracking-widest uppercase mb-2">Progress photos</p>
                    <div className="grid grid-cols-3 gap-2">
                      {photos.map((url, i) => (
                        <a key={i} href={url} target="_blank" rel="noopener noreferrer" className="block aspect-[3/4] border border-[rgba(255,255,255,0.14)] rounded-sm overflow-hidden hover:border-[rgba(255,255,255,0.3)] transition-colors">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={url} alt={`Progress ${i + 1}`} className="w-full h-full object-cover" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* Nutrition */}
                <Section title="Nutrition">
                  {p.nutrition_adherence && <Row label="Adherence" value={p.nutrition_adherence} />}
                  {p.hunger && <Row label="Hunger" value={p.hunger} />}
                  {p.cravings && <RowFull label="Cravings" value={p.cravings} />}
                  {p.threw_off && <RowFull label="What threw them off" value={p.threw_off} />}
                </Section>

                {/* Training */}
                <Section title="Training">
                  {p.training_sessions && <Row label="Sessions" value={p.training_sessions} />}
                  {p.training_feel && <Row label="How it felt" value={p.training_feel} />}
                  {p.training_intensity && <Row label="Intensity" value={p.training_intensity} />}
                  {p.prs && <RowFull label="PBs / improvements" value={p.prs} />}
                  {p.discomfort && <RowFull label="Discomfort" value={p.discomfort} />}
                  {p.routine_changed === 'Yes — see notes' && (
                    <RowFull label="⚠ Routine change" value={p.routine_change_notes?.trim() || 'Client flagged a change — no detail given'} />
                  )}
                </Section>

                {/* Recovery */}
                <Section title="Recovery">
                  {p.sleep_quality && <Row label="Sleep" value={p.sleep_quality} />}
                  {p.stress_level && <Row label="Stress" value={p.stress_level} />}
                  {p.energy && <Row label="Energy" value={p.energy} />}
                  {p.water_intake && <Row label="Water" value={p.water_intake} />}
                  {p.daily_steps && <Row label="Daily steps" value={p.daily_steps} />}
                  {p.meals_feel && <Row label="How meals felt" value={p.meals_feel} />}
                </Section>

                {/* Wins & struggles */}
                {p.biggest_win && (
                  <div>
                    <p className="text-xs tracking-widest uppercase mb-1 text-[#7da87d]">Biggest win</p>
                    <p className="text-sm text-[#e0d8cc] leading-relaxed">{p.biggest_win}</p>
                  </div>
                )}
                {p.hardest_part && (
                  <div>
                    <p className="text-xs tracking-widest uppercase mb-1 text-[#c89a6a]">Hardest part</p>
                    <p className="text-sm text-[#e0d8cc] leading-relaxed">{p.hardest_part}</p>
                  </div>
                )}
                {p.mood && (
                  <div>
                    <p className="text-xs tracking-widest uppercase mb-1 text-[#b8b4ac]">Mood</p>
                    <p className="text-sm text-[#e0d8cc]">{p.mood}</p>
                  </div>
                )}
                {p.questions_for_jess && (
                  <div>
                    <p className="text-xs tracking-widest uppercase mb-1 text-[#b8b4ac]">Questions for Jess</p>
                    <p className="text-sm text-[#e0d8cc] leading-relaxed">{p.questions_for_jess}</p>
                  </div>
                )}
                {p.extra_notes && (
                  <div>
                    <p className="text-xs tracking-widest uppercase mb-1 text-[#b8b4ac]">Extra notes</p>
                    <p className="text-sm text-[#e0d8cc] leading-relaxed">{p.extra_notes}</p>
                  </div>
                )}

                {/* Edit check-in, for coach fixes when client tells her they made a typo */}
                <div className="pt-3">
                  <Button size="sm" variant="ghost" onClick={() => openEdit(checkin)}>
                    Edit this check-in
                  </Button>
                </div>

                {/* What you actually sent, captured separately so it appears on the record */}
                <div className="pt-4 border-t border-[rgba(255,255,255,0.14)]">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-xs text-[#b8b4ac] tracking-widest uppercase">Your reply, as sent</p>
                    {savingResponse[checkin.id] && <span className="text-xs text-[#8a8680] italic">Saving…</span>}
                  </div>
                  <textarea
                    className="input-underline text-sm leading-relaxed w-full"
                    rows={4}
                    value={responseDrafts[checkin.id] ?? checkin.coach_response_sent ?? ''}
                    placeholder="Paste the reply you actually sent to the client. Stored on this check-in so you can look back."
                    onChange={(e) => setResponseDrafts((d) => ({ ...d, [checkin.id]: e.target.value }))}
                    onBlur={(e) => {
                      const value = e.target.value
                      if (value !== (checkin.coach_response_sent ?? '')) {
                        saveResponseSent(checkin, value)
                      }
                    }}
                  />
                </div>

                {/* AI summary of this check-in, a few bullets for fast scan next week */}
                <div className="pt-4 border-t border-[rgba(255,255,255,0.14)]">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-xs text-[#b8b4ac] tracking-widest uppercase">Quick summary</p>
                    <Button
                      size="sm"
                      variant="outline"
                      loading={summaryState[checkin.id]?.loading}
                      onClick={() => generateSummary(checkin)}
                    >
                      {checkin.ai_summary && checkin.ai_summary.length > 0 ? 'Regenerate' : 'Generate summary'}
                    </Button>
                  </div>
                  {summaryState[checkin.id]?.error && (
                    <p className="text-xs text-[#b06060] mb-2">{summaryState[checkin.id]?.error}</p>
                  )}
                  {checkin.ai_summary && checkin.ai_summary.length > 0 ? (
                    <ul className="flex flex-col gap-0.5">
                      {checkin.ai_summary.map((line, i) => (
                        <li key={i} className="text-sm text-[#e0d8cc] leading-relaxed">{line}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[#8a8680] italic leading-relaxed">
                      Short bullet summary the AI cooks up from this check-in, shown at the top of next week&apos;s for context. Auto-generates when you mark this reviewed; or hit Generate.
                    </p>
                  )}
                </div>

                {/* Mark-reviewed, clears the notification from your dashboard */}
                <div className="pt-4 border-t border-[rgba(255,255,255,0.14)] flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex-1 min-w-0">
                    {reviewed ? (
                      <p className="text-xs text-[#7da87d] leading-relaxed">
                        ✓ Reviewed on {formatDate(checkin.coach_reviewed_at!)}, cleared from your dashboard count.
                      </p>
                    ) : (
                      <p className="text-xs text-[#8a8680] italic leading-relaxed">
                        Mark this reviewed once you&apos;ve replied. It clears from your &ldquo;Check-ins to review&rdquo; tile and from this client&apos;s &ldquo;New check-in&rdquo; badge.
                      </p>
                    )}
                  </div>
                  {reviewed ? (
                    <Button size="sm" variant="ghost" onClick={() => unmarkReviewed(checkin)}>
                      Mark unreviewed
                    </Button>
                  ) : (
                    <Button size="sm" onClick={() => markReviewed(checkin)}>
                      Mark as reviewed
                    </Button>
                  )}
                </div>
              </div>
            )}
          </Card>
        )
      })}

      {/* Edit check-in modal, coach fixes typos / client mistakes */}
      <Modal
        open={!!editing && !!editPayload}
        onClose={() => { setEditing(null); setEditPayload(null); setEditMeasurements({}); setEditError('') }}
        title={editing ? `Edit Week ${editing.week_number} check-in` : ''}
        footer={
          <>
            <Button variant="ghost" onClick={() => { setEditing(null); setEditPayload(null); setEditMeasurements({}); setEditError('') }}>Cancel</Button>
            <Button onClick={saveEdit} loading={savingEdit}>Save changes</Button>
          </>
        }
      >
        {editPayload && (
          <div className="flex flex-col gap-5">
            <p className="text-xs text-[#8a8680] italic leading-relaxed">
              Use this when the client tells you something was a typo or mis-clicked. Saves overwrite the original submission, the date stays the same.
            </p>
            <div>
              <label className="text-xs text-[#b8b4ac] tracking-widest uppercase block mb-1.5">Name (as submitted)</label>
              <input
                className="input-underline text-sm"
                value={editPayload.name}
                onChange={(e) => setEditPayload({ ...editPayload, name: e.target.value })}
              />
            </div>
            <div>
              <label className="text-xs text-[#b8b4ac] tracking-widest uppercase block mb-1.5">Email (as submitted)</label>
              <input
                className="input-underline text-sm"
                value={editPayload.email}
                onChange={(e) => setEditPayload({ ...editPayload, email: e.target.value })}
              />
            </div>
            {CHECKIN_FIELDS.map((f) => {
              const v = editPayload[f.key]
              const displayValue = v == null ? '' : String(v)
              return (
                <div key={String(f.key)}>
                  <label className="text-xs text-[#b8b4ac] tracking-widest uppercase block mb-1.5">{f.label}</label>
                  {f.long ? (
                    <textarea
                      className="input-underline text-sm"
                      rows={3}
                      value={displayValue}
                      onChange={(e) => setEditPayload({ ...editPayload, [f.key]: e.target.value } as CheckinPayload)}
                    />
                  ) : (
                    <input
                      type={f.key === 'weight_kg' ? 'number' : 'text'}
                      step={f.key === 'weight_kg' ? '0.1' : undefined}
                      className="input-underline text-sm"
                      value={displayValue}
                      onChange={(e) => {
                        const raw = e.target.value
                        const next = f.key === 'weight_kg' ? (raw === '' ? null : Number(raw)) : raw
                        setEditPayload({ ...editPayload, [f.key]: next } as CheckinPayload)
                      }}
                    />
                  )}
                </div>
              )
            })}

            <div className="pt-2 border-t border-[rgba(255,255,255,0.14)]">
              <p className="text-xs text-[#b8b4ac] tracking-widest uppercase mb-2">Body measurements (cm), optional</p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                {MEASUREMENT_FIELDS.map((f) => (
                  <div key={f.key}>
                    <label className="text-xs text-[#b8b4ac] block mb-1">{f.label}</label>
                    <input
                      type="number"
                      step="0.1"
                      className="input-underline text-sm"
                      value={editMeasurements[f.key] == null ? '' : String(editMeasurements[f.key])}
                      onChange={(e) => {
                        const raw = e.target.value
                        setEditMeasurements((m) => ({
                          ...m,
                          [f.key]: raw === '' ? undefined : Number(raw),
                        }))
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>
            {editError && <p className="text-sm text-[#b06060]">{editError}</p>}
          </div>
        )}
      </Modal>

      {/* Apply macros confirmation — Jess asked for an explicit before/after
          check so a mis-tap never silently rewrites a client's whole plan. */}
      <Modal
        open={!!macroConfirm}
        onClose={() => { if (!macroApplying) setMacroConfirm(null) }}
        title="Apply these new macros?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setMacroConfirm(null)} disabled={macroApplying}>Cancel</Button>
            <Button onClick={confirmApplyMacros} loading={macroApplying}>Apply macros</Button>
          </>
        }
      >
        {macroConfirm && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-[#e0d8cc] leading-relaxed">
              This updates {client?.full_name?.split(' ')[0] || 'the client'}&apos;s targets
              {mealPlan?.id ? ' and their saved meal plan' : ''}. The meal plan still needs rescaling in the Meal Plan tab afterwards.
            </p>
            <div className="grid grid-cols-5 gap-2 text-xs">
              <div></div>
              <div className="text-[#8a8680] tracking-wider uppercase">kcal</div>
              <div className="text-[#8a8680] tracking-wider uppercase">Protein</div>
              <div className="text-[#8a8680] tracking-wider uppercase">Fat</div>
              <div className="text-[#8a8680] tracking-wider uppercase">Carbs</div>

              <div className="text-[#b8b4ac]">Now</div>
              <div className="text-[#e0d8cc]">{macroConfirm.current.kcal}</div>
              <div className="text-[#e0d8cc]">{macroConfirm.current.protein_g}g</div>
              <div className="text-[#e0d8cc]">{macroConfirm.current.fat_g}g</div>
              <div className="text-[#e0d8cc]">{macroConfirm.current.carbs_g}g</div>

              <div className="text-[#7da87d]">New</div>
              <div className="text-[#f0ece4] font-medium">{macroConfirm.suggested.kcal}</div>
              <div className="text-[#f0ece4] font-medium">{macroConfirm.suggested.protein_g}g</div>
              <div className="text-[#f0ece4] font-medium">{macroConfirm.suggested.fat_g}g</div>
              <div className="text-[#f0ece4] font-medium">{macroConfirm.suggested.carbs_g}g</div>

              <div className="text-[#8a8680]">Change</div>
              <MacroDelta from={macroConfirm.current.kcal} to={macroConfirm.suggested.kcal} unit="" />
              <MacroDelta from={macroConfirm.current.protein_g} to={macroConfirm.suggested.protein_g} unit="g" />
              <MacroDelta from={macroConfirm.current.fat_g} to={macroConfirm.suggested.fat_g} unit="g" />
              <MacroDelta from={macroConfirm.current.carbs_g} to={macroConfirm.suggested.carbs_g} unit="g" />
            </div>
            <p className="text-xs text-[#b8b4ac] italic leading-relaxed">{macroConfirm.suggested.rationale}</p>
          </div>
        )}
      </Modal>
    </div>
  )
}

function ReviewList({ title, items, colour }: { title: string; items: string[]; colour: string }) {
  if (!items || items.length === 0) return null
  return (
    <div>
      <p className="text-xs tracking-widest uppercase mb-1.5" style={{ color: colour }}>{title}</p>
      <ul className="flex flex-col gap-1">
        {items.map((line, i) => (
          <li key={i} className="text-sm text-[#e0d8cc] leading-relaxed pl-3 relative">
            <span className="absolute left-0 text-[#8a8680]">·</span>{line}
          </li>
        ))}
      </ul>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const hasContent = Array.isArray(children) ? children.some(Boolean) : !!children
  if (!hasContent) return null
  return (
    <div className="pt-4">
      <p className="text-xs text-[#b8b4ac] tracking-widest uppercase mb-2">{title}</p>
      <div className="grid grid-cols-2 gap-x-6 gap-y-2">{children}</div>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-[#b8b4ac] mb-0.5">{label}</p>
      <p className="text-sm text-[#e0d8cc]">{value}</p>
    </div>
  )
}

function RowFull({ label, value }: { label: string; value: string }) {
  return (
    <div className="col-span-2">
      <p className="text-xs text-[#b8b4ac] mb-0.5">{label}</p>
      <p className="text-sm text-[#e0d8cc] leading-relaxed">{value}</p>
    </div>
  )
}

function MacroDelta({ from, to, unit }: { from: number; to: number; unit: string }) {
  const diff = to - from
  if (diff === 0) return <span className="text-[#8a8680]">no change</span>
  const colour = diff > 0 ? '#7da87d' : '#c89a6a'
  const sign = diff > 0 ? '+' : ''
  return <span style={{ color: colour }}>{sign}{diff}{unit}</span>
}
