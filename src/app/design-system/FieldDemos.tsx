'use client'

import { useState } from 'react'
import Button from '@/components/Button'
import SearchBar from '@/components/SearchBar'
import TextField from '@/components/TextField'

const CITIES = [
  'Berlin, Germany',
  'London, UK',
  'Paris, France',
  'Tokyo, Japan',
]

/** The text field options that need something to happen when they're used: a
 *  search box, tags picked from a dropdown, and a one-line text area with
 *  buttons. */
export default function FieldDemos() {
  const [query, setQuery] = useState('safety')
  const [city, setCity] = useState('')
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
        placeholder="Dropdown and tags"
        value={city}
        onChange={e => setCity(e.target.value)}
        suggestions={CITIES.filter(c => !cities.includes(c)).map(c => ({
          value: c,
          icon: '/images/icons/pin.svg',
        }))}
        showAllSuggestions
        onSuggestion={c => {
          setCity('')
          setCities([...cities, c])
        }}
        noSuggestions="No city matches."
        tags={{
          values: cities,
          onRemove: city => setCities(cities.filter(c => c !== city)),
        }}
        clear={{
          label: 'Clear cities',
          onClick: () => {
            setCity('')
            setCities([])
          },
        }}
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
