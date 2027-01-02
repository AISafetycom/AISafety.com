/** The public listing policy ("What we list on AISafety.com"), as Markdown.
 *  Rendered at /listing-policy and given to the chatbot so it can tell whether
 *  a suggestion would qualify before offering a suggest form.
 *
 *  Canonical copy: ~/Comb/listing-policy.md (it also builds the PDF). When the
 *  policy changes there, paste the new text here. Supported Markdown: #, ##,
 *  ### headings, paragraphs, "- " bullets, **bold** and [links](url). */
export const LISTING_POLICY_MD = String.raw`# What we list on AISafety.com

If we declined a suggestion of yours, or you're wondering whether to send one, this is how we decide.

**A note before you read.** This page is a work in progress. Claude drafted it based on an analysis of what the humans running the site have chosen to accept and decline. Fundamentally, we're trying to reduce the chance of us all dying, and this is our best attempt at drawing the lines that serve that. Our policies will continue to be refined with time.

## What do you mean by "AI safety"?

[Existential or catastrophic risk from AI](https://en.wikipedia.org/wiki/Existential_risk_from_artificial_intelligence), x-risk for short. So the one question, on every page:

**Is this addressing x-risk from AI – above all, x-risk from artificial superintelligence?**

"AI safety adjacent" isn't enough. Listing everything calling itself AI safety would make a much bigger site, and the x-risk slice is what makes this one useful. The work itself settles the topic question, whoever runs or funds it.

Exclusivity isn't required. A significant part of what you do is enough. We judge recent public output (research, events, grants, legislation, talks). A mission line or plans don't count for much, and internal activity on its own isn't enough.

We lean toward work relevant to superintelligence, since we consider this to be the biggest threat. Something serious there clears the bar more easily, and a close call gets the benefit of the doubt.

## What counts and what doesn't?

### Counts

- Technical and theoretical alignment research, S-risk from AI, and gradual disempowerment worked on as a safety problem.
- Governance aimed at catastrophic or frontier AI risk, held to the same content test as technical work: red lines, compute governance, frontier oversight, loss of control, concentration of power, international agreements, model-weight security.
- Security of frontier AI itself: protecting model weights, hardware security, and verification for compute that others run. Enterprise and product security don't count.
- Organizations that support AI safety research, such as by replicating results or building tools for safety researchers.
- Evaluations aimed at safety, including tests for dangerous capabilities, and trackers that show how fast frontier AI is advancing.
- Major rationalist programs and content.
- Cause-general effective altruism orgs, events, and programs that address AI x-risk among their causes.
- Substantive single-author resources on superintelligence alignment. "Personal project" only counts against hobby-scale work.
- Non-English resources that explicitly cover existential risk.

### Out of scope here, whoever hosts it

These are real problems, they're just not what this site covers:

- Bias and fairness, deepfakes, misinformation and AI persuasion, content moderation, surveillance, privacy and civil liberties, child safety, copyright, job displacement and the economic impact of AI, AI for good, and AI literacy about near-term harms.
- Machine ethics and moral-reasoning evaluations, meaning work on whether models judge right and wrong, even when it is framed in alignment or x-risk terms. Work whose own subject is alignment or loss of control and that includes an ethics track is judged normally.
- AI welfare, digital minds, AI consciousness, AI and animals.
- Robot and physical AI safety, meaning whether robots and other embodied systems behave safely.
- "Better futures" work, meaning how well the future goes if humanity survives, even when some sessions cover x-risk. S-risk and gradual disempowerment still count.
- General AI policy, AI diplomacy, and great-power competition or export controls framed as geopolitics.
- The economics of AI, and benchmarks, leaderboards, or evaluations that only measure or push what AI can do.
- Enterprise AI security, AI for cybersecurity, adversarial ML without a safety motivation, and general tech, startup, or venture activity.
- Biosecurity where the interventions are more bio than AI.
- Anything that isn't particularly useful for a reader to be aware of.

Advancing capabilities counts against a listing. The field map shows the major AI companies under their own capabilities category so readers can see the whole field, but capabilities work doesn't earn a new listing: an organization that trains and ships frontier-style models is usually not a fit, even with a safety angle, and building, operating, or supplying compute is capabilities work. So are benchmarks that only measure what AI can do: the more of them there are, the faster capabilities research moves.

## What's the bar for the page I submitted to?

Each page adds its own bar, and seriousness is a separate gate: on topic isn't the same as ready.

**/map** – the field map of key organizations, programs, funders, media, and resources.
- The bar is higher here than for any of our other pages.
- For a young organization, a substantive first piece of work and ties to the field (collaborators or uptake of its work) may be enough.
- A one-person effort can be listed as a resource if the work is substantial.
- We mostly don't list tools and infrastructure for doing research, such as a platform that gives researchers access to models. A tool the field already relies on can still be listed.
- Too narrow a focus fails: a campaign for one plan, a project built around one named system, or an organization whose whole mission is one country's public or policymakers. A research organization with one focused agenda is fine though. There are 200 countries, so exceptions are possible only for the ones that matter most for frontier AI, such as the USA, China, and the UK. National groups belong on /communities.
- New podcasts, blogs, and newsletters go on /media-channels; only the key ones go on the map.

**/events** – conferences, workshops, talks, meetups, hackathons, competitions, and protests.
- General effective altruism conferences are listed.
- Rationalist and forecasting community conferences are listed when a good share of the program is x-risk people, even if the page never says AI safety. A festival where x-risk is a handful of sessions among many isn't.
- A listed community's talk is fine if it's about x-risk, and a meetup around an off-topic talk isn't.
- We also weigh what the speaker actually works on. If their work is in an out-of-scope field (AI ethics, AI welfare) and the event page only hints at x-risk, the talk is out.
- A social counts when it exists so the AI safety community can connect. An event that mainly promotes the host organization (an anniversary or launch party, for example) doesn't, and neither does a session that is mostly the host explaining its own stance, strategy, or theory of change.
- One-off networking or panel events about AI safety are fine even when business or investor oriented.
- Side events of an already-listed conference are generally out.
- A local hub of a hackathon that runs across many sites isn't listed on its own. The main hackathon's listing covers it.
- An event needs a date, or at least the month it runs. A season or a year on its own is too early, unless there's a stated deadline.
- If an event has no public page beyond a sign-up or application form, we don't list it, unless the form describes the event in detail and we can check who runs it.
- Save-the-dates are fine. The page can still be missing its program or speakers, as long as the host, the series, or the title already makes the x-risk link clear. If that depends on a program nobody has seen yet, we wait for it. A save-the-date goes in our newsletter once the details are out, or straight away if it has a deadline or people can already sign up to be notified about it.
- Protests are listed, including a local chapter's own. A local one goes on the site but not in our newsletter.
- A community's first meetup can be listed. After that, its next meetup, in person or online, can go on the site, but not in our newsletter, if it's open to anyone.
- Volunteer actions anyone can join, such as flyering, a stall, or a letter-writing evening, go on the site but not in our newsletter.
- When the same in-person event is held again and again, the first one we list is a normal listing. After that, its next date can go on the site, but not in our newsletter.
- A reading group works the same way. Each session needs a set date and a page anyone can join from.
- An event only for a group's existing members isn't listed, whatever its topic. Approval-required sign-up is fine.
- We also look at the care in an event's own materials – wrong or inconsistent details count against it. An informal event from a group we don't already list has more to prove. This doesn't apply to a local group's meetup that's open to anyone, a volunteer action, or a local chapter's own protest.
- Beyond the rules above, small size alone doesn't hold back an on-topic event. It only counts alongside another problem, such as careless materials.

**/training** – fellowships, courses, bootcamps, immersive workshops.
- If it's really a job (a manager, an open-ended role, or a single position on a careers page), it belongs on /jobs, not here.
- A salary alone doesn't make it a job. A research residency people apply to in intake rounds, where residents pursue their own research for a fixed term, is listed here even when paid.
- A volunteer drive for a campaign isn't listed here, even when it starts with a short training. A program that teaches advocacy or organizing skills is judged normally.
- If a program has no public page beyond its application form, we don't list it, unless the form describes the program in detail and we can check who runs it.
- A program that's only gathering expressions of interest, with no round confirmed yet, is too early.
- So is a program with no dates yet. A confirmed cohort whose applications open later can be listed, even if all it has so far is an interest form, but only once we know when it starts or when applications close. If the program already has a Recurring listing, that listing covers the next round until it has exact dates, a deadline, or open applications.
- A call for mentors isn't a listing on its own. If the program's participant round has dates, we list that round instead, even before its applications open. The round has to be announced to participants – dates that appear only in the mentor call are too early.
- Individual projects or streams within a larger program aren't listed, only the round itself.
- Rationalist or effective altruism programs that aren't labeled AI safety can be listed if the link to the field is real.
- A student group's small program can be listed when people outside the group can apply.
- Standing programs live under the Recurring tab, but each new cohort generally still gets its own dated listing. Courses that re-run every few weeks are the exception: only the first cohort gets a dated listing, and the Recurring entry covers the rest.
- A program can earn a Recurring listing once it has at least two rounds run or announced. One finished round plus an announced next round counts. A first round on its own gets a dated listing only.
- Two rounds aren't enough alone. A Recurring listing also needs a program run at a professional level, so a university group's program has its rounds listed one at a time.

**/funding** – funders, grant programs, and funding platforms.
- The funder must explicitly and demonstrably fund AI x-risk work. Theoretical openness doesn't count, so general funders are out, though their dedicated safety programs are listed.
- Cash only, no API credits or compute. The money has to be the main offer. A small stipend alongside engineering time or compute isn't funding.
- A micro-grant for one narrow task isn't listed, such as a few thousand dollars to write one report on the funder's own project. Small grants for any in-scope work are fine, and so is a well-funded call on a single topic.
- Fellowships where you do the work as part of a program go on /training. A grant-style one (a stipend you can live or work on, no employer) can go here.
- Funders that are closed for now or invitation-only stay on the page, marked as not currently accepting applications or as invite only.
- A funder that has shut down or been inactive for a long time may be removed.

**/communities** – local and online groups people can join.
- A group needs its own joinable space (e.g. a channel in someone else's server doesn't count).
- A chat space for studying one listed course's material is too narrow to list on its own. The course's listing covers it.
- The main question is whether the group addresses x-risk: a multi-cause group where x-risk is only a sliver doesn't clear it.
- We label each group by how much of what it does is about x-risk from AI. At least half is "Main focus is AI safety", and less is "Partial focus on AI safety". Other AI issues, like deepfakes, and x-risks that aren't from AI don't count toward the half.
- Being new isn't held against you, nor is being national. A group that hasn't held its first meetup yet can still be listed, and a site that calls itself pre-launch isn't a strike.
- We look for a home people can find (a site, a join link, or an open discussion space). The bar here is low: a site that calls itself AI safety can be listed even if it's thin, names no organizer, or doesn't mention x-risk, as long as nothing points to another focus, such as AI ethics. A group whose only footprint is a few event pages and a LinkedIn page is marginal but likely to be accepted.
- Local and national effective altruism groups aren't listed one by one. The page links to a map of those groups instead.
- Coworking hubs go here, not on /map, although one that also runs its own programs can earn a /map entry too.

**/self-study** – courses, curricula, guides, and reading lists built to teach.
- A survey of the field or a research agenda isn't a learning resource.
- Jailbreak and adversarial-ML material is borderline.
- It has to be current, and we usually don't add near-duplicates of existing listings.
- A resource built on someone else's reading list has to add a lot of its own. A concept map or summaries of that list usually aren't enough.
- A resource that is mostly AI-written isn't listed.

**/media-channels** – blogs, newsletters, podcasts, YouTube channels, forums, Twitter/X lists, books, and a few standalone articles.
- AI safety has to be a substantial, recurring focus.
- Blogs and newsletters also need some signal of significance e.g. a recognized author or organization, or a reasonable-sized audience (hundreds of subscribers, not dozens).
- An organization's own newsletter or feed isn't a media channel, especially when the organization is already listed. Essays instead of announcements don't change that unless the publication stands apart as its own product.
- A blog or newsletter that mainly sets out one person's own research agenda isn't listed.
- A newsletter or blog focused on one country's AI policy isn't listed, except for the countries that matter most for frontier AI, such as the USA, China, and the UK.
- A feed of teasers pointing at writing elsewhere isn't listed.
- Standalone articles are rare: only canonical, evergreen introductions make it.

**/founders** – incubators, accelerators, fiscal sponsors, venture funds, and tools for starting an AI safety organization.
- Cause-general ones qualify if the organization addresses AI x-risk.
- A fiscal sponsor is listed only when it offers sponsorship as a service of its own, not when it comes only with a funder's grants.
- A directory that mostly lists what our own pages already cover (founder programs, funders, events) isn't added.

**/advisors** – advising services: mostly career advice, plus some help with founding, research, well-being, volunteering, visas, and legal questions.
- Advisers are people you can talk to. An AI chatbot or automated advice tool isn't listed, however good the organization behind it.

**/jobs** – a subset of the [80,000 Hours job board](https://jobs.80000hours.org).
- Vacancies only, internships included: roles tagged as fellowship, course, funding, or volunteering are not listed.
- We don't list jobs at frontier AI capability companies.
- Submit roles to 80,000 Hours directly, using their [Propose a vacancy](https://jobs.80000hours.org/submit-role) form.

**/donation-guide** – a curated guide with no listings.

## Why is X listed when mine isn't?

Sometimes that's a fair point.

- Bars differ by page. A young organization can be on /communities long before it clears /map, and an organization that isn't on /map can still have its programs, events, or grants listed.
- Size isn't the test. We weigh how plausibly the work reduces x-risk, so a small team with a strong theory of change can clear a bar that a much bigger safety effort doesn't.
- Many calls are close.
- Some listings predate today's bar, which keeps sharpening.
- A few are deliberate one-off exceptions.
- We make mistakes. We're a small nonprofit with 1.5 salaried employees.

An existing listing isn't a guarantee, and we review and remove listings often.

## What can I do now?

- **Resubmit when things change** via "Suggest a listing" at the bottom of this page. If the decline was about focus, point us at the output that shows it.
- **Tell us if we misread you.** If we missed x-risk work on your site or picked the wrong page, show us where. Reply to our email or use the "Send us a message" button.
- **Suggest a correction.** If you think another listing shouldn't be there, use "Suggest a correction" on that page and say why.

Last updated: 2 January 2027
`
