/* global chrome */
// Send to Fable – the part that runs inside the Queue's own pages
// (aisafety.com/admin, and a local copy on localhost). It carries messages
// between the Queue page and the extension, and nothing else: the page
// talks to it with window.postMessage, it talks to the extension with
// chrome.runtime. Only messages from this very page are taken (never from
// a frame or another site), and the page only ever learns what is being
// recorded and gets the pages when they are sent.

const FROM_PAGE = 'aisafety-queue'
const FROM_EXTENSION = 'send-to-fable'
const VERSION = chrome.runtime.getManifest().version
const DELIVER_WAIT_MS = 20000

const post = msg =>
  window.postMessage({ source: FROM_EXTENSION, ...msg }, window.location.origin)

const ask = msg =>
  chrome.runtime.sendMessage(msg).catch(() => ({
    ok: false,
    error: 'The Send to Fable extension did not answer. Reload this page.',
  }))

// Pages handed to the page, waiting for it to say it took them.
const waiting = new Map()

window.addEventListener('message', event => {
  if (event.source !== window || event.origin !== window.location.origin) return
  const msg = event.data
  if (!msg || msg.source !== FROM_PAGE || typeof msg.type !== 'string') return
  switch (msg.type) {
    case 'hello':
      post({ type: 'hello', version: VERSION })
      void ask({ cmd: 'state' }).then(r =>
        post({ type: 'state', state: (r && r.state) || null })
      )
      return
    case 'record':
      void ask({
        cmd: 'record',
        url: String(msg.url || ''),
        item: String(msg.item || ''),
        name: String(msg.name || ''),
      }).then(r =>
        post({
          type: 'record-result',
          id: msg.id,
          ok: !!(r && r.ok),
          error: (r && r.error) || null,
        })
      )
      return
    case 'send':
    case 'stop':
      void ask({ cmd: msg.type }).then(r =>
        post({
          type: `${msg.type}-result`,
          id: msg.id,
          ok: !!(r && r.ok),
          error: (r && r.error) || null,
          waiting: !!(r && r.waiting),
        })
      )
      return
    case 'delivered': {
      const done = waiting.get(msg.id)
      if (!done) return
      waiting.delete(msg.id)
      done({
        ok: !!msg.ok,
        error: msg.error || null,
        name: msg.name || null,
        waiting: !!msg.waiting,
      })
      return
    }
    default:
      return
  }
})

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !msg) return
  if (msg.cmd === 'state') {
    post({ type: 'state', state: msg.state || null })
    return
  }
  if (msg.cmd !== 'deliver') return
  const id = crypto.randomUUID()
  const timer = setTimeout(() => {
    if (!waiting.has(id)) return
    waiting.delete(id)
    reply({
      ok: false,
      error:
        'The Queue page did not take the pages. Reload it, then press Send again.',
    })
  }, DELIVER_WAIT_MS)
  waiting.set(id, res => {
    clearTimeout(timer)
    reply(res)
  })
  post({ type: 'deliver', id, payload: msg.payload })
  return true
})

// The page may be listening already (a reload of the extension).
post({ type: 'hello', version: VERSION })
