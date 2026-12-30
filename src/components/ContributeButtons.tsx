'use client'

import Image from 'next/image'
import Link from 'next/link'
import Icon from '@/components/Icon'
import { trackAirtableView, trackContributeClick } from '@/lib/analytics'
import { isPlainClick, openFeedbackForm } from '@/lib/feedback-form'
import { CORRECTIONS_FORM } from '@/lib/selection-feedback'
import styles from './ContributeButtons.module.css'

// The "Contribute to this page" card needs all three of these. A page with no
// suggestion forms (Jobs, synced from 80,000 Hours) leaves all three out and
// gets the "View data in Airtable" card alone.
type ContributeProps =
  | { suggestEntryUrl: string; suggestCorrectionUrl: string; noun: string }
  | { suggestEntryUrl?: never; suggestCorrectionUrl?: never; noun?: never }

type ContributeButtonsProps = ContributeProps & {
  /** Airtable grid/view URL for the "View data in Airtable" card. */
  airtableUrl?: string
  /** Extra line under "View data in Airtable", e.g. "(includes past events)". */
  airtableNote?: string
  /** Render as the listing pages' right column (desktop only, offset to
      align with the listing grid beside it). */
  sidebar?: boolean
  /** Analytics page name (e.g. 'Events'). When set, every button click
   *  records a contribute_click event under this page. */
  trackingPage?: string
}

// "a" vs "an" for the "Add a …" label.
function article(noun: string) {
  return /^[aeiou]/i.test(noun) ? 'an' : 'a'
}

function ActionRow({
  href,
  icon,
  label,
  onClick,
  opensDialog,
}: {
  href: string
  icon: string
  label: string
  onClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void
  /** It opens a form on the page rather than following href. */
  opensDialog?: boolean
}) {
  // A page of the site's own (the suggestion form) opens in place.
  const external = !href.startsWith('/')
  return (
    <Link
      href={href}
      target={external ? '_blank' : undefined}
      rel={external ? 'noopener noreferrer' : undefined}
      aria-haspopup={opensDialog ? 'dialog' : undefined}
      onClick={onClick}
      className={`flex items-center gap-8px link ${styles.row}`}
    >
      <span className={`bg-teal-850 ${styles.badge}`}>
        <Icon src={icon} size={12} />
      </span>
      <span className="paragraph-xs">{label}</span>
    </Link>
  )
}

function ContributeCard({
  suggestEntryUrl,
  suggestCorrectionUrl,
  noun,
  track,
}: {
  suggestEntryUrl: string
  suggestCorrectionUrl: string
  noun: string
  track: (action: string, label: string, url: string) => void
}) {
  const addLabel = `Add ${article(noun)} ${noun}`
  // The Field map reads its link from a row in Airtable, which a dev server
  // without Airtable access doesn't have ('#'): the corrections form then.
  const correctionUrl =
    suggestCorrectionUrl === '#' ? CORRECTIONS_FORM : suggestCorrectionUrl
  // Only the site-wide corrections form has a form of the site's own.
  const siteForm = correctionUrl.startsWith(CORRECTIONS_FORM)
  return (
    <div className={`border-only ${styles.card}`}>
      <p className="paragraph-xs color-teal-grey-300 padding-bottom-16px">
        Contribute to this page
      </p>

      <div className="flex flex-col gap-8px">
        <ActionRow
          href={suggestEntryUrl}
          icon="/images/icons/plus-small.svg"
          label={addLabel}
          onClick={() => track('add', addLabel, suggestEntryUrl)}
        />
        <ActionRow
          href={correctionUrl}
          icon="/images/icons/pencil-small.svg"
          label="Suggest a correction"
          opensDialog={siteForm}
          onClick={e => {
            track('correction', 'Suggest a correction', correctionUrl)
            // The site's own form opens by the button (FeedbackPopover); a
            // Cmd-click or middle click still opens the Airtable form.
            if (!siteForm || !isPlainClick(e)) return
            e.preventDefault()
            openFeedbackForm({
              kind: 'correction',
              entry: 'contribute',
              trigger: e.currentTarget,
              fallbackHref: correctionUrl,
            })
          }}
        />
      </div>
    </div>
  )
}

export default function ContributeButtons({
  suggestEntryUrl,
  suggestCorrectionUrl,
  noun,
  airtableUrl = '#',
  airtableNote,
  sidebar,
  trackingPage,
}: ContributeButtonsProps) {
  const track = (action: string, label: string, url: string) => {
    if (trackingPage) trackContributeClick(trackingPage, action, label, url)
  }
  const cards = (
    <div className="flex flex-col gap-16px">
      {/* Contribute card */}
      {noun && (
        <ContributeCard
          suggestEntryUrl={suggestEntryUrl}
          suggestCorrectionUrl={suggestCorrectionUrl}
          noun={noun}
          track={track}
        />
      )}

      {/* View data in Airtable card */}
      <a
        href={airtableUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => {
          if (trackingPage) trackAirtableView(trackingPage, airtableUrl)
        }}
        className={`border-only border-hover color-teal-grey-300 hover-white ${styles.airtableCard}`}
      >
        <Image
          src="/images/airtable-vector.svg"
          alt=""
          width={220}
          height={86}
          unoptimized
          className={styles.airtableImg}
        />
        <span className={`bg-teal-800 ${styles.badge} ${styles.airtableArrow}`}>
          <Icon
            src="/images/icons/arrow-up-right-figma.svg"
            size={16}
            className="color-white"
          />
        </span>
        <div className={styles.airtableTextWrap}>
          <p className="paragraph-xs padding-left-16px padding-bottom-12px">
            View data in Airtable
            {airtableNote && (
              <>
                <br />
                {airtableNote}
              </>
            )}
          </p>
        </div>
      </a>
    </div>
  )

  if (!sidebar) return cards

  return (
    <div className={`hide-mobile width-3-col ${styles.sidebar}`}>{cards}</div>
  )
}
