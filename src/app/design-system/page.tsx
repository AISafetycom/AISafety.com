import Link from 'next/link'
import FieldDemos from './FieldDemos'
import Button from '@/components/Button'
import CallBanner from '@/components/CallBanner'
import Checkbox from '@/components/Checkbox'
import FeedbackFormLink from '@/components/FeedbackFormLink'
import PageLink from '@/components/PageLink'
import Select from '@/components/Select'
import TextField from '@/components/TextField'
import ListingLogo from '@/components/ListingLogo'
import AttachmentChipDemo from './AttachmentChipDemo'
import BannerDemo from './BannerDemo'
import ImageUploadDemo from './ImageUploadDemo'
import PopoverDemo from './PopoverDemo'
import SemanticColors from './SemanticColors'
import SuggestionsDemo from './SuggestionsDemo'
import TagDemo from './TagDemo'

/* The design system, in public: every shared component in every variant,
   matching the Figma components. Add a section here for each new shared
   component. */

export const metadata = {
  title: 'Design system – AISafety.com',
  description:
    'The components AISafety.com is built from, in every variant, matching the Figma design system.',
  alternates: { canonical: '/design-system' },
}

const VARIANTS = ['white', 'teal', 'teal-alt', 'clear', 'clear-border'] as const
const SIZES = ['default', 'small'] as const
const ARROW = '/images/icons/arrow-right.svg'
const PERSON = '/images/icons/person.svg'
const MAIL = '/images/icons/mail.svg'
const FIELD_VARIANTS = ['teal', 'teal-alt'] as const
const CHOICES = ['First choice', 'Second choice']
const CITIES = [
  'Atlanta, USA',
  'Berlin, Germany',
  'Boston, USA',
  'Brussels, Belgium',
  'London, UK',
  'Melbourne, Australia',
  'Oxford, UK',
  'Paris, France',
  'San Francisco, USA',
  'Toronto, Canada',
].map(value => ({ value, icon: '/images/icons/pin.svg' }))
const TOOLTIPS = [
  { name: 'below', position: 'below', align: 'center' },
  { name: 'above', position: 'above', align: 'center' },
  { name: 'above, start', position: 'above', align: 'start' },
  { name: 'left', position: 'left', align: 'center' },
  { name: 'right', position: 'right', align: 'center' },
] as const

