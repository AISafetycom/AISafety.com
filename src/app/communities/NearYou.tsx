'use client'

import { useRef, useState } from 'react'
import TextField from '@/components/TextField'
import { withUtm } from '@/lib/utm'
import type { City } from './near'
import styles from './page.module.css'

const PIN = '/images/icons/pin.svg'

/** MOCK-UP: "Find communities near you" on the Local tab. Picking a city
 *  narrows the cards to that area (the page does that), and offers an email
 *  when a community starts there. The form saves nothing and sends nothing. */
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
  // The places that match what's typed, and what that was: until the answer
  // for the latest letters is in, the box can't say there's no match.
  const [places, setPlaces] = useState<City[]>([])
  const [answered, setAnswered] = useState('')
  const [searchError, setSearchError] = useState('')
  const latest = useRef('')
  // What was typed when Enter came before the answer for it did.
  const enteredEarly = useRef('')
  // Whether the arrow keys have moved through the list since the last letter.
  const arrowed = useRef(false)

  async function search(typed: string) {
    latest.current = typed
    setSearchError('')
    if (!typed.trim()) return
    try {
      const res = await fetch(`/api/places?q=${encodeURIComponent(typed)}`)
      if (!res.ok) throw new Error(`/api/places answered ${res.status}`)
      const found = (await res.json()) as City[]
      // An answer to earlier letters can come in late.
      if (latest.current !== typed) return
      // Typed in full ("Wellsford, New Zealand"), it's picked already.
      const whole = found.find(
        p => p.value.toLowerCase() === typed.trim().toLowerCase()
      )
      if (whole) return choose(whole)
      if (enteredEarly.current === typed && found[0]) return choose(found[0])
      setPlaces(found)
      setAnswered(typed)
    } catch (err) {
      console.error('[communities] the city search failed', err)
      if (latest.current === typed)
        setSearchError("Couldn't look up that city. Please try again.")
    }
  }

  function choose(place: City) {
    // Any answer still on its way is for letters no longer in the box.
    latest.current = ''
    enteredEarly.current = ''
    // Closes the dropdown, also when the choice was made before it opened.
    setPlaces([])
    setQuery(place.value)
    onPick(place)
  }

  function clear() {
    latest.current = ''
    enteredEarly.current = ''
    setSearchError('')
    setQuery('')
    onPick(null)
  }

  return (
    <div
      className={`border-only width-9-col margin-bottom-32px padding-top-24px padding-right-24px padding-bottom-24px padding-left-24px flex flex-col gap-24px ${styles.nearYou}`}
    >
      <div>
        <label
          id="near-you-label"
          htmlFor="near-you"
          className="paragraph-small padding-bottom-16px"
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
          onChange={e => {
            setQuery(e.target.value)
            enteredEarly.current = ''
            arrowed.current = false
            void search(e.target.value)
            if (city) onPick(null)
          }}
          onKeyDown={e => {
            if (e.key === 'Escape' && query) {
              // Clears the box, as in the site's search boxes.
              e.preventDefault()
              clear()
              return
            }
            if (e.key.startsWith('Arrow')) arrowed.current = true
            // The list is still the one for fewer letters, so Enter waits for
            // the right one, unless a row was chosen on purpose.
            if (e.key === 'Enter' && answered !== query && !arrowed.current) {
              e.preventDefault()
              enteredEarly.current = query
            }
          }}
          suggestions={places.map(p => ({ value: p.value, icon: PIN }))}
          onSuggestion={value => {
            const place = places.find(p => p.value === value)
            if (place) choose(place)
          }}
          enterPicksFirst
          noSuggestions={
            answered === query
              ? 'No match. Try the nearest bigger town.'
              : undefined
          }
          error={searchError}
          clear={{ label: 'Clear city', onClick: clear }}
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
      {!done && (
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
      {/* Always there, so screen readers hear the line as it lands. */}
      <div role="status" className={done ? undefined : 'visually-hidden'}>
        {done && (
          <>
            <p className="paragraph-small color-green-300">
              We&rsquo;ll email you when a community starts near {city.name}.
            </p>
            <p className="paragraph-xs color-teal-grey-300">
              Mock-up only: nothing was saved.
            </p>
          </>
        )}
      </div>
      <p className="paragraph-small color-teal-grey-300">
        You can also start one yourself with this{' '}
        <a
          href={withUtm(
            'https://safeaigermany.org/starter-guide/',
            'Communities'
          )}
          target="_blank"
          rel="noopener noreferrer"
          className="link"
        >
          starter guide
        </a>{' '}
        from Safe AI Germany.
      </p>
    </div>
  )
}
