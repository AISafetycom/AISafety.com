# Send to Fable

A small Chrome extension for the Queue. When a listing's website blocks
Fable (a bot check like Cloudflare's "Just a moment…", or a login), you open
the site in your own Chrome, click through the pages Fable should read, and
send them to that listing's Fable chat in one go.

Nothing browses by itself. The extension reads only the pages you open, only
on the site you allowed when Chrome asked, and only until you send or stop.
Then it gives that access back.

## Install (once)

Works the same on a Mac and on Windows, in Chrome.

1. Put the `send-to-fable` folder somewhere it can stay, such as your
   Documents folder (Chrome loads it from there every time it starts).
   From a zip: on a Mac double-click it; on Windows right-click it and choose
   Extract All.
2. In Chrome, go to `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the `send-to-fable` folder.
5. Pin it: click the puzzle piece in Chrome's toolbar, then the pin beside
   Send to Fable.
6. Reload the Queue. Each listing's chat now shows **Show Fable the site**
   under the box, beside Start over.

## Use it

1. In the listing's chat, click **Show Fable the site**. A tab opens: click
   **Open … and record**, then **Allow** when Chrome asks.
2. The site opens. If it shows a check ("Verify you are human"), pass it as
   you normally would. Then open the pages Fable should read, and let each
   one load. The toolbar button counts them (up to 30).
3. Send them: **Send to Fable** beside the count in the Queue chat, or the
   toolbar button and **Send**. They go to the listing's chat as one message
   with a `pages-<site>.md` file, and Fable answers.

**Stop** (in the chat or the toolbar button) ends the recording and sends
nothing.

On a site you're already looking at, the toolbar button can also start a
recording: the pages then go to the listing chat you have open in the Queue.

## What it keeps

The text of each page as your browser shows it, its address and title, and
when you opened it. Also up to 6 of the site's pictures, so Fable can check
the listing's logo: those in the site's header, anything named as a logo,
the site's icon and the picture it shares on social media. A bot check's own
page is never kept. The pages stay in Chrome until you send or stop, and go
only to the Queue page you have open.

## After an update

Go to `chrome://extensions` and click the round arrow on the Send to Fable
card.
