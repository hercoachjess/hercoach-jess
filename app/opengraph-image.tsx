import { ImageResponse } from 'next/og'
import { OSWALD_BOLD_DATAURI } from '@/lib/pdf/oswald-font'

// Social preview card — "hercoach.jess" wordmark + tagline on midnight.
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'
export const alt = 'hercoach.jess — Registered Dietitian & Online Coach'

function oswaldData(): ArrayBuffer {
  const b64 = OSWALD_BOLD_DATAURI.split(',')[1]
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes.buffer
}

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#080808' }}>
        <div style={{ color: '#f0ece4', fontFamily: 'Oswald', fontWeight: 700, fontSize: 140, letterSpacing: 2 }}>hercoach.jess</div>
        <div style={{ color: '#8a8a8a', fontFamily: 'Oswald', fontWeight: 600, fontSize: 30, letterSpacing: 10, marginTop: 24 }}>LESS RESTRICTION. MORE YOU.</div>
        <div style={{ color: '#8a8a8a', fontFamily: 'Oswald', fontWeight: 600, fontSize: 22, letterSpacing: 6, marginTop: 40 }}>REGISTERED DIETITIAN · HCPC REGISTERED</div>
      </div>
    ),
    { ...size, fonts: [{ name: 'Oswald', data: oswaldData(), weight: 700, style: 'normal' }] },
  )
}
