'use client'

import { useEffect, useState } from 'react'
import ImageUpload, { type ImageUploadProps } from '@/components/ImageUpload'

const LOGO = '/images/ai-safety-quest.png'

/** The image upload in each state it can be left in. All of them work: choose
 *  or drop a file on any one. */
export default function ImageUploadDemo({
  variant,
}: Pick<ImageUploadProps, 'variant'>) {
  const [logo, setLogo] = useState<File | null>(null)
  useEffect(() => {
    let live = true
    void fetch(LOGO)
      .then(res => {
        if (!res.ok) throw new Error(`${LOGO}: HTTP ${res.status}`)
        return res.blob()
      })
      .then(blob => {
        if (!live) return
        setLogo(new File([blob], 'ai-safety-quest.png', { type: blob.type }))
      })
    return () => {
      live = false
    }
  }, [])
  return (
    <div className="flex flex-wrap items-start gap-24px">
      <Upload variant={variant} label="Empty" optional />
      <Upload
        key={logo ? 'chosen' : 'loading'}
        variant={variant}
        label="Chosen"
        optional
        start={logo}
      />
      <Upload
        variant={variant}
        label="Error"
        optional
        startError="That type of file won't work here."
      />
      <Upload variant={variant} label="Disabled" optional disabled />
    </div>
  )
}

function Upload({
  start = null,
  startError,
  ...props
}: Omit<ImageUploadProps, 'value' | 'onChange'> & {
  start?: File | null
  startError?: string
}) {
  const [file, setFile] = useState(start)
  const [error, setError] = useState(startError)
  return (
    <ImageUpload
      className="width-4-col"
      {...props}
      error={error}
      value={file}
      onChange={next => {
        setFile(next)
        setError(undefined)
      }}
    />
  )
}
