import FeedbackFormPage from '@/components/FeedbackFormPage'

export const metadata = {
  title: 'Suggest a correction – AISafety.com',
  description:
    "Tell the AISafety.com team about a listing that's wrong or out of date.",
  alternates: { canonical: '/correction' },
}

export default function CorrectionPage() {
  return <FeedbackFormPage kind="correction" />
}
