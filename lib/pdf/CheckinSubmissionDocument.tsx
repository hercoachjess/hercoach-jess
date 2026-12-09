import {
  Document, Page, Text, View, StyleSheet, Font, Image,
} from '@react-pdf/renderer'
import { POPPINS_SEMIBOLD_DATAURI } from './poppins-font'
import { OSWALD_BOLD_DATAURI } from './oswald-font'
import { HJC_LOGO_DATAURI } from './hjc-logo'
import type { Client, CheckinSubmission, CheckinPayload, BodyMeasurements } from '@/types'

Font.register({ family: 'Poppins', src: POPPINS_SEMIBOLD_DATAURI, fontWeight: 600 })
Font.register({ family: 'Oswald', src: OSWALD_BOLD_DATAURI, fontWeight: 700 })

const C = {
  BLACK: '#080808', OFF_BLACK: '#141414', DARK_GREY: '#262626', MID_GREY: '#888888',
  LIGHT_GREY: '#c8c8c8', RULE_LIGHT: '#dedad4', WARM_WHITE: '#f0ece4', LINEN: '#f5f2ed',
  ROW_A: '#faf8f5', ACCENT: '#3a3530', TEXT_DARK: '#333333', ACCENT_GOLD: '#a9793f',
}

const s = StyleSheet.create({
  page: { backgroundColor: '#ffffff', color: C.OFF_BLACK, fontFamily: 'Helvetica', paddingTop: 170, paddingBottom: 56, paddingHorizontal: 50, fontSize: 10 },
  headerBar: { position: 'absolute', top: 0, left: 0, right: 0, height: 154, backgroundColor: C.BLACK, paddingHorizontal: 50, paddingTop: 30 },
  wordmark: { fontFamily: 'Oswald', fontWeight: 700, fontSize: 30, color: C.WARM_WHITE, letterSpacing: 0.5 },
  tagline: { fontFamily: 'Oswald', fontWeight: 700, fontSize: 7, color: '#8a8a8a', marginTop: 6, letterSpacing: 2.5 },
  taglineRule: { borderBottomWidth: 0.4, borderBottomColor: C.ACCENT, width: 220, marginTop: 4 },
  hjcLogo: { position: 'absolute', right: 48, top: 30, width: 94, height: 94 },
  footerBar: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 36, backgroundColor: C.OFF_BLACK, paddingHorizontal: 50, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  footerL: { fontFamily: 'Oswald', fontWeight: 700, fontSize: 6.5, color: C.MID_GREY, letterSpacing: 1 },
  footerR: { fontFamily: 'Helvetica-Bold', fontSize: 7, color: C.LIGHT_GREY },

  titleWrap: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', paddingBottom: 8, borderBottomWidth: 0.5, borderBottomColor: C.RULE_LIGHT, marginBottom: 16 },
  eyebrow: { fontSize: 7, color: C.MID_GREY, letterSpacing: 1.5, marginBottom: 3, textTransform: 'uppercase' },
  title: { fontFamily: 'Poppins', fontWeight: 600, fontSize: 20, color: C.BLACK },
  titleR: { fontFamily: 'Helvetica-Oblique', fontSize: 9, color: C.MID_GREY, paddingBottom: 3 },

  sectionLbl: { fontFamily: 'Helvetica-Bold', fontSize: 8, color: C.ACCENT_GOLD, letterSpacing: 1, marginTop: 12, marginBottom: 6 },
  row: { flexDirection: 'row', paddingVertical: 4, borderTopWidth: 0.4, borderTopColor: '#efece6', alignItems: 'flex-start' },
  rowLabel: { width: 150, fontFamily: 'Helvetica-Bold', fontSize: 9, color: C.MID_GREY },
  rowValue: { flex: 1, fontSize: 10, color: C.OFF_BLACK, lineHeight: 1.4 },
})

function HeaderBar() {
  return (
    <View fixed style={s.headerBar}>
      <Text style={s.wordmark}>hercoach.jess</Text>
      <Text style={s.tagline}>L E S S   R E S T R I C T I O N .   M O R E   Y O U .</Text>
      <View style={s.taglineRule} />
      <Image src={HJC_LOGO_DATAURI} style={s.hjcLogo} />
    </View>
  )
}
function FooterBar() {
  return (
    <View fixed style={s.footerBar}>
      <Text style={s.footerL}>hercoach.jess  ·  check-in record  ·  personalised &amp; confidential, not for redistribution</Text>
      <Text style={s.footerR} render={({ pageNumber }) => `Page ${pageNumber}`} />
    </View>
  )
}

