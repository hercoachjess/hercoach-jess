// Shared, bulletproof client helpers for previewing and downloading PDFs.
//
// Two real-world failure modes these fix:
//  1. Preview opening blank / not at all on iOS Safari — `window.open()` called
//     *after* an `await` is treated as non-user-initiated and blocked. We open
//     the tab synchronously inside the click gesture, then point it at the
//     blob once the fetch resolves, and fall back to a download if the browser
//     blocked the tab anyway.
//  2. "Download" opening in a tab instead of saving — the `download` attribute
//     is ignored for cross-origin URLs (Supabase Storage is a different
//     origin). We always fetch the bytes and save a same-origin blob.
//
// Every failure surfaces a clear, human message (never "Internal server error").

/** Pull the most specific error message possible out of a failed response. */
async function readResponseError(res: Response): Promise<string> {
  try {
    const ct = res.headers.get('content-type') || ''
    if (ct.includes('application/json')) {
      const data = await res.json()
      if (data?.error) return String(data.error)
    } else {
      const text = (await res.text()).trim()
      if (text && text.length < 300) return text
    }
  } catch {
    /* fall through to status-based message */
  }
  if (res.status === 401 || res.status === 403) return 'Your session has expired — please refresh the page and sign in again.'
  if (res.status === 404) return 'That document could not be found. It may have been deleted.'
  if (res.status === 413) return 'The document is too large to generate. Try the no-numbers variant or fewer sections.'
  if (res.status >= 500) return 'The document could not be generated just now. Please try again in a moment.'
  return `The document could not be opened (error ${res.status}).`
}

function triggerDownload(blobUrl: string, filename: string) {
  const a = document.createElement('a')
  a.href = blobUrl
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}

/** A small holding page so a preview tab never shows an alarming blank. */
const LOADING_HTML =
  '<!doctype html><title>Opening…</title><body style="margin:0;background:#080808;color:#8a8a8a;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh"><p>Preparing your document…</p></body>'

/**
 * Preview a generated PDF in a new tab, reliably — including on iOS Safari.
 * `fetcher` performs the request (usually a POST that returns the PDF bytes).
 * Throws an Error with a clear message on failure (caller shows it).
 */
export async function previewPdf(fetcher: () => Promise<Response>, filename: string): Promise<void> {
  // Open the tab NOW, in the user gesture, before any await.
  const win = typeof window !== 'undefined' ? window.open('', '_blank') : null
  if (win) {
    try { win.document.write(LOADING_HTML); win.document.close() } catch { /* cross-origin-safe no-op */ }
  }
  let res: Response
  try {
    res = await fetcher()
  } catch {
    if (win && !win.closed) win.close()
    throw new Error('Could not reach the server. Check your connection and try again.')
  }
  if (!res.ok) {
    const msg = await readResponseError(res)
    if (win && !win.closed) win.close()
    throw new Error(msg)
  }
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  if (win && !win.closed) {
    win.location.href = url
    // Revoke late so the tab has loaded the bytes.
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } else {
    // Popup was blocked — still give them the file via a download.
    triggerDownload(url, filename)
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
}

/**
 * Download a generated PDF with a sensible filename. `fetcher` performs the
 * request. Throws an Error with a clear message on failure.
 */
export async function downloadPdf(fetcher: () => Promise<Response>, filename: string): Promise<void> {
  let res: Response
  try {
    res = await fetcher()
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.')
  }
  if (!res.ok) throw new Error(await readResponseError(res))
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  triggerDownload(url, filename)
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/**
 * Preview an already-stored PDF URL (e.g. a Supabase public URL) in a new tab.
 * Safe to call from a click handler — it is a direct navigation, no await.
 */
export function previewStoredPdf(url: string): void {
  if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener,noreferrer')
}

/**
 * Download an already-stored (cross-origin) PDF URL by fetching the bytes and
 * saving a same-origin blob, so the download actually saves instead of opening.
 */
export async function downloadStoredPdf(url: string, filename: string): Promise<void> {
  let res: Response
  try {
    res = await fetch(url)
  } catch {
    throw new Error('Could not download the file. Check your connection and try again.')
  }
  if (!res.ok) throw new Error('That document link is no longer working. Try regenerating the PDF.')
  const blob = await res.blob()
  const objUrl = URL.createObjectURL(blob)
  triggerDownload(objUrl, filename)
  setTimeout(() => URL.revokeObjectURL(objUrl), 10_000)
}

/** Build a tidy, consistent PDF filename. */
export function pdfFilename(parts: {
  kind: string
  clientName?: string | null
  week?: number | null
  version?: string | null
  variant?: string | null
  date?: string | null
}): string {
  const slug = (s: string) => s.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase()
  const bits = [parts.kind]
  if (parts.clientName) bits.push(slug(parts.clientName))
  if (parts.version) bits.push(slug(parts.version))
  if (parts.week != null) bits.push(`week-${parts.week}`)
  if (parts.variant) bits.push(slug(parts.variant))
  if (parts.date) bits.push(parts.date.slice(0, 10))
  return bits.filter(Boolean).join('-') + '.pdf'
}
