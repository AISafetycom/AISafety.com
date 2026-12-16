'use client'

import { useState } from 'react'
import Tag from '@/components/Tag'
import { TAG_COLORS, type TagColor } from '@/lib/tag-colors'

/* <Tag> in every color, with each icon position, for the /design-system page.
   A client component because the × removes its tag (reload to bring it back). */
export default function TagDemo() {
  const [removed, setRemoved] = useState<TagColor[]>([])
  return (
    <div className="flex flex-col gap-16px">
      {TAG_COLORS.map(color => {
        const label = `${color[0].toUpperCase()}${color.slice(1)} tag`
        return (
          <div key={color} className="flex flex-wrap items-center gap-24px">
            <Tag color={color}>{label}</Tag>
            <Tag color={color} iconPosition="left">
              {label}
            </Tag>
            {!removed.includes(color) && (
              <Tag
                color={color}
                iconPosition="right"
                onRemove={() => setRemoved([...removed, color])}
              >
                {label}
              </Tag>
            )}
          </div>
        )
      })}
      <div className="flex flex-wrap items-center gap-24px">
        <Tag
          color="teal"
          iconPosition="left"
          icon="/images/icons/pin-small.svg"
        >
          Another icon
        </Tag>
        <Tag color="teal" iconPosition="right" onRemove={() => {}} disabled>
          Disabled
        </Tag>
      </div>
    </div>
  )
}
