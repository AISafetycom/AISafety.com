import Button from '@/components/Button'
import Icon from '@/components/Icon'
import styles from './AttachmentChip.module.css'

interface Props {
  /** The attached file's name. */
  name: string
  /** Adds an × that takes the document off what is being written. */
  onRemove?: () => void
}

/** An attached document: a small pill with the file's name. In the chatbot it
 *  shows above the message box while the message is being written and above the
 *  sent message afterwards; on /funding, below "Describe your project". Renders
 *  an <li>, so its parent is a <ul role="list">. */
export default function AttachmentChip({ name, onRemove }: Props) {
  return (
    // data-rr-mask: hidden in session recordings, like the message itself. A
    // file's name is often the visitor's own.
    <li
      className={`${styles.chip} border-plus-fill flex items-center gap-8px padding-left-12px${onRemove ? '' : ' padding-right-12px'}`}
      data-rr-mask=""
    >
      <Icon src="/images/icons/document.svg" className="color-teal-grey-300" />
      <span className={`${styles.name} paragraph-xs`}>{name}</span>
      {onRemove && (
        <Button
          variant="clear"
          size="xs"
          iconSize={12}
          icon="/images/icons/x-small.svg"
          iconPosition="only"
          onClick={onRemove}
          aria-label={`Remove ${name}`}
          tooltip="Remove"
          tooltipPosition="above"
        />
      )}
    </li>
  )
}
