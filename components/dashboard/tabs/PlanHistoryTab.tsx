'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Card, { CardBody, CardHeader } from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import Modal from '@/components/ui/Modal'
import PdfExportModal from '@/components/dashboard/PdfExportModal'
import { buildDefaultCustomisation, type PdfCustomisation } from '@/lib/pdf/plan-content'
import { previewPdf, downloadPdf, previewStoredPdf, downloadStoredPdf, pdfFilename } from '@/lib/pdf-client'
import { formatDate, nextVersionNumber } from '@/lib/utils'
import { createClient } from '@/lib/supabase/client'
import type { Client, MealPlan, TrainingPlan, PlanHistory } from '@/types'

interface Props {
  clientId: string
  client?: Client
  planHistory: PlanHistory[]
  currentMealPlan: MealPlan | null
  currentTrainingPlan: TrainingPlan | null
}

export default function PlanHistoryTab({
  clientId,
  client,
  planHistory,
  currentMealPlan,
  currentTrainingPlan,
}: Props) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [changeNote, setChangeNote] = useState('')
  // Default to OFF, client copies shouldn't show macros unless Jess
  // explicitly toggles to "With numbers" for her own reference.
  const [includeNumbers, setIncludeNumbers] = useState(false)
  const [saveModalOpen, setSaveModalOpen] = useState(false)
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null)
  const [error, setError] = useState('')

  // Full-plan export (review + preview) — separate from Save-to-history.
  const [exportModalOpen, setExportModalOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [previewing, setPreviewing] = useState(false)

  async function runFullExport(customisation: PdfCustomisation, preview: boolean) {
    if (preview) setPreviewing(true); else setExporting(true)
    setError('')
    const mealForPdf = currentMealPlan
      ? { ...currentMealPlan, targets: customisation.macroOverride ?? currentMealPlan.targets }
      : null
    const fetcher = () => fetch('/api/pdf/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientId,
        mealPlan: mealForPdf,
        trainingPlan: currentTrainingPlan,
        version: 'current',
        includeNumbers: false,
        scope: 'full',
        mode: 'inline',
        customisation,
      }),
    })
    const filename = pdfFilename({ kind: 'plan', clientName: client?.full_name, version: 'current', variant: 'full' })
    try {
      if (preview) await previewPdf(fetcher, filename)
      else { await downloadPdf(fetcher, filename); setExportModalOpen(false) }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Export failed.')
    } finally {
      if (preview) setPreviewing(false); else setExporting(false)
    }
  }

  async function saveToHistory() {
    setSaving(true)
    setError('')

    try {
      const versions = planHistory.map((p) => p.version)
      const newVersion = nextVersionNumber(versions)

      // Generate PDF
      const pdfRes = await fetch('/api/pdf/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId,
          mealPlan: currentMealPlan,
          trainingPlan: currentTrainingPlan,
          version: newVersion,
          includeNumbers,
        }),
      })
      if (!pdfRes.ok) {
        const j = await pdfRes.json().catch(() => ({}))
        throw new Error(j.error || 'Could not generate the plan PDF.')
      }
      const pdfData = await pdfRes.json()
      const pdfUrl = pdfData.pdf_url ?? null

      const supabase = createClient()

      // Mark all existing as not current
      const { error: e1 } = await supabase
        .from('plan_history')
        .update({ is_current: false })
        .eq('client_id', clientId)
      if (e1) throw new Error(e1.message)

      // Insert new history entry
      const variantTag = includeNumbers ? '[with numbers] ' : '[no numbers] '
      const { error: e2 } = await supabase.from('plan_history').insert({
        client_id: clientId,
        version: newVersion,
        note: variantTag + (changeNote || `Plan saved ${new Date().toLocaleDateString('en-GB')}`),
        meal_plan_snapshot: currentMealPlan,
        training_plan_snapshot: currentTrainingPlan,
        pdf_url: pdfUrl,
        is_current: true,
      })
      if (e2) throw new Error(e2.message)

      // Update meal plan status
      if (currentMealPlan?.id) {
        const { error: e3 } = await supabase
          .from('meal_plans')
          .update({ status: 'saved', updated_at: new Date().toISOString() })
          .eq('id', currentMealPlan.id)
        if (e3) throw new Error(e3.message)
      }

      // Update training plan status
      if (currentTrainingPlan?.id) {
        const { error: e4 } = await supabase
          .from('training_plans')
          .update({ status: 'saved', updated_at: new Date().toISOString() })
          .eq('id', currentTrainingPlan.id)
        if (e4) throw new Error(e4.message)
      }

      setSaveModalOpen(false)
      setChangeNote('')
      router.refresh()
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to save.')
    } finally {
      setSaving(false)
    }
  }

  async function deletePlan(id: string) {
    const supabase = createClient()
    await supabase.from('plan_history').delete().eq('id', id)
    setDeleteConfirmId(null)
    router.refresh()
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Explainer */}
      <div className="px-5 py-4 bg-[rgba(255,255,255,0.02)] border border-[rgba(255,255,255,0.24)] rounded-sm">
        <p className="text-sm text-[#b8b4ac] leading-relaxed">
          When you save a plan, both the meal plan and training plan are combined into a branded PDF saved here with a new version number. The previous plan automatically becomes &lsquo;previous&rsquo;, nothing is lost.
        </p>
      </div>

      {/* Actions */}
      <div className="flex gap-3 flex-wrap">
        <Button onClick={() => setSaveModalOpen(true)} disabled={!currentMealPlan && !currentTrainingPlan}>
          Save &amp; add to plan history
        </Button>
        <Button
          variant="outline"
          onClick={() => { setError(''); setExportModalOpen(true) }}
          disabled={!currentMealPlan && !currentTrainingPlan}
        >
          Preview / export full plan
        </Button>
      </div>
      {error && !saveModalOpen && (
        <p className="text-sm text-[#b06060]">{error}</p>
      )}

      {/* History list */}
      {planHistory.length === 0 ? (
        <div className="text-center py-16 text-[#b8b4ac] text-sm">
          No saved plans yet.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {planHistory.map((entry) => {
            const noNumbers = entry.note.startsWith('[no numbers]')
            const cleanNote = entry.note.replace(/^\[(with|no) numbers\] /, '')
            return (
            <Card key={entry.id}>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-medium text-[#f0ece4]">{entry.version}</span>
                    {entry.is_current && <Badge variant="saved">Current</Badge>}
                    {entry.meal_plan_snapshot && <Badge variant="default">Meal plan</Badge>}
                    {entry.training_plan_snapshot && <Badge variant="default">Training</Badge>}
                    <Badge variant="default">{noNumbers ? 'No numbers' : 'With numbers'}</Badge>
                  </div>
                  <span className="text-xs text-[#b8b4ac]">{formatDate(entry.created_at)}</span>
                </div>
              </CardHeader>
              <CardBody className="flex items-center justify-between">
                <p className="text-sm text-[#e0d8cc]">{cleanNote}</p>
                <div className="flex gap-2">
                  {entry.pdf_url && (
                    <>
                      <Button size="sm" variant="outline" onClick={() => previewStoredPdf(entry.pdf_url!)}>View PDF</Button>
                      <DownloadStoredButton url={entry.pdf_url} filename={pdfFilename({ kind: 'plan', clientName: client?.full_name, version: entry.version, variant: noNumbers ? 'no-numbers' : 'with-numbers', date: entry.created_at })} />
                      <CopyPdfLinkButton url={entry.pdf_url} />
                      <SendToClientButton url={entry.pdf_url} client={client} version={entry.version} />
                    </>
                  )}
                  {!entry.is_current && (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => setDeleteConfirmId(entry.id)}
                    >
                      Delete
                    </Button>
                  )}
                </div>
              </CardBody>
            </Card>
            )
          })}
        </div>
      )}

      {error && <p className="text-sm text-[#b06060]">{error}</p>}

      {/* Save to history modal */}
      <Modal
        open={saveModalOpen}
        onClose={() => setSaveModalOpen(false)}
        title="Save plan to history"
        footer={
          <>
            <Button variant="ghost" onClick={() => setSaveModalOpen(false)}>Cancel</Button>
            <Button onClick={saveToHistory} loading={saving}>Save &amp; generate PDF</Button>
          </>
        }
      >
        <div className="flex flex-col gap-5">
          <p className="text-sm text-[#e0d8cc] leading-relaxed">
            This will snapshot the current meal plan and training plan, generate a combined PDF, and save it as a new version.
          </p>

          {/* PDF variant toggle */}
          <div>
            <label className="text-xs text-[#b8b4ac] tracking-widest uppercase block mb-2.5">
              PDF variant
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIncludeNumbers(true)}
                className={`px-4 py-3 border rounded-sm text-left transition-colors ${
                  includeNumbers
                    ? 'border-[rgba(255,255,255,0.3)] bg-[rgba(255,255,255,0.08)]'
                    : 'border-[rgba(255,255,255,0.24)] hover:border-[rgba(255,255,255,0.24)]'
                }`}
              >
                <p className={`text-sm font-medium mb-0.5 ${includeNumbers ? 'text-[#f0ece4]' : 'text-[#e0d8cc]'}`}>
                  With macros (coach copy)
                </p>
                <p className="text-xs text-[#b8b4ac] leading-relaxed">
                  Per-food and per-meal kcal / protein / fat / carbs visible. For your own reference.
                </p>
              </button>
              <button
                type="button"
                onClick={() => setIncludeNumbers(false)}
                className={`px-4 py-3 border rounded-sm text-left transition-colors ${
                  !includeNumbers
                    ? 'border-[rgba(255,255,255,0.3)] bg-[rgba(255,255,255,0.08)]'
                    : 'border-[rgba(255,255,255,0.24)] hover:border-[rgba(255,255,255,0.24)]'
                }`}
              >
                <p className={`text-sm font-medium mb-0.5 ${!includeNumbers ? 'text-[#f0ece4]' : 'text-[#e0d8cc]'}`}>
                  Without macros (client copy)
                </p>
                <p className="text-xs text-[#b8b4ac] leading-relaxed">
                  Foods, quantities and brand suggestions only. No kcal or protein numbers, the version you share.
                </p>
              </button>
            </div>
          </div>

          <div>
            <label className="text-xs text-[#b8b4ac] tracking-widest uppercase block mb-1.5">
              Change note (optional)
            </label>
            <input
              className="input-underline text-sm"
              placeholder="e.g. Updated protein targets and added leg day"
              value={changeNote}
              onChange={(e) => setChangeNote(e.target.value)}
            />
          </div>
        </div>
      </Modal>

      {/* Delete confirm modal */}
      <Modal
        open={!!deleteConfirmId}
        onClose={() => setDeleteConfirmId(null)}
        title="Delete plan version"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteConfirmId(null)}>Cancel</Button>
            <Button variant="danger" onClick={() => deleteConfirmId && deletePlan(deleteConfirmId)}>
              Delete permanently
            </Button>
          </>
        }
      >
        <p className="text-sm text-[#e0d8cc]">
          This will permanently delete this plan version and its PDF. This cannot be undone.
        </p>
      </Modal>

      {/* Full-plan review + export (toggle every section, reorder, preview). */}
      <PdfExportModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        scope="full"
        defaults={buildDefaultCustomisation({
          scope: 'full',
          isTrainingOnly: false,
          includeNumbers: false,
          proteinTargetG: currentMealPlan?.targets?.protein_g ?? client?.protein_target_g ?? null,
          fatTargetG: currentMealPlan?.targets?.fat_g ?? client?.fat_target_g ?? null,
          carbsTargetG: currentMealPlan?.targets?.carbs_g ?? client?.carbs_target_g ?? null,
          kcalTarget: currentMealPlan?.targets?.kcal ?? client?.primary_goal_kcal ?? null,
        })}
        hasWeeklyProgression={
          !!currentTrainingPlan &&
          (currentTrainingPlan.programme_length_weeks ?? 1) > 1 &&
          (currentTrainingPlan.weekly_progression?.length ?? 0) > 0
        }
        hasFoodFacts={(currentMealPlan?.food_facts?.length ?? 0) > 0}
        storageKey={`pdf-preset:${clientId}:full`}
        onGenerate={(c) => runFullExport(c, false)}
        onPreview={(c) => runFullExport(c, true)}
        generating={exporting}
        previewing={previewing}
        error={error}
      />
    </div>
  )
}

