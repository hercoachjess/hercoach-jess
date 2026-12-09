import { ImageResponse } from 'next/og'
import { OSWALD_BOLD_DATAURI } from '@/lib/pdf/oswald-font'

// Apple touch icon — "h.j" monogram on midnight, for iOS home-screen bookmarks.
export const size = { width: 180, height: 180 }
export const contentType = 'image/png'

function oswaldData(): ArrayBuffer {
  const b64 = OSWALD_BOLD_DATAURI.split(',')[1]
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes.buffer
}

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#080808', color: '#f0ece4', fontFamily: 'Oswald', fontWeight: 700, fontSize: 96, letterSpacing: 2 }}>
        h.j
      </div>
    ),
    { ...size, fonts: [{ name: 'Oswald', data: oswaldData(), weight: 700, style: 'normal' }] },
  )
}
