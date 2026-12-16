import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'

// The Queue on a phone (Rob, 16 December 2026): one thing on screen at a
// time, the list or the item picked from it, since there is no room for the
// two side by side. The same condition is written out in queue.module.css,
// admin.module.css and MapSpot.module.css ("Phones"): change them together.
// Its second half is a phone held sideways.
const PHONE = '(max-width: 640px), (max-width: 900px) and (max-height: 500px)'

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(PHONE)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

/** Whether the page is at a phone's size. False on the server. */
export function usePhone(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PHONE).matches,
    () => false
  )
}

/** Which of the two a phone shows. Picking something in the list adds a step
 *  to the browser's history, so the phone's own Back (the button, or a swipe
 *  from the edge) returns to the list instead of leaving the Queue. On a
 *  larger screen both are always there, and nothing here does anything. */
export function usePhonePane(onList: () => void): {
  phone: boolean
  /** On a phone with the list on screen: the item in focus is not seen. */
  listOnly: boolean
  /** Bring what was picked to the front. `fromLink` is for an item the
   *  address itself named: there is no list behind it to go back to. */
  openPane: (fromLink?: boolean) => void
  /** Back to the list. */
  closePane: () => void
} {
  const phone = usePhone()
  const [open, setOpen] = useState(false)
  const now = useRef({ phone, open, onList })
  useEffect(() => {
    now.current = { phone, open, onList }
  })
  // Whether the step behind this one is the list.
  const stepped = useRef(false)

  const openPane = useCallback((fromLink = false) => {
    if (!now.current.phone || now.current.open) return
    now.current.open = true
    setOpen(true)
    stepped.current = !fromLink
    if (!fromLink) window.history.pushState(null, '', window.location.href)
  }, [])

  const shut = useCallback(() => {
    if (!now.current.open) return
    now.current.open = false
    stepped.current = false
    setOpen(false)
    now.current.onList()
  }, [])

  const closePane = useCallback(() => {
    // The listener below closes it, once the browser has gone back.
    if (stepped.current) window.history.back()
    else shut()
  }, [shut])

  useEffect(() => {
    const onPop = () => {
      // An address naming an item (Forward, or a link) opens it: the page's
      // own hashchange listener does that.
      if (!window.location.hash) shut()
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [shut])

  return { phone, listOnly: phone && !open, openPane, closePane }
}
