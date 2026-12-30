import FeedbackFormPage from '@/components/FeedbackFormPage'
import { pageFromSlug } from '@/lib/suggest-listing'

export const metadata = {
  title: 'Suggest a correction – AISafety.com',
  description:
    "Tell the AISafety.com team about a listing that's wrong or out of date.",
  alternates: { canonical: '/correction' },
}

export default async function CorrectionPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>
}) {
  // The poster map's QR code says which page it's for, as /suggest's does.
  const { page } = await searchParams
  return <FeedbackFormPage kind="correction" resource={pageFromSlug(page)} />
}
