import FeedbackFormPage from '@/components/FeedbackFormPage'

export const metadata = {
  title: 'Give feedback – AISafety.com',
  description:
    'Tell the AISafety.com team what you think of the site or newsletters, anonymously if you like.',
  alternates: { canonical: '/feedback' },
}

export default function FeedbackPage() {
  return <FeedbackFormPage kind="feedback" />
}
