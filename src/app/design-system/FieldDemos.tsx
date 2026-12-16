'use client'

import { useState } from 'react'
import Button from '@/components/Button'
import SearchBar from '@/components/SearchBar'
import TextField from '@/components/TextField'

/** The text field options that need something to happen when they're used: a
 *  search box, tags, and a one-line text area with buttons. */
export default function FieldDemos() {
  const [query, setQuery] = useState('safety')
  const [cities, setCities] = useState(['London, UK', 'Berlin, Germany'])
  return (
    <div className="flex flex-wrap items-start gap-24px">
      <SearchBar
        className="width-4-col"
        placeholder="Search box"
        value={query}
        onChange={setQuery}
      />
      <TextField
        className="width-4-col"
        aria-label="Cities"
        icon="/images/icons/pin.svg"
        placeholder="Tags"
        tags={{
          values: cities,
          onRemove: city => setCities(cities.filter(c => c !== city)),
        }}
        clear={{ label: 'Clear cities', onClick: () => setCities([]) }}
      />
      <TextField
        as="textarea"
        className="width-4-col"
        aria-label="Message"
        placeholder="Text area with buttons"
        actions={
          <Button
            size="fill"
            icon="/images/icons/arrow-up-large.svg"
            iconPosition="only"
            aria-label="Send"
          />
        }
      />
    </div>
  )
}
