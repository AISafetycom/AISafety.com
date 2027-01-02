# Local Queue demo: a teammate's decisions and the team's Fable chat

Runs this checkout's `/admin/queue` with made-up rows and three made-up
people, and no Airtable at all, so deciding, and the suggest → From Rob → confirm flow, can
be tried and recorded in a browser without touching the live base. The
team's Fable chat works too, against a stand-in for its server that gives
canned replies, so no server and no model are needed either.

- `fake-airtable.mjs` is loaded into the dev server (`NODE_OPTIONS=--import`)
  and answers every request to `api.airtable.com` from
  `.admin-dev/queue-demo.json`, which it fills from `seed.mjs` the first time.
  It refuses to load unless the token is the demo placeholder, and the server
  also runs with a placeholder base id, so nothing can reach the real base.
- `start.sh` sets those placeholders, blanks every other service the admin
  can reach (Mac agent, mail, Redis, Blob), writes the people into
  `.admin-dev/users.json`, and starts the server. It refuses to run in a
  checkout that has a `.env` file of any kind (`.env`, `.env.local`,
  `.env.development` …).
- `fake-team-agent.mjs` stands in for the team chat's server
  (`src/lib/admin/queue-team-chat.ts`). Like the real one it only calls
  out: it asks the demo server for the requests the page has left, with a
  token sealed under the demo's placeholder secret, and posts each answer
  back in pieces, in the real agent's own formats. As the real one must,
  it checks the site's signature on each request, says it has a request
  before working on it, and never runs one twice. `start.sh` starts it
  (log: `.admin-dev/fake-team-agent.log`). It refuses to run with any
  other secret or beside a `.env` file of any kind, talks only to
  `localhost`, and
  stops by itself three minutes after the demo server has gone, or as soon
  as `.admin-dev/fake-team-agent.pid` is deleted or names a newer one.
- `cookie.mjs` prints the line that signs a browser tab in as one of the
  people.

The people (none is a real account):

| Email                    | Name       | Queue grant                       | Fable chat                        |
| ------------------------ | ---------- | --------------------------------- | --------------------------------- |
| `bryce.demo@example.org` | Bryce Demo | can edit (and Admin admin)        | the owner's (a Mac's): none here  |
| `rob.demo@example.org`   | Rob Demo   | can edit, Bryce checks when asked | the team's, through the demo site |
| `sam.demo@example.org`   | Sam Demo   | can edit, Bryce checks first      | the team's, through the demo site |

Bryce Demo is the chat's owner here (`QUEUE_CHAT_OWNERS`), as the real
owner is on the site: his chat would be the one on his own Mac, which the
demo does not have, so his page shows no chat panel and never calls
`127.0.0.1`. Everyone else gets the team's chat. Started with
`--mac-chat`, the demo also stands in for the Mac's agent (the same script,
on `127.0.0.1:8795`, with threads of its own and a placeholder secret of
its own), and Bryce Demo's page then mounts the Mac chat, called directly,
with the "Mac" dot at the top right.

## Steps

1. Start it from this checkout (port 3471, fresh rows and chat threads):

   ```sh
   sh scripts/queue-demo/start.sh 3471 --reset
   ```

   Add `--no-chat-server` to leave the stand-in for the chat's server off,
   and `--mac-chat` to give Bryce Demo a stand-in for the chat on his Mac.
   Each changes what the server itself is started with, so stop a running
   one first.

   It runs detached through `~/DevServers/devserver.py` when that exists
   (stop it with `python3 ~/DevServers/devserver.py stop 3471`), else in the
   foreground with `next dev`. Use the shell, not the Browser pane's
   `preview_start`: a server started that way could not serve `/admin/queue`
   on 12 November 2026. On Windows, run it from Git Bash. The script hands
   Node `C:/` paths and file URLs there.

2. Print the sign-in lines:

   ```sh
   node scripts/queue-demo/cookie.mjs rob.demo@example.org
   node scripts/queue-demo/cookie.mjs bryce.demo@example.org
   ```

3. Open `http://localhost:3471/admin/login`, and in that tab's console run
   `await fetch('/api/admin/auth', { method: 'DELETE' })` (a cookie left by
   another local server would otherwise win), then paste Rob's line, then go
   to `http://localhost:3471/admin/queue`. To switch to Bryce, paste Bryce's
   line and reload. Cookies don't depend on the port, so two people need two
   browser profiles (or one tab, switching).

