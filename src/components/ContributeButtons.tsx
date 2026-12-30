'use client'

import Image from 'next/image'
import Link from 'next/link'
import FeedbackFormLink from '@/components/FeedbackFormLink'
import Icon from '@/components/Icon'
import { trackAirtableView, trackContributeClick } from '@/lib/analytics'
import styles from './ContributeButtons.module.css'

// The "Contribute to this page" card needs both of these. A page that takes no
// suggestions (Jobs, synced from 80,000 Hours) leaves them out and
// gets the "View data in Airtable" card alone.
type ContributeProps =
  | { suggestEntryUrl: string; noun: string }
  | { suggestEntryUrl?: never; noun?: never }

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

const ROW_CLASS = `flex items-center gap-8px link ${styles.row}`

function RowContent({ icon, label }: { icon: string; label: string }) {
  return (
    <>
      <span className={`bg-teal-850 ${styles.badge}`}>
        <Icon src={icon} size={12} />
      </span>
      <span className="paragraph-xs">{label}</span>
    </>
  )
}

function ContributeCard({
  suggestEntryUrl,
  noun,
  track,
}: {
  suggestEntryUrl: string
  noun: string
  track: (action: string, label: string, url?: string) => void
}) {
  const addLabel = `Add ${article(noun)} ${noun}`
  const correctionLabel = 'Suggest a correction'
  return (
    <div className={`border-only ${styles.card}`}>
      <p className="paragraph-xs color-teal-grey-300 padding-bottom-16px">
        Contribute to this page
      </p>

      <div className="flex flex-col gap-8px">
        <Link
          href={suggestEntryUrl}
          onClick={() => track('add', addLabel, suggestEntryUrl)}
          className={ROW_CLASS}
        >
          <RowContent icon="/images/icons/plus-small.svg" label={addLabel} />
        </Link>
        <FeedbackFormLink
          kind="correction"
          entry="contribute"
          onClick={() => track('correction', correctionLabel)}
          className={ROW_CLASS}
        >
          <RowContent
            icon="/images/icons/pencil-small.svg"
            label={correctionLabel}
          />
        </FeedbackFormLink>
      </div>
    </div>
  )
}

export default function ContributeButtons({
  suggestEntryUrl,
  noun,
  airtableUrl = '#',
  airtableNote,
  sidebar,
  trackingPage,
}: ContributeButtonsProps) {
  const track = (action: string, label: string, url?: string) => {
    if (trackingPage) trackContributeClick(trackingPage, action, label, url)
  }
  const cards = (
    <div className="flex flex-col gap-16px">
      {/* Contribute card */}
      {noun && (
        <ContributeCard
          suggestEntryUrl={suggestEntryUrl}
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