export default function DesignSystemPage() {
  return (
    <main className="container-default padding-top-40px padding-bottom-40px">
      <h1 className="padding-bottom-40px">Design system</h1>
      <h2 className="padding-bottom-12px">Semantic colors</h2>
      <p className="paragraph-small color-teal-grey-300 padding-bottom-24px">
        Which color does which job. Pick by job, not by look.
      </p>
      <SemanticColors />

      <h2 className="padding-top-40px padding-bottom-12px">Buttons</h2>
      <p className="paragraph-small color-teal-grey-300 padding-bottom-24px">
        Columns: default, disabled. Hover and tab to see the other states.
      </p>
      <div className="flex flex-col gap-40px">
        {VARIANTS.map(variant => (
          <section key={variant} className="flex flex-col gap-16px">
            <h3>{variant}</h3>
            {SIZES.map(size => (
              <div key={size} className="flex flex-col gap-16px">
                {[false, true].map(disabled => (
                  <div
                    key={String(disabled)}
                    className="flex items-center gap-24px"
                  >
                    <Button variant={variant} size={size} disabled={disabled}>
                      Button
                    </Button>
                    <Button
                      variant={variant}
                      size={size}
                      icon={ARROW}
                      disabled={disabled}
                    >
                      Button
                    </Button>
                    <Button
                      variant={variant}
                      size={size}
                      icon={PERSON}
                      iconPosition="preceding"
                      disabled={disabled}
                    >
                      Button
                    </Button>
                    {/* No 48px icon-only button. xs is below; fill is the one
                        inside a text field. */}
                    {size === 'small' && (
                      <Button
                        variant={variant}
                        size="small"
                        icon="/images/icons/arrow-right-large.svg"
                        iconPosition="only"
                        aria-label="Next"
                        disabled={disabled}
                      />
                    )}
                  </div>
                ))}
              </div>
            ))}
            {variant === 'white' && (
              <div className="flex flex-wrap items-center gap-24px">
                {/* White only: iconColor="teal-400". */}
                <Button size="small" icon={ARROW} iconColor="teal-400">
                  Teal-400 icon
                </Button>
                <Button icon={ARROW} iconColor="teal-400">
                  Teal-400 icon
                </Button>
                <Button icon={ARROW} iconColor="teal-400" disabled>
                  Teal-400 icon
                </Button>
              </div>
            )}
            {/* xs (32px) is icon-only. */}
            <div className="flex items-center gap-24px">
              <Button
                variant={variant}
                size="xs"
                icon="/images/icons/arrow-up-right.svg"
                iconPosition="only"
                aria-label="Open"
              />
              <Button
                variant={variant}
                size="xs"
                icon="/images/icons/arrow-up-right.svg"
                iconPosition="only"
                aria-label="Open"
                disabled
              />
              {/* iconSize={12}: the 12px icon, as on a filter pill's ×. */}
              <Button
                variant={variant}
                size="xs"
                icon="/images/icons/x-small.svg"
                iconSize={12}
                iconPosition="only"
                aria-label="Clear filter"
              />
              <Button
                variant={variant}
                size="xs"
                icon="/images/icons/x-small.svg"
                iconSize={12}
                iconPosition="only"
                aria-label="Clear filter"
                disabled
              />
            </div>
          </section>
        ))}
        <section className="flex flex-col gap-16px">
          <h3>As a link</h3>
          <div className="flex items-center gap-24px">
            <Button as={Link} href="/events" icon={ARROW}>
              Events
            </Button>
          </div>
        </section>
      </div>

      <h2 className="padding-top-40px padding-bottom-12px">Tooltips</h2>
      <p className="paragraph-small color-teal-grey-300 padding-bottom-24px">
        Every icon-only button shows its label as a tooltip. Hover or tab to
        each one. Small tooltips go with xs buttons, default tooltips with small
        (40px) ones. Start is for a button close to the left edge of its box,
        where a centered tooltip would be cut off.
      </p>
      <div className="flex flex-col gap-40px">
        {(['xs', 'small'] as const).map(size => (
          <section key={size} className="flex flex-col gap-16px">
            <h3>{size} button</h3>
            <div className="flex flex-wrap items-center gap-192px padding-top-56px padding-bottom-56px padding-left-128px">
              {TOOLTIPS.map(({ name, position, align }) =>
                size === 'xs' ? (
                  <Button
                    key={name}
                    variant="clear"
                    size="xs"
                    icon="/images/icons/arrow-up-right.svg"
                    iconPosition="only"
                    aria-label={`Tooltip ${name}`}
                    tooltipPosition={position}
                    tooltipAlign={align}
                  />
                ) : (
                  <Button
                    key={name}
                    variant="clear"
                    size="small"
                    icon="/images/icons/search-large.svg"
                    iconPosition="only"
                    aria-label={`Tooltip ${name}`}
                    tooltipPosition={position}
                    tooltipAlign={align}
                  />
                )
              )}
            </div>
          </section>
        ))}
      </div>

      <h2 className="padding-top-40px padding-bottom-12px">Text fields</h2>
      <p className="paragraph-small color-teal-grey-300 padding-bottom-24px">
        For typing: text boxes and text areas. Hover and click into one to see
        its other states. A text area grows as you type, and a text box can open
        a dropdown of matches. Teal-alt is for cards and popovers, which are
        teal themselves.
      </p>
      <div className="flex flex-col gap-40px">
        {FIELD_VARIANTS.map(variant => (
          <section key={variant} className="flex flex-col gap-24px">
            <h3>{variant}</h3>
            {SIZES.map(size => (
              <div key={size} className="flex flex-wrap items-start gap-24px">
                <TextField
                  className="width-4-col"
                  variant={variant}
                  size={size}
                  label="No icon"
                  placeholder="you@example.com"
                />
                <TextField
                  className="width-4-col"
                  variant={variant}
                  size={size}
                  label="Left icon"
                  icon={MAIL}
                  placeholder="you@example.com"
                />
                <TextField
                  className="width-4-col"
                  variant={variant}
                  size={size}
                  label="Right icon"
                  icon={MAIL}
                  iconPosition="right"
                  placeholder="you@example.com"
                />
                <TextField
                  className="width-4-col"
                  variant={variant}
                  size={size}
                  label="Left icon and button"
                  icon={MAIL}
                  button={{ label: 'Send' }}
                  placeholder="you@example.com"
                />
                <TextField
                  className="width-4-col"
                  variant={variant}
                  size={size}
                  label="Right icon and button"
                  icon={MAIL}
                  iconPosition="right"
                  button={{ label: 'Send' }}
                  placeholder="you@example.com"
                />
                <TextField
                  className="width-4-col"
                  variant={variant}
                  size={size}
                  label="Disabled"
                  icon={MAIL}
                  button={{ label: 'Send' }}
                  placeholder="you@example.com"
                  disabled
                />
                <TextField
                  className="width-4-col"
                  variant={variant}
                  size={size}
                  label="Error"
                  icon={MAIL}
                  defaultValue="alex@example.com"
                  error="Email address is already in use."
                />
                <TextField
                  className="width-4-col"
                  variant={variant}
                  size={size}
                  label="Success"
                  icon={MAIL}
                  defaultValue="alex@example.com"
                  success="Email address looks good."
                />
                <TextField
                  className="width-4-col"
                  variant={variant}
                  size={size}
                  label="Notice"
                  icon={MAIL}
                  defaultValue="alex@example.com"
                  notice="This address already gets our newsletter."
                />
                <TextField
                  className="width-4-col"
                  variant={variant}
                  size={size}
                  label="Helper text and character limit"
                  optional
                  icon={MAIL}
                  defaultValue="alex@example.com"
                  helper="Use your work email address"
                  characterLimit={100}
                />
                <TextField
                  className="width-4-col"
                  variant={variant}
                  size={size}
                  aria-label="Email address"
                  icon={MAIL}
                  placeholder="No label"
                />
              </div>
            ))}
            <div className="flex flex-wrap items-start gap-24px">
              <TextField
                as="textarea"
                className="width-4-col"
                variant={variant}
                label="Text area"
                placeholder="Write your response"
                helper="Share as much detail as you need."
                characterLimit={2000}
              />
              <TextField
                as="textarea"
                className="width-4-col"
                variant={variant}
                label="Error"
                defaultValue="I'd like to share a little more context."
                error="Please add a little more detail."
              />
              <TextField
                as="textarea"
                className="width-4-col"
                variant={variant}
                label="Success"
                defaultValue="I'd like to share a little more context."
                success="Your response is ready."
              />
              <TextField
                as="textarea"
                className="width-4-col"
                variant={variant}
                label="Disabled"
                placeholder="Write your response"
                disabled
              />
            </div>
          </section>
        ))}
        <section className="width-6-col">
          <SuggestionsDemo />
        </section>
        <FieldDemos />
      </div>

      <h2 className="padding-top-40px padding-bottom-12px">Select menu</h2>
      <p className="paragraph-small color-teal-grey-300 padding-bottom-24px">
        For picking from a fixed list, with nothing to type. It takes the same
        label, messages and helper text as a text field. Hover or tab to see the
        other states, or click to open its dropdown.
      </p>
      <div className="flex flex-col gap-40px">
        {FIELD_VARIANTS.map(variant => (
          <section key={variant} className="flex flex-col gap-24px">
            <h3>{variant}</h3>
            {SIZES.map(size => (
              <div key={size} className="flex flex-wrap items-start gap-24px">
                <Select
                  className="width-4-col"
                  variant={variant}
                  size={size}
                  label={size}
                  options={CHOICES}
                />
                <Select
                  className="width-4-col"
                  variant={variant}
                  size={size}
                  label="Picked, with helper text"
                  options={CHOICES}
                  defaultValue={CHOICES[0]}
                  helper="Choose where the listing should appear."
                />
                <Select
                  className="width-4-col"
                  variant={variant}
                  size={size}
                  label="Error"
                  options={CHOICES}
                  error="Choose one to continue."
                />
                <Select
                  className="width-4-col"
                  variant={variant}
                  size={size}
                  label="Success"
                  options={CHOICES}
                  defaultValue={CHOICES[0]}
                  success="Choice saved."
                />
                <Select
                  className="width-4-col"
                  variant={variant}
                  size={size}
                  label="Disabled"
                  options={CHOICES}
                  disabled
                />
              </div>
            ))}
          </section>
        ))}
      </div>

      <h2 className="padding-top-40px padding-bottom-12px">Dropdown</h2>
      <p className="paragraph-small color-teal-grey-300 padding-bottom-24px">
        The list that opens under a select menu, or under a text field with
        suggestions. It picks one option or several, with or without icons and a
        search box.
      </p>
      <div className="flex flex-col gap-24px">
        {SIZES.map(size => (
          <div key={size} className="flex flex-wrap items-start gap-24px">
            <Select
              className="width-4-col"
              size={size}
              label={`Icons, ${size}`}
              options={CITIES}
            />
            <Select
              className="width-4-col"
              size={size}
              label="Icons and search"
              options={CITIES}
              searchable
            />
            <Select
              className="width-4-col"
              size={size}
              label="Several"
              options={CHOICES}
              multiple
            />
            <Select
              className="width-4-col"
              size={size}
              label="Several, with icons and search"
              options={CITIES}
              multiple
              searchable
            />
          </div>
        ))}
      </div>

      <h2 className="padding-top-40px padding-bottom-12px">Image upload</h2>
      <p className="paragraph-small color-teal-grey-300 padding-bottom-24px">
        For a listing&apos;s logo in a form. The square is the size of a logo on
        a card, and shows the logo as the card will. Hover, tab to it, or drag a
        file over it to see its other states. The file goes with the form when
        it&apos;s sent, so nothing uploads here.
      </p>
      <div className="flex flex-col gap-40px">
        {FIELD_VARIANTS.map(variant => (
          <section key={variant} className="flex flex-col gap-24px">
            <h3>{variant}</h3>
            <ImageUploadDemo variant={variant} />
          </section>
        ))}
      </div>

      <h2 className="padding-top-40px padding-bottom-12px">Tags</h2>
      <p className="paragraph-small color-teal-grey-300 padding-bottom-24px">
        A small colored label, such as a listing&apos;s type. Columns: no icon,
        an icon on the left (a dot unless another is named), and a × on the
        right that removes the tag.
      </p>
      <TagDemo />

      <h2 className="padding-top-40px padding-bottom-12px">Attachment chip</h2>
      <p className="paragraph-small color-teal-grey-300 padding-bottom-24px">
        An attached document, by its file name. While it can still be taken off,
        it has a ×.
      </p>
      <AttachmentChipDemo />

      <h2 className="padding-top-40px padding-bottom-12px">Checkbox</h2>
      <p className="paragraph-small color-teal-grey-300 padding-bottom-24px">
        Unchecked and checked, then one with a label. Hover to see the hover
        state, or click to check one.
      </p>
      <div className="flex items-center gap-24px">
        <Checkbox aria-label="Starts unchecked" />
        <Checkbox aria-label="Starts checked" defaultChecked />
        <label className="flex items-center gap-8px cursor-pointer">
          <Checkbox />
          <span className="paragraph-small color-white">Label</span>
        </label>
      </div>

      <h2 className="padding-top-40px padding-bottom-12px">Listing logo</h2>
      <p className="paragraph-small color-teal-grey-300 padding-bottom-24px">
        Starts a row in the site search&apos;s results and a text box&apos;s
        suggestions: the logo, the name&apos;s initials when there&apos;s none,
        or a page&apos;s icon.
      </p>
      <div className="flex items-center gap-16px">
        <ListingLogo
          title="AI Safety Quest"
          logo="/images/ai-safety-quest.png"
        />
        <ListingLogo title="Alignment Forum" logo={null} />
        <ListingLogo title="Events" logo="/images/icons/calendar.svg" page />
      </div>

      <h2 className="padding-top-40px padding-bottom-12px">Popover</h2>
      <p className="paragraph-small color-teal-grey-300 padding-bottom-24px">
        Holds anything: a filter&apos;s options, a form. Opened by something on
        the page, it points at it and goes under it, or above or beside it when
        there&apos;s no room, never over it. It closes on Escape or a click
        outside.
      </p>
      <PopoverDemo />

      <h2 className="padding-top-40px padding-bottom-12px">
        Correction and feedback form
      </h2>
      <p className="paragraph-small color-teal-grey-300 padding-bottom-24px">
        The site&apos;s own form, in a popover by what opened it. Links that
        open it are FeedbackFormLinks: a plain click opens the form, a Cmd-click
        its own page (a form page, below). Selecting text on a page opens it
        too. The pop-up and the page are the same FeedbackForm.
      </p>
      <div className="flex items-center gap-16px">
        <Button
          as={FeedbackFormLink}
          kind="correction"
          variant="clear-border"
          size="small"
        >
          Suggest a correction
        </Button>
        <FeedbackFormLink kind="feedback" className="link">
          Give feedback
        </FeedbackFormLink>
      </div>

      <h2 className="padding-top-40px padding-bottom-12px">Form page</h2>
      <p className="paragraph-small color-teal-grey-300 padding-bottom-24px">
        A page that is only a form: one column under the logo, with no menu or
        footer. Once it&apos;s sent, a thank-you takes the form&apos;s place.
      </p>
      <div className="flex items-center gap-16px">
        <Link href="/suggest" className="link">
          Suggest a listing
        </Link>
        <Link href="/correction" className="link">
          Suggest a correction
        </Link>
        <Link href="/feedback" className="link">
          Give feedback
        </Link>
        <Link href="/contact" className="link">
          Contact us
        </Link>
      </div>

      <h2 className="padding-top-40px padding-bottom-12px">Page link</h2>
      <p className="paragraph-small color-teal-grey-300 padding-bottom-24px">
        A link to a page on this site. When it&apos;s the page you&apos;re
        already on, it scrolls back to the top. The footer&apos;s links are
        PageLinks, except for the two that open a form.
      </p>
      <PageLink href="/design-system" className="link">
        Design system
      </PageLink>

      <h2 className="padding-top-40px padding-bottom-12px">Banner</h2>
      <p className="paragraph-small color-teal-grey-300 padding-bottom-24px">
        A site-wide notice card: a message, an optional action, and an optional
        ×. On phones the message and the action stack.
      </p>
      <BannerDemo />

      <h2 className="padding-top-40px padding-bottom-12px">Call banner</h2>
      <p className="paragraph-small color-teal-grey-300 padding-bottom-24px">
        The Banner above the menu for visitors in the USA, until 15 January
        2027. Closing it hides it for good in that browser. On the site it spans
        the window, 8px in from its edges.
      </p>
      <CallBanner demo />
    </main>
  )
}
