import ChangeListingLoader from './ChangeListingLoader'
import PreviewBanner from './PreviewBanner'
import styles from './PreviewBanner.module.css'

/** The floating pills, side by side in one row at the bottom middle of every
 *  page: "Change a listing" (ChangeListingLoader) first, then the preview
 *  pill (PreviewBanner). Each decides for itself whether it shows, so a
 *  visitor gets an empty row, which shows nothing and takes no clicks. */
export default function SwitchPills() {
  return (
    <div
      className={`flex flex-wrap items-center justify-center gap-8px ${styles.row}`}
    >
      <ChangeListingLoader />
      <PreviewBanner />
    </div>
  )
}
