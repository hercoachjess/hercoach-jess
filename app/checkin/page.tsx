import CheckinForm from './CheckinForm'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Weekly Check-in, hercoach.jess',
  description: 'Your weekly check-in with Jess.',
}

export default function CheckinPage() {
  return <CheckinForm />
}
