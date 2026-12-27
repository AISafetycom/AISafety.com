'use client'

import { useEffect, useId, useRef, useState, type DragEvent } from 'react'
import Button from '@/components/Button'
import CardLogo from '@/components/CardLogo'
import Field, {
  boxAria,
  boxClass,
  join,
  type FieldProps,
} from '@/components/Field'
import Icon from '@/components/Icon'
import { IMAGE_HELPER, IMAGE_TYPES, imageFileProblem } from '@/lib/image-file'
import styles from './TextField.module.css'

/* An image upload, for a listing's logo in a form. A square as big as the logo
   on a listing's card: drop a file on it, or click it to choose one, and it
   turns into the logo as the card will show it. It takes the same label,
   variant, helper and error as a <TextField>.

     <ImageUpload label="Logo" optional value={logo} onChange={setLogo} />

   Nothing is uploaded here. The form holds the File and sends it with the rest,
   so there is no progress to show. A file of the wrong type, one that's too
   big, or one that won't open is refused with a message under the square, and a
   logo chosen before it stays. */

export type ImageUploadProps = FieldProps & {
  label: string
  value: File | null
  onChange: (file: File | null) => void
  disabled?: boolean
}

/** Whether the browser can show it: a damaged file has the right type too. */
async function opens(file: File): Promise<boolean> {
  const url = URL.createObjectURL(file)
  const opened = await new Promise<boolean>(resolve => {
    const img = new window.Image()
    img.onload = () => resolve(true)
    img.onerror = () => resolve(false)
    img.src = url
  })
  URL.revokeObjectURL(url)
  return opened
}

/** Makes the file input hold what the field shows. A dropped file never went
 *  through it, and a refused one is still in it. */
function hold(input: HTMLInputElement | null, file: File | null) {
  if (!input) return
  const files = new DataTransfer()
  if (file) files.items.add(file)
  input.files = files.files
}

const hasFile = (e: { dataTransfer: DataTransfer | null }) =>
  !!e.dataTransfer?.types.includes('Files')

/** The file as an address an <img> can show. */
function usePreview(file: File | null) {
  const [preview, setPreview] = useState<string | null>(null)
  useEffect(() => {
    const url = file && URL.createObjectURL(file)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional: the address holds the file in memory until it's given back, which only an effect can do
    setPreview(url)
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [file])
  return preview
}

export default function ImageUpload({
  label,
  optional,
  variant,
  helper = IMAGE_HELPER,
  error,
  success,
  notice,
  className,
  value,
  onChange,
  disabled,
}: ImageUploadProps) {
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  // Counts choices, so a slow check on one file can't undo a later choice.
  const choice = useRef(0)
  const [problem, setProblem] = useState('')
  const [dragging, setDragging] = useState(false)
  const preview = usePreview(value)
  const message = problem || error

  useEffect(() => hold(inputRef.current, value), [value])

  // The square is small, and a browser opens a file dropped anywhere else on
  // the page in place of the page, losing what was typed. So nothing happens
  // on a near miss.
  useEffect(() => {
    function refuse(e: globalThis.DragEvent) {
      if (e.defaultPrevented || !e.dataTransfer || !hasFile(e)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'none'
    }
    window.addEventListener('dragover', refuse)
    window.addEventListener('drop', refuse)
    return () => {
      window.removeEventListener('dragover', refuse)
      window.removeEventListener('drop', refuse)
    }
  }, [])

  async function choose(file: File | undefined) {
    const mine = ++choice.current
    if (!file) {
      // The browser's file window was closed without choosing one.
      hold(inputRef.current, value)
      return
    }
    const wrong =
      imageFileProblem(file) ??
      ((await opens(file)) ? '' : "That image won't open.")
    if (mine !== choice.current) return
    setProblem(wrong)
    if (wrong) hold(inputRef.current, value)
    else onChange(file)
  }

  function remove() {
    choice.current++
    setProblem('')
    onChange(null)
    // The button is about to go; the keyboard stays in the field.
    inputRef.current?.focus()
  }

  function onDrag(e: DragEvent) {
    if (disabled || !hasFile(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    setDragging(true)
  }

  return (
    <Field
      {...{ id, label, optional, helper, success, notice, className, disabled }}
      error={message}
    >
      <div
        className={`flex items-center gap-16px ${styles.upload}`}
        onDragEnter={onDrag}
        onDragOver={onDrag}
        onDragLeave={e => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setDragging(false)
          }
        }}
        onDrop={e => {
          if (disabled || !hasFile(e)) return
          e.preventDefault()
          setDragging(false)
          void choose(e.dataTransfer.files[0])
        }}
      >
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept={IMAGE_TYPES.join(',')}
          className={`visually-hidden ${styles.file}`}
          disabled={disabled}
          // Once there's a logo, the Replace button is the one to tab to.
          tabIndex={value ? -1 : undefined}
          onChange={e => void choose(e.target.files?.[0])}
          {...boxAria(id, { error: message, success, notice, helper })}
        />
        <label
          htmlFor={id}
          className={`flex items-center gap-16px cursor-pointer ${styles.picker}`}
        >
          <span
            className={join(
              'flex items-center justify-center',
              // A chosen logo sits on the card's own color.
              boxClass({
                variant: value ? 'teal' : variant,
                error: message,
                success,
              }),
              styles.square,
              !!value && styles.filled,
              dragging && styles.dragging
            )}
          >
            {value ? (
              preview && <CardLogo src={preview} alt="" />
            ) : (
              <Icon
                src="/images/icons/pic.svg"
                className={dragging ? 'color-teal-300' : 'color-teal-grey-300'}
              />
            )}
          </span>
          {!value && (
            <span className="paragraph-small color-teal-grey-300">
              <span className={styles.withMouse}>
                Drop a logo here or <span className="link">choose a file</span>
              </span>
              <span className={`link ${styles.withTouch}`}>Choose a file</span>
            </span>
          )}
        </label>
        {value && (
          <div className={`flex flex-col gap-8px ${styles.chosen}`}>
            {/* data-rr-mask: hidden in session recordings, as in the chatbot. */}
            <p className="paragraph-small" data-rr-mask="">
              {value.name}
            </p>
            <div className="flex gap-8px">
              <Button
                variant={variant ?? 'teal'}
                size="small"
                disabled={disabled}
                onClick={() => inputRef.current?.click()}
              >
                Replace
              </Button>
              <Button
                variant="clear"
                size="small"
                disabled={disabled}
                onClick={remove}
              >
                Remove
              </Button>
            </div>
          </div>
        )}
      </div>
    </Field>
  )
}
