import FeedbackFormPage from '@/components/FeedbackFormPage'

export const metadata = {
  title: 'Contact us – AISafety.com',
  description: 'Send a message to the AISafety.com team.',
  alternates: { canonical: '/contact' },
}

export default function ContactPage() {
  return <FeedbackFormPage kind="contact" />
}
