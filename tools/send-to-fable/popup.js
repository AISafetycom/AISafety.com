/* global chrome */
// Send to Fable – the toolbar button. While recording: the pages so far,
// Send and Stop. Otherwise: record the site in front.

const root = document.getElementById('root')

function el(tag, attrs, ...kids) {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') node.className = v
    else if (k === 'onclick') node.addEventListener('click', v)
    else if (k === 'disabled') node.disabled = !!v
    else node.setAttribute(k, v)
  }
  for (const kid of kids) node.append(kid)
  return node
}

const show = (...kids) => root.replaceChildren(...kids)
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  return tab || null
}

async function render() {
  const tab = await activeTab()
  const st = await chrome.runtime.sendMessage({
    cmd: 'status',
    tabId: tab ? tab.id : null,
  })
  if (st.rec) return recording(st)
  if (st.origin) return idle(st, tab)
  show(
    el('h1', {}, 'Send to Fable'),
    el(
      'p',
      {},
      'When a listing\'s site blocks Fable, press "Show Fable the site" in that listing\'s chat in the Queue. Or open the site in a tab and click here.'
    )
  )
}

function recording(st) {
  const n = st.pages.length
  const note = el('p', { class: 'muted' })
  const send = el(
    'button',
    {
      class: 'primary',
      disabled: n === 0,
      onclick: async () => {
        send.disabled = true
        note.className = 'muted'
        note.textContent = 'Sending…'
        const res = await chrome.runtime.sendMessage({ cmd: 'send' })
        if (!res || !res.ok) {
          send.disabled = false
          note.className = 'error'
          note.textContent = (res && res.error) || 'The pages did not go.'
          return
        }
        show(
          el('h1', {}, 'Sent'),
          el(
            'p',
            {},
            res.waiting
              ? `The pages are in the chat box of ${res.name || 'the listing'}. Open it in the Queue and press Enter.`
              : `${plural(n, 'page')} went to ${res.name ? `the chat on ${res.name}` : "the listing's chat"}.`
          )
        )
        setTimeout(() => window.close(), 2500)
      },
    },
    n ? `Send ${plural(n, 'page')} to Fable` : 'Open a page first'
  )
  const stop = el(
    'button',
    {
      class: 'quiet',
      onclick: async () => {
        await chrome.runtime.sendMessage({ cmd: 'stop' })
        window.close()
      },
    },
    'Stop without sending'
  )
  show(
    el(
      'h1',
      {},
      el('span', { class: 'rec' }),
      `Recording ${st.rec.hosts.join(', ')}`
    ),
    st.rec.name ? el('p', { class: 'muted' }, `For ${st.rec.name}`) : '',
    n
      ? el(
          'ol',
          {},
          ...st.pages.map(p =>
            el(
              'li',
              { title: p.url },
              p.title || p.url,
              ' ',
              el('span', {}, new URL(p.url).pathname)
            )
          )
        )
      : el(
          'p',
          {},
          'Open the pages Fable should read, and wait for each to load.'
        ),
    st.pictures
      ? el(
          'p',
          { class: 'muted' },
          `With ${plural(st.pictures, 'picture')} from the site, such as its logo.`
        )
      : '',
    n >= 30
      ? el('p', { class: 'muted' }, '30 pages is the most one send takes.')
      : '',
    send,
    stop,
    note
  )
}

function idle(st, tab) {
  const note = el('p', { class: 'muted' })
  const start = el(
    'button',
    {
      class: 'primary',
      onclick: () => {
        // Chrome asks only during a click, and only before anything else.
        // The popup can close while Chrome asks: the extension then starts
        // the recording itself once the site is allowed ('arm').
        void chrome.runtime.sendMessage({
          cmd: 'arm',
          origin: st.origin,
          tabId: tab.id,
        })
        const asking = chrome.permissions.request({
          origins: [`${st.origin}/*`],
        })
        start.disabled = true
        void asking.then(async allowed => {
          if (!allowed) {
            start.disabled = false
            note.className = 'error'
            note.textContent = `Chrome wasn't allowed to read ${st.host}, so nothing is recorded.`
            return
          }
          const res = await chrome.runtime.sendMessage({
            cmd: 'start-here',
            origin: st.origin,
            tabId: tab.id,
          })
          if (!res || !res.ok) {
            start.disabled = false
            note.className = 'error'
            note.textContent = (res && res.error) || 'Recording did not start.'
            return
          }
          void render()
        })
      },
    },
    `Record ${st.host}`
  )
  show(
    el('h1', {}, 'Send to Fable'),
    el(
      'p',
      {},
      `Each page of ${st.host} you open from now on is kept, this one too, until you send them to Fable${st.asked && st.asked.name ? ` for ${st.asked.name}` : " in the listing's chat you have open in the Queue"}.`
    ),
    start,
    note
  )
}

void render()
