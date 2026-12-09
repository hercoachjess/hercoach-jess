/* eslint-disable @typescript-eslint/no-explicit-any */
/** Smoke-render every PDF document to catch font/render errors. Throwaway.
 *  npx tsx scripts/smoke-all-pdfs.tsx */
import { renderToBuffer } from '@react-pdf/renderer'
import { createElement } from 'react'
import { writeFileSync, mkdirSync, existsSync } from 'fs'
import ClientPlanDocument from '../lib/pdf/ClientPlanDocument'
import CheckinFeedbackDocument from '../lib/pdf/CheckinFeedbackDocument'
import CheckinSubmissionDocument from '../lib/pdf/CheckinSubmissionDocument'
import OnboardingDocument from '../lib/pdf/OnboardingDocument'
import DietAdviceDocument from '../lib/pdf/DietAdviceDocument'
import DietWeekDocument from '../lib/pdf/DietWeekDocument'

const client: any = { id: 'c1', full_name: 'Sophie Turner', email: 's@example.com', goal: 'Lose fat, build strength', date_of_birth: '1992-04-18', height_cm: 166, current_weight_kg: 71, routine_type: 'fixed', routine_notes: 'gym 6:30am' }
const meal: any = { id: 'm', client_id: 'c1', created_at: '', updated_at: '', status: 'saved', is_current: true, coach_notes: null, targets: { kcal: 1800, protein_g: 130, fat_g: 60, carbs_g: 190 }, food_facts: [{ food: 'Oats', fact: 'Beta-glucan fibre.', why_for_you: 'Steadies your morning energy.', source: 'EFSA' }], meals: [{ name: 'Breakfast', time: '8am', items: [{ food: 'Oats', quantity: 50, unit: 'g', kcal: 190, protein_g: 7, fat_g: 4, carbs_g: 32 }], alternatives: [{ label: 'Yoghurt bowl', items: [{ food: 'Fage', quantity: 200, unit: 'g', kcal: 110, protein_g: 20, fat_g: 0, carbs_g: 8 }] }] }] }
const training: any = { id: 't', client_id: 'c1', created_at: '', updated_at: '', status: 'saved', is_current: true, coach_notes: null, level: 'intermediate', days_per_week: 4, intensity: 'moderate', training_style: 'U/L', programme_length_weeks: 8, weekly_progression: [], sessions: [{ day: 'Monday', focus: 'Lower', exercises: [{ name: 'Squat', sets: 4, reps: '8' }] }, { day: 'Sunday', focus: 'Rest', exercises: [] }] }
const checkin: any = { id: 'ci', client_id: 'c1', created_at: '2026-07-29T09:00:00Z', week_number: 4, payload: { name: 'Sophie', email: 's@e.com', weight_kg: 71.3, clothes_fit: 'Looser', body_feel: 'Good', nutrition_adherence: 'Mostly on track', hunger: 'Manageable', cravings: 'Afternoons', threw_off: 'Meal out', training_sessions: '4', training_feel: 'Strong', prs: 'Hip thrust +5kg', discomfort: 'None', sleep_quality: 'Good', stress_level: 'Moderate', energy: 'Good', water_intake: '2L', biggest_win: '4 sessions', hardest_part: 'Weekend', mood: 'Positive', questions_for_jess: 'Add a 5th?', daily_steps: '7-10k', meals_feel: 'They worked', training_intensity: 'Hard', routine_changed: 'No change' }, body_measurements: { waist_cm: 74, hips_cm: 98 } }
const onboarding: any = { id: 'o', client_id: 'c1', created_at: '2026-06-01T09:00:00Z', signed_name: 'Sophie Turner', signed_date: '2026-06-01', payload: { basics: { full_name: 'Sophie Turner', email: 's@e.com' }, goals: { primary_goal: 'Fat loss' }, lifestyle: {}, food_preferences: { diet_type: 'No restrictions' }, health_screening: {}, scope: {}, declaration: {} } }
const diet: any = { id: 'd', client_id: 'c1', week_start: '2026-07-20', created_at: '', updated_at: '', photos: [], ai_advice: 'Great week.', payload: { name: 'Sophie', email: 's@e.com', notes: 'Busy week', days: [{ date: '2026-07-20', breakfast: 'Oats', lunch: 'Chicken salad', dinner: 'Salmon', snacks: 'Fruit', drinks: 'Water' }] } }

const outDir = `${__dirname}/_samples`
if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true })

async function render(name: string, el: any) {
  try {
    const buf = await renderToBuffer(el)
    writeFileSync(`${outDir}/smoke-${name}.pdf`, buf)
    console.log(`✅ ${name} (${(buf.length / 1024).toFixed(0)} KB)`)
  } catch (e) {
    console.error(`❌ ${name}:`, e instanceof Error ? e.message : e)
    process.exitCode = 1
  }
}

async function main() {
  await render('plan-full', createElement(ClientPlanDocument as any, { client, mealPlan: meal, trainingPlan: training, version: 'v1', includeNumbers: true }))
  await render('feedback', createElement(CheckinFeedbackDocument as any, { client, checkin, previousCheckin: null, feedback: 'Hi Sophie,\n\nGreat week.\n\nKeep going.' }))
  await render('checkin-submission', createElement(CheckinSubmissionDocument as any, { client, checkin }))
  await render('onboarding', createElement(OnboardingDocument as any, { onboarding, clientName: 'Sophie Turner' }))
  await render('diet-advice', createElement(DietAdviceDocument as any, { submission: diet, clientName: 'Sophie Turner', advice: 'Great week, keep it up.' }))
  await render('diet-week', createElement(DietWeekDocument as any, { submission: diet, clientName: 'Sophie Turner' }))
  console.log(process.exitCode ? '\nSOME FAILED' : '\nAll rendered.')
}
main()
