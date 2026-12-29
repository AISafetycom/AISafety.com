import { notFound, redirect } from 'next/navigation'
import { requireAccess } from '@/lib/admin/auth'
import { itemFrom } from '@/lib/admin/queue'
import styles from '../../../../admin.module.css'

// Where "Open in Queue" in the team's email about a message from the site
// goes: the Queue item the message became, or a line saying there is none
// (most "Contact us" messages and feedback never need one).

export const dynamic = 'force-dynamic'

const AIRTABLE_BASE = `https://airtable.com/${process.env.AIRTABLE_BASE_ID}`

export default async function QueueFromPage({
  params,
}: {
  params: Promise<{ table: string; record: string }>
}) {
  await requireAccess('queue')
  const { table, record } = await params
  const found = await itemFrom(table, record)
  if (!found) notFound()
  if (found.item) redirect(`/admin/queue#${found.item}`)
  return (
    <div className={styles.consoleWrap}>
      <div className={styles.pageHeading}>
        <h1 className={styles.pageTitle}>
          Nothing in the Queue for this message{found.fresh ? ' yet' : ''}
        </h1>
      </div>
      <a className="underline" href={`${AIRTABLE_BASE}/${table}/${record}`}>
        Open in Airtable
      </a>
    </div>
  )
}
