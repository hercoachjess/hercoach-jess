import { NextRequest, NextResponse } from 'next/server'
import { createElement } from 'react'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireCoach } from '@/lib/supabase/require-coach'
import ClientPlanDocument from '@/lib/pdf/ClientPlanDocument'
import type { Client, MealPlan, TrainingPlan, OnboardingSubmission, PlanHistory } from '@/types'

// @react-pdf/renderer needs headroom on a cold start; Vercel default is 10s.
export const maxDuration = 60

type Mode = 'inline' | 'save'

/**
 * Regenerate a saved Plan History entry's PDF **fresh from its stored snapshot**
 * using the current renderer — so it always reflects the latest formatting and
 * never serves a stale / broken PDF from when it was first saved.
 */
export async function POST(request: NextRequest) {
  const unauthorized = await requireCoach()
  if (unauthorized) return unauthorized
  try {
    const { planHistoryId, mode = 'inline' }: { planHistoryId: string; mode?: Mode } = await request.json()
    if (!planHistoryId) {
      return NextResponse.json({ error: 'Missing the plan reference for this document.' }, { status: 400 })
    }

    const supabase = createAdminClient()
    const { data: entry, error: entryErr } = await supabase
      .from('plan_history').select('*').eq('id', planHistoryId).single()
    if (entryErr || !entry) {
      return NextResponse.json({ error: 'That saved plan could not be found. It may have been deleted.' }, { status: 404 })
    }
    const row = entry as PlanHistory

    const [{ data: client }, { data: onboarding }] = await Promise.all([
      supabase.from('clients').select('*').eq('id', row.client_id).single(),
      supabase.from('onboarding_submissions').select('*').eq('client_id', row.client_id)
        .order('created_at', { ascending: false }).limit(1).maybeSingle(),
    ])
    if (!client) return NextResponse.json({ error: 'That client could not be found.' }, { status: 404 })

    const mealPlan = (row.meal_plan_snapshot as MealPlan | null) ?? null
    const trainingPlan = (row.training_plan_snapshot as TrainingPlan | null) ?? null
    if (!mealPlan && !trainingPlan) {
      return NextResponse.json({ error: 'This saved plan has no meal or training data to render.' }, { status: 400 })
    }
    // The macros variant is recorded in the note tag at save time.
    const includeNumbers = !/^\[no numbers\]/i.test(row.note || '')

    const { renderToBuffer } = await import('@react-pdf/renderer')
    const doc = createElement(ClientPlanDocument, {
      client: client as Client,
      mealPlan,
      trainingPlan,
      onboarding: (onboarding as OnboardingSubmission | null) ?? null,
      version: row.version,
      includeNumbers,
      customisation: null,
    })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pdfBuffer = await renderToBuffer(doc as any)

    const safe = (client.full_name as string).replace(/[^a-z0-9]+/gi, '-').toLowerCase()
    const variant = includeNumbers ? 'with-macros' : 'client-copy'
    const filename = `plan-${safe}-${row.version}-${variant}.pdf`

    if (mode === 'inline') {
      return new NextResponse(new Uint8Array(pdfBuffer), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `inline; filename="${filename}"`,
          'Cache-Control': 'no-store',
        },
      })
    }

    // Save mode: upload a fresh copy to storage and return a public URL to share.
    const fileName = `${row.client_id}/history/${row.version}_${Date.now()}.pdf`
    const { error: uploadError } = await supabase.storage
      .from('plan-pdfs')
      .upload(fileName, pdfBuffer, { contentType: 'application/pdf', upsert: true })
    if (uploadError) {
      console.error('[plan-history pdf] upload:', uploadError)
      return NextResponse.json({ error: 'The PDF was generated but could not be saved for sharing. Please try again.' }, { status: 500 })
    }
    const { data: urlData } = supabase.storage.from('plan-pdfs').getPublicUrl(fileName)
    // Keep the entry pointing at the freshest rendered copy.
    await supabase.from('plan_history').update({ pdf_url: urlData.publicUrl }).eq('id', row.id)
    return NextResponse.json({ pdf_url: urlData.publicUrl, file_name: fileName })
  } catch (err) {
    console.error('[plan-history pdf] error:', err)
    return NextResponse.json({ error: 'That plan PDF could not be generated just now. Please try again in a moment.' }, { status: 500 })
  }
}
