/* global chrome */
// Send to Fable – the extension's background part.
//
// 10 Dec 2026, Bryce: when a listing's site blocks Fable (a bot check, a
// login), he opens the site in his own Chrome, clicks through the pages
// that matter, and the pages he opened go to that listing's Fable chat in
// the Queue in one go ("record mode"). Nothing here browses by itself: a
// page is read only after the person has opened it in a tab, and only on
// the site(s) they started recording, which Chrome lets the extension read
// only after they allow it (an optional host permission, asked for when
// they press Start, given back when the recording is sent or stopped).
//
// The pieces:
//   start.html   – opened by the Queue's "Show Fable the site" link: asks for
//                  the site, then opens it in the same tab, recording.
//   popup.html   – the toolbar button: what has been recorded, Send / Stop,
//                  or Start on the site in front.
//   queue-bridge.js – in the Queue's own pages: hands the pages over.
// State lives in chrome.storage.session, so it outlasts this worker going
// to sleep and is gone when Chrome closes.

const MANIFEST = chrome.runtime.getManifest()
/** "https://aisafety.com" from "https://aisafety.com/admin/*". */
const siteOf = pattern =>
  (/^([a-z*]+:\/\/[^/]+)\//.exec(pattern) || [])[1] || pattern
// The sites the extension may always read (the Queue's pages): Chrome
// lists them in its own forms ("http://localhost/*" beside
// "http://localhost/admin/*"), and refuses to give any of them back.
const FIXED_SITES = new Set(
  [
    ...MANIFEST.host_permissions,
    ...MANIFEST.content_scripts.flatMap(c => c.matches),
  ].map(siteOf)
)
const QUEUE_PATTERNS = MANIFEST.host_permissions
const MAX_PAGES = 30
const MAX_PAGE_CHARS = 60000
const MAX_TITLE_CHARS = 300
const STARTS_TTL_MS = 6 * 60 * 60 * 1000
// The site's own pictures (its logo above all), copied as the pages are
// read so Fable can check a listing's logo against the site (Bryce, 10 Dec
// 2026). A chat message takes 8 files: the pages file and up to 6 of these.
const MAX_PICTURES = 6
const MAX_MISSED = 6
const MAX_PICTURE_BYTES = 500_000
// What a bot check's own page says; such a page is never kept as the site.
const CHECK_RE =
  /just a moment|attention required|checking (your|if the site connection) |verify(ing)? (that )?you are (a )?human|are you a robot|one more step|please wait while we verify|ddos-guard|security check to access/i

// ---------------------------------------------------------------- state

async function load() {
  const s = await chrome.storage.session.get([
    'rec',
    'pages',
    'starts',
    'armed',
    'pictures',
    'missed',
  ])
  return {
    rec: s.rec || null,
    pages: s.pages || {},
    pictures: s.pictures || [],
    missed: s.missed || [],
    starts: s.starts || {},
    armed: s.armed || null,
  }
}

const save = obj => chrome.storage.session.set(obj)

// One change to the state at a time (captures can land together).
let chain = Promise.resolve()
function locked(fn) {
  const run = chain.then(fn, fn)
  chain = run.catch(() => {})
  return run
}

function originOf(url) {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : null
  } catch {
    return null
  }
}

function hostOf(origin) {
  try {
    return new URL(origin).host
  } catch {
    return origin
  }
}

const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '')

/** An admin page of the site (or of a local copy of it, any port). */
function isQueueUrl(url) {
  try {
    const u = new URL(url)
    const site =
      (u.protocol === 'https:' &&
        (u.host === 'www.aisafety.com' || u.host === 'aisafety.com')) ||
      (u.protocol === 'http:' && u.hostname === 'localhost')
    return site && u.pathname.startsWith('/admin/')
  } catch {
    return false
  }
}

// ---------------------------------------------------------------- badge

/** What the Queue page is told: what is being recorded, for which listing,
 *  and how many pages so far (never the pages themselves). */
async function publicState() {
  const { rec, pages } = await load()
  if (!rec) return null
  return {
    item: rec.item,
    name: rec.name,
    hosts: rec.hosts,
    count: Object.keys(pages).length,
    max: MAX_PAGES,
  }
}