4. As Rob, whose press decides a change: apply "Demo: Northgate Policy
   Talk" on Changes (A), and undo it (U). On a change he is unsure about he
   ticks **Bryce checks first** (C) before deciding. An addition has no
   tick: every decision of his on one is checked, which is what the rest of
   these steps show. (Sam has no tick anywhere: all of his are checked.)

   Open "Demo: Harbor City AI Safety Unconference", drop in a
   logo, change a field or the reply, type a note, press **Suggest publish** (or A). The item moves
   to the folded **With Bryce** section, and the card shows "You suggested Publish" with Take back. Try
   **Suggest reject** on "Demo: Crypto and AI Builders" with a reason, and
   **Ask Bryce** on the decided "Demo: Safety Careers Evening" (open it from
   Done today).

   What Rob decides himself, Bryce Demo looks through afterwards: **Rob: 5
   new** beside "done today" (V) lists it, with five made-up lines to start
   from. Opening one checks it off, Tab goes to the next new one, and Esc
   goes back to the list.

5. As Bryce: **From Rob** is the first section on each tab, holding that
   tab's items (Rob's additions under Additions, his changes under Changes,
   his rules under Rules). Open each item: the card
   shows Rob's call and reason above his edits. A confirms the Publish. On
   the Reject, R opens Reject with Rob's reason and decline text filled in,
   and Enter confirms. Answer the question on its card. Each item's History
   keeps both names ("Published · suggested by Rob").

6. To see an item keep itself up to date: as Rob, suggest something; then
   change that row in `.admin-dev/queue-demo.json` by hand (its
   `fld835yJytaSRAuvB`, the verdict, from "Publish" to "Unsure"); then as
   Bryce open the item. It shows the new verdict without a reload, and A or
   R goes. An open item's suggestion is settled only by deciding the item:
   its card has no Dismiss. Dismiss shows only on an item that was closed
   some other way while the suggestion waited, to clear it from the From
   Rob list.

   To send a suggestion back instead: as Bryce, open Rob's suggestion and
   press **Send back to Rob** (or B) with the note box empty. Nothing is
   sent: the box asks "What should Rob change?". Type the note and press B
   again (or Cmd+Enter in the box). The item moves to the folded **With Rob** section. As Rob it
   is under **From Bryce** with the note on top and no Got it; suggest again
   and Bryce's card shows "You sent it back first" with the old note.

   To hand Rob an item nobody has suggested on: as Bryce, open any item
   with nothing from Rob on it and press **Note** (or Z). Type the note
   and press **Send to Rob** (or Cmd+Enter in the box). The page moves on,
   and the item waits folded under **With Rob** ("Note for Rob" on its
   row). As Rob it is
   under **From Bryce** with "Note from Bryce" on the card; suggest a
   decision and Bryce's card shows "You sent a note first" with it.

   To reply to the note instead: as Rob, press **Reply to Bryce** on that
   card (or Z, or Ask Bryce in the bar). The question goes to Bryce's From
   Rob with the note above it. Bryce answers; Rob's card shows the note,
   the question and the answer, still with no Got it, and Reply to Bryce
   asks a follow-up that keeps the first question too.

   What was said stays in sight after **Got it**: as Rob, ask a question,
   have Bryce answer it, and press Got it. Both still see the answer above
   the item's fields, and when Rob then suggests or asks again, Bryce's
   card has the question and answer on it. The same goes for a note whose
   suggestion Rob takes back.

   To leave a note without handing the item on: in the same box press
   **Keep here** instead. The item stays where it is, with "Your note"
   above its fields (Rob's card shows it as "Note from Bryce"), and its
   History says "Left a note".

   Screenshots: paste one into the Note box, Reply to Bryce or the answer
   box (⌘V), drop a picture on it, or press the paperclip in its corner.
   Up to four go with what is written and show under it, each opening full
   size on a click. The demo has no picture store, so they are kept in the
   row as data: links; the live site stores them on Blob under
   `queue/notes/`.

   Words kept: type half an answer, open another item and come back, or
   reload. It is still in the box, until it is sent.

   Dictation, with `--mac-chat` only: every big text box has a mic in its
   corner (⌘D with the cursor in the box). The stand-in for the Mac hears
   nothing: any sound gives the words of a made-up sentence, more of them
   the longer it goes on.

   Map: search for `Foundations Lab` and open it under Listings. The map
   sits under its fields, open where its logo is. Drag the logo: it saves
   as it is dropped, with Undo beside it. Bryce Demo may edit the map, so
   the other logos drag too; Rob Demo only moves the listing opened. "Demo:
   Retired Theory Circle" has no place yet: click the map, or let it be
   placed in its area.

   Communities map (it needs the internet, for the map itself): under
   Additions, "Demo: Thames AI Safety Group" has no spot yet: click the map,
   or press **Place it in London, UK**. Under Changes, "Demo: Northside
   Alignment Meetup" moves from Oxford to Reading, with a gray pin where it
   is now. The tab **Editors › Communities map editor** has all of them on
   one map. "Demo: Maple AI Safety Meetups" and "Demo: Lakeside AI Safety
   Circle" are on the very same spot there: zoom all the way in to tell them
   apart.

7. Start again from the seed at any time by deleting
   `.admin-dev/queue-demo.json` (the next request writes a fresh one), or by
   running `start.sh` with `--reset`. The server's log names every write
   (`[queue-demo] PATCH …`).

8. The team's Fable chat, as Rob. Open "Demo: Harbor City AI Safety
   Unconference" and press C (Bryce checks first): the chat box is under Fable's verdict (F puts the cursor
   in it). Type `Can you shorten the description?` and press Enter. The
   reply streams in, then two cards land by themselves: the new
   Description goes into the item's edit box ("Applied – goes with your
   suggestion", with Undo edit) and the new reply into the reply draft.
   Nothing has reached the site: press **Suggest publish** and the edits
   travel with the suggestion, for Bryce to confirm in step 5. While that
   suggestion waits, the chat's cards read "Take back your suggestion to
   use this". Other things to try:
   - Reload the page mid-reply (say `slow` for a long one): the panel says
     Fable is still answering and the reply lands when it is done.
   - Say `slow`, then send a second message while it is being written: it
     waits its turn ("You · waiting", with Remove) and is answered next.
     The round button stops the reply being written.
   - Paste a screenshot or drop a file: up to 2.5 MB of files a message
     here; a bigger one is refused with a line saying so.
   - **Start over** clears the thread. A dictation mic is not there: that
     is the Mac chat's.
   - The server offline: delete `.admin-dev/fake-team-agent.pid` (the
     stand-in stops within two seconds). A minute later the panel says the
     chat's server is offline, and a message sent anyway ends after 30
     seconds with "The chat's server isn't answering. Try again in a
     minute." Start it again with
     `node scripts/queue-demo/fake-team-agent.mjs 3471 >> .admin-dev/fake-team-agent.log 2>&1 &`;
     the note goes with the page's next refresh, within a minute.
   - Sign in as Bryce (step 3): no chat panel and no "Mac" dot, because his
     chat is the one on a Mac. With `--mac-chat` he has both, his page
     calls `127.0.0.1:8795` itself, and nothing of his goes through the
     site's relay; his cards read "Applied – goes with Accept".

