# Admin mail script

The Google Apps Script web app that sends the admin's emails (who asked for access → the owner; you're approved → the person; the donation guide was published by someone else → the owner, at most once a day; Anthropic refused the chatbot's key → the owner, once per outage, also as "digest"; a correction, feedback or a message came in through the site's own form, the newsletter watch found a problem, a newsletter approval may have gone out despite an error, or the newsletter signup boxes passed 100 signups in a day (at most once a day) → kind "team": the team's work addresses, with the owner's Gmail on Bcc). Called by `src/lib/admin/mail.ts` with a shared secret. Env: `ADMIN_MAIL_SCRIPT_URL` (the /exec URL) and `ADMIN_MAIL_SECRET`.

**Where it lives (since 17 December 2026):** the project "AISafety.com admin mail" in the aisafety.com Google account (bryce@aisafety.com), deployed as a web app executing as that account with access "Anyone". It sends from **forms@aisafety.com**, the team's forms group, which bryce@aisafety.com has as a "Send mail as" address (Gmail settings → Accounts; "Treat as an alias"), under the name the site asks for: "AISafety.com Forms" for the site form's email (`ownerMail`), "AISafety.com Admin" for everything else. Until then it lived in the owner's personal Google account and sent from his personal Gmail with MailApp, so his personal address was on every email and in the quote of every reply to a visitor.

**Replies (since 28 December 2026):** the site form's email carries the visitor's address as `Reply-To` when they gave one, so "Reply all" in Gmail is To the visitor with the other teammate on Cc, and "Reply" is to the visitor alone. The script sets it on "team" mail only, and leaves it off (the email still goes out) when the address isn't one plain address.

It sends through the Gmail API (the Gmail advanced service) with the `gmail.send` scope only, set in `appsscript.json`: it can send mail but never read any. MailApp can't send from another address, and GmailApp would need full access to the mailbox.

The secret below is a placeholder; the deployed copy carries the real one, the same value as `ADMIN_MAIL_SECRET`. Editing: Project settings → tick "Show 'appsscript.json' manifest file in editor" to see the manifest. Redeploy after edits: Cmd+S, Deploy → Manage deployments → Edit → New version (the URL stays the same). `testTeamSend()`, run from the editor, emails the owner's work address only (with the Bcc to his Gmail) from forms@.

`appsscript.json`:

```json
{
  "timeZone": "Etc/UTC",
  "dependencies": {
    "enabledAdvancedServices": [
      { "userSymbol": "Gmail", "version": "v1", "serviceId": "gmail" }
    ]
  },
  "exceptionLogging": "STACKDRIVER",
  "runtimeVersion": "V8",
  "oauthScopes": ["https://www.googleapis.com/auth/gmail.send"],
  "webapp": { "executeAs": "USER_DEPLOYING", "access": "ANYONE_ANONYMOUS" }
}
```

`Code.gs`:

