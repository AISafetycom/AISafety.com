import { pageFromSlug } from '@/lib/suggest-listing'
import SuggestForm from './SuggestForm'

// The form for suggesting a listing on any of the resource pages. It stands
// alone, with no menu or footer (LayoutShell), so there's nothing on it but the
// logo and the form (Melissa, 15 December 2026).

export const metadata = {
  title: 'Suggest a listing – AISafety.com',
  description:
    'Suggest an event, training program, organization, community, funder, or other resource for AISafety.com.',
  alternates: { canonical: '/suggest' },
}

export default async function SuggestPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>
}) {
  // A resource page's own button says which page it's for.
  const { page } = await searchParams
  return <SuggestForm initialPage={pageFromSlug(page)} />
}
