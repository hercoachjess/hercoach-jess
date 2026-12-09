import { ImageResponse } from 'next/og'
import { OSWALD_BOLD_DATAURI } from '@/lib/pdf/oswald-font'

// Favicon — "h.j" monogram (echoing the hercoach.jess wordmark) in Oswald on
// the midnight background. Generated in code so it always matches the brand.
export const size = { width: 64, height: 64 }
export const contentType = 'image/png'

function oswaldData(): ArrayBuffer {
  const b64 = OSWALD_BOLD_DATAURI.split(',')[1]
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes.buffer
}

export default function Icon() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#080808', color: '#f0ece4', fontFamily: 'Oswald', fontWeight: 700, fontSize: 34, letterSpacing: 1 }}>
        h.j
      </div>
    ),
    { ...size, fonts: [{ name: 'Oswald', data: oswaldData(), weight: 700, style: 'normal' }] },
  )
}
