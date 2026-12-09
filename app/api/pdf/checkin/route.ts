import { NextRequest, NextResponse } from 'next/server'
import { createElement } from 'react'
import { createAdminClient } from '@/lib/supabase/admin'
import { requireCoach } from '@/lib/supabase/require-coach'
import CheckinSubmissionDocument from '@/lib/pdf/CheckinSubmissionDocument'
import type { Client, CheckinSubmission } from '@/types'

export const maxDuration = 60

export async function POST(request: NextRequest) {
  const unauthorized = await requireCoach()
  if (unauthorized) return unauthorized
  try {
    const { clientId, checkinId }: { clientId: string; checkinId: string } = await request.json()
    if (!clientId || !checkinId) {
      return NextResponse.json({ error: 'Missing the client or check-in reference for this document.' }, { status: 400 })
    }

    const supabase = createAdminClient()
    const [{ data: client, error: cErr }, { data: checkin, error: kErr }] = await Promise.all([
      supabase.from('clients').select('*').eq('id', clientId).single(),
      supabase.from('checkin_submissions').select('*').eq('id', checkinId).single(),
    ])
    if (cErr || !client) return NextResponse.json({ error: 'That client could not be found.' }, { status: 404 })
    if (kErr || !checkin) return NextResponse.json({ error: 'That check-in could not be found. It may have been deleted.' }, { status: 404 })

    const typedCheckin = checkin as CheckinSubmission
    const { renderToBuffer } = await import('@react-pdf/renderer')
    const doc = createElement(CheckinSubmissionDocument, { client: client as Client, checkin: typedCheckin })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pdfBuffer = await renderToBuffer(doc as any)

    const safe = (client.full_name as string).replace(/[^a-z0-9]+/gi, '-').toLowerCase()
    const datePart = typedCheckin.created_at.slice(0, 10)
    const filename = `checkin-${safe}-week-${typedCheckin.week_number ?? 'x'}-${datePart}.pdf`
    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (err) {
    console.error('[checkin pdf] error:', err)
    return NextResponse.json({ error: 'The check-in PDF could not be generated just now. Please try again in a moment.' }, { status: 500 })
  }
}