9. A change proposed in the chat. The team's chat never changes a
   published listing itself: it files the change as an item of its own.
   "Demo: Safety Careers Evening: description" is one, in the Requests
   section on the Changes tab, with the chat's icon, "Queue chat" as its
   source, and its words under "Proposed in the Queue chat · by Rob Demo".
   It is decided like any change (Rob suggests, Bryce confirms).

10. A rule from a teammate's chat, on the Rules tab: "Queue chat lessons:
    how to write dates". Its card is drawn from the rule's edits, which is
    what Apply writes ("Exact wording", "In Queue/chat-lessons.md"), and
    not from the words written about them: those sit under "The chat's own
    description". Here the description speaks only of dates, while the
    edits also add a line about times, and the card shows that line.
    The chat that proposed it is Rob Demo's, but rules are view-only to a
    teammate: signed in as Rob, its card has no buttons except **Note for
    Bryce** (Z). It waits for the decision on its item, so only Rob sees it
    until then, or until he leaves a note on it. Signed in as Bryce, it
    reads "Proposed in Rob's Fable chat". A click on the exact wording opens it
    for typing, as it will be written in the file; Enter (or a click
    elsewhere) saves it on the rule, Esc puts the saved words back, and the
    heading then says who edited it. Apply goes with the typed words.

11. What is applied is what you saw. Open the change from step 9, then
    change its proposed value by hand in `.admin-dev/queue-demo.json` (in
    the row `recDEMOQUEUE00006`, the `"to"` inside its
    `fldgl9Ny2jnu8T0Da`). Leave the tab and come back, or wait a minute:
    the page shows the new value by itself. Change it again and press Apply
    at once, before the page has read it: nothing is applied, the toast
    says "Not applied · The changes were updated just before you pressed.
    Have another look.", and the item shows the new value. The next press
    goes. Reject and Review again always go, since they apply
    nothing. The same holds for a rule's edits.