/** Tell every open Queue tab what is being recorded now. */
async function tellQueueTabs() {
  const state = await publicState()
  const tabs = await chrome.tabs.query({ url: QUEUE_PATTERNS })
  for (const t of tabs) {
    if (!t.url || !isQueueUrl(t.url)) continue
    chrome.tabs.sendMessage(t.id, { cmd: 'state', state }).catch(() => {
      // A Queue tab still loading has no bridge yet; it asks when ready.
    })
  }
}

async function badge() {
  await tellQueueTabs()
  const { rec, pages } = await load()
  if (!rec) {
    await chrome.action.setBadgeText({ text: '' })
    await chrome.action.setTitle({ title: 'Send to Fable' })
    return
  }
  const n = Object.keys(pages).length
  await chrome.action.setBadgeBackgroundColor({ color: '#c0392b' })
  await chrome.action.setBadgeTextColor({ color: '#ffffff' })
  await chrome.action.setBadgeText({ text: n ? String(n) : 'REC' })
  await chrome.action.setTitle({
    title: `Send to Fable – recording ${rec.hosts.join(', ')}: ${n} page${n === 1 ? '' : 's'}. Click to send.`,
  })
}

// ------------------------------------------------------------ recording

/** Start recording `origin` (or add it to the recording under way) for
 *  the listing a start page names. The caller has the permission already. */
async function start({
  origin,
  tabId = null,
  item = null,
  name = null,
  queueTabId = null,
}) {
  if (!originOf(origin)) return { ok: false, error: 'That is not a web page.' }
  const has = await chrome.permissions.contains({ origins: [`${origin}/*`] })
  if (!has)
    return { ok: false, error: 'Chrome did not allow reading that site.' }
  const res = await locked(async () => {
    const st = await load()
    if (st.rec) {
      if (item && st.rec.item && item !== st.rec.item) {
        return {
          ok: false,
          error: `Already recording ${st.rec.hosts.join(', ')} for another listing. Send or stop that first (the toolbar button).`,
        }
      }
      if (!st.rec.origins.includes(origin)) {
        st.rec.origins.push(origin)
        st.rec.hosts.push(hostOf(origin))
      }
      if (item && !st.rec.item)
        Object.assign(st.rec, { item, name, queueTabId })
      await save({ rec: st.rec, armed: null })
      return { ok: true }
    }
    const rec = {
      origins: [origin],
      hosts: [hostOf(origin)],
      item,
      name,
      queueTabId,
      startedAt: new Date().toISOString(),
    }
    await save({ rec, pages: {}, pictures: [], missed: [], armed: null })
    return { ok: true }
  })
  await badge()
  if (res.ok && tabId != null) schedule(tabId, 300)
  return res
}

// The page as the person sees it. Runs inside the page.
function grabPage() {
  const meta = document.querySelector(
    'meta[name="description"], meta[property="og:description"]'
  )
  return {
    url: location.href,
    title: document.title || '',
    text: (document.body && document.body.innerText) || '',
    description: (meta && meta.getAttribute('content')) || '',
  }
}

