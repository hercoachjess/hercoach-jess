export interface Client {
  id: string
  created_at: string
  full_name: string
  email: string
  phone: string
  status: 'active' | 'paused' | 'archived'
  date_of_birth: string | null
  sex: string | null
  height_cm: number | null
  starting_weight_kg: number | null
  current_weight_kg: number | null
  goal: string | null
  primary_goal_kcal: number | null
  protein_target_g: number | null
  fat_target_g: number | null
  carbs_target_g: number | null
  hr_resting: number | null
  hr_max: number | null
  hr_zone2_low: number | null
  hr_zone2_high: number | null
  checkin_day: string | null
  coach_notes: string | null
  pinned_note: string | null
  food_dislikes_override: string | null
  exercise_dislikes: string | null
  /** 'fixed' = set training days + meal times to build the plan around;
   *  'flexible' = client wants leeway on timing/days. Null = not captured. */
  routine_type: string | null
  /** Free-text: their typical day — when they train, roughly when they eat. */
  routine_notes: string | null
}

export interface OnboardingSubmission {
  id: string
  client_id: string
  created_at: string
  payload: OnboardingPayload
  signed_name: string
  signed_date: string
}

export interface OnboardingPayload {
  basics: {
    first_name: string
    age: string
    current_weight_kg: string
    height_cm: string
    goal_weight_kg: string
    city: string
    email: string
    phone: string
    gp_surgery: string
  }
  goals: {
    primary_goal: string
    timeline: string
    why: string
    previous: string
  }
  lifestyle: {
    activity: string
    experience: string
    training_days_per_week: string
    session_length: string
    training_location: string
    job: string
    // Routine preference — whether the client has a fixed schedule to build
    // the plan around, or wants flexibility. Optional so older onboarding
    // submissions still type-check.
    routine_type?: string
    routine_notes?: string
  }
  food_preferences: {
    diet_type: string
    meals_per_day: string
    cooking_confidence: string
    meal_prep: string
    foods_loved: string
    foods_disliked: string
    allergies: string
    supplements: string
    eating_pattern: string
  }
  health_screening: {
    injuries: string
    conditions: string[]
    medications: string
    pregnancy: string
    mental_health: string
    food_relationship: string
    ed_history: string[]
    mh_notes: string
    sleep: string
    stress_level: string
    water_intake: string
    alcohol: string
    other_health: string
  }
  acknowledgements: {
    scope: boolean
    referral: boolean
    health: boolean
    liability: boolean
    payment: boolean
    cancellation: boolean
    data: boolean
    age: boolean
  }
}

export interface CheckinSubmission {
  id: string
  client_id: string
  created_at: string
  week_number: number | null
  payload: CheckinPayload
  body_measurements?: BodyMeasurements
  photos?: string[]
  coach_reviewed_at?: string | null
  coach_response_sent?: string | null
  ai_summary?: string[] | null
  ai_weekly_review?: WeeklyReview | null
  // Saveable coach feedback for this check-in (generated, edited, saved as you
  // go, and exported as a branded PDF). The text is the source of truth.
  coach_feedback?: string | null
  coach_feedback_areas?: string[] | null
  feedback_updated_at?: string | null
  feedback_sent_at?: string | null
}

// AI weekly review — pulls the check-in, trend, current plan + goals, and
// (optionally) that week's food diary into one coaching read-out.
export interface WeeklyReview {
  snapshot: string[]            // adherence / trend at a glance
  working_well: string[]
  flags: string[]               // concerns worth the coach's attention
  recommendations: string[]     // specific suggested changes this week
  suggested_targets: {          // present only when a macro change is advised
    kcal: number
    protein_g: number
    fat_g: number
    carbs_g: number
    rationale: string
  } | null
  client_message: string        // draft message the coach can send
  used_food_diary: boolean      // whether a food diary fed this review
  generated_at: string
}

export interface BodyMeasurements {
  waist_cm?: number | null
  hips_cm?: number | null
  chest_cm?: number | null
  thigh_cm?: number | null
  arm_cm?: number | null
}

// Categorical check-in answers (the form uses pills/icons/selects rather than 1–10 sliders)
export interface CheckinPayload {
  name: string
  email: string
  weight_kg: number | null
  clothes_fit: string
  body_feel: string                // Amazing | Good | Okay | Not great | Rough week
  nutrition_adherence: string      // Nailed it | Mostly on track | About 50/50 | Struggled | Off the rails
  threw_off: string
  hunger: string
  cravings: string
  training_sessions: string        // None | 1 session | 2 | 3 | 4 | Did extra
  training_feel: string
  prs: string
  discomfort: string
  sleep_quality: string
  stress_level: string
  energy: string
  water_intake: string
  // Added in v2 — these are optional so older check-ins still type-check.
  daily_steps?: string             // Under 5k | 5–7k | 7–10k | 10–12k | 12k+
  meals_feel?: string              // Loved them | They worked | Got bored | Cravings hit | Felt restrictive
  training_intensity?: string      // Light | Moderate | Hard | Very hard | Crushing
  // Routine change since last plan — used when updating the training / full
  // plan so it's built around the client's current schedule.
  routine_changed?: string         // 'No change' | 'Yes — see notes'
  routine_change_notes?: string    // what changed with gym timing / days / routine
  extra_notes?: string             // free-text
  biggest_win: string
  hardest_part: string
  mood: string                     // Amazing | Positive | Neutral | Low | Struggling
  questions_for_jess: string
}

