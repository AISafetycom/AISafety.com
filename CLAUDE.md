# AISafety.com

## What this is

The code behind [aisafety.com](https://aisafety.com): a Next.js 16 (App Router) + TypeScript site on Vercel. It is a directory of AI safety resources across eleven resource pages (events, training, field map, communities, self-study, jobs, funding, media channels, advisors, donation guide, founder toolkit), all fed from one Airtable base. Around that sit a chatbot, a public read-only Data API, first-party analytics, and a password-gated admin area.

The site was migrated from Webflow in 2026 and the migration is finished. **The code is the source of truth now.** `backup/` is the old Webflow snapshot, kept only for reference until issue #297 removes it. Do not copy from it, and do not treat the live site as a spec to replicate.

Nearly all code here is written with Claude Code, reviewed by a non-technical owner (Bryce) and a designer (Melissa). That shapes how to work: explain changes in plain English, keep diffs focused, and flag design decisions rather than making them silently.

## Where things live

```
src/app/                 one folder per route (page.tsx + page.module.css)
src/app/api/v1/          public Data API (docs/api.md)
src/app/api/track        first-party analytics beacon (public, length-capped)
src/app/api/assistant    chatbot streaming endpoint + conversation log
src/app/admin/           admin area: analytics, chatbot log + playground, map editors, preview, newsletter
src/components/          shared UI (cards, filters, nav, footer, search, chatbot widget)
src/lib/data/            Airtable data layer: one file per table, one getX() per page
src/lib/api/             Data API plumbing (endpoint registry, filters, response envelope)
src/lib/assistant/       chatbot: prompt.ts, tools, catalog, rate limit, model pins
src/lib/analytics/       event store (Upstash Redis in prod, NDJSON file locally)
src/lib/admin/           admin-only helpers (auth, map editors, newsletter approval)
src/lib/site-pages.ts    title + description + icon for every public page
src/proxy.ts             reports AI-assistant fetches to Matomo
src/app/globals.css      the design system (see CSS below)
scripts/                 build-time checks (icon sizes, preview keys) and the style check
docs/                    css-guidelines, api + changelog, architecture notes
```

## Airtable is the database

- **Reference fields by permanent field ID, never by name.** Each data file has a `FIELD` map of IDs with the field name as a comment, and records are fetched with `returnFieldsByFieldId`. Renames in Airtable then cannot break the site. If you change a helper's signature, grep every call site.
- **Only records with Publish? checked and Hide? unchecked are live** (`publishedFormula` in `src/lib/data/airtable.ts`). Code never sets those two fields on its own: only a person's press in the Queue does. The site's only Airtable writes are the admin's Field map editor (x and y, or Scale) and communities map editor (Latitude and Longitude), the chatbot conversation log, the admin's annotations on that log, the Queue's decisions (also made from /admin/newsletter, when the owner presses Fix on a listing in a waiting email that Broom flagged) and fields the owner fixes on a listing after the Queue has published or changed it, fields someone who works the Queue edits on any listing its search finds (`/api/admin/queue/listing`), a listing's field(s) behind any line of a newsletter card (Name, Description, link, status and deadline, dates, location, options such as Who can apply) when the owner edits that line and presses "Use this … on the site too" (`src/lib/admin/newsletter-site-rows.ts`), a listing's Newsletter tick (cleared) when the owner removes its card from a newsletter draft, with its Newsletter hold set to "Site only" when they choose "Never put it in a newsletter", and, when they put the card back, the tick set again and the hold that removal replaced restored (any other hold stays), a new row in Site corrections, Site feedback or Contact when a visitor sends the site's correction, feedback or contact form (`/api/site-feedback`; only on the live site, elsewhere it is logged), a new unpublished row, with its logo, in a resource page's own table when a visitor suggests a listing (`/api/suggest`; the same live-site rule), and a new row in Site corrections when someone who works the Queue files a change from a listing's card with "Change a listing" (`/api/admin/queue/change-request`; the same live-site rule).
- **Never put a raw Airtable attachment URL in a page or API response.** They expire within hours. Attachments are mirrored to Vercel Blob and the Blob URL is what gets served.
- **Pages are prerendered at build time; runtime readers use an hourly cache** (`unstable_cache`, tag `airtable-records`). A Vercel cron calls `/api/check-rebuild` every minute; when a published row has changed it clears that cache and triggers a redeploy through a deploy hook, so an Airtable edit reaches the live site in about two to three minutes. Preview mode (`/admin/preview`, Next Draft Mode) bypasses the caches for that admin only.
- **Airtable allows five requests per second per base.** Don't add uncached Airtable reads on request paths; go through `fetchAirtableRecords` and the existing data functions.
- **Contributor mode:** with no Airtable credentials the dev server reads the live Data API instead, so anyone can run the site locally (see README).
- **A new single- or multi-select field gets a distinct color for every option** in the step that creates it, since the API can't change option colors later. Where the options mirror something on the site, match the site's colors (for example the Events Type pills in `src/lib/event-types.ts`).

## Copy and content rules

- **American English** everywhere on the site, even though the owner writes NZ English.
- **Dates are DATE MONTH YEAR** ("4 February 2026"). Use the helpers in `src/lib/format-date.ts`.
- **Neutral voice:** "The directory lists…", never "our directory" or "we list". Don't push jobs on the homepage.
- **Locations:** "USA", never "US". Multiple places in one facet join with " & ", never a comma.
- **Never change a URL slug.** If a path must move, keep the old one working with a redirect in `next.config.ts`.
- **Page titles and descriptions live in `SITE_PAGES`** and reach `<head>` through `pageMetadata()`. Don't add a page-level `openGraph` block: it hides the route's generated link-preview card (the comment in `src/lib/page-metadata.ts` explains why). When naming a resource page for outside readers (reports, newsletters, funders), use its title from `SITE_PAGES` ("Training programs" for /training, not "Training").
- **Outbound links to other sites get UTM tags** through `withUtm()`. Stored URLs stay clean; analytics records the clean URL.
- **Renaming a filter or button? Keep its analytics name stable** (the `trackingTitle` prop) so dashboard history isn't split.
- **Dashes:** new copy uses spaced en dashes ( – ), never em dashes, even where older copy on the page has em dashes. Don't sweep the old ones unless asked.
- **No ellipses to make text fit.** End at a sentence or rewrite it shorter.
- **Every card on a page works the same way.** No mix of linked and unlinked cards, and no field, element, or wording on one card only. A single listing's problem is solved by a rule for the whole page or not at all, and a computed status uses the same words as every other card (for example "Not accepting applications").
- **Logos on cards, tooltips, and maps load straight away**, never lazily or on demand, so a card never shows without its logo. If page weight is a problem, make the logo files smaller instead.
- **Pages and documents made for AISafety.com** use plain, factual copy (no sales tone, slogans, or persuasive headers; buttons name the thing, such as "Application form") and the site's own look: the dark teal background, Inter 300, the teal accents, and the real logo.
- **When the homepage's featured event changes,** also replace the "Attend an event" card's background photo with one of the new event's city: a landscape photo with a calm left side, where the headline sits. For an online event, ask which photo to use.

## CSS: reuse, never recreate

Read `docs/css-guidelines.md` (Melissa's rules) before writing any styles. In short:

- `globals.css` is the design system: variables for every color, pre-styled `h1`–`h3` and `p`, and utility classes for typography, spacing, layout and color. Buttons are the `<Button>` component (`src/components/Button.tsx`). Use them first. Never hardcode a hex value or add a new variable.
- New classes only when utilities can't do it, in `ComponentName.module.css` or `page.module.css`. Rarely `globals.css`, and only for something truly reusable.
- If a shared component looks wrong, fix its shared definition (for example `<Button>` in `src/components/Button.tsx`) so every instance is fixed at once. No one-off overrides.
- **Use an existing component before building anything.** Look in `src/components/` first (`<Button>`, `<Icon>`, `<Tooltip>`, `<Popover>`, `<TextField>`, `ListingCard`, `FilterDropdown`, `PageHeader`, `StickyBar`, and the rest). If one nearly fits, add a prop to it instead of copying it or building a look-alike. Say in the PR description which components you reused. This is Melissa's ask: follow the design system and always use components when possible.
- Diagnose before fixing. The right CSS fix is usually fewer lines, not more.
- **An automatic check holds new code to these rules.** `npm run check:styles` fails when a change adds, on a user-facing page: a hard-coded color, a new variable, a `font-size` / `font-weight` / `font-family`, a hand-written `box-shadow`, a breakpoint other than 991px, hand-written spacing (`padding`, `margin`, `gap` in px) or flex (in `src/components/`, only spacing off the scale such as `45px`), a new class that only repeats `globals.css` classes, an inline `style` color, font, spacing or flex, or a hand-styled button. It runs by itself after Claude edits a `.css` or `.tsx` file (`.claude/settings.json`), on every commit, and in CI. Each message names the class or component to use instead: do that. Don't work around it, and don't add an exception without Melissa's ok (`docs/css-guidelines.md`, "The automatic check").
- **An independent design review comes before every push.** The script judges only what a script can, and the session that wrote the code grades it kindly. So a branch that changes what visitors see (a `.css` or `.tsx` file outside the admin area) or one of Melissa's own files (the guide, the checklist, the script's rules) is reviewed before `git push` or `gh pr create` by a fresh subagent that did not write it, against `docs/css-guidelines.md` and `docs/design-review-checklist.md`. The checklist says how a review runs. Never review your own work, never use a fork of your own session, and tell the reviewer nothing about what you think of the change. Fix each finding and have the change reviewed again, or keep it and say why in the pull request. On the owner's Mac a hook enforces this: it refuses the push until a review of that exact styling is recorded, and `python3 ~/scripts/design_review.py brief` prints the reviewer's brief. Without that tool, give a fresh subagent the checklist's "How a review runs" as its task.
- **The checklist grows only when Melissa asks.** Most of her corrections are about one piece of one page: fix them in that pull request and stop there. When she says a correction should become a rule, the same pull request adds one line to `docs/design-review-checklist.md`, or a rule with a test to `scripts/style-rules.mjs` when a script can judge it. Changes to the guide, the checklist, the script's rules or `globals.css` need her sign-off: list them in the pull request.
- **The admin area is exempt.** These rules, the check and the review cover what visitors see. `src/app/admin/` and `src/lib/admin/` are left alone. Melissa checks only what normal visitors see (Bryce, 11 December 2026): an admin tool drawn on a public page for signed-in team members only (a pill or form there) is not hers to review, and neither is a change to a shared file that a visitor cannot see (a hidden attribute, a loader that renders nothing).

## Errors: never silently fail

- Don't catch and ignore exceptions, don't substitute defaults for invalid data, don't skip failed items without logging.
- Throw with a clear message; let the build fail loudly on malformed data; use `console.warn` for recoverable issues.
- The one deliberate exception is analytics: the tracking beacon, the Matomo ping, and chatbot logging are fire-and-forget and must never break a page. Say so in a comment wherever you swallow one of those.

## Chatbot

- The system prompt lives in `src/lib/assistant/prompt.ts` and is edited only in code. Bump `PROMPT_VERSION` on any meaningful prompt change so logged conversations stay attributable. Try drafts in `/admin/chatbot/playground` before shipping.
- Model IDs are pinned in `src/lib/assistant/models.ts`, one place only.
- The bot recommends only resources the site lists. Don't add off-site fallbacks.
- Logging happens after the response is sent (`after()`), never on the streaming path.
- **Delete your own test conversations** once a check is done. Every chat with the bot, on localhost, a preview, or the live site, writes a real row to the conversations log. Delete only the ones you made, found by their session id or the text you typed.

## Analytics

- Two systems: Matomo (script in the root layout, plus `src/proxy.ts` for AI-assistant fetches) and the first-party store in `src/lib/analytics/events.ts` behind `/api/track`, shown at `/admin/analytics`.
- New event kinds go in `ALLOWED_EVENT_TYPES`; every field the beacon accepts is length-capped. Keep it that way.
- Newsletter link clicks are counted separately, server-side, by `/api/nl` into their own Upstash hashes (`src/lib/newsletter-clicks.ts`), and shown on /admin/analytics' Newsletters tab.
- **Never delete anything under `newsletter/` in the Blob store.** Every sent email's links (`newsletter/links/`), card data (`newsletter/cards/`) and images live there for good.
- **Every new interactive feature** (a search, filter, button, panel, or form) ships with first-party analytics events in the same pull request: opens, the action taken, and empty or failed results, plus an /admin/analytics panel where it fits. Check the events fire on localhost and say in the pull request what is recorded.
- **Every change to what visitors see gets an impact check.** Before merging, take before screenshots and a baseline from the live site; about four weeks later, check again. Verdicts follow fixed thresholds (Up or Down at 95%, Probably at 90%, otherwise About the same) and are never rounded up.

## Admin area

- People sign in with Google; each has one boolean per area (`src/lib/admin/access.ts`). A new admin page must start with `await requireAccess('<area>')` (`src/lib/admin/auth.ts`) even though its layout checks too: a client navigation renders the page without the layout. API routes check the specific capability themselves, never just `isAdmin()`.
- `/admin/queue` is the owner's review inbox for proposed directory changes (docs/architecture.md, "Queue"). Bots write the rows on the owner's Mac; the site only decides them. Nothing there may ever auto-apply. The one exception, at the owner's request (19 Nov 2026): Fable's field-check fixes, which the Mac writes straight onto an unpublished suggestion; publishing it is still his click.
- "Change a listing" lets people who work the Queue (its "can edit" ticked, with or without a check by Bryce) file a change from a listing's card on the public pages (docs/architecture.md, "Change a listing"). It never writes to a listing: the request becomes a Queue item. Who filed it is noted in Upstash (`src/lib/admin/change-filed.ts`), never taken from the row's words, which a visitor could type into the public form. Its code must stay out of what visitors download: only `ChangeListingLoader` is in the public bundle, and it fetches the tool for a browser the Queue page has marked.
- A teammate on the Queue is on one of two grants (docs/architecture.md, "Queue"): "Bryce checks first" (every decision is a suggestion) or "Bryce checks when asked" (they decide, and tick the ones he should check). How a press on one item goes is `modeFor` (`src/lib/admin/queue-check.ts`); whether someone is a teammate at all is `isTeammateMode`. Never test for `'suggest'` alone. Rules are view-only to a teammate on either grant, but for a note to Bryce (30 December 2026).
- **Big text boxes take dictation** (Bryce, 22 December 2026). In the Queue use `DictatedBox` (`src/app/admin/queue/DictatedBox.tsx`), never a bare `<textarea>`. Words typed for someone and not sent yet are kept with `useKeptWords`, so moving to another item or reloading never loses them.
- **Internal notes is always the last field shown** (Bryce, 24 December 2026). Anything in the Queue that lists a listing's fields passes them through `notesLast` (`src/lib/admin/queue-fields.ts`), so a new Airtable column lands above the notes.
- Keep admin writes narrow and explicit. The Field map editor accepts only x, y and Scale and rejects any other key; follow that pattern.
- **No sign-in logs, presence indicators, or per-person activity feeds.** Crediting people on the work itself (who rated, labeled, or noted something) is fine. The one exception, at the owner's request (30 December 2026): the owner's own look back at what a teammate decided in the Queue without a check. It lists listings and decisions, never when someone was there.

## Public Data API

- `/api/v1` is a thin skin over the `getX()` functions, so data shaping belongs in `src/lib/data`, never in the API layer. `docs/api.md` describes it; `docs/api-changelog.md` records changes. Breaking changes go to `/api/v2`, never into v1.

## Checks before you commit

```bash
npm run type-check
npm run lint
npm test
npm run check:styles
```

- `npm run build` runs the vitest suite first, then builds. Husky runs lint-staged, the icon-size check and the style check on every commit.
- Pure logic (ordering, formatting, parsing) goes in a dependency-free `src/lib` module with a vitest test next to it, following `training-order.ts` and `featured.ts`.
- Browser smoke tests live in `e2e/` (Playwright): every public page renders without runtime errors and with its listings, and every Data API endpoint answers. Run them against a production build with `npm run build && npm run test:e2e`. They need no credentials.
- Verify visual changes yourself in a real browser on localhost, at desktop and mobile widths. Compare against the design rules, not against the old Webflow site.
- **Tapping a text box never zooms the page in on an iPhone** (Bryce, 30 December 2026), in Chrome and inside other apps as well as in Safari. `IosZoomLimit` in the root layout does this for every page, new ones included, and `e2e/ios-zoom.spec.ts` checks it. A phone fix that covers only one browser isn't finished.
- **CI** (`.github/workflows/ci.yml`) runs type-check, lint, unit tests, a production build and the smoke tests on every pull request and every push to `main`, plus the style check on every pull request. A red check means the change is not ready; fix it rather than merging around it.

## Git and pull requests

- **A new user-facing feature idea comes with four short lines** before it goes to Discord, a build, or a pull request: the user problem (as a moment in a visitor's journey), the evidence for it, one line of real downsides, and a link plus screenshot of a well-designed version on another site. No evidence means don't post it yet. Small features go ahead once Melissa is ok with them; bigger ones are discussed with her first.
- Branch from up-to-date `main`. Never push to `main` directly; open a pull request.
- Commit subjects describe the user-visible change, in the present tense, often prefixed with the page: "Jobs: show each location on its own line".
- PR body: one or two plain-English sentences on what changes and why, then bullets for the details. No "Test plan" section. When a change goes beyond what was asked (a layout choice, dropped headings), say so and flag it for design review.
- A pull request that changes what visitors see, or one of Melissa's own files, has a part headed **"For design review (Melissa)"**. It lists every change to how an existing page looks or behaves (however small, and including the side effects of changing a shared class or component), the judgment calls only she can settle, any design review finding left unfixed with the reason, and any change to her own files (the guide, the checklist, the script's rules, `globals.css`). Only what she needs to look at or decide goes in it, and a part with nothing in it is left out. Nothing that only signed-in team members see goes in it, even when it is drawn on a public page, and such a change never waits for her.
- **A pull request that needs design review also gets a short message in #design-and-product on Discord:** the link, one line on what it is, only the questions she needs to answer, and a line naming anything that changed elsewhere on the site as a side effect. A GitHub review request alone isn't enough.
- End the PR body with a single attribution line: 🤖 Generated with [Claude Code](https://claude.com/claude-code)
- A PR merges only when both CI jobs are green and the branch is up to date with `main`. GitHub enforces this; use the "Update branch" button rather than merging by hand.

## Contributing from a fork

Most contributors, including everyone at the September 2026 hackathon, don't have write access. Work in your own fork and open a pull request against `main`. Several people are working at the same time, so these rules are about not stepping on each other.

- **No secrets needed.** `nvm use && npm install && npm run dev` runs the site in contributor mode from the public Data API. You don't need the Airtable token, and nobody will send it.
- **One change per pull request, kept small.** Branch from a fresh `main` for each one. A small PR merges in minutes; a large one waits and collects conflicts.
- **Stay out of the shared files unless the task needs them.** That is where conflicts happen: `package.json` and `package-lock.json` (don't add a dependency without asking first), `src/app/globals.css`, `src/app/layout.tsx`, `src/components/Navigation.tsx`, `src/components/Footer.tsx`, `docs/architecture.md`. Styles go in a `.module.css` next to your component. If the task does need one of them, say so in the PR description.
- **Off limits without asking:** `src/app/admin/`, `src/app/api/` (except a new v1 endpoint, per `docs/development-guide.md`), `src/lib/admin/`, `src/lib/assistant/` and `src/proxy.ts`. They carry sign-in, data writes and rate limits.
- **Before opening the PR** run `npm run type-check`, `npm run lint`, `npm test` and `npm run build`. CI runs the same checks plus the browser smoke tests. If your GitHub account is brand new, a maintainer has to approve the CI run on your first PR; ask if it hasn't happened.
- **Every PR gets a Vercel preview.** A maintainer authorizes the deployment for fork PRs, then the Vercel bot comments the URL. Reviewers look there rather than pulling your branch.
- **A maintainer merges.** Keep the PR up to date with `main` and green, then ask.

## Reference

- `docs/css-guidelines.md` — styling rules, current and authoritative
- `docs/api.md`, `docs/api-changelog.md` — the public Data API
- `docs/claude.md` — development philosophy: keep it simple, collocate, extract only on real reuse
- `docs/architecture.md` — how the pieces fit: data layer, freshness, Data API, chatbot, analytics, admin, crons, env vars
- `docs/development-guide.md` — setup, commands, and recipes for adding a page or an Airtable table
- `README.md` — contributor mode and team setup

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