const SECTIONS: { title: string; fields: { key: keyof CheckinPayload; label: string }[] }[] = [
  { title: 'BODY', fields: [
    { key: 'weight_kg', label: 'Weight (kg)' }, { key: 'clothes_fit', label: 'Clothes fit' }, { key: 'body_feel', label: 'Body feel' },
  ]},
  { title: 'NUTRITION', fields: [
    { key: 'nutrition_adherence', label: 'Adherence' }, { key: 'hunger', label: 'Hunger' }, { key: 'cravings', label: 'Cravings' },
    { key: 'meals_feel', label: 'How meals felt' }, { key: 'threw_off', label: 'What threw them off' },
  ]},
  { title: 'TRAINING & MOVEMENT', fields: [
    { key: 'training_sessions', label: 'Sessions' }, { key: 'training_feel', label: 'How it felt' }, { key: 'training_intensity', label: 'Intensity' },
    { key: 'prs', label: 'PBs / improvements' }, { key: 'discomfort', label: 'Discomfort / pain' }, { key: 'daily_steps', label: 'Daily steps' },
  ]},
  { title: 'RECOVERY & WELLBEING', fields: [
    { key: 'sleep_quality', label: 'Sleep' }, { key: 'stress_level', label: 'Stress' }, { key: 'energy', label: 'Energy' },
    { key: 'water_intake', label: 'Water' }, { key: 'mood', label: 'Mood' },
  ]},
  { title: 'ROUTINE', fields: [
    { key: 'routine_changed', label: 'Routine changed?' }, { key: 'routine_change_notes', label: 'What changed' },
  ]},
  { title: 'WINS, STRUGGLES & NOTES', fields: [
    { key: 'biggest_win', label: 'Biggest win' }, { key: 'hardest_part', label: 'Hardest part' },
    { key: 'extra_notes', label: 'Extra notes' }, { key: 'questions_for_jess', label: 'Questions for Jess' },
  ]},
]

const MEASUREMENTS: { key: keyof BodyMeasurements; label: string }[] = [
  { key: 'waist_cm', label: 'Waist (cm)' }, { key: 'hips_cm', label: 'Hips (cm)' }, { key: 'chest_cm', label: 'Chest (cm)' },
  { key: 'thigh_cm', label: 'Thigh (cm)' }, { key: 'arm_cm', label: 'Arm (cm)' },
]

function has(v: unknown): boolean { return v != null && String(v).trim() !== '' }

export default function CheckinSubmissionDocument({ client, checkin }: { client: Client; checkin: CheckinSubmission }) {
  const date = new Date(checkin.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  const p = checkin.payload
  const m = checkin.body_measurements ?? {}
  const measured = MEASUREMENTS.filter((f) => has(m[f.key]))

  return (
    <Document title={`${client.full_name} — Check-in, Week ${checkin.week_number ?? ''}`} author="hercoach.jess, Registered Dietitian (HCPC)">
      <Page size="A4" style={s.page}>
        <HeaderBar />
        <FooterBar />

        <View style={s.titleWrap}>
          <View>
            <Text style={s.eyebrow}>Check-in record · {client.full_name}</Text>
            <Text style={s.title}>Week {checkin.week_number ?? '—'}</Text>
          </View>
          <Text style={s.titleR}>{date}</Text>
        </View>

        {SECTIONS.map((section) => {
          const rows = section.fields.filter((f) => has(p[f.key]))
          if (rows.length === 0) return null
          return (
            <View key={section.title} wrap={false}>
              <Text style={s.sectionLbl}>{section.title}</Text>
              {rows.map((f, i) => (
                <View key={f.key} style={[s.row, i === 0 ? { borderTopWidth: 0 } : {}]}>
                  <Text style={s.rowLabel}>{f.label}</Text>
                  <Text style={s.rowValue}>{String(p[f.key])}</Text>
                </View>
              ))}
            </View>
          )
        })}

        {measured.length > 0 && (
          <View wrap={false}>
            <Text style={s.sectionLbl}>BODY MEASUREMENTS</Text>
            {measured.map((f, i) => (
              <View key={f.key} style={[s.row, i === 0 ? { borderTopWidth: 0 } : {}]}>
                <Text style={s.rowLabel}>{f.label}</Text>
                <Text style={s.rowValue}>{String(m[f.key])}</Text>
              </View>
            ))}
          </View>
        )}
      </Page>
    </Document>
  )
}