// The pictures that show what the site looks like: those in its header
// (where a logo nearly always is), anything else that calls itself a logo,
// its icon and the picture it shares on social media. Copied from inside
// the page, so the site's own address passes the bot check the person
// already passed; one on another server is copied when that server allows
// it. Runs inside the page. `known`: what this recording has tried already.
async function grabPictures(known, room, maxBytes) {
  const LOGO = /logo|brand|wordmark|emblem/i
  const seen = new Set(known)
  const found = []
  const push = c => {
    if (!c.key || seen.has(c.key)) return
    seen.add(c.key)
    found.push(c)
  }
  const abs = u => {
    try {
      const x = new URL(u, location.href)
      return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : null
    } catch {
      return null
    }
  }
  const shown = el => {
    const r = el.getBoundingClientRect()
    return r.width >= 16 && r.height >= 16
  }
  const fromImg = (img, kind) => {
    const url = abs(img.currentSrc || img.src)
    if (url) push({ key: url, url, kind, alt: img.alt || '' })
  }
  const fromSvg = (svg, kind) => {
    const r = svg.getBoundingClientRect()
    const copy = svg.cloneNode(true)
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    if (!copy.getAttribute('width'))
      copy.setAttribute('width', String(Math.round(r.width)))
    if (!copy.getAttribute('height'))
      copy.setAttribute('height', String(Math.round(r.height)))
    // A drawing in "currentColor" takes the page's text color.
    copy.style.color = getComputedStyle(svg).color
    const text = new XMLSerializer().serializeToString(copy)
    if (text.length > maxBytes) return
    let h = 0
    for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0
    push({
      key: 'svg:' + h,
      url: null,
      kind,
      alt: svg.getAttribute('aria-label') || '',
      svg: text,
    })
  }
  const header =
    document.querySelector('header, [role="banner"]') ||
    document.querySelector('nav')
  if (header) {
    for (const el of [...header.querySelectorAll('img, svg')]
      .filter(shown)
      .slice(0, 3)) {
      if (el.tagName.toLowerCase() === 'img') fromImg(el, 'header')
      else fromSvg(el, 'header')
    }
  }
  const named = img =>
    LOGO.test(
      [
        img.alt,
        img.getAttribute('src'),
        img.getAttribute('class'),
        img.id,
        img.parentElement && img.parentElement.getAttribute('class'),
      ].join(' ')
    )
  for (const img of [...document.images]
    .filter(named)
    .filter(shown)
    .slice(0, 2))
    fromImg(img, 'logo')
  for (const el of [
    ...document.querySelectorAll('[class*="logo" i], [id*="logo" i]'),
  ].slice(0, 20)) {
    const m = /url\(["']?([^"')]+)["']?\)/.exec(
      getComputedStyle(el).backgroundImage
    )
    const url = m && abs(m[1])
    if (url) push({ key: url, url, kind: 'logo', alt: '' })
  }
  const icon =
    document.querySelector('link[rel~="apple-touch-icon"]') ||
    document.querySelector('link[rel~="icon"][type="image/svg+xml"]') ||
    document.querySelector('link[rel~="icon"]')
  const iconUrl = icon && abs(icon.getAttribute('href'))
  if (iconUrl) push({ key: iconUrl, url: iconUrl, kind: 'icon', alt: '' })
  const og = document.querySelector(
    'meta[property="og:image"], meta[name="og:image"]'
  )
  const ogUrl = og && abs(og.getAttribute('content'))
  if (ogUrl) push({ key: ogUrl, url: ogUrl, kind: 'share image', alt: '' })

  const TYPES = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    svg: 'image/svg+xml',
    ico: 'image/x-icon',
    avif: 'image/avif',
  }
  const dataOf = blob =>
    new Promise((resolve, reject) => {
      const fr = new FileReader()
      fr.onload = () => resolve(fr.result)
      fr.onerror = () => reject(fr.error)
      fr.readAsDataURL(blob)
    })
  const got = []
  const missed = []
  for (const c of found) {
    if (got.length >= room) break
    const where = {
      key: c.key,
      url: c.url,
      page: location.href,
      kind: c.kind,
      alt: c.alt.slice(0, 200),
    }
    if (c.svg) {
      got.push({
        ...where,
        data: await dataOf(new Blob([c.svg], { type: 'image/svg+xml' })),
      })
      continue
    }
    try {
      const same = new URL(c.url).origin === location.origin
      const stop = new AbortController()
      const timer = setTimeout(() => stop.abort(), 8000)
      const res = await fetch(c.url, {
        credentials: same ? 'include' : 'omit',
        signal: stop.signal,
      })
      clearTimeout(timer)
      if (!res.ok) {
        missed.push({ ...where, why: `the server answered ${res.status}` })
        continue
      }
      let blob = await res.blob()
      if (!/^image\//.test(blob.type)) {
        const ext = (/\.([a-z]+)(?:$|[?#])/i.exec(new URL(c.url).pathname) ||
          [])[1]
        const type = ext && TYPES[ext.toLowerCase()]
        if (!type) {
          missed.push({ ...where, why: 'it is not a picture' })
          continue
        }
        blob = new Blob([blob], { type })
      }
      if (blob.size > maxBytes) {
        missed.push({ ...where, why: 'it is too big to send' })
        continue
      }
      got.push({ ...where, data: await dataOf(blob) })
    } catch {
      missed.push({ ...where, why: 'its server would not let it be copied' })
    }
  }
  return { got, missed }
}

/** Copy the site's pictures from the page open in `tabId`, up to the
 *  recording's limit. */
async function pictures(tabId) {
  const { rec, pictures: have, missed } = await load()
  if (!rec || have.length >= MAX_PICTURES) return
  let found
  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId },
      func: grabPictures,
      args: [
        [...have, ...missed].map(p => p.key),
        MAX_PICTURES - have.length,
        MAX_PICTURE_BYTES,
      ],
    })
    found = res && res.result
  } catch {
    return
  }
  if (!found) return
  await locked(async () => {
    const st = await load()
    if (!st.rec) return
    const keys = new Set([...st.pictures, ...st.missed].map(p => p.key))
    for (const p of found.got || []) {
      if (keys.has(p.key) || st.pictures.length >= MAX_PICTURES) continue
      if (typeof p.data !== 'string' || !p.data.startsWith('data:image/'))
        continue
      if (p.data.length > (MAX_PICTURE_BYTES * 4) / 3 + 100) continue
      keys.add(p.key)
      st.pictures.push({
        key: str(p.key, 2100),
        url: p.url ? str(p.url, 2000) : null,
        page: str(p.page, 2000),
        kind: str(p.kind, 20),
        alt: str(p.alt, 200),
        data: p.data,
      })
    }
    for (const p of found.missed || []) {
      if (keys.has(p.key) || st.missed.length >= MAX_MISSED || !p.url) continue
      keys.add(p.key)
      st.missed.push({
        key: str(p.key, 2100),
        url: str(p.url, 2000),
        page: str(p.page, 2000),
        kind: str(p.kind, 20),
        why: str(p.why, 100),
      })
    }
    await save({ pictures: st.pictures, missed: st.missed })
  })
}

