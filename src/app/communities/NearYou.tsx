'use client'

import { useMemo, useState } from 'react'
import TextField from '@/components/TextField'
import { matchSuggestions } from '@/lib/suggestions'
import { withUtm } from '@/lib/utm'
import type { City } from './near'
import styles from './page.module.css'

const PIN = '/images/icons/pin.svg'

/** MOCK-UP: "Find communities near you" on the Local tab. Picking a city
 *  narrows the cards to that area (the page does that), and offers an email
 *  when a community starts there. The form saves nothing and sends nothing,
 *  and the city list is a stand-in of about 1,700 places. */
export default function NearYou({
  city,
  summary,
  found,
  onPick,
}: {
  city: City | null
  /** What was found near the city, in words. */
  summary: string
  /** Whether any community is near it. */
  found: boolean
  onPick: (city: City | null) => void
}) {
  const [query, setQuery] = useState('')
  const [cities, setCities] = useState<City[] | null>(null)
  const [loadError, setLoadError] = useState('')

  const suggestions = useMemo(
    () => (cities ?? []).map(c => ({ value: c.value, icon: PIN })),
    [cities]
  )

  // The list is only fetched for someone who uses the box.
  function loadCities() {
    if (cities) return
    setLoadError('')
    import('./mock-cities.json')
      .then(list => setCities(list.default))
      .catch(err => {
        console.error('[communities] the city list did not load', err)
        setLoadError("Couldn't load the list of cities. Please try again.")
      })
  }

  function pick(value: string) {
    const picked = cities?.find(c => c.value === value)
    if (!picked) return
    setQuery(value)
    onPick(picked)
  }

  return (
    <div
      className={`border-only margin-bottom-32px padding-top-24px padding-right-24px padding-bottom-24px padding-left-24px flex flex-col gap-24px ${styles.nearYou}`}
    >
      <div>
        <label
          id="near-you-label"
          htmlFor="near-you"
          className="block paragraph-small padding-bottom-16px"
        >
          Find communities near you
        </label>
        <TextField
          id="near-you"
          aria-labelledby="near-you-label"
          icon={PIN}
          placeholder="Type your city"
          maxLength={256}
          value={query}
          onFocus={loadCities}
          onChange={e => {
            setQuery(e.target.value)
            if (city) onPick(null)
          }}
          // Enter takes the top match, for someone who types the whole name.
          // One chosen with the arrow keys is picked after this, and wins.
          onKeyDown={e => {
            if (e.key !== 'Enter' || city) return
            const [top] = matchSuggestions(suggestions, query)
            if (top) pick(top.value)
          }}
          suggestions={suggestions}
          onSuggestion={pick}
          noSuggestions={
            cities ? 'No match. Try the nearest bigger city.' : undefined
          }
          error={loadError}
          clear={{
            label: 'Clear city',
            onClick: () => {
              setQuery('')
              onPick(null)
            },
          }}
        />
      </div>
      {/* Always there, so screen readers hear the result as it lands. */}
      <div role="status" className={city ? undefined : 'visually-hidden'}>
        {city && <p className="paragraph-small">{summary}</p>}
      </div>
      {city && <AlertForm key={city.value} city={city} found={found} />}
    </div>
  )
}

function AlertForm({ city, found }: { city: City; found: boolean }) {
  const [email, setEmail] = useState('')
  const [done, setDone] = useState(false)

  return (
    <div className="flex flex-col gap-16px">
      {done ? (
        <div role="status">
          <p className="paragraph-small color-green-300">
            We&rsquo;ll email you when a community starts near {city.name}.
          </p>
          <p className="paragraph-xs color-teal-grey-300">
            Mock-up only: nothing was saved.
          </p>
        </div>
      ) : (
        <form
          onSubmit={e => {
            e.preventDefault()
            setDone(true)
          }}
        >
          <TextField
            className="width-6-col"
            label={`Get an email when ${found ? 'another one' : 'one'} starts`}
            type="email"
            name="email"
            required
            autoComplete="email"
            placeholder="Your email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            button={{ label: 'Get emails', type: 'submit' }}
          />
        </form>
      )}
      <p className="paragraph-small color-teal-grey-300">
        You can also start one yourself with{' '}
        <a
          href={withUtm(
            'https://www.lesswrong.com/s/eqtiQjbk83JHyttrr',
            'Communities'
          )}
          target="_blank"
          rel="noopener noreferrer"
          className="link"
        >
          Meetup in a Box
        </a>
        , a guide to running meetups.
      </p>
    </div>
  )
}