// Download a stored (cross-origin) PDF by fetching the bytes — the `download`
// attribute is ignored cross-origin, so a plain <a download> would just open it.
function DownloadStoredButton({ url, filename }: { url: string; filename: string }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function handle() {
    setBusy(true); setErr('')
    try { await downloadStoredPdf(url, filename) }
    catch (e: unknown) { setErr(e instanceof Error ? e.message : 'Download failed.') }
    finally { setBusy(false) }
  }
  return (
    <>
      <Button size="sm" variant="ghost" loading={busy} onClick={handle}>Download</Button>
      {err && <span className="text-xs text-[#b06060] self-center">{err}</span>}
    </>
  )
}

// Inline copy-PDF-link button, used in the plan history list
function CopyPdfLinkButton({ url }: { url: string }) {
  const [copied, setCopied] = useState(false)
  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = url; document.body.appendChild(ta); ta.select()
      document.execCommand('copy'); document.body.removeChild(ta)
      setCopied(true); setTimeout(() => setCopied(false), 1800)
    }
  }
  return (
    <Button size="sm" variant="ghost" onClick={handleCopy}>
      {copied ? '✓ Copied' : 'Copy link'}
    </Button>
  )
}

// Share menu, uses native Web Share when available (mobile), otherwise
// shows a dropdown of WhatsApp / email / SMS / copy-message-text fallbacks
// pre-populated with a templated coach-to-client message.
function SendToClientButton({ url, client, version }: { url: string; client?: Client; version: string }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const firstName = client?.full_name?.split(' ')[0] || 'there'
  const message = `Hi ${firstName}, your ${version} plan is ready. Have a read through and let me know what you think. Any questions just shout., Jess

${url}`

  async function tryNativeShare(): Promise<boolean> {
    // Web Share API on mobile (Safari, Chrome) opens the OS share sheet.
    if (typeof navigator !== 'undefined' && 'share' in navigator) {
      try {
        await navigator.share({ title: `Your ${version} plan`, text: message, url })
        return true
      } catch {
        return false
      }
    }
    return false
  }

  async function handleClick() {
    const shared = await tryNativeShare()
    if (!shared) setMenuOpen((o) => !o)
  }

  const enc = encodeURIComponent
  const phoneRaw = (client?.phone || '').replace(/[^0-9+]/g, '')
  const whatsappUrl = phoneRaw
    ? `https://wa.me/${phoneRaw.replace(/^\+/, '')}?text=${enc(message)}`
    : `https://wa.me/?text=${enc(message)}`
  const smsUrl = phoneRaw ? `sms:${phoneRaw}?body=${enc(message)}` : `sms:?body=${enc(message)}`
  const mailUrl = `mailto:${client?.email || ''}?subject=${enc(`Your ${version} plan from Jess`)}&body=${enc(message)}`

  return (
    <div className="relative inline-block">
      <Button size="sm" onClick={handleClick}>Send to client</Button>
      {menuOpen && (
        <div className="absolute right-0 top-full mt-1 z-20 min-w-[200px] bg-[#141414] border border-[rgba(255,255,255,0.24)] rounded-sm shadow-lg flex flex-col py-1">
          <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" onClick={() => setMenuOpen(false)} className="px-4 py-2 text-xs tracking-widest uppercase text-[#e0d8cc] hover:bg-[rgba(255,255,255,0.06)] transition-colors">WhatsApp</a>
          <a href={mailUrl} onClick={() => setMenuOpen(false)} className="px-4 py-2 text-xs tracking-widest uppercase text-[#e0d8cc] hover:bg-[rgba(255,255,255,0.06)] transition-colors">Email</a>
          <a href={smsUrl} onClick={() => setMenuOpen(false)} className="px-4 py-2 text-xs tracking-widest uppercase text-[#e0d8cc] hover:bg-[rgba(255,255,255,0.06)] transition-colors">SMS</a>
          <button onClick={async () => { await navigator.clipboard.writeText(message); setMenuOpen(false) }} className="text-left px-4 py-2 text-xs tracking-widest uppercase text-[#e0d8cc] hover:bg-[rgba(255,255,255,0.06)] transition-colors">
            Copy full message
          </button>
        </div>
      )}
    </div>
  )
}