12. An addition is published as you saw it. As Bryce, open "Demo: Harbor
    City AI Safety Unconference" on the Additions tab, then change its
    unpublished record by hand in `.admin-dev/queue-demo.json` (under
    `records`, the table `tblXbN9swwldwq8f7`, the record
    `recDEMOEVENT00001`: its `Description`, say), and press Publish at
    once. Nothing is published: "Not published · The listing was updated
    just before you pressed. Have another look." Open the item again (the
    toast's Open): it shows the record as it is now, and the next Publish
    goes.

13. Decisions wait for the chat. As Rob, open an addition, say `slow` in
    the chat, and press **Suggest publish** (or A) while the reply is being
    written: the page moves on, the item's row says "after Fable's reply",
    and the toast says "Suggests publish once Fable's reply is done", with
    Undo. Open the item again and it says the same, with Cancel. When the
    reply ends, the page reads the item and its record again and the
    suggestion goes. Until you read that reply the item sits under **Fable
    chats** (a reload keeps it there); once you have opened it and moved
    on, it goes to the folded **With Bryce**. On another addition, say `verdict` instead, press A
    at once and open the item again while it waits: the reply changes the
    verdict, so nothing is suggested, and the item is back in the list with
    "Not suggested: Fable's reply changed this item after you decided".

14. Rob sees what Bryce decided. As Rob, suggest Publish on three additions
    (step 4). As Bryce, open each: under Rob's call is a box for a note to
    Rob. On "Demo: Harbor City AI Safety Unconference" change a word in the
    description, type a note, and press A. On "Demo: Crypto and AI
    Builders" reject it with a different reason than Rob's, with a note.
    Publish the third as it is, with no note. As Rob, reload: the line
    "Bryce went with your suggestion · 1" lists the plain one, and **From
    Bryce** holds the other two ("Bryce published, with changes · note").
    Each card shows the decision, Bryce's note, and what Bryce changed from
    Rob's version (the description word by word, the reject reason as old
    → new). **Got it** clears a card or the line, and writes nothing to
    History, where the note and the changes stay ("Changed from Rob's"). As
    Bryce, the same item in Done today says "You decided", "Your note to
    Rob" and "Rob hasn't read this yet". Fix a published item from Done
    today, and the change goes to Rob under "Changed after it went live".

    A logo Bryce changed is on the card too, read from the item's History.
    The demo has no picture upload and no Fable of Bryce's, so add the line
    by hand between Rob's suggestion and the Publish, in the row's
    `fldjRsqYJAwR6CXpA` in `.admin-dev/queue-demo.json`:

    ```json
    { "at": "<now>", "by": "Bryce Demo", "did": "fable", "fields": ["Logo"] }
    ```

15. One change on several listings: as Rob, open "Demo: Northgate Winter
    Social" (its logo) on Changes. Under the change is "Same change on 5
    other listings", with **Suggest apply 5 of 6**: Fable is unsure about
    the Book Club's, so that one stays behind. Press it, then Take back all
    in the notice, or leave them. As Bryce, open any of the five and press
    **Apply 5 of 6**; Undo all (or U) puts every logo back, and Done today
    still undoes each by itself. The host name on three of the same events
    is a second group. To see one fail, change its proposal in
    `.admin-dev/queue-demo.json` by hand after the page has loaded.

16. The Newsletter hold: as Bryce or Rob, open "Demo: Evals Reading Group"
    (Site only) and "Demo: Harbor City AI Safety Unconference" (Not held)
    on Additions. The choices sit above the name. Click one, or
    press N to step through them; ⌘Z takes it back. On "Demo: Safety
    Careers Evening" in Done today a click saves at once and N does
    nothing. A change to an event has the choices too, and they go out with
    Apply.

/admin/users shows Rob's card with "Bryce checks first" ticked; unticking it
or ticking it again writes the change to the log with the old and new value.

The stand-in's replies are canned: the first message on an item, or one
that mentions the description, the wording or the reply, gets an `edits`
block (and a `reply` block on an item with a reply draft); `slow` gets a
long reply; `verdict` gets a new verdict, which the page writes onto the
item with a History line naming whose chat it was ("Fable changed the
verdict in Rob's chat"; the owner's own chat leaves none); anything else a
short answer. The threads are kept in
`.admin-dev/queue-demo-chat.json`, and `--reset` clears them.
