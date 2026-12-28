import Image from 'next/image'
import FooterLink from './FooterLink'
import PageLink from './PageLink'
import UpButton from './UpButton'
import Button from '@/components/Button'

export default function Footer() {
  return (
    <footer className="margin-top-192px padding-bottom-24px">
      <div className="container-default">
        <div className="flex flex-col-mobile justify-between gap-32px margin-bottom-128px">
          {/* First footer column. The text inside is 3 grid columns wide, so
              the column itself is 3 wide too. The link columns sit at the
              right edge at their natural width, so whatever the grid has left
              over becomes air between this text and "Help us out". */}
          <div className="width-3-col">
            <div className="width-3-col">
              <Image
                src="/images/logo.svg"
                alt="AI Safety logo"
                width={139}
                height={24}
                className="margin-bottom-24px"
              />
              <p className="paragraph-small padding-bottom-32px">
                We&apos;re a small nonprofit driven by 1.5 salaried employees
                and lots of volunteers. We aim to multiply global AI safety
                efforts through a centralized, comprehensive, and up-to-date
                resource hub.
              </p>
              <Button as={PageLink} variant="clear-border" href="/about">
                Learn more about us
              </Button>
            </div>
          </div>

          {/* The column headings are h2s so screen readers list them as
              sections of their own, not as sub-points of the last heading on
              the page (issue #749). Their look comes from the
              paragraph-small-bold class, not the h2 default. */}
          <div className="flex flex-col-mobile gap-32px">
            {/* Second footer column */}
            <div>
              <h2 className="paragraph-small-bold padding-bottom-16px">
                Help us out
              </h2>
              <ul
                role="list"
                className="paragraph-small flex flex-col gap-8px link-group"
              >
                <li className="flex flex-col">
                  <FooterLink
                    href="/suggest"
                    section="Help us out"
                    label="Suggest a listing"
                  />
                </li>
                <li className="flex flex-col">
                  <FooterLink
                    href="https://airtable.com/appF8XfZUGXtfi40E/pagndDvdya1DSqoxN/form"
                    section="Help us out"
                    label="Suggest a correction"
                    form="correction"
                  />
                </li>
                <li className="flex flex-col">
                  <FooterLink
                    href="https://airtable.com/appF8XfZUGXtfi40E/pageXZp18w3Sqm1Z7/form"
                    section="Help us out"
                    label="Give anonymous feedback"
                    airtablePrefillField="Page"
                    form="feedback"
                  />
                </li>
                <li className="flex flex-col">
                  <FooterLink
                    href="https://www.every.org/aisafetycom?donateTo=aisafetycom#/donate/card"
                    section="Help us out"
                    label="Donate"
                  />
                </li>
              </ul>
            </div>

            {/* Third footer column. Its heading is plain text like the other
                columns' (a heading that is also a link isn't something sites
                do, and it had 1 click in its first month; Melissa, 21 Nov
                2026). The page with every newsletter on it is the last link
                instead. */}
            <div>
              <h2 className="paragraph-small-bold padding-bottom-16px">
                Newsletters
              </h2>
              <ul
                role="list"
                className="paragraph-small flex flex-col gap-8px link-group"
              >
                {/* Each newsletter has a page of its own (signup box, past
                    issues, feed: /newsletter/<key>); Updates' too since it
                    moved from Substack in November 2026. */}
                <li className="flex flex-col">
                  <FooterLink
                    href="/newsletter/events"
                    section="Newsletters"
                    label="AI Safety Events"
                  />
                </li>
                <li className="flex flex-col">
                  <FooterLink
                    href="/newsletter/training"
                    section="Newsletters"
                    label="AI Safety Training"
                  />
                </li>
                <li className="flex flex-col">
                  <FooterLink
                    href="/newsletter/funding"
                    section="Newsletters"
                    label="AI Safety Funding"
                  />
                </li>
                <li className="flex flex-col">
                  <FooterLink
                    href="/newsletter/updates"
                    section="Newsletters"
                    label="AISafety.com Updates"
                  />
                </li>
                {/* /newsletter: sign up to several at once. "All newsletters",
                    not "Manage", because a visitor from here sees the signup
                    form; a reader's own settings open only from the link in
                    an email. */}
                <li className="flex flex-col">
                  <FooterLink
                    href="/newsletter"
                    section="Newsletters"
                    label="All newsletters"
                  />
                </li>
              </ul>
            </div>

            {/* Fourth footer column: the pages for people who use
                AISafety.com in their own work (journalists, developers),
                which "Help us out" never fit. */}
            <div>
              <h2 className="paragraph-small-bold padding-bottom-16px">
                For press and developers
              </h2>
              <ul
                role="list"
                className="paragraph-small flex flex-col gap-8px link-group"
              >
                <li className="flex flex-col">
                  <FooterLink
                    href="/media"
                    section="For press and developers"
                    label="Press and media"
                  />
                </li>
                <li className="flex flex-col">
                  <FooterLink
                    href="/developers"
                    section="For press and developers"
                    label="Data API"
                  />
                </li>
              </ul>
            </div>

            {/* Fifth footer column: partner projects, each on a site of its own. */}
            <div>
              <h2 className="paragraph-small-bold padding-bottom-16px">
                Partner projects
              </h2>
              <ul
                role="list"
                className="paragraph-small flex flex-col gap-8px link-group"
              >
                <li className="flex flex-col">
                  <FooterLink
                    href="https://aisafety.info"
                    section="Partner projects"
                    label="AISafety.info"
                    utm
                  />
                </li>
                <li className="flex flex-col">
                  <FooterLink
                    href="https://aisafety.fund"
                    section="Partner projects"
                    label="AISafety.fund"
                    utm
                  />
                </li>
              </ul>
            </div>
          </div>
        </div>
        <div className="divider margin-bottom-24px"></div>

        <div className="flex justify-between items-center flex-col-mobile gap-16px">
          <div className="flex items-center gap-8px">
            <Image
              width={80}
              height={32}
              alt="Community thumbnails"
              src="/images/team-thumbnails.png"
            />
            <p className="paragraph-xs">
              Maintained by AI safety community-builders
            </p>
          </div>
          <p className="paragraph-xs color-teal-grey-300 link-group">
            (ɔ) 2026 · This site is released under a CC BY-SA license ·{' '}
            <PageLink href="/privacy">Privacy</PageLink>
          </p>
        </div>
      </div>

      <UpButton />
    </footer>
  )
}