```js
// AISafety.com admin mail — Google Apps Script web app.
// Lives in the aisafety.com Google account (bryce@aisafety.com) since
// 17 December 2026 and sends from forms@aisafety.com, the team's forms group,
// which that account has as a "Send mail as" address. Before, it lived in the
// owner's personal Google account and sent from his personal Gmail, which put
// that address on every email and in the quote of every reply to a visitor.
// It sends through the Gmail API with the gmail.send scope only (see
// appsscript.json): it can send mail, never read any.
//   kind "request"  → to the OWNER only: someone asked for access
//   kind "approved" → to the person: they can sign in now
//   kind "digest"   → to the OWNER only: the donation guide was published,
//                     or Anthropic refused the chatbot's key
//   kind "team"     → to the TEAM only: the site's correction, feedback and
//                     contact form, and the newsletter watch
// The site (src/lib/admin/mail.ts) POSTs JSON {secret, kind, to, subject, text,
// html, name, replyTo}. Anything without the shared secret is refused. Deployed
// as a web app executing as the account, "Anyone" may call it (the secret is
// the gate).

var SHARED_SECRET = '__SECRET__'
var OWNER = 'bryceerobertson@gmail.com'
// The team's work addresses. The owner's work address forwards to OWNER; the
// Bcc to OWNER is the copy that lands in his inbox whatever the forwarding
// does (Gmail keeps one copy of a Message-ID, so he never sees two).
var TEAM = ['bryce@aisafety.com', 'rob@aisafety.com']
var FROM = 'forms@aisafety.com'
// The names it may send under; anything else gets the first.
var NAMES = ['AISafety.com Admin', 'AISafety.com Forms']

function doPost(e) {
  var out = ContentService.createTextOutput().setMimeType(
    ContentService.MimeType.JSON
  )
  try {
    var data = JSON.parse(e.postData.contents)
    if (!data || data.secret !== SHARED_SECRET) {
      return out.setContent(
        JSON.stringify({ ok: false, error: 'unauthorized' })
      )
    }
    var kind = String(data.kind || '')
    var to = String(data.to || '')
      .trim()
      .toLowerCase()
    var subject = String(data.subject || '')
      .replace(/[\r\n]+/g, ' ')
      .slice(0, 200)
    var text = String(data.text || '').slice(0, 20000)
    var html = String(data.html || '').slice(0, 60000)
    var name =
      NAMES.indexOf(String(data.name || '')) >= 0 ? String(data.name) : NAMES[0]
    var bcc = ''
    var replyTo = ''
    if (kind === 'request' || kind === 'digest') {
      // Never anyone but the owner, whatever the request says.
      to = OWNER
    } else if (kind === 'team') {
      // Never anyone but the team, whatever the request says.
      to = TEAM.join(', ')
      bcc = OWNER
      // The visitor who filled in the site's form: "Reply all" goes to them,
      // with the other teammate on Cc.
      replyTo = plainAddress_(data.replyTo)
    } else if (kind !== 'approved') {
      return out.setContent(JSON.stringify({ ok: false, error: 'bad kind' }))
    }
    var goodTo =
      kind === 'team' || /^[^\s@,<>"]+@[^\s@,<>"]+\.[^\s@,<>"]+$/.test(to)
    if (!goodTo || !subject || !text) {
      return out.setContent(JSON.stringify({ ok: false, error: 'bad input' }))
    }
    send_({
      to: to,
      bcc: bcc,
      replyTo: replyTo,
      subject: subject,
      text: text,
      html: html,
      name: name,
    })
    return out.setContent(
      JSON.stringify({ ok: true, emailed: true, kind: kind })
    )
  } catch (err) {
    return out.setContent(
      JSON.stringify({
        ok: false,
        error: String(err && err.message ? err.message : err),
      })
    )
  }
}

// One email as MIME through the Gmail API: a plain-text part and, when there
// is one, an HTML part. Gmail delivers to the Bcc and strips it from the rest.
function send_(m) {
  var boundary = 'aisafety_' + Utilities.getUuid().replace(/-/g, '')
  var head = ['From: "' + m.name + '" <' + FROM + '>', 'To: ' + m.to]
  if (m.bcc) head.push('Bcc: ' + m.bcc)
  if (m.replyTo) head.push('Reply-To: ' + m.replyTo)
  head.push(
    'Subject: ' + header_(m.subject),
    'MIME-Version: 1.0',
    'Content-Type: multipart/alternative; boundary="' + boundary + '"'
  )
  var parts = [part_('text/plain', m.text)]
  if (m.html) parts.push(part_('text/html', m.html))
  var mime =
    head.join('\r\n') +
    '\r\n\r\n' +
    parts
      .map(function (p) {
        return '--' + boundary + '\r\n' + p
      })
      .join('') +
    '--' +
    boundary +
    '--\r\n'
  Gmail.Users.Messages.send(
    { raw: Utilities.base64EncodeWebSafe(mime, Utilities.Charset.UTF_8) },
    'me'
  )
}

// One plain email address, or '' for anything else: no spaces or line breaks
// (a second header), no commas, semicolons or brackets (a second address),
// ASCII only.
function plainAddress_(value) {
  var a = String(value || '').trim()
  return a.length <= 320 &&
    /^[A-Za-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(
      a
    )
    ? a
    : ''
}

function part_(type, body) {
  var b64 = Utilities.base64Encode(body, Utilities.Charset.UTF_8)
  var lines = []
  for (var i = 0; i < b64.length; i += 76) lines.push(b64.slice(i, i + 76))
  return (
    'Content-Type: ' +
    type +
    '; charset=UTF-8\r\n' +
    'Content-Transfer-Encoding: base64\r\n\r\n' +
    lines.join('\r\n') +
    '\r\n'
  )
}

// A header value as-is when it is plain ASCII, else as RFC 2047 encoded words
// of a dozen characters each (short enough for the 75-character word limit).
function header_(s) {
  if (/^[\x20-\x7e]*$/.test(s)) return s
  var chars = Array.from(s)
  var words = []
  for (var i = 0; i < chars.length; i += 12) {
    words.push(
      '=?UTF-8?B?' +
        Utilities.base64Encode(
          chars.slice(i, i + 12).join(''),
          Utilities.Charset.UTF_8
        ) +
        '?='
    )
  }
  return words.join('\r\n ')
}

// Run from the editor to check how "team" mail lands without emailing anyone
// else: the owner's work address only, with the same Bcc to OWNER.
function testTeamSend() {
  send_({
    to: TEAM[0],
    bcc: OWNER,
    replyTo: 'visitor@example.com',
    subject: 'AISafety.com admin mail: team test – ünïcödé ✓',
    text: 'A test of the route the site form uses (work address, Bcc to your Gmail), now from forms@aisafety.com. Nothing to do.',
    html: '<p>A test of the route the site form uses (work address, Bcc to your Gmail), now from <b>forms@aisafety.com</b>. Nothing to do.</p>',
    name: NAMES[1],
  })
}
```
