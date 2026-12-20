import { NextRequest, NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { requireCoach } from '@/lib/supabase/require-coach'
import { getCoachStyleBlock } from '@/lib/ai/coach-style'
import type {
  CheckinSubmission,
  OnboardingPayload,
  Client,
  MacroTargets,
  DietPayload,
} from '@/types'
import { AI_MODELS } from '@/lib/ai/models'

// Rich analytical prompt with structured output — allow up to 60s so it
// doesn't time out on Vercel (default is 10s).
export const maxDuration = 60

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

interface WeeklyReviewBody {
  client: Pick<
    Client,
    | 'full_name'
    | 'goal'
    | 'sex'
    | 'current_weight_kg'
    | 'starting_weight_kg'
    | 'primary_goal_kcal'
    | 'protein_target_g'
    | 'fat_target_g'
    | 'carbs_target_g'
  >
  checkin: CheckinSubmission
  previousCheckin: CheckinSubmission | null
  priorSummaries?: { week_number: number | null; date: string; bullets: string[] }[]
  onboardingPayload: OnboardingPayload | null
  mealPlan: { targets: MacroTargets; coach_notes: string | null; meal_count: number } | null
  trainingPlan: {
    level: string
    days_per_week: number
    intensity: string | null
    training_style: string | null
    session_count: number
  } | null
  foodDiary: DietPayload | null
}

export async function POST(request: NextRequest) {
  const unauthorized = await requireCoach()
  if (unauthorized) return unauthorized
  try {
    const {
      client,
      checkin,
      previousCheckin,
      priorSummaries = [],
      onboardingPayload,
      mealPlan,
      trainingPlan,
      foodDiary,
    }: WeeklyReviewBody = await request.json()

    const firstName = (client.full_name || '').split(' ')[0] || client.full_name

    const currentTargets = mealPlan?.targets ?? {
      kcal: client.primary_goal_kcal ?? 0,
      protein_g: client.protein_target_g ?? 0,
      fat_g: client.fat_target_g ?? 0,
      carbs_g: client.carbs_target_g ?? 0,
    }

    const trendBlock = priorSummaries.length
      ? `RECENT WEEKS (for trend — judge changes on direction of travel, not one week):
${priorSummaries
  .map((s) => `Week ${s.week_number ?? '?'} (${s.date}):\n${s.bullets.map((b) => `  • ${b}`).join('\n')}`)
  .join('\n\n')}`
      : 'No earlier weeks on record yet — be cautious recommending big changes off a single check-in.'

    const foodDiaryBlock = foodDiary
      ? `THIS WEEK'S FOOD DIARY (what they actually logged — use it to sanity-check adherence and spot gaps like low protein, skipped meals, weekend drift):
${JSON.stringify(foodDiary, null, 2)}`
      : 'No food diary for this week — base the read on the check-in, trend and plan only. Do not invent food-diary detail.'

    const injuries = onboardingPayload?.health_screening?.injuries
    const conditions = onboardingPayload?.health_screening?.conditions
      ?.filter((c) => c && !c.toLowerCase().includes('none'))
      .join(', ')
    const foodRel = onboardingPayload?.health_screening?.food_relationship

    const coachStyle = await getCoachStyleBlock()
    const prompt =
      coachStyle +
      `You are Jess, an HCPC-registered Registered Dietitian, doing your weekly coaching review of ${firstName}. This is for YOUR eyes (the coach), except the final draft message which is for the client. Be sharp, specific and clinically sound. Recommend a change only when the data justifies it; holding steady is a valid, common call.

CLIENT
- Name: ${client.full_name} (use "${firstName}")
- Goal: ${client.goal || 'not set'}
- Sex: ${client.sex || 'not set'}
- Weight: starting ${client.starting_weight_kg ?? '?'} kg, current ${client.current_weight_kg ?? '?'} kg
- Current daily targets: ${currentTargets.kcal} kcal, ${currentTargets.protein_g}g protein, ${currentTargets.fat_g}g fat, ${currentTargets.carbs_g}g carbs
${injuries ? `- Injuries to respect: ${injuries}` : ''}
${conditions ? `- Diagnosed conditions: ${conditions}` : ''}
${foodRel ? `- Food relationship: ${foodRel}` : ''}

CURRENT PLAN
- Meal plan: ${mealPlan ? `${mealPlan.meal_count} meals, targets above${mealPlan.coach_notes ? `; coach notes: ${mealPlan.coach_notes}` : ''}` : 'none set yet'}
- Training plan: ${trainingPlan ? `${trainingPlan.level}, ${trainingPlan.days_per_week} days/week, intensity ${trainingPlan.intensity || 'n/a'}${trainingPlan.training_style ? `, ${trainingPlan.training_style}` : ''}, ${trainingPlan.session_count} sessions` : 'none set yet'}

THIS WEEK'S CHECK-IN (Week ${checkin.week_number}):
${JSON.stringify(checkin.payload, null, 2)}
${checkin.body_measurements && Object.keys(checkin.body_measurements).length ? `Body measurements: ${JSON.stringify(checkin.body_measurements)}` : ''}

${previousCheckin ? `LAST WEEK'S CHECK-IN (Week ${previousCheckin.week_number}):
${JSON.stringify(previousCheckin.payload, null, 2)}` : ''}

${trendBlock}

${foodDiaryBlock}

HOW TO REVIEW (evidence-based, UK dietetic practice)
- Weigh the whole picture: weight trend, adherence, hunger, energy, sleep, stress, training, mood. One bad week is noise; a two to three week trend is signal.
- For a fat-loss goal, aim for ~0.5–1% bodyweight/week loss; if loss has stalled 2–3 weeks AND adherence is genuinely good, a modest deficit nudge (~5–10% kcal, usually via carbs while protein stays high) is reasonable. If adherence is the issue, fix behaviour/plan first, not the numbers.
- Never crash calories or react to water-weight noise. Protect protein. Respect any disordered-eating history — if anything reads ED-adjacent, low energy availability, or out of scope, flag it and do NOT recommend a deficit.
- Only fill suggested_targets when a macro change is genuinely warranted this week; otherwise return null.

Return the structured review as JSON matching the provided schema. The client_message is in Jess's voice: warm, human, WhatsApp-style, leads with the one thing that matters, mentions specifics, no headings/lists, no signoff, UK English, does not sound like AI.`

    // Structured outputs (output_config.format) make the API return JSON that
    // is guaranteed to match this schema, so there's no free-text parsing to
    // fail. (This replaced a forced tool call — tool_choice "tool"/"any" — which
    // Claude Sonnet 5.5 rejects with a 400.) Schema rules: every object sets
    // additionalProperties: false; no numeric min/max constraints.
    const message = await anthropic.messages.create({
      model: AI_MODELS.smart,
      max_tokens: 4000,
      output_config: {
        format: {
          type: 'json_schema',
          schema: {
            type: 'object',
            additionalProperties: false,
            properties: {
              snapshot: {
                type: 'array',
                items: { type: 'string' },
                description: '3 to 5 short factual bullets: where they are vs last week or trend, weight direction, adherence.',
              },
              working_well: {
                type: 'array',
                items: { type: 'string' },
                description: '1 to 3 specific things going well; reference their actual numbers, foods, or sessions.',
              },
              flags: {
                type: 'array',
                items: { type: 'string' },
                description: 'Clinical or behavioural concerns for the coach\'s attention; empty array if none.',
              },
              recommendations: {
                type: 'array',
                items: { type: 'string' },
                description: '1 to 3 specific, actionable changes for this week.',
              },
              suggested_targets: {
                type: 'object',
                additionalProperties: false,
                description: 'Only include when a macro change is genuinely warranted this week. Omit the field otherwise.',
                properties: {
                  kcal: { type: 'number' },
                  protein_g: { type: 'number' },
                  fat_g: { type: 'number' },
                  carbs_g: { type: 'number' },
                  rationale: { type: 'string', description: 'One sentence explaining the change.' },
                },
                required: ['kcal', 'protein_g', 'fat_g', 'carbs_g', 'rationale'],
              },
              client_message: {
                type: 'string',
                description: 'A warm WhatsApp-style message to the client in Jess\'s voice.',
              },
            },
            required: ['snapshot', 'working_well', 'flags', 'recommendations', 'client_message'],
          },
        },
      },
      messages: [{ role: 'user', content: prompt }],
    })

    // The schema-valid JSON arrives in the text block. Only trust it when the
    // model finished normally — a refusal or hitting max_tokens can cut it off.
    if (message.stop_reason !== 'end_turn') {
      console.error('[weekly-review] unexpected stop_reason=%s', message.stop_reason)
      const reason = message.stop_reason === 'max_tokens'
        ? 'The review ran too long to finish. Please try again.'
        : "The AI couldn't complete this review. Please try again."
      return NextResponse.json({ error: reason }, { status: 500 })
    }
    const textBlock = message.content.find(
      (c): c is Extract<typeof c, { type: 'text' }> => c.type === 'text',
    )
    let raw: unknown = null
    try {
      raw = textBlock ? JSON.parse(textBlock.text) : null
    } catch {
      raw = null
    }
    if (!raw || typeof raw !== 'object') {
      console.error('[weekly-review] no parseable JSON in response')
      return NextResponse.json({ error: "Couldn't read the AI response. Please try again." }, { status: 500 })
    }
    const parsed = raw as {
      snapshot?: string[]
      working_well?: string[]
      flags?: string[]
      recommendations?: string[]
      suggested_targets?: {
        kcal: number
        protein_g: number
        fat_g: number
        carbs_g: number
        rationale: string
      }
      client_message?: string
    }

    return NextResponse.json({
      review: {
        snapshot: parsed.snapshot ?? [],
        working_well: parsed.working_well ?? [],
        flags: parsed.flags ?? [],
        recommendations: parsed.recommendations ?? [],
        suggested_targets: parsed.suggested_targets ?? null,
        client_message: parsed.client_message ?? '',
        used_food_diary: !!foodDiary,
        generated_at: new Date().toISOString(),
      },
    })
  } catch (err) {
    console.error('[weekly-review] error:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to generate the weekly review.' },
      { status: 500 },
    )
  }
}
