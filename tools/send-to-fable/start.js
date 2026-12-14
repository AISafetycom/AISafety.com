/* global chrome */
// Send to Fable – the tab the Queue's "Show Fable the site" link opens. It
// asks Chrome to let the extension read the listing's site (Chrome shows
// its own Allow prompt), then opens the site in this same tab, recording.

const card = document.getElementById('card')
const id = new URLSearchParams(location.search).get('r') || ''

function el(tag, attrs, ...kids) {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') node.className = v
    else if (k === 'onclick') node.addEventListener('click', v)
    else node.setAttribute(k, v)
  }
  for (const kid of kids) node.append(kid)
  return node
}

function show(...kids) {
  card.replaceChildren(...kids)
}

async function main() {
  const res = await chrome.runtime.sendMessage({ cmd: 'pending', id })
  if (!res || !res.ok) {
    show(
      el('h1', {}, 'This link is out of date'),
      el('p', {}, 'Go back to the Queue and press "Show Fable the site" again.')
    )
    return
  }
  const { start, host, rec, count } = res
  const busy = rec && rec.item && rec.item !== start.item
  if (busy) {
    show(
      el('h1', {}, 'Another site is being recorded'),
      el(
        'p',
        {},
        `${rec.hosts.join(', ')} is being recorded for ${rec.name || 'another listing'} (${count} page${count === 1 ? '' : 's'} so far). Send or stop that first: click Send to Fable in Chrome's toolbar.`
      )
    )
    return
  }
  const note = el('p', { class: 'muted', id: 'note' })
  const button = el(
    'button',
    {
      class: 'primary',
      onclick: () => {
        // Chrome asks only during a click, and only before anything else.
        const asking = chrome.permissions.request({
          origins: [`${start.origin}/*`],
        })
        button.disabled = true
        note.className = 'muted'
        note.textContent = 'Chrome is asking you to allow it…'
        void asking.then(async allowed => {
          if (!allowed) {
            button.disabled = false
            note.className = 'error'
            note.textContent = `Chrome wasn't allowed to read ${host}, so nothing was recorded. Press the button again and choose Allow.`
            return
          }
          const tab = await chrome.tabs.getCurrent()
          const started = await chrome.runtime.sendMessage({
            cmd: 'start-from-page',
            id,
            tabId: tab ? tab.id : null,
          })
          if (!started || !started.ok) {
            button.disabled = false
            note.className = 'error'
            note.textContent =
              (started && started.error) || 'Recording did not start.'
            return
          }
          location.replace(start.url)
        })
      },
    },
    `Open ${host} and record`
  )
  show(
    el('h1', {}, 'Show Fable the site'),
    start.name
      ? el('p', {}, 'For ', el('span', { class: 'name' }, start.name))
      : '',
    el(
      'p',
      {},
      `Fable can't open ${host} itself: the site stops scripts. You open it here, and click through the pages Fable should read. Each page you open on ${host} is kept.`
    ),
    el(
      'p',
      {},
      "When you're done, click Send to Fable in Chrome's toolbar (under the puzzle piece if it isn't pinned) and press Send. The pages go to this listing's chat in the Queue."
    ),
    el(
      'p',
      { class: 'muted' },
      `Chrome will ask to let Send to Fable read ${host}. Only that site is read, and only while you record; the access is given back when you send or stop.`
    ),
    button,
    note
  )
}

void main()
