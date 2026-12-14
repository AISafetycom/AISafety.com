# Admin mail script

The Google Apps Script web app that sends the admin's emails (who asked for access → the owner; you're approved → the person; the donation guide was published by someone else → the owner, at most once a day; Anthropic refused the chatbot's key → the owner, once per outage, also as "digest"; a correction, feedback or a message came in through the site's own form, the newsletter watch found a problem, a newsletter approval may have gone out despite an error, or the newsletter signup boxes passed 100 signups in a day (at most once a day) → kind "team" (the newsletter mail since 10 December 2026, so Rob, who writes the newsletters, gets it too): the team's work addresses, with the owner's Gmail on Bcc, because the owner's work address forwards to that Gmail and Gmail drops a forwarded copy of mail it sent itself). Same pattern as the hackathon forms (`docs/hackathon-signup.md`): a standalone script in the owner's Google account, deployed as a web app executing as the owner with access "Anyone", called by `src/lib/admin/mail.ts` with a shared secret. Env: `ADMIN_MAIL_SCRIPT_URL` (the /exec URL) and `ADMIN_MAIL_SECRET`.

The secret below is a placeholder; the deployed copy carries the real one. Redeploy after edits: paste, Cmd+S, Deploy → Manage deployments → new version (the URL stays the same).

```js
// AISafety.com admin mail — Google Apps Script web app.
// Sends the admin's emails from the owner's Gmail:
//   kind "request"  → to the OWNER only: someone asked for access
//   kind "approved" → to the person: they can sign in now
//   kind "digest"   → to the OWNER only: the donation guide was published
//   kind "team"     → to the TEAM only: the site's correction and feedback form
// The site (src/lib/admin/mail.ts) POSTs JSON {secret, kind, to, subject, text,
// html}. Anything without the shared secret is refused. Deployed as a web app
// executing as the owner, "Anyone" may call it (the secret is the gate).

var SHARED_SECRET = '__SECRET__'
var OWNER = 'bryceerobertson@gmail.com'
// The team's work addresses. The owner's work address forwards to OWNER, but
// Gmail drops a forwarded copy of mail it sent itself (it would sit in Sent
// only, never the inbox), so "team" mail also goes to OWNER as a Bcc: that
// copy is the one in his inbox.
var TEAM = ['bryce@aisafety.com', 'rob@aisafety.com']
var SENDER_NAME = 'AISafety.com Admin'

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
    var subject = String(data.subject || '').slice(0, 200)
    var text = String(data.text || '').slice(0, 20000)
    var html = String(data.html || '').slice(0, 60000)
    var bcc = ''
    if (kind === 'request' || kind === 'digest') {
      // Never anyone but the owner, whatever the request says.
      to = OWNER
    } else if (kind === 'team') {
      // Never anyone but the team, whatever the request says.
      to = TEAM.join(',')
      bcc = OWNER
    } else if (kind !== 'approved') {
      return out.setContent(JSON.stringify({ ok: false, error: 'bad kind' }))
    }
    var goodTo = kind === 'team' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)
    if (!goodTo || !subject || !text) {
      return out.setContent(JSON.stringify({ ok: false, error: 'bad input' }))
    }
    // The quota counts recipients, not emails.
    var recipients = kind === 'team' ? TEAM.length + 1 : 1
    if (MailApp.getRemainingDailyQuota() < recipients) {
      return out.setContent(
        JSON.stringify({ ok: true, emailed: false, error: 'quota' })
      )
    }
    var mail = {
      to: to,
      subject: subject,
      body: text,
      htmlBody: html || undefined,
      name: SENDER_NAME,
    }
    if (bcc) mail.bcc = bcc
    MailApp.sendEmail(mail)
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

// Handy while setting up: run once from the editor to trigger the
// authorisation prompt and prove sending works.
function testSend() {
  MailApp.sendEmail({
    to: OWNER,
    subject: 'AISafety.com admin mail: test',
    body: 'If you can read this, the admin mail script can send from your Gmail.',
    name: SENDER_NAME,
  })
}

// Run from the editor to check how "team" mail lands without emailing anyone
// else: the owner's work address only, with the same Bcc to OWNER.
function testTeamSend() {
  MailApp.sendEmail({
    to: TEAM[0],
    bcc: OWNER,
    subject: 'AISafety.com admin mail: team test',
    body: 'A test of the route the site form will use (work address, Bcc to your Gmail). Nothing to do.',
    name: SENDER_NAME,
  })
}
```