function looksLikeCheck(page) {
  return (
    CHECK_RE.test(page.title) ||
    (page.text.length < 2000 && CHECK_RE.test(page.text))
  )
}

const timers = new Map()
function schedule(tabId, ms) {
  clearTimeout(timers.get(tabId))
  timers.set(
    tabId,
    setTimeout(() => {
      timers.delete(tabId)
      void capture(tabId, true)
    }, ms)
  )
}

/** Read the page open in `tabId` when it is on a recorded site. `again`:
 *  read it once more a little later, for text that loads after the page. */
async function capture(tabId, again) {
  const { rec } = await load()
  if (!rec) return
  let tab
  try {
    tab = await chrome.tabs.get(tabId)
  } catch {
    return
  }
  // Chrome shows the address only for a site the person allowed.
  if (!tab.url || !rec.origins.includes(originOf(tab.url))) return
  let page
  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId },
      func: grabPage,
    })
    page = res && res.result
  } catch {
    return
  }
  if (
    !page ||
    !rec.origins.includes(originOf(page.url)) ||
    looksLikeCheck(page)
  ) {
    return
  }
  const key = page.url.split('#')[0]
  const text = page.text.replace(/\n{3,}/g, '\n\n').trim()
  if (!text) return
  let kept = false
  await locked(async () => {
    const st = await load()
    if (!st.rec) return
    const old = st.pages[key]
    if (!old && Object.keys(st.pages).length >= MAX_PAGES) return
    kept = true
    // A page read twice keeps its fuller reading.
    if (old && old.text.length >= Math.min(text.length, MAX_PAGE_CHARS)) return
    st.pages[key] = {
      url: key,
      title: str(page.title, MAX_TITLE_CHARS),
      description: str(page.description, 500),
      text: text.slice(0, MAX_PAGE_CHARS),
      cut: text.length > MAX_PAGE_CHARS,
      at: old ? old.at : new Date().toISOString(),
    }
    await save({ pages: st.pages })
  })
  if (kept) await pictures(tabId)
  await badge()
  if (again) setTimeout(() => void capture(tabId, false), 3500)
}

chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === 'complete') schedule(tabId, 1200)
  else if (info.url) schedule(tabId, 2500)
})

// ------------------------------------------------------- sending, stopping

/** The Queue tab to hand the pages to: the one the recording started
 *  from, else the Queue tab looked at last. */
