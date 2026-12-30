import FeedbackForm from './FeedbackForm'

// The site's feedback form on a page of its own, so it can be linked to from a
// newsletter, Discord or an email. On the site itself the same form opens as a
// pop-up where the visitor is (FeedbackPopover). It stands alone like /suggest,
// with only the menu's logo (LayoutShell).

export const metadata = {
  title: 'Give feedback – AISafety.com',
  description:
    'Tell the AISafety.com team what you think of the site or newsletters, anonymously if you like.',
  alternates: { canonical: '/feedback' },
}

export default function FeedbackPage() {
  return <FeedbackForm />
}