export interface MealPlan {
  id: string
  client_id: string
  created_at: string
  updated_at: string
  status: 'draft' | 'saved' | 'archived'
  targets: MacroTargets
  meals: Meal[]
  food_facts: FoodFact[]
  coach_notes: string | null
  is_current: boolean
}

export interface FoodFact {
  food: string
  /** The clinical science / mechanism — why this food does what it does. */
  fact: string
  source: string
  /** Optional client- and goal-specific relevance ("For your fat-loss goal,
   *  the protein here helps you hold onto muscle in a deficit"). Added later,
   *  so it's optional and older facts without it still type-check. Populated
   *  by the /api/ai/food-science generator, which also reads the latest
   *  check-in so the relevance can reflect how the client is actually doing. */
  why_for_you?: string
}

export interface MacroTargets {
  kcal: number
  protein_g: number
  fat_g: number
  carbs_g: number
}

export interface Meal {
  name: string
  time: string
  items: MealItem[]
  prep_notes?: string
  alternatives?: MealAlternative[]
}

export interface MealAlternative {
  label: string
  items: MealItem[]
  prep_notes?: string
}

export interface MealItem {
  food: string
  brand?: string
  /**
   * Numeric quantity for this portion. Lets the dashboard auto-scale
   * macros when Jess changes the amount. AI populates this at
   * generation time. Optional for backwards compatibility with legacy
   * data that doesn't have it.
   */
  quantity?: number
  /**
   * Unit the quantity is measured in. 'item' covers countable things
   * (a banana, an egg). Scaling is linear regardless of unit.
   */
  unit?: 'g' | 'ml' | 'item' | 'tsp' | 'tbsp' | 'cup' | 'scoop'
  // Estimated macros for the CURRENT portion (already multiplied through).
  kcal?: number
  protein_g?: number
  fat_g?: number
  carbs_g?: number
}

export interface TrainingPlan {
  id: string
  client_id: string
  created_at: string
  updated_at: string
  status: 'draft' | 'saved' | 'archived'
  level: 'beginner' | 'intermediate' | 'advanced'
  days_per_week: number
  intensity: 'light' | 'moderate' | 'high'
  training_style: string | null
  programme_length_weeks: 1 | 4 | 8 | 12
  weekly_progression: WeeklyProgression[]
  sessions: TrainingSession[]
  coach_notes: string | null
  is_current: boolean
}

export interface WeeklyProgression {
  week: number
  focus: string
  modifications: string
  intensity_target?: string
}

export interface TrainingSession {
  day: string
  focus: string
  exercises: Exercise[]
}

export interface Exercise {
  name: string
  sets: number
  reps: string
  notes?: string
}

export interface PlanHistory {
  id: string
  client_id: string
  created_at: string
  version: string
  note: string
  meal_plan_snapshot: MealPlan | null
  training_plan_snapshot: TrainingPlan | null
  pdf_url: string | null
  is_current: boolean
}

export interface Payment {
  id: string
  client_id: string
  created_at: string
  amount_gbp: number
  due_date: string
  paid_date: string | null
  status: 'pending' | 'paid' | 'overdue' | 'cancelled'
  payment_method: string | null
  notes: string | null
}

// Lead capture — the public "coaching enquiries" form fills these rows.
// Each enquiry is tracked through new → contacted → converted/closed.
export interface Enquiry {
  id: string
  created_at: string
  first_name: string
  last_name: string | null
  email: string
  phone: string | null
  goal: string | null
  about: string | null
  hear_from: string | null
  best_contact: string | null
  status: 'new' | 'contacted' | 'converted' | 'closed'
  contacted_at: string | null
  discovery_call_at: string | null
  coach_notes: string | null
  client_id: string | null
}

// Guide / PDF purchase enquiries — the public "buy a guide" form fills these.
export interface PdfEnquiry {
  id: string
  created_at: string
  name: string
  email: string
  phone: string | null
  guide: string
  message: string | null
  status: 'new' | 'contacted' | 'sent' | 'closed'
  coach_notes: string | null
}

export interface DashboardStats {
  active_clients: number
  checkins_to_review: number
  missed_checkins: number
  overdue_payments: number
}

export interface ClientListRow extends Client {
  latest_checkin?: CheckinSubmission | null
  week_number?: number
  payment_status?: 'paid' | 'pending' | 'overdue' | null
}

export interface ClientNote {
  id: string
  client_id: string
  body: string
  created_at: string
}

/** One entry per day inside the weekly food tracker submission. */
export interface DietDay {
  date: string           // ISO date, YYYY-MM-DD
  breakfast?: string
  lunch?: string
  dinner?: string
  snacks?: string
  drinks?: string
}

export interface DietPayload {
  name: string
  email: string
  notes?: string         // overall note for the week
  days: DietDay[]
}

export interface DietSubmission {
  id: string
  client_id: string
  week_start: string     // ISO date, YYYY-MM-DD (Monday)
  payload: DietPayload
  photos: string[]
  ai_advice: string | null
  created_at: string
  updated_at: string
}