async function queueTab(preferred) {
  const tabs = (await chrome.tabs.query({ url: QUEUE_PATTERNS })).filter(
    t =>
      t.url &&
      isQueueUrl(t.url) &&
      new URL(t.url).pathname.startsWith('/admin/queue')
  )
  return (
    tabs.find(t => t.id === preferred) ||
    tabs.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0] ||
    null
  )
}

async function send() {
  const { rec, pages, pictures: pics, missed } = await load()
  if (!rec) return { ok: false, error: 'Nothing is being recorded.' }
  const list = Object.values(pages).sort((a, b) => a.at.localeCompare(b.at))
  if (!list.length) {
    return {
      ok: false,
      error:
        'No pages yet. Open the pages Fable should read (wait for each to load), then send.',
    }
  }
  const tab = await queueTab(rec.queueTabId)
  if (!tab) {
    return {
      ok: false,
      error:
        'Open the Queue (aisafety.com/admin/queue) in this Chrome window, then press Send again.',
    }
  }
  const payload = {
    item: rec.item,
    name: rec.name,
    hosts: rec.hosts,
    startedAt: rec.startedAt,
    pages: list,
    pictures: pics,
    missed,
  }
  let res
  try {
    res = await chrome.tabs.sendMessage(tab.id, { cmd: 'deliver', payload })
  } catch {
    return {
      ok: false,
      error: 'The Queue tab did not answer. Reload it, then press Send again.',
    }
  }
  if (!res || !res.ok) {
    return {
      ok: false,
      error: (res && res.error) || 'The Queue did not take the pages.',
    }
  }
  await finish()
  try {
    await chrome.tabs.update(tab.id, { active: true })
    await chrome.windows.update(tab.windowId, { focused: true })
  } catch {
    // The pages went; bringing the Queue to the front is a nicety.
  }
  return { ok: true, name: res.name || null, waiting: !!res.waiting }
}

/** End the recording and give back every site it was allowed to read. */
async function finish() {
  await save({ rec: null, pages: {}, pictures: [], missed: [], armed: null })
  await dropAccess()
  await badge()
}

/** Give back every site this extension was allowed to read, except the
 *  Queue's own pages and a recording still under way. */
async function dropAccess() {
  const { rec } = await load()
  const keep = new Set((rec ? rec.origins : []).map(o => `${o}/*`))
  const all = await chrome.permissions.getAll()
  const extra = (all.origins || []).filter(
    o => !FIXED_SITES.has(siteOf(o)) && !keep.has(o)
  )
  // One at a time: a site Chrome won't give back must not keep the rest.
  for (const origin of extra) {
    try {
      await chrome.permissions.remove({ origins: [origin] })
    } catch (e) {
      console.warn('Send to Fable: could not give back', origin, e)
    }
  }
}

// -------------------------------------------------------------- messages

async function status(tabId) {
  const { rec, pages, pictures: pics, starts } = await load()
  let tab = null
  if (tabId != null) {
    try {
      tab = await chrome.tabs.get(tabId)
    } catch {
      tab = null
    }
  }
  const origin = tab && tab.url ? originOf(tab.url) : null
  const onQueue = !!(tab && tab.url && isQueueUrl(tab.url))
  const asked = Object.values(starts).find(s => s.origin === origin) || null
  return {
    rec,
    pages: Object.values(pages)
      .sort((a, b) => a.at.localeCompare(b.at))
      .map(p => ({ url: p.url, title: p.title })),
    pictures: pics.length,
    origin: onQueue ? null : origin,
    host: origin && !onQueue ? hostOf(origin) : null,
    asked: asked && { item: asked.item, name: asked.name },
  }
}

// Who may ask for what: the Queue's pages (through queue-bridge.js) start a
// recording and can send or stop it; the extension's own pages (the popup,
// start.html) do the rest. A recorded site has no script of ours in it, so
// it can never ask for anything.
const FROM_QUEUE = new Set(['record', 'state', 'send', 'stop'])
const FROM_EXTENSION = new Set([
  'pending',
  'start-from-page',
  'status',
  'arm',
  'start-here',
  'send',
  'stop',
])

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !msg || typeof msg.cmd !== 'string')
    return
  const fromExtension =
    !sender.tab || (sender.url || '').startsWith(chrome.runtime.getURL(''))
  const fromQueue = !!(
    sender.tab &&
    isQueueUrl(sender.tab.url || '') &&
    sender.frameId === 0
  )
  if (
    !(fromExtension ? FROM_EXTENSION : fromQueue ? FROM_QUEUE : new Set()).has(
      msg.cmd
    )
  ) {
    reply({ ok: false, error: 'Not allowed from here.' })
    return
  }
  const run = async () => {
    switch (msg.cmd) {
      // From the Queue page: what is being recorded now.
      case 'state':
        return { ok: true, state: await publicState() }
      // From the Queue page (queue-bridge.js): "Show Fable the site".
      case 'record': {
        const origin = originOf(str(msg.url, 2000))
        if (!origin || !sender.tab)
          return { ok: false, error: 'The listing has no web address.' }
        const id = crypto.randomUUID()
        await locked(async () => {
          const st = await load()
          const now = Date.now()
          for (const [k, s] of Object.entries(st.starts)) {
            if (now - s.at > STARTS_TTL_MS) delete st.starts[k]
          }
          st.starts[id] = {
            url: str(msg.url, 2000),
            origin,
            item: str(msg.item, 60) || null,
            name: str(msg.name, 300) || null,
            queueTabId: sender.tab.id,
            at: now,
          }
          await save({ starts: st.starts })
        })
        await chrome.tabs.create({
          url: chrome.runtime.getURL(`start.html?r=${id}`),
          index: sender.tab.index + 1,
          openerTabId: sender.tab.id,
        })
        return { ok: true }
      }
      // From start.html: what it was opened for.
      case 'pending': {
        const { starts, rec, pages } = await load()
        const s = starts[str(msg.id, 60)]
        return s
          ? {
              ok: true,
              start: s,
              host: hostOf(s.origin),
              rec,
              count: Object.keys(pages).length,
            }
          : { ok: false }
      }
      // From start.html, after Chrome allowed the site.
      case 'start-from-page': {
        const { starts } = await load()
        const s = starts[str(msg.id, 60)]
        if (!s)
          return {
            ok: false,
            error:
              'This page is out of date. Press "Show Fable the site" again.',
          }
        const res = await start({ ...s, tabId: msg.tabId })
        if (res.ok) {
          await locked(async () => {
            const st = await load()
            delete st.starts[str(msg.id, 60)]
            await save({ starts: st.starts })
          })
        }
        return res
      }
      // From the popup.
      case 'status':
        return status(msg.tabId)
      case 'arm':
        await save({
          armed: {
            origin: str(msg.origin, 300),
            tabId: msg.tabId,
            at: Date.now(),
          },
        })
        return { ok: true }
      case 'start-here': {
        const { starts } = await load()
        const origin = str(msg.origin, 300)
        const asked = Object.values(starts).find(s => s.origin === origin) || {}
        return start({
          origin,
          tabId: msg.tabId,
          item: asked.item || null,
          name: asked.name || null,
          queueTabId: asked.queueTabId || null,
        })
      }
      case 'send':
        return send()
      case 'stop':
        await finish()
        return { ok: true }
      default:
        return { ok: false, error: 'Unknown request.' }
    }
  }
  run().then(reply, e =>
    reply({ ok: false, error: String((e && e.message) || e) })
  )
  return true
})

// The popup closes when Chrome's "Allow" prompt takes the focus, so the
// popup's own wait for the answer may never finish: the site it armed
// starts here when Chrome adds it.
chrome.permissions.onAdded.addListener(async added => {
  const { armed, starts } = await load()
  if (!armed || Date.now() - armed.at > 5 * 60 * 1000) return
  if (!(added.origins || []).includes(`${armed.origin}/*`)) return
  const asked = Object.values(starts).find(s => s.origin === armed.origin) || {}
  await start({
    origin: armed.origin,
    tabId: armed.tabId,
    item: asked.item || null,
    name: asked.name || null,
    queueTabId: asked.queueTabId || null,
  })
})

// After Chrome restarts nothing is being recorded: give back any site left.
chrome.runtime.onStartup.addListener(() => void dropAccess().then(badge))
chrome.runtime.onInstalled.addListener(() => void dropAccess().then(badge))
