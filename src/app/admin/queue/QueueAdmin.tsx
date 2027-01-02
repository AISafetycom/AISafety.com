'use client'

import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import Image from 'next/image'
import type { SaidBy } from '@/lib/admin/queue'
import type {
  AgentInfo,
  AttachmentInfo,
  FieldInfo,
  PreviousImage,
  PreviewKind,
  ProposedChange,
  QueueItem,
  RejectReply,
  Verdict,
} from '@/lib/admin/queue'
import { fillFirst, neededLeft, onMap } from '@/lib/admin/queue-needed'
import { ruleWaitNote } from '@/lib/admin/queue-rule-held'
import {
  RULE_TESTING_NOTE,
  RULE_UNTESTED_NOTE,
} from '@/lib/admin/queue-rule-tested'
import { replyWho } from '@/lib/admin/queue-also'
import {
  boxSaid,
  isOwnGmail,
  savedLine,
  whoseGmail,
  type DraftBox,
} from '@/lib/admin/queue-drafts'
import {
  asideOf,
  backSince,
  laterUntil,
  MAX_WEEKS,
  weeksOf,
  weeksWord,
  type Aside,
} from '@/lib/admin/queue-later'
import { reviewedTitle } from '@/lib/admin/queue-reviewed'
import {
  answeredReview,
  askedDay,
  askedState,
  reviewStage,
  waitEnds,
  waitedBefore,
  waitedFor,
  type Asked,
  type AskedState,
} from '@/lib/admin/queue-asked'
import {
  passedBlock,
  passedNote,
  takenOutOf,
  unseenTakenOut,
  type TakenOut,
} from '@/lib/admin/queue-passed'
import {
  needsNotice,
  noticeAhead,
  noticeBox,
  noticeLabel,
  noticeStep,
  noticeUnsent,
} from '@/lib/admin/queue-notice'
import { URL_KEYS, listingLink } from '@/lib/admin/queue-link'
import { LEFT_OUT_KEY, withLeftOut } from '@/lib/admin/queue-left-out'
import { withGrantWords } from '@/lib/admin/queue-grant-size'
import {
  heldRepeat,
  rulePopKey,
  shortcutAllowed,
  takesTyping,
  type ItemView,
} from '@/lib/admin/queue-keys'
import { leavesDoneView } from '@/lib/admin/queue-done-view'
import {
  allChecked,
  changedWord,
  checkedOf,
  isChecked,
  mergedEdits,
  NONE_CHECKED,
  teamDone,
  teamWord,
  withChecked,
  withinDays,
  type TeamDone,
  type TeamEdit,
} from '@/lib/admin/queue-team-done'
import {
  flagRevisedNote,
  verdictWords,
  type FlagUpdate,
} from '@/lib/admin/queue-flag'
import {
  sourceLabels,
  supportsWord,
  type CheckedClaim,
} from '@/lib/admin/queue-checked'
import { rejectReplyFor, shownDeclineChip } from '@/lib/admin/queue-decline'
import {
  afterUndoFailed,
  reopeningLabel,
  type Reopening,
} from '@/lib/admin/queue-reopen'
import { discordAppLink, replyToCopy } from '@/lib/admin/queue-discord'
import { formEmailFollows } from '@/lib/admin/queue-form-email'
import {
  alreadyRepliedOf,
  type AlreadyReplied,
} from '@/lib/admin/queue-already'
import {
  leadSentence,
  OUTCOME_LABEL,
  ruleTestShort,
  type RuleTest,
  type RuleTestResult,
} from '@/lib/admin/queue-rule-test'
import {
  mayTeach,
  rememberClosed,
  RULE_STATUS_MS,
  RULE_STORY_REFRESH_MS,
  ruleToPopUp,
  settleRuleWatch,
  type RulePublic,
} from '@/lib/admin/queue-rule-instant'
import {
  itemParts,
  markRanges,
  matchDoc,
  parseQuery,
  recordIdsIn,
  searchDoc,
} from '@/lib/admin/queue-search'
import {
  LISTING_STATE_LABEL,
  LISTING_STATE_NOTE,
  listingHash,
  listingInHash,
  listingPageLabel,
  listingSiteUrl,
  type FoundListing,
  type ListingMatch,
  type ListingSearch,
} from '@/lib/admin/queue-listing'
import type {
  SearchDoc,
  SearchHit,
  SearchQuery,
} from '@/lib/admin/queue-search'
import Icon from '@/components/Icon'
import { SITE_PAGES } from '@/lib/site-pages'
import { activityIcon } from '@/app/communities/activity-icon'
import { isAcceptingApplications } from '@/lib/funding-status'
import { goneFields, goneNote } from '@/lib/admin/queue-retired'
import {
  COMMUNITIES_TABLE,
  communityTabs,
} from '@/lib/admin/queue-community-tab'
import { base64Of, shrink } from '@/lib/admin/picture-shrink'
import { NOTE_PICTURE_LIMITS } from '@/lib/admin/queue-note-pictures'
import {
  decidedBy,
  exchangeIn,
  keptNote,
  lastSaid,
  lineHeading,
  nameList,
  type HistoryRow,
  type LastSaid,
  type HistoryEntry,
} from '@/lib/admin/queue-history'
import {
  cardWords,
  hasWords,
  saysMore,
  timeline,
  type TimelineRow,
} from '@/lib/admin/queue-timeline'
import {
  CHECKER_NAME,
  decidedWord,
  firstName,
  fromLabel,
  fromAsked,
  fromRank,
  backLabel,
  handedNote,
  isWaiting,
  openSuggestion,
  sentBackNote,
  standingBack,
  overrode,
  plainConfirm,
  publicSeed,
  rejectSeed,
  rowNote,
  sameCall,
  staleDrafts,
  suggestionAt,
  suggestTone,
  suggestWord,
  type Decided as DecidedRecord,
  type ForBryce,
  type Question,
  type SuggestDid,
  type Suggestion,
  weeksSeed,
  withLabel,
} from '@/lib/admin/queue-suggest'
import { CHAT_SOURCE, chatHeading } from '@/lib/admin/queue-chat-source'
import {
  goesTogether,
  listingsWord,
  sameChangeGroup,
} from '@/lib/admin/queue-same-change'
import { filedHeading } from '@/lib/admin/change-tool'
import {
  finderLabel,
  fromUser,
  sourceSection,
  teamFinder,
} from '@/lib/admin/queue-section'
import {
  REPLY_HOLDS,
  REPLY_HOLDS_SHORT,
  afterReply,
  heldIds,
  repliesEnded,
  waitStep,
  withPanelWord,
  type QuietMarks,
  type Replying,
  type Seen,
} from '@/lib/admin/queue-chat-replying'
import {
  listFace,
  recordFace,
  withFaces,
  type ListFace,
  type RecordFace,
} from '@/lib/admin/queue-face'
import {
  dueAgain,
  movedEdits,
  movedRecords,
  OPENED_MS,
} from '@/lib/admin/queue-fresh'
import {
  RECORD_NOT_READ,
  publishWaits,
  readDue,
  readStands,
} from '@/lib/admin/queue-record-read'
import {
  COMPUTED_TYPES,
  HIDE_FIELD,
  HOUSEKEEPING,
  notesLast,
} from '@/lib/admin/queue-fields'
import {
  editBoxText,
  editChanges,
  shownEdit,
  type HandEdit,
  type RuleEdit,
  type RuleMark,
} from '@/lib/admin/queue-rule-edits'
import {
  originButtonLabel,
  type RuleOrigin,
} from '@/lib/admin/queue-rule-story'
import { readable } from '@/lib/admin/queue-rule-public'
import type { ChatKind } from '@/lib/admin/queue-team-chat'
import { teamChatFetch } from '@/lib/admin/queue-team-chat-transport'
import { cleanStatusRows, ownReplyFirst } from '@/lib/admin/queue-chat-shared'
import { inCalls } from '@/lib/admin/queue-calls'
import { holdOf, isHoldField } from '@/lib/admin/newsletter-hold'
import {
  askedMark,
  pastChatJoins,
  pastChatsToRead,
  heldKept,
  type HeldMarks,
} from '@/lib/admin/queue-past-chats'
import {
  isTeammateMode,
  SUGGEST_LABEL,
  worksQueue,
  type QueueMode,
} from '@/lib/admin/access'
import {
  canTickCheck,
  checkTicked,
  keptTick,
  modeFor,
  ruleViewNote,
  tickToKeep,
} from '@/lib/admin/queue-check'
import { STATUS_ICONS as FUNDER_STATUS_ICONS } from '@/app/funding/card'
import { STATUS_ICONS as MAP_STATUS_ICONS } from '@/app/map/card'
import { APPLICATIONS_ICONS as ADVISOR_APPLICATIONS_ICONS } from '@/app/advisors/card'
import { trainingTypeColor } from '@/lib/training-types'
import { eventTypeColor } from '@/lib/event-types'
import { TAG_COLOR_CLASS } from '@/lib/tag-colors'
import SitePreview, {
  forgetPreviews,
  prefetchPreview,
  seedPreviews,
} from './SitePreview'
import Chat, {
  AnsweredReviewCard,
  CharCount,
  descriptionCap,
  drawInline,
  OwnRecords,
  Reason,
  type Decided,
} from './Chat'
import { parseInline } from '@/lib/admin/queue-markdown'
import RejectReason, { type RejectReasonControl } from './RejectReason'
import ReviewAgain, { weeksPicked, weeksToType } from './ReviewAgain'
import DictatedBox from './DictatedBox'
import { DictateProvider } from './useBoxDictation'
import { keepWords, keptWords, useKeptWords } from './keptWords'
import { boxKey, checkKey, decisionNoteKey } from '@/lib/admin/queue-kept-words'
import {
  listedChanges,
  suggestedChanges,
  type ListedChange,
  type SuggestedChange,
} from '@/lib/admin/queue-changed-by'
import { inTurn, turnsDone } from '@/lib/admin/queue-in-turn'
import FieldPicker from './FieldPicker'
import NewsletterHold from './NewsletterHold'
import { ModKey, NO_KEY_PRESS } from './keys'
import SameChange, { type SameChangeRow } from './SameChange'
import { usePhone, usePhonePane } from './phone'
import FieldFlags, { type PictureHeld } from './FieldFlags'
import {
  FLAG_VERDICTS,
  shownFlags,
  shownPictures,
  wordDiff,
} from '@/lib/admin/queue-field-flags'
import type { FableChange } from '@/lib/admin/queue-fable'
import Position, { forgetOrder, usePageOrder } from './Position'
import SafeImg from './SafeImg'
import LogoViewer, { OpensLarge } from './LogoViewer'
import MapSpot, {
  forgetMap,
  MoveOthersContext,
  noteMapLogo,
  notePlaced,
  type PlaceOnMap,
} from './MapSpot'
import PinSpot, { forgetPins } from './PinSpot'
import {
  hasPins,
  isPinField,
  PIN_FIELDS,
  pinEdits,
  pinMovedTo,
  pinOn,
  samePlace,
  type Place,
} from '@/lib/admin/queue-pin'
import { FieldSaves } from '@/lib/admin/queue-field-saves'
import {
  canMoveSpot,
  movedTo,
  sitsOnMap,
  SPOT_FIELDS,
  spotChange,
  spotEdits,
  spotOf,
  wantsSpot,
  withSpot,
} from '@/lib/admin/queue-spot'
import type { Spot } from '@/lib/admin/map-spot'
import Fireworks from './Fireworks'
import {
  categoryOf,
  keepsOrder,
  needsPlace,
  NO_PLACE,
  placeText,
  SORT_FIELD,
  sortValue,
} from '@/lib/admin/queue-place'
import {
  addedDates,
  byUrgency,
  nextDate,
  urgencyOf,
  type ListingDates,
  type Urgency,
} from '@/lib/admin/queue-urgent'
import {
  fileNameOf,
  hasExpiredPicture,
  isImageLink,
  oldPicture,
  pictureOf,
  showsOnWhite,
  touchesPicture,
  withFileNames,
  type PictureSide,
} from '@/lib/admin/queue-picture'
import {
  originalColorsOf,
  preparedNamed,
  preparedShown,
  type PreparedFile,
} from '@/lib/admin/queue-prepared'
import {
  addressIn,
  mailHref,
  sourceView,
  savedWords,
  type SourceView,
} from '@/lib/admin/queue-source'
import styles from './queue.module.css'
import { Collapse } from '../Collapse'
import { useClosing } from '../motion'
import motion from '../motion.module.css'

// The Queue is a triage tool Bryce sits in for long stretches, so it has its
// own look (see queue.module.css) rather than the admin's teal card stack:
// a list of items on the left, one item in focus on the right, keyboard
// shortcuts, auto-advance after every decision and an undo toast. Nothing
// here changes the site until Accept is clicked; the API refuses anything
// already decided.

const API = '/api/admin/queue'
const UPLOAD_API = '/api/admin/queue/upload'
const VISITORS_API = '/api/admin/queue/visitors'

// The list reads Airtable again this often while the tab is in view, and
// the moment it comes back into view. Two refreshes closer together than
// the gap (a tab flicked back and forth) are one.
const REFRESH_MS = 60 * 1000
const REFRESH_MIN_GAP_MS = 5 * 1000

// The list shows one kind of work at a time (additions to judge whole,
// changes to judge as a diff, or rules for the bots), grouped by where each
// item came from. Bryce, 11 Sept 2026: "to be in the headspace for one of
// those all at once". Above the rest, whatever its source, sits what loses
// its value by waiting (queue-urgent.ts; Bryce, 4 Oct 2026: "I tend to
// have a huge backlog … a way of triaging"), and above that every item
// Fable is answering or has answered unread, whatever its kind (Bryce,
// 4 Oct 2026: "when Fable is responding to something it should go to the
// top so I can see"). Last, folded, sits what he has asked the submitter a
// question about and is waiting to hear back on (queue-asked.ts; Bryce,
// 16 Nov 2026: "what to do with it in queue in the meantime").
//
// With "Bryce checks first" (queue-suggest.ts, 27 Nov 2026) there are three
// more. For anyone with full Queue edit, the first section is every item on
// the open tab that a check-first teammate suggested a decision on or asked
// about, whatever its status ("From Rob", labelled with their first names;
// one tab's kind at a time since 8 Dec 2026). For the
// teammate, their own suggestions and questions wait folded at the foot of
// the list ("With Bryce"), out of their counts, and what comes back heads
// the list ("From Bryce") until they press Got it: an answered question, or
// a decision on their suggestion that went another way, changed something
// of theirs or came with a note (Decided, 9 Dec 2026; until then
// "Answered", answers alone), or a suggestion sent back to them to change
// (11 Dec 2026). A decision made just as they suggested is a line above the
// list instead, all of them under one Got it. What someone with full edit
// sent back waits folded at the foot of their list ("With Rob") until it
// comes back as a new suggestion. All of these list the open tab's kind
// alone; what has come back on another tab is counted on that tab.
// "Not live yet" heads the list: a policy org Publish held for its week's
// notice, until that email is sent (queue-notice.ts). Until 2 Jan 2027 it was
// only in Done today, and nowhere the day after. Once sent it waits folded
// under "Waiting on them".
type Section =
  | 'notice'
  | 'fromTeam'
  | 'answered'
  | 'fable'
  | 'urgent'
  | 'requests'
  | 'teamFinds'
  | 'broom'
  | 'rules'
  | 'comb'
  | 'waiting'
  | 'withBryce'
  | 'withTeam'
const SECTIONS: Section[] = [
  'notice',
  'fromTeam',
  'answered',
  'fable',
  'urgent',
  'requests',
  'teamFinds',
  'broom',
  'rules',
  'comb',
  'waiting',
  'withBryce',
  'withTeam',
]
/** An empty list for every section. */
function noSections<T>(): Record<Section, T[]> {
  return Object.fromEntries(SECTIONS.map(s => [s, []])) as unknown as Record<
    Section,
    T[]
  >
}
type Kind = 'additions' | 'changes' | 'rules'
const KINDS: { key: Kind; label: string; title: string }[] = [
  {
    key: 'additions',
    label: 'Additions',
    title: 'New listings to publish or reject',
  },
  {
    key: 'changes',
    label: 'Changes',
    title: 'Proposed changes to existing listings',
  },
  {
    key: 'rules',
    label: 'Rules',
    title: 'Changes to the bots\u2019 rulebooks',
  },
]
// The kind switch's tooltip on an urgent count (queue-urgent.ts).
const URGENT_WHY: Record<Kind, string> = {
  additions: 'starting or closing within four days',
  changes:
    'a live listing showing wrong information, or starting or closing within two weeks',
  rules: '',
}
const SECTION_LABEL: Record<Section, string> = {
  notice: 'Not live yet',
  // Labelled with who is in it when shown (fromLabel).
  fromTeam: 'From the team',
  answered: `From ${CHECKER_NAME}`,
  withBryce: `With ${CHECKER_NAME}`,
  // Labelled with who it is with when shown (withLabel).
  withTeam: 'With the team',
  fable: 'Fable chats',
  urgent: 'Urgent',
  requests: 'Requests',
  teamFinds: 'Team finds',
  broom: 'Broom',
  rules: 'Rules',
  comb: 'Comb',
  waiting: 'Waiting on them',
}

// Inside a section the items sit under their resource page, in the site's
// own nav order, so one page can be judged at a stretch with the rest folded
// away. Bryce, 17 Sept 2026: "I need to be able to sub-group by resource
// page". A section on a single page shows no sub-heads.
const PAGE_ORDER = [
  '/training',
  '/events',
  '/map',
  '/communities',
  '/self-study',
  '/jobs',
  '/funding',
  '/media-channels',
  '/advisors',
  '/projects',
  '/founders',
  '/donation-guide',
]
const NO_PAGE_LABEL = 'No page'

// A search lists the items named by it first, then those that mention it
// somewhere else (Comb's source line, a description, Fable's notes), then
// today's decisions that match (Bryce, 24 Sept 2026: "search should also
// search things done today"), then every decision before today (Bryce,
// 20 Oct 2026: a decline from a week before could not be found to reverse).
type SearchGroup = 'name' | 'other' | 'done' | 'earlier'
const SEARCH_GROUPS: { key: SearchGroup; label: string }[] = [
  { key: 'name', label: 'Name matches' },
  { key: 'other', label: 'Other matches' },
  { key: 'done', label: 'Done today' },
  { key: 'earlier', label: 'Earlier' },
]
/** The most earlier decisions a search lists; more words narrow it. */
const EARLIER_MAX = 60
/** Earlier decisions shown before "Show N more": the live matches stay the
 *  loud part of the results (Bryce, 20 Oct 2026: "probably avoid the search
 *  results from being too crowded somehow e.g. by making past decisions
 *  less loud"). */
const EARLIER_FEW = 3
/** The most past decisions with a Fable chat read in one go (the API's
 *  QUEUE_ITEMS_MAX); the rest follow with the next reading of the chats. */
const PAST_CHATS_READ_MAX = 50

const KIND_WORD: Record<QueueItem['type'], string> = {
  Add: 'Addition',
  Change: 'Change',
  Rule: 'Rule',
}

/** One resource page's items within a section, or for rules one
 *  rulebook's. `key` is the page label ('/training', '/training
 *  (recurring)'), the rulebook's name, or '' for neither. */
type PageGroup = { key: string; label: string; items: QueueItem[] }

/** The sub-head an item sits under: its rulebook for a rule, else its
 *  page. Also the second half of its fold key. */
function groupKeyOf(item: QueueItem): string {
  if (isRule(item)) return ruleBookOf(item)?.name ?? ''
  return pageLabel(item) ?? ''
}

function pageRank(group: PageGroup): number {
  const first = group.items[0]
  if (first && isRule(first)) {
    const i = RULEBOOKS.findIndex(b => b.name === group.key)
    return i === -1 ? RULEBOOKS.length : i
  }
  if (!group.key) return PAGE_ORDER.length + 1
  const page = first?.page ?? ''
  const i = PAGE_ORDER.indexOf(page)
  return i === -1 ? PAGE_ORDER.length : i
}

/** The site's nav order, unknown pages after it by name, recurring programs
 *  right behind /training, items with no page last; rulebooks in RULEBOOKS
 *  order, a rule that names none last. */
function byPageOrder(a: PageGroup, b: PageGroup): number {
  return pageRank(a) - pageRank(b) || a.key.localeCompare(b.key)
}

/** Split a section's (already sorted) items by resource page, or rules by
 *  rulebook, keeping each group's items in the order they came. */
function splitByPage(list: QueueItem[]): PageGroup[] {
  const byKey = new Map<string, PageGroup>()
  for (const item of list) {
    const key = groupKeyOf(item)
    let group = byKey.get(key)
    if (!group) {
      const none = isRule(item) ? NO_RULEBOOK_LABEL : NO_PAGE_LABEL
      const heading = isRule(item) ? ruleBookOf(item)?.heading : undefined
      group = { key, label: heading ?? (key || none), items: [] }
      byKey.set(key, group)
    }
    group.items.push(item)
  }
  return [...byKey.values()].sort(byPageOrder)
}

// Library icons (public/images/icons), rendered through the site's <Icon>.
const ICON = {
  requests: '/images/icons/speech-bubble.svg',
  mail: '/images/icons/mail.svg',
  discord: '/images/icons/discord.svg',
  form: '/images/icons/clipboard.svg',
  broom: '/images/icons/flag.svg',
  comb: '/images/icons/magnifying-glass.svg',
  rule: '/images/icons/book.svg',
  check: '/images/icons/check.svg',
  x: '/images/icons/x.svg',
  question: '/images/icons/question-mark.svg',
  plus: '/images/icons/plus.svg',
  stars: '/images/icons/stars.svg',
  undo: '/images/icons/reset.svg',
  external: '/images/icons/link-out.svg',
  copy: '/images/icons/copy.svg',
  table: '/images/icons/table.svg',
  arrow: '/images/icons/arrow-right.svg',
  chat: '/images/icons/speech-bubble-sparkle.svg',
  picture: '/images/icons/pic.svg',
  timer: '/images/icons/timer.svg',
  download: '/images/icons/download.svg',
  done: '/images/icons/check-in-circle.svg',
  pencil: '/images/icons/pencil-small.svg',
  chevron: '/images/icons/chevron-down.svg',
  search: '/images/icons/magnifying-glass.svg',
  clock: '/images/icons/clock.svg',
  // Waiting on them: the question is sent. Not the timer: timer.svg and
  // clock.svg are the same drawing, so the section read as a second Urgent
  // (Bryce, 16 Nov 2026).
  sent: '/images/icons/plane.svg',
  reopen: '/images/icons/redo.svg',
  // A suggestion sent back to its author: an arrow back to them.
  sendBack: '/images/icons/undo.svg',
  // A note for a teammate on an item (Note for Rob, queue-suggest.ts).
  note: '/images/icons/speech-bubble.svg',
  trash: '/images/icons/trash.svg',
  policy: '/images/icons/document.svg',
  writing: '/images/icons/pencil.svg',
  person: '/images/icons/person.svg',
  // What the team filed itself (queue-section.ts).
  team: '/images/icons/team.svg',
} as const

// What a rule changes, read off the rulebook name its title starts with
// (~/Queue/rulebook.py: RULEBOOKS `short`, put in front by queue_title).
// Its row gets that thing's icon ("Comb: …" Comb's, "Listing policy: …" a
// page) and the Rules list groups by it, in this order, instead of by
// resource page (Bryce, 17 Nov 2026). Both Fable Review rulebooks get
// Fable's stars. `heading`, where given, is the Rules list's sub-head in
// place of the name: the two review rulebooks are told apart there by what
// they review, while titles and everywhere else keep "Fable Review" (Bryce,
// 9 Dec 2026). The name still matches the title the Mac writes.
const RULEBOOKS: ReadonlyArray<{
  name: string
  icon: string
  heading?: string
}> = [
  { name: 'Listing policy', icon: ICON.policy },
  { name: 'Fable Review', icon: ICON.stars, heading: 'Addition Review' },
  { name: 'Comb', icon: ICON.comb },
  { name: 'Descriptions', icon: ICON.writing },
  { name: 'Broom review', icon: ICON.stars, heading: 'Change Review' },
  { name: 'Broom', icon: ICON.broom },
  { name: 'Discord intake', icon: ICON.discord },
  // The two the Mac added since (rulebook.py: chat-lessons.md, 27 Nov 2026;
  // logo_prep.py, 8 Dec 2026): their rules sat under Other with their name
  // left in the heading (Bryce, 11 Dec 2026: "Shouldn't logo prep or queue
  // chat also not be inside this header with a colon?").
  { name: 'Queue chat', icon: ICON.chat },
  { name: 'Logo Prep', icon: ICON.picture },
]
const NO_RULEBOOK_LABEL = 'Other'

function isRule(item: QueueItem): boolean {
  return item.type === 'Rule' || item.source === 'Teach'
}

/** The rulebook a rule changes, or null when its title names none. */
function ruleBookOf(item: QueueItem): (typeof RULEBOOKS)[number] | null {
  const title = item.title.trimStart().toLowerCase()
  const named = RULEBOOKS.find(b =>
    title.startsWith(`${b.name.toLowerCase()}:`)
  )
  if (named) return named
  return item.rulePublicPolicy ? RULEBOOKS[0] : null
}

/** A rule's title without its rulebook's name, for a row under that
 *  rulebook's sub-head. */
function bareRuleTitle(item: QueueItem): string {
  const book = ruleBookOf(item)
  const title = item.title.trimStart()
  if (!book || !title.toLowerCase().startsWith(`${book.name.toLowerCase()}:`)) {
    return item.title
  }
  return title.slice(book.name.length + 1).trimStart() || item.title
}

/** The rulebook a rule changes, beside its source in the item's top row:
 *  the heading under it is the rule alone (Bryce, 11 Dec 2026, on "Fable
 *  Review: A rejection about …": "Instead of a colon, let's have the Fable
 *  review or whatever thing it is separate"); it stands in for the
 *  source, which on a rule is always Teach. Nothing for other items. */
function RuleBookTag({ item }: { item: QueueItem }) {
  const book = isRule(item) ? ruleBookOf(item) : null
  if (!book) return null
  return (
    <span className={styles.source}>
      <Icon src={book.icon} size={12} />
      {book.name}
    </span>
  )
}

/** The icon in an item's row: what a rule changes, else where the item
 *  came from. */
function rowIcon(item: QueueItem): string {
  if (!isRule(item)) return sourceIcon(item)
  return ruleBookOf(item)?.icon ?? ICON.rule
}

// Each section's head carries its icon, in grey: colour in the list is kept
// for the verdicts, and a teal Comb or amber Requests icon read as Publish
// and Unsure (Bryce, 24 Sept 2026).
const SECTION_ICON: Record<Section, string> = {
  notice: ICON.clock,
  fromTeam: ICON.person,
  answered: ICON.person,
  withBryce: ICON.person,
  withTeam: ICON.person,
  fable: ICON.stars,
  urgent: ICON.clock,
  requests: ICON.requests,
  teamFinds: ICON.team,
  broom: ICON.broom,
  rules: ICON.rule,
  comb: ICON.comb,
  waiting: ICON.sent,
}

function sourceIcon(item: QueueItem): string {
  if (item.type === 'Rule' || item.source === 'Teach') return ICON.rule
  // What the team filed itself, the Fable chat's proposals included: the
  // section's own icon.
  if (teamFinder(item)) return ICON.team
  switch (item.source) {
    case 'Email':
      return ICON.mail
    case 'Discord':
      return ICON.discord
    case 'Form':
      return ICON.form
    case 'Broom':
      return ICON.broom
    default:
      return ICON.comb
  }
}

function verdictIcon(item: { verdict: Verdict | null }): string {
  if (item.verdict === 'Publish' || item.verdict === 'Fix') return ICON.check
  if (item.verdict === 'Unsure') return ICON.question
  return ICON.x
}

/** The host of a link, lower-case, or '' when it is not an http(s) URL.
 *  Icons and labels are picked by exact host, never by substring, so a
 *  link to "airtable.com.example" is just an outside link. */
function hostOf(url: string): string {
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return ''
    return u.hostname.toLowerCase()
  } catch {
    return ''
  }
}

function onHost(url: string, host: string): boolean {
  const h = hostOf(url)
  return h === host || h.endsWith(`.${host}`)
}

function linkIcon(url: string): string {
  if (onHost(url, 'airtable.com')) return ICON.table
  if (onHost(url, 'discord.com')) return ICON.discord
  if (hostOf(url) === 'mail.google.com') return ICON.mail
  return ICON.external
}

const COLLAPSED_KEY = 'aisafety-admin-queue:collapsed'
const FOLDED_PAGES_KEY = 'aisafety-admin-queue:folded-pages'
const KIND_KEY = 'aisafety-admin-queue:kind'
// The rules that have popped up here and been closed (ids, newest last).
const POP_CLOSED_KEY = 'aisafety-admin-queue:rule-popups-closed'
// The rows the daily check took out whose line here has been closed (ids).
const TAKEN_OUT_SEEN_KEY = 'aisafety-admin-queue:taken-out-seen'
const TEAM_CHECKED_KEY = 'aisafety-admin-queue:team-checked'
/** How old the page's copy of what the team did may get. What they decide
 *  meanwhile comes with the list itself, which holds the last day's. */
const TEAM_DONE_FRESH_MS = 10 * 60 * 1000
// Per chat thread, the time of Fable's newest reply already seen here.
const CHAT_SEEN_KEY = 'aisafety-admin-queue:chat-seen'
// Per item, how long a decision held for Fable's reply waited here
// (queue-past-chats.ts): it went through after the reply, which still
// counts as after it.
const CHAT_HELD_KEY = 'aisafety-admin-queue:chat-held-decisions'
const CHAT_STATUS_MS = 3000
// A teammate's own chats, asked of the team's server through the relay.
const TEAM_STATUS_MS = 10 * 1000

// By where the item came from; what the team filed itself is a team find
// (queue-section.ts).
function sectionOf(item: QueueItem): Section {
  return sourceSection(item)
}

/** The source word on a row: who found it for a team find ("by Rob"), else
 *  the Source, which a Comb find leaves out. */
function sourceWord(item: QueueItem): string | null {
  const finder = teamFinder(item)
  if (finder) return finderLabel(finder.by)
  return item.source === 'Comb' ? null : item.source
}

/** Who an item under "From Rob" is from: whoever suggested or asked, or
 *  whose rule their item waits on. */
function fromWhom(item: QueueItem): string | null {
  return item.forBryce?.by ?? item.ruleMark?.name ?? null
}

/** Which of the Additions / Changes / Rules views an item belongs to. */
function kindOf(item: QueueItem): Kind {
  if (item.type === 'Rule' || item.source === 'Teach') return 'rules'
  return item.type === 'Add' ? 'additions' : 'changes'
}

function verdictRank(v: QueueItem['verdict']): number {
  switch (v) {
    case 'Publish':
    case 'Fix':
      return 0
    case 'Unsure':
    case null:
      return 1
    default:
      return 2
  }
}

/** A text box also loses focus when the whole page does: a switch to
 *  another browser tab or app. That is not clicking away, so the box stays
 *  open with what was typed (Bryce, 10 Dec 2026: "When I am editing a field
 *  and switch tabs, it closes the field editor"). The browser tells the two
 *  apart: on a switch the box is still the page's focused element while it
 *  loses focus, and the cursor goes back into it on return; on a click
 *  elsewhere, or the box's own blur() after Enter, it no longer is. */
function leftThePage(e: React.FocusEvent): boolean {
  return document.activeElement === e.currentTarget
}

/** A Change row's title is written as "Record name: what was found"; the
 *  page shows the name in its own place and the finding as the heading.
 *  Rows that carry `name` in the proposal use it; older ones split the
 *  title at the first ": ". */
function splitTitle(item: QueueItem): { name: string | null; heading: string } {
  if (item.type !== 'Change') return { name: null, heading: item.title }
  if (item.name && item.title.startsWith(item.name + ': ')) {
    return { name: item.name, heading: item.title.slice(item.name.length + 2) }
  }
  const at = item.title.indexOf(': ')
  if (at > 0 && at < 120) {
    return { name: item.title.slice(0, at), heading: item.title.slice(at + 2) }
  }
  return { name: item.name, heading: item.title }
}

/** The name an item arrived with. Its listing may go by another now, which
 *  is what the list shows (faceOf, queue-face.ts). */
function storedName(item: QueueItem): string {
  return splitTitle(item).name ?? item.title
}

/** Broom writes its finding as a one-paragraph summary followed by the
 *  evidence; the summary is what gets read, the rest is there when needed. */
function splitExcerpt(text: string): { lead: string; detail: string | null } {
  const m = /\n\s*\n/.exec(text)
  if (!m) return { lead: text.trim(), detail: null }
  return {
    lead: text.slice(0, m.index).trim(),
    detail: text.slice(m.index + m[0].length).trim() || null,
  }
}

/** The record id in the address bar, if it names one. */
function hashId(): string | null {
  return /^#(rec[A-Za-z0-9]{14})$/.exec(window.location.hash)?.[1] ?? null
}

/** The "Source:" line of Comb's Airtable comment, minus the clock time and
 *  zone on a posting date ("posted 15 September 2026 19:57 UTC+01:00" →
 *  "posted 15 September 2026"): the day is what places it. */
function foundLabel(text: string): string {
  return text
    .split('\n')[0]
    .replace(
      /(\d{1,2} [A-Z][a-z]+ \d{4}) \d{1,2}:\d{2}(?: UTC[+\-\u2212]\d{2}:\d{2})?/,
      '$1'
    )
    .trim()
}

/** The post Comb found the listing in, which the Queue keeps on the line
 *  under the Source line when Comb's comment names it (Bryce, 28 Oct 2026:
 *  "Let's make the source clickable"). */
function foundLink(text: string): string | null {
  const link = text.split('\n')[1]?.trim()
  return link && /^https?:\/\//.test(link) ? link : null
}

/** Where the item came from, for Q (Bryce, 29 Oct 2026: "make Q open the
 *  source instead of Airtable"): the post Comb found the listing in, or
 *  the email or Discord message a request arrived in. A link to Airtable
 *  is not a source, so a Broom flag, or a Comb find with no post link,
 *  has none. A form submission's link is its record in Airtable, so Q
 *  opens the email the form arrived as instead, once the Mac has found it
 *  (Bryce, 12 Nov 2026: "Q should open the original email with the
 *  form"). */
function sourceHref(item: QueueItem): string | null {
  const found =
    item.source === 'Comb' && item.sourceExcerpt
      ? foundLink(item.sourceExcerpt)
      : null
  if (found) return found
  const link = item.sourceLink
  if (link && hostOf(link) && !onHost(link, 'airtable.com')) return link
  return item.emailLink ?? null
}

/** What Q does on this item for this person (queue-source.ts): the owner
 *  opens the source link as before; a teammate is shown the saved copy of a
 *  source only the owner can open (his Gmail, a message to him) or may not
 *  be able to (a Slack or Discord they're not in). */
function viewOf(
  item: QueueItem,
  owner: boolean,
  mailbox: string | null
): SourceView | null {
  return sourceView({
    mailbox,
    formWords: addressIn(item.replyTo) ?? item.title,
    href: sourceHref(item),
    owner,
    source: item.source,
    sourceText: item.sourceText ?? null,
    said: item.source === 'Comb' ? null : item.sourceExcerpt,
    airtableLink:
      item.source === 'Form' &&
      item.sourceLink &&
      onHost(item.sourceLink, 'airtable.com')
        ? item.sourceLink
        : null,
  })
}

function ago(iso: string | null): string {
  if (!iso) return ''
  const ms = Date.now() - new Date(iso).getTime()
  if (!Number.isFinite(ms)) return ''
  const m = Math.round(ms / 60000)
  if (m < 2) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 36) return `${h} h ago`
  return `${Math.round(h / 24)} days ago`
}

/** Midnight this morning in the viewer's own time zone. */
function startOfToday(): number {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** The viewer's calendar day at `ms`, as YYYY-MM-DD. */
function isoDate(ms: number): string {
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Decided at or after the given moment. A row with no decision time
 *  (there should be none) is shown rather than lost. */
/** When an item shown as decided comes back, if it was set aside with
 *  "Review again" rather than decided. Only for items isOpen()
 *  calls decided: an open status there means set aside. */
function setAsideUntil(item: QueueItem): string | null {
  return item.status === 'Pending' || item.status === 'Failed'
    ? item.reviewAgainOn
    : null
}

/** When it was decided, or set aside. */
function decidedAtOf(item: QueueItem): string | null {
  const later = setAsideUntil(item)
  return later ? asideOf(later, item.history).since : item.decidedAt
}

/** A rejection, including one whose record the Mac has since deleted (its
 *  row then says Applied). */
function isRejected(item: QueueItem): boolean {
  return item.status === 'Rejected' || item.declined
}

/** The mark beside a decision: a clock for an item set aside, or held for
 *  its week's notice. */
function doneIcon(item: QueueItem): string {
  if (setAsideUntil(item) || heldForNotice(item)) return ICON.clock
  return isRejected(item) ? ICON.x : ICON.check
}

/** Its color: amber while it is held, as it is not on the site yet. */
function doneTone(item: QueueItem): string {
  if (isRejected(item)) return styles.no
  return heldForNotice(item) ? styles.maybe : styles.yes
}

const DAY_MS = 24 * 60 * 60 * 1000

/** What can take a decision back: Undo, or – for a declined addition the
 *  Mac has deleted, or one declined over a day ago – Reopen, which brings
 *  the listing back (queue-reopen.ts). Null while it is on its way back. */
function takeBack(item: QueueItem): 'undo' | 'reopen' | null {
  if (isOpen(item)) return null
  if (item.reopening) return item.reopening.error ? 'reopen' : null
  if (item.declined && item.type === 'Add') {
    const at = Date.parse(item.decidedAt ?? '')
    if (item.status !== 'Rejected' || !(Date.now() - at < DAY_MS)) {
      return 'reopen'
    }
  }
  return 'undo'
}

/** One line of what the team did without a check (queue-team-done.ts): to a
 *  Queue item, or to a listing the search found. */
type TeamLine = { key: string; at: string; by: string } & (
  | { item: QueueItem; done: TeamDone }
  | { edit: TeamEdit }
)

/** A line that opens as a decision does, so Tab can step to it. */
function opensAsDecision(
  line: TeamLine
): line is TeamLine & { item: QueueItem; done: TeamDone } {
  return (
    'item' in line && (line.done.did === 'decided' || line.done.did === 'fixed')
  )
}

function decidedSince(item: QueueItem, since: number): boolean {
  // A row the Mac closed (taken out by the daily check) was never decided:
  // it has no Decided at, which read as today, so it sat in Done today as
  // "Published" (Bryce, 24 Nov 2026). It has its own line at the top.
  if (item.status === 'Closed') return false
  const at = decidedAtOf(item)
  const t = at ? Date.parse(at) : NaN
  return !Number.isFinite(t) || t >= since
}

/** "15 October", in the viewer's own time zone. */
function dayMonth(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
  })
}

/** "Today", "Yesterday", or "Monday 28 December". */
function dayHead(iso: string): string {
  const at = Date.parse(iso)
  if (isoDate(at) === isoDate(startOfToday())) return 'Today'
  // Noon the day before, so a clock change can't skip a day.
  if (isoDate(at) === isoDate(startOfToday() - DAY_MS / 2)) return 'Yesterday'
  return new Date(at).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}

/** "15 October 2026", in the viewer's own time zone. */
function dayMonthYear(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

/** Who is signed in, under the name their decisions are kept by
 *  (queue-history.ts); null when the page was not told. */
const MeContext = createContext<string | null>(null)

/** Who a "Note for Rob" can go to (noteTarget): the people whose decisions
 *  are checked first, by the names their own pages go by. Empty for anyone
 *  who doesn't decide. */
const TeamContext = createContext<readonly string[]>([])

/** Fields typed on a listing the search found that did not reach it. */
interface UnsavedListing {
  edits: Record<string, string>
  error: string
}

/** What a history line reads of an item. */
function historyRow(item: QueueItem): HistoryRow {
  return {
    id: item.id,
    type: item.type,
    source: item.source,
    status: item.status,
    decidedAt: item.decidedAt,
    declined: item.declined,
    reviewAgainOn: item.reviewAgainOn,
    // A copy of the item from before the page knew of histories has none.
    history: item.history ?? [],
    written:
      item.type === 'Change'
        ? item.changes
            .map(c => c.field)
            .filter(
              k =>
                !item.leftOut?.includes(k) &&
                !item.gone?.includes(k) &&
                !item.keptByFable?.includes(k)
            )
        : [],
    proposed: item.type === 'Change' ? item.changes.map(c => c.field) : [],
  }
}

/** What its timeline reads of it (queue-timeline.ts). */
function timelineRow(item: QueueItem): TimelineRow {
  return {
    ...historyRow(item),
    forBryce: item.forBryce,
    rejectReason: item.rejectReason,
  }
}

/** The same for the edits made to a listing where the search found it
 *  (listing-edits.ts): no Queue item, and no decision to show. */
function editsRow(record: string, history: HistoryEntry[]): HistoryRow {
  return {
    id: `edits:${record}`,
    type: 'Change',
    source: '',
    status: 'Applied',
    decidedAt: null,
    declined: false,
    reviewAgainOn: null,
    history,
    written: [],
    proposed: [],
  }
}

/** Who made the decision an item shows, when that was someone other than
 *  the person looking: your own decisions need no name beside them (Bryce,
 *  18 Nov 2026, with a second person about to decide items). Nothing for a
 *  decision with nobody on record. */
function DecidedBy({ item, lead = '' }: { item: QueueItem; lead?: string }) {
  const me = useContext(MeContext)
  const by = decidedBy(historyRow(item))
  if (!by || by === me) return null
  return (
    <span>
      {lead}by {by}
    </span>
  )
}

/** Back from "Review again": when it was set aside and for how long, while
 *  it is open again (queue-later.ts). */
function backFrom(item: QueueItem): Aside | null {
  return isOpen(item) ? backSince(item, Date.now()) : null
}

function show(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'string') return v
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (typeof v === 'number') return String(v)
  if (Array.isArray(v)) return v.map(show).join(', ')
  return JSON.stringify(v)
}

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/
const DATE_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/

/** An Airtable date as people write it: "1 February 2027", or with the
 *  time after a comma when the field carries one. Anything else comes
 *  back untouched. Only what is SHOWN goes through here; the value kept
 *  for editing and saving stays in Airtable's own YYYY-MM-DD (Bryce,
 *  17 Sept 2026: "show dates in friendly format"). */
function friendly(text: string): string {
  if (DATE_ONLY_RE.test(text)) {
    const [y, m, d] = text.split('-').map(Number)
    const date = new Date(Date.UTC(y, m - 1, d))
    if (Number.isNaN(date.getTime())) return text
    return date.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    })
  }
  if (DATE_TIME_RE.test(text)) return whenLabel(text) || text
  return text
}

/** A field's value as the page words it. Emptying the Newsletter hold is
 *  what lets a listing into the next newsletter, so there an empty value
 *  says "Not held" and not a dash (24 Dec 2026). */
function worded(field: string, v: unknown): string {
  return isHoldField(field) && isBlank(v) ? 'Not held' : friendly(show(v))
}

/** Saves a picture under its file name. A host that refuses a cross-site
 *  read cannot be fetched from here, so the picture opens in a tab instead
 *  (a plain download link is ignored by browsers for another site). */
async function downloadPicture(url: string, name: string | null) {
  try {
    const res = await fetch(url, { mode: 'cors' })
    if (!res.ok) throw new Error(String(res.status))
    const href = URL.createObjectURL(await res.blob())
    const a = document.createElement('a')
    a.href = href
    a.download = name ?? 'image'
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(href), 1000)
  } catch {
    window.open(url, '_blank', 'noopener')
  }
}

function fileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** One side of a change to an image field: the picture with a download
 *  button on hover, then its file name, then its size in pixels and bytes
 *  (the bytes only when the host lets the page read the file). A link that
 *  does not load gives way to the fallback (the record's own picture),
 *  then to the plain box with the name: never a broken picture. */
function Picture({
  url,
  fallback,
  name,
  label,
  onWhite = false,
  caption,
}: PictureSide & {
  /** Which one it is, over it in the large view (LogoViewer.tsx). */
  label: string
  /** On white, as the picture shows on the site (showsOnWhite). */
  onWhite?: boolean
  /** Said under the picture in place of its file name and size. */
  caption?: string
}) {
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null)
  const [bytes, setBytes] = useState<number | null>(null)
  // Keyed by URL where it is used, so a new picture is a fresh component.
  const [failed, setFailed] = useState<string[]>([])
  const src = [url, fallback].find(u => u && !failed.includes(u)) ?? null
  useEffect(() => {
    if (!src) return
    let cancelled = false
    fetch(src, { mode: 'cors' })
      .then(r => (r.ok ? r.blob() : null))
      .then(b => {
        if (!cancelled && b) setBytes(b.size)
      })
      .catch(() => {
        // the host does not allow a cross-site read: no byte count
      })
    return () => {
      cancelled = true
    }
  }, [src])
  const meta = [
    dims ? `${dims.w} × ${dims.h}` : null,
    bytes !== null ? fileSize(bytes) : null,
  ].filter(Boolean)
  return (
    <span className={styles.picture}>
      <span className={styles.pictureFrame}>
        {src ? (
          <OpensLarge label={label} name={name} onWhite={onWhite}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              key={src}
              className={`${styles.pictureImg} ${onWhite ? styles.pictureOnWhite : ''}`}
              src={src}
              alt=""
              onLoad={e => {
                const el = e.currentTarget
                if (el.naturalWidth) {
                  setDims({ w: el.naturalWidth, h: el.naturalHeight })
                }
              }}
              onError={() => {
                setBytes(null)
                setFailed(prev => [...prev, src])
              }}
            />
          </OpensLarge>
        ) : (
          <span className={`${styles.pictureImg} ${styles.pictureEmpty}`} />
        )}
        {src && (
          <button
            type="button"
            className={styles.pictureDownload}
            title={`Download ${name ?? 'the picture'}`}
            aria-label={`Download ${name ?? 'the picture'}`}
            onClick={() => void downloadPicture(src, name)}
          >
            <Icon src={ICON.download} size={12} />
          </button>
        )}
      </span>
      {caption ? (
        <span className={styles.pictureName}>{caption}</span>
      ) : (
        <>
          {name && <span className={styles.pictureName}>{name}</span>}
          {meta.length > 0 && (
            <span className={styles.pictureMeta}>{meta.join(' · ')}</span>
          )}
        </>
      )}
    </span>
  )
}

/** What a logo Logo Prep recolored to read on the card (or on the map's
 *  white pin) looks like in its own colors, for beside it: so whoever
 *  decides can see whether the change is needed (Bryce, 15 Dec 2026). It is
 *  only there to compare, so it sits in a dashed box headed "Not used":
 *  nobody should take it for what goes on the site (Bryce, the same day:
 *  "make it more obvious that the original colors one will not be
 *  published"). */
const ORIGINAL_COLORS = 'Original colors'
const ORIGINAL_COLORS_TIP =
  'Only to compare: the recolored logo is the one that goes on the site'

function NotUsed({
  row = false,
  children,
}: {
  /** Picture and words side by side (the field list), not stacked. */
  row?: boolean
  children: React.ReactNode
}) {
  return (
    <span
      className={`${styles.notUsed} ${row ? styles.notUsedRow : ''}`}
      title={ORIGINAL_COLORS_TIP}
    >
      {!row && <span className={styles.notUsedLabel}>Not used</span>}
      {children}
    </span>
  )
}

function OriginalColors({
  file,
  onWhite = false,
}: {
  file: PreparedFile
  onWhite?: boolean
}) {
  return (
    <NotUsed>
      <Picture
        key={file.url}
        url={file.url}
        fallback={null}
        name={file.filename}
        label={ORIGINAL_COLORS}
        onWhite={onWhite}
        caption={ORIGINAL_COLORS}
      />
    </NotUsed>
  )
}

/** What the record's pictures are (file name, size, type), by the link the
 *  field list holds for them – from the live read and from an upload.
 *  Module-wide, so the picture slot can look its own links up. */
const attachmentMeta = new Map<string, AttachmentInfo>()
function rememberAttachments(
  byField: Record<string, AttachmentInfo[]> | undefined
): void {
  if (!byField) return
  for (const list of Object.values(byField)) {
    for (const a of list) attachmentMeta.set(a.url, a)
  }
}

/** A field of the live read with its pictures' file names, so a decided
 *  change can tell whether the record still holds the old picture. */
function withNames(value: unknown): unknown {
  return withFileNames(value, url => attachmentMeta.get(url)?.filename)
}

const TYPE_LABEL: Record<string, string> = {
  'image/png': 'PNG',
  'image/jpeg': 'JPEG',
  'image/webp': 'WebP',
  'image/gif': 'GIF',
  'image/svg+xml': 'SVG',
}

/** "250 × 63 · 2 KB · WebP" for a picture the record holds. */
function attachmentMetaLine(a: AttachmentInfo): string {
  return [
    a.width && a.height ? `${a.width} × ${a.height}` : null,
    a.size !== null ? fileSize(a.size) : null,
    a.type
      ? (TYPE_LABEL[a.type] ?? a.type.replace(/^image\//, '').toUpperCase())
      : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** The cached card no longer speaks for this record: it changed. */
function forgetCard(item: QueueItem): void {
  if (item.targetTable && item.targetRecord) {
    forgetPreviews(item.targetTable, item.targetRecord)
  }
}

// Row pictures whose link has failed: never shown again, however often the
// server hands the same link back.
const deadLogos = new Set<string>()

/** The picture that Replace, Undo or Redo took off a record, held in the
 *  page – never in Airtable – so the next Undo can put it back. By item and
 *  field, so it is still there after moving to another item and back. A
 *  null file means the field was empty before the drop, so Undo empties
 *  it again. `redo` is set after an Undo: the next press puts the
 *  replacement back. */
interface ImageStash {
  file: PreviousImage | null
  redo: boolean
}
const imageStash = new Map<string, ImageStash>()
const STASH_LIMIT = 12
function stashImage(key: string, stash: ImageStash): void {
  imageStash.delete(key)
  imageStash.set(key, stash)
  while (imageStash.size > STASH_LIMIT) {
    const oldest = imageStash.keys().next().value
    if (oldest === undefined) break
    imageStash.delete(oldest)
  }
}

/** One write to an attachment field of an item's record (or, with `to` as
 *  'listing', of a listing the search found), through the upload route – a
 *  dropped file, an Undo or Redo, or (`prepared`) the logo Fable's field
 *  check proposes. What the write took off the record is
 *  stashed for the next Undo, by item and field, so the slot's Undo and a
 *  logo flag's Undo are the same move. Resolves to the field's new links;
 *  rejects with the reason it failed. */
function writePicture(
  ...args: Parameters<typeof sendPicture>
): Promise<string[]> {
  return inTurn(args[0], () => sendPicture(...args))
}

async function sendPicture(
  itemId: string,
  field: string,
  body: Record<string, unknown>,
  what: 'upload' | 'undo' | 'redo',
  to: 'id' | 'listing' = 'id'
): Promise<string[]> {
  const res = await fetch(UPLOAD_API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      [to]: itemId,
      field,
      ...body,
      ...(what === 'undo' ? { undo: true } : {}),
    }),
  })
  const data = (await res.json()) as {
    urls?: string[]
    attachments?: AttachmentInfo[]
    previous?: PreviousImage | null
    unchanged?: boolean
    error?: string
  }
  if (!res.ok || !data.urls) throw new Error(data.error ?? `HTTP ${res.status}`)
  rememberAttachments({ [field]: data.attachments ?? [] })
  // A write that changed nothing (the logo was already on the record) has
  // nothing for Undo to put back: the earlier stash stays.
  if (!data.unchanged) {
    stashImage(`${itemId}/${field}`, {
      file: data.previous ?? null,
      redo: what === 'undo',
    })
  }
  return data.urls
}

/** Undo (or Redo) of the last write to a field, from the stash; null when
 *  the page holds nothing to put back. */
async function undoPicture(
  itemId: string,
  field: string
): Promise<string[] | null> {
  const stash = imageStash.get(`${itemId}/${field}`)
  if (!stash) return null
  const what = stash.redo ? 'redo' : 'undo'
  if (stash.file) {
    const { filename, contentType, base64 } = stash.file
    return writePicture(
      itemId,
      field,
      { filename, contentType, data: base64 },
      what
    )
  }
  return writePicture(itemId, field, { clear: true }, what)
}

const NAME_KEYS = /\b(name|title)\b|^organi[sz]ation$/i
const DESC_KEYS = /description/i

function linkLabel(url: string): string {
  if (hostOf(url) === 'mail.google.com') return 'Open email'
  if (onHost(url, 'discord.com')) return 'Open Discord'
  if (onHost(url, 'airtable.com')) return 'Open in Airtable'
  return 'Open source'
}

/** Text, numbers, lists of text and empty fields can be typed into. Lists
 *  are edited as comma-separated text. Attachments and checkboxes cannot. */
function isEditable(v: unknown): boolean {
  return (
    typeof v === 'string' ||
    typeof v === 'number' ||
    v === null ||
    v === undefined ||
    (Array.isArray(v) && v.every(x => typeof x === 'string'))
  )
}

/** Field types Airtable stores as a number. */
const NUMERIC_TYPES = new Set(['number', 'currency', 'percent', 'rating'])

/** Turn what was typed back into the shape Airtable expects for that field:
 *  a list stays a list, a number stays a number, empty clears the field. */
function coerceEdits(
  edits: Record<string, string>,
  original: Record<string, unknown>,
  types: Map<string, FieldInfo> = new Map()
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, text] of Object.entries(edits)) {
    const was = original[k]
    const t = text.trim()
    const type = types.get(k)?.type
    if (type === 'checkbox') out[k] = t === 'true'
    else if (t === '') out[k] = null
    else if (type === 'multipleSelects' || Array.isArray(was)) {
      out[k] = t
        .split(',')
        .map(x => x.trim())
        .filter(Boolean)
    } else if (
      (NUMERIC_TYPES.has(type ?? '') || typeof was === 'number') &&
      !Number.isNaN(Number(t))
    ) {
      out[k] = Number(t)
    } else out[k] = text
  }
  return out
}

/** The row's saved edits in the shape the page's editors hold: text, a
 *  list as one comma-separated string. */
function editsAsText(edits: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(edits)) {
    if (v === null || v === undefined) out[k] = ''
    else if (typeof v === 'string') out[k] = v
    else if (Array.isArray(v)) {
      out[k] = v
        .map(x =>
          x && typeof x === 'object' && 'url' in (x as object)
            ? String((x as { url: unknown }).url)
            : String(x)
        )
        .join(', ')
    } else out[k] = String(v)
  }
  return out
}

/** The draft an item starts from: its saved edits and the fields it left
 *  out, when it is still open. It notes the suggestion waiting on the row
 *  (queue-suggest.ts), so a draft made before that one is made again. */
function draftOfRow(items: QueueItem[] | null | undefined, id: string): Draft {
  const item = items?.find(i => i.id === id)
  if (!item) return FRESH
  const at = suggestionAt(item.forBryce)
  if (!isOpen(item) && !setAsideUntil(item)) {
    return at ? { ...FRESH, seed: at } : FRESH
  }
  // A suggestion confirms as it was made: a suggested Reject's reason and
  // decline text are filled in, so R and Enter confirm it as suggested,
  // a suggested Review again its weeks, and a suggested Apply keeps the
  // choice made for a rule's public wording.
  const reject = rejectSeed(item.forBryce, item.rejectChips)
  const internal = publicSeed(item.forBryce)
  // A note typed before a reload and not sent yet (keptWords.ts).
  const note = keptWords(decisionNoteKey(id))
  // "Bryce checks first" as ticked before a reload (queue-check.ts).
  const check = keptTick(keptWords(checkKey(id)))
  if (
    !item.edits &&
    !item.leftOut &&
    !reject &&
    internal === null &&
    !at &&
    !note &&
    check === null
  ) {
    return FRESH
  }
  return {
    ...FRESH,
    edits: editsAsText(item.edits ?? {}),
    leftOut: item.leftOut ?? [],
    ...(reject ?? {}),
    weeks: weeksToType(weeksSeed(item.forBryce)),
    ...(internal !== null ? { keepInternal: internal } : {}),
    note,
    check,
    seed: at,
  }
}

/** A draft made again from its row (`row`, draftOfRow) after the item
 *  changed under it (queue-suggest.ts, staleDrafts). The edits and the
 *  reply draft are the row's, except a field changed on this page whose
 *  save has not gone yet (`unsaved`) and a reply still being typed or
 *  saved (`replyUnsaved`). What the page has open stays open. For a new
 *  suggestion (another seed) the call it was made with comes along too: a
 *  suggested Reject's reason unless a reject is already under way here,
 *  and a rule's public wording choice; for the same one (read again after
 *  a refusal) the choices made on this page stay. */
function remadeDraft(
  was: Draft,
  row: Draft,
  unsaved: ReadonlySet<string>,
  replyUnsaved: boolean
): Draft {
  const edits = { ...row.edits }
  let leftOut = row.leftOut
  for (const k of unsaved) {
    if (k === LEFT_OUT_KEY) leftOut = was.leftOut
    else if (k in was.edits) edits[k] = was.edits[k]
    else delete edits[k]
  }
  const fresh = was.seed !== row.seed
  const rejecting = was.mode === 'reject'
  return {
    ...was,
    edits,
    leftOut,
    reply: was.editingReply || replyUnsaved ? was.reply : row.reply,
    chip: fresh && !rejecting ? row.chip : was.chip,
    other: fresh && !rejecting ? row.other : was.other,
    decline: fresh && !rejecting ? row.decline : was.decline,
    keepInternal: fresh ? row.keepInternal : was.keepInternal,
    seed: row.seed,
  }
}

/** A new edit to a left-out field (the chat's too) puts it back with that
 *  value; an edit it had when it was left out stays with it for Put back. */
function settle(was: Draft, next: Draft): Draft {
  const back = next.leftOut.filter(
    k => k in next.edits && next.edits[k] !== was.edits[k]
  )
  return back.length
    ? { ...next, leftOut: next.leftOut.filter(k => !back.includes(k)) }
    : next
}

/** The edits that go with Accept: not those of a field left out. */
function activeEdits(d: Draft): Record<string, string> {
  return d.leftOut.length
    ? Object.fromEntries(
        Object.entries(d.edits).filter(([k]) => !d.leftOut.includes(k))
      )
    : d.edits
}

/** Whether an addition still needs its position picked before Accept: its
 *  page keeps a manual order and neither the edits nor the record give it
 *  a Sort (Bryce, 28 Oct 2026). */
function unplacedAdd(
  item: QueueItem,
  live: { fields: Record<string, unknown>; schema: FieldInfo[] } | null,
  edits: Record<string, string>
): boolean {
  return needsPlace(
    item.type,
    live?.schema ?? [],
    SORT_FIELD in edits
      ? edits[SORT_FIELD]
      : (live?.fields ?? item.fields ?? {})[SORT_FIELD]
  )
}

/** The fields an addition's page needs that the record, with the edits in,
 *  still leaves empty: Accept waits for them (Bryce, 29 Oct 2026). Nothing
 *  for a change, whose listing is already out. */
function unfilledAdd(
  item: QueueItem,
  live: { fields: Record<string, unknown>; schema: FieldInfo[] } | null,
  edits: Record<string, string>
): string[] {
  if (item.type !== 'Add') return []
  return neededLeft(
    item.page,
    item.targetTable,
    live?.fields ?? item.fields ?? {},
    edits,
    live?.schema ?? []
  )
}

/** A /map listing as its pin on the map strip, read from the record with
 *  the edits over it: an edit to its Short name, Scale or Category shows on
 *  the strip at once. */
function pinOf(
  fields: Record<string, unknown>,
  edits: Record<string, string>,
  fallbackName: string
) {
  const text = (k: string): string => {
    const v = k in edits ? edits[k] : fields[k]
    if (Array.isArray(v)) return v.map(String).join(', ')
    return typeof v === 'string' ? v.trim() : ''
  }
  const logo = fields['Logo (for map)']
  const first = Array.isArray(logo) ? logo[0] : logo
  const title = text('Long name') || fallbackName
  return {
    title,
    label: text('Short name') || title,
    description: text('Description') || null,
    category: text('Category'),
    status: text('Status') || null,
    scale: text('Scale') || null,
    logo:
      typeof first === 'string'
        ? first
        : first && typeof first === 'object' && 'url' in first
          ? String((first as { url: unknown }).url)
          : null,
  }
}

/** What "Edit another field" calls a /map listing's x and y: picking it
 *  opens the map strip. */
const SPOT_ENTRY = 'Spot on the map'

const spotText = (at: Spot | null): string =>
  at ? `${at.x.toFixed(1)}, ${at.y.toFixed(1)}` : '—'

/** What the map under a community (PinSpot.tsx) reads of it, as it would go
 *  out. Null when it has no place to show: a group that is open to anyone,
 *  anywhere, has no Location and no pin. */
function pinnedOf(
  table: string | null,
  fields: Record<string, unknown>,
  edits: Record<string, string>
) {
  if (!hasPins(table)) return null
  const all = { ...fields, ...edits }
  const at = pinOn(fields, edits)
  if (!at && !onMap(all)) return null
  return {
    at,
    location: plainText(all.Location),
    activityLevel: plainText(all['Activity level']),
  }
}

const plainText = (v: unknown): string =>
  typeof v === 'string' ? v.trim() : ''

function sameEdits(
  a: Record<string, string>,
  b: Record<string, string>
): boolean {
  const ka = Object.keys(a)
  return ka.length === Object.keys(b).length && ka.every(k => a[k] === b[k])
}

function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i])
}

/** Waiting for a decision. An item set aside with "Review again"
 *  counts as decided until its date. */
function isOpen(item: QueueItem): boolean {
  return (
    (item.status === 'Pending' ||
      item.status === 'Revising' ||
      item.status === 'Failed') &&
    !laterUntil(item, Date.now())
  )
}

/** The edits a card preview is built with before the admin touches
 *  anything: a Change shows its proposed values, but for the fields left
 *  out; an Add shows the record. */
function proposedEdits(
  item: QueueItem,
  leftOut: string[] = item.leftOut ?? []
): Record<string, unknown> {
  return item.type === 'Change'
    ? Object.fromEntries(
        item.changes
          .filter(c => !leftOut.includes(c.field))
          .map(c => [c.field, c.to])
      )
    : {}
}

/** What the lookup answers: a listing's name as it is now, its logo, its own
 *  link and (published events and training) its dates, each by target
 *  record, for the records that have one. */
interface TargetLookup {
  names: Record<string, string>
  logos: Record<string, string>
  links: Record<string, string>
  dates: Record<string, ListingDates>
}
const NO_TARGETS: TargetLookup = { names: {}, logos: {}, links: {}, dates: {} }

/** Records whose name, picture and link have been asked for already, so a
 *  refresh of the list asks only for the rows that are new to it. */
const askedTargets = new Set<string>()

/** The list arrives without most logos, with each listing's name as it was
 *  when its item was filed, and a Change row without its listing's link (its
 *  proposal names only the fields it edits), so it lands at once; this asks
 *  for the names, pictures and links (the site's catalog, then the records
 *  themselves for unpublished targets) and answers with each by target
 *  record. `moved` names the records written to since, which are asked for
 *  again. Best effort: no logo or link is not worth an error. */
async function loadTargets(
  items: QueueItem[],
  moved: ReadonlySet<string> = new Set()
): Promise<TargetLookup> {
  const targets = new Map<
    string,
    { table: string; record: string; fresh?: true }
  >()
  for (const { targetTable: table, targetRecord: record } of items) {
    if (!table || !record || targets.has(record)) continue
    const fresh = moved.has(record)
    if (askedTargets.has(record) && !fresh) continue
    askedTargets.add(record)
    targets.set(record, { table, record, ...(fresh ? { fresh } : {}) })
  }
  if (!targets.size) return NO_TARGETS
  const all: TargetLookup = { names: {}, logos: {}, links: {}, dates: {} }
  // One part after another: the first has the site's catalog read, and the
  // rest find it ready.
  for (const part of inCalls([...targets.values()])) {
    const found = await askTargets(part)
    if (found) {
      Object.assign(all.names, found.names)
      Object.assign(all.logos, found.logos)
      Object.assign(all.links, found.links)
      Object.assign(all.dates, found.dates)
    } else {
      // not answered: asked again the next time
      for (const t of part) askedTargets.delete(t.record)
    }
  }
  return all
}

/** The lookup itself; null when it was not answered. */
async function askTargets(
  targets: { table: string; record: string; fresh?: true }[]
): Promise<TargetLookup | null> {
  try {
    const res = await fetch(`${API}/logos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targets }),
    })
    const data = (await res.json()) as Partial<TargetLookup>
    if (res.ok && (data.logos || data.links || data.dates)) {
      return {
        names: data.names ?? {},
        logos: data.logos ?? {},
        links: data.links ?? {},
        dates: data.dates ?? {},
      }
    }
  } catch {
    // the caller decides what a missing answer means
  }
  return null
}

/** The logo of the listing a row is about, for a row that is not in the
 *  page's list; null when it has none. */
async function readRowLogo(row: string): Promise<string | null> {
  const res = await fetch(`${API}?id=${encodeURIComponent(row)}`, {
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const { item } = (await res.json()) as { item?: QueueItem }
  if (!item) return null
  if (item.logo) return item.logo
  if (!item.targetTable || !item.targetRecord) return null
  const found = await askTargets([
    { table: item.targetTable, record: item.targetRecord },
  ])
  return found?.logos[item.targetRecord] ?? null
}

/** The logo of the listing a rule came from. */
interface OriginLogo {
  /** The item itself, while the page's list holds it. */
  item: QueueItem | null
  /** Null while it is being read, or when the listing has none. */
  src: string | null
  /** Its link has stopped working (Airtable links last a few hours). */
  onDead: () => void
}

/** The logo that goes beside the listing's name on a rule's card (Bryce, 24
 *  Dec 2026: "Let's show the logo as well to help me remember the
 *  listing"). From the item itself while the page's list holds it, as it
 *  does when a rule pops up right after a decision; an older decision's row
 *  is read once. Null when the rule names no item: nothing is drawn. */
function useOriginLogo(
  items: QueueItem[] | null,
  rule: QueueItem | null | undefined,
  faceOf: (item: QueueItem) => ListFace,
  logoDied: (item: QueueItem, shown: string | null) => void
): OriginLogo | null {
  const row = rule?.ruleOrigin?.row ?? null
  const listed = row ? items?.find(i => i.id === row) : undefined
  const [read, setRead] = useState<Record<string, string | null>>({})
  const unread = row && items && !listed && !(row in read) ? row : null
  useEffect(() => {
    if (!unread) return
    let left = false
    readRowLogo(unread)
      .catch((e: unknown) => {
        // The rule reads fine without it.
        console.warn('[queue] rule logo unavailable', e)
        return null
      })
      .then(src => {
        if (!left) setRead(prev => ({ ...prev, [unread]: src }))
      })
    return () => {
      left = true
    }
  }, [unread])
  if (!row) return null
  if (listed) {
    const { logo } = faceOf(listed)
    return {
      item: listed,
      src: logo,
      onDead: () => logoDied(listed, logo),
    }
  }
  return {
    item: null,
    src: read[row] ?? null,
    onDead: () => setRead(prev => ({ ...prev, [row]: null })),
  }
}

/** The row with the picture and link the lookup found for it, when the
 *  row came without them. */
function withTarget(i: QueueItem, found: TargetLookup): QueueItem {
  const rec = i.targetRecord
  if (!rec) return i
  const logo = !i.logo && found.logos[rec] ? found.logos[rec] : null
  const url = !i.url && found.links[rec] ? found.links[rec] : null
  if (!logo && !url) return i
  return { ...i, logo: logo ?? i.logo, url: url ?? i.url }
}

/** Build every open item's card in one request and hold them ready, so
 *  opening an item never waits on Airtable. Best effort. */
async function preloadCards(items: QueueItem[]): Promise<void> {
  const targets = items
    .filter(
      i =>
        isOpen(i) &&
        (i.type === 'Add' || i.type === 'Change') &&
        i.targetTable &&
        i.targetRecord
    )
    .map(i => ({
      table: i.targetTable as string,
      record: i.targetRecord as string,
      edits: proposedEdits(i),
    }))
  for (const part of inCalls(targets)) await preloadPart(part)
}

async function preloadPart(
  targets: { table: string; record: string; edits: Record<string, unknown> }[]
): Promise<void> {
  try {
    const res = await fetch(`${API}/previews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targets }),
    })
    const data = (await res.json()) as {
      cards?: ({ kind: PreviewKind | null; listing?: unknown } | null)[]
    }
    const cards = data.cards
    if (!res.ok || !Array.isArray(cards)) return
    // One card per target, in order: two items on one record (a logo flag
    // and a rename) each keep their own edits.
    seedPreviews(
      targets.slice(0, cards.length).map((t, at) => ({
        ...t,
        preview: cards[at] ?? { kind: null },
      }))
    )
  } catch {
    // the single-card route still works
  }
}

/** The toast shows for nine seconds; U undoes the last decision for five
 *  minutes after it, toast or no toast (Bryce, 11 Sept 2026). */
const TOAST_MS = 9000
/** The slide down at the end, part of TOAST_MS. Matches the CSS. */
const TOAST_OUT_MS = 220
const UNDO_MS = 5 * 60 * 1000

// Recurring programs live under /training's "recurring" view.
const RECURRING_TABLE = 'tblEEIbj6dW5oS4cX'

/** The page as shown on the row and the detail: recurring programs sit in
 *  /training's own "recurring" view, so they say so. */
function pageLabel(item: QueueItem): string | null {
  if (!item.page) return null
  return item.targetTable === RECURRING_TABLE
    ? `${item.page} (recurring)`
    : item.page
}

/** One of the other listings with the same change waiting, as its line
 *  shows it (SameChange.tsx): what it holds now, and any file it would
 *  get. */
function sameChangeRow(
  item: QueueItem,
  name: string,
  alone: string | null
): SameChangeRow {
  const pictures: SameChangeRow['pictures'] = []
  const was: string[] = []
  for (const c of item.changes) {
    const url = touchesPicture(c)
      ? pictureOf(c.to, null, { pictureField: true })?.url
      : null
    if (url) pictures.push({ url, onWhite: showsOnWhite(c.field) })
    else was.push(worded(c.field, c.from))
  }
  return {
    id: item.id,
    name,
    page: pageLabel(item),
    logo: item.logo,
    was: was.length ? was.join(' · ') : null,
    pictures,
    alone,
  }
}

/** The item's page as the site's nav names and draws it, for its tag at
 *  the top of the item; null for a page the site does not list. */
function navPage(
  item: Pick<QueueItem, 'page'>
): { title: string; icon: string } | null {
  const path = item.page?.trim().toLowerCase()
  const site = path === '/founder-toolkit' ? '/founders' : path
  return Object.values(SITE_PAGES).find(p => p.path === site) ?? null
}

/** Inside a page's tag: a small copy of the page's item in the site's nav
 *  (Bryce, 29 Oct 2026), with "recurring" where the nav shows its count. */
function PageTagBody({
  nav,
  recurring,
}: {
  nav: { title: string; icon: string }
  recurring: boolean
}) {
  return (
    <>
      <span className={styles.pageTagIcon}>
        <Icon
          className="color-teal-800"
          src={`/images/icons/${nav.icon}`}
          size={12}
        />
      </span>
      {nav.title}
      {recurring && <span className={styles.pageTagNote}>recurring</span>}
    </>
  )
}

/** What search looks through for one item; `name` is what its row goes by
 *  now. */
function searchDocOf(item: QueueItem, name: string): SearchDoc {
  return searchDoc(
    itemParts(item, {
      title: name,
      was: storedName(item),
      heading: splitTitle(item).heading,
      page: pageLabel(item),
      source:
        item.source === 'Comb' && item.sourceExcerpt
          ? foundLabel(item.sourceExcerpt)
          : item.sourceExcerpt,
    }),
    [item.id, item.targetRecord ?? '']
  )
}

/** What search looks through, per item. Built again only when the list or a
 *  name in it changes, so each key typed just runs the words over it. */
function useSearchDocs(
  list: QueueItem[] | null,
  faceOf: (item: QueueItem) => ListFace
): Map<string, SearchDoc> {
  // As text, so an edit that renames nothing leaves the documents be.
  const renamed = useMemo(
    () =>
      JSON.stringify(
        (list ?? [])
          .map(i => [i.id, faceOf(i).name, storedName(i)])
          .filter(([, now, was]) => now !== was)
          .map(([id, now]) => [id, now])
      ),
    [list, faceOf]
  )
  return useMemo(() => {
    const names = new Map(JSON.parse(renamed) as [string, string][])
    return new Map(
      (list ?? []).map(i => [
        i.id,
        searchDocOf(i, names.get(i.id) ?? storedName(i)),
      ])
    )
  }, [list, renamed])
}

// Their reply to a decline brought the item back, or they answered the
// question he asked before deciding (queue-asked.ts). Either way someone
// outside waits to hear from him, so the item heads Requests whatever its
// source (Bryce, 15 Dec 2026: "Do those not go into requests? I feel like
// they should"). Until then it headed Urgent, which is for dates.
const REPLIED_LABEL = 'Replied to your decline'
const ANSWERED_LABEL = 'Answered your question'

/** Where the question he asked on an open item stands now, or null. */
function askedNow(item: QueueItem): AskedState | null {
  return item.asked
    ? askedState({ ...item, dates: addedDates(item) }, Date.now())
    : null
}

/** What the "Waiting on them" button does on this open item now: `wait`
 *  (he has asked them something outside email), `stop` (it is waiting on
 *  such a question), or null when it waits on an emailed question, which
 *  the Mac follows in Gmail by itself (queue-asked.ts). */
function waitChoice(item: QueueItem): 'wait' | 'stop' | null {
  if (askedNow(item) !== 'waiting') return 'wait'
  return item.asked?.elsewhere ? 'stop' : null
}

/** Fable's second look at an addition, once they have answered. */
function reviewNow(item: QueueItem): 'done' | 'running' | null {
  return reviewStage(item, Date.now())
}

/** The live page, landing on this record's card (every site card carries
 *  its record id as an anchor; ScrollToHash finds it once rendered). */
function livePageUrl(
  item: Pick<QueueItem, 'page' | 'targetTable' | 'targetRecord'>
): string {
  const view = item.targetTable === RECURRING_TABLE ? '?view=recurring' : ''
  const hash = item.targetRecord ? `#${item.targetRecord}` : ''
  return `https://aisafety.com${item.page ?? ''}${view}${hash}`
}

/** The listing's name goes to the clipboard on the way to the live page,
 *  ready to paste into the site search or Airtable. */
function copyListingName(name: string): void {
  navigator.clipboard?.writeText(name).catch(() => {})
}

function acceptLabel(
  item: QueueItem,
  edits: Record<string, string> = {},
  leftOut: string[] = item.leftOut ?? []
): string {
  if (item.type === 'Add') return 'Publish'
  if (item.type === 'Change') {
    // a field edited beyond the (empty) proposal makes it a change too; a
    // proposal whose every field is left out has nothing to apply
    if (
      item.changes.some(c => !leftOut.includes(c.field)) ||
      Object.keys(edits).length
    ) {
      return 'Apply change'
    }
    // Nothing to apply: a Broom flag is accepted as a flag; anything else
    // (a correction that needed the owner) is just marked done.
    return item.source === 'Broom' ? 'Accept flag' : 'Mark done'
  }
  return 'Apply rule'
}

function verdictWord(item: { verdict: Verdict | null }): string {
  return verdictWords(item.verdict)
}

/** An emailed request whose reply draft still has to reach Gmail. */
function wantsDraft(item: QueueItem): boolean {
  return (
    !heldForNotice(item) &&
    Boolean(item.replyDraft) &&
    (item.source === 'Email' || item.source === 'Form') &&
    item.replyStatus !== 'Saved' &&
    item.replyStatus !== 'Sent' &&
    !item.alreadyReplied
  )
}

// Rejections from this time on get a reply drafted in Gmail (the Mac's
// worker keeps to the same start); older ones never had one promised.
const REJECT_REPLIES_SINCE = Date.parse('2026-10-04T11:50:00Z')

/** A rejected emailed or form suggestion whose reply is not in Gmail yet
 *  (Bryce, 4 Oct 2026: a rejection gets an email response too), or a
 *  rejected Discord request whose decline is not written yet (5 Oct 2026). */
function wantsRejectReply(item: QueueItem): boolean {
  return (
    item.status === 'Rejected' &&
    (item.source === 'Email' ||
      item.source === 'Form' ||
      item.source === 'Discord') &&
    Boolean(item.replyTo) &&
    !item.alreadyReplied &&
    !item.declinedBefore &&
    item.rejectReply?.state !== 'saved' &&
    item.rejectReply?.state !== 'ready' &&
    Date.parse(item.decidedAt ?? '') >= REJECT_REPLIES_SINCE
  )
}

/** A rejected Discord request's decline, ready to copy. */
function discordRejectText(item: QueueItem): string | null {
  return item.source === 'Discord' &&
    item.status === 'Rejected' &&
    item.rejectReply?.state === 'ready'
    ? item.rejectReply.text
    : null
}

/** A /map policy org held for its week's notice (queue-notice.ts): its
 *  reply ("it's on aisafety.com/map") waits until it is live. */
function heldForNotice(item: QueueItem): boolean {
  return (
    item.status === 'Accepted' && item.type === 'Add' && Boolean(item.notice)
  )
}

/** The same, with the notice email still to go out. */
function noticeToSend(item: QueueItem): boolean {
  return (
    heldForNotice(item) && Boolean(item.notice && noticeUnsent(item.notice))
  )
}

/** What a decision's toast says once its Discord reply is on the clipboard. */
const COPIED_NOTE = 'Reply copied · paste it in Discord'

/** The Discord reply a decision's toast offers: the one copied with the
 *  decision, else the one ready once the decision landed. Such a toast stays
 *  up until Discord is opened, it is closed, or the next decision, so the
 *  paste is not forgotten (Bryce, 15 Oct 2026). */
function toastReply(toast: Toast): string | null {
  // A suggestion has no reply to send yet: that follows the decision.
  if (
    toast.item.source !== 'Discord' ||
    toast.later ||
    toast.reopen ||
    toast.suggested ||
    toast.sentBack ||
    toast.answered
  )
    return null
  if (toast.state === 'failed' || toast.state === 'undoing' || toast.undone)
    return null
  if (!toast.no && heldForNotice(toast.item)) return null
  if (toast.copied) return toast.copied
  if (toast.state !== 'done') return null
  return (
    (toast.no ? discordRejectText(toast.item) : toast.item.replyDraft) || null
  )
}

function replyLabel(item: QueueItem, me: string | null): string {
  if (item.alreadyReplied) return 'Already replied by hand · no draft'
  if (item.status === 'Rejected' && item.declinedBefore) {
    return 'They have your first decline · no new draft'
  }
  if (item.status === 'Rejected') {
    if (item.source === 'Discord') {
      // A ready decline shows as Copy reply / Open on Discord instead.
      if (item.rejectReply?.state === 'failed') return 'Reply failed'
      return wantsRejectReply(item) ? 'Fable is writing the reply' : ''
    }
    if (item.rejectReply?.state === 'saved') {
      return `Reply draft saved in ${whoseGmail(item.rejectReply.box, me)}`
    }
    if (item.rejectReply?.state === 'failed') return 'Reply draft failed'
    return wantsRejectReply(item) ? 'Reply on its way to Gmail' : ''
  }
  if (!item.replyDraft) return ''
  if (heldForNotice(item)) return 'Reply waits until it goes live'
  // A Discord reply is copied and sent by hand: nothing to report here.
  if (item.source === 'Discord') return ''
  if (item.replyStatus === 'Saved') {
    return `Draft saved in ${whoseGmail(item.replyBox, me)}`
  }
  if (item.replyStatus === 'Sent') return 'Reply sent'
  if (item.replyStatus === 'Failed') return 'Draft failed'
  if (item.status === 'Applied' || item.status === 'Accepted') {
    return 'Draft on its way to Gmail'
  }
  return ''
}

/** Where a question that has not gone yet is. */
function questionDraft(asked: Asked, me: string | null): string {
  return isOwnGmail(asked.box, me)
    ? 'Your question is saved as a draft in your Gmail'
    : `The question is saved as a draft in ${whoseGmail(asked.box, me)}`
}

function doneLabel(item: QueueItem, me: string | null): string {
  const later = setAsideUntil(item)
  if (later) return `Back on ${dayMonth(later)}`
  if (isRejected(item)) return 'Rejected'
  // A /map policy org held for its week's notice (queue-notice.ts).
  if (heldForNotice(item) && item.notice) return noticeLabel(item.notice, me)
  if (item.status === 'Accepted') return 'Accepted'
  if (item.type === 'Add') return 'Published'
  if (item.type === 'Change') {
    const n = item.changes.filter(
      c => !item.leftOut?.includes(c.field) && !item.gone?.includes(c.field)
    ).length
    if (n === 0) return item.source === 'Broom' ? 'Flag cleared' : 'Done'
    return `Changed ${n} field${n === 1 ? '' : 's'}`
  }
  return 'Applied'
}

/** The page's edits that went out with an applied item, as text; none for
 *  any other decision (a rejection keeps them on the row unwritten). */
/** An addition already published or a change already applied: its fields
 *  still edit, straight onto the listing (fixItem in queue.ts). */
function fixable(item: QueueItem): boolean {
  if (item.status !== 'Applied' || item.declined) return false
  if (item.type === 'Add') return true
  return (
    item.type === 'Change' && Boolean(item.targetTable && item.targetRecord)
  )
}

function appliedEdits(item: QueueItem): Record<string, string> {
  return item.status === 'Applied' ? editsAsText(item.edits ?? {}) : {}
}

/** A decided item's chat cards: the decision's button, and what it wrote
 *  to the listing. Null while the item is open. Only an applied decision
 *  wrote the row's edits; a rejection keeps them on the row but writes
 *  nothing. */
function decidedOf(item: QueueItem): Decided | null {
  if (isOpen(item)) return null
  const edits = editsAsText(item.edits ?? {})
  return {
    label: acceptLabel(item, edits),
    sent: item.status === 'Applied' ? edits : {},
    reply:
      item.status === 'Applied' || item.status === 'Accepted'
        ? item.replyDraft
        : null,
    decline:
      item.status === 'Rejected' ? (item.rejectReply?.text ?? null) : null,
  }
}

/** The toast and the row while a decision is on its way to Airtable. */
/** What happens when an item set aside comes back: Fable reviews an
 *  addition's listing again first (the Mac worker's `later` duty); anything
 *  else is simply back in the list. */
function laterNote(item: QueueItem): string {
  return item.type === 'Add' && item.targetRecord
    ? 'Fable reviews it again first'
    : 'Back in the list then'
}

/** The listing's own next date, "Closes 14 Jan", for picking how long an item
 *  is set aside; null when none comes within the longest wait. */
function dateToCome(fields: Record<string, unknown>): string | null {
  return nextDate(
    addedDates({ type: 'Add', fields }),
    isoDate(Date.now()),
    MAX_WEEKS * 7
  )
}

/** What Delete asks before it goes ahead: it has no Undo. */
function deleteAsk(item: QueueItem): string {
  const after =
    'No reply goes out, Fable learns nothing from it, and it can’t be undone.'
  if (item.type === 'Add' && item.targetRecord) {
    return `Delete this item and its unpublished Airtable record? ${after}`
  }
  if (item.type === 'Change') {
    return `Delete this item? The listing stays as it is. ${after}`
  }
  return `Delete this item? ${after}`
}

/** The toast's second line after a Delete: what went with the item. */
function deletedNote(item: QueueItem): string {
  if (item.type === 'Add' && item.targetRecord) {
    return 'Its Airtable record is gone too · no reply'
  }
  if (item.type === 'Change') return 'The listing is unchanged · no reply'
  return 'No reply'
}

/** The fields an Undo could not put back, as the toast says them. */
function notPutBackNote(fields: string[]): string {
  const one = fields.length === 1
  const names = one
    ? fields[0]
    : `${fields.slice(0, -1).join(', ')}${fields.length > 2 ? ',' : ''} and ${fields[fields.length - 1]}`
  return `The listing still has the new ${names} – the old ${one ? 'one' : 'ones'} couldn’t be put back`
}

function workingLabel(item: QueueItem, action: Decision, d?: Draft): string {
  if (action === 'reject') return 'Rejecting…'
  if (action === 'delete') return 'Deleting…'
  if (action === 'later') return 'Setting it aside…'
  const label = acceptLabel(item, d && activeEdits(d), d?.leftOut)
  if (label === 'Publish') return 'Publishing…'
  if (label === 'Accept flag' || label === 'Mark done') return 'Accepting…'
  return 'Applying…'
}

/** A decision waiting for Fable's reply on its item, in its own words:
 *  what it does once the reply is done ("Publishes"), and what is said
 *  when it does not go through ("Not published"). */
const AFTER_REPLY_WORDS: Record<string, [string, string]> = {
  'Publishing…': ['Publishes', 'Not published'],
  'Rejecting…': ['Rejects', 'Not rejected'],
  'Deleting…': ['Deletes', 'Not deleted'],
  'Setting it aside…': ['Goes out of the list', 'Not set aside'],
  'Accepting…': ['Accepts', 'Not accepted'],
  'Applying…': ['Applies', 'Not applied'],
}

/** The weeks a Review again goes with; nothing for any other decision. */
function weeksIn(extra?: Record<string, unknown>): number | undefined {
  return weeksOf(extra?.weeks) ?? undefined
}

function afterReplyWords(
  item: QueueItem,
  action: Decision,
  mode: QueueMode,
  d?: Draft,
  extra?: Record<string, unknown>
): [string, string] {
  if (mode === 'suggest') {
    const word = suggestWord(
      action as SuggestDid,
      item.type,
      weeksIn(extra)
    ).toLowerCase()
    return [`Suggests ${word}`, 'Not suggested']
  }
  return (
    AFTER_REPLY_WORDS[workingLabel(item, action, d)] ?? ['Goes', 'Not done']
  )
}

/** What a decision is made on, for the check after a reply
 *  (queue-chat-replying.ts). */
function seenOf(item: QueueItem, shown: string | null): Seen {
  return {
    verdict: item.verdict ?? null,
    reasons: (item.reasons ?? []).join('\n'),
    shown,
  }
}

/** A decision pressed while Fable was still replying on its item: it waits
 *  on the page and goes through once the reply has ended, unless the reply
 *  changed the item (queue-chat-replying.ts). */
interface ReplyWait {
  /** The item as he decided it. */
  item: QueueItem
  /** When it was pressed, by this browser's clock (epoch ms). */
  at: number
  action: Decision
  extra: Record<string, unknown>
  inPlace: boolean
  /** What it was made on, compared once the reply has ended. */
  seen: Seen
  /** The fingerprint the decision goes with (queue-shown.ts). */
  shown: string | null
  /** The draft as it was: a suggestion goes with its edits and note. */
  draft: Draft
}

/** How a decision is made: `inPlace` from the rule pop-up (the page stays
 *  where it is); `fromWait` one that waited for Fable's reply, which goes
 *  with what he saw (`shown`, `draft`) and lands quietly. */
type ActOpts = {
  inPlace?: boolean
  fromWait?: boolean
  shown?: string | null
  draft?: Draft
}

interface Draft {
  /** reject: picking a reason. delete: asked to confirm, since a delete
   *  has no Undo. why: "Bryce checks first", a short note on why before a
   *  suggested Publish or Apply goes (Bryce, 5 Dec 2026). later: picking
   *  how many weeks until it is reviewed again (ReviewAgain.tsx). */
  mode: 'idle' | 'reject' | 'delete' | 'why' | 'later'
  /** later: the text of the box for another number of weeks. */
  weeks: string
  edits: Record<string, string>
  /** A change's proposed fields left out with the cross: Accept does not
   *  write them, so the listing keeps what it holds there. */
  leftOut: string[]
  editing: string | null
  chip: string | null
  other: string
  /** The reply draft as edited on the page (null = as written at intake). */
  reply: string | null
  editingReply: boolean
  /** The rejection reply as retyped on the page (null = Fable's, written
   *  in advance for each reason); an edit is sent whatever the reason. */
  decline: string | null
  editingDecline: boolean
  /** The reason the pointer or keyboard is on while the reasons are open:
   *  the rejection reply follows it, so what is shown is what is sent. */
  focusChip: string | null
  /** A rule that brings wording for the public listing policy: true = the
   *  rule applies and the public page stays as it is, false = the wording
   *  goes on it (null = as saved on the row, which starts as "goes on"). */
  keepInternal: boolean | null
  /** That wording's box is open for typing (Bryce, 27 Nov 2026). */
  editingPublic: boolean
  /** His words for it that are not on the row yet: being saved, or refused
   *  (publicError says why). null = the row's words. Apply waits for a
   *  save, and never goes while one is refused. */
  publicText: string | null
  publicError: string | null
  /** One of a rule's edits open for typing what it puts in its file, by
   *  its place in the rule's edits (Bryce, 9 Dec 2026: "Let's make the
   *  exact rules editable manually"); null = none. */
  editingRule: number | null
  /** His words for that edit not on the row yet: being saved, or refused
   *  (ruleError says why). null = the row's words. Apply waits for a save,
   *  and never goes while one is refused. */
  ruleText: { index: number; text: string } | null
  ruleError: string | null
  /** "Bryce checks first": a note to go with a suggested Publish, Delete or
   *  Review again (a suggested Reject carries its reason). */
  note: string
  /** "Bryce checks first" on this one item, for someone who decides the
   *  rest themselves (queue-check.ts); null = not touched. */
  check: boolean | null
  /** The time of the suggestion waiting on the row when this draft was made
   *  from it, or null (queue-suggest.ts, suggestionAt). A draft made before
   *  a suggestion arrived holds the edits the page had then, so the page
   *  makes it again from the row (staleDrafts). */
  seed: string | null
  busy: boolean
  error: string | null
  /** The error only says the item was updated in the moments before the
   *  press, so nothing went out: said as "updated", not "failed". */
  held: boolean
}

const FRESH: Draft = {
  mode: 'idle',
  weeks: '',
  edits: {},
  leftOut: [],
  editing: null,
  chip: null,
  other: '',
  reply: null,
  editingReply: false,
  decline: null,
  editingDecline: false,
  focusChip: null,
  keepInternal: null,
  editingPublic: false,
  publicText: null,
  publicError: null,
  editingRule: null,
  ruleText: null,
  ruleError: null,
  note: '',
  check: null,
  seed: null,
  busy: false,
  error: null,
  held: false,
}

/** What the page sends about a teammate's suggestion or question
 *  (queue-suggest.ts): take it back or dismiss it, ask, answer, or send a
 *  suggestion back to its author with a note. */
type ForBryceAction = 'withdraw' | 'ask' | 'answer' | 'sendBack' | 'note'

/** Who a "Note for Rob" (Z) goes to: the first of the people whose
 *  decisions are checked first, on an open item nothing waits on and
 *  nothing is with anyone, for someone who decides it (queue-suggest.ts,
 *  handedNote; Bryce, 14 Dec 2026). Null where no note can go. */
function noteTarget(
  item: QueueItem | null | undefined,
  mode: QueueMode,
  teammates: readonly string[]
): string | null {
  if (!item || mode !== 'edit' || !isOpen(item) || item.forBryce) return null
  return teammates[0] ?? null
}

/** Someone else's suggestion that this person may send back to its author
 *  (queue-suggest.ts, SentBack): with full edit, on an open item. */
function sendBackTarget(
  item: QueueItem | null | undefined,
  mode: QueueMode,
  me: string | null
): Suggestion | null {
  if (!item || mode !== 'edit' || !isOpen(item)) return null
  const s = openSuggestion(item.forBryce)
  return s && s.by !== me ? s : null
}

interface Toast {
  item: QueueItem
  /** A rejection: the mark is a cross in the danger colour. */
  no: boolean
  /** Set aside to review again: the mark is a clock. */
  later?: boolean
  /** working: the decision is still on its way to Airtable (the toast
   *  stays up, U queues an undo). done: it landed. undoing: Undo was
   *  pressed and is on its way (the mark spins until the item is back).
   *  failed: the decision or the undo did not land, with Retry – or the
   *  item was closed somewhere else and is under Done, without. */
  state: 'working' | 'done' | 'undoing' | 'failed'
  text: string
  /** A second line that fills in later: what happened to the reply draft. */
  sub?: string
  /** What Retry sends again after a failure (`inPlace`: decided from the
   *  rule pop-up, so the page stays where it is). */
  retry?: {
    action: Action
    extra: Record<string, unknown>
    inPlace?: boolean
    /** The button's word when it is not a plain Retry. */
    label?: string
  }
  /** A Discord reply put on the clipboard with the decision. */
  copied?: string
  /** Reopen on a declined addition: no Undo, the mark is its arrow. */
  reopen?: boolean
  /** Delete: no Undo, the mark is a bin, and the item is gone from the
   *  page, so a click on the toast opens nothing. */
  deleted?: boolean
  /** An undo that landed with something to say: nothing left to undo, so
   *  it offers Open and a close button instead. */
  undone?: boolean
  /** Stays up until closed: something left for the admin to fix by hand. */
  stay?: boolean
  /** A suggestion (queue-suggest.ts), not a decision: its button takes it
   *  back instead of undoing anything. */
  suggested?: boolean
  /** A suggestion sent back to its author: nothing to undo, the mark is
   *  the arrow back. */
  sentBack?: boolean
  /** With sentBack: an item handed to a teammate with a note, so the mark
   *  is the note's speech bubble. */
  noted?: boolean
  /** A teammate's question answered: nothing to undo, so it offers Open
   *  and a close button. */
  answered?: boolean
  /** "Apply all" on one change to several listings (runTogether): the
   *  notice is about all of them, and its Undo takes them all back. */
  together?: Together
}

/** What a press on several listings at once does to each. */
type TogetherStep = 'accept' | 'suggest' | 'undo' | 'withdraw'

interface Together {
  /** When it was pressed: which run a notice belongs to. */
  run: number
  /** The notice's first line ("7 listings"). */
  title: string
  /** Those that landed, for Undo. */
  landed: QueueItem[]
}

/** That press in the page's words: while it goes, and once it is done. */
const TOGETHER_WORDS: Record<TogetherStep, [string, string, string]> = {
  accept: ['Applying', 'Applied', 'not applied'],
  suggest: ['Suggesting', 'Suggested Apply', 'not suggested'],
  undo: ['Undoing', 'Back in the queue', 'not undone'],
  withdraw: ['Taking back', 'Taken back', 'not taken back'],
}

/** What the page tells the Mac agent to do after a decision: save the
 *  accept's reply draft, write and save a rejection's, or bring the form's
 *  email in step with an item nobody waits on a reply for (read once he
 *  has dealt with it, unread again after an Undo). */
type AgentAction = 'gmail_draft' | 'reject_draft' | 'reopen' | 'mark_read'

interface AgentResult {
  ok: boolean
  /** The agent could not be reached at all (not running, or blocked). */
  offline: boolean
  replyStatus: string | null
  detail: string
  /** /ping: the agent can hold a conversation about an item (chat.py). */
  chat: boolean
  /** /ping: the agent can turn speech into text (dictate.py). */
  dictate?: boolean
  /** reject_draft: the words saved in Gmail. */
  rejectText?: string
  /** No draft: the owner had already replied in the thread, on this day. */
  alreadyReplied?: AlreadyReplied
}

const AGENT_TIMEOUT_MS = 15000
// Fable writes a rejection's reply before it is saved: a few seconds, up
// to a minute or two on a slow day.
const REJECT_REPLY_TIMEOUT_MS = 180000
// Reopen: the Mac rebuilds the record, fetches its logo through Logo Prep
// and checks Comb's cooldown on the server – seconds, rarely a minute.
const REOPEN_TIMEOUT_MS = 120000
// Without the agent the Mac worker brings it back on its next pass: the
// page looks again this often, for this long.
const REOPEN_POLL_MS = 15000
const REOPEN_POLL_FOR_MS = 7 * 60 * 1000

/** Call the local agent on the owner's Mac (~/Queue/agent.py). It listens
 *  on loopback only and checks the token the site minted, so the call is
 *  harmless from anywhere but this page in this browser. */
async function callAgent(
  agent: AgentInfo,
  path: '/ping' | '/act',
  body?: { id: string; action: AgentAction },
  timeoutMs = AGENT_TIMEOUT_MS
): Promise<AgentResult> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(`http://127.0.0.1:${agent.port}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify({ ...body, token: agent.token }) : undefined,
      cache: 'no-store',
      signal: ctrl.signal,
    })
    const data = (await res.json()) as {
      ok?: boolean
      replyStatus?: string
      detail?: string
      error?: string
      chat?: boolean
      dictate?: boolean
      rejectText?: string
      alreadyReplied?: unknown
    }
    return {
      ok: Boolean(data.ok),
      offline: false,
      replyStatus: data.replyStatus ?? null,
      detail: data.detail ?? data.error ?? '',
      chat: Boolean(data.chat),
      dictate: Boolean(data.dictate),
      rejectText: data.rejectText,
      alreadyReplied: alreadyRepliedOf(data.alreadyReplied) ?? undefined,
    }
  } catch {
    return {
      ok: false,
      offline: true,
      replyStatus: null,
      detail: '',
      chat: false,
    }
  } finally {
    clearTimeout(timer)
  }
}

/** The chat threads on the Mac, by row: when Fable last replied there, and
 *  whether Fable is answering there now. */
type ChatRows = Record<string, { last?: string; answering?: boolean }>

/** A row's teal bar: Fable is answering, or has answered since the row was
 *  last open (Bryce, 1 Oct 2026: "I'll often write to Fable on a listing
 *  then switch to other listings and forget which one I was on"). */
type FableMark = 'answering' | 'new'

const FABLE_MARK_TITLE: Record<FableMark, string> = {
  answering: 'Fable is answering',
  new: 'Fable has answered since you last looked',
}

/** The seen marks a page starts from, on its first read of the chats: the
 *  ones saved in this browser, or else every reply so far, so that only
 *  what comes from now on gets a bar. */
function firstSeen(rows: ChatRows): Record<string, string> {
  let saved: unknown = null
  try {
    saved = JSON.parse(localStorage.getItem(CHAT_SEEN_KEY) ?? 'null')
  } catch {
    // storage refused: start from what is there now
  }
  const seen: Record<string, string> = {}
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
    // Every one is kept: the teammates' rows come a moment after the
    // Mac's, and a thread cleared and begun again has newer replies than
    // its old mark anyway.
    for (const [id, at] of Object.entries(saved)) {
      if (typeof at === 'string') seen[id] = at
    }
    return seen
  }
  for (const [id, r] of Object.entries(rows)) {
    if (r.last) seen[id] = r.last
  }
  return seen
}

/** Every chat thread's state on the Mac; null when the agent did not say
 *  (offline, or a version without /chat/status). */
async function fetchChatRows(agent: AgentInfo): Promise<ChatRows | null> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), AGENT_TIMEOUT_MS)
  try {
    const res = await fetch(`http://127.0.0.1:${agent.port}/chat/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: agent.token }),
      cache: 'no-store',
      signal: ctrl.signal,
    })
    if (!res.ok) return null
    const data = (await res.json()) as { rows?: ChatRows }
    return data.rows ?? null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** Ask the Mac to look for a rule in a decision now, rather than on its
 *  next five-minute run (Bryce, 17 Nov 2026: rule suggestions "at the time of
 *  the decision which created it"). True when it is looking: the decision
 *  teaches something. False when it doesn't, or the Mac can't be reached or
 *  is an older agent with no /rule/draft (its own run still looks). */
async function askForRule(agent: AgentInfo, id: string): Promise<boolean> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), AGENT_TIMEOUT_MS)
  try {
    const res = await fetch(`http://127.0.0.1:${agent.port}/rule/draft`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, token: agent.token }),
      cache: 'no-store',
      signal: ctrl.signal,
    })
    if (!res.ok) return false
    const data = (await res.json()) as { lesson?: boolean }
    return data.lesson === true
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

/** Whether the Mac has written the rule for each of these decisions yet
 *  (drafting, rule, nothing, error); null when it did not say. */
async function fetchRuleStates(
  agent: AgentInfo,
  ids: string[]
): Promise<Record<string, unknown> | null> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), AGENT_TIMEOUT_MS)
  try {
    const res = await fetch(`http://127.0.0.1:${agent.port}/rule/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, token: agent.token }),
      cache: 'no-store',
      signal: ctrl.signal,
    })
    if (!res.ok) return null
    const data = (await res.json()) as { rows?: Record<string, unknown> }
    return data.rows ?? null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

const WORKER_NOTE = 'the Mac saves the reply draft within five minutes'
const OFFLINE_SUB = `Mac agent not reachable · ${WORKER_NOTE}`
// For someone whose page has no Mac agent to reach (anyone but the owner,
// queue-team-chat.ts): the plain note, with nothing said to be unreachable.
const WORKER_SUB = 'The Mac saves the reply draft within five minutes'
const WORKER_REJECT_SUB = 'The Mac writes the reply within five minutes'

/** The fingerprint of an item's changes or edits as the page holds the item
 *  now (queue-shown.ts): what is on screen, sent with a decision. */
function shownNow(items: QueueItem[] | null, item: QueueItem): string | null {
  return (items?.find(i => i.id === item.id) ?? item).shown ?? null
}

/** An item's record as the page last read it: its fields, the table's
 *  field list, and the fingerprint that came with the read (queue-shown.ts)
 *  – null from a server that sent none. `stale`: this page has written to
 *  the record since, so the fingerprint is out of date until the next
 *  read lands. */
type LiveRecord = {
  fields: Record<string, unknown>
  schema: FieldInfo[]
  shown?: string | null
  stale?: boolean
  /** When it was read, and that it is to be read again quietly
   *  (queue-fresh.ts). */
  at?: number
  old?: boolean
}

/** Publishing an addition (or suggesting it) goes on its record as this
 *  page read it, so it needs that read. */
function wantsRecordShown(item: QueueItem, action: string): boolean {
  return (
    action === 'accept' &&
    item.type === 'Add' &&
    Boolean(item.targetTable && item.targetRecord)
  )
}

/** What a decision says it was made on: for publishing an addition, the
 *  fingerprint of its record as this page read it (null while it has no
 *  read that still holds); otherwise the item's own, of its changes or
 *  edits. */
function shownFor(
  items: QueueItem[] | null,
  live: Record<string, LiveRecord>,
  item: QueueItem,
  action: string
): string | null {
  if (wantsRecordShown(item, action)) {
    const read = live[item.id]
    return read && !read.stale ? (read.shown ?? null) : null
  }
  return shownNow(items, item)
}

/** How the page reads the list: `sync` closes rows handled in Airtable
 *  itself first. */
type LoadOpts = { sync?: boolean }

type Decision = 'accept' | 'reject' | 'later' | 'delete'
type Action = Decision | 'undo' | 'reopen'

function isDecision(a: Action): a is Decision {
  return a === 'accept' || a === 'reject' || a === 'later' || a === 'delete'
}

/** How the signed-in person works on the Queue (access.ts): 'suggest' sends
 *  every decision as a suggestion (queue-suggest.ts), 'choose' those on
 *  additions and on the changes they tick. How a press on one item goes is
 *  modeFor (queue-check.ts). */
const ModeContext = createContext<QueueMode>('view')

/** A suggestion waits on the item and the person looking can only
 *  suggest: nothing on it is theirs to change until someone acts. Their
 *  own takes Take back; anyone else's (or their own under a name that has
 *  changed since) only waits, as the site refuses their edits to it too. */
function suggestionLocks(item: QueueItem, mode: QueueMode): boolean {
  return mode === 'suggest' && item.forBryce?.kind === 'suggest'
}

/** A decision's button words for someone whose decisions are suggestions:
 *  "Suggest publish", "Suggest reject". */
function suggestLabel(mode: QueueMode, label: string): string {
  return mode === 'suggest'
    ? `Suggest ${label.charAt(0).toLowerCase()}${label.slice(1)}`
    : label
}

/** Under a reply or decline draft, for someone whose decisions are
 *  suggestions: their click makes no draft, Bryce's confirm does. */
function suggestReplyNote(item: QueueItem): string {
  return item.source === 'Discord'
    ? 'Once Bryce confirms, this is copied for him to paste in Discord. Nothing is sent.'
    : 'Once Bryce confirms, this is saved as a Gmail draft. Nothing is sent.'
}

export default function QueueAdmin({
  mode,
  canMoveMap = false,
  me = null,
  teammates = [],
}: {
  /** 'view': the same queue with nothing to click that would decide
   *  anything. 'suggest': everything works, and a decision is saved as a
   *  suggestion for someone with 'edit' to confirm. 'choose': a decision
   *  on a change decides, unless "Bryce checks first" is ticked on it, and
   *  one on an addition is always a suggestion. The API refuses what each
   *  may not do regardless. */
  mode: QueueMode
  /** The map editor's edit grant: the map strip's other listings drag and
   *  save. The map API checks the grant again on every write. */
  canMoveMap?: boolean
  /** The signed-in admin's name, as their decisions are kept in each
   *  item's history: someone else's decision shows its name, your own
   *  does not (queue-history.ts). */
  me?: string | null
  /** Who a "Note for Rob" can go to (TeamContext). */
  teammates?: string[]
}) {
  const canEdit = worksQueue(mode)
  return (
    <MeContext.Provider value={me}>
      <TeamContext.Provider value={teammates}>
        <ModeContext.Provider value={mode}>
          <LogoViewer>
            <MoveOthersContext.Provider value={canEdit && canMoveMap}>
              <QueueInbox canEdit={canEdit} mode={mode} me={me} />
            </MoveOthersContext.Provider>
          </LogoViewer>
        </ModeContext.Provider>
      </TeamContext.Provider>
    </MeContext.Provider>
  )
}

function QueueInbox({
  canEdit,
  mode,
  me,
}: {
  canEdit: boolean
  mode: QueueMode
  me: string | null
}) {
  const [items, setItems] = useState<QueueItem[] | null>(null)
  // Who a "Note for Rob" can go to (noteTarget).
  const teammates = useContext(TeamContext)
  // The list as it is now, for callbacks that must not go stale.
  const itemsRef = useRef(items)
  itemsRef.current = items
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  // The items edited on this page: their drafts are never made again from
  // the row because its edits moved (queue-fresh.ts, movedEdits).
  const ownEdits = useRef(new Set<string>())
  // Reply drafts typed on this page whose save has not landed yet.
  const replyUnsaved = useRef(new Set<string>())
  // Makes the page's drafts again from a list just read: the ones made on
  // another suggestion than the one now on their row, and `forced` (set
  // below, beside the drafts' own refs).
  const remakeRef = useRef<(list: QueueItem[], forced?: string[]) => void>(
    () => {}
  )
  const [toast, setToast] = useState<Toast | null>(null)
  // True for the last moments of a toast, while it slides back down.
  const [toastLeaving, setToastLeaving] = useState(false)
  // How tall the toast is while it shows, so the list keeps that much room
  // under its last row, and a rule pop-up on a small window sits above it.
  const [toastHeight, setToastHeight] = useState(0)
  const toastRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return
    // Watched, not read once: the toast grows when its text does (a
    // failure says more than "Applying").
    const measure = () => setToastHeight(el.offsetHeight)
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => {
      watch.disconnect()
      setToastHeight(0)
    }
  }, [])
  // The toast comes up over the foot of the list just after the next item
  // was scrolled to, and grows with its text: bring that row out from under
  // it.
  useEffect(() => {
    const id = toastHeight > 0 ? selectedIdRef.current : null
    if (!id) return
    listRef.current
      ?.querySelector<HTMLElement>(`[data-id="${id}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [toastHeight])
  // The decision that emptied a tab: fireworks once it lands. `at` tells
  // one round from the next.
  const [cheer, setCheer] = useState<{
    kind: Kind
    id: string
    at: number
  } | null>(null)
  // Rules that have popped up and been closed (decided, opened or
  // dismissed), kept in this browser so each one pops up once.
  const [popClosed, setPopClosed] = useState<string[]>([])
  // Decisions the Mac is looking for a rule in right now, with when each
  // was decided here: the page asks every few seconds and reads the list
  // again the moment the rule is written (queue-rule-instant).
  const [ruleWatch, setRuleWatch] = useState<Record<string, number>>({})
  const ruleWatchRef = useRef(ruleWatch)
  ruleWatchRef.current = ruleWatch
  const [takenOutSeen, setTakenOutSeen] = useState<string[]>([])
  // The rule whose pop-up had Reject pressed: its reasons are showing.
  const [popRejecting, setPopRejecting] = useState<string | null>(null)
  // Its "Other reason…" box, for Enter pressed outside it.
  const popReasonRef = useRef<RejectReasonControl>(null)
  // The last decision, kept for U after the toast has gone.
  const [undoable, setUndoable] = useState<QueueItem | null>(null)
  // The same after "Apply all": every listing it reached, for one U.
  const [undoableAll, setUndoableAll] = useState<QueueItem[] | null>(null)
  // "Apply all" on its way (runTogether), one at a time: whether its Undo
  // was pressed before it was through.
  const togetherRef = useRef<{ run: number; undo: boolean } | null>(null)
  const [togetherOn, setTogetherOn] = useState(false)
  // Decisions still being written to Airtable, by item id. The page moves
  // on the moment Accept or Reject is clicked and the toast says when each
  // one lands (Bryce, 16 Sept 2026: waiting on every click was too slow).
  const [pending, setPending] = useState<Record<string, Decision>>({})
  const pendingRef = useRef(pending)
  // Decisions whose Undo was pressed before they landed: undone on arrival.
  const undoAfterRef = useRef<Set<string>>(new Set())
  // The last decision clicked is the only one U can target, in whatever
  // order the writes land.
  const lastDecidedRef = useRef<string | null>(null)
  // What Cmd+Z takes back: each change to an item's edits or reply, with
  // the draft as it was, and when the last decision was made, so the more
  // recent of the two is the one undone (Bryce, 17 Sept 2026: "CMD Z in
  // general should undo the last action (i.e. changing a field)"). A logo
  // swap is written to Airtable at once and is not taken back here.
  const historyRef = useRef<{ id: string; before: Draft; at: number }[]>([])
  const decidedAtRef = useRef(0)
  // What Cmd+Shift+Z puts back: the edits Cmd+Z took away, newest last. A
  // fresh change after an undo empties it, as in any editor. An undone
  // decision is not redone this way (A or R makes it again).
  const redoRef = useRef<{ id: string; after: Draft }[]>([])
  const actRef = useRef<
    (
      item: QueueItem,
      action: Action,
      extra?: Record<string, unknown>,
      opts?: ActOpts
    ) => Promise<void>
  >(async () => {})
  // The local agent on the owner's Mac: its port + a token from the API
  // (null when the secret is not configured), and whether it answered a
  // ping. Reply drafts go through it the moment an emailed request is
  // accepted; the Mac worker is the fallback.
  const [agent, setAgent] = useState<AgentInfo | null>(null)
  const [agentOnline, setAgentOnline] = useState<boolean | null>(null)
  // The agent answered the ping and can chat: the conversation panel shows.
  const [agentChat, setAgentChat] = useState(false)
  // The Mac can turn speech into text: the chat's Cmd+D and mic.
  const [agentDictate, setAgentDictate] = useState(false)
  // Which Fable chat this person gets (queue-team-chat.ts, chatKind): the
  // one on the owner's Mac, or for everyone else the team's, the same chat
  // program on a server that the site relays to. And whether that server's
  // agent has been heard from in the last minute.
  const [chatKindNow, setChatKind] = useState<ChatKind | null>(null)
  const [teamOnline, setTeamOnline] = useState(false)
  // Moves with each read of the list: a team chat thread that could not
  // load tries again then.
  const [teamTick, setTeamTick] = useState(0)
  // The chat threads on the Mac, and per row the newest reply already seen
  // in this browser (null until read), for the rows' teal bars.
  // The rows of the owner's own chat (from the Mac) and of a teammate's own
  // chat (from the team's server): one of them is `chatRows` below.
  const [macChatRows, setChatRows] = useState<ChatRows>({})
  const [teamChatRows, setTeamChatRows] = useState<ChatRows>({})
  const [chatSeen, setChatSeen] = useState<Record<string, string> | null>(null)
  // How long each decision held for a reply waited (queue-past-chats.ts).
  const [heldFor, setHeldFor] = useState<HeldMarks>({})
  useEffect(() => {
    let saved: unknown = null
    try {
      saved = JSON.parse(localStorage.getItem(CHAT_HELD_KEY) ?? 'null')
    } catch {
      // storage refused: none kept from before
    }
    const kept = heldKept(saved, Date.now())
    if (Object.keys(kept).length) setHeldFor(prev => ({ ...kept, ...prev }))
  }, [])
  const noteHeld = useCallback((id: string, pressedAt: number) => {
    const now = Date.now()
    setHeldFor(prev => {
      const next = {
        ...prev,
        [id]: { ms: Math.max(0, now - pressedAt), at: now },
      }
      try {
        localStorage.setItem(CHAT_HELD_KEY, JSON.stringify(next))
      } catch {
        // storage refused: kept for this page only
      }
      return next
    })
  }, [])
  // Bumped by the F key so the chat box takes focus.
  const [chatFocus, setChatFocus] = useState(0)
  // Bumped by Z: the answer box of a question in From Rob takes the focus
  // (queue-suggest.ts).
  const [askFocus, setAskFocus] = useState(0)
  // The item whose Ask box is open (someone whose decisions are
  // suggestions): the Ask button or Z opens it.
  const [askingFor, setAskingFor] = useState<string | null>(null)
  // Bumped when Send back finds no note: the note box asks for one.
  const [noteTick, setNoteTick] = useState(0)
  // The item whose saved source is shown: Q for someone who isn't the
  // owner, on a source only the owner can open (queue-source.ts).
  const [sourceOpen, setSourceOpen] = useState<string | null>(null)
  // A teammate's own @aisafety.com mailbox, from the API: Q on a form item
  // opens their own copy of its email there (queue-source.ts).
  const [mailbox, setMailbox] = useState<string | null>(null)
  const [placeFocus, setPlaceFocus] = useState(0)
  const [holdStep, setHoldStep] = useState(0)
  const [fieldFocus, setFieldFocus] = useState(0)
  // Additions whose Position list was opened on this page: the box stops
  // standing out at once, and stays so while a read of the list from
  // before the row was marked comes in (seePosition, Position.tsx).
  const [placesSeen, setPlacesSeen] = useState<ReadonlySet<string>>(
    () => new Set()
  )
  const placesSent = useRef(new Set<string>())
  const seePlace = useCallback(
    (item: QueueItem) => {
      if (!canEdit || item.positionSeen || placesSent.current.has(item.id)) {
        return
      }
      placesSent.current.add(item.id)
      setPlacesSeen(prev => new Set(prev).add(item.id))
      // Only a mark on the row: a failure leaves the box plain on this
      // page, and it stands out again after a reload.
      void fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, action: 'position-seen' }),
      })
        .then(async res => {
          if (res.ok) return
          const data = (await res.json().catch(() => ({}))) as {
            error?: string
          }
          placesSent.current.delete(item.id)
          console.warn(
            `[queue] Position opened on ${item.id}, not kept on the row: ${data.error ?? `HTTP ${res.status}`}`
          )
        })
        .catch(() => {
          placesSent.current.delete(item.id)
          console.warn(
            `[queue] Position opened on ${item.id}, not kept on the row: no answer from the site`
          )
        })
    },
    [canEdit]
  )
  // A /map addition's suggested spot on the map, by item, as its map strip
  // worked it out. Not an edit: it is not saved on the row, and it goes
  // out with Publish only where the listing has no place of its own.
  const [spots, setSpots] = useState<Record<string, Spot | null>>({})
  const spotsRef = useRef(spots)
  spotsRef.current = spots
  const setSpot = useCallback((id: string, spot: Spot | null) => {
    setSpots(prev => {
      const was = prev[id] ?? null
      if (was?.x === spot?.x && was?.y === spot?.y) return prev
      return { ...prev, [id]: spot }
    })
  }, [])
  // Bumped when A finds a /map addition with no place: its strip shows.
  const [spotFocus, setSpotFocus] = useState(0)
  // The box for another number of weeks (ReviewAgain.tsx): W goes to it.
  const weeksRef = useRef<HTMLInputElement>(null)
  // Bumped when A can't accept yet: the "first" note flashes red.
  const [blockedFlash, setBlockedFlash] = useState(0)
  const wantedRef = useRef<string | null>(null)
  // The listing it names instead ("#listing-rec…").
  const wantedListingRef = useRef<string | null>(null)
  // The focused item's record as it is in Airtable now, plus the table's
  // field list, so empty fields (a missing logo) show as empty. By item id.
  const [live, setLive] = useState<Record<string, LiveRecord>>({})
  // The same, for a decision pressed now to say what it was made on.
  const liveRef = useRef(live)
  liveRef.current = live
  // The name and picture each listing's record held when last read, by record
  // id: what an item goes by in the list (faceOf), whatever its row says.
  const [recordFaces, setRecordFaces] = useState<
    Readonly<Record<string, RecordFace>>
  >({})
  const noteFaces = useCallback(
    (read: Record<string, RecordFace>) =>
      setRecordFaces(prev => withFaces(prev, read)),
    []
  )
  /** What the lookup found goes onto the page. A record in `moved` was
   *  written to since its picture was last read, so the picture found takes
   *  that one's place; any other row keeps the one it has. */
  const takeTargets = useCallback(
    (found: TargetLookup, moved: ReadonlySet<string> = new Set()) => {
      if (Object.keys(found.dates).length) {
        setListingDates(prev => ({ ...prev, ...found.dates }))
      }
      noteFaces(
        Object.fromEntries(
          Object.entries(found.names).map(([record, name]) => [
            record,
            moved.has(record) && found.logos[record]
              ? { name, logo: found.logos[record] }
              : { name },
          ])
        )
      )
      if (
        !Object.keys(found.logos).length &&
        !Object.keys(found.links).length
      ) {
        return
      }
      setItems(prev => (prev ? prev.map(i => withTarget(i, found)) : prev))
    },
    [noteFaces]
  )
  /** Read this item's record again quietly, unless that was just done
   *  (queue-fresh.ts): the effect that reads records sees the mark. */
  const againLive = useCallback((id: string) => {
    setLive(prev => {
      const cur = prev[id]
      return cur && !cur.stale && dueAgain(cur.at, Date.now())
        ? { ...prev, [id]: { ...cur, old: true } }
        : prev
    })
  }, [])
  // Items whose next read asks for the table's field list anew: a Publish
  // was refused because the record is not what this page showed.
  const freshTargets = useRef<Set<string>>(new Set())
  // Items whose last read of the record failed (it is gone, the site did
  // not answer, or it sent no fingerprint): Publish is not held for a read
  // that may never come, and the site says what is wrong.
  const liveFailed = useRef<Set<string>>(new Set())
  // One read at a time per record (queue-record-read.ts). Each thing that
  // may have moved a record bumps its number; a read belongs to the number
  // it began in, and `liveReads` holds the one on its way.
  const liveGen = useRef<Map<string, number>>(new Map())
  const liveReads = useRef<Map<string, number>>(new Map())
  // The addition Publish was pressed on in the moment its record was still
  // being read: a line under its buttons says so, until it is decided or
  // he moves on. Not an error: the item is not tagged as failed.
  const [recordWait, setRecordWait] = useState<string | null>(null)
  // A published event's or training's start date and deadline, by record,
  // so a Change on one that is about to happen counts as urgent.
  const [listingDates, setListingDates] = useState<
    Record<string, ListingDates>
  >({})
  // How many people saw each resource page last month, so the Urgent
  // section can put the busier pages' items first (queue-urgent.ts). Null
  // until known, or when this session can't see the analytics.
  const [pageVisitors, setPageVisitors] = useState<{
    month: string
    pages: Record<string, number>
  } | null>(null)
  const [showDone, setShowDone] = useState(false)
  // Every decision before today, for the search's "Earlier" group: read
  // the first time a search is typed, once per visit (Bryce, 20 Oct 2026).
  const [earlier, setEarlier] = useState<QueueItem[] | null>(null)
  const [earlierState, setEarlierState] = useState<
    'idle' | 'loading' | 'failed'
  >('idle')
  // Older items opened from it (or from a link): they stay in the list the
  // page holds, though each refresh reads only open rows and today's.
  const keptRef = useRef<Set<string>>(new Set())
  // The search whose Earlier group was opened past its first few rows.
  const [earlierMoreFor, setEarlierMoreFor] = useState<string | null>(null)
  // A record id in the search box that no open item holds: the listing
  // itself, read from Airtable, so an id from one of Fable's notes can be
  // looked at here whatever the Queue holds (Bryce, 16 Nov 2026: "Let's
  // make searching Q for a record ID come up with that listing"). By id:
  // the listing, null when no resource table has it, 'failed' when the
  // read did not work. Emptied when the search is left, so the next search
  // reads the listing as it is then.
  const [listings, setListings] = useState<
    Record<string, FoundListing | null | 'failed'>
  >({})
  const listingAskedRef = useRef<Set<string>>(new Set())
  // The field open for typing on the found listing, and what was typed on
  // each listing that could not be saved, so it is there on coming back.
  const [listingEditing, setListingEditing] = useState<{
    record: string
    field: string | null
  } | null>(null)
  const [listingUnsaved, setListingUnsaved] = useState<
    Record<string, UnsavedListing>
  >({})
  // Saves on their way, by listing: each waits for the one before it, and
  // starts from the listing as that one left it.
  const listingSaves = useRef<Record<string, Promise<void>>>({})
  const [fieldSaves] = useState(() => new FieldSaves())
  // The found listing whose row was clicked: it takes the pane back from a
  // decision opened out of the same results.
  const [listingOpenFor, setListingOpenFor] = useState<string | null>(null)
  // Every listing in Airtable the search's words find, whatever its state
  // (Bryce, 11 Dec 2026: "search our entire site, including listings that
  // aren't currently active, to see if we've ever added this program"): a
  // declined suggestion is only in Earlier, a listing hidden before the
  // Queue began only here. By the search's words; 'failed' when the read
  // did not work. Emptied when the search is left.
  const [listingFinds, setListingFinds] = useState<
    Record<string, ListingSearch | 'failed'>
  >({})
  const findAskedRef = useRef<Set<string>>(new Set())
  // The search whose Listings group was opened past its first few rows.
  const [listingsMoreFor, setListingsMoreFor] = useState<string | null>(null)
  // A listing picked from the Listings group, with the search it was
  // picked in: read in full by its id, as a pasted id is, while that
  // search stays.
  const [picked, setPicked] = useState<{
    record: string
    query: string
  } | null>(null)
  // The open item in focus when the search began: where leaving a search
  // that picked nothing waiting goes back to, so a look at another listing
  // does not lose the place.
  const beforeSearchRef = useRef<string | null>(null)
  // The item in focus, for work that lands later (a Reopen) to tell
  // whether the admin is still on it.
  const selectedIdRef = useRef<string | null>(null)
  // A decision opened from Done today: the item itself in place of the
  // list, with a way back (Bryce, 4 Oct 2026).
  const [doneOpen, setDoneOpen] = useState(false)
  // The decisions view shows what the team did, not today's decisions.
  const [teamView, setTeamView] = useState(false)
  const [teamRead, setTeamRead] = useState<{
    items: QueueItem[]
    edits: TeamEdit[]
    /** The listings' pictures, by record. */
    logos: Record<string, string>
  } | null>(null)
  const teamReadAt = useRef(0)
  const [teamChecked, setTeamChecked] = useState(NONE_CHECKED)
  // On a phone the list and the item take turns on screen (phone.ts). Back
  // at the list, the open items are in focus again, not Done today.
  const { phone, listOnly, openPane, closePane } = usePhonePane(
    useCallback(() => {
      setShowDone(false)
      setDoneOpen(false)
    }, [])
  )
  // Items whose chat shows Fable changed the listing: read it live, so the
  // changed fields can show its pictures and skip computed fields.
  const [fableIds, setFableIds] = useState<Record<string, true>>({})
  // The fields Fable changed on each item's record from the chat, so the
  // A key keeps them as the Apply button does.
  const fableFieldsRef = useRef<Record<string, string[]>>({})
  // "Done today" is the viewer's own calendar day, not the last 24 hours:
  // the server sends a day's worth, the browser keeps what was decided
  // since its local midnight, and moves on when the next one passes.
  const [dayStart, setDayStart] = useState(startOfToday)
  useEffect(() => {
    const midnight = new Date()
    midnight.setHours(24, 0, 0, 0)
    const t = setTimeout(
      () => setDayStart(startOfToday()),
      Math.max(1000, midnight.getTime() - Date.now() + 1000)
    )
    return () => clearTimeout(t)
  }, [dayStart])
  const [showHelp, setShowHelp] = useState(false)
  const [helpShown, helpClosing] = useClosing(showHelp)
  const [kind, setKind] = useState<Kind>('additions')
  const [collapsed, setCollapsed] = useState<Record<Section, boolean>>({
    notice: false,
    fromTeam: false,
    answered: false,
    // Nothing in it is theirs to do until it comes back, so it starts
    // folded, like Waiting on them.
    withBryce: true,
    // Sent back: nothing in it is his to do until it comes back.
    withTeam: true,
    fable: false,
    urgent: false,
    requests: false,
    teamFinds: false,
    broom: false,
    rules: false,
    comb: false,
    // Nothing in it is his to do, so it starts folded.
    waiting: true,
  })
  // Folded page sub-groups, keyed "<section>:<page label>".
  const [foldedPages, setFoldedPages] = useState<Record<string, boolean>>({})
  // The search box above the list (/ gets there). While it holds a word
  // the list shows every open item that matches, whatever its kind, with
  // folded groups open, then today's decisions that match; the done list
  // keeps only its matches (Bryce, 23 Sept 2026: "please add a search
  // feature").
  const [query, setQuery] = useState('')
  const search = useMemo(() => parseQuery(query), [query])
  const searching = search !== null
  const searchRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const detailRef = useRef<HTMLDivElement>(null)

  // The page never scrolls as a whole: the queue fills the viewport below the
  // admin header and the list and the detail pane scroll on their own, so
  // the header, the top bar and the list stay put and nothing slides under
  // the header. The header's height depends on the window width, so it is
  // measured rather than assumed.
  useEffect(() => {
    const fit = () => {
      const el = rootRef.current
      if (!el) return
      const top = el.getBoundingClientRect().top + window.scrollY
      el.style.height = `${Math.max(320, window.innerHeight - top)}px`
    }
    fit()
    window.addEventListener('resize', fit)
    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null
    ro?.observe(document.body)
    return () => {
      window.removeEventListener('resize', fit)
      ro?.disconnect()
    }
    // A phone hides the header while an item is open: measured again then.
  }, [listOnly])

  useEffect(() => {
    try {
      setTeamChecked(
        checkedOf(localStorage.getItem(TEAM_CHECKED_KEY), Date.now())
      )
      const folded = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '{}')
      if (folded && typeof folded === 'object') {
        setCollapsed(prev => {
          const next = { ...prev }
          // A section this browser has no saved choice for keeps its
          // default (Waiting on them starts folded).
          for (const key of SECTIONS) {
            next[key] = key in folded ? folded[key] === true : prev[key]
          }
          return next
        })
      }
      const pages = JSON.parse(localStorage.getItem(FOLDED_PAGES_KEY) ?? '{}')
      if (pages && typeof pages === 'object' && !Array.isArray(pages)) {
        const next: Record<string, boolean> = {}
        for (const [key, value] of Object.entries(pages)) {
          if (value === true) next[key] = true
        }
        setFoldedPages(next)
      }
      const k = localStorage.getItem(KIND_KEY)
      if (k === 'additions' || k === 'changes' || k === 'rules') setKind(k)
      const shown: unknown = JSON.parse(
        localStorage.getItem(POP_CLOSED_KEY) ?? '[]'
      )
      if (Array.isArray(shown)) {
        setPopClosed(shown.filter((x): x is string => typeof x === 'string'))
      }
      const seen: unknown = JSON.parse(
        localStorage.getItem(TAKEN_OUT_SEEN_KEY) ?? '[]'
      )
      if (Array.isArray(seen)) {
        setTakenOutSeen(seen.filter((x): x is string => typeof x === 'string'))
      }
    } catch {
      // storage refused: stay on the defaults
    }
  }, [])

  // A heading folds or opens itself; shift-click takes every heading beside
  // it (`along`) the same way: all the sections on the tab, or all the pages
  // in a section (Bryce, 14 Oct 2026: "shift click on a group should
  // open/close all of them").
  const toggleGroup = (section: Section, along: Section[] = [section]) => {
    setCollapsed(prev => {
      const next = { ...prev }
      for (const s of along) next[s] = !prev[section]
      try {
        localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next))
      } catch {
        // ignore
      }
      return next
    })
  }

  const foldPages = useCallback((foldKeys: string[], folded: boolean) => {
    setFoldedPages(prev => {
      if (foldKeys.every(key => Boolean(prev[key]) === folded)) return prev
      const next = { ...prev }
      for (const key of foldKeys) {
        if (folded) next[key] = true
        else delete next[key]
      }
      try {
        localStorage.setItem(FOLDED_PAGES_KEY, JSON.stringify(next))
      } catch {
        // ignore
      }
      return next
    })
  }, [])

  const foldPage = useCallback(
    (foldKey: string, folded: boolean) => foldPages([foldKey], folded),
    [foldPages]
  )
  /** Unfold the page an item sits under: in its own section, and in From
   *  Rob while it waits there. */
  const unfoldFor = useCallback(
    (item: QueueItem) => {
      foldPage(`${sectionOf(item)}:${groupKeyOf(item)}`, false)
      if (isWaiting(item.forBryce)) {
        foldPage(`fromTeam:${groupKeyOf(item)}`, false)
      }
    },
    [foldPage]
  )

  const togglePage = (foldKey: string, along: string[] = [foldKey]) =>
    foldPages(along, !foldedPages[foldKey])

  const chooseKind = (next: Kind) => {
    // During a search the segments count its matches; picking one leaves
    // the search for that kind.
    setQuery('')
    setKind(next)
    // An item from the other view must not stay in focus: let the
    // focus-keeping effect pick the first item of this one.
    if (selected && kindOf(selected) !== next) setSelectedId(null)
    try {
      localStorage.setItem(KIND_KEY, next)
    } catch {
      // ignore
    }
  }

  // Each read of the list is numbered; an answer that is not the newest
  // read's – or that began before a decision landed – is dropped, so the
  // page never steps back to an older list.
  const loadSeq = useRef(0)
  // When the list, and each row by itself, was last read (the start of the
  // read): the newer of the two is what the page shows (queue-fresh.ts).
  const listReadAt = useRef(0)
  const rowReadAt = useRef<Record<string, number>>({})
  const lastRefreshRef = useRef(0)
  /** Read the list. `sync` has the API first close the rows whose record
   *  was deleted, published or hidden in Airtable itself (a moment slower,
   *  so the first read skips it). Once a list is on screen, a read that
   *  fails leaves it be. */
  const load = useCallback(
    async (opts: LoadOpts = {}) => {
      const seq = ++loadSeq.current
      const began = Date.now()
      if (opts.sync) lastRefreshRef.current = Date.now()
      setLoadError(null)
      try {
        const res = await fetch(opts.sync ? `${API}?sync=1` : API, {
          cache: 'no-store',
        })
        const data = (await res.json()) as {
          items?: QueueItem[]
          agent?: AgentInfo | null
          chat?: ChatKind | null
          teamChat?: { online?: boolean }
          mailbox?: string | null
          error?: string
        }
        if (!res.ok || !data.items) {
          throw new Error(data.error ?? `HTTP ${res.status}`)
        }
        if (seq !== loadSeq.current) return
        const before = itemsRef.current
        const known = new Map((before ?? []).map(i => [i.id, i]))
        const fresh: QueueItem[] = []
        const next = data.items.map(i => {
          const was = known.get(i.id)
          if (!was) {
            fresh.push(i)
            return i
          }
          // A decision still on its way: the page's own version stands.
          if (pendingRef.current[i.id]) return was
          // So does a row read by itself after this read of the list began.
          if ((rowReadAt.current[i.id] ?? 0) > began) return was
          // The list comes without most pictures, and a Change without its
          // listing's link; the ones on the page stay.
          return {
            ...i,
            logo: i.logo ?? was.logo,
            url: i.url ?? was.url,
          }
        })
        // An older decision opened on this page is not in the list the API
        // reads (open rows and the last day's): it stays as the page has it.
        const listed = new Set(next.map(i => i.id))
        for (const i of before ?? []) {
          if (keptRef.current.has(i.id) && !listed.has(i.id)) next.push(i)
        }
        listReadAt.current = began
        setItems(next)
        // A draft made before a suggestion arrived (or on another one), or
        // before the row's edits were changed somewhere else, holds the edits
        // the page had then: made again from the row, so a confirm sends what
        // the card shows (queue-suggest.ts, queue-fresh.ts).
        remakeRef.current(
          next,
          movedEdits(before ?? [], next, ownEdits.current)
        )
        // And the record behind the item in focus, which the list says
        // nothing about.
        if (selectedIdRef.current) againLive(selectedIdRef.current)
        setAgent(data.agent ?? null)
        setChatKind(data.chat ?? null)
        setMailbox(data.mailbox ?? null)
        setTeamOnline(data.teamChat?.online === true)
        setTeamTick(n => n + 1)
        // The list is on screen now; the pictures, the links and the cards
        // follow in the background, each filled in as it arrives. A refresh
        // asks only for what is new to it, or was written to since.
        const moved = movedRecords(before ?? [], next)
        void loadTargets(next, moved).then(found => takeTargets(found, moved))
        void preloadCards(before ? fresh : next)
      } catch (e) {
        if (itemsRef.current) return
        setLoadError(e instanceof Error ? e.message : String(e))
      }
    },
    [againLive, takeTargets]
  )

  // The first read is the quick one, so the list is on screen at once;
  // the synced one follows right behind it and corrects the count.
  useEffect(() => {
    wantedRef.current = hashId()
    wantedListingRef.current = listingInHash(window.location.hash)
    void load().then(() => load({ sync: true }))
  }, [load])

  // Last month's visitors per page: a figure that changes once a month, so
  // one read per visit. Without it the Urgent list stays in date order.
  useEffect(() => {
    void fetch(VISITORS_API, { cache: 'no-store' })
      .then(res => (res.ok ? res.json() : null))
      .then((data: { month?: string | null; pages?: unknown } | null) => {
        if (!data?.month || !data.pages || typeof data.pages !== 'object')
          return
        setPageVisitors({
          month: data.month,
          pages: data.pages as Record<string, number>,
        })
      })
      .catch(e => console.warn('[queue] page visitors unavailable', e))
  }, [])

  // The list keeps itself current: again the moment the tab or window
  // comes back into view (Bryce, 17 Sept 2026: he deletes suggestions in
  // Airtable, switches back, and the count should have moved), and once a
  // minute while it is in view – synced, so nothing waits on the Mac
  // worker's five-minute pass.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastRefreshRef.current < REFRESH_MIN_GAP_MS) return
      void load({ sync: true })
    }
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    const timer = setInterval(refresh, REFRESH_MS)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
      clearInterval(timer)
    }
  }, [load])

  // A "#rec…" in the address (the Secretary note's "Queued:" link, or one
  // Bryce copied from his own address bar, or a rule's button to the item
  // it came from) opens that item; one already decided opens among the
  // decisions. The same happens when the hash changes while the page is
  // open.
  // A "#listing-rec…" is a listing Fable's words link (queueLinkOf): the
  // item waiting on it when there is one, else the listing itself, found by
  // its id as if it had been pasted in the search box.
  useEffect(() => {
    if (!items) return
    const record = wantedListingRef.current
    if (record) {
      wantedListingRef.current = null
      const waiting = items.find(i => isOpen(i) && i.targetRecord === record)
      if (waiting) {
        wantedRef.current = waiting.id
        setQuery('')
      } else {
        beforeSearchRef.current = selectedIdRef.current
        setQuery(record)
        setListingOpenFor(record)
        openPane(true)
        return
      }
    }
    if (!wantedRef.current) return
    const id = wantedRef.current
    const hit = items.find(i => i.id === id)
    if (!hit) {
      wantedRef.current = null
      // An older decision is not in the list: read that one row, and open
      // it among the decisions.
      void fetch(`${API}?id=${encodeURIComponent(id)}`, { cache: 'no-store' })
        .then(res => (res.ok ? res.json() : null))
        .then((data: { item?: QueueItem } | null) => {
          if (!data?.item) return
          keptRef.current.add(id)
          wantedRef.current = id
          setItems(prev =>
            prev && !prev.some(i => i.id === id)
              ? [...prev, data.item as QueueItem]
              : prev
          )
        })
        .catch(() => {})
      return
    }
    setSelectedId(id)
    openPane(true)
    if (!isOpen(hit)) {
      // Opened among the decisions, as a click on it there would (a rule's
      // "Open … in the Queue" button, 11 Dec 2026: the item itself, not
      // just its row in the list).
      setShowDone(true)
      setDoneOpen(true)
      setTeamView(false)
    } else {
      // Back from a decision opened that way lands on the open item, not
      // on the done list.
      setShowDone(false)
      setDoneOpen(false)
      // The list shows one kind at a time; the linked item's kind wins.
      setKind(kindOf(hit))
    }
    // The focus-keeping effect below runs in this same pass, before the
    // selection above has landed; it clears the ref and stands aside.
  }, [items, openPane])

  useEffect(() => {
    const onHash = () => {
      const id = hashId()
      const record = listingInHash(window.location.hash)
      if (!id && !record) return
      wantedRef.current = id
      wantedListingRef.current = record
      // A search could hide the linked item.
      if (id) setQuery('')
      // Re-run the effect above with the items already loaded.
      setItems(prev => (prev ? [...prev] : prev))
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  useEffect(() => {
    if (!agent) {
      setAgentOnline(null)
      return
    }
    let cancelled = false
    void callAgent(agent, '/ping').then(res => {
      if (cancelled) return
      setAgentOnline(res.ok)
      setAgentChat(res.ok && res.chat)
      setAgentDictate(res.ok && Boolean(res.dictate))
    })
    return () => {
      cancelled = true
    }
  }, [agent])

  // Which rows Fable is answering, or has answered since they were last
  // open. The owner's own chat: asked of the Mac every few seconds while
  // the tab is in view. Everyone else's: of the team's server (below),
  // which answers each person with their own chats (Bryce, 2 Dec 2026:
  // "Rob is unable to see the Fable chats").
  const macChatOn = canEdit && agentChat && agent !== null
  const teamChatOn = canEdit && chatKindNow === 'team' && teamOnline
  const chatOn = macChatOn || teamChatOn
  useEffect(() => {
    if (!macChatOn || !agent) return
    let alive = true
    const poll = async () => {
      if (document.visibilityState !== 'visible') return
      const rows = await fetchChatRows(agent)
      if (!alive || !rows) return
      setChatRows(rows)
      setChatSeen(prev => prev ?? firstSeen(rows))
    }
    void poll()
    const t = setInterval(() => void poll(), CHAT_STATUS_MS)
    document.addEventListener('visibilitychange', poll)
    return () => {
      alive = false
      clearInterval(t)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [macChatOn, agent])

  // A teammate's own chats, from the team's server, which answers each
  // person with their own. Asked less often than the Mac, since each ask
  // goes through the relay. A failed ask keeps the last rows.
  useEffect(() => {
    if (!teamChatOn) {
      setTeamChatRows({})
      return
    }
    let alive = true
    const poll = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const res = await teamChatFetch('/chat/status', {})
        const data = (await res.json()) as { rows?: unknown; error?: string }
        if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
        if (!alive) return
        const rows = cleanStatusRows(data.rows)
        setTeamChatRows(rows)
        setChatSeen(prev => prev ?? firstSeen(rows))
      } catch (e) {
        console.warn(
          '[queue] your Fable chats could not be read:',
          e instanceof Error ? e.message : e
        )
      }
    }
    void poll()
    const t = setInterval(() => void poll(), TEAM_STATUS_MS)
    document.addEventListener('visibilitychange', poll)
    return () => {
      alive = false
      clearInterval(t)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [teamChatOn])

  // The rows of one's OWN chat with Fable: the Mac's for the owner, the
  // team server's for everyone else. Only these go up under "Fable chats"
  // and get the teal bars. An item someone else asked Fable about stays
  // where it would be anyway, and their chat shows on it when it is open
  // (Bryce, 11 Dec 2026: "The Fable chat section feels a bit confusing now
  // that Rob and I are both in queue … Rob's Fable chats should just stay
  // in whatever section it would otherwise be in"). From 30 Nov to 11 Dec
  // 2026 each list merged in the other person's chats too.
  const chatRows = chatKindNow === 'team' ? teamChatRows : macChatRows

  // The items a chat reply is under way on (queue-chat-replying.ts): as
  // this page's chat panels say, and, for the owner, as the Mac says of
  // the items Fable is answering. Decisions on them wait for the reply,
  // and each is read again when its reply ends (further down).
  const [replying, setReplying] = useState<Replying>({})
  const onReplying = useCallback(
    (id: string, on: boolean | null) =>
      setReplying(prev => withPanelWord(prev, id, on)),
    []
  )
  const held = useMemo(
    // Only his own chat's replies hold his decisions, not a teammate's.
    () => heldIds(replying, macChatOn ? macChatRows : {}),
    [replying, macChatOn, macChatRows]
  )
  const heldRef = useRef(held)
  heldRef.current = held

  // A rule being drafted from one of his decisions: ask the Mac every few
  // seconds, and read the list again the moment it is written, so the card
  // comes up a minute or two after the decision rather than on the next
  // minute refresh.
  const ruleWatchIds = Object.keys(ruleWatch).sort().join(',')
  useEffect(() => {
    if (!agent || !ruleWatchIds) return
    let alive = true
    const ids = ruleWatchIds.split(',')
    const tick = async () => {
      const states = await fetchRuleStates(agent, ids)
      if (!alive) return
      const { watch, written } = settleRuleWatch(
        ruleWatchRef.current,
        states ?? {},
        Date.now()
      )
      const same =
        Object.keys(watch).sort().join(',') ===
        Object.keys(ruleWatchRef.current).sort().join(',')
      if (!same) setRuleWatch(watch)
      if (written.length > 0) void load({ sync: true })
    }
    const t = setInterval(() => void tick(), RULE_STATUS_MS)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [agent, ruleWatchIds, load])

  const selected = useMemo(() => {
    if (!items) return null
    return items.find(i => i.id === selectedId) ?? null
  }, [items, selectedId])

  // The open item's replies are in front of Bryce: seen. So are those of a
  // decision opened from Done today, which otherwise would stay among its
  // Fable chats after he had read them there. On a phone's list the item in
  // focus is not on screen, so its replies are still unread.
  const openId =
    selectedId &&
    !listOnly &&
    (!showDone || (doneOpen && selected !== null && !isOpen(selected)))
      ? selectedId
      : null
  useEffect(() => {
    if (!openId || !chatSeen) return
    const last = chatRows[openId]?.last
    if (!last || (chatSeen[openId] ?? '') >= last) return
    setChatSeen({ ...chatSeen, [openId]: last })
  }, [openId, chatRows, chatSeen])

  useEffect(() => {
    if (!chatSeen) return
    try {
      localStorage.setItem(CHAT_SEEN_KEY, JSON.stringify(chatSeen))
    } catch {
      // ignore
    }
  }, [chatSeen])

  const fableMarks = useMemo(() => {
    const marks: Record<string, FableMark> = {}
    if (!chatOn || !chatSeen) return marks
    for (const [id, r] of Object.entries(chatRows)) {
      if (r.answering) marks[id] = 'answering'
      else if (r.last && id !== openId && r.last > (chatSeen[id] ?? '')) {
        marks[id] = 'new'
      }
    }
    return marks
  }, [chatOn, chatRows, chatSeen, openId])

  // The items in the "Fable chats" section, newest arrival first: every
  // open item you have chatted with Fable on, until it is decided. Reading
  // the reply no longer sends it back to its place (13 Oct 2026: "a listing
  // shouldn't leave Fable Replying when I read the message"; the section
  // was renamed from "Fable replying" the same day to match). One joins
  // once Fable is answering it or has answered and it is not the open one,
  // so a row never moves from under the item being chatted on. The section
  // shows only on the item's own tab (Additions, Changes or Rules), like
  // every other section.
  const [fableTop, setFableTop] = useState<string[]>([])
  useEffect(() => {
    const rows = chatOn ? chatRows : {}
    // Oldest reply first, so the newest ends up on top (a fresh load fills
    // the section in one go); a reply still being written counts as newest.
    const older = (a: string, b: string) =>
      Number(!!rows[a].answering) - Number(!!rows[b].answering) ||
      ((rows[a].last ?? '') < (rows[b].last ?? '') ? -1 : 1)
    setFableTop(prev => {
      const next = prev.filter(id => rows[id])
      const joining = Object.keys(rows)
        .filter(id => id !== openId && !next.includes(id))
        .sort(older)
      for (const id of joining) next.unshift(id)
      return next.length === prev.length &&
        next.every((id, i) => id === prev[i])
        ? prev
        : next
    })
  }, [chatOn, chatRows, openId])

  // A past decision chatted on with Fable joins the section too, until
  // its reply is read (queue-past-chats.ts). The list the page reads holds
  // only open rows and the last day's, so the older ones with an unread
  // reply are read here, a few at a time, and kept like one opened from
  // the search. Each is read once per reply.
  const pastAskedRef = useRef<Record<string, string>>({})
  useEffect(() => {
    if (!items || !chatOn || !chatSeen) return
    const held = new Set(items.map(i => i.id))
    const ids = pastChatsToRead(
      chatRows,
      held,
      chatSeen,
      pastAskedRef.current,
      PAST_CHATS_READ_MAX
    )
    if (!ids.length) return
    for (const id of ids) pastAskedRef.current[id] = askedMark(chatRows[id])
    const rows = chatRows
    const seen = chatSeen
    fetch(`${API}?ids=${ids.join(',')}`, { cache: 'no-store' })
      .then(async res => {
        const data = (await res.json()) as {
          items?: QueueItem[]
          error?: string
        }
        if (!res.ok || !data.items) {
          throw new Error(data.error ?? `HTTP ${res.status}`)
        }
        const joining = data.items.filter(
          i =>
            !isOpen(i) &&
            pastChatJoins(
              decidedAtOf(i),
              rows[i.id],
              seen[i.id],
              heldFor[i.id]?.ms
            )
        )
        if (!joining.length) return
        for (const i of joining) keptRef.current.add(i.id)
        setItems(prev => {
          if (!prev) return prev
          const have = new Set(prev.map(i => i.id))
          const added = joining.filter(i => !have.has(i.id))
          return added.length ? [...prev, ...added] : prev
        })
        void loadTargets(joining).then(takeTargets)
      })
      .catch(e => {
        // Asked again with the next reading of the chats.
        for (const id of ids) delete pastAskedRef.current[id]
        console.warn('[queue] past decisions with a Fable chat not read', e)
      })
  }, [items, chatOn, chatRows, chatSeen, heldFor, takeTargets])

  // The past decision opened from the section: it stays there while it is
  // open, though opening it reads its reply, so its row does not vanish
  // from under him; it goes once he moves on.
  const [pastHold, setPastHold] = useState<string | null>(null)

  /** The strongest mark among `list`, for a folded heading's dot. */
  const markAmong = (list: QueueItem[]): FableMark | null => {
    let mark: FableMark | null = null
    for (const item of list) {
      const m = fableMarks[item.id]
      if (m === 'new') return m
      if (m) mark = m
    }
    return mark
  }

  /** The name and picture an item goes by in the list: what its card shows
   *  (queue-face.ts). An item still to be decided goes by the edits typed
   *  here, else the ones saved on its row; a decided one by what went out
   *  with it, and a rejected one by the listing alone. */
  const faceOf = useCallback(
    (item: QueueItem): ListFace => {
      const waits = isOpen(item) || Boolean(setAsideUntil(item))
      const typed = waits ? drafts[item.id] : undefined
      const out = waits || !isRejected(item)
      return listFace(
        {
          name: storedName(item),
          logo: item.logo,
          changes: out && item.type === 'Change' ? item.changes : [],
          edits: out ? (typed?.edits ?? item.edits ?? {}) : {},
          leftOut: typed?.leftOut ?? item.leftOut ?? [],
          kept: waits
            ? // Read with `fableIds`, which moves as it is first filled in.
              fableIds[item.id]
              ? fableFieldsRef.current[item.id]
              : []
            : (item.keptByFable ?? []),
          record: item.targetRecord
            ? recordFaces[item.targetRecord]
            : undefined,
        },
        url => deadLogos.has(url)
      )
    },
    [drafts, recordFaces, fableIds]
  )

  // One flat, ordered list of open items: what can't wait, requests, Broom,
  // rules, then Comb with Fable's Publish verdicts first, each section
  // (Urgent aside) split by resource page and oldest first within it, so
  // the old pile rises instead of sinking under each day's new finds. W/Q
  // and auto-advance walk it, opening a folded page as they reach it; a
  // folded section is passed over.
  const searchDocs = useSearchDocs(items, faceOf)
  const earlierDocs = useSearchDocs(earlier, faceOf)

  // The decisions before today, read the first time a search is typed. A
  // read that failed is tried again with the next search.
  useEffect(() => {
    if (!searching) {
      if (earlierState === 'failed') setEarlierState('idle')
      return
    }
    if (earlier || earlierState !== 'idle') return
    setEarlierState('loading')
    fetch(`${API}?decided=1`, { cache: 'no-store' })
      .then(async res => {
        const data = (await res.json()) as {
          items?: QueueItem[]
          error?: string
        }
        if (!res.ok || !data.items) {
          throw new Error(data.error ?? `HTTP ${res.status}`)
        }
        setEarlier(data.items)
        setEarlierState('idle')
      })
      .catch(e => {
        console.warn('[queue] earlier decisions not read', e)
        setEarlierState('failed')
      })
  }, [searching, earlier, earlierState])

  // How many people saw an item's page last month, for the Urgent order;
  // a page with none recorded counts as the quietest one. Null while the
  // figures are unknown, which keeps the date-only order.
  const visitorsOf = useMemo(() => {
    if (!pageVisitors) return () => null
    const { pages } = pageVisitors
    const quietest = Math.min(...Object.values(pages))
    return (item: QueueItem): number | null =>
      (item.page ? pages[item.page] : undefined) ?? quietest
  }, [pageVisitors])

  // The Urgent row's tooltip: the figure behind its place in the list.
  const visitorsNote = (item: QueueItem): string | undefined => {
    const n = item.page ? pageVisitors?.pages[item.page] : undefined
    if (!pageVisitors || n === undefined) return undefined
    const month = new Date(`${pageVisitors.month}-01T00:00:00Z`).toLocaleString(
      'en-US',
      { month: 'long', timeZone: 'UTC' }
    )
    return `${item.page}: ${n.toLocaleString('en-US')} visitors in ${month}`
  }

  const ordered = useMemo(() => {
    const groups = noSections<QueueItem>()
    const listChatRows: ChatRows = chatOn ? chatRows : {}
    const done: QueueItem[] = []
    const perKind: Record<Kind, number> = {
      additions: 0,
      changes: 0,
      rules: 0,
    }
    // How many of each kind can't wait, for the switch.
    const urgentPerKind: Record<Kind, number> = {
      additions: 0,
      changes: 0,
      rules: 0,
    }
    // How many of each kind came back from Bryce, for the switch: a
    // decision among them is in no other count.
    const answeredPerKind: Record<Kind, number> = {
      additions: 0,
      changes: 0,
      rules: 0,
    }
    // Who "From Rob" on each tab is from, one name per item in it, for the
    // switch: as many as that section lists, and who to name.
    const fromPerKind: Record<Kind, (string | null)[]> = {
      additions: [],
      changes: [],
      rules: [],
    }
    // Each tab's waiting and done-today counts for the progress bar, which
    // shows the open tab only and ignores the search.
    const openPerKind: Record<Kind, number> = {
      additions: 0,
      changes: 0,
      rules: 0,
    }
    const donePerKind: Record<Kind, number> = {
      additions: 0,
      changes: 0,
      rules: 0,
    }
    const urgencies = new Map<string, Urgency>()
    // Open items they wrote back on: 2 = a reply to a decline, 1 = an
    // answer to his question. They head Requests in that order.
    const heardBack = new Map<string, number>()
    const today = isoDate(dayStart)
    let open = 0
    // During a search: what each matching item matched, for its row.
    const hits = new Map<string, SearchHit>()
    // Under "Fable chats" though nothing on it is to do here: a past
    // decision, or a suggestion waiting with Bryce, chatted on since with
    // its reply unread (queue-past-chats.ts), and the one of them opened
    // from the section while it is open. Not in the walk: Tab and
    // auto-advance only go through what is to do.
    const pastFable = new Set<string>()
    const joinsPast = (item: QueueItem, since: string | null) =>
      fableTop.includes(item.id) &&
      (pastChatJoins(
        since,
        listChatRows[item.id],
        chatSeen?.[item.id],
        heldFor[item.id]?.ms
      ) ||
        (item.id === pastHold && item.id === openId))
    for (const item of items ?? []) {
      const doc = search ? searchDocs.get(item.id) : undefined
      const hit = search && doc ? matchDoc(doc, search) : null
      if (hit) hits.set(item.id, hit)
      // Bryce checks first (queue-suggest.ts): a suggestion or a question
      // has its own section, whatever the item's kind or status, and an
      // answer heads the asker's list until they have read it. A
      // suggestion sent back heads its author's list too, and waits folded
      // in the sender's while it is open.
      const fb = search ? null : (item.forBryce ?? null)
      const placed: Section | null = !fb
        ? // A rule its item waits on: Rob is stuck until it is in
          // (queue-rule-held.ts).
          mode === 'edit' && !search && item.ruleNeeded
          ? 'fromTeam'
          : null
        : isWaiting(fb)
          ? mode === 'edit'
            ? 'fromTeam'
            : isTeammateMode(mode)
              ? 'withBryce'
              : null
          : isTeammateMode(mode) &&
              fb.by === me &&
              !(fb.kind === 'decided' && plainConfirm(fb))
            ? 'answered'
            : // Sent back, or an answered question about the send-back:
              // still with its author.
              mode === 'edit' && standingBack(fb) && isOpen(item)
              ? 'withTeam'
              : null
      // His decision on theirs, with the notice email still to go out: under
      // "Not live yet", at the top, until it is sent. It may be theirs to
      // send.
      const toSend = placed === 'answered' && noticeToSend(item)
      if (placed && !toSend) {
        // Their suggestion or question, chatted on since with Fable: under
        // "Fable chats" until the reply is read, then back with Bryce
        // (Bryce, 7 Dec 2026, of Rob: "a listing isn't coming under Fable
        // Chat for Rob when he accepts/declines it while Fable is still
        // responding").
        if (
          placed === 'withBryce' &&
          kindOf(item) === kind &&
          joinsPast(item, fb?.at ?? null)
        ) {
          groups.fable.push(item)
          pastFable.add(item.id)
          continue
        }
        // "From Rob" lists the open tab's items alone: his additions under
        // Additions, his changes under Changes, his rules under Rules
        // (Bryce, 8 Dec 2026: "The from Rob section is getting a bit
        // hectic now that Rob is doing a bunch of stuff"). Until then it
        // listed every kind on every tab.
        // What he sent back is per tab the same way, and so are Rob's own
        // "From Bryce" and "With Bryce" (Rob, 16 Dec 2026).
        const k = kindOf(item)
        if (k === kind) groups[placed].push(item)
        if (placed === 'answered') answeredPerKind[k]++
        if (placed === 'fromTeam') fromPerKind[k].push(fromWhom(item))
        if (placed === 'withBryce' || placed === 'withTeam' || !isOpen(item))
          continue
        // Theirs to do: in the counts, and urgent first in its section.
        open++
        openPerKind[k]++
        perKind[k]++
        const urgency = item.passed
          ? null
          : urgencyOf(
              item,
              item.targetRecord ? listingDates[item.targetRecord] : undefined,
              today
            )
        if (urgency) {
          urgencies.set(item.id, urgency)
          // On another tab nothing else shows it can't wait, so it is in
          // its own tab's urgent count on the switch.
          if (placed === 'fromTeam' || placed === 'answered') urgentPerKind[k]++
        }
        continue
      }
      if (!isOpen(item)) {
        const decidedToday = decidedSince(item, dayStart)
        if (decidedToday) donePerKind[kindOf(item)]++
        // Today's decisions, plus one linked from the address bar however
        // old: that link promised to show it.
        if (decidedToday || item.id === selectedId) done.push(item)
        // Published, but held for its week's notice: in the list until it
        // is live, however long ago that was. Not in the counts.
        if (!search && kindOf(item) === kind && heldForNotice(item)) {
          groups[noticeToSend(item) ? 'notice' : 'waiting'].push(item)
          continue
        }
        // Chatted on with Fable since it was decided, reply unread: under
        // "Fable chats" as well, to go back to (queue-past-chats.ts).
        if (
          !search &&
          kindOf(item) === kind &&
          joinsPast(item, decidedAtOf(item))
        ) {
          groups.fable.push(item)
          pastFable.add(item.id)
        }
        continue
      }
      const k = kindOf(item)
      // Asked a question and waiting to hear back: nothing is his to do, so
      // it is out of the counts and sits in its own folded section until
      // they answer or the wait runs out (queue-asked.ts).
      const question = askedNow(item)
      const waitingOnThem = question === 'waiting'
      if (!waitingOnThem) {
        // A rule a teammate can only read is not something they have left
        // to do: it is in its own tab's count alone.
        if (modeFor(item, mode) !== 'view') open++
        openPerKind[k]++
      }
      if (search) {
        // Every kind at once; the segments count the matches of each.
        if (!hit) continue
        perKind[k]++
        groups[sectionOf(item)].push(item)
        continue
      }
      if (waitingOnThem) {
        if (k === kind) groups.waiting.push(item)
        continue
      }
      perKind[k]++
      // They wrote back (a reply to his decline, or the answer to his
      // question): it heads Requests, whatever its dates.
      const heard = item.pushback ? 2 : question === 'answered' ? 1 : 0
      if (heard) heardBack.set(item.id, heard)
      // A passed one is past its dates: nothing about it is urgent.
      const urgency =
        heard || item.passed
          ? null
          : urgencyOf(
              item,
              item.targetRecord ? listingDates[item.targetRecord] : undefined,
              today
            )
      if (urgency) {
        urgencies.set(item.id, urgency)
        urgentPerKind[k]++
      }
      if (k !== kind) continue
      if (fableTop.includes(item.id)) groups.fable.push(item)
      else
        groups[heard ? 'requests' : urgency ? 'urgent' : sectionOf(item)].push(
          item
        )
    }
    const oldest = (a: QueueItem, b: QueueItem) =>
      a.createdAt < b.createdAt ? -1 : 1
    const byVerdict = (a: QueueItem, b: QueueItem) =>
      verdictRank(a.verdict) - verdictRank(b.verdict) || oldest(a, b)
    const urgentAt = (i: QueueItem) => ({
      urgency: urgencies.get(i.id) ?? { days: null, label: '' },
      createdAt: i.createdAt,
      visitors: visitorsOf(i),
    })
    const heard = (i: QueueItem) => heardBack.get(i.id) ?? 0
    groups.urgent.sort((a, b) => byUrgency(urgentAt(a), urgentAt(b)))
    // An answer to his question heads the chats too: it is what changed.
    groups.fable.sort(
      (a, b) =>
        Number(heard(b) === 1) - Number(heard(a) === 1) ||
        fableTop.indexOf(a.id) - fableTop.indexOf(b.id)
    )
    // Urgent first, then the one waiting longest for an answer.
    const fbAt = (i: QueueItem) => i.forBryce?.at ?? ''
    const fromOrder = (a: QueueItem, b: QueueItem) =>
      Number(urgencies.has(b.id)) - Number(urgencies.has(a.id)) ||
      (urgencies.has(a.id) && urgencies.has(b.id)
        ? byUrgency(urgentAt(a), urgentAt(b))
        : 0) ||
      (fbAt(a) < fbAt(b) ? -1 : 1)
    // From Rob opens with what users sent in (fromUser; Bryce, 22 Dec 2026:
    // "let's make the ones that are form go to the top of the list of from
    // Rob so that I prioritize them"), then the rest, each in the same
    // order. First his questions ("Rob asked"), whatever their page
    // (fromAsked; Bryce, 15 Dec 2026: "In the From Rob section, let's have
    // Rob asked put to the top"). Below them it is in page order, the
    // site's nav order as in the other sections (rules by rulebook)
    // (Bryce, 9 Dec 2026: "Please order From Rob by page"); inside each
    // page, suggested Publish first, then Reject (fromRank; Bryce, 9 Dec
    // 2026: "order secondarily by whether it's suggest publish, ask, or
    // reject"), then as the other check-first sections. The questions
    // keep that same order among themselves. A rule his item waits on goes
    // up with the questions: he is stuck on both (Bryce, 22 Dec 2026: "some
    // of Rob's suggested rules need to be shown first because they block
    // him"). The page sub-heads start below those and what users sent in
    // (Bryce, 29 Dec 2026).
    const stuckOn = (i: QueueItem) =>
      fromAsked(i.forBryce) || Boolean(i.ruleNeeded)
    const fromSorted = groups.fromTeam.sort(
      (a, b) => fromRank(a.forBryce) - fromRank(b.forBryce) || fromOrder(a, b)
    )
    const inPageOrder = (list: QueueItem[]) =>
      splitByPage(list).flatMap(g => g.items)
    const askedFirst = (list: QueueItem[]) => [
      ...inPageOrder(list.filter(stuckOn)),
      ...inPageOrder(list.filter(i => !stuckOn(i))),
    ]
    const headsFrom = (i: QueueItem) => fromUser(i) || stuckOn(i)
    groups.fromTeam = [
      ...askedFirst(fromSorted.filter(fromUser)),
      ...askedFirst(fromSorted.filter(i => !fromUser(i))),
    ]
    groups.withBryce.sort(fromOrder)
    groups.withTeam.sort(fromOrder)
    groups.answered.sort(fromOrder)
    // Longest wait first: the next to come back on its own.
    const askedAt = (i: QueueItem) => i.asked?.sentAt ?? i.notice?.sentAt ?? ''
    groups.waiting.sort((a, b) => (askedAt(a) < askedAt(b) ? -1 : 1))
    groups.notice.sort((a, b) =>
      (a.decidedAt ?? '') < (b.decidedAt ?? '') ? -1 : 1
    )
    // What they wrote back on first, replies to a decline before answers.
    groups.requests.sort((a, b) => heard(b) - heard(a) || oldest(a, b))
    groups.teamFinds.sort(byVerdict)
    groups.broom.sort(byVerdict)
    groups.rules.sort(oldest)
    groups.comb.sort(byVerdict)
    done.sort((a, b) =>
      (decidedAtOf(a) ?? '') < (decidedAtOf(b) ?? '') ? 1 : -1
    )
    const doneHits = search ? done.filter(i => hits.has(i.id)) : done
    // Sub-heads only where a section spans more than one page; a section on
    // a single page lists its items as they are.
    const pages = noSections<PageGroup>()
    // What they wrote back on stays above Requests' page sub-heads, so it
    // heads the section whatever its page; its rows name their page.
    // So do the first rows of From Rob (above).
    const top = noSections<QueueItem>()
    top.requests = groups.requests.filter(i => heardBack.has(i.id))
    top.fromTeam = groups.fromTeam.filter(headsFrom)
    for (const s of SECTIONS) {
      // Fable, Urgent, Waiting and the check-first sections keep their own
      // order; their rows name their page.
      if (
        s === 'notice' ||
        s === 'fable' ||
        s === 'urgent' ||
        s === 'waiting' ||
        s === 'answered' ||
        s === 'withBryce' ||
        s === 'withTeam'
      )
        continue
      const split = splitByPage(groups[s].filter(i => !top[s].includes(i)))
      pages[s] = split.length > 1 ? split : []
    }
    // The rows a section lists above its page sub-heads, if it has both.
    const aboveSplit = (s: Section): QueueItem[] =>
      pages[s].length ? top[s] : []
    // `walk` is every item in the open sections in list order, folded pages
    // included, with the page fold each one sits under; `flat` is what is
    // on screen.
    const walk: QueueItem[] = []
    const foldOf = new Map<string, string>()
    // During a search the list is groups instead of the sections: the
    // items with every word in their name, then the rest, each in the
    // order the sections would give them, then today's decisions that
    // match, newest first. Folded groups hide nothing. The decisions are
    // not in `walk`: Tab and auto-advance only go through open items.
    const found: Record<SearchGroup, QueueItem[]> = {
      name: [],
      other: [],
      // One opened from Earlier sits in the done list, not in this group.
      done: doneHits.filter(i => decidedSince(i, dayStart)),
      earlier: [],
    }
    // Every decision before today that matches, newest first: the ones the
    // page holds (the last day's, and older ones opened here), then the
    // rest of the decisions read for the search.
    let earlierCount = 0
    if (search) {
      const held = new Set((items ?? []).map(i => i.id))
      const older: QueueItem[] = []
      for (const item of items ?? []) {
        if (
          isOpen(item) ||
          item.status === 'Closed' ||
          decidedSince(item, dayStart)
        )
          continue
        if (hits.has(item.id)) older.push(item)
      }
      for (const item of earlier ?? []) {
        if (held.has(item.id)) continue
        const doc = earlierDocs.get(item.id)
        const hit = doc ? matchDoc(doc, search) : null
        if (!hit) continue
        hits.set(item.id, hit)
        older.push(item)
      }
      older.sort((a, b) =>
        (decidedAtOf(a) ?? '') < (decidedAtOf(b) ?? '') ? 1 : -1
      )
      earlierCount = older.length
      found.earlier = older.slice(0, EARLIER_MAX)
    }
    if (search) {
      for (const s of SECTIONS) {
        const inOrder = pages[s].length
          ? [...aboveSplit(s), ...pages[s].flatMap(p => p.items)]
          : groups[s]
        for (const item of inOrder) {
          found[hits.get(item.id)?.inName ? 'name' : 'other'].push(item)
        }
      }
      walk.push(...found.name, ...found.other)
    }
    for (const s of SECTIONS) {
      if (search || collapsed[s]) continue
      if (!pages[s].length) {
        walk.push(...groups[s].filter(i => isOpen(i) && !pastFable.has(i.id)))
        continue
      }
      walk.push(...aboveSplit(s).filter(i => isOpen(i) && !pastFable.has(i.id)))
      for (const p of pages[s]) {
        const foldKey = `${s}:${p.key}`
        for (const item of p.items) {
          walk.push(item)
          foldOf.set(item.id, foldKey)
        }
      }
    }
    const flat = search
      ? walk
      : walk.filter(i => !foldedPages[foldOf.get(i.id) ?? ''])
    return {
      groups,
      pages,
      aboveSplit,
      pastFable,
      done,
      doneHits,
      hits,
      found,
      earlierCount,
      flat,
      walk,
      foldOf,
      open,
      perKind,
      openPerKind,
      donePerKind,
      urgentPerKind,
      answeredPerKind,
      fromPerKind,
      urgencies,
    }
  }, [
    items,
    collapsed,
    foldedPages,
    kind,
    dayStart,
    selectedId,
    search,
    searchDocs,
    earlier,
    earlierDocs,
    listingDates,
    fableTop,
    chatOn,
    chatRows,
    chatSeen,
    heldFor,
    pastHold,
    openId,
    visitorsOf,
    mode,
    me,
  ])

  // What the team did without a check, for the owner to look through
  // afterwards (queue-team-done.ts). Read behind the page, again every ten
  // minutes it is open, and when he opens the list.
  const looksBack = chatKindNow === 'mac' && mode === 'edit'
  const readTeam = useCallback(() => {
    teamReadAt.current = Date.now()
    fetch(`${API}?team=1`, { cache: 'no-store' })
      .then(async res => {
        const data = (await res.json()) as {
          items?: QueueItem[]
          edits?: TeamEdit[]
          targets?: TargetLookup
          error?: string
        }
        if (!res.ok || !data.items) {
          throw new Error(data.error ?? `HTTP ${res.status}`)
        }
        const found = data.targets ?? NO_TARGETS
        setTeamRead({
          items: data.items.map(i => withTarget(i, found)),
          edits: data.edits ?? [],
          logos: found.logos,
        })
      })
      .catch(e => {
        // Asked again with the next reading of the list.
        teamReadAt.current = 0
        console.warn('[queue] what the team did not read', e)
      })
  }, [])
  useEffect(() => {
    if (!looksBack || !teamTick) return
    if (Date.now() - teamReadAt.current > TEAM_DONE_FRESH_MS) readTeam()
  }, [looksBack, teamTick, readTeam])
  const teamLines = useMemo<TeamLine[]>(() => {
    if (!looksBack || !teamRead) return []
    // The page's own copy of an item stands (he may have undone it a moment
    // ago), unless more has happened to it since: an older one the page
    // holds is not read again with the list.
    const held = new Map(teamRead.items.map(i => [i.id, i]))
    for (const i of items ?? []) {
      const read = held.get(i.id)
      if (!read) held.set(i.id, i)
      else if ((i.history?.length ?? 0) >= (read.history?.length ?? 0)) {
        held.set(i.id, { ...i, logo: i.logo ?? read.logo })
      }
    }
    const lines: TeamLine[] = []
    for (const item of held.values()) {
      const done = teamDone(historyRow(item), me)
      if (done) {
        lines.push({ key: item.id, at: done.at, by: done.by, item, done })
      }
    }
    const day = (at: string) => isoDate(Date.parse(at))
    for (const edit of mergedEdits(teamRead.edits, day)) {
      const { record, at, by } = edit
      lines.push({ key: `${record} ${day(at)} ${by}`, at, by, edit })
    }
    const now = Date.now()
    return lines
      .filter(l => withinDays(l.at, now))
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  }, [looksBack, teamRead, items, me])
  // An older one opened from that list has joined the page's decisions, but
  // is no part of Done today.
  const teamOlder = new Set(
    teamLines
      .filter(l => 'item' in l && !decidedSince(l.item, dayStart))
      .map(l => l.key)
  )
  const doneShown = ordered.doneHits.filter(i => !teamOlder.has(i.id))
  const doneListed = ordered.done.filter(i => !teamOlder.has(i.id)).length
  const teamNew = teamLines.filter(l => !isChecked(teamChecked, l)).length
  const teamName = teamWord(teamLines.map(l => l.by))
  const keepChecked = (next: typeof teamChecked) => {
    setTeamChecked(next)
    try {
      localStorage.setItem(TEAM_CHECKED_KEY, JSON.stringify(next))
    } catch {
      // storage refused: they read as new again after a reload
    }
  }

  // Hold the past decision (or suggestion) opened while it was in the
  // section; let go once another item is open.
  useEffect(() => {
    if (pastHold === openId) return
    const shown = openId !== null && ordered.pastFable.has(openId)
    setPastHold(shown ? openId : null)
  }, [openId, pastHold, ordered.pastFable])

  selectedIdRef.current = selectedId
  // The line about a Publish pressed too soon belongs to the item it was
  // pressed on: it goes when he moves to another.
  if (recordWait && recordWait !== selectedId) setRecordWait(null)

  // The record id in the search box to look up as a listing: the first one
  // no open item holds (that item is the listing, in the results already)
  // and that is not a Queue row's own id.
  const lookupId = useMemo(() => {
    for (const id of recordIdsIn(query)) {
      const held =
        (items ?? []).some(
          i => i.id === id || (isOpen(i) && i.targetRecord === id)
        ) || (earlier ?? []).some(i => i.id === id)
      if (!held) return id
    }
    return null
  }, [query, items, earlier])
  // The listing picked from the Listings group, while its search stays.
  const pickedId = picked && picked.query === query ? picked.record : null
  // The listing to read in full: the one picked, else a pasted id's.
  const wantId = pickedId ?? lookupId
  useEffect(() => {
    if (!searching) {
      listingAskedRef.current.clear()
      setListings(prev => (Object.keys(prev).length ? {} : prev))
      setListingOpenFor(null)
      return
    }
    if (!wantId || listingAskedRef.current.has(wantId)) return
    const id = wantId
    // A moment's pause, so an id still being typed over is not read.
    const t = setTimeout(() => {
      listingAskedRef.current.add(id)
      fetch(`${API}?listing=${id}`, { cache: 'no-store' })
        .then(async res => {
          const data = (await res.json()) as {
            listing?: FoundListing | null
            error?: string
          }
          if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
          rememberAttachments(data.listing?.attachments)
          setListings(prev => ({ ...prev, [id]: data.listing ?? null }))
        })
        .catch(e => {
          console.warn('[queue] listing not read', e)
          setListings(prev => ({ ...prev, [id]: 'failed' }))
        })
    }, 150)
    return () => clearTimeout(t)
    // `listings` too: one forgotten (forgetListing) while it is the one
    // wanted is read again.
  }, [searching, wantId, listings])
  const lookup = searching && wantId ? listings[wantId] : undefined
  const foundListing = lookup && lookup !== 'failed' ? lookup : null
  const lookingUp = searching && wantId !== null && lookup === undefined

  // The search's words, to look for in every listing; none while the box
  // holds a record id (the lookup above has it).
  const findKey =
    search && !recordIdsIn(query).length ? search.words.join(' ') : null
  useEffect(() => {
    if (!searching) {
      findAskedRef.current.clear()
      setListingFinds(prev => (Object.keys(prev).length ? {} : prev))
      return
    }
    if (!findKey || findAskedRef.current.has(findKey)) return
    const key = findKey
    // A pause, so the words still being typed are not each sent off.
    const t = setTimeout(() => {
      findAskedRef.current.add(key)
      fetch(`${API}?find=${encodeURIComponent(key)}`, { cache: 'no-store' })
        .then(async res => {
          const data = (await res.json()) as Partial<ListingSearch> & {
            error?: string
          }
          if (!res.ok || !data.listings) {
            throw new Error(data.error ?? `HTTP ${res.status}`)
          }
          const found = { listings: data.listings, more: Boolean(data.more) }
          setListingFinds(prev => ({ ...prev, [key]: found }))
        })
        .catch(e => {
          console.warn('[queue] listings not searched', e)
          setListingFinds(prev => ({ ...prev, [key]: 'failed' }))
        })
    }, 400)
    return () => clearTimeout(t)
  }, [searching, findKey])
  const listingFind = searching && findKey ? listingFinds[findKey] : undefined
  const findingListings =
    searching && findKey !== null && listingFind === undefined
  // What the Listings group shows: a listing an open item is about is that
  // item, in the groups above.
  const listingMatches = useMemo(() => {
    if (!listingFind || listingFind === 'failed') return []
    return listingFind.listings.filter(
      m => !(items ?? []).some(i => isOpen(i) && i.targetRecord === m.record)
    )
  }, [listingFind, items])
  const listingsCapped =
    listingFind !== undefined && listingFind !== 'failed' && listingFind.more

  // The found listing has the pane when its row was clicked, or when the
  // search leaves the pane with nothing else to show: no waiting match, no
  // decision of today's, none opened.
  const listingShown =
    foundListing !== null &&
    (listingOpenFor === foundListing.record ||
      (!pickedId &&
        !selected &&
        !showDone &&
        !(ordered.flat.length === 0 && doneShown.length > 0)))

  // The address bar follows the item in focus, or the listing on show, so a
  // link to one specific suggestion can be copied and sent. Replaced, not
  // pushed: W/Q through the list must not fill the back button.
  const shownRecord = listingShown ? foundListing.record : null
  useEffect(() => {
    if (!items) return
    // On a phone's list no item is open, so a reload stays on the list.
    const want = listOnly
      ? ''
      : shownRecord
        ? listingHash(shownRecord)
        : selectedId && !showDone
          ? `#${selectedId}`
          : ''
    if (window.location.hash === want) return
    if (!want && !window.location.hash) return
    window.history.replaceState(
      null,
      '',
      window.location.pathname + window.location.search + want
    )
  }, [items, selectedId, showDone, listOnly, shownRecord])

  // What the pane on the right shows, worked out once for the page and for
  // the keys: a shortcut that decides acts only on an item whose detail is
  // there (17 Nov 2026: with Done today, a found listing or the "?" card
  // showing, A, W, X and R still decided the item that was open before).
  // A search that matches only decisions shows them as the list.
  const pane: 'listing' | 'done' | 'detail' | 'none' = listingShown
    ? 'listing'
    : (showDone ||
          (searching && ordered.flat.length === 0 && doneShown.length > 0)) &&
        !(doneOpen && selected && !isOpen(selected))
      ? 'done'
      : selected
        ? 'detail'
        : 'none'
  // How much of the item in focus that leaves on screen (queue-keys.ts).
  const itemView: ItemView =
    pane === 'detail'
      ? 'detail'
      : pane === 'done' &&
          selected !== null &&
          (teamView
            ? teamLines.some(l => l.key === selected.id)
            : doneShown.some(i => i.id === selected.id))
        ? 'row'
        : 'hidden'

  // Midnight can empty the done list while it is open; back to the queue.
  // Not while one decision is open: one from "From Bryce" is never in that
  // list (queue-done-view.ts).
  const decisionOpen = doneOpen && selected !== null && !isOpen(selected)
  useEffect(() => {
    if (
      items &&
      leavesDoneView({
        showDone,
        doneCount: teamView ? teamLines.length : doneListed,
        decisionOpen,
      })
    )
      setShowDone(false)
  }, [showDone, items, doneListed, teamView, teamLines, decisionOpen])

  // Keep something in focus: the first open item, or the next one after a
  // decision.
  useEffect(() => {
    if (!items) return
    if (wantedRef.current) {
      wantedRef.current = null
      return
    }
    if (selectedId && ordered.walk.some(i => i.id === selectedId)) return
    // Outside a search an open item stays in focus though its group is
    // folded; during one, focus moves to the first match.
    if (selected && isOpen(selected) && !searching) return
    if (selected && !isOpen(selected) && showDone) return
    // The first item on screen; with every page folded, the first there
    // is, with its page opened.
    const first = ordered.flat[0] ?? ordered.walk[0]
    const foldKey = first && ordered.foldOf.get(first.id)
    if (foldKey && foldedPages[foldKey]) foldPage(foldKey, false)
    setSelectedId(first?.id ?? null)
  }, [
    items,
    ordered.flat,
    ordered.walk,
    ordered.foldOf,
    foldedPages,
    foldPage,
    selectedId,
    selected,
    showDone,
    searching,
  ])

  // The card of the item after this one is fetched now, so W/auto-advance
  // shows it at once, whether or not its page is folded.
  useEffect(() => {
    if (!selected) return
    const walk = ordered.walk
    const next = walk[walk.findIndex(i => i.id === selected.id) + 1]
    if (!next?.targetTable || !next.targetRecord) return
    if (next.type !== 'Add' && next.type !== 'Change') return
    prefetchPreview(next.targetTable, next.targetRecord, proposedEdits(next))
  }, [selected, ordered.walk])

  useEffect(() => {
    if (!selected) return
    // Additions and changes: a change's old picture is snapshotted without
    // a working link (the live read supplies one), and its other fields
    // can be edited too, from what the record holds now.
    const wantsLive = selected.type === 'Add' || selected.type === 'Change'
    if (!wantsLive) return
    if (!selected.targetTable || !selected.targetRecord) return
    // A read whose picture links have run out (the page was left open for
    // hours) is made again, or its pictures could not show.
    // And so is one this page has written to since (a picture dropped in
    // a slot): the record's fingerprint is no longer the one it holds.
    const had = live[selected.id]
    const id = selected.id
    const gen = liveGen.current.get(id) ?? 0
    // One read at a time: this runs again whenever the list or the row is
    // read again, which says nothing about the record, and the read it
    // wants may be on its way already (queue-record-read.ts).
    if (
      !readDue(
        had
          ? {
              stale: had.stale,
              old: had.old,
              expired: hasExpiredPicture(had.fields),
            }
          : null,
        liveReads.current.get(id),
        gen
      )
    ) {
      return
    }
    liveReads.current.set(id, gen)
    const target = `${selected.targetTable}/${selected.targetRecord}`
    const fresh = freshTargets.current.has(id)
    void (async () => {
      try {
        const res = await fetch(
          `${API}?target=${encodeURIComponent(target)}${fresh ? '&fresh=1' : ''}`,
          { cache: 'no-store' }
        )
        const data = (await res.json()) as {
          fields?: Record<string, unknown>
          attachments?: Record<string, AttachmentInfo[]>
          schema?: FieldInfo[]
          shown?: string
        }
        // Something may have moved the record while this read was on its
        // way: it is not the record as it is now.
        if (!readStands(gen, liveGen.current.get(id) ?? 0)) return
        if (res.ok && data.fields) {
          const fields = data.fields
          const schema = data.schema ?? []
          const shown = typeof data.shown === 'string' ? data.shown : null
          rememberAttachments(data.attachments)
          freshTargets.current.delete(id)
          if (shown) liveFailed.current.delete(id)
          else liveFailed.current.add(id)
          // It moved while nobody on this page touched it: the card built
          // from the last read is out of date too.
          const last = liveRef.current[id]
          if (last?.shown && !last.stale && last.shown !== shown) {
            forgetCard(selected)
          }
          // An addition's record is all there is of it, so one with no
          // picture has none; a published listing may show the site's own.
          if (selected.targetRecord) {
            noteFaces({
              [selected.targetRecord]: recordFace(
                fields,
                selected.type === 'Add'
              ),
            })
          }
          const at = Date.now()
          setLive(prev => {
            const cur = prev[id]
            // As it was: what is on screen stays, picture links and all (a
            // new link would load the same picture again).
            const same =
              cur &&
              shown !== null &&
              cur.shown === shown &&
              !cur.stale &&
              !hasExpiredPicture(cur.fields)
            return {
              ...prev,
              [id]: same
                ? { ...cur, schema, at, old: false }
                : { fields, schema, shown, at },
            }
          })
        } else {
          liveFailed.current.add(id)
        }
      } catch {
        // the snapshot stays
        if (readStands(gen, liveGen.current.get(id) ?? 0)) {
          liveFailed.current.add(id)
        }
      } finally {
        if (liveReads.current.get(id) === gen) liveReads.current.delete(id)
        // Thrown away, with no newer read begun meanwhile: this runs
        // again, and begins it.
        if (
          !readStands(gen, liveGen.current.get(id) ?? 0) &&
          !liveReads.current.has(id)
        ) {
          setLive(prev => ({ ...prev }))
        }
      }
    })()
  }, [selected, live, fableIds, noteFaces])

  /** Read this item's row again by itself, unless the list or the row was
   *  just read (queue-fresh.ts). Dropped when the page's own copy moved
   *  meanwhile (a decision, a newer read of the list). */
  const againRow = useCallback(async (id: string) => {
    const held = () => itemsRef.current?.find(i => i.id === id)
    const was = held()
    const began = Date.now()
    if (!was || !isOpen(was) || pendingRef.current[id]) return
    const readAt = Math.max(listReadAt.current, rowReadAt.current[id] ?? 0)
    if (!dueAgain(readAt, began)) return
    try {
      const res = await fetch(`${API}?id=${encodeURIComponent(id)}`, {
        cache: 'no-store',
      })
      const data = (await res.json()) as { item?: QueueItem }
      if (!res.ok || !data.item) return
      if (held() !== was || pendingRef.current[id]) return
      const fresh = {
        ...data.item,
        logo: data.item.logo ?? was.logo,
        url: data.item.url ?? was.url,
      }
      rowReadAt.current[id] = began
      setItems(prev => (prev ? prev.map(i => (i === was ? fresh : i)) : prev))
      remakeRef.current([fresh], movedEdits([was], [fresh], ownEdits.current))
    } catch (e) {
      // The next read of the list has it.
      console.warn('Queue: could not read an item again as it was opened', e)
    }
  }, [])

  // An item is up to date by the time he looks at it: its row and its
  // record are read again as it opens (queue-fresh.ts).
  useEffect(() => {
    if (!selectedId) return
    const t = setTimeout(() => {
      againLive(selectedId)
      void againRow(selectedId)
    }, OPENED_MS)
    return () => clearTimeout(t)
  }, [selectedId, againLive, againRow])

  /** Something may have moved this item's record: a read of it that is on
   *  its way no longer counts (queue-record-read.ts). */
  const movedLive = useCallback((id: string) => {
    liveGen.current.set(id, (liveGen.current.get(id) ?? 0) + 1)
  }, [])

  const setLiveField = useCallback(
    (id: string, field: string, value: unknown) => {
      movedLive(id)
      const record = itemsRef.current?.find(i => i.id === id)?.targetRecord
      if (record) noteFaces({ [record]: recordFace({ [field]: value }) })
      setLive(prev => {
        const cur = prev[id]
        if (!cur) return prev
        // The page has just written this to the record itself: what it
        // shows is right at once, and the record is read again for its
        // new fingerprint (the read above).
        return {
          ...prev,
          [id]: {
            ...cur,
            fields: { ...cur.fields, [field]: value },
            stale: true,
          },
        }
      })
    },
    [movedLive, noteFaces]
  )

  // A chat reply on the item has ended, and may have changed its record:
  // what the page shows of it stays up while the effect above reads it
  // again (no jump back to the snapshot for a moment), but it no longer
  // counts as read, so a Publish waits for the new read.
  const staleLive = useCallback(
    (id: string) => {
      movedLive(id)
      setLive(prev => {
        const cur = prev[id]
        // With none held yet, the read on its way is thrown away as it
        // lands, and made again.
        return cur ? { ...prev, [id]: { ...cur, stale: true } } : prev
      })
    },
    [movedLive]
  )

  // Fable changed the record from the chat on the Mac: drop the live read
  // so the effect above fetches it again.
  const forgetLive = useCallback(
    (id: string) => {
      movedLive(id)
      setLive(prev => {
        if (!prev[id]) return prev
        const next = { ...prev }
        delete next[id]
        return next
      })
    },
    [movedLive]
  )

  // A row's picture link, `shown`, has stopped working (Airtable links last
  // a few hours): show the plain box and ask for a fresh link.
  const logoDied = useCallback((item: QueueItem, shown: string | null) => {
    if (shown) deadLogos.add(shown)
    const setLogo = (logo: string | null) =>
      setItems(prev =>
        prev ? prev.map(i => (i.id === item.id ? { ...i, logo } : i)) : prev
      )
    // The one on screen may be an edit's or the record's own (faceOf): the
    // row's is next in line then, until the lookup below answers.
    setLogo(shown === item.logo ? null : item.logo)
    // The load-time lookup already asked for this record; ask once more.
    if (item.targetRecord) askedTargets.delete(item.targetRecord)
    void loadTargets([{ ...item, logo: null }]).then(found => {
      const url = item.targetRecord ? found.logos[item.targetRecord] : undefined
      if (url && !deadLogos.has(url)) setLogo(url)
    })
  }, [])

  // A fresh draft starts from the edits saved on the row, so what was
  // applied (by hand or from the chat) is still there after a reload.
  const draft = (id: string): Draft => drafts[id] ?? draftOfRow(items, id)
  /** What the item's row in the list says of its last press, if that did
   *  not land. */
  const failedOf = (id: string) =>
    pending[id] || !draft(id).error
      ? null
      : draft(id).held
        ? 'updated'
        : 'failed'
  // The places other open /map items hold in their edits (dragged on their
  // map strips, not yet published or applied), by record: a suggested spot
  // keeps clear of them. Rebuilt only when one of them changes, since each
  // new list makes the open strip work its suggestion out again.
  const claimedKey = JSON.stringify(
    (items ?? [])
      .filter(
        i =>
          (wantsSpot(i) || canMoveSpot(i)) &&
          i.targetRecord &&
          (isOpen(i) || Boolean(setAsideUntil(i)))
      )
      .map(i => [i.targetRecord, spotOf({}, draft(i.id).edits)])
      .filter(([, at]) => at)
  )
  const claimed = useMemo(
    () => Object.fromEntries(JSON.parse(claimedKey)) as Record<string, Spot>,
    [claimedKey]
  )
  // Edits and the reply draft as edited are kept on the row a moment after
  // they change (one save per item, the last one wins), so they are still
  // there after a reload. The live base is untouched until Accept.
  const saveTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  // The fields each item's edits changed since its last save. The save
  // names them, and the row moves only those keys – so this page cannot
  // wipe an edit another page (or the chat) put on the row after this
  // page read it (Bryce, 23 Sept 2026: a Short name edit took the logo
  // edits off the row).
  const touchedKeys = useRef<Record<string, Set<string>>>({})
  const draftsRef = useRef(drafts)
  draftsRef.current = drafts
  /** Whether this person's press on an item decides it ('edit') or suggests
   *  it ('suggest'), with the item's own tick (queue-check.ts). `d` is the
   *  draft of a decision that waited for Fable's reply. */
  const modeOn = useCallback(
    (item: QueueItem | null | undefined, d?: Draft) =>
      modeFor(
        item,
        mode,
        item
          ? (
              d ??
              draftsRef.current[item.id] ??
              draftOfRow(itemsRef.current, item.id)
            ).check
          : null
      ),
    [mode]
  )
  const setDraft = useCallback(
    (
      id: string,
      patch: Partial<Draft>,
      why: 'edit' | 'undo' | 'redo' = 'edit'
    ) => {
      // An error that does not say it is an update's is a failure.
      if (patch.error !== undefined && patch.held === undefined) {
        patch = { ...patch, held: false }
      }
      const was = draftsRef.current[id] ?? draftOfRow(itemsRef.current, id)
      // Undo and redo put back a draft exactly as it was.
      const next = (base: Draft): Draft =>
        why === 'edit'
          ? settle(base, { ...base, ...patch })
          : { ...base, ...patch }
      const merged = next(was)
      // The ref moves now, not at the next render, so a second change in the
      // same breath builds on this one. A Fable reply that changed fields
      // and rewrote the reply draft made two calls in a row; the second read
      // the draft from before the first and its save, the one that goes,
      // carried the old edits under the new fields' names, which took
      // Fable's edits off the row (17 Nov 2026: they stayed on the page and
      // a reload lost them).
      draftsRef.current = { ...draftsRef.current, [id]: merged }
      if (patch.note !== undefined) keepWords(decisionNoteKey(id), merged.note)
      if (patch.check !== undefined) {
        keepWords(checkKey(id), tickToKeep(merged.check))
      }
      const leftOutMoved = !sameList(merged.leftOut, was.leftOut)
      const changed =
        (patch.edits !== undefined && !sameEdits(patch.edits, was.edits)) ||
        (patch.reply !== undefined && patch.reply !== was.reply) ||
        leftOutMoved
      if (why !== 'undo' && changed) {
        historyRef.current.push({ id, before: was, at: Date.now() })
        if (historyRef.current.length > 50) historyRef.current.shift()
        if (why === 'edit') redoRef.current = []
      }
      // An item with no draft on the page yet (after a reload, or after an
      // Accept/Undo) starts from the edits saved on its row, never from a
      // blank draft: a blank one made the first click on any field drop the
      // saved edits from the page, and Accept then sent only what was left
      // (Bryce, 24 Sept 2026: the NeurIPS drinks Description edit was lost
      // when he set its Deadline after a reload).
      setDrafts(prev => ({
        ...prev,
        [id]: next(prev[id] ?? draftOfRow(itemsRef.current, id)),
      }))
      if (!patch.edits && patch.reply === undefined && !leftOutMoved) return
      ownEdits.current.add(id)
      const row = itemsRef.current?.find(i => i.id === id)
      if (patch.edits) {
        const touched = (touchedKeys.current[id] ??= new Set())
        for (const k of new Set([
          ...Object.keys(was.edits),
          ...Object.keys(patch.edits),
        ])) {
          if (was.edits[k] !== patch.edits[k]) touched.add(k)
        }
      }
      // The fields left out go on the row with the edits, under their own
      // key, which the save moves like any field the page touched.
      if (leftOutMoved) {
        ;(touchedKeys.current[id] ??= new Set()).add(LEFT_OUT_KEY)
      }
      const body: Record<string, unknown> = {
        id,
        action: 'edit',
        edits: withLeftOut(merged.edits, merged.leftOut),
        keys: [...(touchedKeys.current[id] ?? [])],
      }
      if (patch.reply !== undefined && row?.replyDraft !== null) {
        // Back to "as it came" means the row's own draft is saved again.
        body.replyDraft = merged.reply ?? row?.replyDraft ?? ''
        replyUnsaved.current.add(id)
      }
      clearTimeout(saveTimers.current[id])
      saveTimers.current[id] = setTimeout(() => {
        delete touchedKeys.current[id]
        // The edits stay on the page and go with Accept whatever happens
        // here; a save that does not land is said, not swallowed, so a
        // reload losing them is no surprise (Bryce, 23 Sept 2026).
        const failed = (detail: string) => {
          for (const k of body.keys as string[]) {
            ;(touchedKeys.current[id] ??= new Set()).add(k)
          }
          setDrafts(prev => ({
            ...prev,
            [id]: {
              ...(prev[id] ?? draftOfRow(itemsRef.current, id)),
              error: `The edits were not saved on the row (${detail}). They are still on the page and go with Accept; a reload would lose them.`,
            },
          }))
        }
        void fetch(API, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
          .then(async res => {
            if (res.ok) {
              if ('replyDraft' in body) replyUnsaved.current.delete(id)
              setDrafts(prev =>
                prev[id]?.error?.startsWith('The edits were not saved')
                  ? { ...prev, [id]: { ...prev[id], error: null } }
                  : prev
              )
              return
            }
            const data = (await res.json().catch(() => ({}))) as {
              error?: string
            }
            failed(data.error ?? `HTTP ${res.status}`)
          })
          .catch(() => failed('no answer from the site'))
      }, 800)
    },
    []
  )

  remakeRef.current = (list, forced = []) => {
    const ids = new Set([...staleDrafts(draftsRef.current, list), ...forced])
    if (ids.size === 0) return
    const remake = (all: Record<string, Draft>): Record<string, Draft> => {
      const out = { ...all }
      for (const id of ids) {
        const was = all[id]
        if (!was || was.busy || !list.some(i => i.id === id)) continue
        out[id] = remadeDraft(
          was,
          draftOfRow(list, id),
          touchedKeys.current[id] ?? new Set(),
          replyUnsaved.current.has(id)
        )
      }
      return out
    }
    draftsRef.current = remake(draftsRef.current)
    setDrafts(prev => remake(prev))
  }

  const select = useCallback((id: string) => {
    setSelectedId(id)
    setShowDone(false)
    setDoneOpen(false)
    setTeamView(false)
    setListingOpenFor(null)
    if (detailRef.current) detailRef.current.scrollTop = 0
    // After the render, so a row inside a page just unfolded is there too.
    requestAnimationFrame(() => {
      listRef.current
        ?.querySelector<HTMLElement>(`[data-id="${id}"]`)
        ?.scrollIntoView({ block: 'nearest' })
    })
  }, [])

  /** Put one of today's decisions in focus, opened: the item as it was
   *  decided, with Undo, and Esc or the link above it back to the done
   *  list. A and R pass it by, as it is no longer open; S and D still open
   *  its link and its card. */
  const showDecided = useCallback((id: string) => {
    setSelectedId(id)
    setShowDone(true)
    setDoneOpen(true)
    setTeamView(false)
    setListingOpenFor(null)
    if (detailRef.current) detailRef.current.scrollTop = 0
  }, [])

  /** Put an item in focus, opening the page it sits under if that is
   *  folded: W/Q and auto-advance walk into folded pages rather than past
   *  them (Bryce, 17 Sept 2026). */
  const reveal = useCallback(
    (item: QueueItem) => {
      const foldKey = ordered.foldOf.get(item.id)
      if (foldKey && foldedPages[foldKey]) foldPage(foldKey, false)
      select(item.id)
    },
    [ordered.foldOf, foldedPages, foldPage, select]
  )

  // After a jump to a finished Fable reply: the reply jumped to (`at`) and
  // the item list order would have given instead (`next`), where the walk
  // picks up again once the replies are read.
  const resumeRef = useRef<{ at: string; next: string | null } | null>(null)

  /** Where moving on from `fromId` goes (Tab, the down arrow and
   *  auto-advance). A listing Fable has finished replying on in your own
   *  chat, not read yet, comes first, the one waiting longest of them
   *  (Bryce, 13 Oct 2026: "when fable has finished replying, when I go to
   *  the next listing it should move to the one that has finished
   *  replying"). With none left, the walk carries on from
   *  where it was. `inOrder` is the item list order gives; `free` passes
   *  over items that can't be gone to. A reply Fable is still writing
   *  waits its turn. */
  const fableFirst = useCallback(
    (
      fromId: string | null,
      inOrder: QueueItem | undefined,
      free: (x: QueueItem) => boolean
    ) => {
      const ok = (x: QueueItem) => x.id !== fromId && free(x)
      const ready = ownReplyFirst(
        ordered.walk,
        chatOn ? chatRows : {},
        chatSeen ?? {},
        x => fableMarks[x.id] === 'new' && ok(x)
      )
      const resume =
        resumeRef.current && resumeRef.current.at === fromId
          ? resumeRef.current
          : null
      if (ready) {
        resumeRef.current = {
          at: ready.id,
          next: resume ? resume.next : (inOrder?.id ?? null),
        }
        return ready
      }
      resumeRef.current = null
      const back = resume && ordered.walk.find(x => x.id === resume.next)
      return back && ok(back) ? back : inOrder
    },
    [ordered.walk, fableMarks, chatOn, chatRows, chatSeen]
  )

  // Tab from what the team did goes through that list instead (set below,
  // where a line of it is opened).
  const teamStepRef = useRef<((delta: number) => void) | null>(null)

  const move = useCallback(
    (delta: number) => {
      if (teamStepRef.current) {
        teamStepRef.current(delta)
        return
      }
      const walk = ordered.walk
      if (walk.length === 0) return
      const i = walk.findIndex(x => x.id === selectedId)
      const step = walk[Math.min(walk.length - 1, Math.max(0, i + delta))]
      const next = delta > 0 ? fableFirst(selectedId, step, () => true) : step
      if (next) reveal(next)
    },
    [ordered.walk, selectedId, reveal, fableFirst]
  )

  /** Leave the search. The item in focus stays in focus, shown among its
   *  own kind with its page open, so a search can be used to jump to one
   *  item and carry on from there. */
  const clearSearch = useCallback(() => {
    setQuery('')
    const before = beforeSearchRef.current
    beforeSearchRef.current = null
    // A listing opened from what the team did goes back to that list.
    if (showDone && teamView) {
      setListingOpenFor(null)
      return
    }
    // A waiting match in focus stays in focus. With none picked – the
    // search found nothing waiting, or was showing a listing by its id –
    // the item open before the search is, if it is still waiting.
    const stay =
      selected && isOpen(selected) && !listingShown
        ? selected
        : !selected || listingShown
          ? ((items ?? []).find(i => i.id === before && isOpen(i)) ?? null)
          : null
    if (!stay) return
    if (kindOf(stay) !== kind) setKind(kindOf(stay))
    unfoldFor(stay)
    select(stay.id)
  }, [
    selected,
    items,
    listingShown,
    kind,
    unfoldFor,
    select,
    showDone,
    teamView,
  ])

  // After an accept: have the Mac agent save the reply draft in Gmail now,
  // and tell the toast and the row how it went. If the agent is not
  // reachable the worker does it within five minutes.
  const saveReply = useCallback(
    async (item: QueueItem) => {
      const res: AgentResult = agent
        ? await callAgent(agent, '/act', { id: item.id, action: 'gmail_draft' })
        : {
            ok: false,
            offline: true,
            replyStatus: null,
            detail: '',
            chat: false,
          }
      if (agent) setAgentOnline(!res.offline)
      const sub = res.ok
        ? savedLine(res.detail) || 'Draft saved in Gmail'
        : res.offline
          ? agent || chatKindNow === 'mac'
            ? OFFLINE_SUB
            : WORKER_SUB
          : `Reply draft failed: ${res.detail}`
      const already = res.alreadyReplied
      if (already) {
        setItems(prev =>
          prev
            ? prev.map(i =>
                i.id === item.id ? { ...i, alreadyReplied: already } : i
              )
            : prev
        )
      }
      if (res.replyStatus) {
        const status = res.replyStatus
        setItems(prev =>
          prev
            ? prev.map(i =>
                i.id === item.id
                  ? {
                      ...i,
                      replyStatus: status,
                      replyBox: boxSaid(res.detail, i.replyBox),
                      error: res.ok ? null : res.detail,
                    }
                  : i
              )
            : prev
        )
      }
      setToast(prev =>
        prev && prev.item.id === item.id ? { ...prev, sub } : prev
      )
    },
    [agent, chatKindNow]
  )

  // After a reject: the Mac agent has Fable write the reply from the reason
  // and saves it in Gmail as a draft; the toast and the row say how it
  // went. If the agent is not reachable the worker does it within minutes.
  const saveRejectReply = useCallback(
    async (item: QueueItem) => {
      const res: AgentResult = agent
        ? await callAgent(
            agent,
            '/act',
            { id: item.id, action: 'reject_draft' },
            REJECT_REPLY_TIMEOUT_MS
          )
        : {
            ok: false,
            offline: true,
            replyStatus: null,
            detail: '',
            chat: false,
          }
      if (agent) setAgentOnline(!res.offline)
      const discord = item.source === 'Discord'
      const sub = res.ok
        ? savedLine(res.detail) ||
          (discord
            ? 'Reply ready · copy it and send it yourself on Discord'
            : 'Reply draft saved in Gmail')
        : res.offline
          ? agent || chatKindNow === 'mac'
            ? `Mac agent not reachable · the Mac writes the reply within five minutes`
            : WORKER_REJECT_SUB
          : `${discord ? 'Reply' : 'Reply draft'} failed: ${res.detail}`
      const already = res.alreadyReplied ?? null
      const box = boxSaid(res.detail, item.rejectReply?.box ?? 'bryce')
      const reply: RejectReply | null =
        res.offline || already
          ? null
          : res.ok
            ? {
                text: res.rejectText ?? null,
                state: discord ? 'ready' : 'saved',
                error: null,
                box,
              }
            : { text: null, state: 'failed', error: res.detail, box }
      // What the row learns: the reply as it went, or (no draft) the day he
      // had already replied by hand.
      const patch: Partial<QueueItem> | null = reply
        ? { rejectReply: reply }
        : already
          ? { alreadyReplied: already }
          : null
      if (patch) {
        setItems(prev =>
          prev
            ? prev.map(i =>
                i.id === item.id && i.status === 'Rejected'
                  ? { ...i, ...patch }
                  : i
              )
            : prev
        )
      }
      // The toast's item too, so a Discord decline gets its Copy button.
      setToast(prev =>
        prev && prev.item.id === item.id
          ? {
              ...prev,
              sub,
              item: patch ? { ...prev.item, ...patch } : prev.item,
            }
          : prev
      )
    },
    [agent, chatKindNow]
  )

  // "Update flag" from the chat (queue-flag.ts): the new verdict, reasons
  // and reject buttons go onto the row, and the item on the page becomes
  // the row as written. The page's edits and reply draft stay as they are.
  const updateFlag = useCallback(
    async (
      item: QueueItem,
      body: { flag: FlagUpdate } | { undo: true }
    ): Promise<string | null> => {
      if (!canEdit) return 'View only: the flag stays as it is.'
      try {
        const res = await fetch(API, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.id, action: 'flag', ...body }),
        })
        const data = (await res.json()) as { item?: QueueItem; error?: string }
        if (!res.ok || !data.item) return data.error ?? `HTTP ${res.status}`
        // A read of the list that began before this landed is stale now.
        loadSeq.current++
        const updated = { ...data.item, logo: data.item.logo ?? item.logo }
        // A new list of field changes makes the card built before it stale.
        forgetCard(updated)
        setItems(prev =>
          prev ? prev.map(i => (i.id === updated.id ? updated : i)) : prev
        )
        return null
      } catch {
        return 'No answer from the site; the flag is as it was.'
      }
    },
    [canEdit]
  )

  /** "Waiting on them" on or off (waitItem, queue-asked.ts). On takes the
   *  item out of the list, so the page moves on to the next one as W does;
   *  Stop waiting leaves it open where it is. A failure shows on the item. */
  const setWaiting = useCallback(
    async (item: QueueItem, on: boolean) => {
      if (!canEdit || !isOpen(item)) return
      let next: QueueItem | undefined
      if (on && selectedIdRef.current === item.id) {
        const walk = ordered.walk
        const i = walk.findIndex(x => x.id === item.id)
        const free = (x: QueueItem) =>
          x.id !== item.id && !pendingRef.current[x.id]
        next = fableFirst(
          item.id,
          walk.slice(i + 1).find(free) ??
            walk.slice(0, Math.max(0, i)).reverse().find(free),
          free
        )
      }
      setDraft(item.id, { busy: true, error: null })
      try {
        const res = await fetch(API, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.id, action: 'wait', on }),
        })
        const data = (await res.json()) as { item?: QueueItem; error?: string }
        if (!res.ok || !data.item) {
          setDraft(item.id, {
            busy: false,
            error: `${on ? 'Waiting on them' : 'Stop waiting'} failed · ${data.error ?? `HTTP ${res.status}`}`,
          })
          return
        }
        // A read of the list that began before this landed is stale now.
        loadSeq.current++
        const updated = {
          ...data.item,
          logo: data.item.logo ?? item.logo,
          url: data.item.url ?? item.url,
        }
        setItems(prev =>
          prev ? prev.map(i => (i.id === updated.id ? updated : i)) : prev
        )
        setDraft(item.id, { busy: false })
        if (next && selectedIdRef.current === item.id) reveal(next)
      } catch {
        setDraft(item.id, {
          busy: false,
          error: `${on ? 'Waiting on them' : 'Stop waiting'} failed · no answer from the site`,
        })
      }
    },
    [canEdit, ordered.walk, fableFirst, reveal, setDraft]
  )

  /** The row again after the chat moved it into or out of Waiting on them
   *  (its ```waiting or ```answer block, written on the Mac). It stays
   *  open: he is talking to Fable about it. */
  const refreshRow = useCallback(async (item: QueueItem) => {
    try {
      const r = await fetch(`${API}?id=${encodeURIComponent(item.id)}`, {
        cache: 'no-store',
      })
      const data = (await r.json()) as { item?: QueueItem }
      if (!r.ok || !data.item) return
      loadSeq.current++
      const fresh = {
        ...data.item,
        logo: data.item.logo ?? item.logo,
        url: data.item.url ?? item.url,
      }
      setItems(prev =>
        prev ? prev.map(i => (i.id === fresh.id ? fresh : i)) : prev
      )
      remakeRef.current([fresh])
    } catch {
      // the next refresh of the list has it
    }
  }, [])

  // A chat reply on an item has ended: the chat may have changed what the
  // item is about (its record, its proposed changes, its flag), so the row
  // and the record are read again, and what is decided next is decided on
  // what the reply left. The note that said decisions were waiting goes.
  const heldBefore = useRef(held)
  useEffect(() => {
    const ended = repliesEnded(heldBefore.current, held)
    heldBefore.current = held
    for (const id of ended) {
      const item = itemsRef.current?.find(i => i.id === id)
      if (!item) continue
      staleLive(id)
      forgetCard(item)
      void refreshRow(item)
    }
  }, [held, staleLive, refreshRow])

  /** "Bryce checks first" (queue-suggest.ts): a decision pressed by someone
   *  whose decisions are suggestions. Its own path, not act's: nothing a
   *  real decision sets off follows it (no reply or decline draft, no rule
   *  pop-up, no form email marked read, no Discord reply copied, no
   *  fireworks). The edits and reply draft as the page has them go with
   *  it, the item moves to With Bryce, and the page moves on. */
  const suggestDecision = useCallback(
    async (
      item: QueueItem,
      did: Decision,
      extra: Record<string, unknown>,
      // One that waited for Fable's reply (ActOpts): what was shown and the
      // draft as it was then, and it lands quietly.
      pin?: { shown: string | null; draft?: Draft }
    ) => {
      if (!isTeammateMode(mode) || !isOpen(item)) return
      // An edit still waiting to be saved goes with the suggestion instead:
      // a save landing after it would be refused.
      clearTimeout(saveTimers.current[item.id])
      delete touchedKeys.current[item.id]
      const d =
        pin?.draft ??
        draftsRef.current[item.id] ??
        draftOfRow(itemsRef.current, item.id)
      const internal = d.keepInternal ?? item.rulePublicChoice === 'internal'
      const word = suggestWord(did as SuggestDid, item.type, weeksIn(extra))
      setDraft(item.id, { busy: true, error: null })
      const working: Toast = {
        item,
        no: did === 'reject' || did === 'delete',
        later: did === 'later',
        suggested: true,
        state: 'working',
        text: `Suggesting ${word.toLowerCase()}…`,
      }
      setToast(prev => (pin && prev?.item.id !== item.id ? prev : working))
      const walk = ordered.walk
      const i = walk.findIndex(x => x.id === item.id)
      const free = (x: QueueItem) =>
        x.id !== item.id && !pendingRef.current[x.id]
      const next =
        selectedIdRef.current === item.id && !pin
          ? fableFirst(
              item.id,
              walk.slice(i + 1).find(free) ??
                walk.slice(0, Math.max(0, i)).reverse().find(free),
              free
            )
          : undefined
      const shown = pin
        ? pin.shown
        : shownFor(itemsRef.current, liveRef.current, item, did)
      let status = 0
      try {
        await turnsDone(item.id)
        const res = await fetch(API, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: item.id,
            action: 'suggest',
            did,
            // The draft as the row keeps it; Publish sends its own, as Accept
            // would write them.
            edits: withLeftOut(d.edits, d.leftOut),
            ...(d.reply !== null ? { replyDraft: d.reply } : {}),
            ...(did === 'accept' && item.type === 'Rule' && item.rulePublic
              ? {
                  public: internal ? 'internal' : 'apply',
                  publicSeen: item.rulePublic.wording,
                }
              : {}),
            reason: d.note,
            // A reject has a reason of its own; the note goes beside it.
            ...(did === 'reject' ? { note: d.note } : {}),
            ...extra,
            // What this page showed: a change's changes, a rule's edits,
            // or the record of an addition it would publish
            // (queue-shown.ts).
            ...(shown ? { shown } : {}),
          }),
        })
        status = res.status
        const data = (await res.json()) as { item?: QueueItem; error?: string }
        if (!res.ok || !data.item) {
          throw new Error(data.error ?? `HTTP ${res.status}`)
        }
        loadSeq.current++
        const updated = { ...data.item, logo: data.item.logo ?? item.logo }
        forgetCard(updated)
        setItems(prev =>
          prev ? prev.map(x => (x.id === updated.id ? updated : x)) : prev
        )
        // The note and the tick went with it.
        keepWords(decisionNoteKey(item.id), '')
        keepWords(checkKey(item.id), '')
        setDrafts(prev => {
          const rest = { ...prev }
          delete rest[item.id]
          return rest
        })
        setToast(prev =>
          prev && prev.item.id === item.id
            ? {
                item: updated,
                no: did === 'reject' || did === 'delete',
                later: did === 'later',
                suggested: true,
                state: 'done',
                text: `Suggested ${word}`,
                sub: `Waiting for ${CHECKER_NAME}`,
              }
            : prev
        )
        if (next && selectedIdRef.current === item.id) reveal(next)
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e)
        // Refused for a reason a retry can't change (it is decided, or
        // changed since): the list is read again.
        const stale = status === 403 || status === 409 || status === 412
        // 412: updated in the moments before the press, as in act.
        const moved = status === 412
        setDraft(item.id, {
          busy: false,
          error: moved ? `Not suggested: ${message}` : message,
          held: moved,
        })
        // 412: the record too, with the table's field list read anew.
        if (status === 412) {
          freshTargets.current.add(item.id)
          forgetLive(item.id)
        }
        if (stale) await load()
        setToast({
          item,
          no: false,
          suggested: true,
          state: 'failed',
          text: moved
            ? `Not suggested · ${message}`
            : `${suggestLabel('suggest', word)} failed · ${message}`,
          sub: 'Nothing was suggested',
          retry: stale ? undefined : { action: did, extra },
        })
      }
    },
    [mode, setDraft, ordered.walk, fableFirst, reveal, load, forgetLive]
  )

  /** Take back or dismiss a suggestion or question, ask one, answer one,
   *  or send one back (queue-suggest.ts). Resolves to an error to show, or
   *  null. */
  const forBryceAct = useCallback(
    async (
      item: QueueItem,
      action: ForBryceAction,
      extra: Record<string, unknown> = {}
    ): Promise<string | null> => {
      if (!canEdit) return 'View only: nothing changed.'
      try {
        await turnsDone(item.id)
        const res = await fetch(API, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.id, action, ...extra }),
        })
        const data = (await res.json()) as { item?: QueueItem; error?: string }
        if (!res.ok || !data.item) {
          if (res.status === 409 || res.status === 403) {
            void refreshRow(item)
          }
          return data.error ?? `HTTP ${res.status}`
        }
        loadSeq.current++
        const updated = { ...data.item, logo: data.item.logo ?? item.logo }
        setItems(prev =>
          prev ? prev.map(x => (x.id === updated.id ? updated : x)) : prev
        )
        // Their own suggestion taken back: the item starts again from the
        // edits on its row. A suggestion dismissed: the draft made on it is
        // made again from the row.
        if (action === 'withdraw' && modeOn(item) === 'suggest') {
          // Taken back by someone who decides the rest themselves: still
          // one they wanted checked, until they untick it.
          if (openSuggestion(item.forBryce) && canTickCheck(updated, mode)) {
            keepWords(checkKey(item.id), tickToKeep(true))
          }
          setDrafts(prev => {
            const rest = { ...prev }
            delete rest[item.id]
            return rest
          })
        } else {
          remakeRef.current([updated])
        }
        return null
      } catch {
        return 'No answer from the site; nothing changed.'
      }
    },
    [canEdit, mode, modeOn, refreshRow]
  )

  /** An answer typed on a question's card and not sent, on its way out
   *  ahead of the decision that settles the question. Until 30 Dec 2026 it
   *  stayed in the box, in the decider's own browser, and nobody was told:
   *  the decision closed the question with no word on it (Bryce's note on
   *  AISafetyEvents.com, which Rob looked for and could not find). Resolves
   *  to why the decision can't go, or null once there is nothing unsent. */
  const sendTypedAnswer = useCallback(
    async (item: QueueItem): Promise<string | null> => {
      const fb = item.forBryce
      if (fb?.kind !== 'ask' || !isWaiting(fb)) return null
      // A teammate deciding an item they asked about has no answer to give,
      // and the site takes one only from someone with full edit.
      if (isTeammateMode(mode)) return null
      const key = boxKey(item.id)
      const words = keptWords(key)
      if (!words.trim()) return null
      let error: string | null
      try {
        const pictures = await pastedPayload(key)
        error = await forBryceAct(item, 'answer', {
          answer: words,
          ...pictures,
        })
      } catch (e) {
        console.warn('[admin-queue] screenshots not read', e)
        error = 'A screenshot could not be read. Remove it and paste it again.'
      }
      if (error) {
        return `Your answer to ${firstName(fb.by)} did not go, so nothing was decided. ${error}`
      }
      // Something else written meanwhile stays in the box.
      if (keptWords(key) === words) {
        keepWords(key, '')
        dropPasted(key)
      }
      return null
    },
    [forBryceAct, mode]
  )

  /** Send someone else's suggestion back to them, with the note in the
   *  card's "A note for Rob" box, instead of deciding it (queue-suggest.ts,
   *  SentBack; Bryce, 11 Dec 2026). With no note the box asks for one.
   *  Once it lands the page moves on, as after a decision: the item waits
   *  folded under "With Rob" until it comes back. */
  const sendBack = useCallback(
    async (item: QueueItem, note: string) => {
      const s = openSuggestion(item.forBryce)
      if (!s) return
      if (!note.trim()) {
        setNoteTick(n => n + 1)
        return
      }
      const who = firstName(s.by)
      setDraft(item.id, { busy: true, error: null })
      const error = await forBryceAct(item, 'sendBack', {
        note,
        suggested: s.at,
      })
      if (error) {
        setDraft(item.id, { busy: false, error })
        return
      }
      setDraft(item.id, { busy: false, note: '' })
      setToast({
        item,
        no: false,
        sentBack: true,
        state: 'done',
        text: `Sent back to ${who}`,
      })
      const walk = ordered.walk
      const i = walk.findIndex(x => x.id === item.id)
      const free = (x: QueueItem) =>
        x.id !== item.id && !pendingRef.current[x.id]
      const next = fableFirst(
        item.id,
        walk.slice(i + 1).find(free) ??
          walk.slice(0, Math.max(0, i)).reverse().find(free),
        free
      )
      if (next) reveal(next)
    },
    [forBryceAct, setDraft, ordered.walk, fableFirst, reveal]
  )

  /** An answer or a note that did not go, once its item is no longer on
   *  show: the card's own error line is not there to say so. What was
   *  written waits in the box (keptWords.ts), behind the toast's Open. */
  const sayNotSent = useCallback(
    (item: QueueItem, what: string, error: string) => {
      if (selectedIdRef.current === item.id) return
      setToast({
        item,
        no: false,
        state: 'failed',
        text: `${what} · ${error}`,
        sub: 'What you wrote is still in its box',
      })
    },
    []
  )

  /** Hand an item nobody has suggested on to a teammate with a note, from
   *  the card's note box (Note for Rob, Z; queue-suggest.ts, handedNote;
   *  Bryce, 14 Dec 2026). Once it lands the page moves on, as after a send
   *  back: the item waits folded under "With Rob" until they suggest. One
   *  moved away from meanwhile pulls nobody anywhere. Kept here instead
   *  (`keep`), the note goes on the item and the page stays on it. */
  const noteFor = useCallback(
    async (
      item: QueueItem,
      extra: Record<string, unknown>
    ): Promise<string | null> => {
      const to = typeof extra.to === 'string' ? extra.to : ''
      const error = await forBryceAct(item, 'note', extra)
      if (error) {
        sayNotSent(
          item,
          extra.keep === true
            ? 'Note not saved'
            : `Note for ${firstName(to)} not sent`,
          error
        )
        return error
      }
      // Kept here: the item stays, with the note on it.
      if (extra.keep === true) return null
      setToast({
        item,
        no: false,
        sentBack: true,
        noted: true,
        state: 'done',
        text: `Sent to ${firstName(to)}`,
      })
      if (selectedIdRef.current !== item.id) return null
      const walk = ordered.walk
      const i = walk.findIndex(x => x.id === item.id)
      const free = (x: QueueItem) =>
        x.id !== item.id && !pendingRef.current[x.id]
      const next = fableFirst(
        item.id,
        walk.slice(i + 1).find(free) ??
          walk.slice(0, Math.max(0, i)).reverse().find(free),
        free
      )
      if (next) reveal(next)
      return null
    },
    [forBryceAct, sayNotSent, ordered.walk, fableFirst, reveal]
  )

  /** Answer a teammate's question from its card. Once the answer lands the
   *  page moves on, as after a decision (Bryce, 11 Dec 2026: "When I
   *  answer, it should automatically go to the next listing for me to look
   *  at"), and a toast says it went, with Open to go back. The item stays
   *  in the list under its own page, still to decide. One he moved away
   *  from while the answer was on its way does not pull him anywhere. */
  const answerQuestion = useCallback(
    async (
      item: QueueItem,
      extra: Record<string, unknown>
    ): Promise<string | null> => {
      const who = firstName(item.forBryce?.by)
      const error = await forBryceAct(item, 'answer', extra)
      if (error) {
        sayNotSent(item, `Answer to ${who} not sent`, error)
        return error
      }
      setToast({
        item,
        no: false,
        answered: true,
        state: 'done',
        text: `Answered ${who}`,
      })
      if (selectedIdRef.current !== item.id) return null
      const walk = ordered.walk
      const i = walk.findIndex(x => x.id === item.id)
      const free = (x: QueueItem) =>
        x.id !== item.id && !pendingRef.current[x.id]
      const next = fableFirst(
        item.id,
        walk.slice(i + 1).find(free) ??
          walk.slice(0, Math.max(0, i)).reverse().find(free),
        free
      )
      if (next) reveal(next)
      return null
    },
    [forBryceAct, sayNotSent, ordered.walk, fableFirst, reveal]
  )

  // The rule's public wording as he retyped it, on its way to the row: Apply
  // waits for it, so the words that go public are the ones on the card.
  const publicSaves = useRef<Record<string, Promise<QueueItem | null>>>({})

  /** His own words for a rule's sentence on the public listing policy,
   *  saved on the row as the box closes (savePublicWording). Refused words
   *  stay in the open box with the reason under it; words that met a newer
   *  wording (the chat rewrote it) stay too, and the card reads the row
   *  again so he sees what changed before he saves them over it. */
  const savePublic = useCallback(
    (item: QueueItem, text: string) => {
      const pub = item.rulePublic
      if (!canEdit || !pub || pub.text === null) return
      if (text === pub.text) {
        setDraft(item.id, {
          editingPublic: false,
          publicText: null,
          publicError: null,
        })
        return
      }
      setDraft(item.id, {
        editingPublic: false,
        publicText: text,
        publicError: null,
      })
      const refused = (why: string) =>
        setDraft(item.id, { editingPublic: true, publicError: why })
      const send = async (): Promise<QueueItem | null> => {
        try {
          const res = await fetch(API, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: item.id,
              action: 'public',
              text,
              seen: pub.wording,
            }),
          })
          const data = (await res.json()) as {
            item?: QueueItem
            error?: string
          }
          if (!res.ok || !data.item) {
            refused(data.error ?? `HTTP ${res.status}`)
            if (res.status === 412 || res.status === 409) {
              await refreshRow(item)
            }
            return null
          }
          // A read of the list that began before this landed is stale now.
          loadSeq.current++
          const updated = {
            ...data.item,
            logo: data.item.logo ?? item.logo,
            url: data.item.url ?? item.url,
          }
          setItems(prev =>
            prev ? prev.map(i => (i.id === updated.id ? updated : i)) : prev
          )
          setDraft(item.id, { publicText: null, publicError: null })
          return updated
        } catch {
          refused('No answer from the site; the public wording is as it was.')
          return null
        }
      }
      const run = send().finally(() => {
        if (publicSaves.current[item.id] === run) {
          delete publicSaves.current[item.id]
        }
      })
      publicSaves.current[item.id] = run
    },
    [canEdit, setDraft, refreshRow]
  )

  // A rule's wording as he retyped it, on its way to the row: Apply waits
  // for it, so the words that go in are the ones on the card.
  const ruleSaves = useRef<Record<string, Promise<QueueItem | null>>>({})

  /** His own words for what one of a rule's edits puts in its file, saved
   *  on the row as the box closes (saveRuleWording). Refused words stay in
   *  the open box with the reason under it; words that met a newer wording
   *  (the chat rewrote it) stay too, and the card reads the row again so he
   *  sees what changed before he saves them over it. */
  const saveRule = useCallback(
    (item: QueueItem, index: number, text: string) => {
      const edit = item.ruleEdits?.[index]
      const seen = edit ? editBoxText(edit) : null
      if (!canEdit || seen === null) return
      if (text === seen) {
        setDraft(item.id, {
          editingRule: null,
          ruleText: null,
          ruleError: null,
        })
        return
      }
      setDraft(item.id, {
        editingRule: null,
        ruleText: { index, text },
        ruleError: null,
      })
      const refused = (why: string) =>
        setDraft(item.id, { editingRule: index, ruleError: why })
      const send = async (): Promise<QueueItem | null> => {
        try {
          const res = await fetch(API, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: item.id,
              action: 'wording',
              index,
              text,
              seen,
            }),
          })
          const data = (await res.json()) as {
            item?: QueueItem
            error?: string
          }
          if (!res.ok || !data.item) {
            refused(data.error ?? `HTTP ${res.status}`)
            if (res.status === 412 || res.status === 409) {
              await refreshRow(item)
            }
            return null
          }
          // A read of the list that began before this landed is stale now.
          loadSeq.current++
          const updated = {
            ...data.item,
            logo: data.item.logo ?? item.logo,
            url: data.item.url ?? item.url,
          }
          setItems(prev =>
            prev ? prev.map(i => (i.id === updated.id ? updated : i)) : prev
          )
          setDraft(item.id, { ruleText: null, ruleError: null })
          return updated
        } catch {
          refused('No answer from the site; the wording is as it was.')
          return null
        }
      }
      const run = send().finally(() => {
        if (ruleSaves.current[item.id] === run) {
          delete ruleSaves.current[item.id]
        }
      })
      ruleSaves.current[item.id] = run
    },
    [canEdit, setDraft, refreshRow]
  )

  /** A found listing written to from elsewhere on the page: it is read
   *  again when next opened. */
  const forgetListing = useCallback((record: string) => {
    listingAskedRef.current.delete(record)
    setListings(prev => {
      if (!(record in prev)) return prev
      const next = { ...prev }
      delete next[record]
      return next
    })
  }, [])

  /** A field fixed on an addition already published, from Done today: it
   *  goes straight onto the live listing (fixItem). Resolves to an error to
   *  show, or null. */
  const sendFix = useCallback(
    async (
      item: QueueItem,
      edits: Record<string, unknown>
    ): Promise<string | null> => {
      try {
        const res = await fetch(API, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.id, action: 'fix', edits }),
        })
        const data = (await res.json()) as { item?: QueueItem; error?: string }
        if (!res.ok || !data.item) return data.error ?? `HTTP ${res.status}`
        loadSeq.current++
        const updated = { ...data.item, logo: data.item.logo ?? item.logo }
        for (const [k, v] of Object.entries(edits)) setLiveField(item.id, k, v)
        forgetCard(updated)
        if (item.targetRecord) forgetListing(item.targetRecord)
        setItems(prev =>
          prev ? prev.map(i => (i.id === updated.id ? updated : i)) : prev
        )
        return null
      } catch {
        return 'No answer from the site; the listing is as it was.'
      }
    },
    [setLiveField, forgetListing]
  )
  // An item's fixes go one at a time: a logo dragged twice on the map ends
  // up where it was dropped last.
  const fixSaves = useRef<Record<string, Promise<unknown>>>({})
  const fixFields = useCallback(
    (
      item: QueueItem,
      edits: Record<string, unknown>
    ): Promise<string | null> => {
      if (!canEdit) {
        return Promise.resolve('View only: the listing stays as it is.')
      }
      const send = () => sendFix(item, edits)
      const run = (fixSaves.current[item.id] ?? Promise.resolve()).then(send)
      fixSaves.current[item.id] = run
      return run
    },
    [canEdit, sendFix]
  )

  /** Another listing was moved on an item's map strip: what the page holds
   *  of it has the old place. */
  const movedOnMap = useCallback(
    (record: string) => {
      forgetListing(record)
      for (const i of itemsRef.current ?? []) {
        if (i.targetRecord === record) forgetLive(i.id)
      }
    },
    [forgetListing, forgetLive]
  )

  /** A found listing was written to: its card, its page's order and the
   *  record of any Queue item about it are read again. */
  const listingWritten = useCallback(
    ({ table, record }: FoundListing) => {
      forgetPreviews(table, record)
      forgetOrder(table)
      if (hasPins(table)) forgetPins()
      for (const i of itemsRef.current ?? []) {
        if (i.targetRecord === record) forgetLive(i.id)
      }
    },
    [forgetLive]
  )

  /** A picture dropped on a found listing, which the upload has written. */
  const showPicture = useCallback(
    (listing: FoundListing, field: string, urls: string[]) => {
      noteMapLogo(listing.record, field, urls)
      noteFaces({ [listing.record]: recordFace({ [field]: urls }) })
      setListings(prev => {
        const cur = prev[listing.record]
        if (!cur || cur === 'failed') return prev
        const fields = { ...cur.fields, [field]: urls }
        return { ...prev, [listing.record]: { ...cur, fields } }
      })
      listingWritten(listing)
    },
    [listingWritten, noteFaces]
  )

  /** A found listing as it is after an edit to it, wherever the page shows
   *  it: the pane, its row in the search, and the Queue item (`row`) that
   *  published it. */
  const showListing = useCallback(
    (listing: FoundListing, row: QueueItem | null) => {
      const { record, name, state } = listing
      noteFaces({ [record]: { ...recordFace(listing.fields), name } })
      setListings(prev =>
        prev[record] ? { ...prev, [record]: listing } : prev
      )
      setListingFinds(prev => {
        const next: typeof prev = {}
        for (const [key, found] of Object.entries(prev)) {
          next[key] =
            found === 'failed'
              ? found
              : {
                  ...found,
                  listings: found.listings.map(m =>
                    m.record === record ? { ...m, name, state } : m
                  ),
                }
        }
        return next
      })
      listingWritten(listing)
      if (!row) return
      loadSeq.current++
      const swap = (prev: QueueItem[] | null) =>
        prev
          ? prev.map(i =>
              i.id === row.id ? { ...row, logo: row.logo ?? i.logo } : i
            )
          : prev
      setItems(swap)
      setEarlier(swap)
    },
    [listingWritten, noteFaces]
  )

  /** Keeps what was typed on a listing and did not reach it. */
  const keepUnsaved = useCallback(
    (record: string, change: (was: UnsavedListing | null) => UnsavedListing) =>
      setListingUnsaved(prev => {
        const { [record]: was, ...others } = prev
        const now = change(was ?? null)
        return Object.keys(now.edits).length > 0
          ? { ...others, [record]: now }
          : others
      }),
    []
  )

  /** Fields edited on a listing the search found: straight onto it
   *  (editListing in queue.ts). One that could not be saved stays on the
   *  page as typed, with why, unless the same field has been changed again
   *  since. Resolves to why it was not saved, or null. */
  const saveListing = useCallback(
    (
      listing: FoundListing,
      texts: Record<string, string>,
      edits: Record<string, unknown>
    ): Promise<string | null> => {
      const { record } = listing
      let failed: string | null = null
      const without = (was: UnsavedListing | null): UnsavedListing => ({
        error: was?.error ?? '',
        edits: Object.fromEntries(
          Object.entries(was?.edits ?? {}).filter(([k]) => !(k in texts))
        ),
      })
      keepUnsaved(record, without)
      const turn = fieldSaves.ask(record, Object.keys(texts))
      const missed = (error: string) => {
        failed = error
        const kept = Object.entries(texts).filter(([k]) =>
          fieldSaves.isNewest(turn, k)
        )
        if (kept.length === 0) return
        keepUnsaved(record, was => ({
          error,
          edits: { ...was?.edits, ...Object.fromEntries(kept) },
        }))
      }
      const send = async (): Promise<void> => {
        let error: string
        const held = fieldSaves.held(turn)
        if (held) return missed(held)
        try {
          const res = await fetch(`${API}/listing`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              record,
              edits,
              seen: Object.fromEntries(
                Object.keys(edits).map(k => [
                  k,
                  fieldSaves.seen(turn, k, listing.fields[k]),
                ])
              ),
            }),
          })
          const data = (await res.json()) as {
            listing?: FoundListing
            item?: QueueItem | null
            error?: string
          }
          if (data.listing) {
            rememberAttachments(data.listing.attachments)
            showListing(data.listing, data.item ?? null)
          }
          if (res.ok && data.listing) {
            return fieldSaves.wrote(turn, data.listing.fields)
          }
          error = data.error ?? `HTTP ${res.status}`
          if (res.status === 409) fieldSaves.refuse(turn, error)
        } catch {
          error = 'no answer from the site.'
        }
        missed(error)
      }
      const before = listingSaves.current[record]
      const run = before ? before.then(send) : send()
      listingSaves.current[record] = run
      return run.then(() => {
        if (listingSaves.current[record] === run) {
          delete listingSaves.current[record]
        }
        return failed
      })
    },
    [fieldSaves, keepUnsaved, showListing]
  )

  /** After Reopen marked the row: the Mac's agent brings it back now (the
   *  worker within five minutes when the agent is not there or is an older
   *  one), and the page reads the row until it is open again or the Mac
   *  says why it could not (queue-reopen.ts). */
  const followReopen = useCallback(
    async (item: QueueItem) => {
      const res: AgentResult | null = agent
        ? await callAgent(
            agent,
            '/act',
            { id: item.id, action: 'reopen' },
            REOPEN_TIMEOUT_MS
          )
        : null
      // The agent did it (or tried): one read settles it. Otherwise the
      // worker's next pass does, so the page looks again for a while.
      const direct = Boolean(
        res && !res.offline && res.detail !== 'unknown action'
      )
      if (!direct) {
        setToast(prev =>
          prev?.item.id === item.id && prev.reopen
            ? { ...prev, sub: 'The Mac brings it back within five minutes' }
            : prev
        )
      }
      const until = Date.now() + (direct ? 20000 : REOPEN_POLL_FOR_MS)
      let now: QueueItem | null = null
      for (;;) {
        try {
          const r = await fetch(`${API}?id=${encodeURIComponent(item.id)}`, {
            cache: 'no-store',
          })
          const data = (await r.json()) as { item?: QueueItem }
          if (r.ok && data.item) now = data.item
        } catch {
          // asked again below
        }
        if (now && (!now.reopening || now.reopening.error)) break
        if (Date.now() > until) break
        await new Promise(done =>
          setTimeout(done, direct ? 2000 : REOPEN_POLL_MS)
        )
      }
      if (!now) return
      const back = { ...now, logo: now.logo ?? null }
      loadSeq.current++
      forgetLive(back.id)
      forgetCard(back)
      setItems(prev =>
        prev ? prev.map(i => (i.id === back.id ? back : i)) : prev
      )
      if (isOpen(back)) {
        // A listing now in the list like any other: the next refresh has
        // it, and its picture comes the usual way.
        keptRef.current.delete(back.id)
        askedTargets.delete(back.targetRecord ?? '')
        void loadTargets([back]).then(takeTargets)
        // Still on it: it opens as the open item it is now. Moved on: it
        // waits in the list, and the toast says so.
        if (selectedIdRef.current === back.id) {
          setKind(kindOf(back))
          select(back.id)
        }
        const logo = back.reopened?.logo
        setToast(prev =>
          prev?.item.id === item.id && prev.reopen
            ? {
                item: back,
                no: false,
                reopen: true,
                state: 'done',
                text: 'Back in the queue',
                sub:
                  [
                    back.reopened?.rebuilt
                      ? 'Rebuilt from the saved copy, unpublished'
                      : null,
                    logo === 'wanted' ? 'Fable is finding its logo' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || undefined,
              }
            : prev
        )
      } else if (back.reopening?.error) {
        setToast(prev =>
          prev?.item.id === item.id && prev.reopen
            ? {
                item: back,
                no: false,
                reopen: true,
                state: 'failed',
                text: `Could not bring it back · ${back.reopening?.error}`,
                sub: 'The decision still stands',
                retry: { action: 'reopen', extra: {} },
              }
            : prev
        )
      } else {
        setToast(prev =>
          prev?.item.id === item.id && prev.reopen
            ? {
                item: back,
                no: false,
                reopen: true,
                state: 'done',
                text: back.reopening
                  ? 'Still on its way back'
                  : (back.error ?? 'Not reopened'),
                sub: back.reopening
                  ? 'The Mac finishes it on its next pass'
                  : undefined,
              }
            : prev
        )
      }
    },
    [agent, forgetLive, select, takeTargets]
  )

  /** Open a listing from the search's Listings group in the pane: read in
   *  full by its record id, as a pasted id's listing is. */
  const openMatch = useCallback(
    (m: ListingMatch) => {
      setPicked({ record: m.record, query })
      setListingOpenFor(m.record)
      openPane()
      if (detailRef.current) detailRef.current.scrollTop = 0
    },
    [query, openPane]
  )

  /** An older decision joins the list the page holds. */
  const holdItem = useCallback((item: QueueItem) => {
    keptRef.current.add(item.id)
    setItems(prev =>
      prev && !prev.some(i => i.id === item.id) ? [...prev, item] : prev
    )
  }, [])

  /** Open a decision from the search's Earlier group: into the list the
   *  page holds, and opened as one of today's would be. */
  const openEarlier = useCallback(
    (item: QueueItem) => {
      holdItem(item)
      showDecided(item.id)
      openPane()
    },
    [holdItem, showDecided, openPane]
  )

  /** Open a line of what the team did, which checks it off: a decision as
   *  the search's Earlier group opens one, a listing they edited as its
   *  record id in the search box would, and one they put back in the queue
   *  where it waits. */
  const openTeam = (line: TeamLine) => {
    keepChecked(withChecked(teamChecked, line))
    if ('edit' in line) {
      const { record } = line.edit
      setPicked({ record, query: record })
      setQuery(record)
      setListingOpenFor(record)
      openPane()
    } else if (line.done.did === 'undone') {
      pick(line.item)
    } else if (line.done.did !== 'deleted') {
      openEarlier(line.item)
      setTeamView(true)
    }
  }
  /** The next one he has not checked, below the one that is open. */
  const nextTeam = (): TeamLine | undefined => {
    const at = doneOpen ? teamLines.findIndex(l => l.key === selectedId) : -1
    return teamLines
      .slice(at + 1)
      .find(l => opensAsDecision(l) && !isChecked(teamChecked, l))
  }
  /** Tab: the next to check, Shift+Tab the one above; past either end, back
   *  to the list. */
  teamStepRef.current =
    showDone && teamView && !listingShown
      ? delta => {
          const at = teamLines.findIndex(l => l.key === selectedId)
          const to =
            delta > 0
              ? nextTeam()
              : doneOpen
                ? teamLines.slice(0, Math.max(at, 0)).findLast(opensAsDecision)
                : undefined
          if (to) openTeam(to)
          else setDoneOpen(false)
        }
      : null

  /** The decisions in place of the item, or back to it: today's, or what the
   *  team did. */
  const showDecisions = (team: boolean) => {
    const on = !(showDone && teamView === team)
    setShowDone(on)
    setTeamView(on && team)
    setDoneOpen(false)
    if (on && team) readTeam()
  }

  /** A tap on something to read: in focus, and on a phone in front. `select`
   *  and `showDecided` alone leave a phone on its list (the search cleared, a
   *  decision landing after he went back to the list). */
  const pick = (item: QueueItem) => {
    if (isOpen(item)) select(item.id)
    else showDecided(item.id)
    openPane()
  }

  /** Open another item about the same listing, from a line of its history:
   *  one still waiting as the list opens it, a decision as the search's
   *  Earlier group does. */
  const openRow = useCallback(
    (row: QueueItem) => {
      if (isOpen(row) && itemsRef.current?.some(i => i.id === row.id)) {
        select(row.id)
      } else {
        openEarlier(row)
      }
    },
    [openEarlier, select]
  )

  // Decisions pressed while Fable was still replying on their item
  // (queue-chat-replying.ts): each waits here, with its item marked as on
  // its way, and goes through once the reply has ended, unless the reply
  // changed the item. The page moves on meanwhile.
  const [replyWaits, setReplyWaits] = useState<Record<string, ReplyWait>>({})
  const replyWaitsRef = useRef(replyWaits)
  const putReplyWait = useCallback((id: string, wait: ReplyWait | null) => {
    const next = { ...replyWaitsRef.current }
    if (wait) next[id] = wait
    else delete next[id]
    replyWaitsRef.current = next
    setReplyWaits(next)
  }, [])
  // The chat's last answer on each waiting item (whether a reply is under
  // way there), the marks of how long each has been quiet, and the asks
  // and checks on their way.
  const replyAnswers = useRef<
    Record<string, { underWay: boolean | null; at: number }>
  >({})
  const quietMarks = useRef<QuietMarks>({})
  const replyAsks = useRef<Set<string>>(new Set())
  const replyChecks = useRef<Set<string>>(new Set())

  const waitForReply = useCallback(
    (
      item: QueueItem,
      action: Decision,
      extra: Record<string, unknown>,
      opts: ActOpts
    ) => {
      const d =
        draftsRef.current[item.id] ?? draftOfRow(itemsRef.current, item.id)
      // What the decision goes with, as the page shows it now.
      const shown = shownFor(itemsRef.current, liveRef.current, item, action)
      // An addition is compared on its record as read now, whatever the
      // decision; a change or a rule on its own fingerprint.
      const read = liveRef.current[item.id]
      const seenPrint =
        item.type === 'Add'
          ? read && !read.stale
            ? (read.shown ?? null)
            : null
          : shown
      // The reply draft as it reads now goes with the accept, as act sends
      // it: a reply landing later may rewrite the box.
      const reply = draftsRef.current[item.id]?.reply ?? null
      delete replyAnswers.current[item.id]
      putReplyWait(item.id, {
        item,
        at: Date.now(),
        action,
        extra:
          action === 'accept' && reply !== null && modeOn(item, d) !== 'suggest'
            ? { replyDraft: reply, ...extra }
            : extra,
        inPlace: Boolean(opts.inPlace),
        seen: seenOf(item, seenPrint),
        shown,
        draft: d,
      })
      setDraft(item.id, { busy: true, error: null })
      lastDecidedRef.current = item.id
      decidedAtRef.current = Date.now()
      setUndoable(null)
      setUndoableAll(null)
      pendingRef.current = { ...pendingRef.current, [item.id]: action }
      setPending(pendingRef.current)
      const [goes] = afterReplyWords(item, action, modeOn(item, d), d, extra)
      setToast({
        item,
        no: action === 'reject' || action === 'delete',
        later: action === 'later',
        state: 'working',
        text: `${goes} once Fable’s reply is done`,
        sub: 'If the reply changes this item, it comes back to you instead',
      })
      if (opts.inPlace) return
      const walk = ordered.walk
      const i = walk.findIndex(x => x.id === item.id)
      const free = (x: QueueItem) =>
        x.id !== item.id && !pendingRef.current[x.id]
      const next = fableFirst(
        item.id,
        walk.slice(i + 1).find(free) ??
          walk.slice(0, Math.max(0, i)).reverse().find(free),
        free
      )
      if (next) reveal(next)
    },
    [putReplyWait, modeOn, setDraft, ordered.walk, fableFirst, reveal]
  )

  /** A waiting decision that does not go: Undo pressed, the reply changed
   *  the item, the page could not read it again, or it was decided
   *  somewhere else meanwhile. The item is back in the list as it was. */
  const dropReplyWait = useCallback(
    (id: string, why: 'undo' | 'changed' | 'unread' | 'closed') => {
      const wait = replyWaitsRef.current[id]
      if (!wait) return
      putReplyWait(id, null)
      const rest = { ...pendingRef.current }
      delete rest[id]
      pendingRef.current = rest
      setPending(rest)
      const [, not] = afterReplyWords(
        wait.item,
        wait.action,
        modeOn(wait.item, wait.draft),
        wait.draft
      )
      const note =
        why === 'changed'
          ? `${not}: Fable’s reply changed this item after you decided. Have another look.`
          : why === 'unread'
            ? `${not}: the page couldn’t read this item again after Fable’s reply. Have another look.`
            : null
      setDraft(id, { busy: false, error: note })
      if (why === 'undo') {
        setToast(prev =>
          prev && prev.item.id === id
            ? {
                item: prev.item,
                no: false,
                state: 'done',
                text: 'Back in the queue',
                sub: 'Nothing was decided',
                undone: true,
              }
            : prev
        )
        select(id)
      } else if (why === 'closed') {
        setToast(prev =>
          prev && prev.item.id === id
            ? {
                item: prev.item,
                no: false,
                state: 'failed',
                text: `${not} · it was decided somewhere else meanwhile`,
                sub: 'Moved to Done today',
              }
            : prev
        )
      } else {
        // He thinks it is done: the toast says it is not, whatever it shows.
        setToast({
          item: wait.item,
          no: false,
          state: 'failed',
          text: `${not} · ${why === 'changed' ? 'Fable’s reply changed this item' : 'the item couldn’t be read again'}`,
          sub: 'Still in the list',
        })
      }
    },
    [putReplyWait, modeOn, setDraft, select]
  )

  /** The reply on a waiting decision's item has ended: read the item again
   *  and make the decision if the reply left it as he saw it. */
  const settleReplyWait = useCallback(
    async (id: string) => {
      const wait = replyWaitsRef.current[id]
      if (!wait || replyChecks.current.has(id)) return
      replyChecks.current.add(id)
      try {
        let after: Seen | null = null
        let open = true
        try {
          const res = await fetch(`${API}?id=${encodeURIComponent(id)}`, {
            cache: 'no-store',
          })
          const data = (await res.json()) as { item?: QueueItem }
          if (res.ok && data.item) {
            open = isOpen(data.item)
            let print =
              wait.item.type === 'Add' ? null : (data.item.shown ?? null)
            // An addition's record, read again when there is one to
            // compare with.
            const { targetTable, targetRecord } = wait.item
            if (
              wait.item.type === 'Add' &&
              wait.seen.shown !== null &&
              targetTable &&
              targetRecord
            ) {
              const target = `${targetTable}/${targetRecord}`
              const rec = await fetch(
                `${API}?target=${encodeURIComponent(target)}`,
                { cache: 'no-store' }
              )
              const read = (await rec.json()) as { shown?: string }
              print =
                rec.ok && typeof read.shown === 'string' ? read.shown : null
            }
            after = seenOf(data.item, print)
          }
        } catch (e) {
          // Said on the item: it is not decided.
          console.warn('Queue: could not read an item again after a reply', e)
          after = null
        }
        // Undone while it was being read.
        if (replyWaitsRef.current[id] !== wait) return
        if (!open) {
          dropReplyWait(id, 'closed')
          void load()
          return
        }
        const verdict = afterReply(wait.seen, after)
        if (verdict !== 'decide') {
          dropReplyWait(id, verdict)
          // A panel he left mid-reply keeps saying a reply is under way
          // there: it is not, so the item is read again as any item is
          // when its reply ends, and the next decision on it goes at once.
          if (selectedIdRef.current !== id) {
            setReplying(prev => withPanelWord(prev, id, null))
          }
          return
        }
        // Made now as if pressed now: act marks it as on its way again (a
        // suggestion's own path does not), and if act stops short (a rule's
        // public wording still unsaved) the item is not left marked.
        // The reply it waited for still counts as after it, so the item
        // goes under "Fable chats" until that reply is read: how long it
        // waited is noted now, and again once the save is done, so the
        // time the save took counts too.
        noteHeld(id, wait.at)
        putReplyWait(id, null)
        const rest = { ...pendingRef.current }
        delete rest[id]
        pendingRef.current = rest
        setPending(rest)
        setDraft(id, { busy: false })
        await actRef.current(wait.item, wait.action, wait.extra, {
          inPlace: wait.inPlace,
          fromWait: true,
          shown: wait.shown,
          draft: wait.draft,
        })
        noteHeld(id, wait.at)
      } finally {
        replyChecks.current.delete(id)
      }
    },
    [dropReplyWait, putReplyWait, load, setDraft, noteHeld]
  )

  // While decisions wait: ask the chat about each item every few seconds
  // (a panel he has left keeps its old word, so its own word counts only
  // for the item in view), and settle each once two answers in a row,
  // QUIET_MS apart, say no reply is under way there.
  const replyWaitIds = Object.keys(replyWaits).sort().join(',')
  const macHistory = canEdit && agentChat && agent !== null ? agent : null
  const teamHistory = canEdit && chatKindNow === 'team'
  useEffect(() => {
    if (!replyWaitIds) {
      quietMarks.current = {}
      return
    }
    const ids = replyWaitIds.split(',')
    const ask = async (id: string) => {
      if (replyAsks.current.has(id)) return
      replyAsks.current.add(id)
      let underWay: boolean | null = null
      try {
        const res = macHistory
          ? await fetch(`http://127.0.0.1:${macHistory.port}/chat/history`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id, token: macHistory.token }),
              cache: 'no-store',
            })
          : teamHistory
            ? await teamChatFetch('/chat/history', { id })
            : null
        if (res?.ok) {
          const data = (await res.json()) as { pending?: unknown }
          if (typeof data.pending === 'boolean') underWay = data.pending
        }
      } catch {
        // No answer counts as a reply under way: asked again next time.
      } finally {
        replyAnswers.current[id] = { underWay, at: Date.now() }
        replyAsks.current.delete(id)
      }
    }
    const look = () => {
      const now = Date.now()
      for (const id of ids) {
        const last = replyAnswers.current[id]
        if (!last || now - last.at >= CHAT_STATUS_MS) void ask(id)
      }
      const step = waitStep(quietMarks.current, ids, id =>
        // The item in view: its own panel knows at once, and knows of a
        // message it is still sending.
        selectedIdRef.current === id && heldRef.current.has(id)
          ? { underWay: true, at: now }
          : replyAnswers.current[id]
      )
      quietMarks.current = step.marks
      for (const id of step.due) void settleReplyWait(id)
    }
    look()
    const t = setInterval(look, 1000)
    return () => clearInterval(t)
  }, [replyWaitIds, macHistory, teamHistory, settleReplyWait])

  // A decision still waiting is lost with the page: the browser asks first.
  useEffect(() => {
    if (!replyWaitIds) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [replyWaitIds])

  const act = useCallback(
    async (
      item: QueueItem,
      action: Action,
      extra: Record<string, unknown> = {},
      // inPlace: decided from the rule pop-up, so the page stays on the item
      // he is reading (no move to the next one, no fireworks). fromWait: a
      // decision that waited for Fable's reply (ActOpts).
      opts: ActOpts = {}
    ) => {
      if (!canEdit || modeOn(item) === 'view') return
      // A decision already waits on this item for Fable's reply: its Cancel
      // comes first.
      if (
        isDecision(action) &&
        !opts.fromWait &&
        replyWaitsRef.current[item.id]
      ) {
        return
      }
      // An addition is published as its record stands, so Publish (or the
      // suggestion of it) goes on this page's read of the record. With none
      // yet (pressed in the moment after the item opened), or one this page
      // has written over since (a picture just dropped in), it waits for
      // the read that is on its way. Only on the item in focus, whose
      // record is being read, and not after a read that failed: then the
      // site is asked, and says what is wrong.
      // Said in a line under the buttons, not as an error: nothing failed,
      // and the item stays where it is.
      // One that waited for Fable's reply goes with the read he decided on.
      if (
        !opts.fromWait &&
        publishWaits({
          publishes: wantsRecordShown(item, action) && isOpen(item),
          inFocus: selectedIdRef.current === item.id,
          readFailed: liveFailed.current.has(item.id),
          shown: shownFor(itemsRef.current, liveRef.current, item, action),
        })
      ) {
        setRecordWait(item.id)
        setBlockedFlash(n => n + 1)
        return
      }
      if (isDecision(action)) {
        setRecordWait(was => (was === item.id ? null : was))
      }
      // A chat reply for this item is still being written: the reply may
      // change what the item is about, so the decision waits for it on the
      // page and goes through once it has ended, unless it changed the item
      // (queue-chat-replying.ts). The page moves on now.
      if (
        isDecision(action) &&
        isOpen(item) &&
        !opts.fromWait &&
        heldRef.current.has(item.id)
      ) {
        waitForReply(item, action, extra, opts)
        return
      }
      // Bryce checks first: a decision is a suggestion, on its own path.
      if (isDecision(action) && modeOn(item, opts.draft) === 'suggest') {
        await suggestDecision(
          item,
          action,
          extra,
          opts.fromWait
            ? { shown: opts.shown ?? null, draft: opts.draft }
            : undefined
        )
        return
      }
      setDraft(item.id, { busy: true, error: null })
      // A rule whose public wording he has just retyped: Apply waits for
      // that save and goes with the words as saved. Words still in the box,
      // or refused, keep the rule open: the old words never go out in
      // their place.
      let pub = item.rulePublic
      // What this page shows of the item's changes or edits, sent with a
      // decision (queue-shown.ts). Saving new public wording rewrites the
      // rule's edits, so the item that save hands back says it anew.
      // Read off the item as the page holds it now, which is what is on
      // screen, rather than the copy this call was handed.
      // For an addition it publishes, that is the record as this page read
      // it.
      let shown =
        opts.shown !== undefined
          ? opts.shown
          : shownFor(itemsRef.current, liveRef.current, item, action)
      // The draft the page shows, made from the row when there is none yet
      // (a suggested Apply brings its choice for the wording).
      // One that waited for Fable's reply goes with the draft as it was.
      const internal =
        (
          opts.draft ??
          draftsRef.current[item.id] ??
          draftOfRow(itemsRef.current, item.id)
        ).keepInternal ?? item.rulePublicChoice === 'internal'
      // The same for the rule's own wording, retyped on its card.
      if (action === 'accept' && item.type === 'Rule') {
        const saving = ruleSaves.current[item.id]
        if (saving) {
          const saved = await saving
          pub = saved?.rulePublic ?? pub
          shown = saved?.shown ?? shown
        }
        const d = draftsRef.current[item.id]
        if (d?.editingRule != null || d?.ruleText != null) {
          setDraft(item.id, {
            busy: false,
            error:
              'Not applied: your new wording is not saved yet. Save it in its box, or press Esc there to keep the saved words.',
          })
          return
        }
      }
      if (action === 'accept' && item.type === 'Rule' && pub) {
        const saving = publicSaves.current[item.id]
        if (saving) {
          const saved = await saving
          pub = saved?.rulePublic ?? pub
          shown = saved?.shown ?? shown
        }
        const d = draftsRef.current[item.id]
        if (!internal && (d?.editingPublic || d?.publicText != null)) {
          setDraft(item.id, {
            busy: false,
            error:
              'Not applied: your new public wording is not saved yet. Save it in its box, or press Esc there to keep the saved words.',
          })
          return
        }
      }
      // A rule that brings wording for the public listing policy: what he
      // chose for it, and the wording this page showed him. The site refuses
      // the accept when that wording has changed since (queue-rule-instant).
      const publicWording =
        action === 'accept' && item.type === 'Rule' && pub
          ? {
              public: internal ? 'internal' : 'apply',
              publicSeen: pub.wording,
            }
          : {}
      // The reply draft as it reads on the page goes with the accept, so
      // what reaches Gmail is what was approved.
      const reply = drafts[item.id]?.reply ?? null
      const replyDraft =
        action === 'accept' && reply !== null ? { replyDraft: reply } : {}
      const decision =
        action === 'accept' ||
        action === 'reject' ||
        action === 'later' ||
        action === 'delete'
      // A Discord reply goes on the clipboard with the decision, as the page
      // shows it, ready to paste (Bryce, 15 Oct 2026). Copied here, inside
      // the click or key press, because the browser allows it only then.
      const copyText = replyToCopy({
        source: item.source,
        action,
        alreadyReplied: Boolean(item.alreadyReplied),
        shownReply: reply ?? item.replyDraft,
        rejectReply: extra.rejectReply,
      })
      // A /map addition on its way out, or a listing moved by a change: the
      // next one's suggested spot keeps clear of where this one is going,
      // before the write has landed.
      const onMap = wantsSpot(item) || canMoveSpot(item)
      if (action === 'accept' && onMap && item.targetRecord) {
        const going = spotOf({}, (extra.edits ?? {}) as Record<string, unknown>)
        if (going) notePlaced(item.targetRecord, going)
      }
      if (decision) {
        // The page moves on now; the write lands behind it. The previous
        // decision stops being U's target (the Done list still has it).
        // One that waited for Fable's reply did all that when it was
        // pressed: it lands quietly now, wherever he is.
        if (!opts.fromWait) {
          lastDecidedRef.current = item.id
          decidedAtRef.current = Date.now()
          setUndoable(null)
          setUndoableAll(null)
        }
        pendingRef.current = { ...pendingRef.current, [item.id]: action }
        setPending(pendingRef.current)
        // The last item on the open tab: fireworks (Bryce, 13 Oct 2026).
        const k = kindOf(item)
        if (
          !opts.inPlace &&
          !opts.fromWait &&
          k === kind &&
          !searching &&
          !(itemsRef.current ?? []).some(
            x => isOpen(x) && kindOf(x) === k && !pendingRef.current[x.id]
          )
        ) {
          setCheer({ kind: k, id: item.id, at: Date.now() })
        }
        const working: Toast = {
          item,
          no: action === 'reject' || action === 'delete',
          later: action === 'later',
          deleted: action === 'delete',
          state: 'working',
          text: workingLabel(item, action, drafts[item.id]),
        }
        // A newer decision owns the toast: one that waited for Fable's
        // reply takes it back only from itself.
        setToast(prev =>
          opts.fromWait && prev?.item.id !== item.id ? prev : working
        )
        if (copyText) {
          navigator.clipboard.writeText(copyText).then(
            () =>
              setToast(prev =>
                prev &&
                prev.item.id === item.id &&
                prev.state !== 'undoing' &&
                !undoAfterRef.current.has(item.id)
                  ? { ...prev, copied: copyText }
                  : prev
              ),
            // Not copied (the page lost focus first): the toast keeps its
            // Copy reply button, so nothing is lost.
            () => {}
          )
        }
        // Auto-advance to the next open item that is not itself on its way,
        // opening its page if that is folded; a finished Fable reply first.
        const walk = ordered.walk
        const i = walk.findIndex(x => x.id === item.id)
        const free = (x: QueueItem) =>
          x.id !== item.id && !pendingRef.current[x.id]
        const next =
          opts.inPlace || opts.fromWait
            ? undefined
            : fableFirst(
                item.id,
                walk.slice(i + 1).find(free) ??
                  walk.slice(0, Math.max(0, i)).reverse().find(free),
                free
              )
        if (next) reveal(next)
      } else if (action === 'undo') {
        // The write takes a second or two: the toast says so straight away,
        // even after it has gone (U keeps working for five minutes), so the
        // key never seems to do nothing (Bryce, 12 Oct 2026).
        setToast({ item, no: false, state: 'undoing', text: 'Undoing…' })
      } else if (action === 'reopen') {
        setToast({
          item,
          no: false,
          reopen: true,
          state: 'working',
          text: 'Bringing it back…',
        })
      }
      const forget = () => {
        const rest = { ...pendingRef.current }
        delete rest[item.id]
        pendingRef.current = rest
        setPending(rest)
      }
      // Deciding an item someone suggested a decision on confirms or
      // overrides it: the site checks the suggestion is the one this page
      // shows (queue-suggest.ts).
      const suggestion = decision ? openSuggestion(item.forBryce) : null
      // A word for whoever suggested it, typed on their card: it goes back
      // to them with the decision (queue-suggest.ts, Decided).
      const toThem =
        decision && isWaiting(item.forBryce)
          ? (opts.draft ?? draftsRef.current[item.id])?.note.trim() || null
          : null
      let status = 0
      try {
        const unsent = decision ? await sendTypedAnswer(item) : null
        if (unsent) throw new Error(unsent)
        await turnsDone(item.id)
        const res = await fetch(API, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: item.id,
            action,
            ...replyDraft,
            ...publicWording,
            ...extra,
            ...(suggestion ? { suggested: suggestion.at } : {}),
            ...(toThem ? { note: toThem } : {}),
            // A change or a rule: the changes or edits this page showed
            // (queue-shown.ts). The site refuses the decision when the
            // row no longer holds them, and the page reads it again.
            ...(decision && shown ? { shown } : {}),
          }),
        })
        status = res.status
        const data = (await res.json()) as {
          item?: QueueItem
          error?: string
          notPutBack?: string[]
        }
        if (!res.ok || !data.item) {
          throw new Error(data.error ?? `HTTP ${res.status}`)
        }
        // A read of the list that began before this landed would show the
        // row as it was: stale now.
        loadSeq.current++
        // The decision comes back without a logo lookup (kept quick); the
        // picture already on the page stays.
        const updated = { ...data.item, logo: data.item.logo ?? item.logo }
        // Accept wrote the edits and the flag, undo took them back: the
        // card built before either is out of date, and so is the page's
        // order the Position picker read.
        forgetCard(updated)
        if (updated.type === 'Add') forgetOrder(updated.targetTable)
        if (hasPins(updated.targetTable)) forgetPins()
        // And the map, when a /map item went out or came back; one that
        // went out keeps its place on the strips already open.
        if (wantsSpot(updated) || canMoveSpot(updated)) {
          forgetMap(action === 'accept' ? null : updated.targetRecord)
        }
        // So is the record as the page read it: read again when the item
        // is next opened (from Done today, or back in the queue).
        forgetLive(updated.id)
        setItems(prev =>
          prev ? prev.map(i => (i.id === updated.id ? updated : i)) : prev
        )
        if (decision) {
          keepWords(decisionNoteKey(item.id), '')
          keepWords(checkKey(item.id), '')
        }
        setDrafts(prev => {
          const next = { ...prev }
          delete next[item.id]
          return next
        })
        replyUnsaved.current.delete(item.id)
        // A form item with nobody to reply to: its email in Gmail is read
        // once he has dealt with the item in any way, and unread again
        // after an Undo (Bryce, 18 Nov 2026). The Mac re-reads the row and
        // decides; its worker catches a call that never arrived.
        if (agent && formEmailFollows(updated, action)) {
          void callAgent(agent, '/act', {
            id: updated.id,
            action: 'mark_read',
          })
        }
        if (decision) {
          forget()
          if (action === 'delete') {
            // Gone for good: off the page, with nothing to undo.
            undoAfterRef.current.delete(item.id)
            setItems(prev => (prev ? prev.filter(i => i.id !== item.id) : prev))
            setToast(prev =>
              prev && prev.item.id === item.id
                ? {
                    item: updated,
                    no: true,
                    deleted: true,
                    state: 'done',
                    text: 'Deleted',
                    sub: deletedNote(item),
                  }
                : prev
            )
            return
          }
          const draftPending = action === 'accept' && wantsDraft(updated)
          const rejectReplyPending =
            action === 'reject' && wantsRejectReply(updated)
          // The site left the Newsletter hold as it is (queue.ts,
          // siteOnlySince): not what this page said Apply would do.
          const crossed =
            (opts.draft ?? drafts[item.id])?.leftOut ?? item.leftOut ?? []
          const holdStays =
            action === 'accept' &&
            updated.leftOut?.some(k => isHoldField(k) && !crossed.includes(k))
          const text =
            action === 'reject'
              ? updated.rejectReason
                ? `Rejected · ${updated.rejectReason}`
                : 'Rejected'
              : doneLabel(updated, me)
          if (undoAfterRef.current.delete(item.id)) {
            // U was pressed while it was on its way: straight back, and
            // the tab is not done after all.
            setCheer(c => (c?.id === item.id ? null : c))
            setToast(prev =>
              prev && prev.item.id === item.id
                ? {
                    ...prev,
                    item: updated,
                    state: 'done',
                    text,
                    sub: 'Undoing…',
                  }
                : prev
            )
            void actRef.current(updated, 'undo')
            return
          }
          if (lastDecidedRef.current === item.id) setUndoable(updated)
          // A newer decision owns the toast; an older one lands quietly and
          // its row moves to Done.
          setToast(prev =>
            prev && prev.item.id === item.id
              ? {
                  item: updated,
                  no: action === 'reject',
                  later: action === 'later',
                  state: 'done',
                  text,
                  copied: prev.copied,
                  sub:
                    action === 'later'
                      ? laterNote(updated)
                      : draftPending
                        ? agent
                          ? 'Saving the reply draft in Gmail…'
                          : `Reply draft: ${WORKER_NOTE}`
                        : rejectReplyPending
                          ? agent
                            ? updated.source === 'Discord'
                              ? updated.rejectReply?.text
                                ? 'Getting the reply ready to copy…'
                                : 'Fable is writing the reply…'
                              : updated.rejectReply?.text
                                ? 'Saving the reply draft in Gmail…'
                                : 'Fable is writing the reply for Gmail…'
                            : 'Reply: the Mac saves it within five minutes'
                          : updated.alreadyReplied
                            ? `You already replied to them on ${updated.alreadyReplied.date} · no draft saved`
                            : updated.source === 'Discord' && updated.replyDraft
                              ? 'Reply drafted · copy it and send it yourself on Discord'
                              : holdStays
                                ? 'Its Newsletter hold stays: it was set to “Site only” in the meantime'
                                : undefined,
                }
              : prev
          )
          if (draftPending) void saveReply(updated)
          if (rejectReplyPending) void saveRejectReply(updated)
          // A rule from this decision, while the listing is on his mind:
          // the Mac starts looking now, not on its next five-minute run.
          if (agent && mayTeach(updated.type, action)) {
            void askForRule(agent, updated.id).then(looking => {
              if (looking)
                setRuleWatch(prev => ({ ...prev, [updated.id]: Date.now() }))
            })
          }
        } else if (action === 'undo') {
          // Undone: no rule to wait for (the Mac lets it go, or withdraws
          // one it already wrote).
          setRuleWatch(prev => {
            if (!(item.id in prev)) return prev
            const next = { ...prev }
            delete next[item.id]
            return next
          })
          // A rejection's reply already in Gmail stays there, and so does a
          // picture Undo had no copy of (Bryce, 3 Nov 2026: AISUM26 kept
          // the new logo): say so. A decision made while the undo was on
          // its way keeps the toast.
          const notBack = data.notPutBack ?? []
          setToast(prev =>
            prev && prev.item.id !== item.id
              ? prev
              : notBack.length > 0
                ? {
                    item: updated,
                    no: false,
                    state: 'done',
                    text: 'Back in the queue',
                    sub: notPutBackNote(notBack),
                    undone: true,
                    stay: true,
                  }
                : item.status === 'Rejected' &&
                    item.rejectReply?.state === 'saved'
                  ? {
                      item: updated,
                      no: false,
                      state: 'done',
                      text: 'Back in the queue',
                      sub: `The rejection reply is still a draft in ${whoseGmail(item.rejectReply.box, me)}${isOwnGmail(item.rejectReply.box, me) ? ' – delete it there' : ''}`,
                      undone: true,
                    }
                  : null
          )
          setUndoable(null)
          select(updated.id)
        } else if (action === 'reopen') {
          void followReopen(updated)
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e)
        // 409: the item was decided or closed somewhere else (the Mac
        // worker, another tab). Retrying can never work, so the list is
        // read again first and the item moves to Done, with its own note
        // on why.
        const closed = decision && status === 409
        // 412: what would go live was updated in the moments before he
        // pressed (queue-shown.ts, a rule's public wording), or someone
        // suggested a decision with edits of their own. The page shows it
        // as it is now, says nothing went out, and offers no Retry, which
        // would send it unread.
        const reread = decision && status === 412
        const [, not] = decision
          ? afterReplyWords(
              item,
              action,
              modeOn(item, opts.draft),
              drafts[item.id]
            )
          : [null, null]
        // The record is read again too: an addition's may be what changed.
        // Its next read asks for the table's field list anew.
        if (reread) {
          freshTargets.current.add(item.id)
          forgetLive(item.id)
        }
        // It did not go out: its place is free again.
        if (onMap) forgetMap(item.targetRecord)
        setDraft(item.id, {
          busy: false,
          error: closed ? null : reread ? `${not}: ${message}` : message,
          held: reread,
        })
        // Not on its way any more, before the list is read again: a read
        // keeps the page's own version of an item whose decision is on its
        // way, so the fresh row would not show.
        if (decision) forget()
        if (closed || reread) await load()
        if (decision) {
          undoAfterRef.current.delete(item.id)
          setCheer(c => (c?.id === item.id ? null : c))
          // A failure takes the toast whatever it shows, and keeps it up
          // until Retry, Dismiss or the next decision. The item is still in
          // the list, with the error on it, unless it was closed.
          setToast({
            item,
            no: action === 'reject',
            state: 'failed',
            text: reread
              ? `${not} · ${message}`
              : `${action === 'reject' ? 'Reject' : action === 'delete' ? 'Delete' : action === 'later' ? 'Review again' : acceptLabel(item)} failed · ${closed ? message.replace(/\s*Reload the page\.$/, '') : message}`,
            sub: closed ? 'Moved to Done today' : 'Still in the list',
            retry:
              closed || reread
                ? undefined
                : { action, extra, inPlace: opts.inPlace },
          })
        } else if (action === 'undo') {
          // An Undo with nothing to take back never works a second time:
          // a declined addition whose record is gone gets Reopen instead
          // of Retry (Bryce, 12 Nov 2026: the toast said "Reopen brings it
          // back" beside a Retry that could only fail again).
          const next = afterUndoFailed(item, status)
          setToast({
            item,
            no: false,
            state: 'failed',
            text: `Undo failed · ${message}`,
            sub: 'The decision still stands',
            retry:
              next === 'reopen'
                ? { action: 'reopen', extra: {}, label: 'Reopen' }
                : next === 'retry'
                  ? { action, extra }
                  : undefined,
          })
        } else if (action === 'reopen') {
          setToast({
            item,
            no: false,
            reopen: true,
            state: 'failed',
            text: `Reopen failed · ${message}`,
            sub: 'The decision still stands',
            retry: { action, extra },
          })
        }
      }
    },
    [
      modeOn,
      me,
      ordered.walk,
      reveal,
      fableFirst,
      select,
      setDraft,
      sendTypedAnswer,
      drafts,
      agent,
      saveReply,
      saveRejectReply,
      canEdit,
      forgetLive,
      load,
      kind,
      searching,
      followReopen,
      suggestDecision,
      waitForReply,
    ]
  )
  actRef.current = act

  /** One press for the same change on several listings
   *  (queue-same-change.ts), and its Undo. Each listing gets its own
   *  decision, one after another, with its own fingerprint and suggestion:
   *  the same request act or suggestDecision sends for one, so the site
   *  checks each, and each has its own History, its own line in Done today
   *  and its own Undo. One that fails stays in the list with why on it, and
   *  the rest go on; when the site can't be reached or no longer lets this
   *  person decide, it stops there. */
  const runTogether = useCallback(
    async (group: QueueItem[], step: TogetherStep) => {
      if (!canEdit || togetherRef.current) return
      const back = step === 'undo' || step === 'withdraw'
      // One undone or taken back by itself in the meantime is not done twice.
      const now = (id: string) => itemsRef.current?.find(i => i.id === id)
      const going = !back
        ? group
        : group.filter(x => {
            const it = now(x.id)
            return step === 'undo'
              ? it && !isOpen(it)
              : Boolean(openSuggestion(it?.forBryce))
          })
      if (!going.length) {
        setUndoableAll(null)
        setToast(prev => (prev?.together ? null : prev))
        return
      }
      const first = going[0]
      const run = Date.now()
      const mine = { run, undo: false }
      togetherRef.current = mine
      setTogetherOn(true)
      setUndoable(null)
      setUndoableAll(null)
      const [doing, done, not] = TOGETHER_WORDS[step]
      const total = going.length
      // What each was on screen as, taken at the press.
      const plan = going.map(item => ({
        item,
        shown: shownFor(itemsRef.current, liveRef.current, item, 'accept'),
        suggested: openSuggestion(item.forBryce)?.at,
        note: (
          draftsRef.current[item.id] ?? draftOfRow(itemsRef.current, item.id)
        ).note.trim(),
      }))
      // A suggestion's note is about the change, so it goes with each.
      const why = plan[0].note
      const ids = new Set(going.map(x => x.id))
      const release = (id: string) => {
        const rest = { ...pendingRef.current }
        delete rest[id]
        pendingRef.current = rest
        setPending(rest)
      }
      for (const x of going) {
        setDraft(x.id, {
          busy: true,
          error: null,
          // Suggested from one with "Bryce checks first" ticked: so are the
          // others, and one that fails stays that way.
          ...(step === 'suggest' && mode === 'choose' ? { check: true } : {}),
        })
      }
      if (!back) {
        lastDecidedRef.current = null
        decidedAtRef.current = run
        pendingRef.current = {
          ...pendingRef.current,
          ...Object.fromEntries(going.map(x => [x.id, 'accept' as const])),
        }
        setPending(pendingRef.current)
        // The last ones on the open tab: fireworks, as act.
        const k = kindOf(first)
        if (
          step === 'accept' &&
          k === kind &&
          !searching &&
          !(itemsRef.current ?? []).some(
            x => isOpen(x) && kindOf(x) === k && !pendingRef.current[x.id]
          )
        ) {
          setCheer({ kind: k, id: first.id, at: run })
        }
        // The page moves on past all of them.
        const walk = ordered.walk
        const i = walk.findIndex(x => x.id === first.id)
        const free = (x: QueueItem) =>
          !ids.has(x.id) && !pendingRef.current[x.id]
        const next = fableFirst(
          first.id,
          walk.slice(i + 1).find(free) ??
            walk.slice(0, Math.max(0, i)).reverse().find(free),
          free
        )
        if (next && ids.has(selectedIdRef.current ?? '')) reveal(next)
      }
      const landed: QueueItem[] = []
      const failed: QueueItem[] = []
      const notBack = new Set<string>()
      /** Why the rest was not tried. */
      let stopped: string | null = null
      const about = (n: number) => ({
        run,
        title:
          n === total ? listingsWord(total) : `${n} of ${listingsWord(total)}`,
        landed,
      })
      const working = (n: number): Toast => ({
        item: first,
        no: false,
        state: back ? 'undoing' : 'working',
        text: `${doing} ${n} of ${total}…`,
        ...(step === 'suggest' ? { suggested: true } : {}),
        together: about(total),
      })
      setToast(working(1))
      for (const [n, p] of plan.entries()) {
        if (mine.undo) break
        // A newer decision owns the notice: this one goes on quietly.
        setToast(prev => (prev?.together?.run === run ? working(n + 1) : prev))
        const { item } = p
        let status = 0
        try {
          const unsent = step === 'accept' ? await sendTypedAnswer(item) : null
          if (unsent) {
            // This one's own trouble: the rest still go.
            status = 400
            throw new Error(unsent)
          }
          await turnsDone(item.id)
          const res = await fetch(API, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: item.id,
              ...(back
                ? { action: step }
                : step === 'suggest'
                  ? {
                      action: 'suggest',
                      did: 'accept',
                      edits: {},
                      keep: [],
                      reason: why,
                    }
                  : {
                      action: 'accept',
                      edits: {},
                      keep: [],
                      ...(p.suggested ? { suggested: p.suggested } : {}),
                      ...(isWaiting(item.forBryce) && p.note
                        ? { note: p.note }
                        : {}),
                    }),
              ...(!back && p.shown ? { shown: p.shown } : {}),
            }),
          })
          status = res.status
          const data = (await res.json()) as {
            item?: QueueItem
            error?: string
            notPutBack?: string[]
          }
          if (!res.ok || !data.item) {
            throw new Error(data.error ?? `HTTP ${res.status}`)
          }
          // From here as act does once a decision has landed.
          loadSeq.current++
          const updated = { ...data.item, logo: data.item.logo ?? item.logo }
          forgetCard(updated)
          if (canMoveSpot(updated)) {
            forgetMap(back ? updated.targetRecord : null)
          }
          if (hasPins(updated.targetTable)) forgetPins()
          forgetLive(updated.id)
          const land = (prev: QueueItem[] | null) =>
            prev ? prev.map(i => (i.id === updated.id ? updated : i)) : prev
          // The ref too, before the next render: an Undo pressed as the last
          // one lands reads it for what is there to take back.
          itemsRef.current = land(itemsRef.current)
          setItems(land)
          if (!back) {
            keepWords(decisionNoteKey(item.id), '')
            keepWords(checkKey(item.id), '')
          } else if (step === 'withdraw' && mode === 'choose') {
            keepWords(checkKey(item.id), tickToKeep(true))
          }
          setDrafts(prev => {
            const rest = { ...prev }
            delete rest[item.id]
            return rest
          })
          for (const f of data.notPutBack ?? []) notBack.add(f)
          landed.push(updated)
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e)
          failed.push(item)
          const reread = status === 412
          setDraft(item.id, {
            busy: false,
            error: status === 409 && !back ? null : message,
            held: reread,
          })
          if (reread) {
            freshTargets.current.add(item.id)
            forgetLive(item.id)
          }
          if (status === 0 || status === 401 || status === 403) {
            stopped = status === 0 ? 'no answer from the site' : message
          }
        }
        if (!back) release(item.id)
        if (stopped) break
      }
      // Those not reached are as they were.
      const reached = new Set([...landed, ...failed].map(x => x.id))
      for (const x of going) {
        if (reached.has(x.id)) continue
        setDraft(x.id, { busy: false })
        if (!back) release(x.id)
      }
      togetherRef.current = null
      setTogetherOn(false)
      if (failed.length || mine.undo) {
        setCheer(c => (c?.id === first.id ? null : c))
      }
      if (failed.length) await load()
      if (mine.undo && landed.length) {
        await runTogetherRef.current(
          landed,
          step === 'suggest' ? 'withdraw' : 'undo'
        )
        return
      }
      if (failed.length) {
        const names = failed.map(x => faceOf(x).name)
        setToast({
          item: failed[0],
          no: false,
          state: 'failed',
          text: stopped
            ? `${landed.length ? `${done}, then stopped` : 'Stopped'} · ${stopped}`
            : `${failed.length} ${not} · ${names.slice(0, 2).join(', ')}${names.length > 2 ? ` and ${names.length - 2} more` : ''}`,
          sub: back ? undefined : 'Still in the list',
          together: about(landed.length || total),
        })
      } else {
        setToast(prev =>
          prev?.together?.run !== run
            ? prev
            : mine.undo
              ? null
              : {
                  item: landed[0],
                  no: false,
                  state: 'done',
                  text: done,
                  ...(step === 'suggest'
                    ? { suggested: true, sub: `Waiting for ${CHECKER_NAME}` }
                    : {}),
                  ...(back ? { undone: true } : {}),
                  ...(notBack.size
                    ? { sub: notPutBackNote([...notBack]), stay: true }
                    : {}),
                  together: about(landed.length),
                }
        )
      }
      if (back) {
        if (landed.length) select(landed[0].id)
      } else if (step === 'accept' && landed.length) {
        // Only the last press is U's: a decision made meanwhile has it.
        if (lastDecidedRef.current === null) setUndoableAll(landed)
      }
    },
    [
      mode,
      canEdit,
      faceOf,
      kind,
      searching,
      ordered.walk,
      fableFirst,
      reveal,
      select,
      setDraft,
      sendTypedAnswer,
      load,
      forgetLive,
    ]
  )
  const runTogetherRef = useRef(runTogether)
  runTogetherRef.current = runTogether
  /** Undo on "Apply all" before it is through: it stops after the listing
   *  on its way, and those that landed are taken back. */
  const undoTogether = useCallback(() => {
    if (!togetherRef.current) return
    togetherRef.current.undo = true
    setToast(prev =>
      prev?.together ? { ...prev, sub: 'Undoing as soon as it stops…' } : prev
    )
  }, [])

  // A rule drafted minutes after one of his decisions pops up once, as a
  // small card over whatever he is on, while the listing is still on his
  // mind (Bryce, 10 Nov 2026; queue-rule-instant.ts). Not while its own
  // decision is on its way, and not over the shortcut list. Only a rule this
  // person's press applies: one that waits for Bryce is in the Rules tab.
  const popCandidate =
    canEdit && !showHelp
      ? ruleToPopUp(
          (items ?? []).filter(i => i.type !== 'Rule' || modeOn(i) === 'edit'),
          new Set([...popClosed, ...Object.keys(pending)]),
          Date.now()
        )
      : null
  // In focus on the Rules tab it is already being read: no card on top. Nor
  // over the decision it came from while that is open to be read, as in the
  // tab the card's own button opens.
  const popUp =
    popCandidate &&
    popCandidate.id !== selectedId &&
    !(decisionOpen && popCandidate.ruleOrigin?.row === selectedId)
      ? popCandidate
      : null
  const popSeenId =
    popCandidate && popCandidate.id === selectedId ? popCandidate.id : null
  // The page dims behind the card while it shows, so the card is all that
  // stands out (Bryce, 19 Nov 2026: "Otherwise, things look a bit messy").
  const [shadeShown, shadeClosing] = useClosing(!!popUp)
  const popLogo = useOriginLogo(items, popUp, faceOf, logoDied)
  const selectedLogo = useOriginLogo(items, selected, faceOf, logoDied)
  // A rule pops up with its test done. How it came about is missing when
  // the Mac has yet to write it: the list is read again until it is there,
  // so it fills in on the card.
  const popUntold = popUp && !popUp.ruleOrigin?.text ? popUp.id : null
  useEffect(() => {
    if (!popUntold) return
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void load({ sync: true })
    }, RULE_STORY_REFRESH_MS)
    return () => clearInterval(t)
  }, [popUntold, load])
  const closePop = useCallback((id: string) => {
    setPopRejecting(null)
    setPopClosed(prev => {
      const next = rememberClosed(prev, id)
      try {
        localStorage.setItem(POP_CLOSED_KEY, JSON.stringify(next))
      } catch {
        // storage refused: the card may come up once more after a reload
      }
      return next
    })
  }, [])
  // Read in the detail pane, it has been shown: it does not pop up when he
  // moves on.
  useEffect(() => {
    if (popSeenId) closePop(popSeenId)
  }, [popSeenId, closePop])
  /** The pop-up's rule in full: the Rules tab, with it in focus. */
  const openPop = (item: QueueItem) => {
    closePop(item.id)
    setQuery('')
    setKind('rules')
    unfoldFor(item)
    select(item.id)
    openPane()
  }

  // Undo pressed on a decision still on its way: undone the moment it lands.
  // One still waiting for Fable's reply has not gone: it is dropped now.
  const queueUndo = useCallback(
    (id: string) => {
      if (replyWaitsRef.current[id]) {
        dropReplyWait(id, 'undo')
        return
      }
      undoAfterRef.current.add(id)
      setToast(prev =>
        prev && prev.item.id === id
          ? { ...prev, copied: undefined, sub: 'Undoing as soon as it lands…' }
          : prev
      )
    },
    [dropReplyWait]
  )

  useEffect(() => {
    // A decision on its way, or one that failed, stays up until dealt with;
    // so does one whose Discord reply is still to be pasted, and an undo
    // that left a picture behind.
    if (!toast || toast.state !== 'done' || toast.stay || toastReply(toast))
      return
    const leave = setTimeout(
      () => setToastLeaving(true),
      TOAST_MS - TOAST_OUT_MS
    )
    const gone = setTimeout(() => {
      setToast(null)
      setToastLeaving(false)
    }, TOAST_MS)
    return () => {
      clearTimeout(leave)
      clearTimeout(gone)
      setToastLeaving(false)
    }
  }, [toast])

  useEffect(() => {
    if (!undoable) return
    const t = setTimeout(() => setUndoable(null), UNDO_MS)
    return () => clearTimeout(t)
  }, [undoable])

  useEffect(() => {
    if (!undoableAll) return
    const t = setTimeout(() => setUndoableAll(null), UNDO_MS)
    return () => clearTimeout(t)
  }, [undoableAll])

  // "Apply all" goes one listing at a time from this page, so closing it
  // midway leaves the rest waiting: the browser asks first.
  useEffect(() => {
    if (!togetherOn) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [togetherOn])

  // Keyboard: Tab/Shift+Tab or arrows move, A accept, R reject, N note, U undo,
  // ? help, Esc cancel. Ignored while typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      // A dropdown field editor counts: a letter there picks an option.
      const typing = takesTyping(t)
      if (
        (e.metaKey || e.ctrlKey) &&
        e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'z' &&
        !typing
      ) {
        // Cmd+Shift+Z: the last edit Cmd+Z took away comes back.
        e.preventDefault()
        // Once per press, like every key below that changes something.
        if (e.repeat) return
        const r = redoRef.current
        while (r.length) {
          const row = items?.find(i => i.id === r[r.length - 1].id)
          if (row && isOpen(row) && !draft(row.id).busy) break
          r.pop()
        }
        const top = r.pop()
        if (top) {
          setDraft(
            top.id,
            {
              edits: top.after.edits,
              leftOut: top.after.leftOut,
              reply: top.after.reply,
              editing: null,
            },
            'redo'
          )
          select(top.id)
        }
        return
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'z' &&
        !typing
      ) {
        // Cmd+Z: the last edit on any open item, or the last decision when
        // that came later (what U does). Inside a text box the browser's own
        // undo keeps working.
        e.preventDefault()
        if (e.repeat) return
        const h = historyRef.current
        while (h.length) {
          const row = items?.find(i => i.id === h[h.length - 1].id)
          if (row && isOpen(row) && !draft(row.id).busy) break
          h.pop()
        }
        const top = h[h.length - 1]
        const decision = undoable && !draft(undoable.id).busy ? undoable : null
        const all = togetherOn ? null : undoableAll
        if (
          top &&
          ((!decision && !all && !toast?.together) ||
            top.at > decidedAtRef.current)
        ) {
          h.pop()
          redoRef.current.push({ id: top.id, after: draft(top.id) })
          setDraft(
            top.id,
            {
              edits: top.before.edits,
              leftOut: top.before.leftOut,
              reply: top.before.reply,
              editing: null,
            },
            'undo'
          )
          select(top.id)
        } else if (decision) {
          void act(decision, 'undo')
        } else if (all) {
          void runTogether(all, 'undo')
        } else if (toast?.state === 'working' && toast.together) {
          undoTogether()
        } else if (
          toast?.state === 'working' &&
          !toast.reopen &&
          !toast.deleted
        ) {
          queueUndo(toast.item.id)
        }
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (typing) {
        if (e.key === 'Escape') (t as HTMLElement).blur()
        else if (e.key === 'Tab' && t?.closest('[data-tab-moves]')) {
          // Tab in Fable's box goes to the next listing, as it does outside
          // a text box, not to the paperclip (Bryce, 13 Nov 2026). The
          // typed reply is kept for when he comes back.
          e.preventDefault()
          t.blur()
          move(e.shiftKey ? -1 : 1)
        }
        return
      }
      // A held key acts once: only Tab and the arrows repeat (17 Nov 2026:
      // holding X asked "delete?", confirmed it on the first repeat, then
      // deleted the items after it, and Delete has no Undo).
      if (heldRepeat(e)) return
      // A rule card over the dimmed page takes the keys (queue-keys.ts).
      if (popUp) {
        const busy = draft(popUp.id).busy
        const rejecting = popRejecting === popUp.id
        const k = rulePopKey(e.key, { rejecting, busy })
        // Enter on a button of the card (Cancel, say) presses that button.
        if (k.do === 'confirm' && t?.closest('button, a')) return
        if (k.do !== 'pass') {
          e.preventDefault()
          if (k.do === 'apply') {
            void act(popUp, 'accept', {}, { inPlace: true })
          } else if (k.do === 'reasons') {
            setPopRejecting(popUp.id)
          } else if (k.do === 'reject') {
            const chip = popUp.rejectChips[k.chip]
            if (chip) {
              void act(popUp, 'reject', { reason: chip }, { inPlace: true })
            }
          } else if (k.do === 'confirm') {
            popReasonRef.current?.reject()
          } else if (k.do === 'view') {
            openPop(popUp)
          } else if (k.do === 'source') {
            const row = popUp.ruleOrigin?.row
            if (row) window.open(originHref(row), '_blank', 'noopener')
          } else if (k.do === 'back') {
            if (rejecting) {
              setPopRejecting(null)
              setDraft(popUp.id, { other: '' })
            } else closePop(popUp.id)
          }
          return
        }
      }
      const item = selected
      const d = item ? draft(item.id) : FRESH
      // A listing the search found has the pane: P moves it, and Esc closes
      // the field open on it before it leaves the search.
      if (pane === 'listing' && !showHelp) {
        if (e.key === 'p' && canEdit) {
          e.preventDefault()
          setPlaceFocus(n => n + 1)
          return
        }
        if (e.key === 'Escape' && listingEditing?.field) {
          setListingEditing(null)
          return
        }
      }
      // A key that acts on the item waits until that item is what the pane
      // shows, and one that decides it until no field editor is open.
      if (
        !shortcutAllowed(e.key, {
          help: showHelp,
          view: itemView,
          editing: Boolean(item && d.editing),
        })
      ) {
        return
      }
      // A suggestion waits on the item: the keys that decide or change it
      // wait until it is decided or taken back (queue-suggest.ts).
      if (
        item &&
        isOpen(item) &&
        suggestionLocks(item, modeOn(item)) &&
        ['a', 'r', 'x', 'w', 'c', 'Enter'].includes(e.key)
      ) {
        return
      }
      // A rule a teammate can only read takes none of the keys that decide
      // or change an item (queue-check.ts).
      const works = canEdit && modeOn(item) !== 'view'
      switch (e.key) {
        case 'Tab':
          // Tab and Shift+Tab step through the list, in place of W and Q
          // (Bryce, 24 Sept 2026). Inside a text box Tab still leaves it,
          // except Fable's box (above).
          e.preventDefault()
          move(e.shiftKey ? -1 : 1)
          break
        case 'ArrowDown':
          e.preventDefault()
          move(1)
          break
        case 'ArrowUp':
          e.preventDefault()
          move(-1)
          break
        case 'a':
        case 'Enter':
          // Only A accepts (Bryce, 11 Sept 2026: Enter is too easy to hit);
          // Enter still confirms a reject, with or without a reason.
          if (
            e.key === 'a' &&
            works &&
            item &&
            isOpen(item) &&
            item.status !== 'Revising' &&
            d.mode === 'idle' &&
            !d.busy
          ) {
            e.preventDefault()
            // A passed addition can't go out, nor a rule that waits for
            // the decision on its item or for its test (queue-rule-held.ts):
            // its note flashes instead.
            if (passedBlock(item) || ruleWaitNote(item)) {
              setBlockedFlash(n => n + 1)
              break
            }
            // An addition with no place yet opens the Position list
            // instead: Accept waits for one.
            if (unplacedAdd(item, live[item.id] ?? null, activeEdits(d))) {
              setPlaceFocus(n => n + 1)
              setBlockedFlash(n => n + 1)
              break
            }
            // A /map addition goes out at its suggested spot unless it has
            // a place of its own.
            const going = wantsSpot(item)
              ? withSpot(
                  activeEdits(d),
                  live[item.id]?.fields ?? item.fields ?? {},
                  spotsRef.current[item.id]
                )
              : activeEdits(d)
            // One with a needed field still empty opens the first that
            // takes typing (a picture is dropped in its slot instead; a
            // place on the map is picked on the map strip).
            const unfilled = unfilledAdd(item, live[item.id] ?? null, going)
            if (unfilled.length > 0) {
              const types = new Map(
                (live[item.id]?.schema ?? []).map(f => [f.name, f.type])
              )
              const onStrip = (k: string) =>
                (wantsSpot(item) && (k === 'x' || k === 'y')) ||
                (hasPins(item.targetTable) && isPinField(k))
              const first = unfilled.find(
                k =>
                  types.get(k) !== 'multipleAttachments' &&
                  types.get(k) !== 'checkbox' &&
                  !onStrip(k)
              )
              if (first) setDraft(item.id, { editing: first })
              else if (unfilled.some(onStrip)) setSpotFocus(n => n + 1)
              setBlockedFlash(n => n + 1)
              break
            }
            // Bryce checks first: A asks for a short note on why, as R asks
            // for a reason, and Enter in its box then suggests it (Bryce,
            // 5 Dec 2026: "so he adds a note saying briefly why … for when I
            // check his additions").
            if (modeOn(item) === 'suggest') {
              setDraft(item.id, { mode: 'why' })
              break
            }
            void act(item, 'accept', {
              keep: fableFieldsRef.current[item.id] ?? [],
              edits: withLeftOut(
                coerceEdits(
                  going,
                  item.type === 'Change'
                    ? {
                        ...live[item.id]?.fields,
                        ...Object.fromEntries(
                          item.changes.map(c => [c.field, c.to])
                        ),
                      }
                    : (live[item.id]?.fields ?? item.fields ?? {}),
                  new Map((live[item.id]?.schema ?? []).map(f => [f.name, f]))
                ),
                d.leftOut
              ),
            })
          } else if (
            e.key === 'Enter' &&
            item &&
            d.mode === 'reject' &&
            !d.busy
          ) {
            e.preventDefault()
            void act(item, 'reject', {
              reason: d.chip ?? d.other.trim(),
              rejectReply: rejectReplyFor({
                chips: item.rejectChips,
                drafts: item.rejectDrafts,
                edited: d.decline,
                chip: d.chip,
                typed: d.other,
              }),
            })
          } else if (
            e.key === 'Enter' &&
            works &&
            item &&
            d.mode === 'delete' &&
            !d.busy
          ) {
            e.preventDefault()
            void act(item, 'delete')
          } else if (
            e.key === 'Enter' &&
            works &&
            item &&
            d.mode === 'later' &&
            !d.busy
          ) {
            e.preventDefault()
            const weeks = weeksPicked(d.weeks, weeksSeed(item.forBryce))
            if (weeks !== null) void act(item, 'later', { weeks })
          }
          break
        case 'x':
          // Delete (Bryce, 6 Nov 2026): X asks, X or Enter again deletes.
          if (
            works &&
            item &&
            isOpen(item) &&
            item.status !== 'Revising' &&
            !d.busy
          ) {
            if (d.mode === 'delete') {
              e.preventDefault()
              void act(item, 'delete')
            } else if (d.mode === 'idle') {
              e.preventDefault()
              setDraft(item.id, { mode: 'delete' })
            }
          }
          break
        case 'w':
          if (
            works &&
            item &&
            isOpen(item) &&
            item.status !== 'Revising' &&
            !d.busy
          ) {
            // W asks how many weeks (Bryce, 24 Dec 2026); W again goes to
            // the box, for a number with no button.
            if (d.mode === 'idle') {
              e.preventDefault()
              setDraft(item.id, { mode: 'later' })
            } else if (d.mode === 'later') {
              e.preventDefault()
              weeksRef.current?.focus()
              weeksRef.current?.select()
            }
          }
          break
        case 'g': {
          // Waiting on them, or Stop waiting (Bryce, 26 Nov 2026).
          const choice = item && isOpen(item) ? waitChoice(item) : null
          if (
            works &&
            item &&
            choice &&
            item.status !== 'Revising' &&
            d.mode === 'idle' &&
            !d.busy
          ) {
            e.preventDefault()
            void setWaiting(item, choice === 'wait')
          }
          break
        }
        case 'r':
          if (
            works &&
            item &&
            isOpen(item) &&
            item.status !== 'Revising' &&
            d.mode !== 'reject'
          ) {
            e.preventDefault()
            setDraft(item.id, { mode: 'reject' })
          }
          break
        case 'f':
          // Whichever chat is on the item: the Mac's, or the team's.
          if (canEdit && item && (agentChat || chatKindNow === 'team')) {
            e.preventDefault()
            setChatFocus(n => n + 1)
          }
          break
        case 'z': {
          // A question in From Rob: write the answer. On an item with
          // nothing on it: a note for Rob. With "Bryce checks first": ask
          // Bryce about the item (queue-suggest.ts).
          const fb = item?.forBryce ?? null
          if (item && mode === 'edit' && fb?.kind === 'ask' && !fb.answer) {
            e.preventDefault()
            setAskFocus(n => n + 1)
          } else if (item && noteTarget(item, mode, teammates)) {
            e.preventDefault()
            setAskingFor(item.id)
          } else if (item && isTeammateMode(mode) && !isWaiting(fb)) {
            e.preventDefault()
            setAskingFor(item.id)
          }
          break
        }
        case 'c': {
          // On a rule, the Queue item it came from, in a new tab, as the
          // card's button opens it (Bryce, 11 Dec 2026: "let's make C open
          // the listing which caused the rule"). Until then C used all of
          // Fable's field fixes at once, which since 19 Nov 2026 go straight
          // onto the record: none were left waiting for it.
          const row = item?.type === 'Rule' ? item.ruleOrigin?.row : null
          if (row) {
            e.preventDefault()
            window.open(originHref(row), '_blank', 'noopener')
          } else if (
            // On a change, for someone who decides those themselves: have
            // Bryce check this one first, or not (queue-check.ts).
            item &&
            isOpen(item) &&
            item.status !== 'Revising' &&
            canTickCheck(item, mode) &&
            d.mode === 'idle' &&
            !d.busy
          ) {
            e.preventDefault()
            setDraft(item.id, { check: !checkTicked(item, d.check) })
          }
          break
        }
        case 'p':
          // Where the addition goes on its page (Bryce, 30 Sept 2026), or
          // where a change moves its listing to (13 Dec 2026).
          if (
            works &&
            item &&
            (item.type === 'Add' ||
              (item.type === 'Change' &&
                Boolean(item.targetRecord) &&
                item.status !== 'Revising' &&
                keepsOrder(live[item.id]?.schema ?? []))) &&
            (isOpen(item) || setAsideUntil(item) || fixable(item))
          ) {
            e.preventDefault()
            setPlaceFocus(n => n + 1)
          }
          break
        case 'n':
          // The next choice of the Newsletter hold, while the item waits: on
          // a live listing a pick is saved at once, so it takes a click.
          if (works && item && (isOpen(item) || setAsideUntil(item))) {
            e.preventDefault()
            setHoldStep(n => n + 1)
          }
          break
        case 'e':
          // A field the change does not touch (Bryce, 5 Oct 2026).
          if (
            works &&
            item?.type === 'Change' &&
            (isOpen(item) || setAsideUntil(item) || fixable(item)) &&
            item.status !== 'Revising'
          ) {
            e.preventDefault()
            setFieldFocus(n => n + 1)
          }
          break
        case '1':
        case '2':
        case '3':
        case '4':
        case '5':
        case '6':
        case '7':
        case '8':
        case '9':
          if (works && item && d.mode === 'later' && !d.busy) {
            // That many weeks, in one go.
            e.preventDefault()
            void act(item, 'later', { weeks: Number(e.key) })
          } else if (item && d.mode === 'reject' && !d.busy) {
            const chip = item.rejectChips[Number(e.key) - 1]
            if (chip) {
              // the number picks the reason and rejects in one go
              e.preventDefault()
              setDraft(item.id, { chip })
              void act(item, 'reject', {
                reason: chip,
                rejectReply: rejectReplyFor({
                  chips: item.rejectChips,
                  drafts: item.rejectDrafts,
                  edited: d.decline,
                  chip,
                  typed: '',
                }),
              })
            }
          }
          break
        case 'u':
          if (undoable && !draft(undoable.id).busy) {
            e.preventDefault()
            void act(undoable, 'undo')
          } else if (undoableAll && !togetherOn) {
            e.preventDefault()
            void runTogether(undoableAll, 'undo')
          } else if (toast?.state === 'working' && toast.together) {
            e.preventDefault()
            undoTogether()
          } else if (
            toast?.state === 'working' &&
            !toast.reopen &&
            !toast.deleted
          ) {
            e.preventDefault()
            queueUndo(toast.item.id)
          }
          break
        case 's': {
          // The shown listing's own link, in a new tab (Bryce, 17 Sept
          // 2026: "make S open the link for the currently shown listing").
          const href = item
            ? listingLink(
                item,
                live[item.id]?.fields,
                isOpen(item)
                  ? { ...proposedEdits(item, d.leftOut), ...activeEdits(d) }
                  : { ...proposedEdits(item), ...appliedEdits(item) }
              )
            : null
          if (href) {
            e.preventDefault()
            window.open(href, '_blank', 'noopener')
          }
          break
        }
        case 'q': {
          // Where the item came from, in a new tab (Bryce, 29 Oct 2026;
          // until then Q opened the listing in Airtable). For anyone but the
          // owner, a source only he can open shows its saved copy on the
          // item instead (Bryce, 28 Nov 2026, on Rob: "is that going to
          // work for him?"); Q again hides it.
          const view = item
            ? viewOf(item, chatKindNow === 'mac', mailbox)
            : null
          if (view?.kind === 'link') {
            e.preventDefault()
            window.open(view.href, '_blank', 'noopener')
          } else if (item && view?.kind === 'saved') {
            e.preventDefault()
            const id = item.id
            setSourceOpen(open => (open === id ? null : id))
          }
          break
        }
        case 'd':
          // The page tag's link: the live page at this record's card, the
          // name copied on the way, as a click on the tag does (Bryce, 19
          // Sept 2026: "Make D open this link").
          if (item?.page && !isRule(item)) {
            e.preventDefault()
            copyListingName(faceOf(item).name)
            window.open(livePageUrl(item), '_blank', 'noopener')
          }
          break
        case 'b':
          // Bring a declined addition back, however old (Bryce, 20 Oct
          // 2026). A left-hand key, like the rest. On an open item with
          // someone else's suggestion: send it back to them (11 Dec 2026).
          if (
            works &&
            item &&
            takeBack(item) === 'reopen' &&
            !draft(item.id).busy
          ) {
            e.preventDefault()
            void act(item, 'reopen')
          } else if (
            works &&
            sendBackTarget(item, modeOn(item), me) &&
            item &&
            !draft(item.id).busy
          ) {
            e.preventDefault()
            void sendBack(item, draft(item.id).note)
          }
          break
        case 't':
          // Today's decisions and back to the queue, as the "done today"
          // link up top does (Bryce, 21 Oct 2026).
          if (showDone || doneListed > 0) {
            e.preventDefault()
            showDecisions(false)
          }
          break
        case 'v':
          // What the team did without a check, as its link up top does.
          if (teamLines.length > 0) {
            e.preventDefault()
            showDecisions(true)
          }
          break
        case '/':
          e.preventDefault()
          searchRef.current?.focus()
          searchRef.current?.select()
          break
        case '?':
          e.preventDefault()
          setShowHelp(v => !v)
          break
        case 'Escape':
          if (showHelp) setShowHelp(false)
          else if (item && d.editing) {
            // An open field editor closes wherever the focus is: a click on
            // the blank part of a choice editor takes focus off its buttons,
            // and Esc then went nowhere (Bryce, 10 Oct 2026, on a Type field).
            setDraft(item.id, { editing: null })
          } else if (item && d.mode !== 'idle') {
            setDraft(item.id, {
              mode: 'idle',
              chip: null,
              other: '',
              weeks: weeksToType(weeksSeed(item.forBryce)),
            })
          } else if (showDone && doneOpen) setDoneOpen(false)
          else if (searching) clearSearch()
          break
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selected,
    showDone,
    doneOpen,
    teamView,
    teamLines,
    doneListed,
    drafts,
    move,
    act,
    setWaiting,
    undoable,
    toast,
    queueUndo,
    showHelp,
    setDraft,
    live,
    agentChat,
    chatKindNow,
    mailbox,
    items,
    select,
    searching,
    clearSearch,
    ordered.done,
    popUp,
    popRejecting,
    itemView,
    pane,
    listingEditing,
    mode,
    teammates,
  ])

  // Enter or the down arrow in the search box goes to the first match, so
  // W, Q, A and R carry on from there.
  const toMatches = () => {
    searchRef.current?.blur()
    // On a phone the keyboard goes and the matches stay, to pick one from.
    if (phone) return
    const first = ordered.flat[0]
    if (first) select(first.id)
    else if (ordered.found.done[0]) showDecided(ordered.found.done[0].id)
    else if (listingMatches[0]) openMatch(listingMatches[0])
    else if (ordered.found.earlier[0]) openEarlier(ordered.found.earlier[0])
  }

  const waiting = ordered.open
  // An older decision opened from the search sits in the done list but
  // was not done today.
  const doneTodayList = ordered.done.filter(i => decidedSince(i, dayStart))
  const doneToday = doneTodayList.length
  // Rows the Mac's daily check took out this past week because their date
  // went by before he decided them (Bryce, 16 Nov 2026: "somehow I know
  // when this has happened"), less the ones whose line he closed. Only the
  // open tab's (Bryce, 19 Nov 2026: "should only show under additions or
  // changes, whichever one is the one").
  const takenOut = useMemo(
    () =>
      unseenTakenOut(
        (items ?? [])
          .filter(i => kindOf(i) === kind)
          .map(takenOutOf)
          .filter((t): t is TakenOut => t !== null),
        takenOutSeen
      ),
    [items, kind, takenOutSeen]
  )
  const closeTakenOut = () => {
    setTakenOutSeen(prev => {
      const next = [...new Set([...prev, ...takenOut.map(t => t.id)])].slice(
        -200
      )
      try {
        localStorage.setItem(TAKEN_OUT_SEEN_KEY, JSON.stringify(next))
      } catch {
        // storage refused: the line comes back after a reload
      }
      return next
    })
  }
  // Their suggestions decided just as they suggested, nothing changed and
  // nothing said (queue-suggest.ts, plainConfirm): one line above the list,
  // newest first, with one Got it for them all.
  const confirmed = useMemo(
    () =>
      !isTeammateMode(mode)
        ? []
        : (items ?? [])
            .filter(i => {
              const fb = i.forBryce
              return fb?.kind === 'decided' && fb.by === me && plainConfirm(fb)
            })
            .sort((a, b) =>
              (a.forBryce?.at ?? '') < (b.forBryce?.at ?? '') ? 1 : -1
            ),
    [items, mode, me]
  )
  const [clearing, setClearing] = useState<{
    busy: boolean
    error: string | null
  }>({ busy: false, error: null })
  const clearConfirmed = async () => {
    setClearing({ busy: true, error: null })
    let failed: string | null = null
    // One at a time: Airtable takes five writes a second.
    for (const item of confirmed) {
      const error = await forBryceAct(item, 'withdraw')
      if (error) failed = error
    }
    setClearing({ busy: false, error: failed })
  }
  // The bar under the top is the open tab's day (Bryce, 13 Oct 2026: "make
  // it for each tab instead of overall").
  const tabDone = ordered.donePerKind[kind]
  const tabTotal =
    kind === 'rules' && isTeammateMode(mode)
      ? 0
      : ordered.openPerKind[kind] + tabDone
  // The other listings the change in view was also proposed for
  // (queue-same-change.ts).
  const sameMode = modeOn(selected)
  const sameGroup =
    canEdit && selected && !suggestionLocks(selected, sameMode)
      ? sameChangeGroup(
          selected,
          items ?? [],
          x => isOpen(x) && !pending[x.id],
          x => ({
            edited:
              Object.keys(draft(x.id).edits).length > 0 ||
              draft(x.id).leftOut.length > 0,
            replying: held.has(x.id),
            byFable: Boolean(fableIds[x.id]),
            checked: sameMode === 'edit' && modeOn(x) === 'suggest',
          }),
          isTeammateMode(mode)
        )
      : []
  const sameGo = goesTogether(sameGroup)
  const same: React.ComponentProps<typeof SameChange> | null =
    sameGroup.length > 0
      ? {
          others: sameGroup
            .slice(1)
            .map(m => sameChangeRow(m.item, faceOf(m.item).name, m.alone)),
          label: suggestLabel(
            sameMode,
            sameGo.length === sameGroup.length || !sameGo.length
              ? `Apply all ${sameGroup.length}`
              : `Apply ${sameGo.length} of ${sameGroup.length}`
          ),
          title: togetherOn
            ? 'The last ones are still on their way'
            : sameGroup[0].alone
              ? `This one goes by itself, ${sameGroup[0].alone}`
              : undefined,
          disabled: togetherOn || !sameGo.length,
          onAll: () =>
            void runTogether(
              sameGo,
              sameMode === 'suggest' ? 'suggest' : 'accept'
            ),
          onOpen: id => {
            const to = items?.find(i => i.id === id)
            if (to) reveal(to)
          },
        }
      : null
  const toastRetry = toast?.retry ?? null
  const toastCopy = toast ? toastReply(toast) : null
  /** Published, but held for its week's notice: amber, not done. */
  const toastHeld =
    toast?.state === 'done' &&
    !toast.no &&
    !toast.undone &&
    !toast.together &&
    heldForNotice(toast.item)
  /** The toast's item, where it is now: one decided or closed meanwhile is
   *  under Done. Opening it as an open item put the first item in the list
   *  in focus instead (Bryce, 12 Oct 2026). */
  const openToastItem = (id: string) => {
    const now = itemsRef.current?.find(i => i.id === id)
    if (now && !isOpen(now)) showDecided(now.id)
    else select(id)
    openPane()
  }
  // The sections the list shows: those with something waiting, and
  // Requests on the additions and changes tabs even when it is empty.
  const shownSections = SECTIONS.filter(
    section =>
      ordered.groups[section].length > 0 ||
      (section === 'requests' && kind !== 'rules')
  )
  // "From Rob": named after whoever is waiting in it; "With Rob" after
  // whoever has what was sent back.
  const sectionLabel = (section: Section): string =>
    section === 'fromTeam'
      ? fromLabel(ordered.groups.fromTeam.map(fromWhom))
      : section === 'withTeam'
        ? withLabel(ordered.groups.withTeam.map(i => i.forBryce?.by ?? null))
        : section === 'answered'
          ? backLabel(ordered.groups.answered.map(i => i.forBryce))
          : SECTION_LABEL[section]

  // From Rob holds one person's suggestions, so its heading names whose
  // they are and the rows needn't.
  const fromOne = new Set(ordered.groups.fromTeam.map(fromWhom)).size === 1
  /** Why an item can't wait, in the sections that say it on the row. */
  const urgencyIn = (section: Section, item: QueueItem) =>
    section === 'fable' ||
    section === 'urgent' ||
    section === 'fromTeam' ||
    section === 'answered'
      ? ordered.urgencies.get(item.id)
      : undefined

  /** "3 done today": Done today in place of the item, or back to it. */
  const toggleDone = () => {
    showDecisions(false)
    openPane()
  }
  // A phone's bar over an item: where it sits among the ones waiting, with
  // an arrow each way in place of Tab and the arrow keys.
  const walkAt =
    pane === 'detail' && selected && isOpen(selected)
      ? ordered.walk.findIndex(i => i.id === selected.id)
      : -1

  return (
    <div
      ref={rootRef}
      className={styles.queue}
      data-phone={phone ? (listOnly ? 'list' : 'item') : undefined}
    >
      {phone && !listOnly && (
        <div className={styles.phoneBar}>
          <button className={styles.phoneBack} onClick={closePane}>
            <Icon src={ICON.chevron} size={16} />
            {searching
              ? 'Search'
              : (KINDS.find(k => k.key === kind)?.label ?? 'Queue')}
          </button>
          {/* Fable's verdict, whose panel comes after the fields on a phone:
              a tap goes to it. */}
          {pane === 'detail' && selected?.verdict && (
            <button
              className={`${styles.phoneVerdict} ${verdictClass(selected)}`}
              title="Go to what Fable says"
              onClick={() =>
                detailRef.current
                  ?.querySelector('[data-chat-scroll]')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
            >
              <Icon src={verdictIcon(selected)} size={12} />
              {selected.verdict}
            </button>
          )}
          {walkAt >= 0 && (
            <>
              <span className={styles.phoneAt}>
                {walkAt + 1} of {ordered.walk.length}
              </span>
              <button
                className={`${styles.phoneStep} ${styles.phonePrev}`}
                aria-label="Previous item"
                disabled={walkAt === 0}
                onClick={() => move(-1)}
              >
                <Icon src={ICON.chevron} size={16} />
              </button>
              <button
                className={styles.phoneStep}
                aria-label="Next item"
                disabled={walkAt === ordered.walk.length - 1}
                onClick={() => move(1)}
              >
                <Icon src={ICON.chevron} size={16} />
              </button>
            </>
          )}
        </div>
      )}
      <div className={styles.top}>
        <div className={styles.topLeft}>
          <h1 className={styles.h1}>Queue</h1>
          <span className={styles.topMeta}>
            {items === null
              ? 'Loading…'
              : waiting === 0
                ? 'Nothing waiting'
                : `${waiting} waiting`}
            {doneToday > 0 && (
              <>
                {' · '}
                <button
                  className={`${styles.linkButton} ${showDone && !teamView ? styles.linkButtonOn : ''}`}
                  onClick={toggleDone}
                >
                  {doneToday} done today
                  {/* A decision Fable is answering on, or has answered
                      unread: it has left the list, so the dot points the
                      way (Bryce, 26 Nov 2026). */}
                  {!showDone && <FableDot mark={markAmong(doneTodayList)} />}{' '}
                  <kbd>T</kbd>
                </button>
              </>
            )}
            {teamLines.length > 0 && (
              <>
                {' · '}
                <button
                  className={`${styles.linkButton} ${showDone && teamView ? styles.linkButtonOn : ''} ${teamNew ? '' : styles.linkButtonQuiet}`}
                  onClick={() => {
                    showDecisions(true)
                    openPane()
                  }}
                >
                  {teamName}: {teamNew ? `${teamNew} new` : 'all checked'}{' '}
                  <kbd>V</kbd>
                </button>
              </>
            )}
          </span>
          <span
            className={styles.segmented}
            role="group"
            aria-label="Which kind of item to show"
          >
            {KINDS.map(k => (
              <button
                key={k.key}
                className={kind === k.key && !searching ? styles.segOn : ''}
                onClick={() => chooseKind(k.key)}
                title={
                  searching
                    ? `Matches among the ${k.label.toLowerCase()}; click to leave the search and show them all`
                    : k.title
                }
              >
                {k.label}
                {/* How many are from Rob, ahead of the total and brighter:
                    those are the ones to do first (Bryce, 29 Dec 2026:
                    "Let's put in here how many are from Rob, and that
                    should be the highlighted one"). None during a search
                    or on Rob's own page. */}
                {ordered.fromPerKind[k.key].length > 0 && (
                  <span
                    className={styles.segFrom}
                    title={`${ordered.fromPerKind[k.key].length} ${fromLabel(ordered.fromPerKind[k.key]).replace(/^From/, 'from')}`}
                  >
                    <Icon src={ICON.person} size={12} />
                    {ordered.fromPerKind[k.key].length}
                  </span>
                )}
                <span className={styles.segCount}>
                  {ordered.perKind[k.key]}
                </span>
                {/* How many of each kind are urgent, the open one included
                    (Bryce, 4 Oct 2026: "Keep the urgent number there"). */}
                {!searching && ordered.urgentPerKind[k.key] > 0 && (
                  <span
                    className={styles.segUrgent}
                    title={`${ordered.urgentPerKind[k.key]} urgent: ${URGENT_WHY[k.key]}`}
                  >
                    <Icon src={ICON.clock} size={12} />
                    {ordered.urgentPerKind[k.key]}
                  </span>
                )}
                {/* Come back from Bryce on another tab: "From Bryce"
                    lists them only there, so the count points the way. */}
                {!searching &&
                  kind !== k.key &&
                  ordered.answeredPerKind[k.key] > 0 && (
                    <span
                      className={styles.segUrgent}
                      title={`${ordered.answeredPerKind[k.key]} from ${CHECKER_NAME}`}
                    >
                      <Icon src={ICON.person} size={12} />
                      {ordered.answeredPerKind[k.key]}
                    </span>
                  )}
                {/* Fable at work on another tab: its "Fable chats"
                    items show only there, so the dot points the way. */}
                {!searching && kind !== k.key && (
                  <FableDot
                    mark={markAmong(
                      (items ?? []).filter(
                        i => isOpen(i) && kindOf(i) === k.key
                      )
                    )}
                  />
                )}
              </button>
            ))}
          </span>
        </div>
        <div className={styles.topRight}>
          {agent && (
            <span
              className={`${styles.agentDot} ${agentOnline ? styles.agentOn : agentOnline === false ? styles.agentOff : ''}`}
              title={
                agentOnline
                  ? 'The agent on your Mac is running: reply drafts reach Gmail the moment you accept.'
                  : agentOnline === false
                    ? 'The agent on your Mac is not answering: the worker saves reply drafts within five minutes.'
                    : 'Checking the agent on your Mac…'
              }
            >
              Mac
            </span>
          )}
          <button
            className={`${styles.ghost} ${styles.helpButton}`}
            onClick={() => setShowHelp(v => !v)}
            title="Keyboard shortcuts (?)"
          >
            <Icon src={ICON.question} />
          </button>
        </div>
        {tabTotal > 0 && (
          <div className={styles.progress} aria-hidden>
            <div
              className={styles.progressBar}
              style={{ width: `${Math.round((tabDone / tabTotal) * 100)}%` }}
            />
          </div>
        )}
      </div>

      {loadError && (
        <p className={styles.error}>
          Couldn&rsquo;t load the queue: {loadError}{' '}
          <button className={styles.linkButton} onClick={() => void load()}>
            Try again
          </button>
        </p>
      )}

      {items && (
        <div className={styles.split}>
          <div className={styles.listCol}>
            <div className={styles.searchBar}>
              <label
                className={`${styles.search} ${searching ? styles.searchOn : ''}`}
              >
                <Icon src={ICON.search} />
                <input
                  ref={searchRef}
                  className={styles.searchInput}
                  type="text"
                  value={query}
                  onChange={e => {
                    const typed = e.target.value
                    if (!typed.trim()) {
                      // Emptied by hand: the same as leaving with Esc.
                      clearSearch()
                      return
                    }
                    if (!searching) {
                      beforeSearchRef.current =
                        selected && isOpen(selected) ? selected.id : null
                    }
                    setQuery(typed)
                    if (listRef.current) listRef.current.scrollTop = 0
                  }}
                  onKeyDown={e => {
                    if (e.nativeEvent.isComposing) return
                    if (e.key === 'Escape') {
                      e.preventDefault()
                      e.stopPropagation()
                      clearSearch()
                      e.currentTarget.blur()
                    } else if (e.key === 'Enter' || e.key === 'ArrowDown') {
                      e.preventDefault()
                      e.stopPropagation()
                      toMatches()
                    }
                  }}
                  placeholder="Search the queue"
                  aria-label="Search the queue"
                  autoComplete="off"
                  spellCheck={false}
                  enterKeyHint="search"
                />
                {query ? (
                  <button
                    type="button"
                    className={styles.searchClear}
                    onClick={() => {
                      clearSearch()
                      searchRef.current?.focus()
                    }}
                    title="Clear the search (Esc)"
                    aria-label="Clear the search"
                  >
                    <Icon src={ICON.x} size={12} />
                  </button>
                ) : (
                  <kbd className={styles.searchKey} title="Press / to search">
                    /
                  </kbd>
                )}
              </label>
              {searching && (
                <div className={styles.searchMeta} role="status">
                  {ordered.flat.length === 0
                    ? foundListing
                      ? 'Nothing waiting on this listing'
                      : 'No matches waiting'
                    : `${ordered.flat.length} ${ordered.flat.length === 1 ? 'match' : 'matches'} waiting`}
                  {ordered.found.done.length > 0 && (
                    <>
                      {' · '}
                      <button
                        className={`${styles.linkButton} ${showDone ? styles.linkButtonOn : ''}`}
                        onClick={toggleDone}
                      >
                        {ordered.found.done.length} done today <kbd>T</kbd>
                      </button>
                    </>
                  )}
                  {earlierState === 'loading' &&
                    ' · looking through earlier decisions…'}
                  {earlierState === 'failed' &&
                    ' · earlier decisions could not be read'}
                  {ordered.earlierCount > 0 &&
                    ` · ${ordered.earlierCount} earlier`}
                  {findingListings && ' · looking through every listing…'}
                  {listingFind === 'failed' &&
                    ' · the listings could not be searched'}
                  {listingMatches.length > 0 &&
                    ` · ${listingMatches.length}${listingsCapped ? '+' : ''} ${listingMatches.length === 1 ? 'listing' : 'listings'}`}
                  {lookingUp &&
                    (pickedId
                      ? ' · opening the listing…'
                      : ' · looking up the listing…')}
                  {lookup === 'failed' && ' · the listing could not be read'}
                </div>
              )}
            </div>
            <div
              className={styles.list}
              ref={listRef}
              style={
                {
                  '--q-toast-h': toastHeight ? `${toastHeight + 20}px` : '0px',
                } as React.CSSProperties
              }
            >
              {!searching && confirmed.length > 0 && (
                <ConfirmedLine
                  items={confirmed}
                  nameOf={item =>
                    item.type === 'Add' ? faceOf(item).name : item.title
                  }
                  busy={clearing.busy}
                  error={clearing.error}
                  onOpen={pick}
                  onGotIt={() => void clearConfirmed()}
                />
              )}
              {!searching && takenOut.length > 0 && (
                <TakenOutLine items={takenOut} onClose={closeTakenOut} />
              )}
              {searching && foundListing && !pickedId && (
                // The listing a pasted record id belongs to, whatever the
                // Queue holds on it.
                <div className={styles.group}>
                  <div
                    className={`${styles.groupHead} ${styles.groupHeadStatic}`}
                  >
                    Listing
                  </div>
                  <ListingRow
                    listing={foundListing}
                    active={listingShown}
                    onClick={() => {
                      setListingOpenFor(foundListing.record)
                      openPane()
                      if (detailRef.current) detailRef.current.scrollTop = 0
                    }}
                  />
                </div>
              )}
              {searching &&
                !foundListing &&
                ordered.flat.length === 0 &&
                ordered.doneHits.length === 0 &&
                ordered.earlierCount === 0 &&
                listingMatches.length === 0 && (
                  <p className={styles.searchEmpty}>
                    {lookingUp
                      ? 'Looking up the listing with that record ID… '
                      : lookupId && lookup === null
                        ? 'No listing has that record ID. '
                        : ''}
                    {earlierState === 'loading'
                      ? 'Nothing waiting or done today matches. Looking through the earlier decisions… '
                      : ''}
                    {findingListings ? 'Looking through every listing… ' : ''}
                    Search looks through every open item, whatever its kind,
                    today&apos;s decisions and every one before, and every
                    listing in Airtable, hidden ones and ones never published
                    too. It reads names, links, fields, messages and
                    Fable&apos;s notes. Each word you type has to start a word
                    there; hyphens don&apos;t matter.
                  </p>
                )}
              {searching &&
                SEARCH_GROUPS.map(g => {
                  const list = ordered.found[g.key]
                  if (g.key === 'earlier') {
                    // Every listing the words find, then past decisions:
                    // quietly, one muted line each, a few at first.
                    const listingsMore = listingsMoreFor === query
                    const listingsShown = listingsMore
                      ? listingMatches
                      : listingMatches.slice(0, EARLIER_FEW)
                    const listingsRest =
                      listingMatches.length - listingsShown.length
                    const listingsGroup = listingMatches.length > 0 && (
                      <div className={styles.earlierGroup}>
                        <div
                          className={styles.earlierHead}
                          title="Every listing in Airtable, on every page: published, hidden, or never published"
                        >
                          Listings · {listingMatches.length}
                          {listingsCapped ? '+' : ''}
                        </div>
                        {listingsShown.map(m => (
                          <ListingMatchRow
                            key={m.record}
                            match={m}
                            active={listingShown && pickedId === m.record}
                            search={search}
                            onClick={() => openMatch(m)}
                          />
                        ))}
                        {listingsRest > 0 && !listingsMore && (
                          <button
                            className={`${styles.linkButton} ${styles.earlierMore}`}
                            onClick={() => setListingsMoreFor(query)}
                          >
                            Show {listingsRest} more
                          </button>
                        )}
                        {listingsCapped &&
                          (listingsMore || listingsRest === 0) && (
                            <div className={styles.earlierMore}>
                              More left out · add a word to narrow it
                            </div>
                          )}
                      </div>
                    )
                    if (!list.length) {
                      return listingsGroup ? (
                        <Fragment key={g.key}>{listingsGroup}</Fragment>
                      ) : null
                    }
                    const more = earlierMoreFor === query
                    const shown = more ? list : list.slice(0, EARLIER_FEW)
                    const rest = ordered.earlierCount - shown.length
                    return (
                      <Fragment key={g.key}>
                        {listingsGroup}
                        <div className={styles.earlierGroup}>
                          <div className={styles.earlierHead}>
                            Earlier decisions · {ordered.earlierCount}
                          </div>
                          {shown.map(item => (
                            <EarlierRow
                              key={item.id}
                              item={item}
                              name={faceOf(item).name}
                              active={item.id === selectedId && showDone}
                              search={search}
                              onClick={() => openEarlier(item)}
                            />
                          ))}
                          {rest > 0 &&
                            (more ? (
                              <div className={styles.earlierMore}>
                                {rest} more · add a word to narrow it
                              </div>
                            ) : (
                              <button
                                className={`${styles.linkButton} ${styles.earlierMore}`}
                                onClick={() => setEarlierMoreFor(query)}
                              >
                                Show {rest} more
                              </button>
                            ))}
                        </div>
                      </Fragment>
                    )
                  }
                  if (!list.length) return null
                  const decided = g.key === 'done'
                  const total = list.length
                  return (
                    <div key={g.key} className={styles.group}>
                      <div
                        className={`${styles.groupHead} ${styles.groupHeadStatic}`}
                      >
                        {g.label}
                        <span className={styles.groupCount}>{total}</span>
                      </div>
                      {list.map(item => (
                        <Row
                          key={item.id}
                          item={item}
                          active={
                            item.id === selectedId && showDone === decided
                          }
                          working={pending[item.id] ?? null}
                          waits={item.id in replyWaits}
                          suggests={modeOn(item) === 'suggest'}
                          failed={failedOf(item.id)}
                          fable={fableMarks[item.id]}
                          showKind
                          search={search}
                          hit={ordered.hits.get(item.id)}
                          onClick={() => pick(item)}
                          face={faceOf(item)}
                          onLogoError={shown => logoDied(item, shown)}
                        />
                      ))}
                    </div>
                  )
                })}
              {!searching &&
                shownSections.map(section => {
                  const list = ordered.groups[section]
                  return (
                    <div key={section} className={styles.group}>
                      <button
                        className={styles.groupHead}
                        onClick={e =>
                          toggleGroup(
                            section,
                            e.shiftKey ? shownSections : undefined
                          )
                        }
                        aria-expanded={!collapsed[section]}
                      >
                        <span className={styles.groupIcon}>
                          <Icon src={SECTION_ICON[section]} size={16} />
                        </span>
                        {sectionLabel(section)}
                        <span className={styles.groupCount}>{list.length}</span>
                        {collapsed[section] && (
                          <FableDot mark={markAmong(list)} />
                        )}
                        <span
                          className={`${styles.groupChevron} ${collapsed[section] ? styles.groupChevronClosed : ''}`}
                        >
                          <Icon src={ICON.chevron} size={12} />
                        </span>
                      </button>
                      <Collapse open={!collapsed[section]}>
                        {list.length === 0 ? (
                          <div className={styles.groupEmpty}>
                            Nothing waiting
                          </div>
                        ) : ordered.pages[section].length ? (
                          <>
                            {/* What they wrote back on heads Requests above
                              its page sub-heads, and his questions and what
                              users sent in head From Rob; these rows name
                              their page. */}
                            {ordered.aboveSplit(section).map(item => (
                              <Row
                                key={item.id}
                                item={item}
                                // A question may be about a decided item.
                                active={
                                  item.id === selectedId &&
                                  showDone === !isOpen(item)
                                }
                                working={pending[item.id] ?? null}
                                waits={item.id in replyWaits}
                                suggests={modeOn(item) === 'suggest'}
                                failed={failedOf(item.id)}
                                fable={fableMarks[item.id]}
                                urgency={urgencyIn(section, item)}
                                underName={section === 'fromTeam' && fromOne}
                                onClick={() => pick(item)}
                                face={faceOf(item)}
                                onLogoError={shown => logoDied(item, shown)}
                              />
                            ))}
                            {ordered.pages[section].map(page => {
                              const foldKey = `${section}:${page.key}`
                              const folded = foldedPages[foldKey] === true
                              return (
                                <div
                                  key={page.key}
                                  className={styles.pageGroup}
                                >
                                  <button
                                    className={styles.pageHead}
                                    onClick={e =>
                                      togglePage(
                                        foldKey,
                                        e.shiftKey
                                          ? ordered.pages[section].map(
                                              p => `${section}:${p.key}`
                                            )
                                          : undefined
                                      )
                                    }
                                    aria-expanded={!folded}
                                  >
                                    <span
                                      className={`${styles.pageChevron} ${folded ? styles.groupChevronClosed : ''}`}
                                    >
                                      <Icon src={ICON.chevron} size={12} />
                                    </span>
                                    {page.label}
                                    <span className={styles.pageCount}>
                                      {page.items.length}
                                    </span>
                                    {folded && (
                                      <FableDot mark={markAmong(page.items)} />
                                    )}
                                  </button>
                                  <Collapse open={!folded}>
                                    {page.items.map(item => (
                                      <Row
                                        key={item.id}
                                        item={item}
                                        active={
                                          item.id === selectedId && !showDone
                                        }
                                        working={pending[item.id] ?? null}
                                        waits={item.id in replyWaits}
                                        suggests={modeOn(item) === 'suggest'}
                                        failed={failedOf(item.id)}
                                        fable={fableMarks[item.id]}
                                        // Grouped by page (or rulebook): no page
                                        // on the row.
                                        showPage={false}
                                        bareRule={
                                          section === 'rules' ||
                                          (section === 'fromTeam' &&
                                            isRule(item))
                                        }
                                        urgency={urgencyIn(section, item)}
                                        underName={
                                          section === 'fromTeam' && fromOne
                                        }
                                        onClick={() => pick(item)}
                                        face={faceOf(item)}
                                        onLogoError={shown =>
                                          logoDied(item, shown)
                                        }
                                      />
                                    ))}
                                  </Collapse>
                                </div>
                              )
                            })}
                          </>
                        ) : (
                          list.map(item => (
                            <Row
                              key={item.id}
                              item={item}
                              // A past decision under "Fable chats" opens
                              // as a decision, like one from Done today.
                              active={
                                item.id === selectedId &&
                                showDone === !isOpen(item)
                              }
                              working={pending[item.id] ?? null}
                              waits={item.id in replyWaits}
                              suggests={modeOn(item) === 'suggest'}
                              failed={failedOf(item.id)}
                              fable={fableMarks[item.id]}
                              urgency={urgencyIn(section, item)}
                              underNotice={section === 'notice'}
                              underName={section === 'fromTeam' && fromOne}
                              urgencyNote={
                                section === 'urgent'
                                  ? visitorsNote(item)
                                  : undefined
                              }
                              onClick={() => pick(item)}
                              face={faceOf(item)}
                              onLogoError={shown => logoDied(item, shown)}
                            />
                          ))
                        )}
                      </Collapse>
                    </div>
                  )
                })}
            </div>
          </div>

          <div className={styles.detail} ref={detailRef}>
            {pane === 'listing' && foundListing ? (
              <ListingFound
                key={foundListing.record}
                listing={foundListing}
                byId={!pickedId}
                earlier={pickedId ? 0 : ordered.earlierCount}
                canEdit={canEdit}
                editing={
                  listingEditing?.record === foundListing.record
                    ? listingEditing.field
                    : null
                }
                onEditing={field =>
                  setListingEditing({ record: foundListing.record, field })
                }
                unsaved={listingUnsaved[foundListing.record] ?? null}
                onUnsaved={edits =>
                  keepUnsaved(foundListing.record, was => ({
                    error: was?.error ?? '',
                    edits,
                  }))
                }
                onSave={(texts, edits) =>
                  saveListing(foundListing, texts, edits)
                }
                onPicture={(field, urls) =>
                  showPicture(foundListing, field, urls)
                }
                placeFocus={placeFocus}
                claimed={claimed}
                onMovedOther={movedOnMap}
                onOpen={openRow}
              />
            ) : pane === 'done' && showDone && teamView ? (
              <TeamDoneList
                lines={teamLines}
                name={teamName}
                logos={teamRead?.logos ?? {}}
                fresh={line => !isChecked(teamChecked, line)}
                activeId={selectedId}
                onAll={
                  teamNew
                    ? () => keepChecked(allChecked(teamChecked, teamLines))
                    : null
                }
                onOpen={openTeam}
                busyFor={id => draft(id).busy}
                errorFor={id => draft(id).error}
                onUndo={item => {
                  holdItem(item)
                  void act(item, 'undo')
                }}
                onReopen={item => {
                  holdItem(item)
                  void act(item, 'reopen')
                }}
                fable={fableMarks}
                faceOf={faceOf}
                onLogoError={logoDied}
              />
            ) : pane === 'done' ? (
              <DoneList
                items={doneShown}
                kind={kind}
                activeId={selectedId}
                search={search}
                busyFor={id => draft(id).busy}
                errorFor={id => draft(id).error}
                onUndo={canEdit ? item => void act(item, 'undo') : null}
                onReopen={canEdit ? item => void act(item, 'reopen') : null}
                onOpen={showDecided}
                fable={fableMarks}
                faceOf={faceOf}
                onLogoError={logoDied}
              />
            ) : pane === 'detail' && selected ? (
              <Detail
                onFable={fields => {
                  const id = selected.id
                  fableFieldsRef.current[id] = fields
                  if (!fields.length) return
                  setFableIds(prev =>
                    prev[id] ? prev : { ...prev, [id]: true }
                  )
                }}
                {...(!isOpen(selected)
                  ? {
                      onBack: () => setDoneOpen(false),
                      ...(teamView
                        ? {
                            backTo: doneByTitle(teamName),
                            onNext: nextTeam()
                              ? () => teamStepRef.current?.(1)
                              : undefined,
                          }
                        : {}),
                      onUndo:
                        canEdit && modeOn(selected) !== 'view'
                          ? () => void act(selected, 'undo')
                          : null,
                      onReopen: canEdit
                        ? () => void act(selected, 'reopen')
                        : null,
                      onFix:
                        canEdit && fixable(selected)
                          ? (edits: Record<string, unknown>) =>
                              fixFields(selected, edits)
                          : null,
                      undoing: draft(selected.id).busy,
                    }
                  : {})}
                item={selected}
                name={faceOf(selected).name}
                logo={faceOf(selected).logo}
                originLogo={selectedLogo}
                onOpenRow={openRow}
                onFlag={body => updateFlag(selected, body)}
                live={live[selected.id] ?? null}
                onImage={(field, urls) => {
                  if (selected.targetRecord) {
                    noteMapLogo(selected.targetRecord, field, urls)
                  }
                  setLiveField(selected.id, field, urls)
                  forgetCard(selected)
                }}
                onWrote={() => {
                  forgetLive(selected.id)
                  forgetCard(selected)
                }}
                d={draft(selected.id)}
                setD={patch => setDraft(selected.id, patch)}
                act={(action, extra) => void act(selected, action, extra)}
                onWait={on => void setWaiting(selected, on)}
                onSavePublic={text => savePublic(selected, text)}
                onSaveRule={(index, text) => saveRule(selected, index, text)}
                onRowChanged={() => void refreshRow(selected)}
                replyHolds={isOpen(selected) && held.has(selected.id)}
                replyWait={
                  replyWaits[selected.id]
                    ? `${
                        afterReplyWords(
                          replyWaits[selected.id].item,
                          replyWaits[selected.id].action,
                          modeOn(
                            replyWaits[selected.id].item,
                            replyWaits[selected.id].draft
                          ),
                          replyWaits[selected.id].draft,
                          replyWaits[selected.id].extra
                        )[0]
                      } once Fable’s reply is done`
                    : null
                }
                onCancelWait={() => dropReplyWait(selected.id, 'undo')}
                onWaitOverrun={() => dropReplyWait(selected.id, 'changed')}
                recordWaits={recordWait === selected.id}
                onReplying={on => onReplying(selected.id, on)}
                chatAgent={canEdit && agentChat ? agent : null}
                chatTeam={
                  canEdit && chatKindNow === 'team'
                    ? { online: teamOnline, tick: teamTick }
                    : null
                }
                chatTeammates={chatKindNow === 'mac' && teamOnline}
                chatDictate={agentDictate}
                source={viewOf(selected, chatKindNow === 'mac', mailbox)}
                owner={chatKindNow === 'mac'}
                mailbox={mailbox}
                sourceShown={sourceOpen === selected.id}
                onSourceShown={on => setSourceOpen(on ? selected.id : null)}
                chatFocus={chatFocus}
                askFocus={askFocus}
                askingFor={askingFor}
                onAskingFor={setAskingFor}
                placeFocus={placeFocus}
                holdStep={holdStep}
                placeSeen={
                  Boolean(selected.positionSeen) || placesSeen.has(selected.id)
                }
                onPlaceSeen={() => seePlace(selected)}
                fieldFocus={fieldFocus}
                spot={spots[selected.id] ?? null}
                onSpot={spot => setSpot(selected.id, spot)}
                spotFocus={spotFocus}
                weeksRef={weeksRef}
                claimed={claimed}
                onMovedOther={movedOnMap}
                blockedFlash={blockedFlash}
                readOnly={
                  !canEdit ||
                  modeOn(selected) === 'view' ||
                  !(isOpen(selected) || Boolean(setAsideUntil(selected))) ||
                  // A suggestion waits on it: nothing changes until it is
                  // decided or taken back.
                  suggestionLocks(selected, modeOn(selected))
                }
                onForBryce={(action, extra) =>
                  action === 'answer'
                    ? answerQuestion(selected, extra ?? {})
                    : action === 'note'
                      ? noteFor(selected, extra ?? {})
                      : forBryceAct(selected, action, extra)
                }
                onSendBack={
                  canEdit && sendBackTarget(selected, modeOn(selected), me)
                    ? () =>
                        // The note as it is now: dictated words may have
                        // just gone in.
                        void sendBack(
                          selected,
                          (draftsRef.current[selected.id] ?? draft(selected.id))
                            .note
                        )
                    : null
                }
                noteTick={noteTick}
                same={same}
              />
            ) : !searching && ordered.openPerKind[kind] === 0 ? (
              <TabDone
                kind={kind}
                done={tabDone}
                waiting={
                  // Rules are nothing for a teammate to go on to.
                  isTeammateMode(mode)
                    ? { ...ordered.openPerKind, rules: 0 }
                    : ordered.openPerKind
                }
                cheer={cheer?.kind === kind ? cheer.at : null}
                onCheered={() => setCheer(null)}
                onAgain={() => setCheer({ kind, id: '', at: Date.now() })}
                onNext={next => {
                  chooseKind(next)
                  closePane()
                }}
              />
            ) : (
              <div className={styles.emptyDetail}>
                {searching && ordered.flat.length === 0
                  ? lookingUp
                    ? pickedId
                      ? 'Opening the listing…'
                      : 'Looking up the listing with that record ID…'
                    : ordered.earlierCount > 0 && listingMatches.length > 0
                      ? 'Nothing waiting matches the search. Listings and earlier decisions that do are on the left.'
                      : ordered.earlierCount > 0
                        ? 'Nothing waiting matches the search. Earlier decisions that do are on the left.'
                        : listingMatches.length > 0
                          ? 'Nothing waiting matches the search. Listings that do are on the left.'
                          : 'Nothing waiting matches the search.'
                  : 'Pick an item from the list.'}
              </div>
            )}
          </div>
        </div>
      )}

      {toast && (
        // Laid out like a list row (logo, name, the muted line) with a
        // bold tick or cross in front, so the eye reads it the same way.
        // While the decision (or its undo) is on its way the mark is a
        // spinning ring. A click outside its buttons opens the item
        // (Bryce, 21 Oct 2026: "let's make the toast clickable").
        <div
          key={toast.item.id}
          ref={toastRef}
          className={`${styles.toast} ${toastLeaving ? styles.toastLeaving : ''} ${popUp ? styles.toastOverShade : ''}`}
          role="status"
          onClick={e => {
            if ((e.target as HTMLElement).closest('button, a')) return
            if (toast.deleted) return
            openToastItem(toast.item.id)
          }}
        >
          <span
            className={`${styles.toastMark} ${toast.no ? styles.toastMarkNo : toastHeld ? styles.toastMarkHeld : ''} ${
              toast.state === 'working' || toast.state === 'undoing'
                ? styles.toastMarkWorking
                : ''
            } ${toast.state === 'failed' ? styles.toastMarkFailed : ''}`}
          >
            {toast.state === 'failed' ? (
              '!'
            ) : toast.state === 'done' ? (
              <Icon
                src={
                  toast.reopen
                    ? ICON.reopen
                    : toast.noted
                      ? ICON.note
                      : toast.sentBack
                        ? ICON.sendBack
                        : toast.deleted
                          ? ICON.trash
                          : toast.later || toastHeld
                            ? ICON.clock
                            : toast.no
                              ? ICON.x
                              : ICON.check
                }
                size={16}
              />
            ) : null}
          </span>
          <SafeImg
            src={faceOf(toast.item).logo}
            className={styles.rowLogo}
            empty={
              <span className={`${styles.rowLogo} ${styles.rowLogoEmpty}`} />
            }
          />
          <span className={styles.toastBody}>
            <span className={styles.rowTitle}>
              {toast.together?.title ?? faceOf(toast.item).name}
            </span>
            <span className={styles.rowMeta}>
              <span className={toastHeld ? styles.toastHeld : undefined}>
                {toast.text}
              </span>
              {toast.item.page && !toast.together && (
                <span>{toast.item.page}</span>
              )}
              {toast.copied && toast.state !== 'failed' ? (
                <span className={styles.toastCopied}>{COPIED_NOTE}</span>
              ) : (
                toast.sub && <span>{toast.sub}</span>
              )}
            </span>
          </span>
          <span className={styles.toastBreak} />
          {toastCopy && (
            <>
              {toast.item.sourceLink && (
                <OpenOnDiscord
                  href={toast.item.sourceLink}
                  className={styles.toastUndo}
                  onOpen={() => setToast(null)}
                />
              )}
              {/* Copied already: the Done list keeps a Copy reply for later. */}
              {!toast.copied && (
                <CopyReply text={toastCopy} className={styles.toastUndo} />
              )}
            </>
          )}
          {toast.state === 'failed' ||
          toast.undone ||
          toast.suggested ||
          toast.sentBack ||
          toast.answered ? (
            <>
              {toast.suggested && toast.state === 'done' && (
                <button
                  className={styles.toastUndo}
                  onClick={() => {
                    if (toast.together) {
                      void runTogether(toast.together.landed, 'withdraw')
                      return
                    }
                    const was = toast.item
                    void forBryceAct(was, 'withdraw').then(error =>
                      setToast(prev =>
                        prev?.item.id === was.id
                          ? error
                            ? {
                                ...prev,
                                state: 'failed',
                                text: `Take back failed · ${error}`,
                                sub: 'The suggestion still waits',
                                retry: undefined,
                              }
                            : null
                          : prev
                      )
                    )
                  }}
                >
                  <Icon src={ICON.undo} size={12} className={styles.undoIcon} />
                  {toast.together ? 'Take back all' : 'Take back'}
                </button>
              )}
              {toast.state === 'failed' && toastRetry && (
                <button
                  className={styles.toastUndo}
                  onClick={() =>
                    void act(toast.item, toastRetry.action, toastRetry.extra, {
                      inPlace: toastRetry.inPlace,
                    })
                  }
                >
                  <Icon src={ICON.undo} size={12} className={styles.undoIcon} />
                  {toastRetry.label ?? 'Retry'}
                </button>
              )}
              <button
                className={styles.toastUndo}
                onClick={() => openToastItem(toast.item.id)}
              >
                Open
              </button>
              <button
                className={styles.toastClose}
                aria-label="Dismiss"
                onClick={() => setToast(null)}
              >
                <Icon src={ICON.x} size={12} />
              </button>
            </>
          ) : toast.state === 'undoing' ||
            toast.reopen ||
            toast.deleted ? null : (
            <button
              className={styles.toastUndo}
              disabled={toast.state === 'done' && draft(toast.item.id).busy}
              onClick={() =>
                toast.together
                  ? toast.state === 'working'
                    ? undoTogether()
                    : void runTogether(toast.together.landed, 'undo')
                  : toast.state === 'working'
                    ? queueUndo(toast.item.id)
                    : void act(toast.item, 'undo')
              }
            >
              <Icon src={ICON.undo} size={12} className={styles.undoIcon} />
              {toast.together ? 'Undo all' : 'Undo'} <kbd>U</kbd>
            </button>
          )}
          {toastCopy && toast.state === 'done' && (
            <button
              className={styles.toastClose}
              aria-label="Dismiss"
              onClick={() => setToast(null)}
            >
              <Icon src={ICON.x} size={12} />
            </button>
          )}
        </div>
      )}

      {shadeShown && (
        // A click on the dimmed page puts the card away, as its × does.
        <div
          className={`${styles.rulePopShade} ${shadeClosing ? motion.fadeOut : motion.fade}`}
          onClick={() => popUp && closePop(popUp.id)}
          inert={shadeClosing}
          aria-hidden="true"
        />
      )}

      {popUp && (
        <DictateProvider
          // not the bare row id: the toast beside it is keyed by that
          key={`pop-${popUp.id}`}
          agent={canEdit && agentChat && agentDictate ? agent : null}
          itemId={popUp.id}
        >
          <RulePopUp
            item={popUp}
            logo={popLogo}
            draft={draft(popUp.id)}
            rejecting={popRejecting === popUp.id}
            lift={toastHeight ? toastHeight + 12 : 0}
            onRejecting={on => {
              setPopRejecting(on ? popUp.id : null)
              // Cancel drops the typed reason, as on the full card.
              if (!on) setDraft(popUp.id, { other: '' })
            }}
            onOther={other => setDraft(popUp.id, { other })}
            reasonRef={popReasonRef}
            onConfirm={() => popReasonRef.current?.reject()}
            onInternal={keepInternal => setDraft(popUp.id, { keepInternal })}
            publicEdit={
              canEdit
                ? publicEditOf(
                    draft(popUp.id),
                    patch => setDraft(popUp.id, patch),
                    text => savePublic(popUp, text)
                  )
                : null
            }
            wordingEdit={
              canEdit
                ? wordingEditOf(
                    draft(popUp.id),
                    patch => setDraft(popUp.id, patch),
                    (index, text) => saveRule(popUp, index, text)
                  )
                : null
            }
            onApply={() => void act(popUp, 'accept', {}, { inPlace: true })}
            onReject={reason =>
              void act(popUp, 'reject', { reason }, { inPlace: true })
            }
            onOpen={() => openPop(popUp)}
            onClose={() => closePop(popUp.id)}
          />
        </DictateProvider>
      )}

      {helpShown && (
        <div
          className={`${styles.help} ${helpClosing ? motion.fadeOut : motion.fade}`}
          onClick={() => setShowHelp(false)}
          inert={helpClosing}
        >
          <div
            className={`${styles.helpCard} ${helpClosing ? motion.riseOut : motion.rise}`}
            onClick={e => e.stopPropagation()}
          >
            <div className={styles.helpTitle}>Keyboard</div>
            <dl className={styles.helpList}>
              <dt>
                <kbd>Tab</kbd> / <kbd>⇧</kbd> <kbd>Tab</kbd>
              </dt>
              <dd>
                next / previous item; next goes to a reply Fable has finished
                first
              </dd>
              <dt>
                <kbd>⇧</kbd> click
              </dt>
              <dd>
                on a heading, open or close all the sections at once, or all the
                pages in that section
              </dd>
              <dt>
                <kbd>/</kbd>
              </dt>
              <dd>
                search every open item, whatever its kind, today&apos;s
                decisions, every earlier one and every listing in Airtable,
                hidden ones too; <kbd>Enter</kbd> goes to the first match,{' '}
                <kbd>Esc</kbd> leaves the search
              </dd>
              <dt>
                <kbd>A</kbd>
              </dt>
              <dd>
                {mode === 'suggest' ? (
                  <>
                    suggest accept, then add a short note on why for{' '}
                    {CHECKER_NAME} if you like, and press <kbd>Enter</kbd>
                  </>
                ) : (
                  'accept'
                )}
              </dd>
              <dt>
                <kbd>R</kbd>
              </dt>
              <dd>
                reject, then <kbd>1</kbd>–<kbd>3</kbd> picks a reason and
                rejects at once; or type one (or none) and press{' '}
                <kbd>Enter</kbd>
              </dd>
              <dt>
                <kbd>W</kbd>
              </dt>
              <dd>
                review again, then <kbd>1</kbd>–<kbd>9</kbd> picks how many
                weeks; or <kbd>W</kbd> again to type any number up to{' '}
                {MAX_WEEKS}. Out of the list until then, and Fable reviews an
                addition again before it comes back, marked Back from the day
                you set it aside
              </dd>
              <dt>
                <kbd>G</kbd>
              </dt>
              <dd>
                waiting on them, once you have asked them something outside
                email: out of the list until you paste their answer into the
                chat, or after two weeks, sooner when its date is near. Telling
                Fable you have asked them does the same. On an item that waits,{' '}
                <kbd>G</kbd> stops waiting
              </dd>
              <dt>
                <kbd>X</kbd>
              </dt>
              <dd>
                delete, for an item that shouldn&apos;t be here at all: asks
                first, then <kbd>X</kbd> or <kbd>Enter</kbd> deletes it and an
                addition&apos;s unpublished record, with no reply, nothing for
                Fable to learn, and no Undo
              </dd>
              <dt>
                <kbd>F</kbd>
              </dt>
              <dd>talk to Fable about the item, or tell it what to change</dd>
              {mode === 'edit' && (
                <>
                  <dt>
                    <kbd>Z</kbd>
                  </dt>
                  <dd>
                    on a question waiting for an answer, write the answer;{' '}
                    <ModKey /> <kbd>Enter</kbd> sends it and moves on to the
                    next item
                    {teammates.length > 0 && (
                      <>
                        . On any other item, a note for{' '}
                        {firstName(teammates[0])}
                      </>
                    )}
                  </dd>
                </>
              )}
              {isTeammateMode(mode) && (
                <>
                  <dt>
                    <kbd>Z</kbd>
                  </dt>
                  <dd>
                    ask {CHECKER_NAME} about the item; <ModKey />{' '}
                    <kbd>Enter</kbd> sends it, and the answer comes back here
                  </dd>
                </>
              )}
              <dt>
                <kbd>C</kbd>
              </dt>
              <dd>
                {mode === 'choose' &&
                  `on a change, have ${CHECKER_NAME} check your decision before it goes live, or not after all; `}
                on a rule, open the item it came from in a new tab
              </dd>
              <dt>
                <kbd>P</kbd>
              </dt>
              <dd>
                on an addition, choose where it goes on its page, or on a
                change, move the listing: type to find a listing, <kbd>↑</kbd>{' '}
                <kbd>↓</kbd> and <kbd>Enter</kbd> puts it after that one
              </dd>
              <dt>
                <kbd>N</kbd>
              </dt>
              <dd>step the Newsletter hold to its next choice</dd>
              <dt>
                <kbd>E</kbd>
              </dt>
              <dd>
                on a change, edit a field it does not touch: type to find the
                field, <kbd>↑</kbd> <kbd>↓</kbd> and <kbd>Enter</kbd> opens it
              </dd>
              <dt>
                <kbd>S</kbd>
              </dt>
              <dd>open the listing&apos;s link in a new tab</dd>
              <dt>
                <kbd>Q</kbd>
              </dt>
              <dd>
                open where it came from: the post Comb found it in, or the email
                or Discord message
              </dd>
              <dt>
                <kbd>D</kbd>
              </dt>
              <dd>
                open the listing&apos;s card on the live site (the page tag up
                top), copying its name
              </dd>
              <dt>
                <kbd>U</kbd>
              </dt>
              <dd>undo the last decision</dd>
              <dt>
                <kbd>T</kbd>
              </dt>
              <dd>today&apos;s decisions, and back to the queue</dd>
              {looksBack && (
                <>
                  <dt>
                    <kbd>V</kbd>
                  </dt>
                  <dd>
                    what the team did without a check, and back to the queue;{' '}
                    <kbd>Tab</kbd> there goes to the next new one
                  </dd>
                </>
              )}
              <dt>
                <kbd>B</kbd>
              </dt>
              <dd>
                on a declined addition opened from the search, bring it back:
                the listing is rebuilt if it was deleted, and the item is open
                again. On someone else&apos;s suggestion, send it back to them
                with your note to change; <ModKey /> <kbd>Enter</kbd> in the
                note box does the same
              </dd>
              <dt>
                <kbd>A</kbd> / <kbd>R</kbd> / <kbd>V</kbd>
              </dt>
              <dd>
                when a new rule pops up, apply it / reject it, then a number
                picks the reason / view it on the Rules tab; Esc puts it away,
                and other keys wait until it has gone
              </dd>
              <dt>
                <ModKey /> <kbd>Z</kbd>
              </dt>
              <dd>
                undo the last change to a field or reply, or the last decision
                if that came later
              </dd>
              <dt>
                <ModKey /> <kbd>⇧</kbd> <kbd>Z</kbd>
              </dt>
              <dd>put back the change that was just undone</dd>
              <dt>
                <kbd>Enter</kbd>
              </dt>
              <dd>finish a text box, keeping what you typed</dd>
              <dt>
                <kbd>⇧</kbd> <kbd>Enter</kbd>
              </dt>
              <dd>a new line in a text box</dd>
              <dt>
                <kbd>Esc</kbd>
              </dt>
              <dd>cancel</dd>
            </dl>
          </div>
        </div>
      )}
    </div>
  )
}

/** A suggestion's colour class (suggestTone): teal go, red no, amber
 *  later, as Fable's verdicts. */
const TONE_CLASS = {
  go: styles.toneGo,
  no: styles.toneNo,
  later: styles.toneLater,
} as const

/** A decision's color: amber while the listing is held for its week's
 *  notice, as it is not on the site yet. */
function decidedTone(
  did: SuggestDid,
  item: QueueItem
): keyof typeof TONE_CLASS {
  return heldForNotice(item) ? 'later' : suggestTone(did)
}

/** The icon beside a suggestion's call, as on its button. */
function suggestIcon(did: SuggestDid): string {
  if (did === 'accept') return ICON.check
  if (did === 'later') return ICON.clock
  if (did === 'delete') return ICON.trash
  return ICON.x
}

/** "Rob suggests Publish", "Rob asked", "Bryce answered", "Bryce sent it
 *  back" on a list row (queue-suggest.ts); "You …" on the suggester's own
 *  rows. */
function ForBryceTag({
  fb,
  item,
  bare = false,
}: {
  fb: ForBryce
  item: QueueItem
  /** Under a heading that names them: a suggestion is its call alone
   *  ("Publish"). */
  bare?: boolean
}) {
  const me = useContext(MeContext)
  const mine = fb.by !== null && fb.by === me
  // Sent back: theirs to change, so an orange pill like a question's; on
  // the sender's own row, who has it.
  if (fb.kind === 'back') {
    const note = fb.suggested === null
    return (
      <span
        className={`${styles.withIcon} ${styles.forBryceTag} ${styles.forBryceCall} ${styles.toneAsk}`}
      >
        <Icon src={note ? ICON.note : ICON.sendBack} size={12} />
        {mine
          ? rowNote(fb, item.type)
          : note
            ? `Note for ${firstName(fb.by)}`
            : `Sent back to ${firstName(fb.by)}`}
      </span>
    )
  }
  // A decision back to a teammate is news for them alone: on anyone else's
  // row the decision shows for itself.
  if (fb.kind === 'decided') {
    if (!mine) return null
    return (
      <span
        className={`${styles.withIcon} ${styles.forBryceTag} ${styles.forBryceCall} ${TONE_CLASS[decidedTone(fb.did, item)]}`}
      >
        <Icon src={ICON.person} size={12} />
        {rowNote(fb, item.type, heldForNotice(item))}
      </span>
    )
  }
  const text = rowNote(fb, item.type)
  // A suggestion is a pill in its call's colour, so a Reject and an Apply
  // tell apart at a glance; a question is an orange pill.
  const call = `${styles.forBryceCall} ${
    fb.kind === 'suggest' ? TONE_CLASS[suggestTone(fb.did)] : styles.toneAsk
  }`
  return (
    <span
      className={`${styles.withIcon} ${styles.forBryceTag} ${call}`}
      title={bare ? text : undefined}
    >
      <Icon
        src={
          fb.kind !== 'ask'
            ? ICON.person
            : item.type === 'Rule' && !fb.answer
              ? ICON.note
              : ICON.question
        }
        size={12}
      />
      {bare && fb.kind === 'suggest'
        ? suggestWord(fb.did, item.type, fb.weeks)
        : mine && fb.kind === 'suggest'
          ? `You suggest ${suggestWord(fb.did, item.type, fb.weeks)}`
          : mine && fb.kind === 'ask' && !fb.answer
            ? item.type === 'Rule'
              ? `Your note for ${CHECKER_NAME}`
              : `You asked ${CHECKER_NAME}`
            : text}
    </span>
  )
}

/** "Rob needs this first": a rule his item waits on (queue-rule-held.ts). */
function neededLabel(item: QueueItem): string {
  if (item.ruleMark?.own) return 'You need this first'
  const who = item.ruleMark?.name
  return `${who ? firstName(who) : 'A teammate'} needs this first`
}

/** A folded heading (or another kind's tab) holds a row with a teal bar. */
function FableDot({ mark }: { mark: FableMark | null }) {
  if (!mark) return null
  return (
    <span
      className={`${styles.fableDot} ${mark === 'answering' ? styles.fableDotLive : ''}`}
      title={FABLE_MARK_TITLE[mark]}
    />
  )
}

/** On a row that came back from "Review again": since when. */
function BackTag({ item }: { item: QueueItem }) {
  const back = backFrom(item)
  if (!back) return null
  return (
    <span
      className={styles.withIcon}
      title={`You set it aside on ${dayMonth(back.since)} to review again in ${weeksWord(back.weeks)}`}
    >
      <Icon src={ICON.clock} size={12} />
      Back from{' '}
      {new Date(back.since).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
      })}
    </span>
  )
}

/** On an open row he asked the submitter a question about: where that
 *  stands (queue-asked.ts). */
function AskedTag({ item }: { item: QueueItem }) {
  const me = useContext(MeContext)
  const state = isOpen(item) ? askedNow(item) : null
  const asked = item.asked
  if (!state || !asked) return null
  if (state === 'answered') {
    return (
      <span className={`${styles.withIcon} ${styles.urgentTag}`}>
        <Icon src={ICON.requests} size={12} />
        {ANSWERED_LABEL}
      </span>
    )
  }
  if (state === 'draft') {
    return (
      <span
        className={styles.withIcon}
        title={`${questionDraft(asked, me)}. Once it is sent, this item waits out of the way until they answer.`}
      >
        <Icon src={ICON.mail} size={12} />
        Question not sent
      </span>
    )
  }
  const sent = asked.sentAt as string
  const ends = waitEnds(asked, addedDates(item))
  return state === 'waiting' ? (
    <span
      className={styles.withIcon}
      title={`You asked them a question on ${dayMonth(sent)}. It comes back when ${asked.elsewhere ? 'you paste their answer into the chat' : 'they answer'}${ends ? `, or on ${dayMonth(ends)} if they don't` : ''}.`}
    >
      {/* Asked outside email: the plane, as on the item, not the envelope. */}
      <Icon src={asked.elsewhere ? ICON.sent : ICON.mail} size={12} />
      Asked {askedDay(sent)}
    </span>
  ) : (
    <span
      className={`${styles.withIcon} ${styles.urgentTag}`}
      title={`You asked them a question on ${dayMonth(sent)} and they haven't answered.`}
    >
      <Icon src={ICON.timer} size={12} />
      No answer since {askedDay(sent)}
    </span>
  )
}

/** On an open row whose date went by (queue-passed.ts). */
function PassedTag({ item }: { item: QueueItem }) {
  const note = passedBlock(item) ?? passedNote(item)
  if (!note || !isOpen(item)) return null
  return (
    <span className={styles.withIcon} title={note}>
      <Icon src={ICON.clock} size={12} />
      Passed
    </span>
  )
}

/** Top of the list: what the daily check took out this past week, each
 *  linked to its record, with a cross that hides the line until the next
 *  one is taken out. */
function TakenOutLine({
  items,
  onClose,
}: {
  items: TakenOut[]
  onClose: () => void
}) {
  return (
    <div className={styles.takenOut} role="status">
      <div className={styles.takenOutHead}>
        <span className={styles.withIcon}>
          <Icon src={ICON.clock} size={12} />
          Taken out by the daily check · {items.length}
        </span>
        <button
          className={styles.searchClear}
          title="Hide this until something else is taken out"
          aria-label="Hide"
          onClick={onClose}
        >
          <Icon src={ICON.x} size={12} />
        </button>
      </div>
      <p className={styles.note}>Their date went by before you decided them.</p>
      <ul className={styles.takenOutList}>
        {items.map(t => (
          <li key={t.id}>
            {t.link ? (
              <a href={t.link} target="_blank" rel="noreferrer">
                {t.title}
              </a>
            ) : (
              t.title
            )}
            <span className={styles.note}>
              {t.page ? ` · ${t.page}` : ''} · {t.how} on {t.day}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Top of a check-first teammate's list: their suggestions decided just
 *  as they suggested, each opening its item, with one Got it that clears
 *  them all (queue-suggest.ts, plainConfirm). */
const CONFIRMED_SHOWN = 8
function ConfirmedLine({
  items,
  nameOf,
  busy,
  error,
  onOpen,
  onGotIt,
}: {
  items: QueueItem[]
  nameOf: (item: QueueItem) => string
  busy: boolean
  error: string | null
  onOpen: (item: QueueItem) => void
  onGotIt: () => void
}) {
  const [all, setAll] = useState(false)
  const shown = all ? items : items.slice(0, CONFIRMED_SHOWN)
  return (
    <div className={`${styles.takenOut} ${styles.confirmedLine}`} role="status">
      <div className={styles.takenOutHead}>
        <span className={styles.withIcon}>
          <Icon src={ICON.check} size={12} />
          {CHECKER_NAME} went with your suggestion · {items.length}
        </span>
        <button className={styles.ghost} disabled={busy} onClick={onGotIt}>
          {busy ? 'Clearing…' : 'Got it'}
        </button>
      </div>
      <p className={styles.note}>
        Decided as you suggested, with nothing changed.
      </p>
      <ul className={styles.takenOutList}>
        {shown.map(item => {
          const fb = item.forBryce
          return (
            <li key={item.id}>
              <button
                className={styles.confirmedOpen}
                onClick={() => onOpen(item)}
              >
                {nameOf(item)}
              </button>
              {fb?.kind === 'decided' && (
                <span className={styles.note}>
                  {' · '}
                  {decidedWord(
                    fb.did,
                    item.type,
                    fb.weeks,
                    heldForNotice(item)
                  )}{' '}
                  {ago(fb.at)}
                </span>
              )}
            </li>
          )
        })}
      </ul>
      {!all && items.length > CONFIRMED_SHOWN && (
        <button className={styles.historyAll} onClick={() => setAll(true)}>
          Show all {items.length}
        </button>
      )}
      {error && <p className={`${styles.note} ${styles.no}`}>{error}</p>}
    </div>
  )
}

function Row({
  item,
  face,
  active,
  working,
  waits = false,
  suggests = false,
  failed,
  fable = null,
  showPage = true,
  bareRule = false,
  showKind = false,
  search = null,
  hit,
  urgency,
  urgencyNote,
  underName = false,
  underNotice = false,
  onClick,
  onLogoError,
}: {
  item: QueueItem
  /** The name and picture it goes by now, as its card shows them. */
  face: ListFace
  active: boolean
  /** The decision on its way to Airtable, if one is. */
  working: Decision | null
  /** That decision waits for Fable's reply on the item first. */
  waits?: boolean
  /** That decision is a suggestion: several suggested at once wait their
   *  turn in the list (runTogether). */
  suggests?: boolean
  /** The last decision on it did not land (or was held, as the item had
   *  just been updated); the error is on the detail. */
  failed: 'failed' | 'updated' | null
  /** Fable is answering in its chat, or answered since it was last open. */
  fable?: FableMark | null
  /** Off under a page sub-head, which already names the page. */
  showPage?: boolean
  /** On under a rulebook sub-head, which already names the rulebook. */
  bareRule?: boolean
  /** On in search results, which mix additions, changes and rules. */
  showKind?: boolean
  /** The search in the box, if any: its words are marked in the name. */
  search?: SearchQuery | null
  /** What the search matched here: an excerpt when it is off the row. */
  hit?: SearchHit
  /** In the Urgent section: why it can't wait ("Closes 10 Oct"). */
  urgency?: Urgency
  /** Its tooltip: the page's visitors behind its place in the list. */
  urgencyNote?: string
  /** In From Rob: the heading says who suggested it, so the row gives the
   *  call alone, and Fable's verdict only when that differs. */
  underName?: boolean
  /** Under "Not live yet", so the row needn't say that too. */
  underNotice?: boolean
  onClick: () => void
  /** The link of the picture shown has stopped working. */
  onLogoError: (shown: string | null) => void
}) {
  const me = useContext(MeContext)
  const theirs =
    underName && item.forBryce?.kind === 'suggest' ? item.forBryce : null
  return (
    <button
      data-id={item.id}
      className={`${styles.row} ${active ? styles.rowActive : ''} ${working ? styles.rowBusy : ''} ${fable ? styles.rowFable : ''} ${fable === 'answering' ? styles.rowFableLive : ''}`}
      onClick={onClick}
    >
      {face.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={styles.rowLogo}
          src={face.logo}
          alt=""
          // An expired link: the list drops the picture (the plain box
          // shows) and asks for a fresh one.
          onError={() => onLogoError(face.logo)}
        />
      ) : (
        <span className={`${styles.rowLogo} ${styles.rowLogoEmpty}`}>
          <Icon src={rowIcon(item)} />
        </span>
      )}
      <span className={styles.rowBody}>
        <span className={styles.rowTitle}>
          <Marked
            text={bareRule ? bareRuleTitle(item) : face.name}
            search={search}
          />
        </span>
        <span className={styles.rowMeta}>
          {urgency ? (
            <span
              className={`${styles.withIcon} ${styles.urgentTag}`}
              title={urgencyNote}
            >
              <Icon src={ICON.clock} size={12} />
              {urgency.label}
            </span>
          ) : (
            item.pushback &&
            isOpen(item) && (
              <span className={`${styles.withIcon} ${styles.urgentTag}`}>
                <Icon src={ICON.requests} size={12} />
                {REPLIED_LABEL}
              </span>
            )
          )}
          <AskedTag item={item} />
          {item.forBryce && (
            <ForBryceTag
              fb={item.forBryce}
              item={item}
              bare={theirs !== null}
            />
          )}
          {!item.forBryce && item.ruleNeeded && (
            <span
              className={`${styles.withIcon} ${styles.forBryceTag} ${styles.forBryceCall} ${styles.toneAsk}`}
            >
              <Icon src={ICON.person} size={12} />
              {neededLabel(item)}
            </span>
          )}
          <BackTag item={item} />
          <PassedTag item={item} />
          {showKind && <span>{KIND_WORD[item.type]}</span>}
          {/* Not "Teach" on a rule: every rule is one (11 Dec 2026). */}
          {sourceWord(item) && !isRule(item) && <span>{sourceWord(item)}</span>}
          {/* A rule's page is only where it was taught (see Detail). */}
          {showPage && item.page && !isRule(item) && (
            <span>{pageLabel(item)}</span>
          )}
          {/* A decision (in search results) says what was done, not
              what Fable thought. */}
          {!isOpen(item) ? (
            <>
              <span className={`${styles.withIcon} ${doneTone(item)}`}>
                <Icon src={doneIcon(item)} size={12} />
                {underNotice && item.notice
                  ? noticeStep(item.notice, me)
                  : doneLabel(item, me)}
              </span>
              <span>{ago(decidedAtOf(item))}</span>
              <DecidedBy item={item} />
            </>
          ) : (
            item.verdict &&
            !(theirs && sameCall(theirs.did, item.verdict)) && (
              <span className={`${styles.withIcon} ${verdictClass(item)}`}>
                <Icon src={verdictIcon(item)} size={12} />
                {theirs ? `Fable: ${item.verdict}` : item.verdict}
              </span>
            )
          )}
          {item.status === 'Revising' && (
            <span className={styles.withIcon}>
              <Icon src={ICON.timer} size={12} />
              revising
            </span>
          )}
          {item.reopening && <ReopeningTag reopening={item.reopening} />}
          {working && waits && (
            <span className={styles.withIcon}>
              <Icon src={ICON.timer} size={12} />
              after Fable’s reply
            </span>
          )}
          {working && !waits && (
            <span className={styles.withIcon}>
              <span className={styles.spinner} />
              {suggests
                ? 'suggesting'
                : workingLabel(item, working).replace('…', '').toLowerCase()}
            </span>
          )}
          {failed && !working && (
            <span
              className={`${styles.withIcon} ${failed === 'failed' ? styles.no : styles.maybe}`}
            >
              <Icon
                src={failed === 'failed' ? ICON.x : ICON.reopen}
                size={12}
              />
              {failed}
            </span>
          )}
        </span>
        {hit?.excerpt && (
          <span className={styles.rowExcerpt}>
            <span className={styles.rowExcerptLabel}>{hit.excerpt.label}</span>
            <Marked text={hit.excerpt.text} marks={hit.excerpt.marks} />
          </span>
        )}
      </span>
    </button>
  )
}

/** A past decision in the search results: one quiet line – the name, what
 *  was decided and when – with no logo or excerpt, so the live matches
 *  above stay the loud part. */
function EarlierRow({
  item,
  name,
  active,
  search,
  onClick,
}: {
  item: QueueItem
  /** What it goes by now (faceOf). */
  name: string
  active: boolean
  search: SearchQuery | null
  onClick: () => void
}) {
  const me = useContext(MeContext)
  return (
    <button
      data-id={item.id}
      className={`${styles.earlierRow} ${active ? styles.earlierRowActive : ''}`}
      onClick={onClick}
      title={`${KIND_WORD[item.type]}${item.page ? ` · ${pageLabel(item)}` : ''}`}
    >
      <span className={styles.earlierName}>
        <Marked text={name} search={search} />
      </span>
      <span className={styles.earlierWhat}>
        {doneLabel(item, me)} · {ago(decidedAtOf(item))}
        <DecidedBy item={item} lead=" · " />
      </span>
    </button>
  )
}

/** A listing the search's words found, in the Listings group: one quiet
 *  line like a past decision's – its name, page and state – and, when some
 *  words are not in its name, where they are. */
function ListingMatchRow({
  match,
  active,
  search,
  onClick,
}: {
  match: ListingMatch
  active: boolean
  search: SearchQuery | null
  onClick: () => void
}) {
  return (
    <button
      data-id={match.record}
      className={`${styles.earlierRow} ${styles.earlierRowWrap} ${active ? styles.earlierRowActive : ''}`}
      onClick={onClick}
      title={LISTING_STATE_NOTE[match.state]}
    >
      <span className={styles.earlierName}>
        <Marked text={match.name || 'No name'} search={search} />
      </span>
      <span className={styles.earlierWhat}>
        {listingPageLabel(match)} · {LISTING_STATE_LABEL[match.state]}
      </span>
      {match.excerpt && (
        <span className={styles.earlierExcerpt}>
          <span className={styles.rowExcerptLabel}>{match.excerpt.label}</span>
          <Marked text={match.excerpt.text} marks={match.excerpt.marks} />
        </span>
      )}
    </button>
  )
}

/** Where a found listing stands, in the words and mark the list uses for
 *  a decision: teal with a tick only when it is on the site. */
function ListingStateTag({ listing }: { listing: FoundListing }) {
  return (
    <span
      className={`${styles.withIcon} ${listing.state === 'published' ? styles.yes : ''}`}
      title={LISTING_STATE_NOTE[listing.state]}
    >
      {listing.state !== 'unpublished' && (
        <Icon
          src={listing.state === 'published' ? ICON.check : ICON.x}
          size={12}
        />
      )}
      {LISTING_STATE_LABEL[listing.state]}
    </span>
  )
}

/** The listing's logo: the first picture of its Logo field, or of any
 *  picture field when it has none by that name. */
function listingLogo(listing: FoundListing): string | null {
  const fields = Object.entries(listing.attachments)
  const pick = fields.find(([k]) => /logo/i.test(k)) ?? fields[0]
  return pick?.[1][0]?.url ?? null
}

/** The listing a searched record id belongs to, as a row of the results:
 *  its logo and name, then its page and whether it is on the site. */
function ListingRow({
  listing,
  active,
  onClick,
}: {
  listing: FoundListing
  active: boolean
  onClick: () => void
}) {
  const logo = listingLogo(listing)
  const [logoDead, setLogoDead] = useState(false)
  return (
    <button
      data-id={listing.record}
      className={`${styles.row} ${active ? styles.rowActive : ''}`}
      onClick={onClick}
    >
      {logo && !logoDead ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={styles.rowLogo}
          src={logo}
          alt=""
          onError={() => setLogoDead(true)}
        />
      ) : (
        <span className={`${styles.rowLogo} ${styles.rowLogoEmpty}`}>
          <Icon src={ICON.table} />
        </span>
      )}
      <span className={styles.rowBody}>
        <span className={styles.rowTitle}>{listing.name || 'No name'}</span>
        <span className={styles.rowMeta}>
          <span>{listingPageLabel(listing)}</span>
          <ListingStateTag listing={listing} />
        </span>
      </span>
    </button>
  )
}

/** A listing the search found (or a pasted record id), in the pane: the
 *  site's own card for it and every field as Airtable holds it now, each a
 *  click from being edited (Bryce, 22 Dec 2026: "make it so that we can
 *  edit records in queue so that we don't have to go into Airtable"). A
 *  saved field goes straight onto the listing, live or not, as one fixed
 *  from Done today does; one that could not be saved keeps the words typed.
 *  Hide? is one of the fields (Bryce, 30 Dec 2026: "I can't see the hide
 *  field"): ticked, the listing is off its page. Publish? is not: the
 *  Queue's own decisions set that. The page tag opens its card on the site and the link its
 *  record in Airtable. */
function ListingFound({
  listing,
  byId,
  earlier,
  canEdit,
  editing,
  onEditing,
  unsaved,
  onUnsaved,
  onSave,
  onPicture,
  placeFocus,
  claimed,
  onMovedOther,
  onOpen,
}: {
  listing: FoundListing
  /** Found by a record id typed or pasted, not picked from the Listings
   *  group of a search for words. */
  byId: boolean
  /** How many earlier decisions the same search lists on the left. */
  earlier: number
  canEdit: boolean
  /** The field open for typing; the page holds it, for its Esc. */
  editing: string | null
  onEditing: (field: string | null) => void
  /** What was typed and could not be saved, and why. */
  unsaved: UnsavedListing | null
  /** The typed words still to keep; none drops the lot. */
  onUnsaved: (edits: Record<string, string>) => void
  /** Writes these fields onto the listing: the words as typed, and in the
   *  shape Airtable takes. Resolves once it is done, to why it was not
   *  saved, or null. */
  onSave: (
    texts: Record<string, string>,
    edits: Record<string, unknown>
  ) => Promise<string | null>
  onPicture: (field: string, urls: string[]) => void
  /** Bumped by P: open the Position list. */
  placeFocus: number
  /** For the map strip of a /map listing: places held in open items'
   *  edits, and another listing moved on it. */
  claimed: Record<string, Spot>
  onMovedOther: (record: string) => void
  /** Opens a Queue item about this listing, from a line of its history. */
  onOpen: (row: QueueItem) => void
}) {
  const nav =
    Object.values(SITE_PAGES).find(p => p.path === listing.page) ?? null
  const site = listingSiteUrl(listing)
  const recurring = listing.table === RECURRING_TABLE
  // Values on their way to Airtable show at once.
  const [saving, setSaving] = useState<Record<string, unknown>>({})
  const shownFields = { ...listing.fields, ...saving }
  const save = async (
    texts: Record<string, string>
  ): Promise<string | null> => {
    const edits = coerceEdits(
      texts,
      listing.fields,
      new Map(listing.schema.map(f => [f.name, f]))
    )
    setSaving(prev => ({ ...prev, ...edits }))
    const failed = await onSave(texts, edits)
    setSaving(prev => {
      const next = { ...prev }
      // A newer value for the same field is still on its way.
      for (const [k, v] of Object.entries(edits)) {
        if (next[k] === v) delete next[k]
      }
      return next
    })
    return failed
  }
  // A new Grant min or max takes the card's wording with it, as everywhere.
  const fix = (field: string, text: string) =>
    void save(withGrantWords({}, { [field]: text }, shownFields))
  const typed = unsaved?.edits ?? {}
  const placeable = listing.state === 'published' && keepsOrder(listing.schema)
  // A /map listing's place is the map strip, in place of its x and y.
  const mapped = sitsOnMap(listing.table)
  // A community's is its pin, in place of its Latitude and Longitude.
  const pinned = pinnedOf(listing.table, shownFields, typed)
  const placeRef = useRef<PlaceOnMap | null>(null)
  const saveAgain = () => {
    if (!mapped || !SPOT_FIELDS.every(k => k in typed)) return void save(typed)
    // Its place goes through the strip, which keeps the Undo.
    const rest = Object.fromEntries(
      Object.entries(typed).filter(([k]) => k !== 'x' && k !== 'y')
    )
    if (Object.keys(rest).length > 0) void save(rest)
    placeRef.current?.(spotOf({}, typed))
  }
  const fields = {
    // What the field list reads of an item; Applied, as nothing is waiting.
    item: {
      id: listing.record,
      isListing: true,
      page: listing.page,
      targetTable: listing.table,
      status: 'Applied' as const,
    },
    fields: shownFields,
    schema: listing.schema,
    onImage: onPicture,
    d: { ...FRESH, editing, edits: typed },
    setD: (patch: Partial<Draft>) => {
      if (patch.editing !== undefined) onEditing(patch.editing)
      if (patch.edits) onUnsaved(patch.edits)
    },
    readOnly: !canEdit,
    onFix: canEdit ? fix : null,
    omit: [
      ...(placeable ? [SORT_FIELD] : []),
      ...(mapped ? SPOT_FIELDS : []),
      ...(hasPins(listing.table) ? PIN_FIELDS : []),
      // In its own place above the name (NewsletterHold.tsx).
      ...listing.schema.filter(f => isHoldField(f.name)).map(f => f.name),
      // Links to other records have no editor.
      ...listing.schema
        .filter(f => f.type === 'multipleRecordLinks')
        .map(f => f.name),
    ],
  }
  const page = nav ? (
    <PageTagBody nav={nav} recurring={recurring} />
  ) : (
    listingPageLabel(listing)
  )
  const hold = holdField(listing.schema)
  return (
    <div className={styles.detailInner}>
      <div className={styles.detailMain}>
        <div className={styles.detailHead}>
          <div className={styles.pills}>
            <span className={styles.source}>
              <Icon src={ICON.table} size={12} />
              Listing
            </span>
            <a
              className={nav ? styles.pageNav : styles.pageTag}
              href={
                site ??
                `https://aisafety.com${listing.page}${recurring ? '?view=recurring' : ''}`
              }
              target="_blank"
              rel="noreferrer"
              title={
                site
                  ? 'Opens the live card'
                  : 'Opens the page; this listing is not on it'
              }
            >
              {page}
            </a>
            <span className={styles.listingState}>
              <ListingStateTag listing={listing} />
            </span>
            <div className={styles.links}>
              {listing.airtable && (
                <a
                  href={listing.airtable}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.withIcon}
                >
                  <Icon src={linkIcon(listing.airtable)} size={12} />
                  {linkLabel(listing.airtable)}
                </a>
              )}
            </div>
          </div>
          <p className={styles.found}>
            {byId
              ? 'Found by its record ID, as it is in Airtable now.'
              : 'Found by the search, as it is in Airtable now.'}{' '}
            Nothing in the Queue is waiting on it
            {earlier > 0
              ? `; the ${earlier === 1 ? 'earlier decision' : `${earlier} earlier decisions`} on it ${earlier === 1 ? 'is' : 'are'} on the left`
              : ''}
            .
          </p>
        </div>
        <div className={styles.cardRow}>
          <SitePreview
            table={listing.table}
            record={listing.record}
            edits={{}}
          />
          <Fields
            part="main"
            lead={
              hold && (
                <NewsletterHold
                  value={typed[hold.name] ?? shownFields[hold.name]}
                  choices={hold.choices ?? []}
                  canEdit={canEdit}
                  marks={
                    hold.name in typed && (
                      <em className={styles.edited}>edited</em>
                    )
                  }
                  onPick={to => fix(hold.name, to)}
                />
              )
            }
            {...fields}
          />
        </div>
        {placeable && (
          <Position
            // Read again once a move is saved: it moved others too.
            key={String(listing.fields[SORT_FIELD])}
            table={listing.table}
            record={listing.record}
            name={listing.name}
            logo={listingLogo(listing)}
            category={categoryOf(listing.table, listing.schema, {
              ...shownFields,
              ...typed,
            })}
            value={
              SORT_FIELD in typed ? typed[SORT_FIELD] : shownFields[SORT_FIELD]
            }
            edited={SORT_FIELD in typed}
            canEdit={canEdit}
            tag="This"
            focusTick={placeFocus}
            onChange={sort => {
              if (sort !== sortValue(shownFields[SORT_FIELD])) {
                fix(SORT_FIELD, String(sort))
              }
            }}
          />
        )}
        <Fields part="rest" {...fields} />
        {mapped && (
          <MapSpot
            record={listing.record}
            {...pinOf(shownFields, typed, listing.name)}
            item={listing.record}
            spot={spotOf(shownFields, typed)}
            stored={spotOf(listing.fields, {})}
            edited={SPOT_FIELDS.some(k => k in typed)}
            claimed={claimed}
            canEdit={canEdit}
            onSave={to => save(spotEdits(to))}
            placeRef={placeRef}
            onMovedOther={onMovedOther}
          />
        )}
        {pinned && (
          <PinSpot
            {...pinned}
            item={listing.record}
            record={listing.record}
            name={listing.name}
            stored={pinOn(listing.fields, {})}
            edited={PIN_FIELDS.some(k => k in typed)}
            canEdit={canEdit}
            onSave={to => save(pinEdits(to))}
          />
        )}
        {unsaved && (
          <p className={styles.error} role="alert">
            Not saved: {unsaved.error}{' '}
            <span className={styles.oneLine}>
              <button className={styles.linkButton} onClick={saveAgain}>
                Save again
              </button>
              {' · '}
              <button
                className={styles.linkButton}
                onClick={() => onUnsaved({})}
              >
                Discard
              </button>
            </span>
          </p>
        )}
        <History
          key={`history:${listing.record}`}
          item={null}
          record={listing.record}
          changed={listing}
          onOpen={onOpen}
        />
      </div>
    </div>
  )
}

/** How many of the latest lines show before "Show all"; a line with
 *  something somebody wrote, or what a decider changed, always does. */
const HISTORY_SHOWN = 6

/** Everything written and done about the listing in the Queue, one timeline,
 *  oldest first (queue-timeline.ts; Rob, 30 Dec 2026). What somebody wrote
 *  is laid out as the page lays out a Discord message (Said); what was only
 *  done is a quiet line between (Bryce, 18 Nov 2026: "Stamp each change with
 *  who made it … a name and an undo on each record"): every Publish, Apply,
 *  Reject, edit after the decision and Undo, and every change Fable made
 *  from an item's chat. Last on the item, under the listing (Bryce, 30 Dec
 *  2026: "move it back to the bottom"), and unfolded only when it has words
 *  the card does not show. A line from another item of the same listing
 *  opens that item, where its Undo or Reopen is. A decision with nobody on
 *  record (made before 18 Nov 2026, or outside the page) shows without a
 *  name. It is history on the listing, never a list of what one person did.
 *  Nothing shows until there is a line to show. */
function History({
  item,
  record,
  changed,
  boxOpen = false,
  onOpen,
}: {
  /** The item on show; null on a listing found by its record id. */
  item: QueueItem | null
  /** The listing, when there is one: its other Queue items are read too. */
  record: string | null
  /** A listing the search found, as it was last read: a new one means it
   *  was edited, so its history is read again. */
  changed?: FoundListing
  /** The card's box is on show, with any words not sent yet in it. */
  boxOpen?: boolean
  onOpen: ((row: QueueItem) => void) | null
}) {
  const [others, setOthers] = useState<QueueItem[]>([])
  // Edits made where the search found it, which no Queue item holds.
  const [edits, setEdits] = useState<HistoryEntry[]>([])
  const [all, setAll] = useState(false)
  // Read again once anything has been decided on the item on show.
  const version = item
    ? `${item.status}/${item.decidedAt}/${item.reviewAgainOn}/${item.history?.length ?? 0}`
    : ''
  useEffect(() => {
    if (!record) return
    let live = true
    fetch(`/api/admin/queue?history=${encodeURIComponent(record)}`, {
      cache: 'no-store',
    })
      .then(res => {
        if (!res.ok) throw new Error(`history read failed: ${res.status}`)
        return res.json() as Promise<{
          items?: QueueItem[]
          edits?: HistoryEntry[]
        }>
      })
      .then(data => {
        if (!live) return
        setOthers(data.items ?? [])
        setEdits(data.edits ?? [])
      })
      // The item's own lines still show; only the listing's other items
      // are missing, and the next open reads them again.
      .catch(e => console.warn('[admin-queue]', e))
    return () => {
      live = false
    }
  }, [record, version, changed])
  const rows = useMemo(() => {
    const byId = new Map<string, QueueItem>()
    for (const o of others) {
      if (record && o.targetRecord === record) byId.set(o.id, o)
    }
    // The page's own copy of the item on show is the fresher one.
    if (item) byId.set(item.id, item)
    return byId
  }, [others, item, record])
  const lines = useMemo(
    () =>
      timeline([
        ...[...rows.values()].map(r =>
          // Why the item on show was rejected is in the bar at its foot.
          r === item
            ? { ...timelineRow(r), rejectReason: null }
            : timelineRow(r)
        ),
        ...(record && edits.length > 0 ? [editsRow(record, edits)] : []),
      ]),
    [rows, record, edits, item]
  )
  const more = useMemo(() => {
    const card = item
      ? cardWords(
          timelineRow(item),
          isOpen(item) || Boolean(setAsideUntil(item))
        )
      : new Set<string>()
    return saysMore(lines, card)
  }, [lines, item])
  // Typed on this item in this browser and never sent: nobody else can see
  // it, which its author may not know.
  const [typed] = useKeptWords(boxKey(item?.id ?? ''))
  const unsent = item && !boxOpen ? typed.trim() : ''
  if (lines.length === 0 && !unsent) return null
  const shown = all
    ? lines
    : lines.filter(
        (l, i) => hasWords(l) || l.changes || i >= lines.length - HISTORY_SHOWN
      )
  return (
    <details
      className={`${styles.findingMore} ${styles.history}`}
      open={more || Boolean(unsent)}
    >
      <summary>Notes and history</summary>
      <ul className={styles.historyList}>
        {shown.map((l, i) => {
          const row = rows.get(l.row)
          const elsewhere = row && l.row !== item?.id ? row : null
          const { who, what } = lineHeading(l)
          // An edit's own line says what moved or which picture changed.
          const changes = listedChanges(l.changes ?? []).filter(
            c => l.suggested || !c.words
          )
          return (
            <li
              key={`${l.row}/${l.at}/${l.did}/${i}`}
              className={
                hasWords(l) || changes.length > 0
                  ? styles.historyWords
                  : undefined
              }
            >
              <div className={styles.historyLine}>
                <span className={styles.historyWhat}>
                  {who && <span className={styles.historyWho}>{who}</span>}{' '}
                  {what}
                </span>
                <span
                  title={
                    l.recorded
                      ? whenLabel(l.at)
                      : 'Nobody is on record for this one: it was decided before 18 November 2026, or outside the Queue'
                  }
                >
                  {dayMonthYear(l.at)}
                </span>
                {elsewhere && onOpen && (
                  <button
                    className={styles.linkButton}
                    onClick={() => onOpen(elsewhere)}
                    title={`Opens that item: ${elsewhere.title}`}
                  >
                    {item ? 'On another item' : 'Open the item'}
                  </button>
                )}
              </div>
              {l.note && (
                <div className={styles.messageBody}>{linkify(l.note)}</div>
              )}
              {l.lost && (
                <p className={styles.note}>
                  The Queue did not keep the words before 22 December 2026.
                </p>
              )}
              <NotePictures pictures={l.pictures} />
              {changes.length > 0 && (
                <DecidedChanges
                  title={
                    l.suggested
                      ? `Changed from ${firstName(l.suggested.by)}\u2019s`
                      : null
                  }
                  changes={changes}
                  theirs={l.suggested ? firstName(l.suggested.by) : 'Before'}
                  decider={l.suggested ? firstName(l.by) : 'After'}
                />
              )}
            </li>
          )
        })}
        {unsent && (
          <li className={styles.historyWords}>
            <p className={`${styles.note} ${styles.maybe}`}>
              You have not sent this. Only you can see it.
            </p>
            <div className={styles.messageBody}>{unsent}</div>
          </li>
        )}
      </ul>
      {shown.length < lines.length && (
        <button className={styles.historyAll} onClick={() => setAll(true)}>
          Show all {lines.length}
        </button>
      )}
    </details>
  )
}

/** On its way back after Reopen (or their reply), or why it could not
 *  come back. */
function ReopeningTag({ reopening }: { reopening: Reopening }) {
  return (
    <span
      className={`${styles.withIcon} ${reopening.error ? styles.no : ''}`}
      title={reopening.error ?? undefined}
    >
      {reopening.error ? (
        <Icon src={ICON.x} size={12} />
      ) : (
        <span className={styles.spinner} />
      )}
      {reopeningLabel(reopening)}
    </span>
  )
}

/** Text with the stretches a search matched marked: given as `marks`, or
 *  found from the words of `search`. */
function Marked({
  text,
  search = null,
  marks,
}: {
  text: string
  search?: SearchQuery | null
  marks?: Array<[number, number]>
}) {
  const ranges = marks ?? (search ? markRanges(text, search.words) : [])
  if (!ranges.length) return <>{text}</>
  const out: React.ReactNode[] = []
  let at = 0
  ranges.forEach(([from, to], i) => {
    if (from > at) out.push(text.slice(at, from))
    out.push(
      <mark key={i} className={styles.mark}>
        {text.slice(from, to)}
      </mark>
    )
    at = to
  })
  if (at < text.length) out.push(text.slice(at))
  return <>{out}</>
}

function verdictClass(item: { verdict: Verdict | null }): string {
  if (item.verdict === 'Publish' || item.verdict === 'Fix') return styles.yes
  if (item.verdict === 'Unsure') return styles.maybe
  return styles.no
}

/** Opens a screenshot full size in a new tab. A browser opens no data:
 *  link in a tab (the local demo keeps them so), so one gets a copy of
 *  its bytes instead. */
function openPicture(src: string) {
  if (!src.startsWith('data:')) {
    window.open(src, '_blank', 'noopener')
    return
  }
  fetch(src)
    .then(res => res.blob())
    .then(b => window.open(URL.createObjectURL(b), '_blank', 'noopener'))
    .catch(e => console.warn('[admin-queue] screenshot not opened', e))
}

/** The screenshots that came with a note, a question or an answer
 *  (queue-note-pictures.ts), each opening full size. Nothing when there
 *  are none. */
function NotePictures({ pictures }: { pictures?: string[] }) {
  if (!pictures?.length) return null
  return (
    <div className={`${styles.chatFiles} ${styles.notePics}`}>
      {pictures.map((src, i) => (
        <button
          key={`${i}:${src.slice(-40)}`}
          type="button"
          className={`${styles.chatSentPic} ${styles.notePic}`}
          onClick={() => openPicture(src)}
          title="Open full size"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={`Screenshot ${i + 1}`} />
        </button>
      ))}
    </div>
  )
}

/** A screenshot pasted, dropped or picked into a note box, before it is
 *  sent: shrunk already, with a link this page made for its thumbnail. */
interface PastedPicture {
  id: number
  blob: Blob
  url: string
}
let nextPastedId = 1
// The ones in each box, while the page stays open: a browser keeps no
// pictures past a reload as it does words (keptWords.ts), but a look at
// another item loses none.
const keptPictures = new Map<string, PastedPicture[]>()

/** The screenshots waiting in a box, as an action takes them: nothing when
 *  there are none. */
async function pastedPayload(key: string): Promise<Record<string, unknown>> {
  const held = keptPictures.get(key) ?? []
  if (!held.length) return {}
  return {
    pictures: await Promise.all(
      held.map(async p => ({ data: await base64Of(p.blob) }))
    ),
  }
}

/** Sent from outside their box (sendTypedAnswer): they no longer wait. */
function dropPasted(key: string) {
  for (const p of keptPictures.get(key) ?? []) URL.revokeObjectURL(p.url)
  keptPictures.delete(key)
}

/** The screenshots waiting in a note box (Bryce, 15 Dec 2026: "I'd also
 *  like to be able to paste screenshots. And Rob should be able to as
 *  well"): each shrunk as Change a listing's are (picture-shrink.ts), at
 *  most NOTE_PICTURE_LIMITS.count, sent as base64 with the words. They
 *  wait under `key` when the box closes. */
function usePastedPictures(key: string) {
  const [pictures, setPictures] = useState(() => keptPictures.get(key) ?? [])
  const [error, setError] = useState<string | null>(null)
  const held = () => keptPictures.get(key) ?? []
  const hold = (next: PastedPicture[]) => {
    // The thumbnails' links go with the pictures.
    for (const p of held()) {
      if (!next.includes(p)) URL.revokeObjectURL(p.url)
    }
    if (next.length) keptPictures.set(key, next)
    else keptPictures.delete(key)
    setPictures(next)
  }
  const add = async (files: File[]) => {
    const images = files.filter(f => f.type.startsWith('image/'))
    if (!images.length) return
    setError(null)
    const room = NOTE_PICTURE_LIMITS.count - held().length
    if (images.length > room) {
      setError(
        `At most ${NOTE_PICTURE_LIMITS.count} screenshots go with one note.`
      )
    }
    const added: PastedPicture[] = []
    for (const file of images.slice(0, Math.max(0, room))) {
      try {
        const blob = await shrink(file)
        added.push({
          id: nextPastedId++,
          blob,
          url: URL.createObjectURL(blob),
        })
      } catch (e) {
        console.warn('[admin-queue] a screenshot was not added', e)
        setError(
          e instanceof Error && e.message.startsWith('That picture')
            ? e.message
            : `${file.name || 'That file'} is not a picture this can send.`
        )
      }
    }
    if (!added.length) return
    const next = [...held(), ...added]
    for (const p of next.slice(NOTE_PICTURE_LIMITS.count)) {
      URL.revokeObjectURL(p.url)
    }
    hold(next.slice(0, NOTE_PICTURE_LIMITS.count))
  }
  const remove = (id: number) => {
    setError(null)
    hold(held().filter(p => p.id !== id))
  }
  const clear = () => {
    hold([])
    setError(null)
  }
  const payload = () => pastedPayload(key)
  return {
    // Without any sent from outside the box meanwhile (dropPasted).
    pictures: pictures.filter(p => held().includes(p)),
    error,
    add,
    remove,
    clear,
    payload,
  }
}

/** A suggestion or a question on the item (queue-suggest.ts), above its
 *  fields: the call and the reason first, then what came with it. For
 *  someone with full edit it takes an answer to a question; for
 *  its author it offers Take back, or Got it once answered. Also the box a
 *  check-first person writes a question in. Nothing when there is neither. */
function ForBryceCard({
  item,
  asking,
  onAsking,
  onForBryce,
  focusTick,
  note = '',
  onNote,
  noteTick = 0,
  onSendBack,
  onAskFable,
  base = null,
}: {
  item: QueueItem
  /** The Ask box is open. */
  asking: boolean
  onAsking: (on: boolean) => void
  onForBryce: (
    action: ForBryceAction,
    extra?: Record<string, unknown>
  ) => Promise<string | null>
  /** Bumped by Z: the answer box takes the focus. */
  focusTick: number
  /** With full edit, on a suggestion: the note for its author that goes
   *  with the decision (the item's draft), and its setter. */
  note?: string
  onNote?: (note: string) => void
  /** Bumped when Send back was pressed with no note: the note box takes
   *  the focus and says what it needs. */
  noteTick?: number
  /** Send the suggestion back with the note (Cmd+Enter in the note box);
   *  absent where it can't be sent back. */
  onSendBack?: () => void
  /** Send Fable a message in the item's chat; absent with no chat. */
  onAskFable?: (text: string) => void
  /** What the listing holds without anyone's edits (a change's proposed
   *  values in), and its fields' types: what a suggestion's edits are shown
   *  against. Null until it is read. */
  base?: {
    fields: Record<string, unknown>
    types: Map<string, FieldInfo>
  } | null
}) {
  const mode = useContext(ModeContext)
  const me = useContext(MeContext)
  const teammates = useContext(TeamContext)
  // What is written in the box and not sent yet: still there after a look at
  // another item, or a reload (Bryce, 22 Dec 2026).
  const wordsKey = boxKey(item.id)
  const [text, setText] = useKeptWords(wordsKey)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Note for Rob: who it goes to, when there is more than one to pick from.
  const [to, setTo] = useState<string | null>(null)
  // Keep here was pressed: the note stays on the item (keptNote).
  const [keeping, setKeeping] = useState(false)
  // Ask Fable to carry on was pressed: the chat has it from here.
  const [askedFable, setAskedFable] = useState(false)
  // Screenshots pasted into the box, sent with what is written.
  const pasted = usePastedPictures(wordsKey)
  const pickRef = useRef<HTMLInputElement>(null)
  const answerRef = useRef<HTMLTextAreaElement>(null)
  const seenTick = useRef(focusTick)
  useEffect(() => {
    if (focusTick === seenTick.current) return
    seenTick.current = focusTick
    answerRef.current?.focus()
  }, [focusTick])
  // Send back needs the note: the box asks for it until something is in it.
  // A press from before this card opened (another item's) asks nothing.
  const noteRef = useRef<HTMLTextAreaElement>(null)
  const seenNoteTick = useRef(noteTick)
  const [quietTick, setQuietTick] = useState(noteTick)
  const needNote = noteTick !== quietTick
  useEffect(() => {
    if (noteTick === seenNoteTick.current) return
    seenNoteTick.current = noteTick
    noteRef.current?.focus()
  }, [noteTick])
  const fb = item.forBryce ?? null
  const send = async (
    action: ForBryceAction,
    extra: Record<string, unknown> = {},
    /** The words in it. */
    words?: string
  ) => {
    setBusy(true)
    setError(null)
    // The screenshots in the box go with what is written in it.
    let failed: string | null
    try {
      const pictures =
        action === 'ask' || action === 'answer' || action === 'note'
          ? await pasted.payload()
          : {}
      failed = await onForBryce(action, { ...extra, ...pictures })
    } catch (e) {
      console.warn('[admin-queue] screenshots not read', e)
      failed = 'A screenshot could not be read. Remove it and paste it again.'
    }
    setBusy(false)
    if (failed) {
      setError(failed)
      return
    }
    // Sent, so nothing waits in the box any more, unless something else was
    // written meanwhile. Taking a suggestion back sends none of it.
    if (words !== undefined && keptWords(wordsKey) === words) {
      setText('')
      pasted.clear()
    }
    onAsking(false)
  }
  const noteTo = noteTarget(item, mode, teammates)
  const noteFor = noteTo ? (to && teammates.includes(to) ? to : noteTo) : null
  // What each box sends: the question, the answer, or the note and who it
  // is for.
  const sendWords = (action: 'ask' | 'answer' | 'note', words: string) => {
    if (busy || !words.trim()) return
    void send(
      action,
      action === 'ask'
        ? { question: words }
        : action === 'answer'
          ? { answer: words }
          : { note: words, to: noteFor },
      words
    )
  }
  const box = (
    label: string,
    button: string,
    action: 'ask' | 'answer' | 'note'
  ) => (
    <>
      <DictatedBox
        boxRef={action === 'answer' ? answerRef : undefined}
        rows={3}
        value={text}
        disabled={busy}
        aria-label={label}
        placeholder={label}
        autoFocus={action !== 'answer'}
        onText={setText}
        onSubmit={words => sendWords(action, words)}
        does={action === 'answer' ? 'answers' : 'sends'}
        // A screenshot on the clipboard, or a picture dropped on the box,
        // goes with the words (usePastedPictures).
        onPaste={e => {
          const files = Array.from(e.clipboardData?.files ?? [])
          if (!files.some(f => f.type.startsWith('image/'))) return
          e.preventDefault()
          void pasted.add(files)
        }}
        onDragOver={e => {
          if (e.dataTransfer.types.includes('Files')) e.preventDefault()
        }}
        onDrop={e => {
          const files = Array.from(e.dataTransfer.files)
          if (!files.length) return
          e.preventDefault()
          void pasted.add(files)
        }}
        onCancel={action === 'answer' ? undefined : () => onAsking(false)}
        // In the box's corner, as in the chat box: the buttons below stay
        // on one line.
        corner={
          <button
            type="button"
            className={styles.chatAttach}
            disabled={
              busy || pasted.pictures.length >= NOTE_PICTURE_LIMITS.count
            }
            aria-label="Add a screenshot"
            title="Add a screenshot – or paste or drop one in the box"
            onClick={() => pickRef.current?.click()}
          >
            <Icon src="/images/icons/paperclip.svg" size={16} />
          </button>
        }
      />
      {pasted.pictures.length > 0 && (
        <div className={styles.chatFiles}>
          {pasted.pictures.map((p, i) => (
            <span key={p.id} className={styles.chatFileChip}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt="" className={styles.chatFileThumb} />
              <span className={styles.chatFileName}>Screenshot {i + 1}</span>
              <button
                type="button"
                className={styles.chatQuoteX}
                aria-label={`Remove screenshot ${i + 1}`}
                disabled={busy}
                onClick={() => pasted.remove(p.id)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      {pasted.error && (
        <p className={`${styles.note} ${styles.no}`}>{pasted.error}</p>
      )}
      <input
        ref={pickRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple
        hidden
        onChange={e => {
          void pasted.add(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}
      />
      <div className={styles.buttons}>
        <button
          className={`${styles.button} ${styles.primary}`}
          disabled={busy || !text.trim()}
          onClick={() => sendWords(action, text)}
        >
          {busy && !keeping ? 'Sending…' : button}
        </button>
        {/* The note without handing the item on: it stays where it is, and
            the note shows on it (Bryce, 15 Dec 2026: "Sometimes I don't
            want it actually to be sent to Rob. I want it to be left where
            it is."). */}
        {action === 'note' && (
          <button
            className={styles.button}
            disabled={busy || !text.trim()}
            title="Saves the note on the item and leaves it where it is"
            onClick={() => {
              setKeeping(true)
              void send('note', { note: text, keep: true }, text).finally(() =>
                setKeeping(false)
              )
            }}
          >
            {keeping ? 'Saving…' : 'Keep here'}
          </button>
        )}
        {action !== 'answer' && (
          <button
            className={styles.ghost}
            disabled={busy}
            onClick={() => onAsking(false)}
          >
            Cancel
          </button>
        )}
      </div>
    </>
  )
  // The Ask box: on an item with nothing on it, and under a send-back, an
  // answer or a decision too, where the question is a reply to it (Rob, 11
  // Dec 2026: "clicking 'Ask Bryce' now does nothing"). The server keeps
  // their own send-back and earlier questions with it (exchangeBefore).
  const replying =
    fb !== null && fb.by !== null && fb.by === me && fb.kind !== 'decided'
  // On a rule the same box is a note: it is all a teammate can do there.
  const noteOnRule = item.type === 'Rule'
  const askBox =
    asking && isTeammateMode(mode) && !isWaiting(fb) ? (
      <section className={`${styles.panel} ${styles.forBryce}`}>
        <h3 className={`${styles.forBryceHead} ${styles.withIcon}`}>
          <Icon src={noteOnRule ? ICON.note : ICON.question} size={12} />
          {replying ? 'Reply to' : noteOnRule ? 'Note for' : 'Ask'}{' '}
          {CHECKER_NAME}
        </h3>
        <p className={styles.note}>
          {replying
            ? `It goes to ${CHECKER_NAME} with what came before, and the answer comes back here.`
            : noteOnRule
              ? `${CHECKER_NAME} sees it on the rule, and any answer comes back here.`
              : `It waits in ${CHECKER_NAME}'s list until it is answered, and the answer comes back here.`}
        </p>
        {box(
          replying
            ? `Your reply to ${CHECKER_NAME}`
            : noteOnRule
              ? `Your note for ${CHECKER_NAME}`
              : `Your question for ${CHECKER_NAME}`,
          replying ? 'Reply' : noteOnRule ? 'Send' : 'Ask',
          'ask'
        )}
        {error && <p className={`${styles.note} ${styles.no}`}>{error}</p>}
      </section>
    ) : null
  // Note for Rob (Z): someone who decides hands an item nothing waits on
  // to a teammate, with a note (queue-suggest.ts, handedNote; Bryce, 14
  // Dec 2026: "I want to be able to add a note to some of these for Rob").
  const noteBox =
    asking && noteFor ? (
      <section className={`${styles.panel} ${styles.forBryce}`}>
        <h3 className={`${styles.forBryceHead} ${styles.withIcon}`}>
          <Icon src={ICON.note} size={12} />
          Note for {firstName(noteFor)}
        </h3>
        {teammates.length > 1 && (
          <div className={styles.chips}>
            {teammates.map(t => (
              <button
                key={t}
                className={`${styles.chip} ${t === noteFor ? styles.chipOn : ''}`}
                disabled={busy}
                onClick={() => setTo(t)}
              >
                {firstName(t)}
              </button>
            ))}
          </div>
        )}
        {box(
          `Your note for ${firstName(noteFor)}`,
          `Send to ${firstName(noteFor)}`,
          'note'
        )}
        {error && <p className={`${styles.note} ${styles.no}`}>{error}</p>}
      </section>
    ) : null
  // A note kept on the item (Keep here, keptNote): above the fields, for
  // everyone, while the item is open and nothing else is on it.
  const kept =
    !fb && (isOpen(item) || setAsideUntil(item))
      ? keptNote(item.history ?? [])
      : null
  const keptBox = kept ? (
    <section className={`${styles.panel} ${styles.forBryce}`}>
      <h3 className={`${styles.forBryceHead} ${styles.withIcon}`}>
        <Icon src={ICON.note} size={12} />
        {kept.by !== null && kept.by === me
          ? 'Your note'
          : `Note from ${firstName(kept.by)}`}
        <span className={styles.when}>{ago(kept.at)}</span>
      </h3>
      <p className={styles.quote}>{kept.note}</p>
      <NotePictures pictures={kept.pictures} />
    </section>
  ) : null
  // What was last said to a teammate, once it is off the item (Got it on
  // an answer, or a suggestion taken back): it stays in sight the same way.
  const said =
    !fb && (isOpen(item) || setAsideUntil(item))
      ? lastSaid(item.history ?? [])
      : null
  const saidBox = said ? <SaidBefore said={said} /> : null
  if (!fb) {
    const open = askBox ?? noteBox
    // A rule their item waits on, shown ahead of the decision on that item
    // (queue-rule-held.ts): what waits on it.
    const needed = item.ruleNeeded
    const neededBox = needed ? (
      <section className={`${styles.panel} ${styles.forBryce}`}>
        <h3 className={`${styles.forBryceHead} ${styles.withIcon}`}>
          <Icon src={ICON.person} size={12} />
          {neededLabel(item)}
        </h3>
        <p className={styles.note}>
          {needed.listing ?? 'The item it came from'} waits on it. {needed.why}
        </p>
      </section>
    ) : null
    return keptBox || saidBox || neededBox || open ? (
      <>
        {neededBox}
        {saidBox}
        {keptBox}
        {open}
      </>
    ) : null
  }
  const mine = fb.by !== null && fb.by === me
  const who = mine ? 'You' : firstName(fb.by)
  const closed = !isOpen(item)
  let body: React.ReactNode
  if (fb.kind === 'suggest') {
    const what = suggestWord(fb.did, item.type, fb.weeks)
    // What was said before it: kept on the suggestion, or, when that was
    // off the item by then, in its History.
    const before = exchangeIn(item.history ?? [], fb.by, fb.at)
    const asked = fb.asked ?? before.turns.at(-1)
    const sentBack = fb.sentBack ?? sentBackNote(before.back)
    // What they changed, old against new (queue-changed-by.ts). Only while
    // it waits: once it is decided, the listing holds the new values.
    const changed =
      base && !closed
        ? suggestedChanges(
            fb,
            withLeftOut(item.edits ?? {}, item.leftOut ?? []),
            base.fields,
            item.history ?? [],
            k => base.types.get(k)?.type === 'multipleAttachments'
          )
        : null
    body = (
      <>
        {/* Who and when small, the call itself big in its colour, as
            "Fable says" heads the panel beside it. */}
        <h3 className={`${styles.forBryceHead} ${styles.suggestHead}`}>
          <span className={`${styles.verdictKicker} ${styles.withIcon}`}>
            <Icon src={ICON.person} size={12} />
            {who} {mine ? 'suggested' : 'suggests'}
            <span className={styles.when}>{ago(fb.at)}</span>
          </span>
          <span className={`${styles.verdictBig} ${styles.withIcon}`}>
            <Icon src={suggestIcon(fb.did)} size={16} />
            {what}
          </span>
        </h3>
        {fb.reason && <p className={styles.quote}>{fb.reason}</p>}
        {fb.note && <p className={styles.quote}>Note: {fb.note}</p>}
        {/* A Reject's decline text is not repeated here: it is under "Reply
            if you reject" below, where it can be edited (Bryce, 22 Dec
            2026: "No need to put the decline text in this box"). */}
        {changed ? (
          <SuggestedChanges item={item} changes={changed} />
        ) : (
          fb.edited.length > 0 && (
            <p className={styles.note}>With edits to {nameList(fb.edited)}</p>
          )
        )}
        {fb.edited.length > 0 && item.replyDraft && (
          <p className={styles.note}>
            The reply draft below is as it was suggested
          </p>
        )}
        {fb.did === 'accept' && fb.publicChoice && item.rulePublic && (
          <p className={styles.note}>
            {fb.publicChoice === 'internal'
              ? `${who} chose to keep the wording internal, so the public listing policy stays as it is`
              : `${who} chose to put the wording on the public listing policy`}
          </p>
        )}
        {asked && (
          <Wrote
            label={`${who} asked first`}
            words={asked.question}
            pictures={asked.pictures}
            earlier
          />
        )}
        {asked?.answer && (
          <Wrote
            label={`${asked.by !== null && asked.by === me ? 'You' : firstName(asked.by)} answered`}
            words={asked.answer}
            pictures={asked.answerPictures}
            earlier
          />
        )}
        {sentBack && (
          <Wrote
            label={`${
              sentBack.by !== null && sentBack.by === me
                ? 'You'
                : firstName(sentBack.by)
            } ${sentBack.handed ? 'sent a note first' : 'sent it back first'}`}
            words={sentBack.note}
            pictures={sentBack.pictures}
            earlier
          />
        )}
        {closed ? (
          <p className={styles.note}>
            It was {item.status.toLowerCase()} after the suggestion
            {item.error ? ` (${item.error})` : ''}, so there is nothing left to
            confirm.
          </p>
        ) : mode === 'edit' && onNote ? (
          // Someone with full edit decides it with the item's own buttons,
          // as any other item; a word for its author can go with that
          // (Bryce, 9 Dec 2026: "I should be able to write a note to him,
          // because he needs to learn from my decisions").
          <>
            <DictatedBox
              boxRef={noteRef}
              wrapClass={styles.noteForThemBox}
              className={styles.noteForThem}
              rows={1}
              value={note}
              aria-label={`A note for ${who}`}
              placeholder={
                needNote
                  ? `What should ${who} change?`
                  : `A note for ${who} (optional)`
              }
              onText={words => {
                onNote(words)
                if (words.trim()) setQuietTick(noteTick)
              }}
              // Esc leaves the box with the note kept, so the decision keys
              // work again.
              onCancel={() => noteRef.current?.blur()}
              // Cmd+Enter sends it back with the note, as in the question
              // boxes.
              onSubmit={words => {
                if (!onSendBack || !words.trim()) return
                noteRef.current?.blur()
                onSendBack()
              }}
              does="sends it back"
            />
            {needNote && !note.trim() && (
              <p className={`${styles.note} ${styles.no}`}>
                Write what {who} should change, then send it back
              </p>
            )}
            {/* What Cmd+Enter does here, once it would do something (Bryce,
                11 Dec 2026: "It's not obvious in the UI that I'm going to
                send it back to Rob when I press Command Enter"). */}
            {onSendBack && note.trim() && (
              <p className={styles.note}>
                <ModKey /> <kbd>Enter</kbd> sends it back to {who}. Or decide
                below, and {who} gets the note too.
              </p>
            )}
          </>
        ) : (
          mode !== 'edit' && (
            <p className={styles.note}>Waiting for {CHECKER_NAME}.</p>
          )
        )}
      </>
    )
  } else if (fb.kind === 'decided') {
    body = <DecidedBody fb={fb} item={item} mine={mine} />
  } else if (handedNote(fb)) {
    // Handed to them with a note, nobody having suggested on it (Note for
    // Rob, queue-suggest.ts).
    const sender =
      fb.sentBy !== null && fb.sentBy === me ? 'You' : firstName(fb.sentBy)
    body = (
      <>
        <h3 className={`${styles.forBryceHead} ${styles.withIcon}`}>
          <Icon src={ICON.note} size={12} />
          {mine
            ? `Note from ${sender}`
            : `${sender} sent it to ${firstName(fb.by)}`}
          <span className={styles.when}>{ago(fb.at)}</span>
        </h3>
        <p className={styles.quote}>{fb.note}</p>
        <NotePictures pictures={fb.pictures} />
        {closed && (
          <p className={styles.note}>
            It was {item.status.toLowerCase()} since.
          </p>
        )}
      </>
    )
  } else if (fb.kind === 'back') {
    // Sent back to its author to change (queue-suggest.ts, SentBack).
    const sender =
      fb.sentBy !== null && fb.sentBy === me ? 'You' : firstName(fb.sentBy)
    body = (
      <>
        <h3 className={`${styles.forBryceHead} ${styles.withIcon}`}>
          <Icon src={ICON.sendBack} size={12} />
          {sender} sent it back{mine ? '' : ` to ${firstName(fb.by)}`}
          <span className={styles.when}>{ago(fb.at)}</span>
        </h3>
        <p className={styles.quote}>{fb.note}</p>
        <NotePictures pictures={fb.pictures} />
        {fb.suggested && (
          <Wrote
            label={`${who} suggested ${suggestWord(fb.suggested, item.type, fb.weeks)}`}
            words={fb.reason}
            earlier
          />
        )}
        <p className={styles.note}>
          {closed
            ? `It was ${item.status.toLowerCase()} since, so there is nothing left to change.`
            : mine
              ? 'Change what the note asks, then suggest again. Your edits are still on it.'
              : `With ${firstName(fb.by)} until they suggest again.`}
        </p>
      </>
    )
  } else if (!fb.answer) {
    body = (
      <>
        <h3 className={`${styles.forBryceHead} ${styles.withIcon}`}>
          <Icon src={noteOnRule ? ICON.note : ICON.question} size={12} />
          {noteOnRule
            ? mine
              ? `Your note for ${CHECKER_NAME}`
              : `Note from ${who}`
            : `${who} asked ${mine ? CHECKER_NAME : ''}`}
          <span className={styles.when}>{ago(fb.at)}</span>
        </h3>
        <ExchangeBefore fb={fb} item={item} />
        {/* The heading says who asked; below earlier messages it needs
            saying again, or it reads as part of the last one. */}
        {beforeQuestion(fb, item) ? (
          <Wrote
            label={`${who} ${noteOnRule ? 'wrote' : 'asked'}`}
            words={fb.question}
            pictures={fb.pictures}
          />
        ) : (
          <>
            <p className={styles.quote}>{fb.question}</p>
            <NotePictures pictures={fb.pictures} />
          </>
        )}
        {mode === 'edit' ? (
          <>
            {box('Your answer', 'Answer', 'answer')}
            {!closed && (
              <p className={styles.note}>
                {text.trim()
                  ? `Or decide the ${noteOnRule ? 'rule' : 'item'}: this answer goes with it.`
                  : noteOnRule
                    ? 'Or decide the rule: that clears the note too.'
                    : 'Or decide the item: a decision answers it too.'}
              </p>
            )}
          </>
        ) : (
          <p className={styles.note}>
            {noteOnRule
              ? `${CHECKER_NAME} sees it on the rule.`
              : 'Waiting for an answer.'}
          </p>
        )}
      </>
    )
  } else {
    const answerer =
      fb.answeredBy !== null && fb.answeredBy === me
        ? 'You'
        : firstName(fb.answeredBy)
    body = (
      <>
        <h3 className={`${styles.forBryceHead} ${styles.withIcon}`}>
          <Icon src={ICON.question} size={12} />
          {answerer} answered
          {fb.answeredAt && (
            <span className={styles.when}>{ago(fb.answeredAt)}</span>
          )}
        </h3>
        <ExchangeBefore fb={fb} item={item} />
        <Wrote
          label={`${mine ? 'You' : firstName(fb.by)} ${noteOnRule ? 'wrote' : 'asked'}`}
          words={fb.question}
          pictures={fb.pictures}
          earlier
        />
        <Wrote
          label={`${answerer} answered`}
          words={fb.answer}
          pictures={fb.answerPictures}
        />
        {/* About a send-back, which still stands: theirs to change. */}
        {fb.back && !closed && (
          <p className={styles.note}>
            {mine
              ? 'Change what the note asks, then suggest again. Your edits are still on it.'
              : `With ${firstName(fb.by)} until they suggest again.`}
          </p>
        )}
      </>
    )
  }
  // Take back while it waits (its author), Got it once answered (its
  // author). Dismiss for anyone with full edit only on a row closed
  // meanwhile, where nothing else can clear it. On an open item the item's
  // own buttons decide the suggestion (Bryce, 9 Dec 2026: "Please remove
  // the dismiss button").
  // Sent back and still open: theirs to answer with a new suggestion, so
  // no Got it, on the send-back or on an answer to a question about it.
  const button =
    isTeammateMode(mode) && mine
      ? isWaiting(fb)
        ? 'Take back'
        : standingBack(fb) && !closed
          ? null
          : 'Got it'
      : mode === 'edit' && isWaiting(fb) && closed
        ? 'Dismiss'
        : null
  // A reply to what is theirs to read: the note that sent it back, or an
  // answer. The same box as Ask Bryce (Z) opens.
  const reply =
    isTeammateMode(mode) &&
    mine &&
    !asking &&
    (fb.kind === 'back' || (fb.kind === 'ask' && !isWaiting(fb)))
      ? `Reply to ${CHECKER_NAME}`
      : null
  // A note from Fable that only the chat can act on (queue-suggest.ts,
  // `ask`): one press sends it. On a decided item too: what waited on the
  // rule may still be wanted.
  const carryOn = fb.kind === 'back' && mine && !askedFable ? fb.ask : undefined
  const tone =
    fb.kind === 'decided'
      ? TONE_CLASS[decidedTone(fb.did, item)]
      : fb.kind === 'suggest'
        ? TONE_CLASS[suggestTone(fb.did)]
        : styles.toneAsk
  return (
    <>
      <section className={`${styles.panel} ${styles.forBryce} ${tone}`}>
        {body}
        {(button || reply || (carryOn && onAskFable)) && (
          <div className={styles.buttons}>
            {carryOn && onAskFable && (
              <button
                className={`${styles.ghost} ${styles.withIcon}`}
                disabled={busy}
                onClick={() => {
                  setAskedFable(true)
                  onAskFable(carryOn)
                }}
              >
                <Icon src={ICON.chat} size={12} />
                Ask Fable to carry on
              </button>
            )}
            {reply && (
              <button
                className={`${styles.ghost} ${styles.withIcon}`}
                disabled={busy}
                onClick={() => onAsking(true)}
              >
                <Icon src={ICON.question} size={12} />
                {reply}
              </button>
            )}
            {button && (
              <button
                className={styles.ghost}
                disabled={busy}
                onClick={() => void send('withdraw')}
              >
                {busy ? 'Sending…' : button}
              </button>
            )}
          </div>
        )}
        {/* With the Ask box open, a failed send says so there. */}
        {error && !askBox && (
          <p className={`${styles.note} ${styles.no}`}>{error}</p>
        )}
      </section>
      {askBox}
    </>
  )
}

/** What one person wrote, under a small line saying who and what it was:
 *  "Rob asked", "You answered", "Your note to Rob". One of these for each
 *  thing said, so a conversation reads top to bottom. `earlier`: dimmer,
 *  for what came before the words the card is about. */
function Wrote({
  label,
  words,
  pictures,
  earlier = false,
}: {
  label: string
  words: string | null
  pictures?: string[]
  earlier?: boolean
}) {
  return (
    <div className={`${styles.wrote} ${earlier ? styles.wroteEarlier : ''}`}>
      <p className={styles.decidedLabel}>{label}</p>
      {words && <p className={styles.quote}>{words}</p>}
      <NotePictures pictures={pictures} />
    </div>
  )
}

/** What was last said to a teammate on an item nothing is on now (lastSaid,
 *  queue-history.ts), above its fields as a kept note is. */
function SaidBefore({ said }: { said: LastSaid }) {
  const me = useContext(MeContext)
  const { to, at, back, turn } = said
  const by = turn ? turn.by : (back?.sentBy ?? null)
  const name = by !== null && by === me ? 'You' : firstName(by)
  const them = to === me ? 'you' : firstName(to)
  return (
    <section className={`${styles.panel} ${styles.forBryce}`}>
      <h3 className={`${styles.forBryceHead} ${styles.withIcon}`}>
        <Icon
          src={
            turn ? ICON.question : back?.suggested ? ICON.sendBack : ICON.note
          }
          size={12}
        />
        {name}{' '}
        {turn
          ? `answered ${them}`
          : back?.suggested
            ? `sent it back to ${them}`
            : `sent ${them} a note`}
        <span className={styles.when}>{ago(at)}</span>
      </h3>
      {turn ? (
        <>
          <Wrote
            label={`${to === me ? 'You' : them} asked`}
            words={turn.question}
            pictures={turn.pictures}
            earlier
          />
          <Wrote
            label={`${name} answered`}
            words={turn.answer}
            pictures={turn.answerPictures}
          />
        </>
      ) : (
        <>
          <p className={styles.quote}>{back?.note}</p>
          <NotePictures pictures={back?.pictures} />
        </>
      )}
    </section>
  )
}

/** What came before a question in its exchange (queue-suggest.ts): the
 *  note that sent the suggestion back, and the earlier questions with
 *  their answers, oldest first. Null on a first question. Kept on the
 *  question, or, when it was off the item by then, in its History. */
function beforeQuestion(fb: Question, item: QueueItem) {
  const before = exchangeIn(item.history ?? [], fb.by, fb.at)
  const back = fb.back ?? before.back
  const earlier = fb.earlier?.length ? fb.earlier : before.turns
  return back || earlier.length > 0 ? { back, earlier } : null
}

/** That, above the question: each message under who wrote it. */
function ExchangeBefore({ fb, item }: { fb: Question; item: QueueItem }) {
  const me = useContext(MeContext)
  const name = (by: string | null) =>
    by !== null && by === me ? 'You' : firstName(by)
  const before = beforeQuestion(fb, item)
  if (!before) return null
  const { back, earlier } = before
  return (
    <>
      {/* A note handed to them (Note for Rob) has no suggestion behind it. */}
      {back && back.suggested !== null && (
        <Wrote
          label={`${name(fb.by)} suggested ${suggestWord(back.suggested, item.type, back.weeks)}`}
          words={back.reason}
          earlier
        />
      )}
      {back && (
        <Wrote
          label={`${name(back.sentBy)} ${back.suggested === null ? 'sent a note' : 'sent it back'}`}
          words={back.note}
          pictures={back.pictures}
          earlier
        />
      )}
      {earlier.map((turn, i) => (
        <Fragment key={i}>
          <Wrote
            label={`${name(fb.by)} asked`}
            words={turn.question}
            pictures={turn.pictures}
            earlier
          />
          <Wrote
            label={`${name(turn.by)} answered`}
            words={turn.answer}
            pictures={turn.answerPictures}
            earlier
          />
        </Fragment>
      ))}
    </>
  )
}

/** A decision back to whoever suggested it (queue-suggest.ts, Decided):
 *  what was decided, against what they suggested, the decider's note, and
 *  what the decider changed from theirs. */
function DecidedBody({
  fb,
  item,
  mine,
}: {
  fb: DecidedRecord
  item: QueueItem
  mine: boolean
}) {
  const mode = useContext(ModeContext)
  const me = useContext(MeContext)
  const iDecided = fb.decidedBy !== null && fb.decidedBy === me
  const decider = firstName(fb.decidedBy)
  const Decider = iDecided ? 'You' : decider
  const held = heldForNotice(item)
  const word = decidedWord(fb.did, item.type, fb.weeks, held)
  const they = mine ? 'you' : firstName(fb.by)
  const They = mine ? 'You' : firstName(fb.by)
  const before = listedChanges(fb.changes.filter(c => !c.after))
  const after = listedChanges(fb.changes.filter(c => c.after))
  const what = item.type === 'Add' ? 'it went live' : 'it was applied'
  return (
    <>
      <h3 className={`${styles.forBryceHead} ${styles.suggestHead}`}>
        <span className={`${styles.verdictKicker} ${styles.withIcon}`}>
          <Icon src={ICON.person} size={12} />
          {Decider} decided
          <span className={styles.when}>{ago(fb.at)}</span>
        </span>
        <span className={`${styles.verdictBig} ${styles.withIcon}`}>
          <Icon src={held ? ICON.clock : suggestIcon(fb.did)} size={16} />
          {word[0].toUpperCase()}
          {word.slice(1)}
        </span>
      </h3>
      {/* Why, right under "Rejected"; then what was said on the way there,
          each person's words under their name. It was all one gray run-on
          line, "Rob asked “…” · Bryce answered “…”", with the reason after
          it (Bryce, 2 Jan 2027: "This formatting isn't so good"). */}
      {fb.did === 'reject' && fb.reason && fb.suggested !== 'reject' && (
        <p className={styles.quote}>{fb.reason}</p>
      )}
      {fb.suggested === 'ask' ? (
        <>
          <Wrote
            label={`${They} ${item.type === 'Rule' ? 'wrote' : 'asked'}`}
            words={fb.question}
          />
          {fb.answer && (
            <Wrote label={`${Decider} answered`} words={fb.answer} />
          )}
        </>
      ) : (
        <p className={styles.note}>
          {overrode(fb) ? (
            <span className={styles.decidedOther}>
              {They} suggested{' '}
              {suggestWord(fb.suggested, item.type, fb.suggestedWeeks)}
            </span>
          ) : (
            `As ${they} suggested`
          )}
        </p>
      )}
      {fb.note && (
        <Wrote
          label={
            mine
              ? `${decider}\u2019s note to you`
              : `${iDecided ? 'Your' : `${decider}\u2019s`} note to ${They}`
          }
          words={fb.note}
        />
      )}
      {before.length > 0 && (
        <DecidedChanges
          title={`${Decider} changed ${before.length === 1 ? 'this' : `these ${before.length}`} from ${mine ? 'yours' : `${They}\u2019s`}`}
          changes={before}
          theirs={They}
          decider={decider}
        />
      )}
      {after.length > 0 && (
        <DecidedChanges
          title={`Changed after ${what}`}
          changes={after}
          theirs={They}
          decider={decider}
        />
      )}
      {!mine && mode === 'edit' && (
        <p className={styles.note}>{They} hasn&rsquo;t read this yet.</p>
      )}
    </>
  )
}

const SPOT_WORDS = {
  picked: 'Moved from the suggested spot',
  moved: 'Moved on the map',
  unknown: 'Placed on the map',
}

/** What a teammate changed before suggesting, a line each: the field on the
 *  left, then the old value struck through and the new one marked (Bryce,
 *  29 Dec 2026; the card only named the fields before, and left out the
 *  logos they changed through Fable). */
function SuggestedChanges({
  item,
  changes,
}: {
  item: QueueItem
  changes: SuggestedChange[]
}) {
  const placed = changes.some(c => c.kind === 'place')
  const order = usePageOrder(placed ? item.targetTable : null)
  if (changes.length === 0) return null
  // A new listing with no Sort yet has no place to have moved from.
  const place = (sort: number | null) =>
    order && item.targetRecord && !(sort === null && item.type === 'Add')
      ? placeText(order, item.targetRecord, sort).replace(/ of \d+$/, '')
      : null
  return (
    <dl className={styles.suggestedChanges}>
      {changes.map(c => (
        <Fragment key={`${c.kind}:${c.field}`}>
          <dt>{c.field}</dt>
          <dd>
            {c.kind === 'edit' ? (
              <ChangedValue change={c} />
            ) : c.kind === 'place' ? (
              order === undefined ? (
                // Read in a moment; the line keeps its place meanwhile.
                'Moved'
              ) : (
                <ChangedValue
                  change={{
                    field: c.field,
                    from:
                      place(c.from) ?? (c.from === null ? null : `${c.from}`),
                    to: place(c.to) ?? (c.to === null ? null : `${c.to}`),
                  }}
                />
              )
            ) : c.kind === 'spot' ? (
              SPOT_WORDS[c.how]
            ) : c.kind === 'picture' ? (
              c.how === 'removed' ? (
                'Picture removed'
              ) : (
                'New picture'
              )
            ) : c.picture ? (
              'New picture, through Fable'
            ) : (
              'Changed through Fable'
            )}
          </dd>
        </Fragment>
      ))}
    </dl>
  )
}

/** The fields, reply draft or reject wording the decider changed: a longer
 *  text word by word (theirs struck through, the new words marked), a
 *  short one as theirs → decided, a picture as a picture. */
function DecidedChanges({
  title,
  changes,
  theirs,
  decider,
}: {
  /** None where the line above says it. */
  title: string | null
  changes: ListedChange[]
  theirs: string
  decider: string
}) {
  return (
    <div className={styles.decidedNote}>
      {title && <p className={styles.decidedLabel}>{title}</p>}
      <ul className={styles.decidedChanges}>
        {changes.map(c => (
          <li key={c.field}>
            <span className={styles.decidedField}>{c.field}</span>
            <ChangedValue change={c} theirs={theirs} decider={decider} />
          </li>
        ))}
      </ul>
    </div>
  )
}

/** One changed value, as the lists above show it. */
function ChangedValue({
  change: c,
  theirs,
  decider,
}: {
  change: ListedChange
  /** Whose value the first is, and whose the second, over long texts that
   *  share too little to read word by word. Left out, the old text struck
   *  through above the new one says it. */
  theirs?: string
  decider?: string
}) {
  if (c.words || c.picture) {
    return (
      <span className={styles.decidedTo}>
        {c.words ?? 'A different picture'}
      </span>
    )
  }
  const parts = wordDiff(c.from, c.to)
  if (parts) {
    return (
      <span className={styles.decidedValue}>
        {parts.map((p, i) => (
          // The space sits outside, so the line through old words stops
          // where they do.
          <Fragment key={i}>
            <span
              className={
                p.kind === 'cut'
                  ? styles.decidedCut
                  : p.kind === 'new'
                    ? styles.decidedNew
                    : undefined
              }
            >
              {p.text}
            </span>{' '}
          </Fragment>
        ))}
      </span>
    )
  }
  if ((c.from?.length ?? 0) > 80 || (c.to?.length ?? 0) > 80) {
    return (
      <span className={`${styles.decidedValue} ${styles.decidedStacked}`}>
        {theirs && <span className={styles.decidedWho}>{theirs}</span>}
        <span className={styles.decidedCut}>{c.from ?? 'Empty'}</span>
        {decider && <span className={styles.decidedWho}>{decider}</span>}
        <span className={styles.decidedNew}>{c.to ?? 'Empty'}</span>
      </span>
    )
  }
  return (
    <span className={styles.decidedValue}>
      <span className={styles.decidedCut}>{c.from ?? 'Empty'}</span>
      <span className={styles.decidedArrow} aria-hidden="true">
        {' → '}
      </span>
      <span className={styles.decidedNew}>{c.to ?? 'Empty'}</span>
    </span>
  )
}

/** The item on show, its text boxes with a mic while the Mac can turn speech
 *  into text (DictatedBox.tsx). */
function Detail(props: React.ComponentProps<typeof ItemDetail>) {
  const { id, targetRecord } = props.item
  const own = useMemo(() => [id, targetRecord], [id, targetRecord])
  return (
    <DictateProvider
      agent={props.chatDictate ? props.chatAgent : null}
      itemId={props.item.id}
    >
      <OwnRecords.Provider value={own}>
        <ItemDetail {...props} />
      </OwnRecords.Provider>
    </DictateProvider>
  )
}

function ItemDetail({
  item,
  name,
  logo,
  originLogo = null,
  live,
  onImage,
  onWrote,
  d,
  setD: setDraft,
  act,
  onWait,
  onSavePublic,
  onSaveRule,
  onRowChanged,
  replyHolds = false,
  replyWait = null,
  onCancelWait,
  onWaitOverrun,
  recordWaits = false,
  onReplying,
  chatAgent,
  chatTeam,
  chatTeammates = false,
  chatDictate,
  source,
  owner,
  mailbox,
  sourceShown,
  onSourceShown,
  chatFocus,
  askFocus,
  askingFor,
  onAskingFor: setAskingFor,
  placeFocus,
  holdStep,
  placeSeen = true,
  onPlaceSeen,
  fieldFocus,
  spot,
  onSpot,
  onMovedOther,
  spotFocus,
  weeksRef,
  claimed,
  blockedFlash = 0,
  readOnly,
  onOpenRow = null,
  onFable,
  onFlag,
  onBack,
  backTo = 'Done today',
  onNext,
  onUndo,
  onReopen,
  onFix,
  undoing = false,
  onForBryce,
  onSendBack = null,
  noteTick = 0,
  same = null,
}: {
  item: QueueItem
  /** What it goes by in the list (faceOf). */
  name: string
  logo: string | null
  /** A rule's: the logo of the listing it came from. */
  originLogo?: OriginLogo | null
  live: { fields: Record<string, unknown>; schema: FieldInfo[] } | null
  /** Take back or dismiss a suggestion or question, ask one, or answer one
   *  (queue-suggest.ts); resolves to an error to show, or null. */
  onForBryce: (
    action: ForBryceAction,
    extra?: Record<string, unknown>
  ) => Promise<string | null>
  /** Send someone else's suggestion back to them with the note (B);
   *  absent where it can't be. */
  onSendBack?: (() => void) | null
  /** Bumped when Send back found no note: the note box asks for one. */
  noteTick?: number
  /** The other listings with this very change waiting, and the button that
   *  decides them all (queue-same-change.ts); null when there are none. */
  same?: React.ComponentProps<typeof SameChange> | null
  onImage: (field: string, urls: string[]) => void
  /** Fable changed the record from the chat: re-read it. */
  onWrote: () => void
  /** The chat shows Fable changed the listing: the page reads it live. */
  /** Fable changed fields on the record from the chat: their names. */
  onFable?: (fields: string[]) => void
  /** Write a flag update from the chat onto the row, or undo it; resolves
   *  to an error to show, or null. */
  onFlag: (
    body: { flag: FlagUpdate } | { undo: true }
  ) => Promise<string | null>
  /** A decision opened from Done today: back to that list. */
  onBack?: () => void
  /** The list it goes back to, when that is not Done today. */
  backTo?: string
  /** The next one to check in that list, if any (queue-team-done.ts). */
  onNext?: () => void
  /** A decision opened from Done today: take it back (null: view only). */
  onUndo?: (() => void) | null
  /** A declined addition: bring it back (null: view only). */
  onReopen?: (() => void) | null
  /** A published addition opened from Done today: write edited fields
   *  straight onto the listing; resolves to an error, or null. */
  onFix?: ((edits: Record<string, unknown>) => Promise<string | null>) | null
  undoing?: boolean
  d: Draft
  setD: (patch: Partial<Draft>) => void
  act: (action: Action, extra?: Record<string, unknown>) => void
  /** "Waiting on them" on (asked outside email) or off. */
  onWait: (on: boolean) => void
  /** A rule's public wording as he retyped it, to save on the row; none
   *  where it can't be edited. */
  onSavePublic?: (text: string) => void
  /** A rule's wording (what its edit `index` puts in its file) as he
   *  retyped it, to save on the row; none where it can't be edited. */
  onSaveRule?: (index: number, text: string) => void
  /** The chat moved the item into or out of Waiting on them: read the row
   *  again. */
  onRowChanged: () => void
  /** A chat reply for this item is still being written: a decision now
   *  waits for it (queue-chat-replying.ts). */
  replyHolds?: boolean
  /** A decision on this item waits for Fable's reply: what it will do
   *  ("Publishes once Fable's reply is done"), with Cancel. */
  replyWait?: string | null
  onCancelWait?: () => void
  /** The chat changed what is on the item while a decision waits on it
   *  (its edits, reply or decline): the decision is not made. */
  onWaitOverrun?: () => void
  /** Publish was pressed while the item's record was still being read:
   *  a line under the buttons says so (queue-record-read.ts). */
  recordWaits?: boolean
  /** The item's chat panel says whether a reply is under way in it (null:
   *  it has no word on it any more). */
  onReplying?: (on: boolean | null) => void
  /** The Mac agent, when it is up and can chat; null hides the panel. */
  chatAgent: AgentInfo | null
  /** Not the owner: the team's chat instead (queue-team-chat.ts), with
   *  whether its server is online. Null: this person has no team chat. */
  chatTeam: { online: boolean; tick: number } | null
  /** The owner's chat, with the team's server online: show the teammates'
   *  chats on the item beside his own (queue-chat-shared.ts). */
  chatTeammates?: boolean
  /** The Mac can turn speech into text (Cmd+D in the chat). */
  chatDictate: boolean
  /** What Q does here for this person (queue-source.ts); a saved copy
   *  shows on the item while `sourceShown`. */
  source: SourceView | null
  /** This person is the owner: the Mac's Gmail links are into his Gmail. */
  owner: boolean
  /** A teammate's own work mailbox, where "Open in Gmail" searches for the
   *  email instead (queue-source.ts, mailHref); null for the owner. */
  mailbox: string | null
  sourceShown: boolean
  onSourceShown: (on: boolean) => void
  chatFocus: number
  /** Bumped by Z: the answer box of a question waiting on the item takes
   *  the focus (queue-suggest.ts). */
  askFocus: number
  /** The item whose Ask box is open, and a way to open or close it. */
  askingFor: string | null
  onAskingFor: (id: string | null) => void
  /** Bumped by P: open the Position list on an addition, or on a change
   *  to a page kept in order. */
  placeFocus: number
  /** Bumped by N: the Newsletter hold's next choice. */
  holdStep: number
  /** Someone has opened that list on this addition: it no longer stands
   *  out (seePosition). */
  placeSeen?: boolean
  onPlaceSeen?: () => void
  /** Bumped by E: open the field list on a change. */
  fieldFocus: number
  /** A /map addition's suggested spot on the map (null: none, or it has a
   *  place of its own), and where its map strip reports a new one. */
  spot: Spot | null
  onSpot: (spot: Spot | null) => void
  /** Another listing was moved on the map strip, and saved. */
  onMovedOther: (record: string) => void
  /** Bumped when A finds a /map addition with no place: its strip shows. */
  spotFocus: number
  /** The box for another number of weeks (ReviewAgain.tsx), for W. */
  weeksRef: React.Ref<HTMLInputElement>
  /** Places other open /map additions hold in their edits, by record. */
  claimed: Record<string, Spot>
  /** Bumped when A can't accept yet: the "first" note flashes red. */
  blockedFlash?: number
  /** Opens another Queue item about the same listing, from a line of its
   *  history. */
  onOpenRow?: ((row: QueueItem) => void) | null
  /** A view-only session: no editing, no deciding. */
  readOnly: boolean
}) {
  // Nothing on the item can be touched while Claude is revising it, and a
  // view-only session can never touch it.
  const revising = item.status === 'Revising' || readOnly
  // Bryce checks first (queue-suggest.ts): decisions here are suggestions,
  // and an item whose suggestion from this person waits is theirs to take
  // back, not to change.
  // For someone who decides changes themselves the buttons on one are those
  // of full edit, unless "Bryce checks first" is ticked on it. A rule has no
  // buttons for either: they can read it, and leave Bryce a note (modeFor).
  const checkMode = useContext(ModeContext)
  const mode = modeFor(item, checkMode, d.check)
  // With the tick in the bar saying so, only its two main buttons say
  // "Suggest" as well, so the bar keeps to one line.
  const minorMode = canTickCheck(item, checkMode) ? 'edit' : mode
  const me = useContext(MeContext)
  const locked = isOpen(item) && suggestionLocks(item, mode)
  const lockedFb = locked ? openSuggestion(item.forBryce) : null
  const lockedMine = lockedFb !== null && lockedFb.by === me
  const canAsk = isTeammateMode(checkMode) && !isWaiting(item.forBryce)
  const sendBackTo = sendBackTarget(item, mode, me)
  const listingRecord = item.type === 'Rule' ? null : item.targetRecord
  const askButton = !canAsk ? null : item.type === 'Rule' ? (
    <button className={styles.ghost} onClick={() => setAskingFor(item.id)}>
      <Icon src={ICON.note} size={12} />
      Note for {CHECKER_NAME} <kbd>Z</kbd>
    </button>
  ) : (
    <button
      className={styles.ghost}
      onClick={() => setAskingFor(item.id)}
      title={`A question for ${CHECKER_NAME} about this item. It waits in ${CHECKER_NAME}'s list until it is answered.`}
    >
      <Icon src={ICON.question} size={12} />
      Ask {CHECKER_NAME}
    </button>
  )
  // Someone who decides, on an item nothing waits on: hand it to Rob with a
  // note (queue-suggest.ts, handedNote). The box opens where Rob's Ask
  // Bryce box does.
  const teammates = useContext(TeamContext)
  const noteTo = readOnly ? null : noteTarget(item, checkMode, teammates)
  const noteButton = noteTo ? (
    <button
      className={`${styles.ghost} ${styles.inMore}`}
      disabled={d.busy}
      onClick={() => setAskingFor(item.id)}
      title={`Note for ${firstName(noteTo)}`}
    >
      <Icon src={ICON.note} size={12} />
      {/* Without "for Rob", so the bar keeps to one line (Bryce, 14 Dec
          2026), as Send back does; the tooltip names him. */}
      Note <kbd>Z</kbd>
    </button>
  ) : null
  // Set aside with "Review again": when it comes back. Until
  // then its fields edit into the draft, as an open item's do.
  const later = setAsideUntil(item)
  const draftable = isOpen(item) || Boolean(later)
  const nothingToApply = item.type === 'Change' && item.changes.length === 0
  const reason = d.chip ?? d.other.trim()
  // The reasons open in the bar at the bottom, which then grows over the
  // rejection reply; bring the reply up above it, so the reply each reason
  // would send can be read before picking one.
  const declineRef = useRef<HTMLElement>(null)
  const actionsRef = useRef<HTMLDivElement>(null)
  // A button clicked on one item is the same button on the next, and would
  // keep the cursor: Enter or Space then pressed it there, unseen.
  useEffect(() => {
    const el = document.activeElement
    if (el instanceof HTMLButtonElement && actionsRef.current?.contains(el)) {
      el.blur()
    }
  }, [item.id])
  const phone = usePhone()
  // On a phone the bar holds the decision, and "More" the rest of it. It
  // folds away again once something in it is pressed (a question's box
  // opens at the top of the item, under it) and with the next item.
  const [moreOpen, setMoreOpen] = useState(false)
  const moreKey = `${item.id} ${askingFor} ${d.mode}`
  const [moreWas, setMoreWas] = useState(moreKey)
  if (moreWas !== moreKey) {
    setMoreWas(moreKey)
    setMoreOpen(false)
  }
  const rejecting = d.mode === 'reject'
  // The panel beside the item stops above this bar, however tall the bar
  // is at rest: a teammate's has two rows, which hid the line under the
  // chat box ("Start over", "Show Fable the site", 10 Dec 2026). The
  // reasons Reject opens are left out, so the panel doesn't jump then.
  const rejectingRef = useRef(rejecting)
  // Before the bar is measured again (a layout effect runs first).
  useLayoutEffect(() => {
    rejectingRef.current = rejecting
  }, [rejecting])
  useEffect(() => {
    const bar = actionsRef.current
    const box = bar?.parentElement
    if (!bar || !box || typeof ResizeObserver === 'undefined') return
    // On a phone the toast sits above this bar, and is outside the item.
    const page = bar.closest<HTMLElement>('[data-phone]')
    const measure = () => {
      page?.style.setProperty('--q-bar-h', `${bar.offsetHeight}px`)
      if (rejectingRef.current) return
      box.style.setProperty('--q-actions-h', `${bar.offsetHeight}px`)
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(bar)
    return () => {
      watch.disconnect()
      box.style.removeProperty('--q-actions-h')
      page?.style.removeProperty('--q-bar-h')
    }
  }, [item.id])
  useEffect(() => {
    if (!rejecting) return
    const frame = requestAnimationFrame(() => {
      const el = declineRef.current
      const bar = actionsRef.current
      if (!el || !bar) return
      el.style.scrollMarginBottom = `${bar.offsetHeight + 16}px`
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    })
    return () => cancelAnimationFrame(frame)
  }, [rejecting, item.id])
  // Reject sends the rejection reply as the page shows it for that reason.
  // `typed`: dictated words that just went into the reason box, before the
  // page has them (Enter while it listens).
  const rejectWith = (chip: string | null, typed?: string) =>
    act('reject', {
      reason: chip ?? (typed === undefined ? reason : typed.trim()),
      rejectReply: rejectReplyFor({
        chips: item.rejectChips,
        drafts: item.rejectDrafts,
        edited: d.decline,
        chip: chip ?? (typed === undefined ? d.chip : null),
        typed: typed ?? d.other,
      }),
    })
  const reasonRef = useRef<RejectReasonControl>(null)
  const original: Record<string, unknown> =
    item.type === 'Change'
      ? {
          ...live?.fields,
          ...Object.fromEntries(item.changes.map(c => [c.field, c.to])),
        }
      : (live?.fields ?? item.fields ?? {})
  const types = new Map((live?.schema ?? []).map(f => [f.name, f]))
  // An edit to Grant min or Grant max puts the new figure into the card's
  // Grant size wording too (queue-grant-size.ts).
  const setD = (patch: Partial<Draft>) =>
    setDraft(
      patch.edits
        ? { ...patch, edits: withGrantWords(d.edits, patch.edits, original) }
        : patch
    )
  const editsToSave = () => coerceEdits(activeEdits(d), original, types)
  // A /map policy org waits a week after Publish (queue-notice.ts): said on
  // the button and above the card before it is pressed, and above the card
  // until it is live.
  const ahead =
    isOpen(item) &&
    needsNotice(
      item,
      { ...original, ...editsToSave() }.Category,
      new Date().toISOString()
    )
      ? noticeAhead(item.notice ?? null)
      : null
  const noticeWords =
    ahead ??
    (heldForNotice(item) && item.notice ? noticeBox(item.notice, me) : null)
  // An addition's fields as its field list shows them. An applied one
  // shows what its decision wrote, over the record as read: a read made
  // before the decision (or Comb's snapshot, until a fresh read lands)
  // holds the old values (8 Oct 2026: a published event's list showed the
  // submitted 209-character Description, not Fable's that went out).
  // An addition already published or a change already applied, opened
  // from Done today, keeps its fields editable, each save written straight
  // onto the live listing (Bryce, 21 Oct 2026: "make fields in the today
  // view editable", for every kind). A value on its way shows at once; a
  // failed one goes back, with the error under the fields.
  const [fixing, setFixing] = useState<{
    id: string
    fields: Record<string, unknown>
    error: string | null
  }>({ id: '', fields: {}, error: null })
  const fixNow = fixing.id === item.id ? fixing : null
  const canFix = Boolean(onFix)
  const fixWith = async (
    edits: Record<string, unknown>
  ): Promise<string | null> => {
    if (!onFix) return 'View only: the listing stays as it is.'
    const id = item.id
    setFixing(prev => ({
      id,
      fields: { ...(prev.id === id ? prev.fields : {}), ...edits },
      error: null,
    }))
    const error = await onFix(edits)
    setFixing(prev => {
      if (prev.id !== id) return prev
      const fields = { ...prev.fields }
      // A newer value for the same field is still on its way.
      for (const [k, v] of Object.entries(edits)) {
        if (fields[k] === v) delete fields[k]
      }
      return { id, fields, error }
    })
    return error
  }
  // A fixed Grant min or max takes the card's wording with it, as an edit
  // before the decision does.
  const fix = onFix
    ? (field: string, text: string) =>
        void fixWith(
          coerceEdits(
            withGrantWords({}, { [field]: text }, shownFields),
            original,
            types
          )
        )
    : null
  // The fixes on their way, as the change rows hold values: text.
  const fixText = editsAsText(fixNow?.fields ?? {})
  const shownFields: Record<string, unknown> = {
    ...(live?.fields ?? item.fields ?? {}),
    ...(item.status === 'Applied' ? (item.edits ?? {}) : {}),
    ...fixNow?.fields,
  }
  // Where a decided /map listing is now, and what puts it elsewhere: its
  // logo drags on the map strip and saves as it is dropped, like any other
  // field fixed here. Read off the record itself, not off what the decision
  // wrote: it may have been moved on the map since.
  const spotNow = spotOf(live?.fields ?? shownFields, fixNow?.fields ?? {})
  const spotStored = live ? spotOf(live.fields, {}) : undefined
  const saveSpot = canFix
    ? (to: Spot | null) => fixWith(coerceEdits(spotEdits(to), original, types))
    : null
  const savePin = canFix
    ? (to: Place | null) => fixWith(coerceEdits(pinEdits(to), original, types))
    : null
  // What Fable changed on the listing straight in Airtable from the chat
  // (its replies carry it): listed with a change's fields, marked on an
  // addition's (Bryce, 4 Oct 2026).
  const [fable, setFable] = useState<{ id: string; list: FableChange[] }>({
    id: '',
    list: [],
  })
  const fableChanges = (fable.id === item.id ? fable.list : []).filter(
    c =>
      !HOUSEKEEPING.test(c.field) &&
      !COMPUTED_TYPES.has(types.get(c.field)?.type ?? '')
  )
  const fableFields = new Map(fableChanges.map(c => [c.field, c]))
  const fablePin = fableFields.get('Latitude') ?? fableFields.get('Longitude')
  // The fields Fable would change, from its field check after a Publish or
  // Unsure verdict, or a one-off pass on Don't publish (queue-field-flags.ts,
  // FLAG_VERDICTS): under the verdict while the item
  // can still be edited, and marked on the fields themselves while open.
  const flagCheck =
    item.type === 'Add' && FLAG_VERDICTS.has(item.verdict ?? '') && draftable
      ? (item.fieldFlags ?? null)
      : null
  const flagLive = live?.fields ?? item.fields ?? {}
  const canFlagField = (k: string) =>
    !HOUSEKEEPING.test(k) && !COMPUTED_TYPES.has(types.get(k)?.type ?? '')
  // What a logo field holds on the record now, for a proposed logo: its
  // link, file name and size (undefined until the record has been read).
  const pictureNow = (k: string): PictureHeld | undefined => {
    if (!live) return undefined
    const v = live.fields[k]
    const url = Array.isArray(v) && typeof v[0] === 'string' ? v[0] : null
    if (!url) return null
    const meta = attachmentMeta.get(url)
    return { url, filename: meta?.filename ?? null, size: meta?.size ?? null }
  }
  const flagged = new Set(
    flagCheck
      ? [
          ...shownFlags(flagCheck.flags, flagLive, d.edits, canFlagField)
            .filter(x => x.state === 'open')
            .map(x => x.flag.field),
          ...shownPictures(
            flagCheck.pictures,
            pictureNow,
            item.preparedLogos ?? [],
            canFlagField
          )
            .filter(x => x.state === 'open')
            .map(x => x.flag.field),
        ]
      : []
  )
  const pinMarks = (
    <>
      <ByFable change={fablePin && { ...fablePin, from: 'another spot' }} />
      {PIN_FIELDS.some(k => flagged.has(k)) && <Flagged />}
    </>
  )
  // The proposed fields Fable changed: Accept leaves them as they are.
  const fableKept =
    item.type === 'Change'
      ? item.changes.map(c => c.field).filter(k => fableFields.has(k))
      : []

  // Proposed fields left out with the cross (Bryce, 15 Oct 2026: "I want
  // to be able to delete a suggested field change"): Accept leaves them as
  // the listing has them. An applied change shows the ones it left out.
  const leftOut = draftable
    ? d.leftOut
    : item.status === 'Applied'
      ? (item.leftOut ?? [])
      : []
  // Proposed fields whose column is no longer in Airtable (an old row's,
  // queue-retired.ts): Apply leaves them out and writes the rest. An
  // applied item shows the ones it left out.
  const gone =
    item.status === 'Applied'
      ? (item.gone ?? [])
      : item.type === 'Change' && isOpen(item)
        ? goneFields(
            item.targetTable ?? '',
            item.changes.map(c => c.field),
            live?.schema ?? []
          )
        : []
  // The proposal's fields can be edited or left out only while it waits;
  // once applied, they are fixed straight on the listing (canFix).
  const canChange = draftable && !revising
  // The edits a change's fields show: the draft's while it waits; once
  // applied, the ones that went out with it (Bryce, 15 Oct 2026: an applied
  // change showed its proposals again, not the values Apply wrote), and
  // any fix on its way.
  const shownEdits = draftable ? d.edits : { ...appliedEdits(item), ...fixText }
  // An edit to the field waits with it, unsent, and comes back with it.
  const leaveOut = (field: string, out: boolean) => {
    const rest = d.leftOut.filter(k => k !== field)
    setD(
      out
        ? {
            leftOut: [...rest, field],
            editing: d.editing === field ? null : d.editing,
          }
        : { leftOut: rest }
    )
  }
  const leftCount = item.changes.filter(
    c => leftOut.includes(c.field) && !fableFields.has(c.field)
  ).length

  // Fields edited beyond what a change proposes (Bryce, 5 Oct 2026: "I
  // want a way of editing other random fields too"), each a row under the
  // proposed ones, from what the record holds now. A decided change shows
  // the ones that went with it, from what they held before.
  const proposedFields = new Set(item.changes.map(c => c.field))
  const extraEdits: Record<string, string> =
    item.type !== 'Change'
      ? {}
      : draftable
        ? d.edits
        : {
            ...(item.status === 'Applied' && item.before
              ? Object.fromEntries(
                  Object.entries(editsAsText(item.edits ?? {})).filter(
                    ([k]) => k in item.before!
                  )
                )
              : {}),
            ...Object.fromEntries(
              Object.entries(fixText).filter(([k]) => !proposedFields.has(k))
            ),
          }
  // A change to a listing on a page kept in a manual order moves it with
  // the Position box, which stands in for its Sort field (Bryce, 13 Dec
  // 2026: "make position appear here"), unless the proposal or Fable
  // already changes Sort. The box shows once it is asked for (picked from
  // "Edit another field", or P) or Sort is edited.
  const placeableChange =
    item.type === 'Change' &&
    Boolean(item.targetTable && item.targetRecord) &&
    keepsOrder(live?.schema ?? []) &&
    !proposedFields.has(SORT_FIELD) &&
    !fableFields.has(SORT_FIELD)
  const [placing, setPlacing] = useState<{
    id: string
    open: boolean
  } | null>(null)
  const placingNow = placing?.id === item.id ? placing : null
  const placeShown =
    placeableChange && (SORT_FIELD in extraEdits || placingNow !== null)
  // P on a change asks for the box; once it shows, P opens its list.
  const [seenPlaceFocus, setSeenPlaceFocus] = useState(placeFocus)
  if (placeFocus !== seenPlaceFocus) {
    setSeenPlaceFocus(placeFocus)
    if (placeableChange && !placeShown) setPlacing({ id: item.id, open: true })
  }
  // A change to a /map listing shows the map strip when it affects where
  // the logo belongs or how big it is, or when asked for under "Edit
  // another field" (Rob, 17 Dec 2026). What it changes is worked out from
  // the record before anything on this card (Fable's own changes included)
  // and after all of it. Once applied it shows for the same reasons, with
  // the logo where it is now; a rejected one keeps the map it was decided
  // on, view-only (Bryce, 2 Jan 2027).
  const applied = item.status === 'Applied'
  const spottable = canMoveSpot(item) && live !== null
  const spotFields = (leaving: string[]) => ({
    ...live?.fields,
    ...Object.fromEntries(
      item.changes
        .filter(
          c =>
            !leaving.includes(c.field) &&
            !gone.includes(c.field) &&
            !fableFields.has(c.field)
        )
        .map(c => [c.field, c.to])
    ),
  })
  const spotAfter = applied
    ? { ...live?.fields, ...fixNow?.fields }
    : { ...spotFields(d.leftOut), ...activeEdits(d) }
  const spotBefore = {
    ...live?.fields,
    ...Object.fromEntries(
      (applied
        ? item.changes.filter(c => !leftOut.includes(c.field))
        : fableChanges
      ).map(c => [c.field, c.from])
    ),
    ...(applied ? item.before : null),
  }
  const spotMoves = spottable ? spotChange(spotBefore, spotAfter) : null
  const [spotAsked, setSpotAsked] = useState('')
  const spotShown =
    spotMoves !== null && (spotMoves.shows || spotAsked === item.id)
  const proposes = (field: string) =>
    proposedFields.has(field) &&
    !fableFields.has(field) &&
    !d.leftOut.includes(field) &&
    !gone.includes(field)
  // A change to a community shows its pin in place of any Latitude and
  // Longitude rows, when it moves the pin or changes the Location it stands
  // for, or when asked for under "Edit another field".
  const pinnable =
    item.type === 'Change' &&
    hasPins(item.targetTable) &&
    Boolean(item.targetRecord) &&
    live !== null
  const pinWas = pinnable ? pinOn(spotBefore, {}) : null
  const pinAfter = pinnable ? pinOn(spotAfter, {}) : null
  const pinShown =
    pinnable &&
    (spotAsked === item.id ||
      PIN_FIELDS.some(k => proposedFields.has(k) && !gone.includes(k)) ||
      !samePlace(pinWas, pinAfter) ||
      plainText(spotBefore.Location) !== plainText(spotAfter.Location))
  const pinProposed = PIN_FIELDS.filter(
    k => proposedFields.has(k) && !fableFields.has(k) && !gone.includes(k)
  )
  const pinLeftOut = pinProposed.some(k => d.leftOut.includes(k))
  // The Location the spot shown was chosen for: the new one, when whoever
  // proposed that gave its spot too.
  const pinLocation = plainText(
    (PIN_FIELDS.some(k => proposes(k) || fableFields.has(k))
      ? spotFields([])
      : spotBefore
    ).Location
  )
  // The Newsletter hold has a place of its own beside the card
  // (NewsletterHold.tsx), so it is in no list further down. A change that
  // is about the hold has it among its lines instead, and so does a decided
  // one that set it.
  const holdInfo = holdField(live?.schema)
  const holdShown =
    holdInfo !== null &&
    (item.type === 'Add' ||
      (item.type === 'Change' &&
        draftable &&
        !proposedFields.has(holdInfo.name) &&
        !fableFields.has(holdInfo.name)))
      ? holdInfo
      : null
  const extraFields =
    item.type !== 'Change'
      ? []
      : [
          ...Object.keys(extraEdits),
          ...(d.editing && !(d.editing in extraEdits) ? [d.editing] : []),
        ].filter(
          k =>
            !proposedFields.has(k) &&
            !fableFields.has(k) &&
            !UNPICKABLE_TYPES.has(types.get(k)?.type ?? '') &&
            !(placeableChange && k === SORT_FIELD) &&
            k !== holdShown?.name &&
            !(spotShown && (k === 'x' || k === 'y')) &&
            !(pinShown && isPinField(k))
        )
  const extraWas = (k: string): unknown =>
    draftable || !item.before || !(k in item.before)
      ? live?.fields[k]
      : item.before[k]
  // A field Fable changed from the chat: its picture is shown as it is;
  // anything else can be edited like a field picked with E, from Fable's
  // value. A decided change shows the edit that went out with it.
  const fableRow = (c: FableChange) => {
    if (touchesPicture(c)) {
      return (
        <FableChangeRow
          key={`fable:${c.field}`}
          change={c}
          page={item.page}
          live={live?.fields[c.field]}
          cap={c.field === cap.field ? cap.cap : undefined}
        />
      )
    }
    const edit = shownEdits[c.field]
    return (
      <ExtraChangeRow
        key={`fable:${c.field}`}
        field={c.field}
        page={item.page}
        info={types.get(c.field)}
        was={c.from}
        fable={c}
        edit={edit}
        editing={d.editing === c.field}
        canEdit={(!revising && draftable) || canFix}
        cap={c.field === cap.field ? cap.cap : undefined}
        onEditing={on => setD({ editing: on ? c.field : null })}
        onFix={fix ? text => fix(c.field, text) : undefined}
        onEdit={text => {
          const edits = { ...d.edits }
          if (text === null) delete edits[c.field]
          else edits[c.field] = text
          setD({ editing: null, edits })
        }}
      />
    )
  }
  const extraRow = (k: string) => (
    <ExtraChangeRow
      key={`extra:${k}`}
      field={k}
      page={item.page}
      info={types.get(k)}
      was={extraWas(k)}
      edit={extraEdits[k]}
      editing={d.editing === k}
      canEdit={canChange || canFix}
      cap={k === cap.field ? cap.cap : undefined}
      onEditing={on => setD({ editing: on ? k : null })}
      onFix={fix ? text => fix(k, text) : undefined}
      onEdit={text => {
        const edits = { ...d.edits }
        if (text === null) delete edits[k]
        else edits[k] = text
        setD({ editing: null, edits })
      }}
    />
  )
  // A change's rows, each field once: what it proposes, what Fable changed
  // from the chat, what was edited by hand; Internal notes under them all.
  const changeRows = notesLast(
    [
      ...new Set([
        ...item.changes.map(c => c.field),
        ...fableFields.keys(),
        ...extraFields,
      ]),
    ].filter(k => !(pinShown && isPinField(k))),
    k => k
  )
  // What the picker offers: the record's other fields that can be typed
  // into, in the table's order, Internal notes last. Sort, on a page kept
  // in a manual order, is Position, with where the listing sits now once
  // the page's order is read (only when the list is opened: it is a read of
  // the whole page).
  const [orderFor, setOrderFor] = useState('')
  const pageOrder = usePageOrder(
    placeableChange && orderFor === item.id ? item.targetTable : null
  )
  const placeNow = (): string =>
    pageOrder === undefined
      ? 'Reading the page…'
      : pageOrder === null
        ? friendly(show(live?.fields[SORT_FIELD]))
        : placeText(
            pageOrder,
            item.targetRecord ?? '',
            sortValue(shownFields[SORT_FIELD])
          )
  // Hide? on an addition once it is on its page, and on any change. A press
  // after the decision takes effect at once, so not where Bryce checks first.
  const canHide =
    item.type === 'Add'
      ? item.status === 'Applied' && !item.declined
      : draftable || checkMode !== 'suggest'
  const pickable =
    item.type !== 'Change' || !live
      ? null
      : notesLast(live.schema, f => f.name)
          .filter(
            f =>
              !HOUSEKEEPING.test(f.name) &&
              !COMPUTED_TYPES.has(f.type) &&
              !UNPICKABLE_TYPES.has(f.type) &&
              !proposedFields.has(f.name) &&
              !fableFields.has(f.name) &&
              !extraFields.includes(f.name) &&
              !(placeShown && f.name === SORT_FIELD) &&
              f.name !== holdShown?.name &&
              (canHide || f.name !== HIDE_FIELD)
          )
          // x and y are one entry, which opens the map strip.
          .filter(
            f =>
              !spottable || (f.name !== 'y' && (f.name !== 'x' || !spotShown))
          )
          // So are a community's Latitude and Longitude.
          .filter(
            f =>
              !pinnable ||
              (f.name !== 'Longitude' && (f.name !== 'Latitude' || !pinShown))
          )
          .map(f =>
            placeableChange && f.name === SORT_FIELD
              ? { name: f.name, label: 'Position', value: placeNow() }
              : spottable && f.name === 'x'
                ? { name: SPOT_ENTRY, value: spotText(spotOf(live.fields, {})) }
                : pinnable && f.name === 'Latitude'
                  ? {
                      name: SPOT_ENTRY,
                      value: pinOn(live.fields, {})
                        ? plainText(live.fields.Location) || 'On the map'
                        : '—',
                    }
                  : { name: f.name, value: worded(f.name, live.fields[f.name]) }
          )
  const pickField = (name: string) => {
    if (name === SPOT_ENTRY) {
      setSpotAsked(item.id)
      return
    }
    if (placeableChange && name === SORT_FIELD) {
      setPlacing({ id: item.id, open: true })
      return
    }
    // A box is ticked or unticked at once; anything else opens its editor.
    if (types.get(name)?.type === 'checkbox') {
      const was = live?.fields[name] === true
      if (fix) fix(name, was ? 'false' : 'true')
      else setD({ edits: { ...d.edits, [name]: was ? 'false' : 'true' } })
    } else {
      setD({ editing: name })
    }
  }
  const cap = descriptionCap(item)

  // An addition to a page kept in a manual order gets the Position
  // picker, which stands in for its Sort field.
  const placeable = item.type === 'Add' && keepsOrder(live?.schema ?? [])
  const sortWas = shownFields[SORT_FIELD]
  // What kind of listing it is, for its own row in the Position list, as
  // it would go out: a proposed value or an edit goes before the record's.
  const ownCategory = categoryOf(item.targetTable, live?.schema ?? [], {
    ...shownFields,
    ...(draftable
      ? {
          ...Object.fromEntries(
            item.changes
              .filter(c => !leftOut.includes(c.field))
              .map(c => [c.field, c.to])
          ),
          ...activeEdits(d),
        }
      : {}),
  })
  // Why a passed addition can't be published; null on a change, which can.
  const tooLate = passedBlock(item)
  const unplaced = unplacedAdd(item, live, activeEdits(d))
  // A /map addition gets the map strip, which stands in for its x and y
  // fields. An open one goes out at the strip's suggested spot unless the
  // record or the edits already place it. One that can no longer be moved
  // here, such as a policy org held for its week's notice, still shows
  // where it is (Bryce, 2 Jan 2027: "In Done Today, the map appears to
  // disappear"); with no place there is nothing to show, and no spot is
  // suggested for it.
  const spotted =
    wantsSpot(item) &&
    Boolean(item.targetRecord) &&
    (draftable || canFix || spotOf(shownFields, activeEdits(d)) !== null)
  // A community's Latitude and Longitude are its pin on the map, before the
  // decision and after it.
  const pinnedAdd =
    item.type === 'Add'
      ? pinnedOf(
          item.targetTable,
          savePin
            ? { ...shownFields, ...live?.fields, ...fixNow?.fields }
            : shownFields,
          savePin ? {} : d.edits
        )
      : null
  const going =
    spotted && draftable
      ? withSpot(activeEdits(d), live?.fields ?? item.fields ?? {}, spot)
      : activeEdits(d)
  const unfilled = unfilledAdd(item, live, going)
  // Accept as the page shows it. A suggested one carries the "why" note,
  // when there is one, as its reason (queue-suggest.ts), so Bryce reads it
  // on his card.
  const acceptNow = () => {
    const why = d.note.trim()
    return act('accept', {
      edits: withLeftOut(coerceEdits(going, original, types), d.leftOut),
      keep: fableKept,
      ...(mode === 'suggest' && why ? { reason: why } : {}),
      // The spot went in just now, with this press: nobody picked it.
      ...(mode === 'suggest'
        ? {
            spotFilled:
              spotOf({}, going) !== null && spotOf({}, activeEdits(d)) === null,
          }
        : {}),
    })
  }
  // A pressed while one of those is missing: the note saying so flashes
  // red for a moment (Bryce, 5 Nov 2026). A new key restarts the flash on
  // each press; it clears when the animation ends, so the note never
  // flashes just by appearing.
  const [flash, setFlash] = useState<number | null>(null)
  const [seenFlash, setSeenFlash] = useState(blockedFlash)
  if (blockedFlash !== seenFlash) {
    setSeenFlash(blockedFlash)
    setFlash(blockedFlash)
  }
  // A rule that can't be applied yet, and why (queue-rule-held.ts).
  const ruleWait = ruleWaitNote(item)
  const blockedNote = (id: string, text: React.ReactNode) => (
    <span
      key={`${id}-${flash ?? 'still'}`}
      className={`${styles.note} ${flash !== null ? styles.noteFlash : ''}`}
      onAnimationEnd={() => setFlash(null)}
    >
      {text}
    </span>
  )
  // It comes and goes with every reply, so it only ever takes the room left
  // beside the buttons: as a line of its own it made the bar taller each
  // time (Bryce, 22 Dec 2026). No room, no note; the chat shows the reply
  // under way, and the toast says what a decision waits for.
  const replyingNote =
    replyHolds && !recordWaits && !d.busy ? (
      <span className={styles.replyingNote} title={REPLY_HOLDS}>
        <span className={styles.note}>{REPLY_HOLDS_SHORT}</span>
      </span>
    ) : null

  const hasCard =
    item.type === 'Change' && Boolean(item.targetTable && item.targetRecord)
  const showsCard =
    hasCard ||
    (item.type === 'Add' && Boolean(item.targetTable && item.targetRecord))
  // A Comb row's excerpt is where Comb found the listing, which the head
  // shows as its Source line; every other intake's is the words that
  // opened the item.
  const excerpt = item.source === 'Comb' ? null : item.sourceExcerpt
  const excerptBlock = excerpt ? (
    <section className={styles.block}>
      <h3 className={styles.h3}>
        {item.source === 'Broom'
          ? 'What Broom found'
          : item.source === CHAT_SOURCE
            ? chatHeading(item.chatBy)
            : item.filedBy
              ? filedHeading(item.filedBy)
              : 'What they wrote'}
      </h3>
      {item.source === 'Broom' ? (
        <div className={styles.finding}>
          <p className={styles.findingLead}>
            {linkify(splitExcerpt(excerpt).lead)}
          </p>
          {splitExcerpt(excerpt).detail && (
            // Broom's evidence, folded away: the summary is what gets
            // read (Bryce, 11 Sept 2026); the rest is there on a click.
            <details className={styles.findingMore}>
              <summary>Details</summary>
              <p className={styles.findingDetail}>
                {linkify(splitExcerpt(excerpt).detail ?? '')}
              </p>
            </details>
          )}
        </div>
      ) : item.saidBy ? (
        <Said by={item.saidBy} text={excerpt} />
      ) : (
        <blockquote className={styles.quote}>{excerpt}</blockquote>
      )}
    </section>
  ) : null

  // A draft the Mac saved: whose Gmail it is in and, for the person whose
  // it is, a link to the thread there (the Mac's own link for the owner, a
  // search for the person in a teammate's: queue-source.ts, mailHref).
  const savedDraft = (box: DraftBox) => {
    const mail = [item.emailLink, item.sourceLink].find(l =>
      l?.startsWith('https://mail.google.com/')
    )
    const thread =
      mail && isOwnGmail(box, me)
        ? mailHref({
            link: mail,
            owner,
            mailbox,
            person: { to: item.replyTo },
            at: null,
          })
        : null
    return (
      <>
        Saved as a draft in {whoseGmail(box, me)}
        {thread && (
          <>
            {' · '}
            <a href={thread} target="_blank" rel="noreferrer">
              open the thread
            </a>
          </>
        )}
        . Nothing was sent.
      </>
    )
  }

  // The reply draft sits beside what they wrote (an exchange), or under the
  // card row when a Change shows its card.
  // A rejected item's reply is the one written for the rejection; the
  // accept's draft no longer applies.
  const rejectReplyBlock =
    item.rejectReply || wantsRejectReply(item) ? (
      <section className={styles.block}>
        <h3 className={styles.h3}>
          Reply{item.replyTo ? ` to ${replyWho(item)}` : ''}
        </h3>
        {item.rejectReply?.text &&
          (item.source === 'Discord' ? (
            <CopyBox text={item.rejectReply.text} />
          ) : (
            <ReplyDraft
              text={item.rejectReply.text}
              edited={false}
              canEdit={false}
              onEdit={() => {}}
            />
          ))}
        <p className={styles.note}>
          {item.source === 'Discord' ? (
            item.rejectReply?.state === 'ready' ? (
              <>
                Click it to copy, then send it yourself
                {item.sourceLink ? (
                  <>
                    {' '}
                    <a href={discordAppLink(item.sourceLink)}>on Discord</a>
                  </>
                ) : (
                  ' on Discord'
                )}
                . Nothing was sent.
              </>
            ) : item.rejectReply?.state === 'failed' ? (
              `The reply could not be written${item.rejectReply.error ? `: ${item.rejectReply.error}` : '.'}`
            ) : item.rejectReply?.text ? (
              'Getting it ready to copy. Nothing is sent.'
            ) : (
              'Fable is writing it from your reason. Nothing is sent.'
            )
          ) : item.rejectReply?.state === 'saved' ? (
            savedDraft(item.rejectReply.box)
          ) : item.rejectReply?.state === 'failed' ? (
            `The draft could not be saved${item.rejectReply.error ? `: ${item.rejectReply.error}` : '.'}`
          ) : item.rejectReply?.text ? (
            'Saving it in Gmail as a draft. Nothing is sent.'
          ) : (
            'Fable is writing it from your reason; it goes into Gmail as a draft. Nothing is sent.'
          )}
        </p>
      </section>
    ) : null
  // The rejection reply, written in advance for each reason (Bryce, 5 Oct
  // 2026: "in the same way as the accept reply"): shown under the accept
  // reply, following the reason in focus while the reasons are open, and
  // sent with Reject exactly as it reads. A typed reason has Fable write it
  // from that reason instead, unless the reply was edited.
  const declineChip = shownDeclineChip(
    item.rejectChips,
    item.rejectDrafts,
    d.mode === 'reject' ? d.focusChip : null
  )
  // The box exists for an open item with someone to reply to who doesn't
  // already have a decline; it shows once there is a decline to put in it
  // (one written for a reason, an edit, or Fable's from the chat).
  const hasDeclineBox =
    isOpen(item) && Boolean(item.replyTo) && !item.declinedBefore
  const showDecline =
    hasDeclineBox && (declineChip !== null || d.decline !== null)
  const declineFromReason =
    d.mode === 'reject' && d.other.trim() !== '' && d.decline === null
  const declineText =
    d.decline ?? (declineChip ? item.rejectDrafts[declineChip] : '')
  const declineBlock = showDecline ? (
    <section className={styles.block} ref={declineRef}>
      <h3 className={styles.h3}>Reply if you reject</h3>
      {declineFromReason ? (
        <p className={styles.note}>
          Fable writes this one from your reason when you reject.
        </p>
      ) : item.source === 'Discord' ? (
        // The same box as the accept's Discord reply above it: click to
        // copy, no typing here (Bryce, 15 Oct 2026: "why do these have
        // different buttons?").
        <CopyBox text={declineText} />
      ) : d.editingDecline ? (
        <DictatedBox
          key={item.id}
          className={styles.replyInput}
          rows={Math.min(14, Math.max(4, declineText.split('\n').length + 1))}
          autoFocus
          defaultValue={declineText}
          onCancel={() => setD({ editingDecline: false })}
          onLeave={text =>
            setD({
              editingDecline: false,
              decline:
                declineChip && text === item.rejectDrafts[declineChip]
                  ? null
                  : text,
            })
          }
        />
      ) : (
        <ReplyDraft
          text={declineText}
          edited={d.decline !== null}
          canEdit={!revising}
          onEdit={() => setD({ editingDecline: true })}
        />
      )}
      {!declineFromReason && (
        <p className={styles.note}>
          {mode === 'suggest' ? (
            suggestReplyNote(item)
          ) : (
            <>
              {d.decline !== null || !declineChip
                ? 'Reject'
                : `Reject for “${declineChip}”`}
              {item.source === 'Discord'
                ? ' copies this, ready to paste in Discord. Nothing is sent.'
                : ' saves this as a Gmail draft. Nothing is sent.'}
            </>
          )}
        </p>
      )}
    </section>
  ) : null

  const acceptBlock =
    item.status === 'Rejected' ? null : item.replyDraft ? (
      <section className={styles.block}>
        <h3 className={styles.h3}>
          {showDecline
            ? `Reply if you ${item.type === 'Add' ? 'publish' : 'accept'}`
            : 'Reply draft'}
          {item.replyTo
            ? `${showDecline ? ' ·' : ''} to ${replyWho(item)}`
            : ''}
          {item.source === 'Discord' &&
            d.reply !== null &&
            d.reply !== item.replyDraft && (
              <em className={styles.edited}>edited</em>
            )}
        </h3>
        {item.source === 'Discord' ? (
          // A Discord reply is not typed over here: one click puts it on the
          // clipboard, and Bryce pastes it in Discord (14 Sept 2026). The
          // chat can rewrite it, though.
          <CopyBox text={d.reply ?? item.replyDraft} />
        ) : d.editingReply ? (
          <DictatedBox
            key={item.id}
            className={styles.replyInput}
            rows={Math.min(
              14,
              Math.max(4, item.replyDraft.split('\n').length + 1)
            )}
            autoFocus
            defaultValue={d.reply ?? item.replyDraft}
            onCancel={() => setD({ editingReply: false })}
            onLeave={text => setD({ editingReply: false, reply: text })}
          />
        ) : (
          <ReplyDraft
            text={d.reply ?? item.replyDraft}
            edited={d.reply !== null && d.reply !== item.replyDraft}
            canEdit={!revising && isOpen(item)}
            onEdit={() => setD({ editingReply: true })}
          />
        )}
        {item.source === 'Discord' ? (
          isOpen(item) && (
            <p className={styles.note}>
              {mode === 'suggest' ? (
                suggestReplyNote(item)
              ) : (
                <>
                  {acceptLabel(item, activeEdits(d), d.leftOut)} copies this,
                  ready to paste in Discord. Nothing is sent.
                </>
              )}
            </p>
          )
        ) : (
          <p className={styles.note}>
            {item.replyStatus === 'Saved'
              ? savedDraft(item.replyBox)
              : item.replyStatus === 'Failed'
                ? `The draft could not be saved${item.error ? `: ${item.error}` : '.'}`
                : isOpen(item)
                  ? mode === 'suggest'
                    ? suggestReplyNote(item)
                    : `${acceptLabel(item, activeEdits(d), d.leftOut)} saves this as a Gmail draft. Nothing is sent.`
                  : replyLabel(item, me)}
          </p>
        )}
      </section>
    ) : null

  // A Form row the Mac could write no reply for says why, where the draft
  // would be, instead of leaving the spot empty (Bryce, 8 Oct 2026: "please
  // tell me in the listing (same place)").
  const noReplyBlock =
    item.noReply && !item.replyDraft ? (
      <section className={styles.block}>
        <h3 className={styles.h3}>No reply draft</h3>
        <p className={styles.note}>
          {item.noReply === 'no email'
            ? 'The form came in without an email address, so there’s no one to reply to.'
            : 'The form left an email address, but its Airtable notification isn’t in Gmail, so there’s no thread to reply in yet. The Mac looks again every 6 hours.'}
        </p>
      </section>
    ) : null

  // He already answered them by hand in the request's thread: no draft on
  // either decision, and the item says so where the replies would be (Bryce,
  // 12 Oct 2026, after a second decline nearly went to someone he had
  // already answered).
  const alreadyBlock = item.alreadyReplied ? (
    <section className={styles.block}>
      <h3 className={styles.h3}>
        Already replied{item.replyTo ? ` to ${item.replyTo}` : ''}
      </h3>
      <p className={styles.note}>
        You replied by hand on {item.alreadyReplied.date}
        {item.alreadyReplied.link && (
          <>
            {' · '}
            <a href={item.alreadyReplied.link} target="_blank" rel="noreferrer">
              see your reply
            </a>
          </>
        )}
        {isOpen(item)
          ? `, so ${acceptLabel(item)} and Reject save no new draft.`
          : ', so no new draft was saved.'}
      </p>
    </section>
  ) : null

  // Brought back after a decline with no word from them since: they have
  // the decline, and a second one never goes (Bryce, 20 Oct 2026).
  const declinedBlock =
    item.declinedBefore && isOpen(item) ? (
      <section className={styles.block}>
        <h3 className={styles.h3}>If you reject it again</h3>
        <p className={styles.note}>
          They already have your decline
          {item.declinedBefore.date ? ` from ${item.declinedBefore.date}` : ''},
          so Reject saves no new draft.
        </p>
      </section>
    ) : null

  const replyBlock = alreadyBlock ? (
    alreadyBlock
  ) : item.status === 'Rejected' ? (
    (rejectReplyBlock ?? noReplyBlock)
  ) : acceptBlock || declineBlock || declinedBlock ? (
    <div className={styles.replies}>
      {acceptBlock}
      {declineBlock ?? declinedBlock}
    </div>
  ) : (
    noReplyBlock
  )

  // A request and its reply side by side, so the two read as one exchange
  // (Bryce, 14 Sept 2026).
  const exchangeBlock =
    excerptBlock && replyBlock ? (
      <div className={styles.exchange}>
        {excerptBlock}
        {replyBlock}
      </div>
    ) : (
      excerptBlock
    )
  // An addition shows its card and fields once there are any to show.
  const addsCard =
    item.type === 'Add' &&
    Boolean(item.targetTable && item.targetRecord && (live || item.fields))

  // A declined addition the Mac deleted a day later: only its saved copy
  // is left until Reopen rebuilds it.
  const recordGone =
    !isOpen(item) && item.declined && item.status !== 'Rejected'

  // Brought back after a decline (queue-reopen.ts): their reply on top,
  // with Fable's one line on whether it changes the call; or, when Bryce
  // reopened it himself, how it came back.
  const pushback = isOpen(item) ? item.pushback : null
  // Back from "Review again" (Bryce, 20 Oct 2026: "I need to know
  // if something is coming back a week later").
  const back = backFrom(item)
  // A question he asked them before deciding (queue-asked.ts): their answer
  // on top once it is in; until then, where the question stands.
  const question = isOpen(item) ? askedNow(item) : null
  const asked = item.asked
  const reviewed = question === 'answered' ? reviewNow(item) : null
  // Fable's review with their answer goes at the foot of the chat, in the
  // order things happened, and the review the item showed before it stays
  // at the panel's head (Bryce, 25 Nov 2026, on Fangcun AI: "The original
  // review should be at the top"). Null for a review the Mac kept no
  // pair for: that one is still the panel's head, as before.
  const answered = answeredReview(item)
  // A chat panel on this item: the Mac's, or else the team's.
  const teamChat = chatAgent === null ? chatTeam : null
  const chatShown = chatAgent !== null || teamChat !== null
  // What the note card's button asks Fable (ForBryceCard, onAskFable).
  const [say, setSay] = useState<{ text: string; tick: number } | null>(null)
  // With no chat panel on this item (the Mac went away, say), no panel can
  // say its reply ended: nothing is being written here, as far as this
  // page can tell.
  useEffect(() => {
    if (!chatShown) onReplying?.(null)
  }, [chatShown, item.id, onReplying])
  const answeredWhere = chatShown
    ? 'at the bottom of the chat'
    : 'under the first one'
  // "Open in Gmail" for this person: the Mac's links are into the owner's
  // Gmail, so a teammate's searches their own (queue-source.ts, mailHref).
  const gmail = (
    link: string | null,
    person: { from: string | null } | { to: string | null },
    at: string | null
  ) => mailHref({ link, owner, mailbox, person, at })
  const answerLink = asked?.answer
    ? gmail(asked.answer.link, { from: asked.answer.from }, asked.answer.at)
    : null
  const sentLink = asked
    ? gmail(asked.sentLink, { to: asked.to }, asked.sentAt)
    : null
  const askedBlock =
    !question || !asked ? null : question === 'answered' && asked.answer ? (
      <section className={`${styles.block} ${styles.pushback}`}>
        <h3 className={`${styles.h3} ${styles.withIcon}`}>
          <Icon src={ICON.requests} size={12} />
          {asked.answer.who || 'They'} answered your question
          {asked.answer.at && (
            <span className={styles.when}>{ago(asked.answer.at)}</span>
          )}
          {answerLink && (
            <a
              className={styles.pushbackLink}
              href={answerLink}
              target="_blank"
              rel="noreferrer"
            >
              Open in Gmail
            </a>
          )}
        </h3>
        {asked.text && (
          <p className={styles.found}>
            <span className={styles.foundLabel}>You asked</span> {asked.text}
          </p>
        )}
        <p className={styles.pushbackText}>
          {asked.answer.text ||
            'Their email has no text of its own. Open it in Gmail.'}
        </p>
        {reviewed && (
          <p className={styles.pushbackTake}>
            <span className={styles.withIcon}>
              <Icon src={ICON.stars} size={12} />
              Fable
            </span>{' '}
            {reviewed === 'done'
              ? answered
                ? `reviewed it again with their answer · the new review is ${answeredWhere}`
                : 'reviewed it again with their answer, so the verdict here is the new one'
              : 'is reviewing it again with their answer…'}
          </p>
        )}
      </section>
    ) : (
      <>
        <p className={`${styles.note} ${styles.withIcon} ${styles.returnNote}`}>
          <Icon
            src={
              question === 'draft'
                ? ICON.mail
                : question === 'waiting'
                  ? ICON.sent
                  : ICON.timer
            }
            size={12}
          />
          {question === 'draft'
            ? `${questionDraft(asked, me)}, not sent yet · once it is, this item waits out of the way until they answer`
            : question === 'waiting'
              ? `Waiting on them · you asked on ${dayMonth(asked.sentAt as string)} · it comes back when ${asked.elsewhere ? 'you paste their answer into the chat' : 'they answer'}, or on ${dayMonth(waitEnds(asked, addedDates(item)) as string)} if they don't`
              : `No answer · you asked on ${dayMonth(asked.sentAt as string)} and they haven't replied`}
          {sentLink && (
            <a
              className={styles.pushbackLink}
              href={sentLink}
              target="_blank"
              rel="noreferrer"
            >
              Open in Gmail
            </a>
          )}
        </p>
        {asked.text && (
          <p className={styles.found}>
            <span className={styles.foundLabel}>You asked</span> {asked.text}
          </p>
        )}
      </>
    )
  // Looking back on a decided item: the question he waited on before
  // deciding, how long, and whether they answered (queue-asked.ts,
  // waitedBefore).
  const waited = isOpen(item) ? null : waitedBefore(item)
  // Their answer once they gave one, else the question he sent.
  const waitedAnswer = waited?.answered ? waited.asked.answer : null
  const waitedLink = waited
    ? ((waitedAnswer
        ? gmail(waitedAnswer.link, { from: waitedAnswer.from }, waitedAnswer.at)
        : null) ??
      gmail(waited.asked.sentLink, { to: waited.asked.to }, waited.sentAt))
    : null
  const waitedBlock = waited ? (
    <section className={`${styles.block} ${styles.pushback}`}>
      <h3 className={`${styles.h3} ${styles.withIcon}`}>
        <Icon src={ICON.timer} size={12} />
        {waited.days === null
          ? 'You waited on them before deciding'
          : `You waited ${waitedFor(waited.days)} on them before deciding`}
        {waitedLink && (
          <a
            className={styles.pushbackLink}
            href={waitedLink}
            target="_blank"
            rel="noreferrer"
          >
            Open in Gmail
          </a>
        )}
      </h3>
      <p className={styles.found}>
        <span className={styles.foundLabel}>
          You asked on {dayMonth(waited.sentAt)}
        </span>{' '}
        {waited.asked.text || 'Your question has no text of its own.'}
      </p>
      {waited.answered && waited.asked.answer ? (
        <>
          <p className={styles.found}>
            <span className={styles.foundLabel}>
              {waited.asked.answer.who || 'They'} answered
              {waited.asked.answer.at
                ? ` on ${dayMonth(waited.asked.answer.at)}`
                : ''}
            </span>
          </p>
          <p className={styles.pushbackText}>
            {waited.asked.answer.text ||
              'Their email has no text of its own. Open it in Gmail.'}
          </p>
        </>
      ) : (
        <p className={styles.found}>
          <span className={styles.foundLabel}>No answer</span>{' '}
          {waited.endedAt
            ? `by the time you decided on ${dayMonth(waited.endedAt)}`
            : 'before you decided'}
        </p>
      )}
    </section>
  ) : null
  const pushbackLink = pushback
    ? gmail(pushback.link, { from: pushback.from }, pushback.at)
    : null
  const returnBlock = pushback ? (
    <section className={`${styles.block} ${styles.pushback}`}>
      <h3 className={`${styles.h3} ${styles.withIcon}`}>
        <Icon src={ICON.requests} size={12} />
        {pushback.name || pushback.from || 'They'} replied to your decline
        {pushback.at && <span className={styles.when}>{ago(pushback.at)}</span>}
        {pushbackLink && (
          <a
            className={styles.pushbackLink}
            href={pushbackLink}
            target="_blank"
            rel="noreferrer"
          >
            Open in Gmail
          </a>
        )}
      </h3>
      <p className={styles.pushbackText}>{pushback.text}</p>
      <p className={styles.pushbackTake}>
        <span
          className={`${styles.withIcon} ${
            pushback.changes === 'yes'
              ? styles.yes
              : pushback.changes === 'no'
                ? styles.no
                : pushback.changes === 'unsure'
                  ? styles.maybe
                  : ''
          }`}
        >
          <Icon src={ICON.stars} size={12} />
          Fable
        </span>{' '}
        {pushback.take ?? 'is reading their reply…'}
      </p>
    </section>
  ) : item.reopened && isOpen(item) ? (
    <p className={`${styles.note} ${styles.withIcon} ${styles.returnNote}`}>
      <Icon src={ICON.reopen} size={12} />
      Brought back {ago(item.reopened.at)}
      {item.reopened.rebuilt
        ? ' · the listing was rebuilt from the saved copy, unpublished'
        : ''}
      {item.reopened.logo === 'wanted'
        ? ' · Fable is finding its logo'
        : item.reopened.logo === 'none'
          ? ' · no logo found, add one before Publish'
          : ''}
    </p>
  ) : back ? (
    <p className={`${styles.note} ${styles.withIcon} ${styles.returnNote}`}>
      <Icon src={ICON.clock} size={12} />
      Back after {weeksWord(back.weeks)} · you set it aside on{' '}
      {dayMonth(back.since)}
      {item.type === 'Add' && item.targetRecord
        ? ' · Fable reviewed it again'
        : ' · not checked again since'}
    </p>
  ) : null

  // The side panel: the verdict with its reasons, and under it the chat
  // with Fable (when the Mac agent is up), which is there for every item.
  const hasVerdict = Boolean(item.verdict) || item.reasons.length > 0
  // What Fable checked on public pages before its verdict on a requested
  // change (queue-checked.ts). A rule has none.
  const checked = item.type === 'Rule' ? [] : (item.checked ?? [])
  const showAside = hasVerdict || checked.length > 0 || chatShown
  // Where Comb found the listing: the "Source:" line of its own Airtable
  // comment, read here as it is in Airtable (Bryce, 17 Sept 2026).
  const found =
    item.source === 'Comb' && item.sourceExcerpt
      ? foundLabel(item.sourceExcerpt)
      : null
  const foundHref =
    item.source === 'Comb' && item.sourceExcerpt
      ? foundLink(item.sourceExcerpt)
      : null
  // The post is what Q opens, so its key sits beside it.
  const foundText = foundHref ? (
    <>
      <a
        className={styles.foundLink}
        href={foundHref}
        target="_blank"
        rel="noreferrer"
      >
        {found}
      </a>
      {source?.kind !== 'saved' && <kbd>Q</kbd>}
    </>
  ) : (
    found
  )
  // A saved copy in place of a source this person can't open: a button in
  // the head, and the copy itself under it (queue-source.ts).
  const saved = source?.kind === 'saved' ? source : null
  const savedSays = saved ? savedWords(saved.place) : null
  const privateLink = (url: string | null | undefined) =>
    Boolean(saved && url && !onHost(url, 'airtable.com') && url !== saved.href)
  // Where Q takes this person when it isn't the owner's own link: a
  // teammate's own copy of a form's email, in their Gmail. The head's link
  // to that email goes there too.
  const ownHref =
    source?.kind === 'link' && source.href !== sourceHref(item)
      ? source.href
      : null
  const savedBlock =
    saved && savedSays && sourceShown ? (
      <section className={styles.block} data-saved-source>
        <h3 className={styles.h3}>{savedSays.heading}</h3>
        <p className={styles.note}>
          {saved.text
            ? savedSays.note
            : saved.place === 'form'
              ? savedSays.note
              : 'No copy was saved. Use Ask Bryce if you need to see it.'}
        </p>
        {saved.text && (
          <blockquote className={`${styles.quote} ${styles.savedText}`}>
            {saved.text}
          </blockquote>
        )}
        {saved.href && savedSays.linkLabel && (
          <p className={styles.note}>
            <a
              className={styles.withIcon}
              href={saved.href}
              target="_blank"
              rel="noreferrer"
            >
              <Icon src={linkIcon(saved.href)} size={12} />
              {savedSays.linkLabel}
            </a>
          </p>
        )}
      </section>
    ) : null

  const holdBlock = holdShown ? (
    <NewsletterHold
      value={
        draftable && holdShown.name in d.edits
          ? d.edits[holdShown.name]
          : shownFields[holdShown.name]
      }
      choices={holdShown.choices ?? []}
      canEdit={canChange || canFix}
      stepTick={canFix ? undefined : holdStep}
      marks={
        <>
          {draftable && holdShown.name in d.edits && (
            <em className={styles.edited}>edited</em>
          )}
          <ByFable change={fableFields.get(holdShown.name)} />
          {flagged.has(holdShown.name) && <Flagged />}
        </>
      }
      onPick={to => {
        if (fix) {
          fix(holdShown.name, to)
          return
        }
        // Back to what the listing has is not an edit.
        const edits = { ...d.edits }
        if (to === (holdOf(original[holdShown.name]) ?? '')) {
          delete edits[holdShown.name]
        } else edits[holdShown.name] = to
        setD({ edits })
      }}
    />
  ) : null

  const nav = navPage(item)

  return (
    <div
      className={`${styles.detailInner} ${showAside ? styles.detailTwoCol : ''}`}
    >
      <div className={styles.detailMain}>
        {onBack && (
          <div className={styles.backRow}>
            <button className={styles.backLink} onClick={onBack}>
              <span className={styles.backArrow}>
                <Icon src={ICON.arrow} size={12} />
              </span>
              {backTo} <kbd>Esc</kbd>
            </button>
            {onNext && (
              <button className={styles.backLink} onClick={onNext}>
                Next <Icon src={ICON.arrow} size={12} /> <kbd>Tab</kbd>
              </button>
            )}
          </div>
        )}
        <div className={styles.detailHead}>
          <div className={styles.pills}>
            {/* Every rule's source is Teach (all 210 rule rows by
                11 Dec 2026), so a rule shows its rulebook in its place
                (Bryce: "Is the teach part redundant?"). */}
            {isRule(item) ? (
              <RuleBookTag item={item} />
            ) : (
              <span className={styles.source}>
                <Icon src={sourceIcon(item)} size={12} />
                {teamFinder(item)
                  ? `Team find · ${sourceWord(item)}`
                  : item.source}
              </span>
            )}
            {/* The verdict heads the panel on the right, so it is not
                repeated here. */}
            {/* Not on a rule: its page is only where the decision that
                taught it was made, and most rules apply on every page
                (Bryce, 11 Dec 2026: "surely some rules apply to multiple
                resource pages"). How it came about names that page. */}
            {item.page && !isRule(item) && (
              // The live page, landing on this record's card (every card
              // carries its record id as an anchor) so the change can be
              // checked on the site.
              <a
                className={nav ? styles.pageNav : styles.pageTag}
                href={livePageUrl(item)}
                target="_blank"
                rel="noreferrer"
                title="Opens the live card and copies the listing's name"
                onClick={() => copyListingName(name)}
              >
                {nav ? (
                  <PageTagBody
                    nav={nav}
                    recurring={item.targetTable === RECURRING_TABLE}
                  />
                ) : (
                  pageLabel(item)
                )}
                <kbd>D</kbd>
              </a>
            )}
            <span className={styles.when}>{ago(item.createdAt)}</span>
            <div className={styles.links}>
              {/* A form's own link is its record in Airtable; the email it
                  arrived as sits beside it, and is what Q opens. When the
                  row's own link already IS that email (a correction the Mac
                  turned into a new listing), the button below opens it, so
                  this one is left out rather than shown twice (Bryce,
                  18 Nov 2026: "There are two buttons here"). */}
              {saved && savedSays && (
                <button
                  type="button"
                  className={`${styles.linkButton} ${styles.withIcon}`}
                  aria-expanded={sourceShown}
                  onClick={() => onSourceShown(!sourceShown)}
                >
                  <Icon
                    src={
                      saved.place === 'dm' || saved.place === 'discord'
                        ? ICON.discord
                        : saved.place === 'slack'
                          ? ICON.external
                          : ICON.mail
                    }
                    size={12}
                  />
                  {savedSays.heading}
                  <kbd>Q</kbd>
                </button>
              )}
              {item.emailLink &&
                item.emailLink !== item.sourceLink &&
                !privateLink(item.emailLink) &&
                sourceHref(item) === item.emailLink && (
                  <a
                    href={ownHref ?? item.emailLink}
                    target="_blank"
                    rel="noreferrer"
                    className={styles.withIcon}
                  >
                    <Icon src={linkIcon(item.emailLink)} size={12} />
                    {linkLabel(item.emailLink)}
                    <kbd>Q</kbd>
                  </a>
                )}
              {item.sourceLink && !privateLink(item.sourceLink) && (
                <a
                  href={
                    ownHref && sourceHref(item) === item.sourceLink
                      ? ownHref
                      : item.sourceLink
                  }
                  target="_blank"
                  rel="noreferrer"
                  className={styles.withIcon}
                >
                  <Icon src={linkIcon(item.sourceLink)} size={12} />
                  {linkLabel(item.sourceLink)}
                  {/* Q opens the email or Discord message, never Airtable;
                      a Comb find's Q is its Source link instead. */}
                  {!saved && sourceHref(item) === item.sourceLink && (
                    <kbd>Q</kbd>
                  )}
                </a>
              )}
            </div>
          </div>
          {/* Where Comb found the listing heads the panel on the right;
              with no panel it sits here instead. */}
          {found && !showAside && (
            <p className={styles.found}>
              <span className={styles.foundLabel}>Source</span> {foundText}
            </p>
          )}
          {/* With a card on show the heading only repeats what Broom found
              (or the record's name), so it is left out. */}
          {!showsCard && (
            <h2 className={styles.title}>
              {isRule(item)
                ? bareRuleTitle(item)
                : item.type === 'Add'
                  ? name
                  : splitTitle(item).heading}
            </h2>
          )}
        </div>

        {returnBlock}
        {savedBlock}

        {/* Keyed by the item so its state starts afresh on another one.
            The field picker further down is keyed the same way and sits
            beside this card, so each says what it is: two children of one
            parent must not share a key. */}
        <ForBryceCard
          key={`for-bryce:${item.id}`}
          item={item}
          asking={askingFor === item.id}
          onAsking={on => setAskingFor(on ? item.id : null)}
          onForBryce={onForBryce}
          focusTick={askFocus}
          note={d.note}
          onNote={readOnly ? undefined : note => setDraft({ note })}
          noteTick={noteTick}
          onSendBack={onSendBack ?? undefined}
          base={
            live || item.type === 'Add' ? { fields: original, types } : null
          }
          onAskFable={
            chatShown
              ? text => setSay(s => ({ text, tick: (s?.tick ?? 0) + 1 }))
              : undefined
          }
        />
        {askedBlock}
        {waitedBlock}
        {noticeWords && (
          <p className={`${styles.passedBox} ${styles.noticeBox}`}>
            <span className={`${styles.withIcon} ${styles.passedHead}`}>
              <Icon src={ICON.clock} size={16} />
              {noticeWords.head}
            </span>
            {noticeWords.text}
          </p>
        )}
        {item.passed && isOpen(item) && (
          <p className={styles.passedBox}>
            <span className={`${styles.withIcon} ${styles.passedHead}`}>
              <Icon src={ICON.clock} size={16} />
              Passed
            </span>
            {passedNote(item)}
          </p>
        )}

        {/* The record as the site shows it, with the proposed change laid
            over it, so the effect of Accept is visible. A field Fable already
            changed is left as the record holds it – Apply keeps Fable's – so
            the card does not show a proposal that will never land (12 Oct
            2026: AI Safety Purdue's card kept the proposed wordmark after
            Fable had put the bare mark on the listing). */}
        {hasCard && (
          <div className={styles.cardRow}>
            <SitePreview
              table={item.targetTable ?? ''}
              record={item.targetRecord ?? ''}
              edits={{
                ...Object.fromEntries(
                  item.changes
                    .filter(
                      c =>
                        !fableFields.has(c.field) && !leftOut.includes(c.field)
                    )
                    .map(c => [c.field, c.to])
                ),
                // An applied change shows the edits that went out with it.
                ...(isOpen(item)
                  ? editsToSave()
                  : item.status === 'Applied'
                    ? item.edits
                    : null),
              }}
            />
            <div className={styles.cardRowText}>
              {holdBlock && (
                <div className={`${styles.fields} ${styles.fieldsBeside}`}>
                  {holdBlock}
                </div>
              )}
              {excerptBlock}
            </div>
          </div>
        )}

        {!hasCard && !addsCard && exchangeBlock}

        {/* Edits typed on the page, in the field's own shape. Name, link,
            description and logo sit beside the card, in the room it leaves
            (Bryce, 24 Sept 2026). What they wrote and the reply come under
            the card, never above it, where they pushed it off the screen
            (Bryce, 22 Dec 2026); the other fields follow. */}
        {addsCard && item.targetTable && item.targetRecord && (
          <>
            <div className={styles.cardRow}>
              {recordGone ? (
                // No card to build: the record is gone.
                <section className={styles.block}>
                  <p className={styles.note}>
                    The listing was deleted a day after the decline; these are
                    its fields as saved then. Reopen rebuilds it.
                  </p>
                </section>
              ) : (
                <SitePreview
                  table={item.targetTable ?? ''}
                  record={item.targetRecord ?? ''}
                  edits={editsToSave()}
                />
              )}
              <Fields
                part="main"
                lead={holdBlock}
                item={item}
                fields={shownFields}
                schema={live?.schema ?? []}
                fable={fableFields}
                flagged={flagged}
                onImage={onImage}
                d={d}
                setD={setD}
                readOnly={readOnly}
                onFix={fix}
              />
            </div>
            {exchangeBlock}
            {placeable && (
              <Position
                key={item.id}
                table={item.targetTable}
                record={item.targetRecord}
                name={name}
                logo={logo}
                category={ownCategory}
                value={SORT_FIELD in d.edits ? d.edits[SORT_FIELD] : sortWas}
                edited={SORT_FIELD in d.edits}
                canEdit={(!revising && draftable) || canFix}
                unseen={!placeSeen && !fix && !(SORT_FIELD in d.edits)}
                onOpen={fix ? undefined : onPlaceSeen}
                focusTick={placeFocus}
                onChange={sort => {
                  if (fix) {
                    if (sort !== sortValue(sortWas)) {
                      fix(SORT_FIELD, String(sort))
                    }
                    return
                  }
                  // Back where the record has it is not an edit.
                  const edits = { ...d.edits }
                  if (sort === sortValue(sortWas)) delete edits[SORT_FIELD]
                  else edits[SORT_FIELD] = String(sort)
                  setD({ edits })
                }}
              />
            )}
            <Fields
              part="rest"
              item={item}
              fields={shownFields}
              schema={live?.schema ?? []}
              fable={fableFields}
              flagged={flagged}
              omit={[
                ...(placeable ? [SORT_FIELD] : []),
                ...(holdShown ? [holdShown.name] : []),
                ...(spotted && !recordGone ? ['x', 'y'] : []),
                ...(hasPins(item.targetTable) && !recordGone ? PIN_FIELDS : []),
                // Only once it has been published: until then, Reject.
                ...(canHide ? [] : [HIDE_FIELD]),
              ]}
              onImage={onImage}
              d={d}
              setD={setD}
              readOnly={readOnly}
              onFix={fix}
            />
            {spotted && !recordGone && item.targetRecord && (
              <MapSpot
                // One strip for every /map addition, so the map is not
                // drawn again on each (MapSpot.tsx).
                key="map-spot"
                item={item.id}
                record={item.targetRecord}
                {...pinOf(shownFields, d.edits, name)}
                spot={saveSpot ? spotNow : spotOf(shownFields, activeEdits(d))}
                stored={spotStored}
                edited={!saveSpot && ('x' in d.edits || 'y' in d.edits)}
                claimed={claimed}
                // Published: from where it is now, once that has been read.
                canEdit={saveSpot ? live !== null : !revising}
                onSave={saveSpot}
                onMovedOther={onMovedOther}
                focusTick={spotFocus}
                onSuggest={onSpot}
                onMove={to =>
                  setD({
                    edits: { ...d.edits, x: String(to.x), y: String(to.y) },
                  })
                }
                onReset={() => {
                  const edits = { ...d.edits }
                  delete edits.x
                  delete edits.y
                  setD({ edits })
                }}
              />
            )}
            {pinnedAdd && !recordGone && (
              <PinSpot
                // One map for every community, as on the Field map's.
                key="pin-spot"
                {...pinnedAdd}
                item={item.id}
                record={item.targetRecord}
                name={name}
                locationWas={
                  savePin ? undefined : plainText(shownFields.Location)
                }
                stored={live ? pinOn(live.fields, {}) : undefined}
                edited={!savePin && PIN_FIELDS.some(k => k in d.edits)}
                canEdit={savePin ? live !== null : !revising}
                marks={pinMarks}
                focusTick={spotFocus}
                onSave={savePin}
                onMove={to =>
                  setD({
                    edits: pinMovedTo(d.edits, pinOn(shownFields, {}), to),
                  })
                }
                onReset={() => setD({ edits: pinMovedTo(d.edits, null, null) })}
              />
            )}
          </>
        )}

        {item.type === 'Change' &&
          (nothingToApply &&
          fableChanges.length === 0 &&
          extraFields.length === 0 &&
          !placeShown &&
          !spotShown &&
          !pinShown &&
          !(holdShown && holdShown.name in d.edits) ? (
            <p className={styles.note}>
              {item.source === 'Broom'
                ? 'No field change proposed. Accept says the flag was right and you have dealt with it, and clears it in Airtable; Reject clears it as wrong; edit a field yourself; or ask Fable for a change.'
                : item.targetRecord
                  ? 'No field change proposed. Edit a field yourself or ask Fable for a change; Mark done once you have dealt with it another way; Reject if nothing needs doing.'
                  : 'No listing matched, so there is nothing to change here. Ask Fable which listing it is and to fix it, or fix it in Airtable, then Mark done; Reject if nothing needs doing.'}
            </p>
          ) : (
            // The rows keep a column for their crosses while they can show.
            <div
              className={`${styles.diff} ${canChange ? styles.droppable : ''}`}
            >
              {changeRows.map(field => {
                // A proposed field Fable has since changed on the record
                // shows Fable's value in its place, once; Accept keeps it.
                const byFable = fableFields.get(field)
                if (byFable) return fableRow(byFable)
                const c = item.changes.find(x => x.field === field)
                if (!c) return extraRow(field)
                if (gone.includes(c.field)) {
                  return (
                    <LeftOutRow
                      key={c.field}
                      change={c}
                      edit={undefined}
                      page={item.page}
                      live={undefined}
                      open={false}
                      onPutBack={null}
                      mark="column deleted"
                    />
                  )
                }
                if (leftOut.includes(c.field)) {
                  return (
                    <LeftOutRow
                      key={c.field}
                      change={c}
                      edit={draftable ? d.edits[c.field] : undefined}
                      page={item.page}
                      live={withNames(live?.fields[c.field])}
                      open={draftable}
                      onPutBack={
                        canChange
                          ? () => leaveOut(c.field, false)
                          : canFix && !LISTING_SWITCHES.has(c.field)
                            ? () => fixWith({ [c.field]: c.to })
                            : null
                      }
                    />
                  )
                }
                return (
                  <div
                    key={c.field}
                    className={styles.diffRow}
                    data-logo-set={c.field}
                  >
                    <span className={styles.label}>
                      <FieldIcon
                        page={item.page}
                        name={c.field}
                        value={show(c.to)}
                        size={12}
                      />
                      {c.field}
                    </span>
                    <span className={styles.from}>
                      {(() => {
                        const old = oldPicture({
                          from: c.from,
                          live: withNames(live?.fields[c.field]),
                          applied: item.status === 'Applied',
                          kept: item.before?.[c.field],
                        })
                        const pic = pictureOf(old.value, old.live, {
                          pictureField: touchesPicture(c),
                          open: draftable,
                        })
                        return pic ? (
                          <Picture
                            key={pic.url ?? ''}
                            {...pic}
                            label={
                              item.status === 'Applied' ? 'Before' : 'Current'
                            }
                            onWhite={showsOnWhite(c.field)}
                          />
                        ) : (
                          worded(c.field, c.from)
                        )
                      })()}
                    </span>
                    <span className={styles.arrow}>
                      <Icon src={ICON.arrow} size={12} />
                    </span>
                    <span className={styles.to}>
                      {(() => {
                        // A proposed picture is shown, not its JSON, and
                        // is not typed over: it is taken or refused whole.
                        if (c.field in shownEdits || d.editing === c.field) {
                          return null
                        }
                        const pic = pictureOf(c.to, null, {
                          pictureField: touchesPicture(c),
                        })
                        if (!pic) return null
                        const original = originalColorsOf(
                          preparedShown(c.to, item.preparedLogos ?? []),
                          item.originalColors ?? []
                        )
                        return (
                          <span className={styles.pictureSet}>
                            <Picture
                              key={pic.url ?? ''}
                              {...pic}
                              label={
                                item.status === 'Applied'
                                  ? 'After'
                                  : 'Suggested'
                              }
                              onWhite={showsOnWhite(c.field)}
                            />
                            {original && (
                              <OriginalColors
                                file={original}
                                onWhite={showsOnWhite(c.field)}
                              />
                            )}
                          </span>
                        )
                      })() ??
                        (d.editing === c.field ? (
                          <FieldEditor
                            info={types.get(c.field)}
                            value={shownEdits[c.field] ?? editText(c.to)}
                            cap={c.field === cap.field ? cap.cap : undefined}
                            onCancel={() => setD({ editing: null })}
                            onSave={text => {
                              if (fix) {
                                setD({ editing: null })
                                if (
                                  text !==
                                  (shownEdits[c.field] ?? editText(c.to))
                                ) {
                                  fix(c.field, text)
                                }
                                return
                              }
                              // Closing the box without changing anything is
                              // not an edit.
                              const edits = { ...d.edits }
                              if (text === editText(c.to)) delete edits[c.field]
                              else edits[c.field] = text
                              setD({ editing: null, edits })
                            }}
                          />
                        ) : (
                          <>
                            <EditableValue
                              text={worded(
                                c.field,
                                c.field in shownEdits
                                  ? shownEdits[c.field]
                                  : c.to
                              )}
                              edited={c.field in shownEdits}
                              mark={
                                <EditedByFable
                                  change={c}
                                  source={item.source}
                                />
                              }
                              canEdit={
                                canChange ||
                                (canFix && !LISTING_SWITCHES.has(c.field))
                              }
                              onEdit={() => setD({ editing: c.field })}
                            />
                            {c.field === cap.field && (
                              <Counted
                                text={
                                  c.field in shownEdits
                                    ? shownEdits[c.field]
                                    : show(c.to)
                                }
                                cap={cap.cap}
                              />
                            )}
                          </>
                        ))}
                    </span>
                    {canChange && d.editing !== c.field && (
                      <DropButton
                        field={c.field}
                        onDrop={() => leaveOut(c.field, true)}
                      />
                    )}
                  </div>
                )
              })}
            </div>
          ))}

        {placeShown && item.targetTable && item.targetRecord && (
          <Position
            key={`place:${item.id}`}
            table={item.targetTable}
            record={item.targetRecord}
            name={name}
            logo={logo}
            category={ownCategory}
            value={
              SORT_FIELD in extraEdits
                ? extraEdits[SORT_FIELD]
                : shownFields[SORT_FIELD]
            }
            edited={SORT_FIELD in extraEdits}
            canEdit={canChange || canFix}
            tag="This"
            openOnMount={placingNow?.open ?? false}
            onOpen={() => {
              if (placingNow?.open) setPlacing({ id: item.id, open: false })
            }}
            focusTick={placeFocus}
            onChange={sort => {
              if (fix) {
                if (sort !== sortValue(shownFields[SORT_FIELD])) {
                  fix(SORT_FIELD, String(sort))
                }
                return
              }
              // Back where the listing has it is not an edit.
              const edits = { ...d.edits }
              if (sort === sortValue(live?.fields[SORT_FIELD])) {
                delete edits[SORT_FIELD]
              } else edits[SORT_FIELD] = String(sort)
              setD({ edits })
            }}
          />
        )}

        {spotShown && item.targetRecord && (
          <MapSpot
            // One strip from one change to the next, as on additions.
            key="map-spot-change"
            item={item.id}
            record={item.targetRecord}
            {...pinOf(spotAfter, {}, name)}
            spot={spotOf(spotAfter, {})}
            stored={spotStored}
            edited={
              !applied && ('x' in activeEdits(d) || 'y' in activeEdits(d))
            }
            claimed={claimed}
            canEdit={canChange || canFix}
            onSave={saveSpot}
            onMovedOther={onMovedOther}
            change={{
              fromArea: applied ? spotMoves.to : spotMoves.from,
              proposed: !applied && (proposes('x') || proposes('y')),
              newLogo:
                !applied && proposes('Logo (for map)')
                  ? pinOf(spotAfter, {}, '').logo
                  : null,
              onHide: spotMoves.shows ? null : () => setSpotAsked(''),
            }}
            focusTick={spotAsked === item.id ? 1 : 0}
            // Putting it somewhere takes a proposed x or y back in.
            onMove={to =>
              setD({
                edits: movedTo(d.edits, spotOf(spotFields([]), {}), to),
                leftOut: d.leftOut.filter(k => k !== 'x' && k !== 'y'),
              })
            }
            onReset={() => setD({ edits: movedTo(d.edits, null, null) })}
          />
        )}

        {pinShown && item.targetRecord && (
          <PinSpot
            // One map from one change to the next, as on additions.
            key="pin-spot-change"
            item={item.id}
            record={item.targetRecord}
            name={name}
            at={pinAfter}
            location={plainText(spotAfter.Location)}
            locationWas={savePin ? undefined : pinLocation}
            activityLevel={plainText(spotAfter['Activity level'])}
            stored={pinOn(live.fields, {})}
            was={applied || samePlace(pinWas, pinAfter) ? null : pinWas}
            edited={!applied && PIN_FIELDS.some(k => k in activeEdits(d))}
            proposed={!applied && PIN_FIELDS.some(proposes)}
            canEdit={canChange || canFix}
            marks={pinMarks}
            focusTick={spotAsked === item.id ? 1 : 0}
            onSave={savePin}
            // Putting it somewhere takes a proposed place back in.
            onMove={to =>
              setD({
                edits: pinMovedTo(d.edits, pinOn(spotFields([]), {}), to),
                leftOut: d.leftOut.filter(k => !isPinField(k)),
              })
            }
            onReset={() => setD({ edits: pinMovedTo(d.edits, null, null) })}
            onPropose={
              canChange && pinProposed.length > 0
                ? {
                    words: pinLeftOut
                      ? 'Use the spot it proposes'
                      : 'Leave it where it is',
                    go: () =>
                      setD({
                        leftOut: [
                          ...d.leftOut.filter(k => !isPinField(k)),
                          ...(pinLeftOut ? [] : pinProposed),
                        ],
                      }),
                  }
                : null
            }
            onHide={
              spotAsked === item.id && samePlace(pinWas, pinAfter)
                ? () => setSpotAsked('')
                : null
            }
          />
        )}

        {gone.length > 0 && (
          <p className={styles.note}>
            {item.status === 'Applied'
              ? goneNote(item.targetTable ?? '', gone)
              : `Apply leaves ${gone.join(', ')} out: ${
                  gone.length === 1 ? 'that column is' : 'those columns are'
                } no longer in Airtable.`}
          </p>
        )}

        {same && <SameChange {...same} />}

        {/* A correction no listing matched has no fields to pick from. */}
        {item.type === 'Change' && Boolean(item.targetRecord) && (
          <FieldPicker
            key={`field-picker:${item.id}`}
            fields={pickable}
            canEdit={!revising || canFix}
            focusTick={fieldFocus}
            onPick={pickField}
            onOpen={placeableChange ? () => setOrderFor(item.id) : undefined}
          />
        )}

        {item.type === 'Rule' && (
          <RuleCard
            key={`rule:${item.id}`}
            item={item}
            logo={originLogo}
            internal={d.keepInternal ?? item.rulePublicChoice === 'internal'}
            onInternal={keepInternal => setD({ keepInternal })}
            disabled={d.busy || !isOpen(item)}
            publicEdit={
              onSavePublic && !readOnly && isOpen(item)
                ? publicEditOf(d, setD, onSavePublic)
                : null
            }
            wordingEdit={
              onSaveRule && !readOnly && isOpen(item)
                ? wordingEditOf(d, setD, onSaveRule)
                : null
            }
          />
        )}

        {(hasCard || !excerptBlock) && replyBlock}

        {(item.error || d.error || fixNow?.error) && (
          <p
            className={
              d.held && !fixNow?.error
                ? `${styles.note} ${styles.maybe}`
                : styles.error
            }
          >
            {fixNow?.error ?? d.error ?? item.error}
          </p>
        )}

        <History
          key={`history:${item.id}`}
          item={item}
          record={listingRecord}
          boxOpen={
            askingFor === item.id ||
            (checkMode === 'edit' &&
              item.forBryce?.kind === 'ask' &&
              isWaiting(item.forBryce))
          }
          onOpen={onOpenRow}
        />
      </div>

      {showAside && (
        // Colored only by a verdict: a Rule's bullets are the lessons it was
        // learned from, not a "Don't publish" (Bryce, 13 Oct 2026).
        <aside
          className={`${styles.detailAside} ${item.verdict ? verdictClass(item) : ''}`}
          data-chat-scroll
        >
          {found && (
            <div className={styles.asideFound}>
              <span className={styles.verdictKicker}>Source</span>
              <span>{foundText}</span>
            </div>
          )}
          {(answered ||
            item.verdict ||
            (item.type === 'Rule'
              ? ruleReasonsShown(item.reasons)
              : item.reasons
            ).length > 0 ||
            checked.length > 0) && (
            // Fable's verdict and its reasons in a box of their own: the
            // chat can change them, so they must not read as one more
            // message in it (Bryce, 9 Dec 2026).
            <div className={styles.verdictBox}>
              {answered ? (
                // The review before their answer, in its own color when the one
                // with their answer (the panel's color) differs from it.
                <>
                  <div
                    className={`${styles.verdictHead} ${
                      answered.before.verdict !== item.verdict
                        ? verdictClass(answered.before)
                        : ''
                    }`}
                  >
                    <span className={styles.verdictKicker}>Fable says</span>
                    <span className={`${styles.verdictBig} ${styles.withIcon}`}>
                      <Icon src={verdictIcon(answered.before)} size={16} />
                      {verdictWord(answered.before)}
                    </span>
                    <span className={styles.verdictRevised}>
                      {answered.after.verdict === answered.before.verdict
                        ? `Reviewed again with their answer, ${answeredWhere}`
                        : `Changed to “${verdictWord(answered.after)}” with their answer, ${answeredWhere}`}
                    </span>
                  </div>
                  <ul className={styles.reasons}>
                    {answered.before.reasons.map((r, i) => (
                      <li key={i}>
                        <Reason text={r} />
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                item.verdict && (
                  <div className={styles.verdictHead}>
                    <span className={styles.verdictKicker}>
                      {item.flagUndo ? 'Fable now says' : 'Fable says'}
                      {/* When its last review ran (9 Dec 2026, Bryce: "put a
                      thing showing when the last pass was"); after two
                      weeks the Mac has Fable look again. */}
                      {item.reviewedAt && (
                        <span
                          className={`${styles.when} ${styles.kickerWhen}`}
                          title={reviewedTitle(item.reviewedAt)}
                        >
                          reviewed {ago(item.reviewedAt)}
                        </span>
                      )}
                    </span>
                    <span className={`${styles.verdictBig} ${styles.withIcon}`}>
                      <Icon src={verdictIcon(item)} size={16} />
                      {verdictWord(item)}
                    </span>
                    {flagRevisedNote(item) && (
                      <span className={styles.verdictRevised}>
                        {flagRevisedNote(item)}
                      </span>
                    )}
                  </div>
                )
              )}
              {!answered &&
                item.reasons.length > 0 &&
                (item.type === 'Rule' ? (
                  // A rule's bullets are the decisions it was learned from,
                  // under a heading that folds them away. Its key must differ
                  // from the Chat's below (a sibling keyed by the item id):
                  // sharing one left every rule visited stacked in the panel
                  // (18 Oct 2026).
                  <RuleReasons
                    key={`reasons:${item.id}`}
                    reasons={item.reasons}
                  />
                ) : (
                  <ul className={styles.reasons}>
                    {item.reasons.map((r, i) => (
                      <li key={i}>
                        <Reason text={r} />
                      </li>
                    ))}
                  </ul>
                ))}
              {checked.length > 0 && (
                // Keyed by the item, so a claim opened on one item does not
                // stay open on the next.
                <Checked key={`checked:${item.id}`} claims={checked} />
              )}
            </div>
          )}
          {flagCheck && (
            <FieldFlags
              check={flagCheck}
              live={flagLive}
              edits={d.edits}
              canEdit={!revising}
              canEditField={canFlagField}
              cap={descriptionCap(item)}
              onSetEdits={edits => setD({ edits })}
              pictureNow={pictureNow}
              prepared={item.preparedLogos ?? []}
              originalOf={file =>
                originalColorsOf(file, item.originalColors ?? [])
              }
              renderPicture={(url, name, which, onWhite) =>
                which === 'original' ? (
                  <NotUsed>
                    <Picture
                      key={url ?? name ?? ''}
                      url={url}
                      fallback={null}
                      name={name}
                      label={ORIGINAL_COLORS}
                      onWhite={onWhite}
                      caption={ORIGINAL_COLORS}
                    />
                  </NotUsed>
                ) : (
                  <Picture
                    key={url ?? name ?? ''}
                    url={url}
                    fallback={null}
                    name={name}
                    label={which === 'current' ? 'Current' : 'Suggested'}
                    onWhite={onWhite}
                  />
                )
              }
              onUsePicture={async flag => {
                onImage(
                  flag.field,
                  await writePicture(
                    item.id,
                    flag.field,
                    { prepared: flag.to.file },
                    'upload'
                  )
                )
              }}
              onUndoPicture={async flag => {
                const urls = await undoPicture(item.id, flag.field)
                if (urls) onImage(flag.field, urls)
              }}
              canUndoPicture={field => {
                const st = imageStash.get(`${item.id}/${field}`)
                return Boolean(st && !st.redo)
              }}
            />
          )}
          {/* With the Mac off there is no chat: the review with their
              answer goes under the first one instead. */}
          {answered && !chatShown && (
            <AnsweredReviewCard
              review={answered.after}
              item={item}
              decided={decidedOf(item)}
              onFlag={onFlag}
            />
          )}
          {chatShown && (
            <Chat
              key={item.id}
              item={item}
              agent={chatAgent}
              team={teamChat}
              teammates={chatTeammates}
              // Bryce checks first (queue-suggest.ts): what the chat puts
              // on the page goes with their suggestion, and while one of
              // theirs waits on the item nothing on it changes.
              checkFirst={mode === 'suggest'}
              locked={locked}
              edits={d.edits}
              reply={d.reply ?? item.replyDraft}
              decline={
                hasDeclineBox ? { text: declineText, edited: d.decline } : null
              }
              // Whether a field can be edited at all, open or not: a
              // decided item's cards stay, read-only (`decided`).
              canEditField={k =>
                !HOUSEKEEPING.test(k) &&
                !COMPUTED_TYPES.has(types.get(k)?.type ?? '')
              }
              decided={decidedOf(item)}
              // A decision waiting for Fable's reply was made on the item
              // as it was: whatever the chat puts on it stops that decision
              // (queue-chat-replying.ts).
              onSetEdits={edits => {
                if (isOpen(item) && !locked) {
                  setD({ edits })
                  if (replyWait) onWaitOverrun?.()
                }
              }}
              onSetReply={text => {
                if (isOpen(item) && !locked) {
                  setD({ reply: text })
                  if (replyWait) onWaitOverrun?.()
                }
              }}
              onSetDecline={text => {
                if (isOpen(item) && !locked) {
                  setD({ decline: text, editingDecline: false })
                  if (replyWait) onWaitOverrun?.()
                }
              }}
              onWrote={onWrote}
              onRowChanged={onRowChanged}
              onReplying={onReplying}
              onFlag={onFlag}
              onFableChanges={list => {
                // The same list again (every history load sends one) keeps
                // the state as it is, so the page does not re-render for it.
                setFable(prev =>
                  prev.id === item.id &&
                  JSON.stringify(prev.list) === JSON.stringify(list)
                    ? prev
                    : { id: item.id, list }
                )
                onFable?.(list.map(c => c.field))
              }}
              focusTick={chatFocus}
              say={say}
              dictate={chatAgent !== null && chatDictate}
            />
          )}
        </aside>
      )}

      <div className={styles.actions} ref={actionsRef}>
        {!isOpen(item) ? (
          // A decision opened from Done today: what was decided, and Undo.
          <div className={styles.buttons}>
            <span className={`${styles.withIcon} ${doneTone(item)}`}>
              <Icon src={doneIcon(item)} size={12} />
              {doneLabel(item, me)}
            </span>
            {later && <span className={styles.note}>{laterNote(item)}</span>}
            {item.rejectReason && (
              <span className={styles.note}>{item.rejectReason}</span>
            )}
            {replyLabel(item, me) && (
              <span className={styles.note}>{replyLabel(item, me)}</span>
            )}
            <span className={styles.note}>
              {ago(decidedAtOf(item))}
              <DecidedBy item={item} lead=" · " />
            </span>
            {item.reopening && <ReopeningTag reopening={item.reopening} />}
            {askButton}
            {onReopen && takeBack(item) === 'reopen' ? (
              <button
                className={styles.ghost}
                disabled={undoing}
                onClick={onReopen}
                title="Bring it back: the listing is rebuilt if it was deleted"
              >
                <Icon src={ICON.reopen} size={12} />
                {undoing ? 'Reopening…' : 'Reopen'} <kbd>B</kbd>
              </button>
            ) : (
              onUndo &&
              takeBack(item) === 'undo' && (
                <button
                  className={styles.ghost}
                  disabled={undoing}
                  onClick={onUndo}
                >
                  <Icon src={ICON.undo} size={12} />
                  {undoing ? 'Undoing…' : 'Undo'}
                </button>
              )
            )}
          </div>
        ) : replyWait ? (
          <div className={styles.buttons}>
            <span className={`${styles.note} ${styles.withIcon}`}>
              <Icon src={ICON.timer} size={12} />
              {replyWait}. If the reply changes this item, it comes back to you
              instead.
            </span>
            {onCancelWait && (
              <button className={styles.ghost} onClick={onCancelWait}>
                <Icon src={ICON.undo} size={12} />
                Cancel
              </button>
            )}
          </div>
        ) : lockedFb && !lockedMine ? (
          <p className={styles.note}>
            {`${firstName(lockedFb.by)} suggested ${suggestWord(lockedFb.did, item.type, lockedFb.weeks)} · waiting for ${CHECKER_NAME}. It can’t be changed until ${CHECKER_NAME} decides it.`}
          </p>
        ) : lockedFb ? (
          <div className={styles.buttons}>
            <span className={styles.note}>
              You suggested{' '}
              {suggestWord(lockedFb.did, item.type, lockedFb.weeks)} · waiting
              for {CHECKER_NAME}. Take it back to change anything.
            </span>
            <button
              className={styles.ghost}
              disabled={d.busy}
              onClick={() =>
                void onForBryce('withdraw').then(
                  error => error && setD({ error })
                )
              }
            >
              <Icon src={ICON.undo} size={12} />
              Take back
            </button>
          </div>
        ) : mode === 'view' && isTeammateMode(checkMode) ? (
          <div className={styles.buttons}>
            {askButton}
            <span className={styles.note}>{ruleViewNote(item)}</span>
          </div>
        ) : readOnly ? (
          <p className={styles.note}>
            View only: accepting, rejecting and editing stay with people who can
            edit the Queue.
          </p>
        ) : revising ? (
          <p className={`${styles.note} ${styles.withIcon}`}>
            <Icon src={ICON.timer} size={12} />
            Claude is revising this{item.note ? ` (“${item.note}”)` : ''}.
          </p>
        ) : d.mode === 'delete' ? (
          <div className={`${styles.panel} ${motion.fade}`}>
            <p className={styles.note}>
              {mode === 'suggest'
                ? `Suggest deleting it? Nothing is deleted until ${CHECKER_NAME} confirms.`
                : deleteAsk(item)}
            </p>
            <div className={styles.buttons}>
              <button
                autoFocus
                className={`${styles.button} ${styles.danger}`}
                disabled={d.busy}
                onClick={() => act('delete')}
              >
                <Icon src={ICON.trash} size={12} />
                {d.busy
                  ? mode === 'suggest'
                    ? 'Suggesting…'
                    : 'Deleting…'
                  : mode === 'suggest'
                    ? 'Suggest delete'
                    : 'Delete for good'}{' '}
                <kbd>↵</kbd>
              </button>
              <button
                className={styles.ghost}
                disabled={d.busy}
                onClick={() => setD({ mode: 'idle' })}
              >
                Cancel <kbd>Esc</kbd>
              </button>
              {replyingNote}
            </div>
          </div>
        ) : d.mode === 'later' ? (
          <ReviewAgain
            typed={d.weeks}
            onType={weeks => setD({ weeks })}
            suggested={weeksSeed(item.forBryce)}
            suggests={mode === 'suggest'}
            soon={dateToCome({ ...original, ...activeEdits(d) })}
            busy={d.busy}
            onPick={weeks => act('later', { weeks })}
            onCancel={() =>
              setD({
                mode: 'idle',
                weeks: weeksToType(weeksSeed(item.forBryce)),
              })
            }
            boxRef={weeksRef}
          >
            {replyingNote}
          </ReviewAgain>
        ) : d.mode === 'why' ? (
          // Bryce checks first: why it should go, before a suggested Publish
          // or Apply (Bryce, 5 Dec 2026), as a reject carries its reason.
          // The note shows on his card in From Rob. Optional (Bryce, 7 Dec
          // 2026: "make the Accept text box … optional, not necessary"):
          // Enter and the button suggest with or without one, and an empty
          // note sends no reason. Its own key: React would otherwise reuse
          // the idle bar's note box in this place, and the box would open
          // without the cursor in it.
          <div key="why" className={`${styles.panel} ${motion.fade}`}>
            <input
              // Optional, so on a phone the keyboard stays away until it is
              // tapped: it would cover the buttons.
              autoFocus={!phone}
              className={`${styles.input} ${styles.whyNote}`}
              value={d.note}
              disabled={d.busy}
              placeholder={`Why? A short note for ${CHECKER_NAME} (optional)`}
              aria-label={`Why, a short note for ${CHECKER_NAME} (optional)`}
              onChange={e => setD({ note: e.target.value })}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (!d.busy) acceptNow()
                } else if (e.key === 'Escape' && !d.busy) {
                  e.stopPropagation()
                  setD({ mode: 'idle' })
                }
              }}
            />
            <div className={styles.buttons}>
              <button
                className={`${styles.button} ${styles.primary}`}
                disabled={d.busy}
                onClick={acceptNow}
              >
                <Icon
                  src={item.type === 'Add' ? ICON.plus : ICON.check}
                  size={12}
                />
                {d.busy
                  ? 'Suggesting…'
                  : suggestLabel(
                      mode,
                      acceptLabel(item, activeEdits(d), d.leftOut)
                    )}{' '}
                <kbd>↵</kbd>
              </button>
              <button
                className={styles.ghost}
                disabled={d.busy}
                onClick={() => setD({ mode: 'idle' })}
              >
                Cancel <kbd>Esc</kbd>
              </button>
              {replyingNote}
            </div>
          </div>
        ) : d.mode === 'reject' ? (
          <div className={`${styles.panel} ${motion.fade}`}>
            <div className={styles.chips}>
              {item.rejectChips.map((chip, i) => (
                // Picking a reason IS the rejection: no Confirm step after
                // it (Bryce, 11 Sept 2026). Confirm stays for a typed
                // reason, or none (Bryce, 24 Sept 2026).
                <button
                  key={chip}
                  className={`${styles.chip} ${d.chip === chip ? styles.chipOn : ''}`}
                  disabled={d.busy}
                  onMouseEnter={() => setD({ focusChip: chip })}
                  onMouseLeave={() => setD({ focusChip: null })}
                  onFocus={() => setD({ focusChip: chip })}
                  onBlur={() => setD({ focusChip: null })}
                  onClick={() => {
                    setD({ chip })
                    rejectWith(chip)
                  }}
                >
                  <kbd>{i + 1}</kbd>
                  <span>{chip}</span>
                </button>
              ))}
              <RejectReason
                control={reasonRef}
                value={d.other}
                onChange={other => setD({ other, chip: null })}
                chips={item.rejectChips}
                busy={d.busy}
                onPick={chip => {
                  setD({ chip })
                  rejectWith(chip)
                }}
                onReject={typed => {
                  if (typed !== undefined) setD({ other: typed, chip: null })
                  rejectWith(null, typed)
                }}
                onCancel={() => setD({ mode: 'idle', chip: null, other: '' })}
              />
            </div>
            <div className={styles.buttons}>
              <button
                className={`${styles.button} ${styles.danger}`}
                disabled={d.busy}
                // While the reason box listens, its words go in first.
                onClick={() =>
                  reasonRef.current
                    ? reasonRef.current.reject()
                    : rejectWith(null)
                }
              >
                <Icon src={ICON.x} size={12} />
                {d.busy
                  ? mode === 'suggest'
                    ? 'Suggesting…'
                    : 'Rejecting…'
                  : mode === 'suggest'
                    ? 'Suggest reject'
                    : 'Confirm reject'}{' '}
                <kbd>↵</kbd>
              </button>
              <button
                className={styles.ghost}
                disabled={d.busy}
                onClick={() => setD({ mode: 'idle', chip: null, other: '' })}
              >
                Cancel <kbd>Esc</kbd>
              </button>
              {replyingNote}
            </div>
          </div>
        ) : (
          <div
            className={`${styles.buttons} ${styles.decide} ${moreOpen ? styles.moreOpen : ''}`}
          >
            {/* On a change, someone who decides those themselves can have
                Bryce check this one first (queue-check.ts). It comes before
                the buttons it changes, so it stays put as their words grow.
                A button, not an input, so the keys go on working after a
                click. */}
            {canTickCheck(item, checkMode) && (
              <button
                role="checkbox"
                aria-checked={checkTicked(item, d.check)}
                className={`${styles.ghost} ${styles.checkFirst} ${styles.inMore}`}
                disabled={d.busy}
                title={`Unsure? Your decision on this one waits for ${CHECKER_NAME} before anything changes.`}
                onClick={() => setD({ check: !checkTicked(item, d.check) })}
              >
                <span className={styles.checkBox}>
                  <Icon src={ICON.check} size={12} />
                </span>
                {SUGGEST_LABEL} <kbd>C</kbd>
              </button>
            )}
            {mode === 'suggest' && (
              <input
                className={`${styles.input} ${styles.suggestNote} ${styles.inMore}`}
                value={d.note}
                disabled={d.busy}
                placeholder={`Note for ${CHECKER_NAME}, optional`}
                aria-label={`Note for ${CHECKER_NAME}`}
                onChange={e => setD({ note: e.target.value })}
              />
            )}
            <button
              {...NO_KEY_PRESS}
              className={`${styles.button} ${styles.primary}`}
              disabled={
                d.busy ||
                Boolean(tooLate) ||
                Boolean(ruleWait) ||
                unplaced ||
                unfilled.length > 0
              }
              title={
                tooLate
                  ? tooLate
                  : ruleWait
                    ? ruleWait
                    : unplaced
                      ? NO_PLACE
                      : unfilled.length > 0
                        ? fillFirst(unfilled)
                        : undefined
              }
              // Bryce checks first: it asks why first (the panel above).
              onClick={() =>
                mode === 'suggest' ? setD({ mode: 'why' }) : acceptNow()
              }
            >
              <Icon
                src={item.type === 'Add' ? ICON.plus : ICON.check}
                size={12}
              />
              {d.busy
                ? mode === 'suggest'
                  ? 'Suggesting…'
                  : 'Applying…'
                : suggestLabel(
                    mode,
                    (mode !== 'suggest' && ahead?.button) ||
                      acceptLabel(item, activeEdits(d), d.leftOut)
                  )}{' '}
              <kbd>A</kbd>
            </button>
            <button
              className={`${styles.button} ${styles.danger}`}
              disabled={d.busy}
              onClick={() => setD({ mode: 'reject' })}
            >
              <Icon src={ICON.x} size={12} />
              {suggestLabel(mode, 'Reject')} <kbd>R</kbd>
            </button>
            {/* Someone else's suggestion: back to them to change, with the
                note above, instead of a decision (queue-suggest.ts,
                SentBack). */}
            {onSendBack && sendBackTo && (
              <button
                className={styles.ghost}
                disabled={d.busy}
                title={`Back to ${firstName(sendBackTo.by)} with your note, to change and suggest again.`}
                onClick={onSendBack}
              >
                <Icon src={ICON.sendBack} size={12} />
                {/* Without "to Rob", so the bar keeps to one line (Bryce,
                    11 Dec 2026); the card above and the tooltip name him. */}
                Send back <kbd>B</kbd>
              </button>
            )}
            {/* A phone only: the rest of the bar folds behind it. */}
            <button
              className={`${styles.button} ${styles.moreButton}`}
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen(on => !on)}
            >
              {moreOpen ? 'Less' : 'More'}
            </button>
            <button
              className={`${styles.ghost} ${styles.inMore}`}
              disabled={d.busy}
              title="Out of the list for as many weeks as you pick, then back for another look"
              onClick={() => setD({ mode: 'later' })}
            >
              <Icon src={ICON.clock} size={12} />
              {suggestLabel(minorMode, 'Review again')} <kbd>W</kbd>
            </button>
            {waitChoice(item) && (
              <button
                className={`${styles.ghost} ${styles.inMore}`}
                disabled={d.busy}
                title={
                  waitChoice(item) === 'stop'
                    ? 'Back in its place in the list now'
                    : "You've asked them something outside email: out of the list until you paste their answer into the chat"
                }
                onClick={() => onWait(waitChoice(item) === 'wait')}
              >
                <Icon src={ICON.sent} size={12} />
                {waitChoice(item) === 'stop'
                  ? 'Stop waiting'
                  : 'Waiting on them'}{' '}
                <kbd>G</kbd>
              </button>
            )}
            <button
              className={`${styles.ghost} ${styles.inMore}`}
              disabled={d.busy}
              title="Gone for good, as if deleted in Airtable: no reply, nothing for Fable to learn, no Undo"
              onClick={() => setD({ mode: 'delete' })}
            >
              <Icon src={ICON.trash} size={12} />
              {suggestLabel(minorMode, 'Delete')} <kbd>X</kbd>
            </button>
            {askButton && <span className={styles.inMore}>{askButton}</span>}
            {noteButton}
            {recordWaits && !d.busy && blockedNote('record', RECORD_NOT_READ)}
            {tooLate && !d.busy && blockedNote('passed', tooLate)}
            {ruleWait && !d.busy && blockedNote('held', ruleWait)}
            {!tooLate &&
              unplaced &&
              !d.busy &&
              blockedNote(
                'place',
                <>
                  Pick its position on the page first <kbd>P</kbd>
                </>
              )}
            {!tooLate &&
              unfilled.length > 0 &&
              !d.busy &&
              blockedNote('fill', fillFirst(unfilled))}
            {leftCount > 0 && (
              <span className={styles.note}>
                {leftCount === 1 ? '1 field' : `${leftCount} fields`} left out
              </span>
            )}
            {replyingNote}
          </div>
        )}
      </div>
    </div>
  )
}

/** The picture links in an edit's text – one, or several separated by
 *  commas – or null when it names no link (a note about the old file). */
function imageLinks(text: string): string[] | null {
  const links = text
    .split(',')
    .map(x => x.trim())
    .filter(x => /^https?:\/\//i.test(x))
  return links.length ? links : null
}

function isImageList(v: unknown): v is string[] {
  return (
    Array.isArray(v) &&
    v.length > 0 &&
    v.every(x => typeof x === 'string' && isImageLink(x))
  )
}

// Fields nobody edits from here (HOUSEKEEPING, COMPUTED_TYPES: Airtable's
// own bookkeeping by name, and any column Airtable computes by type) are
// left out of the list. The two rules are in queue-fields.ts, which the
// site reads too when it works out what this page showed of a record.
/** Accept and Undo set these; a fix after the decision leaves them be. */
const LISTING_SWITCHES = new Set(['Publish?', 'Hide?'])

// The icon the site's own card draws beside a field's value, so the grid
// reads the way the card does (Bryce, 17 Sept 2026: "where we have icons
// from the live site available for a field, let's put it next to it").
// Field names in lower case; a page's own entry beats the shared one; a
// few icons follow the value the way the card's do (src/app/<page>/card.ts).
const SHARED_ICONS: Record<string, string> = {
  location: 'pin',
  'location (if in-person)': 'pin',
  platform: 'computer',
  'start date': 'calendar',
  'start date (approximate)': 'calendar',
  'end date': 'calendar',
  'dates (approximate)': 'calendar',
  'typical length': 'calendar',
  deadline: 'paper',
  'deadline type': 'paper',
  'applications not yet open?': 'paper-closed',
  'applications/registrations not yet open?': 'paper-closed',
  focus: 'target',
  host: 'person',
  'host name': 'person',
  'contact name': 'person',
  'contact email': 'mail',
  cost: 'tag',
  status: 'activity',
  organizer: 'author',
  category: 'category',
  // On no card: the site's envelope for a newsletter.
  'newsletter hold': 'mail',
}
const PAGE_ICONS: Record<string, Record<string, string>> = {
  // The card shows the deadline inside the open status line.
  '/funding': {
    type: 'tag',
    deadline: 'form-check',
    'who can apply': 'team',
    'grant size (display)': 'grant-size',
  },
  '/advisors': { "who it's for": 'team', 'focus areas': 'target' },
  '/founders': { type: 'tag' },
  '/map': { category: 'tag' },
  '/media-channels': { type: 'computer' },
  '/self-study': { type: 'type', 'course type': 'type' },
}

function fieldIcon(
  page: string | null,
  name: string,
  value: string
): string | null {
  const key = name.trim().toLowerCase()
  // The card folds Mode into its location row: a screen for online, a pin
  // for a place.
  if (key === 'mode') {
    return value === 'Online'
      ? '/images/icons/computer.svg'
      : '/images/icons/pin.svg'
  }
  if (key === 'entry bar') {
    const bar = value.toLowerCase()
    return ['low', 'mid', 'high'].includes(bar)
      ? `/images/icons/entry-${bar}.svg`
      : null
  }
  if (key === 'activity level') return activityIcon(value)
  if (key === 'stipend') {
    return value === 'No stipend'
      ? '/images/icons/money-off.svg'
      : '/images/icons/money.svg'
  }
  if (key === 'time commitment') {
    return value === 'Part-time'
      ? '/images/icons/timer-half.svg'
      : '/images/icons/timer.svg'
  }
  if (key === 'accepting applications?') {
    return isAcceptingApplications(value)
      ? '/images/icons/form-check.svg'
      : '/images/icons/form-pause.svg'
  }
  if (page === '/funding' && key === 'application status') {
    return FUNDER_STATUS_ICONS[value] ?? null
  }
  if (page === '/map' && key === 'status') {
    return value === 'Active'
      ? MAP_STATUS_ICONS.active
      : MAP_STATUS_ICONS.inactive
  }
  if (page === '/advisors' && key === 'applications') {
    return ADVISOR_APPLICATIONS_ICONS[value] ?? null
  }
  const file = PAGE_ICONS[page ?? '']?.[key] ?? SHARED_ICONS[key]
  return file ? `/images/icons/${file}.svg` : null
}

/** A training or event Type as the site's card shows it: one pill per
 *  type in the page's own colour (Bryce, 17 Sept 2026: "colour this the
 *  same way as the site"). Undefined for every other field, which stays
 *  plain text. */
function typePills(
  page: string | null,
  name: string,
  value: string
): React.ReactNode | undefined {
  if (name.trim().toLowerCase() !== 'type' || !value.trim()) return undefined
  const color =
    page === '/training'
      ? trainingTypeColor
      : page === '/events'
        ? eventTypeColor
        : null
  if (!color) return undefined
  const types = value
    .split(',')
    .map(t => t.trim())
    .filter(Boolean)
  return (
    <span className={styles.typePills}>
      {types.map(t => (
        // The site's colour class names its variable: color-orange-300 → --orange-300.
        <span
          key={t}
          className={styles.typePill}
          style={
            {
              '--pill': `var(--${TAG_COLOR_CLASS[color(t)].replace(/^color-/, '')})`,
            } as React.CSSProperties
          }
        >
          {t}
        </span>
      ))}
    </span>
  )
}

/** The site's icon for a field, or nothing when the site draws none. */
function FieldIcon({
  page,
  name,
  value,
  size,
}: {
  page: string | null
  name: string
  value: string
  size: 12 | 16
}) {
  const src = fieldIcon(page, name, value)
  return src ? (
    <Icon src={src} size={size} className={styles.fieldIcon} />
  ) : null
}

/** Editors that fit in a grid cell; a textarea or a chip picker wants
 *  the full row. */
const NARROW_EDITORS = new Set([
  'singleSelect',
  'date',
  'number',
  'url',
  'email',
])
const LONG_TEXT_TYPES = new Set(['multilineText', 'richText'])

/** Nothing there: no value, an empty list, or an unticked box. */
function isBlank(v: unknown): boolean {
  return (
    v === null ||
    v === undefined ||
    v === '' ||
    v === false ||
    (Array.isArray(v) && v.length === 0)
  )
}

/** The mark on a proposed field whose value Fable's review changed from
 *  what the flag asked for (Bryce, 28 Nov 2026, on Concordia AI, where
 *  Broom asked for three categories and Fable kept two: "put edited by
 *  Fable next to the field that Fable edited"); hovering it shows what the
 *  flag asked for. */
function EditedByFable({
  change,
  source,
}: {
  change: ProposedChange
  source: string
}) {
  if (change.asked === undefined) return null
  return (
    <em
      className={styles.byFable}
      title={`${source} asked for: ${
        touchesPicture(change)
          ? 'another picture'
          : friendly(show(change.asked))
      }`}
    >
      edited by Fable
    </em>
  )
}

/** The mark on a field Fable changed straight in Airtable from the chat;
 *  hovering it shows what the field held before. */
function ByFable({ change }: { change?: FableChange }) {
  if (!change) return null
  return (
    <em
      className={styles.byFable}
      title={`Fable changed this in Airtable from the chat. Before: ${
        touchesPicture(change)
          ? 'another picture'
          : worded(change.field, change.from)
      }`}
    >
      by Fable
    </em>
  )
}

/** On a field Fable's check would change, while that is still open. */
function Flagged() {
  return (
    <em
      className={styles.byFable}
      title="Fable would change this field: its panel has the new value and the reason"
    >
      flagged
    </em>
  )
}

/** The Newsletter hold among a table's fields; null where it has none. */
function holdField(schema: FieldInfo[] | undefined): FieldInfo | null {
  return schema?.find(f => isHoldField(f.name)) ?? null
}

/** A picture Fable changed on the listing from the chat, among a change's
 *  fields (in the place of the proposed one when the proposal names it):
 *  it is on the record already, so it is shown, not edited, and Accept
 *  neither writes it again nor writes the proposal over it. Fable's other
 *  fields are ExtraChangeRows, which can be edited. */
function FableChangeRow({
  change,
  page,
  live,
  cap,
}: {
  change: FableChange
  page: string | null
  /** The record's field now, for a fresh link to the new picture. */
  live: unknown
  cap?: number
}) {
  const pictureField = touchesPicture(change)
  const side = (v: unknown, open: boolean) => {
    const pic = pictureOf(v, live, { pictureField, open })
    return pic ? (
      <Picture
        key={pic.url ?? ''}
        {...pic}
        label={open ? 'After' : 'Before'}
        onWhite={showsOnWhite(change.field)}
      />
    ) : (
      friendly(show(v))
    )
  }
  return (
    <div className={styles.diffRow} data-logo-set={change.field}>
      <span className={styles.label}>
        <FieldIcon
          page={page}
          name={change.field}
          value={show(change.to)}
          size={12}
        />
        {change.field}
      </span>
      <span className={styles.from}>{side(change.from, false)}</span>
      <span className={styles.arrow}>
        <Icon src={ICON.arrow} size={12} />
      </span>
      <span className={styles.to}>
        {side(change.to, true)}
        <em
          className={styles.byFable}
          title="Fable changed this in Airtable from the chat, so it is on the record already. Apply keeps it."
        >
          by Fable
        </em>
        {cap !== undefined && <Counted text={show(change.to)} cap={cap} />}
      </span>
    </div>
  )
}

/** A proposed field left out with the cross (Bryce, 15 Oct 2026: "I want
 *  to be able to delete a suggested field change"): what the listing keeps
 *  reads as it is, the proposal is crossed out, and Put back brings it back
 *  while the item is open. Accept does not write it. A field whose column
 *  is no longer in Airtable reads the same way, marked "column deleted",
 *  with nothing to put back. */
function LeftOutRow({
  change,
  edit,
  page,
  live,
  open,
  onPutBack,
  mark = 'left out',
}: {
  change: ProposedChange
  /** The page's edit to the proposed value, kept for Put back. */
  edit: string | undefined
  page: string | null
  /** The record's field now, for a fresh link to the picture it keeps. */
  live: unknown
  open: boolean
  /** Null when it cannot come back: view only. On an applied change it
   *  writes the proposed value onto the listing now. */
  onPutBack: (() => void) | null
  /** Why it is not written, beside the crossed-out value. */
  mark?: string
}) {
  const pictureField = touchesPicture(change)
  const from = pictureOf(change.from, live, { pictureField, open })
  const value = edit ?? change.to
  const to = pictureOf(value, null, { pictureField })
  return (
    <div
      className={`${styles.diffRow} ${styles.leftOut}`}
      data-logo-set={change.field}
    >
      <span className={styles.label}>
        <FieldIcon
          page={page}
          name={change.field}
          value={show(change.from)}
          size={12}
        />
        {change.field}
      </span>
      <span className={styles.from}>
        {from ? (
          <Picture
            key={from.url ?? ''}
            {...from}
            label="Current"
            onWhite={showsOnWhite(change.field)}
          />
        ) : (
          worded(change.field, change.from)
        )}
      </span>
      <span className={styles.arrow}>
        <Icon src={ICON.arrow} size={12} />
      </span>
      <span className={styles.to}>
        <span className={styles.leftOutValue}>
          {to ? (
            <Picture
              key={to.url ?? ''}
              {...to}
              label="Suggested"
              onWhite={showsOnWhite(change.field)}
            />
          ) : (
            worded(change.field, value)
          )}
        </span>
        <em className={styles.leftOutMark}>{mark}</em>
        {onPutBack && (
          <button type="button" className={styles.putBack} onClick={onPutBack}>
            {open ? 'Put back' : 'Apply now'}
          </button>
        )}
      </span>
    </div>
  )
}

/** Field types the change view does not offer to edit: pictures upload
 *  straight onto the record (an addition's slot does that), links to other
 *  records and people are ids, not text. */
const UNPICKABLE_TYPES = new Set([
  'multipleAttachments',
  'multipleRecordLinks',
  'singleCollaborator',
  'multipleCollaborators',
])

/** A field's value as its editor holds it: text, empty for nothing. */
function editText(v: unknown): string {
  if (v === null || v === undefined || v === '') return ''
  if (v === true) return 'true'
  if (v === false) return 'false'
  return show(v)
}

/** A field edited beyond what a change proposes: what the record holds,
 *  the arrow, and the edit, which opens its field's own editor on a click
 *  and can be dropped again with the cross. A field Fable changed from the
 *  chat is one too, from what it held before Fable to Fable's value, which
 *  can be edited the same way (Bryce, 12 Oct 2026: "I'm unable to edit
 *  these fields created by Fable"). */
function ExtraChangeRow({
  field,
  page,
  info,
  was,
  fable,
  edit,
  editing,
  canEdit,
  cap,
  onEditing,
  onEdit,
  onFix,
}: {
  field: string
  page: string | null
  info: FieldInfo | undefined
  /** The record's value now (before Accept, on a decided change); for a
   *  field Fable changed, what it held before Fable. */
  was: unknown
  /** Fable's change to the field, whose value the edit starts from. */
  fable?: FableChange
  /** The edit as text; undefined while the field is only open. */
  edit: string | undefined
  editing: boolean
  canEdit: boolean
  cap?: number
  onEditing: (on: boolean) => void
  /** The new text, or null to drop the edit (also when it is back to
   *  what the record holds). */
  onEdit: (text: string | null) => void
  /** A change already applied: a new value goes straight onto the
   *  listing, and there is no edit to drop. */
  onFix?: (text: string) => void
}) {
  const box = info?.type === 'checkbox'
  const now = fable ? fable.to : was
  const base = box ? (now === true ? 'true' : 'false') : editText(now)
  const value = edit ?? base
  // Back to what the record holds is not an edit.
  const save = (text: string) => {
    if (!onFix) return onEdit(text === base ? null : text)
    onEditing(false)
    if (text !== value) onFix(text)
  }
  let to: React.ReactNode
  if (editing && !box) {
    to = (
      <FieldEditor
        info={info}
        value={value}
        cap={cap}
        onSave={save}
        onCancel={() => onEditing(false)}
      />
    )
  } else if (box) {
    to = (
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={value === 'true'}
          disabled={!canEdit}
          onChange={e => save(e.target.checked ? 'true' : 'false')}
        />
        {value === 'true' ? 'Yes' : 'No'}
      </label>
    )
  } else {
    to = (
      <EditableValue
        text={worded(field, value)}
        muted={value === ''}
        edited={edit !== undefined}
        canEdit={canEdit}
        onEdit={() => onEditing(true)}
      />
    )
  }
  return (
    <div className={styles.diffRow}>
      <span className={styles.label}>
        <FieldIcon page={page} name={field} value={value} size={12} />
        {field}
      </span>
      <span className={styles.from}>
        {box ? (was === true ? 'Yes' : 'No') : worded(field, was)}
      </span>
      <span className={styles.arrow}>
        <Icon src={ICON.arrow} size={12} />
      </span>
      <span className={styles.to}>
        {to}
        {fable && edit === undefined && !editing && (
          <em
            className={styles.byFable}
            title="Fable changed this in Airtable from the chat, so it is on the record already. Apply keeps it, unless you edit it."
          >
            by Fable
          </em>
        )}
        {cap !== undefined && !editing && <Counted text={value} cap={cap} />}
      </span>
      {canEdit && !onFix && edit !== undefined && !editing && (
        <DropButton field={field} onDrop={() => onEdit(null)} />
      )}
    </div>
  )
}

/** The cross at the end of a change's row, shown on the row's hover like
 *  the pencil: the field stays as the listing has it – a proposed field is
 *  left out, an edit beyond the proposal dropped. */
function DropButton({ field, onDrop }: { field: string; onDrop: () => void }) {
  return (
    <button
      type="button"
      className={styles.dropEdit}
      title={`Leave ${field} as it is`}
      aria-label={`Leave ${field} as it is`}
      onClick={onDrop}
    >
      <Icon src="/images/icons/x-small.svg" size={12} />
    </button>
  )
}

function Fields({
  part,
  lead,
  item,
  fields,
  schema,
  omit,
  fable,
  flagged,
  onImage,
  d,
  setD,
  readOnly,
  onFix,
}: {
  /** "main" is name, link, description and the pictures, which sit beside
   *  the card; "rest" is every other field, under it. */
  part: 'main' | 'rest'
  /** Above the name in "main": the Newsletter hold. */
  lead?: React.ReactNode
  /** The item, or what stands in for one: a listing found by its id. */
  item: Pick<QueueItem, 'id' | 'page' | 'targetTable' | 'status'> &
    Partial<Pick<QueueItem, 'preparedLogos' | 'originalColors'>> & {
      /** `id` is the listing's own record, not a Queue item's. */
      isListing?: boolean
    }
  fields: Record<string, unknown>
  schema: FieldInfo[]
  /** Fields shown elsewhere on the item (Sort, by the Position picker; x
   *  and y, by the map strip). */
  omit?: string[]
  /** Fields Fable changed on the record from the chat: marked "by Fable". */
  fable?: Map<string, FableChange>
  /** Fields Fable's field check would change, still open: marked
   *  "flagged" (the verdict panel has the value and the reason). */
  flagged?: Set<string>
  onImage: (field: string, urls: string[]) => void
  d: Draft
  setD: (patch: Partial<Draft>) => void
  readOnly: boolean
  /** A published addition opened from Done today, or a listing the search
   *  found: a saved field goes straight onto the listing, not into the
   *  draft. */
  onFix?: ((field: string, text: string) => void) | null
}) {
  const flagMark = (k: string) => (flagged?.has(k) ? <Flagged /> : null)
  // With the table's field list we show every column, empty ones included,
  // in the table's order (name, link and description first, Internal notes
  // last); without it, only what the snapshot carries.
  const types = new Map(schema.map(f => [f.name, f.type]))
  const infos = new Map(schema.map(f => [f.name, f]))
  const all: Record<string, unknown> = {}
  if (schema.length) {
    for (const f of schema) all[f.name] = fields[f.name] ?? null
    for (const [k, v] of Object.entries(fields)) if (!(k in all)) all[k] = v
  } else {
    Object.assign(all, fields)
  }
  // What the page cannot do without and the record – with the edits typed
  // here – still leaves empty (Bryce, 17 Sept 2026: two events went out
  // with no Cost, "I had missed that"). Its name goes orange and bold where
  // it sits; and it is listed even before the table's field list arrives.
  const missing = neededLeft(item.page, item.targetTable, all, d.edits, schema)
  const missingSet = new Set(missing)
  for (const k of missing) if (!(k in all)) all[k] = null
  const entries = notesLast(Object.entries(all), ([k]) => k)
  const pick = (re: RegExp) => entries.filter(([k]) => re.test(k))
  const main = [...pick(NAME_KEYS), ...pick(URL_KEYS), ...pick(DESC_KEYS)]
  const seen = new Set(main.map(([k]) => k))
  const editable = ([k]: [string, unknown]) =>
    !HOUSEKEEPING.test(k) && !COMPUTED_TYPES.has(types.get(k) ?? '')
  const rest = entries.filter(
    e => !seen.has(e[0]) && !omit?.includes(e[0]) && editable(e)
  )
  const revising = item.status === 'Revising' || (readOnly && !onFix)
  // Taking a listing off the site is a decision, which someone whose
  // decisions Bryce checks first can't make alone (HIDE_REFUSAL).
  const hideLocked = useContext(ModeContext) === 'suggest'
  // The description's length against its page's cap, as the chat's edit
  // card counts it (Bryce, 24 Sept 2026).
  const cap = descriptionCap(item)

  // Name, link and description keep a row each, and so does every picture
  // (an empty logo slot is the point). Every other filled field sits in a
  // compact grid, and the empty ones fold into one line of names, each a
  // click from being set (Bryce, 17 Sept 2026: "overwhelmed by all the
  // fields"). An unticked box counts as empty; a field being edited, or
  // edited to empty, stays in the grid with its "edited" mark. So does
  // Hide?, ticked or not: it says whether the listing is on its page.
  const isPicture = ([k, v]: [string, unknown]) =>
    types.get(k) === 'multipleAttachments' || isImageList(v)
  const pictures = rest.filter(isPicture)
  const details = rest.filter(e => !isPicture(e))
  const inGrid = ([k, v]: [string, unknown]) =>
    !isBlank(v) || k in d.edits || d.editing === k || k === HIDE_FIELD
  const filled = details.filter(inGrid)
  const unset = details.filter(e => !inGrid(e))
  // Which tab of /communities it lands under, right after Location, which
  // decides it. Read-only: there is no such field to edit.
  const tabs =
    item.targetTable === COMMUNITIES_TABLE && 'Location' in all
      ? communityTabs(all, d.edits)
      : null
  const upToLocation = details
    .slice(0, details.findIndex(([k]) => k === 'Location') + 1)
    .filter(inGrid).length

  const valueOf = ([k, v]: [string, unknown], icon?: React.ReactNode) => {
    const info = infos.get(k)
    const isAttachment = types.get(k) === 'multipleAttachments'
    const empty =
      v === null ||
      v === undefined ||
      v === '' ||
      (Array.isArray(v) && v.length === 0)
    const edited = k in d.edits
    const value = edited ? d.edits[k] : show(v)
    const isUrl = typeof v === 'string' && /^https?:\/\//.test(v) && !edited
    if (d.editing === k) {
      return (
        <FieldEditor
          info={info}
          value={empty && !edited ? '' : value}
          cap={k === cap.field ? cap.cap : undefined}
          onSave={text => {
            // Saving what was already there is not an edit.
            const same = text === (empty ? '' : show(v))
            if (onFix && !(same && edited)) {
              setD({ editing: null })
              if (!same) onFix(k, text)
              return
            }
            const edits = { ...d.edits }
            if (same) delete edits[k]
            else edits[k] = text
            setD({ editing: null, edits })
          }}
          onCancel={() => setD({ editing: null })}
        />
      )
    }
    if (isAttachment || isImageList(v)) {
      // An edit names a picture by its link (the chat's edits, or a saved
      // row's); the slot shows that picture, marked as edited, in place of
      // what the record holds (Bryce, 23 Sept 2026: "I don't see the logos
      // in their fields").
      const editedUrls = edited ? imageLinks(d.edits[k]) : null
      return (
        <ImageSlot
          itemId={item.id}
          isListing={item.isListing}
          field={k}
          urls={editedUrls ?? (isImageList(v) ? v : [])}
          edited={editedUrls !== null}
          prepared={item.preparedLogos ?? []}
          originals={item.originalColors ?? []}
          canUpload={isAttachment && !revising}
          onDone={urls => onImage(k, urls)}
        />
      )
    }
    if (info?.type === 'checkbox') {
      const on = edited ? d.edits[k] === 'true' : v === true
      return (
        <>
          {icon}
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={on}
              disabled={revising || (k === HIDE_FIELD && hideLocked)}
              onChange={e => {
                if (onFix) {
                  onFix(k, e.target.checked ? 'true' : 'false')
                  return
                }
                // Back to how it was is not an edit.
                const edits = { ...d.edits }
                if (e.target.checked === (v === true)) delete edits[k]
                else edits[k] = e.target.checked ? 'true' : 'false'
                setD({ edits })
              }}
            />
            {on ? 'Yes' : 'No'}
            {edited && <em className={styles.edited}>edited</em>}
          </label>
        </>
      )
    }
    if (empty && !edited) {
      return (
        <EditableValue
          text="—"
          icon={icon}
          muted
          edited={false}
          canEdit={!revising}
          onEdit={() => setD({ editing: k })}
        />
      )
    }
    return (
      <EditableValue
        text={worded(k, value)}
        href={isUrl ? (v as string) : undefined}
        body={typePills(item.page, k, value)}
        icon={icon}
        edited={edited}
        canEdit={!revising && isEditable(v) && !isAttachment}
        onEdit={() => setD({ editing: k })}
      />
    )
  }
  const row = (e: [string, unknown]) => (
    <div key={e[0]} className={styles.fieldRow}>
      <span
        className={`${styles.label} ${missingSet.has(e[0]) ? styles.labelMissing : ''}`}
      >
        {e[0]}
        <ByFable change={fable?.get(e[0])} />
        {flagMark(e[0])}
      </span>
      <span className={styles.value}>
        {valueOf(e)}
        {e[0] === cap.field && d.editing !== e[0] && (
          <Counted
            text={e[0] in d.edits ? d.edits[e[0]] : show(e[1])}
            cap={cap.cap}
          />
        )}
      </span>
    </div>
  )
  const cell = (e: [string, unknown]) => {
    const [k, v] = e
    const text = k in d.edits ? d.edits[k] : show(v)
    const type = types.get(k) ?? ''
    const wide =
      LONG_TEXT_TYPES.has(type) ||
      text.length > 40 ||
      (d.editing === k && !NARROW_EDITORS.has(type))
    // The icon is part of the value, so a long value wraps beside it
    // instead of dropping to the line below it.
    const icon =
      d.editing !== k ? (
        <FieldIcon page={item.page} name={k} value={text} size={16} />
      ) : undefined
    return (
      <div
        key={k}
        className={`${styles.fieldCell} ${wide ? styles.fieldWide : ''}`}
      >
        <span className={styles.label}>
          {k}
          <ByFable change={fable?.get(k)} />
          {flagMark(k)}
        </span>
        <span className={styles.value}>{valueOf(e, icon)}</span>
      </div>
    )
  }
  if (part === 'main') {
    return (
      <div className={`${styles.fields} ${styles.fieldsBeside}`}>
        {lead}
        {main.map(row)}
        {pictures.map(row)}
      </div>
    )
  }
  if (!filled.length && !unset.length) return null
  return (
    <div className={styles.fields}>
      {(filled.length > 0 || tabs) && (
        <div className={styles.fieldGrid}>
          {filled.slice(0, upToLocation).map(cell)}
          {tabs && (
            <div className={styles.fieldCell} title={tabs.why}>
              <span className={styles.label}>Tab on the page</span>
              <span className={styles.value}>{tabs.tabs}</span>
            </div>
          )}
          {filled.slice(upToLocation).map(cell)}
        </div>
      )}
      {unset.length > 0 && (
        <div className={styles.unset}>
          <span className={styles.label}>Not set</span>
          {unset.map(([k]) => {
            const box = infos.get(k)?.type === 'checkbox'
            return (
              <button
                key={k}
                type="button"
                className={`${styles.unsetChip} ${missingSet.has(k) ? styles.unsetMissing : ''}`}
                disabled={revising}
                title={box ? `Tick ${k}` : `Fill in ${k}`}
                onClick={() => {
                  if (!box) setD({ editing: k })
                  else if (onFix) onFix(k, 'true')
                  else setD({ edits: { ...d.edits, [k]: 'true' } })
                }}
              >
                <Icon src={ICON.plus} size={12} />
                {k}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** The pictures in an attachment field – each with its file name, pixel
 *  size, bytes and type beside it – and a drop target: drag an image in or
 *  click to choose one, and it goes onto the record right away. Undo puts
 *  the picture it replaced back (the page held its bytes); Redo undoes
 *  the Undo. */
function ImageSlot({
  itemId,
  isListing = false,
  field,
  urls,
  edited = false,
  prepared = [],
  originals = [],
  canUpload,
  onDone,
}: {
  itemId: string
  /** `itemId` is the listing's own record, not a Queue item's. */
  isListing?: boolean
  field: string
  urls: string[]
  /** The pictures shown come from an edit on the page, not the record. */
  edited?: boolean
  /** The row's Prepared logo files, and those Logo Prep recolored in their
   *  original colors: a record picture that is one of them (the field
   *  check put it there) shows its original colors beside it. */
  prepared?: PreparedFile[]
  originals?: PreparedFile[]
  canUpload: boolean
  onDone: (urls: string[]) => void
}) {
  const [over, setOver] = useState(false)
  // Pictures whose links did not load.
  const [deadThumbs, setDeadThumbs] = useState<string[]>([])
  // What is on its way: a drop, or an undo/redo of one.
  const [busy, setBusy] = useState<'upload' | 'undo' | 'redo' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const stashKey = `${itemId}/${field}`
  const stash = imageStash.get(stashKey) ?? null
  // Re-render after the stash (module state) changes.
  const [, setTick] = useState(0)

  /** One write to the field: a picture, or `clear` to empty it. What the
   *  write takes off the record is stashed for the next Undo. */
  const write = async (
    body: Record<string, unknown>,
    what: 'upload' | 'undo' | 'redo'
  ) => {
    setError(null)
    setBusy(what)
    try {
      const urls = await writePicture(
        itemId,
        field,
        body,
        what,
        isListing ? 'listing' : 'id'
      )
      setTick(t => t + 1)
      onDone(urls)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  const send = async (file: File) => {
    setError(null)
    if (!file.type.startsWith('image/')) {
      setError('That is not an image.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Over 5 MB.')
      return
    }
    let base64: string
    try {
      base64 = await new Promise<string>((resolve, reject) => {
        const r = new FileReader()
        r.onload = () => {
          const s = String(r.result)
          resolve(s.slice(s.indexOf(',') + 1))
        }
        r.onerror = () => reject(new Error('Could not read the file.'))
        r.readAsDataURL(file)
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return
    }
    await write(
      { filename: file.name, contentType: file.type, data: base64 },
      'upload'
    )
  }

  /** Undo puts the stashed picture back (or empties the field when there
   *  was none); Redo is the same move the other way. */
  const undo = () => {
    if (!stash) return
    const what = stash.redo ? 'redo' : 'undo'
    if (stash.file) {
      const { filename, contentType, base64 } = stash.file
      void write({ filename, contentType, data: base64 }, what)
    } else {
      void write({ clear: true }, what)
    }
  }

  // The whole slot — picture included — takes a drop; the new picture
  // replaces the old one. The box is also a button for the file picker.
  const dragProps = canUpload
    ? {
        onDragOver: (e: React.DragEvent) => {
          e.preventDefault()
          setOver(true)
        },
        onDragLeave: () => setOver(false),
        onDrop: (e: React.DragEvent) => {
          e.preventDefault()
          setOver(false)
          const file = e.dataTransfer.files[0]
          if (file) void send(file)
        },
      }
    : {}

  const held = !edited && urls.length === 1 ? attachmentMeta.get(urls[0]) : null
  const original =
    held?.filename && !deadThumbs.includes(urls[0])
      ? originalColorsOf(
          preparedNamed(held.filename, held.size, prepared),
          originals
        )
      : null

  return (
    <span
      className={`${styles.imageSlot} ${over ? styles.imageSlotOver : ''}`}
      data-logo-set={field}
      title={
        canUpload ? 'Drop an image anywhere here to replace it' : undefined
      }
      {...dragProps}
    >
      {urls.map(src => {
        const meta = attachmentMeta.get(src)
        const line = meta ? attachmentMetaLine(meta) : ''
        return (
          <span key={src} className={styles.thumbItem}>
            <span className={styles.thumbWrap}>
              {deadThumbs.includes(src) ? (
                <span className={`${styles.thumb} ${styles.thumbEmpty}`} />
              ) : (
                <OpensLarge
                  label={edited ? 'Edited' : 'Current'}
                  name={meta?.filename ?? (edited ? fileNameOf(src) : null)}
                  onWhite={showsOnWhite(field)}
                >
                  <Image
                    src={src}
                    alt=""
                    width={56}
                    height={56}
                    unoptimized
                    className={`${styles.thumb} ${showsOnWhite(field) ? styles.thumbOnWhite : ''}`}
                    // An expired link shows the plain box, not a broken
                    // picture; the next live read brings a fresh one.
                    onError={() => setDeadThumbs(prev => [...prev, src])}
                  />
                </OpensLarge>
              )}
              {over && <span className={styles.thumbOverlay}>Replace</span>}
            </span>
            {meta && (meta.filename || line) && (
              <span className={styles.thumbDetails}>
                {meta.filename && (
                  <span className={styles.pictureName}>{meta.filename}</span>
                )}
                {line && <span className={styles.pictureMeta}>{line}</span>}
              </span>
            )}
            {edited && !meta && (
              <span className={styles.thumbDetails}>
                <span className={styles.pictureName}>{fileNameOf(src)}</span>
                <span className={styles.pictureMeta}>edited</span>
              </span>
            )}
          </span>
        )
      })}
      {original && (
        <NotUsed row>
          <span className={styles.thumbItem}>
            <OpensLarge
              label={ORIGINAL_COLORS}
              name={original.filename}
              onWhite={showsOnWhite(field)}
            >
              <SafeImg
                src={original.url}
                className={`${styles.thumb} ${showsOnWhite(field) ? styles.thumbOnWhite : ''}`}
                empty={
                  <span className={`${styles.thumb} ${styles.thumbEmpty}`} />
                }
              />
            </OpensLarge>
            <span className={styles.thumbDetails}>
              <span className={styles.notUsedLabel}>Not used</span>
              <span className={styles.pictureName}>{ORIGINAL_COLORS}</span>
            </span>
          </span>
        </NotUsed>
      )}
      {canUpload && (
        <span
          className={`${styles.dropZone} ${over ? styles.dropZoneOver : ''} ${
            urls.length ? styles.dropZoneSmall : ''
          }`}
          role="button"
          tabIndex={0}
          title="Drop an image here, or click to choose one"
          onClick={() => inputRef.current?.click()}
          onKeyDown={e => {
            if (e.key === 'Enter') inputRef.current?.click()
          }}
        >
          {busy === 'upload'
            ? 'Uploading…'
            : urls.length
              ? 'Replace'
              : 'Drop image'}
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={e => {
              const file = e.target.files?.[0]
              if (file) void send(file)
              e.target.value = ''
            }}
          />
        </span>
      )}
      {canUpload && stash && (
        <button
          type="button"
          className={`${styles.linkButton} ${styles.imageUndo}`}
          disabled={busy !== null}
          title={
            stash.redo
              ? 'Put the replacement back'
              : stash.file
                ? `Put ${stash.file.filename} back`
                : 'Take the picture off again'
          }
          onClick={undo}
        >
          {busy === 'undo'
            ? 'Undoing…'
            : busy === 'redo'
              ? 'Redoing…'
              : stash.redo
                ? 'Redo'
                : 'Undo'}
        </button>
      )}
      {!canUpload && urls.length === 0 && (
        <span className={styles.noImage}>none</span>
      )}
      {error && <span className={styles.noticeInline}>{error}</span>}
    </span>
  )
}

/** The count under a description; none while it is empty. */
function Counted({ text, cap }: { text: string; cap: number }) {
  const n = text.trim().length
  return n ? <CharCount n={n} cap={cap} /> : null
}

/** The right control for a field's Airtable type: a dropdown of the
 *  field's own options, toggle chips for a multi-select, a date or number
 *  input, else a text box. Values travel as text (lists comma-joined) and
 *  coerceEdits turns them back into the field's shape. A proposed change's
 *  new value opens in it too (Bryce, 7 Oct 2026: a select field "should be
 *  a dropdown"), and a capped field's count stays live while typing (5 Oct
 *  2026: "Editing a field that has a character limit should always show
 *  it"). */
function FieldEditor({
  info,
  value,
  cap,
  onSave,
  onCancel,
}: {
  info: FieldInfo | undefined
  value: string
  /** A length cap counted against as you type (the description's). */
  cap?: number
  onSave: (text: string) => void
  onCancel: () => void
}) {
  const type = info?.type
  const choices = info?.choices ?? []
  const [typed, setTyped] = useState(value)
  const [picked, setPicked] = useState<string[]>(() =>
    value
      .split(',')
      .map(x => x.trim())
      .filter(Boolean)
  )
  // The editor settles exactly once: a select saves on change and must not
  // save again when it loses focus as it closes, and a blur that follows
  // Escape is not a save.
  const settled = useRef(false)
  const save = (text: string) => {
    if (settled.current) return
    settled.current = true
    onSave(text)
  }
  const cancel = () => {
    if (settled.current) return
    settled.current = true
    onCancel()
  }
  const esc = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      cancel()
    }
  }
  if (type === 'singleSelect' && choices.length) {
    return (
      <select
        className={styles.input}
        autoFocus
        defaultValue={value}
        onKeyDown={esc}
        onChange={e => save(e.target.value)}
        onBlur={e => {
          if (!leftThePage(e)) save(e.target.value)
        }}
      >
        <option value="">—</option>
        {/* A value that is not one of the field's options stays listed,
            or the box would open on "—" and blank the field on close. */}
        {value && !choices.includes(value) && (
          <option value={value}>{value}</option>
        )}
        {choices.map(c => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
    )
  }
  if (type === 'multipleSelects' && choices.length) {
    return (
      <span className={styles.panel} onKeyDown={esc}>
        <span className={styles.chips}>
          {choices.map(c => {
            const on = picked.includes(c)
            return (
              <button
                key={c}
                className={`${styles.chip} ${on ? styles.chipOn : ''}`}
                onClick={() =>
                  setPicked(on ? picked.filter(x => x !== c) : [...picked, c])
                }
              >
                {c}
              </button>
            )
          })}
        </span>
        <span className={styles.buttons}>
          <button
            className={styles.button}
            autoFocus
            onClick={() => save(picked.join(', '))}
          >
            Done
          </button>
          <button className={styles.ghost} onClick={cancel}>
            Cancel <kbd>Esc</kbd>
          </button>
        </span>
      </span>
    )
  }
  if (
    type === 'date' ||
    type === 'number' ||
    type === 'url' ||
    type === 'email'
  ) {
    return (
      <input
        className={styles.input}
        type={type === 'date' ? 'date' : type === 'number' ? 'number' : 'text'}
        autoFocus
        defaultValue={value}
        onKeyDown={e => {
          esc(e)
          if (e.key === 'Enter') save((e.target as HTMLInputElement).value)
        }}
        onBlur={e => {
          if (!leftThePage(e)) save(e.target.value)
        }}
      />
    )
  }
  return (
    <>
      <DictatedBox
        rows={value.length > 120 ? 5 : 2}
        autoFocus
        defaultValue={value}
        onText={setTyped}
        onCancel={cancel}
        onLeave={save}
      />
      {cap !== undefined && <Counted text={typed} cap={cap} />}
    </>
  )
}

/** A value you can click to edit: a visible pencil, a hover tint, and a link
 *  that still opens when it is one. The field's icon, the value, its
 *  "edited" mark and the pencil run as one line of text, so a long value
 *  wraps with the icon at its start and the pencil after its last word
 *  (Bryce, 17 Sept 2026: the icon alone on the first line with the pencil
 *  floating beside two lines of text was "ugly"). */
function EditableValue({
  text,
  href,
  body,
  icon,
  edited,
  mark,
  canEdit,
  muted,
  onEdit,
}: {
  text: string
  href?: string
  /** Shown in place of the text (e.g. the site's coloured type pills). */
  body?: React.ReactNode
  /** The site's icon for the field, drawn before the value. */
  icon?: React.ReactNode
  edited: boolean
  /** Shown in the place of "edited" when the value is not his edit (the
   *  "edited by Fable" mark on a Broom field Fable's review changed). */
  mark?: React.ReactNode
  canEdit: boolean
  muted?: boolean
  onEdit: () => void
}) {
  const marked = edited ? <em className={styles.edited}>edited</em> : mark
  const shown = href ? (
    <a href={href} target="_blank" rel="noreferrer">
      {text}
    </a>
  ) : (
    (body ?? <span className={muted ? styles.empty : undefined}>{text}</span>)
  )
  if (!canEdit)
    return (
      <>
        {icon}
        {shown}
        {marked}
      </>
    )
  return (
    <span
      className={styles.editable}
      role="button"
      tabIndex={0}
      title="Click to edit"
      onClick={e => {
        // A click on the link itself opens the link; anywhere else edits.
        if ((e.target as HTMLElement).tagName === 'A') return
        onEdit()
      }}
      onKeyDown={e => {
        if (e.key === 'Enter') {
          e.preventDefault()
          onEdit()
        }
      }}
    >
      <span className={styles.editText}>
        {icon}
        {shown}
        {marked}
        <span className={styles.editHint}>
          <Icon src={ICON.pencil} size={12} />
        </span>
      </span>
    </span>
  )
}

/** The reply draft as a block: click anywhere on it to edit. */
const LINK_RE = /https?:\/\/[^\s<>)\]]+/g

/** Text with its links clickable. */
function linkify(text: string): React.ReactNode[] {
  const out: React.ReactNode[] = []
  let last = 0
  for (const m of text.matchAll(LINK_RE)) {
    const i = m.index ?? 0
    // A link that ends a sentence or a quote leaves that mark outside it.
    const url = m[0].replace(/[.,;:!?'"]+$/, '')
    if (i > last) out.push(text.slice(last, i))
    out.push(
      <a key={i} href={url} target="_blank" rel="noreferrer">
        {url}
      </a>
    )
    last = i + url.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

/** "12 September 2026, 04:12" in the viewer's own time. */
function whenLabel(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const day = d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  const time = d.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  })
  return `${day}, ${time}`
}

// Older Discord rows carry the attribution as a first line of the excerpt
// ("veronica (@veronica0548) on Discord, 12 September 2026, 04:12 (DM):");
// the page lays the same facts out itself, so that line goes.
const OLD_HEADER_RE = /^[^\n]* on Discord, [^\n]*:\n/

/** A Discord message as a chat message: picture, name, handle, when, then
 *  the words, with links clickable. */
function Said({ by, text }: { by: SaidBy; text: string }) {
  const body = text.replace(OLD_HEADER_RE, '').trim()
  const meta = [
    by.when ? whenLabel(by.when) : null,
    by.how && by.how !== 'DM' ? by.how : null,
    by.where,
  ].filter(Boolean)
  return (
    <div className={styles.said}>
      {by.avatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={styles.avatar}
          src={by.avatar}
          alt=""
          referrerPolicy="no-referrer"
        />
      ) : (
        <span className={`${styles.avatar} ${styles.avatarEmpty}`} />
      )}
      <div className={styles.message}>
        <div className={styles.messageHead}>
          <span className={styles.messageName}>{by.name}</span>
          {by.handle && (
            <span className={styles.messageHandle}>{by.handle}</span>
          )}
          {meta.length > 0 && (
            <span className={styles.messageWhen}>{meta.join(' · ')}</span>
          )}
        </div>
        <div className={styles.messageBody}>{linkify(body)}</div>
      </div>
    </div>
  )
}

/** The reply as a box that copies itself on a click: no buttons, no editing
 *  here (Bryce, 14 Sept 2026) – click, then paste it in Discord. */
function CopyBox({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }
  return (
    <pre
      className={`${styles.draft} ${styles.draftEditable} ${styles.draftCopy}`}
      role="button"
      tabIndex={0}
      title="Click to copy"
      onClick={copy}
      onKeyDown={e => {
        if (e.key === 'Enter') {
          e.preventDefault()
          copy()
        }
      }}
    >
      {text}
      <span className={styles.draftHint}>
        {copied ? (
          <em className={styles.edited}>Copied</em>
        ) : (
          <Icon src={ICON.copy} size={16} />
        )}
      </span>
    </pre>
  )
}

/** Copies the reply so it can be pasted into Discord: replies from the
 *  Queue are drafts, never sent (Bryce, 14 Sept 2026). */
function CopyReply({ text, className }: { text: string; className?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      className={className ?? styles.ghost}
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 2000)
        })
      }}
    >
      <Icon src={ICON.copy} size={16} />
      {copied ? 'Copied' : 'Copy reply'}
    </button>
  )
}

/** The conversation the request came from, opened in the Discord app,
 *  where the reply is pasted (Bryce, 15 Oct 2026: "it could open the
 *  specific thread"). */
function OpenOnDiscord({
  href,
  className,
  onOpen,
}: {
  href: string
  className?: string
  onOpen?: () => void
}) {
  const app = discordAppLink(href)
  return (
    <a
      className={className ?? styles.ghost}
      href={app}
      {...(app === href ? { target: '_blank', rel: 'noreferrer' } : {})}
      onClick={onOpen}
    >
      <Icon src={ICON.external} size={16} />
      Open on Discord
    </a>
  )
}

function ReplyDraft({
  text,
  edited,
  canEdit,
  onEdit,
}: {
  text: string
  edited: boolean
  canEdit: boolean
  onEdit: () => void
}) {
  if (!canEdit) return <pre className={styles.draft}>{text}</pre>
  return (
    <pre
      className={`${styles.draft} ${styles.draftEditable}`}
      role="button"
      tabIndex={0}
      title="Click to edit"
      onClick={onEdit}
      onKeyDown={e => {
        if (e.key === 'Enter') {
          e.preventDefault()
          onEdit()
        }
      }}
    >
      {text}
      <span className={styles.draftHint}>
        {edited && <em className={styles.edited}>edited</em>}
        <Icon src={ICON.pencil} size={12} />
      </span>
    </pre>
  )
}

/** A rule, bare (Bryce, 18 Oct 2026: "I find each Rule page too text
 *  heavy, please reduce it to just the bare essentials"): the first
 *  sentence of what changes, one line on the test on his past decisions
 *  with its counts as labels, and only the results that need him (goes
 *  against him, can't tell) spelled out. The rest of the summary, Fable's
 *  take on the test, every other result, where it applies and the exact
 *  wording wait behind one Details fold. */
function RuleCard({
  item,
  logo,
  internal,
  onInternal,
  disabled,
  publicEdit,
  wordingEdit,
}: {
  item: QueueItem
  logo: OriginLogo | null
  /** The wording for the public listing policy stays off the page. */
  internal: boolean
  onInternal: (internal: boolean) => void
  disabled: boolean
  publicEdit: PublicEdit | null
  wordingEdit: WordingEdit | null
}) {
  const { lead, rest } = leadSentence(
    item.summary ?? 'No summary was written for this rule.'
  )
  const from = item.ruleInstant
  const test = item.ruleTest
  const others =
    test?.results.filter(
      r => r.outcome !== 'breaks' && r.outcome !== 'unclear'
    ) ?? []
  // A listing-policy row is only its wording: its test isn't shown, and the
  // rest of the summary just retells the change, so the wording shows
  // open with nothing else (Bryce, 17 Nov 2026).
  const policy = item.rulePublicPolicy
  const hasDetails =
    !policy &&
    (Boolean(rest) ||
      Boolean(test?.summary) ||
      others.length > 0 ||
      Boolean(item.appliesTo) ||
      Boolean(item.ruleWording))
  const wording = (
    <RuleWording item={item} edit={wordingEdit} disabled={disabled} />
  )
  // A rule that came by way of a teammate: drawn from its edits, the thing
  // Apply writes, with the words written about them kept apart
  // (queue-rule-edits.ts).
  if (item.ruleMark) {
    return (
      <section className={styles.block}>
        <RuleOriginBlock origin={item.ruleOrigin} logo={logo} />
        <p className={styles.note}>{ruleMarkLine(item.ruleMark)}</p>
        {!policy &&
          (test ? (
            <RuleTestStat test={test} />
          ) : (
            <p className={styles.note}>{noTestNote(item)}</p>
          ))}
        <RuleNeedsYou test={test} />
        {/* The words Apply writes, folded: the box above says what the rule
            is for, and the wording is long (Bryce, 11 Dec 2026: "let's move
            this under a drop-down"). The test line stays above it. */}
        {item.ruleEdits ? (
          <details className={styles.findingMore}>
            <summary>
              Exact wording
              <WordingMark
                hand={item.ruleHand}
                edit={wordingEdit}
                indexes={item.ruleEdits.map((_, i) => i)}
              />
            </summary>
            <div className={styles.block}>
              <p className={styles.note}>
                This is what Apply writes, read from the rule’s own edits.
              </p>
              <RuleEdits
                edits={item.ruleEdits}
                edit={wordingEdit}
                disabled={disabled}
                heads={false}
              />
            </div>
          </details>
        ) : (
          <RuleEdits edits={item.ruleEdits} />
        )}
        {item.rulePublic && (
          <PublicWording
            wording={item.rulePublic}
            internal={internal}
            onInternal={onInternal}
            disabled={disabled}
            edit={publicEdit}
          />
        )}
        <RulePublicEdits edits={item.rulePublicEdits} />
      </section>
    )
  }
  return (
    <section className={styles.block}>
      <RuleOriginBlock
        origin={item.ruleOrigin}
        logo={logo}
        // Drafted minutes after one decision: until the Mac has written how
        // it came about, the listing it came from.
        fallback={
          from?.listing
            ? `From your decision on ${from.listing}${from.page ? ` (${from.page})` : ''}.`
            : null
        }
      />
      <p className={styles.summary}>{lead}</p>
      {policy ? (
        // The policy check's rows change aisafety.com/listing-policy only;
        // no bot reads it, so there is no test line at all.
        wording
      ) : !test ? (
        <p className={styles.note}>{noTestNote(item)}</p>
      ) : (
        <RuleTestStat test={test} />
      )}
      <RuleNeedsYou test={test} />
      {item.rulePublic && (
        // Outside the fold: Apply puts these words on the public page, so
        // they are always read first.
        <PublicWording
          wording={item.rulePublic}
          internal={internal}
          onInternal={onInternal}
          disabled={disabled}
          edit={publicEdit}
        />
      )}
      {hasDetails && (
        <details className={styles.findingMore}>
          <summary>Details</summary>
          <div className={styles.block}>
            {rest && <p className={styles.ruleMore}>{rest}</p>}
            {test?.summary && <p className={styles.ruleMore}>{test.summary}</p>}
            {others.length > 0 && (
              <ul className={styles.ruleTest}>
                {others.map(r => (
                  <RuleTestLine key={r.row} result={r} />
                ))}
              </ul>
            )}
            {item.appliesTo && (
              <p className={styles.note}>Applies to {item.appliesTo}</p>
            )}
            {wording}
          </div>
        </details>
      )}
    </section>
  )
}

/** How a rule came about, and a button to the Queue item it came from
 *  (Bryce, 11 Dec 2026, on a rule Rob proposed: "I don't want to read the
 *  massive box of text. Maybe we should have a paragraph explaining how the
 *  rule came about. Also, it would be good to have a button which goes to
 *  the listing … in queue"). The words are the Mac's summary of the rows
 *  (queue-rule-story.ts), never what Apply writes. The button is the
 *  Queue's "#rec…" address, which the page opens like any other: the item
 *  under Additions or Changes, or opened among the decisions. It opens in a
 *  new browser tab, so the rule and the listing are a tab apart (Bryce,
 *  11 Dec 2026: "so I can easily flick between the listing and the
 *  rule"). */
function RuleOriginBlock({
  origin,
  logo = null,
  fallback = null,
}: {
  origin: RuleOrigin | null | undefined
  /** The listing's logo, on the button that names it; left out where the
   *  card shows it already (the pop-up's head). */
  logo?: OriginLogo | null
  fallback?: string | null
}) {
  const text = origin?.text ?? fallback
  if (!text && !origin?.row) return null
  return (
    <div className={styles.ruleOrigin}>
      <h3 className={styles.h3}>How it came about</h3>
      {text && <p className={styles.summary}>{text}</p>}
      {origin?.row && (
        <a
          className={`${styles.button} ${styles.ruleOriginOpen}`}
          href={originHref(origin.row)}
          target="_blank"
          rel="noopener"
        >
          {logo && <RuleOriginLogo logo={logo} />}
          {originButtonLabel(origin)}
          <Icon src={ICON.arrow} size={12} />
          {/* C opens it too, from anywhere on the rule (the key handler). */}
          <kbd>C</kbd>
        </a>
      )}
    </div>
  )
}

/** The logo of the listing a rule came from, drawn as on a list row. */
function RuleOriginLogo({ logo }: { logo: OriginLogo }) {
  return logo.src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={styles.rowLogo}
      src={logo.src}
      alt=""
      onError={logo.onDead}
    />
  ) : (
    <span className={`${styles.rowLogo} ${styles.rowLogoEmpty}`}>
      <Icon src={ICON.table} />
    </span>
  )
}

/** The Queue page opened on one item: what the rule card's button and C
 *  open in a new tab. */
function originHref(row: string): string {
  return `/admin/queue#${row}`
}

/** Where a marked rule came from, in a line over its edits. */
function ruleMarkLine(mark: RuleMark): string {
  const whose = mark.name ? `${firstName(mark.name)}’s` : 'a teammate’s'
  if (mark.own) return 'Proposed in your Fable chat.'
  return mark.chat
    ? `Proposed in ${whose} Fable chat.`
    : `Drafted from ${mark.name ? `a decision ${firstName(mark.name)} made` : 'a teammate’s decision'}.`
}

/** What Apply writes for a rule, read off its edits (queue-rule-edits.ts):
 *  for each, the file, the words that go in and the words they replace.
 *  Laid out like the wording of any rule. With `edit`, the words that go
 *  in open for typing on a click (Bryce, 9 Dec 2026). */
function RuleEdits({
  edits,
  hand = null,
  edit = null,
  disabled = false,
  heads = true,
}: {
  edits: RuleEdit[] | null | undefined
  hand?: HandEdit | null
  edit?: WordingEdit | null
  disabled?: boolean
  /** Each edit under its own "Exact wording" heading; off inside the
   *  card's fold, whose summary is that heading. */
  heads?: boolean
}) {
  if (!edits) {
    return (
      <p className={styles.error}>
        This rule’s edits could not be read, so there is nothing to show of what
        Apply would write. Reject it, or ask in the chat for it to be written
        again.
      </p>
    )
  }
  return (
    <>
      {edits.map((e, i) => {
        const shown = shownEdit(e)
        return (
          <Fragment key={i}>
            {heads && <WordingHead hand={hand} edit={edit} indexes={[i]} />}
            <p className={styles.note}>In {shown.file}</p>
            {!editChanges(e) ? (
              <p className={styles.note}>This edit changes nothing.</p>
            ) : shown.in ? (
              <Wording
                text={shown.in}
                ruleEdit={e}
                index={i}
                edit={edit}
                disabled={disabled}
              />
            ) : (
              <p className={styles.note}>
                Nothing is added: it only takes words out.
              </p>
            )}
            {shown.out && (
              <>
                <h3 className={styles.h3}>Replaces</h3>
                <blockquote className={`${styles.quote} ${styles.from}`}>
                  <RuleText text={shown.out} />
                </blockquote>
              </>
            )}
          </Fragment>
        )
      })}
    </>
  )
}

/** The box for retyping what one of a rule's edits puts in its file, as
 *  the card passes it to Wording. Null where the words can't be edited (a
 *  decided rule, a view-only admin). */
interface WordingEdit {
  /** The edit whose box is open, by its place in the rule's edits. */
  editing: number | null
  /** His words not on the row yet: being saved, or refused. */
  text: { index: number; text: string } | null
  error: string | null
  onEdit: (index: number) => void
  onSave: (index: number, text: string) => void
  onCancel: () => void
}

/** The box for a rule's wording, wired to the item's draft. */
function wordingEditOf(
  d: Draft,
  setD: (patch: Partial<Draft>) => void,
  onSave: (index: number, text: string) => void
): WordingEdit {
  return {
    editing: d.editingRule,
    text: d.ruleText,
    error: d.ruleError,
    onEdit: index => setD({ editingRule: index, ruleError: null }),
    onSave,
    onCancel: () =>
      setD({ editingRule: null, ruleText: null, ruleError: null }),
  }
}

/** The "Exact wording" heading, with who typed it when someone did, and
 *  "saving" while words for one of `indexes` are on their way. */
function WordingHead({
  hand,
  edit,
  indexes,
}: {
  hand: HandEdit | null | undefined
  edit: WordingEdit | null
  indexes: number[]
}) {
  return (
    <h3 className={styles.h3}>
      Exact wording
      <WordingMark hand={hand} edit={edit} indexes={indexes} />
    </h3>
  )
}

/** Beside "Exact wording": "saving" while words for one of `indexes` are
 *  on their way, else who typed them when someone did. */
function WordingMark({
  hand,
  edit,
  indexes,
}: {
  hand: HandEdit | null | undefined
  edit: WordingEdit | null
  indexes: number[]
}) {
  const saving =
    edit?.text != null &&
    edit.editing !== edit.text.index &&
    indexes.includes(edit.text.index)
  if (saving) return <em className={styles.edited}>saving</em>
  if (!hand) return null
  return (
    <em className={styles.edited}>
      edited by {hand.by ? firstName(hand.by) : 'hand'}
    </em>
  )
}

/** A rule's words as its rulebook (Markdown) reads them: **bold**,
 *  *italic* and `code` drawn, line breaks kept, never a link (the box is
 *  a click target for editing). The edit box itself keeps the marks as
 *  typed, since those are what the file holds. */
function RuleText({ text }: { text: string }) {
  const kids = useMemo(() => parseInline(text, false), [text])
  return <>{drawInline(kids)}</>
}

/** The words one of a rule's edits puts in its file (`text`, as the card
 *  shows them), and with `edit` the box for retyping them: a click opens
 *  them as they will be written in the file, and closing the box saves
 *  them on the rule (Bryce, 9 Dec 2026: "Let's make the exact rules
 *  editable manually"). Esc puts the saved words back. */
function Wording({
  text,
  ruleEdit,
  index,
  edit,
  disabled,
}: {
  text: string
  ruleEdit: RuleEdit | null | undefined
  index: number
  edit: WordingEdit | null
  disabled: boolean
}) {
  const box = ruleEdit ? editBoxText(ruleEdit) : null
  const mine = edit?.text?.index === index ? edit.text.text : null
  const saving = mine !== null && edit?.editing !== index
  const shown = saving ? mine : text
  // An edit that only takes words out has nothing to type over; the chat
  // can still change it.
  const canType = Boolean(edit) && box !== null
  return (
    <>
      {edit && edit.editing === index && canType ? (
        <DictatedBox
          className={styles.publicInput}
          aria-label="The rule’s exact wording"
          rows={(mine ?? box ?? '').split('\n').length}
          autoFocus
          defaultValue={mine ?? box ?? ''}
          onCancel={edit.onCancel}
          onLeave={text => edit.onSave(index, text)}
        />
      ) : canType &&
        !disabled &&
        edit?.editing == null &&
        edit?.text == null ? (
        // One box at a time, and none while words are being saved.
        <blockquote
          className={`${styles.quote} ${styles.quoteEditable}`}
          role="button"
          tabIndex={0}
          title="Click to edit"
          onClick={() => edit?.onEdit(index)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault()
              edit?.onEdit(index)
            }
          }}
        >
          <RuleText text={shown} />
          <span className={styles.draftHint}>
            <Icon src={ICON.pencil} size={12} />
          </span>
        </blockquote>
      ) : (
        <blockquote className={styles.quote}>
          <RuleText text={shown} />
        </blockquote>
      )}
      {edit?.error && edit.editing === index && (
        <p className={styles.error}>{edit.error}</p>
      )}
    </>
  )
}

/** A marked rule's edits to the public listing policy, as they would be
 *  written there (only when it is applied with that choice). */
function RulePublicEdits({ edits }: { edits: RuleEdit[] | null | undefined }) {
  if (!edits || edits.length === 0) return null
  return (
    <>
      <p className={styles.note}>
        On the public listing policy, Apply would write exactly this:
      </p>
      <RuleEdits edits={edits} />
    </>
  )
}

const RULE_OUTCOMES = ['breaks', 'unclear', 'fixes', 'keeps'] as const

/** The rule as it will read in the rulebook, and the words it replaces when
 *  it rewrites one (9 Sept 2026: no diffs on the card). With `edit`, the
 *  words open for typing on a click, as they will be written in the file:
 *  one box for each edit that puts words in, so a rule that writes in
 *  several places shows each place's words on their own (9 Dec 2026). */
function RuleWording({
  item,
  edit = null,
  disabled = false,
  head = true,
}: {
  item: QueueItem
  edit?: WordingEdit | null
  disabled?: boolean
  /** The "Exact wording" heading; off inside a fold that already says it. */
  head?: boolean
}) {
  const typable = (item.ruleEdits ?? []).flatMap((e, i) => {
    const box = editBoxText(e)
    return box === null ? [] : [{ e, i, box }]
  })
  return (
    <>
      {typable.length > 1 ? (
        <>
          {head && (
            <WordingHead
              hand={item.ruleHand}
              edit={edit}
              indexes={typable.map(t => t.i)}
            />
          )}
          {typable.map(t => (
            <Wording
              key={t.i}
              text={readable(t.box)}
              ruleEdit={t.e}
              index={t.i}
              edit={edit}
              disabled={disabled}
            />
          ))}
        </>
      ) : (
        item.ruleWording && (
          <>
            {head && (
              <WordingHead
                hand={item.ruleHand}
                edit={edit}
                indexes={typable.map(t => t.i)}
              />
            )}
            <Wording
              text={item.ruleWording}
              ruleEdit={typable[0]?.e ?? null}
              index={typable[0]?.i ?? 0}
              edit={typable.length === 1 ? edit : null}
              disabled={disabled}
            />
          </>
        )
      )}
      {item.ruleWas && (
        <>
          <h3 className={styles.h3}>Replaces</h3>
          <blockquote className={`${styles.quote} ${styles.from}`}>
            <RuleText text={item.ruleWas} />
          </blockquote>
        </>
      )}
    </>
  )
}

/** What stands in for a rule's test result while there is none. */
function noTestNote(item: QueueItem): string {
  return item.ruleTesting ? RULE_TESTING_NOTE : RULE_UNTESTED_NOTE
}

/** One line on the test on his past decisions, its counts as labels. */
function RuleTestStat({ test }: { test: RuleTest }) {
  return (
    <p className={styles.ruleStat}>
      <span>{ruleTestShort(test)}</span>
      {RULE_OUTCOMES.filter(o => test.counts[o] > 0).map(o => (
        <span key={o} className={styles.ruleTestOutcome} data-outcome={o}>
          {OUTCOME_LABEL[o]} {test.counts[o]}
        </span>
      ))}
    </p>
  )
}

/** The test results that need him, spelled out: where the rule goes
 *  against one of his past decisions, or Fable can't tell. */
function RuleNeedsYou({ test }: { test: RuleTest | null }) {
  const needsYou =
    test?.results.filter(
      r => r.outcome === 'breaks' || r.outcome === 'unclear'
    ) ?? []
  if (needsYou.length === 0) return null
  return (
    <ul className={styles.ruleTest}>
      {needsYou.map(r => (
        <RuleTestLine key={r.row} result={r} />
      ))}
    </ul>
  )
}

/** A rule drafted minutes after one decision, as it pops up centered over
 *  the dimmed page: the listing it came from, the rule itself (its title),
 *  how it came about with a button to that listing, its test with the
 *  results that need him, any wording for the public listing policy (always
 *  in view, as Apply publishes it), and the decision. Its exact wording
 *  waits behind a fold (Bryce, 23 Dec 2026: "it should show this how it came
 *  about box instead of the exact wording"). Enough to decide on the card
 *  (Bryce, 19 Nov 2026); the Rules tab adds the background and the chat. */
function RulePopUp({
  item,
  logo,
  draft,
  rejecting,
  lift,
  onRejecting,
  onOther,
  reasonRef,
  onConfirm,
  onInternal,
  publicEdit,
  wordingEdit,
  onApply,
  onReject,
  onOpen,
  onClose,
}: {
  item: QueueItem
  /** The logo of the listing it came from. */
  logo: OriginLogo | null
  draft: Draft
  rejecting: boolean
  /** How far to sit above the corner, in px: the decision toast's height
   *  while one shows, so the two never overlap. */
  lift: number
  onRejecting: (on: boolean) => void
  /** The reason he types himself, kept on the item's draft. */
  onOther: (text: string) => void
  reasonRef: React.Ref<RejectReasonControl>
  /** Confirm reject, with the reason as typed so far. */
  onConfirm: () => void
  onInternal: (internal: boolean) => void
  publicEdit: PublicEdit | null
  wordingEdit: WordingEdit | null
  onApply: () => void
  onReject: (reason: string) => void
  onOpen: () => void
  onClose: () => void
}) {
  const from = item.ruleInstant
  const nav = navPage({ page: from?.page ?? null })
  const { lead } = leadSentence(
    item.summary ?? 'No summary was written for this rule.'
  )
  const test = item.ruleTest
  return (
    <aside
      className={styles.rulePop}
      aria-label="New rule from your decision"
      style={{ '--pop-lift': `${lift}px` } as React.CSSProperties}
    >
      <div className={styles.rulePopHead}>
        {/* Just the listing and its page, drawn as on an addition or a
            change (Bryce, 24 Dec 2026: "The words new rule from are
            redundant"). */}
        <div className={styles.rulePopFrom}>
          {logo && <RuleOriginLogo logo={logo} />}
          <div className={styles.rulePopListing}>
            <span className={styles.rulePopName}>
              {from?.listing ?? 'From your decision'}
            </span>
            {from?.page && (
              <a
                className={nav ? styles.pageNav : styles.pageTag}
                href={livePageUrl(
                  logo?.item ?? {
                    page: from.page,
                    targetTable: null,
                    targetRecord: null,
                  }
                )}
                target="_blank"
                rel="noreferrer"
                title="Opens the page on the site"
              >
                {nav ? (
                  <PageTagBody
                    nav={nav}
                    recurring={logo?.item?.targetTable === RECURRING_TABLE}
                  />
                ) : (
                  from.page
                )}
              </a>
            )}
          </div>
        </div>
        <button
          className={styles.toastClose}
          aria-label="Dismiss"
          title="Dismiss. It stays on the Rules tab."
          onClick={onClose}
        >
          <Icon src={ICON.x} size={12} />
        </button>
      </div>
      {/* The rule itself comes first (Bryce, 17 Nov 2026: "This should show
          the actual rule being proposed as well"). The summary's first
          sentence is often the story of his decision, which on its own
          never said what would change. */}
      {/* Only the middle scrolls, so a long wording never pushes the
          buttons out of reach. */}
      <div className={styles.rulePopBody}>
        {/* The rulebook right over the rule, as a kicker. */}
        <div>
          <RuleBookTag item={item} />
          <p className={styles.rulePopLead}>{bareRuleTitle(item)}</p>
        </div>
        {/* Until the Mac has written how it came about, the summary's first
            sentence. Not for a rule that came by way of a teammate: the
            words written about it are kept off its card. */}
        <RuleOriginBlock
          origin={item.ruleOrigin}
          fallback={item.ruleMark || !item.summary ? null : lead}
        />
        {item.ruleMark && (
          <p className={styles.note}>{ruleMarkLine(item.ruleMark)}</p>
        )}
        {/* A listing-policy row is only its wording: its test isn't shown. */}
        {!item.rulePublicPolicy &&
          (test ? (
            <RuleTestStat test={test} />
          ) : (
            <p className={styles.note}>{noTestNote(item)}</p>
          ))}
        <RuleNeedsYou test={test} />
        {item.ruleMark && !item.ruleEdits ? (
          // Its edits can't be read: that is said in the open.
          <RuleEdits edits={item.ruleEdits} />
        ) : (
          (item.ruleEdits || item.ruleWording) && (
            <details className={styles.findingMore}>
              <summary>
                Exact wording
                <WordingMark
                  hand={item.ruleHand}
                  edit={wordingEdit}
                  indexes={(item.ruleEdits ?? []).map((_, i) => i)}
                />
              </summary>
              <div className={styles.block}>
                {item.ruleMark ? (
                  <RuleEdits
                    edits={item.ruleEdits}
                    edit={wordingEdit}
                    disabled={draft.busy}
                    heads={false}
                  />
                ) : (
                  <RuleWording
                    item={item}
                    edit={wordingEdit}
                    disabled={draft.busy}
                    head={false}
                  />
                )}
              </div>
            </details>
          )
        )}
        {item.rulePublic && (
          <PublicWording
            wording={item.rulePublic}
            internal={
              draft.keepInternal ?? item.rulePublicChoice === 'internal'
            }
            onInternal={onInternal}
            disabled={draft.busy}
            edit={publicEdit}
          />
        )}
        {item.ruleMark && <RulePublicEdits edits={item.rulePublicEdits} />}
        {draft.error && <p className={styles.error}>{draft.error}</p>}
      </div>
      {rejecting ? (
        // As on the full card: a reason to pick, one to type or dictate, or
        // none (Bryce, 29 Dec 2026, with only the ready-made ones here:
        // "I'm missing an option").
        <>
          <div className={styles.chips}>
            {item.rejectChips.map((chip, i) => (
              <button
                key={chip}
                className={styles.chip}
                disabled={draft.busy}
                onClick={() => onReject(chip)}
              >
                {i < 9 && <kbd>{i + 1}</kbd>}
                <span>{chip}</span>
              </button>
            ))}
            <RejectReason
              control={reasonRef}
              value={draft.other}
              onChange={onOther}
              chips={item.rejectChips}
              busy={draft.busy}
              onPick={onReject}
              onReject={typed => {
                if (typed !== undefined) onOther(typed)
                onReject((typed ?? draft.other).trim())
              }}
              onCancel={() => onRejecting(false)}
            />
          </div>
          <div className={styles.buttons}>
            <button
              className={`${styles.button} ${styles.danger}`}
              disabled={draft.busy}
              // While the reason box listens, its words go in first.
              onClick={onConfirm}
            >
              <Icon src={ICON.x} size={12} />
              {draft.busy ? 'Rejecting…' : 'Confirm reject'} <kbd>↵</kbd>
            </button>
            <button
              className={styles.ghost}
              disabled={draft.busy}
              onClick={() => onRejecting(false)}
            >
              Cancel <kbd>Esc</kbd>
            </button>
          </div>
        </>
      ) : (
        <div className={styles.buttons}>
          <button
            {...NO_KEY_PRESS}
            className={`${styles.button} ${styles.primary}`}
            disabled={draft.busy}
            onClick={onApply}
          >
            <Icon src={ICON.check} size={12} />
            Apply <kbd>A</kbd>
          </button>
          <button
            className={`${styles.button} ${styles.danger}`}
            disabled={draft.busy}
            onClick={() => onRejecting(true)}
          >
            <Icon src={ICON.x} size={12} />
            Reject <kbd>R</kbd>
          </button>
          <button className={styles.ghost} onClick={onOpen}>
            View <kbd>V</kbd>
          </button>
        </div>
      )}
    </aside>
  )
}

/** The box for retyping a rule's public wording, as the card passes it to
 *  PublicWording. Null where the words can't be edited (a decided rule, a
 *  view-only admin). */
interface PublicEdit {
  editing: boolean
  /** His words not on the row yet: being saved, or refused. */
  text: string | null
  error: string | null
  onEdit: () => void
  onSave: (text: string) => void
  onCancel: () => void
}

/** The box for a rule's public wording, wired to the item's draft. */
function publicEditOf(
  d: Draft,
  setD: (patch: Partial<Draft>) => void,
  onSave: (text: string) => void
): PublicEdit {
  return {
    editing: d.editingPublic,
    text: d.publicText,
    error: d.publicError,
    onEdit: () => setD({ editingPublic: true, publicError: null }),
    onSave,
    onCancel: () =>
      setD({ editingPublic: false, publicText: null, publicError: null }),
  }
}

/** The sentence a rule brings for aisafety.com/listing-policy, shown in
 *  full wherever the rule can be applied (its card and the pop-up): one
 *  Apply covers the rule and these words, so they are never behind a fold.
 *  A click opens them for typing, as written on the page, and closing the
 *  box saves them on the rule (Bryce, 27 Nov 2026: "make the listing policy
 *  section editable by me"). The tick keeps the rule and leaves the public
 *  page as it is. */
function PublicWording({
  wording,
  internal,
  onInternal,
  disabled,
  edit,
}: {
  wording: RulePublic
  internal: boolean
  onInternal: (internal: boolean) => void
  disabled: boolean
  edit: PublicEdit | null
}) {
  const saving = Boolean(edit && edit.text !== null && !edit.editing)
  const shown = saving && edit?.text != null ? edit.text : wording.wording
  // A rule that changes the page in several places, or only takes words
  // out, is changed in the chat instead (publicBoxText).
  const canType = Boolean(edit) && !internal && wording.text !== null
  return (
    <div className={styles.rulePublic}>
      <h3 className={styles.h3}>
        {internal
          ? 'Stays off the public listing policy'
          : 'Also goes on the public listing policy'}
        {saving && <em className={styles.edited}>saving</em>}
      </h3>
      {edit?.editing && canType ? (
        <DictatedBox
          className={styles.publicInput}
          aria-label="Wording for the public listing policy"
          rows={(edit.text ?? wording.text ?? '').split('\n').length}
          autoFocus
          defaultValue={edit.text ?? wording.text ?? ''}
          onCancel={edit.onCancel}
          onLeave={edit.onSave}
        />
      ) : canType && !disabled && !saving ? (
        <blockquote
          className={`${styles.quote} ${styles.quoteEditable}`}
          role="button"
          tabIndex={0}
          title="Click to edit"
          onClick={edit?.onEdit}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault()
              edit?.onEdit()
            }
          }}
        >
          <RuleText text={shown} />
          <span className={styles.draftHint}>
            <Icon src={ICON.pencil} size={12} />
          </span>
        </blockquote>
      ) : (
        <blockquote
          className={`${styles.quote} ${internal ? styles.from : ''}`}
        >
          {shown}
        </blockquote>
      )}
      {edit?.error && <p className={styles.error}>{edit.error}</p>}
      {wording.was && !internal && (
        <>
          <h3 className={styles.h3}>Replaces</h3>
          <blockquote className={`${styles.quote} ${styles.from}`}>
            {wording.was}
          </blockquote>
        </>
      )}
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={internal}
          disabled={disabled}
          onChange={e => onInternal(e.target.checked)}
        />
        <span>Keep it internal</span>
      </label>
    </div>
  )
}

/** The aside's bullets on a rule: what it came from, open to begin with
 *  and folded on a click (Bryce, 18 Oct 2026: "make the where it came from
 *  show by default"). The
 *  policy check's "Accept puts it on …" line is left out, as the card
 *  says so itself. */
/** What Fable checked before its verdict on a requested change: one line
 *  per claim, what the request said and how it fared. What the public
 *  pages say, and where, folds out on a click (Bryce, 27 Nov 2026, on a
 *  rebrand request whose two claims filled the panel: "This what fable
 *  check section is way too big. I won't read all this."). Words from the
 *  web, so they are shown as plain text (queue-checked.ts). */
function Checked({ claims }: { claims: CheckedClaim[] }) {
  return (
    <div className={styles.checked}>
      <span className={styles.verdictKicker}>What Fable checked</span>
      <ul className={styles.checkedList}>
        {claims.map((c, i) => {
          const fared = supportsWord(c.supports)
          const names = sourceLabels(c.sources)
          return (
            <li key={i}>
              <details className={styles.checkedClaim}>
                <summary>
                  {c.claim ?? 'Claim'}
                  {fared && (
                    <span className={styles.checkedFared}> · {fared}</span>
                  )}
                </summary>
                <div className={styles.checkedFound}>
                  <span>{c.found}</span>
                  {c.sources.length > 0 && (
                    <span className={styles.checkedSources}>
                      {c.sources.map((href, j) => (
                        <a
                          key={href}
                          className={styles.checkedSource}
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={href}
                        >
                          {names[j]}
                        </a>
                      ))}
                    </span>
                  )}
                </div>
              </details>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** A rule's lessons as the panel lists them: the line saying where Accept
 *  puts it is left out, and so is the team chat's note that the rule waits
 *  for an Apply, which every rule from a chat does (Bryce, 11 Dec 2026, on
 *  "It is never applied by itself": "That's kind of redundant"). */
function ruleReasonsShown(reasons: string[]): string[] {
  return (
    reasons
      .filter(r => !/^Accept puts it on /i.test(r))
      // What waits on it: the note at the top of the card says it.
      .filter(r => !/^Needed before the decision on its item:/.test(r))
      .map(r =>
        r.replace(
          /\s*It (?:is never applied by itself|goes in only when someone presses Apply)\./,
          ''
        )
      )
  )
}

function RuleReasons({ reasons }: { reasons: string[] }) {
  const shown = ruleReasonsShown(reasons)
  if (shown.length === 0) return null
  return (
    <details className={styles.findingMore} open>
      <summary>Where it came from ({shown.length})</summary>
      <ul className={styles.reasons}>
        {shown.map((r, i) => (
          <li key={i}>
            <Reason text={r} />
          </li>
        ))}
      </ul>
    </details>
  )
}

function RuleTestLine({ result: r }: { result: RuleTestResult }) {
  return (
    <li className={styles.ruleTestLine}>
      <span className={styles.ruleTestOutcome} data-outcome={r.outcome}>
        {OUTCOME_LABEL[r.outcome]}
      </span>
      <span>
        <strong className={styles.ruleTestTitle}>{r.title}</strong>
        {r.taught && <span className={styles.note}> (taught it)</span>}
        {' \u2013 '}
        {r.why}
      </span>
    </li>
  )
}

/** A tab with nothing left: "You're done!", with fireworks when the last
 *  decision has just landed, and the way on to a tab that still has some.
 *  The heading sets off another round. */
function TabDone({
  kind,
  done,
  waiting,
  cheer,
  onCheered,
  onAgain,
  onNext,
}: {
  kind: Kind
  /** Decided today on this tab. */
  done: number
  waiting: Record<Kind, number>
  /** The round of fireworks to play, if any. */
  cheer: number | null
  onCheered: () => void
  onAgain: () => void
  onNext: (kind: Kind) => void
}) {
  const at = KINDS.findIndex(k => k.key === kind)
  const next = [...KINDS.slice(at + 1), ...KINDS.slice(0, at)].find(
    k => waiting[k.key] > 0
  )
  const label = KINDS[at].label.toLowerCase()
  return (
    <div className={styles.tabDone}>
      {cheer !== null && <Fireworks key={`fw-${cheer}`} onDone={onCheered} />}
      {done > 0 ? (
        <button
          key={`title-${cheer ?? 'still'}`}
          className={`${styles.tabDoneTitle} ${cheer !== null ? styles.tabDonePop : ''}`}
          onClick={onAgain}
          title="Again!"
        >
          You&rsquo;re done!
        </button>
      ) : (
        <p className={styles.tabDoneTitle}>All clear</p>
      )}
      <p className={styles.tabDoneNote}>
        No {label} waiting
        {done > 0 && ` \u00b7 ${done} decided today`}
      </p>
      {next ? (
        <button
          className={`${styles.button} ${styles.primary}`}
          onClick={() => onNext(next.key)}
        >
          On to {next.label}
          <span className={styles.segCount}>{waiting[next.key]}</span>
        </button>
      ) : (
        <p className={styles.tabDoneNote}>The whole queue is clear.</p>
      )}
    </div>
  )
}

/** What a line of the team's list says when it isn't a decision that
 *  stands. */
const TEAM_DID: Record<
  Exclude<TeamDone['did'], 'decided'>,
  { icon: string; label: string }
> = {
  fixed: { icon: ICON.pencil, label: 'Changed' },
  deleted: { icon: ICON.trash, label: 'Deleted' },
  undone: { icon: ICON.undo, label: 'Taken off the site' },
}

const sentence = (text: string): string =>
  text.charAt(0).toUpperCase() + text.slice(1)

/** Beside a line of the team's list he has not checked yet. */
function NewDot() {
  return (
    <span className={styles.newDot} role="img" aria-label="New" title="New" />
  )
}

/** One decision in a list of them: the same shape as a row of the queue,
 *  plus what takes it back. */
function DoneRow({
  item,
  active,
  search = null,
  busy,
  error,
  onUndo,
  onReopen,
  onOpen,
  fable,
  faceOf,
  onLogoError,
  done = null,
  fresh = false,
  named = false,
}: {
  item: QueueItem
  /** Picked in the search results, or the last one opened. */
  active: boolean
  search?: SearchQuery | null
  busy: boolean
  error: string | null
  onUndo: ((item: QueueItem) => void) | null
  onReopen: ((item: QueueItem) => void) | null
  onOpen: () => void
  fable: FableMark | undefined
  faceOf: (item: QueueItem) => ListFace
  onLogoError: (item: QueueItem, shown: string | null) => void
  /** On the team's list: what they did (queue-team-done.ts). */
  done?: TeamDone | null
  /** On the team's list: not checked yet. */
  fresh?: boolean
  /** On the team's list, when more than one person is on it. */
  named?: boolean
}) {
  const me = useContext(MeContext)
  const mode = useContext(ModeContext)
  // A deleted item has nothing left to open or take back.
  const gone = done?.did === 'deleted'
  return (
    <div
      data-id={item.id}
      className={`${styles.doneRow} ${gone ? '' : styles.doneRowOpen} ${active ? styles.doneRowActive : ''} ${fable ? styles.rowFable : ''} ${fable === 'answering' ? styles.rowFableLive : ''}`}
      {...(gone
        ? {}
        : {
            role: 'button',
            tabIndex: 0,
            title: fable ? `${FABLE_MARK_TITLE[fable]}. Open it` : 'Open it',
          })}
      onClick={onOpen}
      onKeyDown={e => {
        if (e.key === 'Enter' && e.target === e.currentTarget) {
          e.preventDefault()
          onOpen()
        }
      }}
    >
      {faceOf(item).logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={styles.rowLogo}
          src={faceOf(item).logo ?? undefined}
          alt=""
          onError={() => onLogoError(item, faceOf(item).logo)}
        />
      ) : (
        <span className={`${styles.rowLogo} ${styles.rowLogoEmpty}`}>
          <Icon src={rowIcon(item)} />
        </span>
      )}
      <span className={styles.rowBody}>
        <span className={styles.rowTitle}>
          {fresh && <NewDot />}
          <Marked
            text={isRule(item) ? bareRuleTitle(item) : faceOf(item).name}
            search={search}
          />
        </span>
        <span className={styles.rowMeta}>
          {/* A rule: its rulebook, never "Teach" (every rule is one) or
              the page it was taught on (11 Dec 2026). */}
          {isRule(item) ? (
            ruleBookOf(item) && <span>{ruleBookOf(item)?.name}</span>
          ) : (
            <>
              {sourceWord(item) && <span>{sourceWord(item)}</span>}
              {item.page && <span>{pageLabel(item)}</span>}
            </>
          )}
          {done && done.did !== 'decided' ? (
            <span
              className={`${styles.withIcon} ${done.did === 'fixed' ? styles.yes : styles.no}`}
            >
              <Icon src={TEAM_DID[done.did].icon} size={12} />
              {done.did === 'fixed'
                ? sentence(changedWord(done.fields))
                : TEAM_DID[done.did].label}
            </span>
          ) : (
            <span className={`${styles.withIcon} ${doneTone(item)}`}>
              <Icon src={doneIcon(item)} size={12} />
              {doneLabel(item, me)}
            </span>
          )}
          {done?.did === 'decided' && done.fields.length > 0 && (
            <span>then {changedWord(done.fields)}</span>
          )}
          {item.rejectReason && <span>{item.rejectReason}</span>}
          {replyLabel(item, me) && <span>{replyLabel(item, me)}</span>}
          <span>{ago(done?.at ?? decidedAtOf(item))}</span>
          {done ? (
            named && <span>by {done.by}</span>
          ) : (
            <DecidedBy item={item} />
          )}
          {item.reopening && <ReopeningTag reopening={item.reopening} />}
        </span>
      </span>
      {/* The buttons act on their own, without opening the item. */}
      <span className={styles.doneActions} onClick={e => e.stopPropagation()}>
        {error && <span className={styles.error}>{error}</span>}
        {item.source === 'Discord' &&
          (item.status === 'Rejected'
            ? discordRejectText(item)
            : item.replyDraft) && (
            <>
              <CopyReply
                text={
                  (item.status === 'Rejected'
                    ? discordRejectText(item)
                    : item.replyDraft) ?? ''
                }
              />
              {item.sourceLink && <OpenOnDiscord href={item.sourceLink} />}
            </>
          )}
        {onReopen && !gone && takeBack(item) === 'reopen' ? (
          <button
            className={styles.ghost}
            disabled={busy}
            onClick={() => onReopen(item)}
            title="Bring it back: the listing is rebuilt if it was deleted (B)"
          >
            <Icon src={ICON.reopen} size={12} />
            {busy ? 'Reopening…' : 'Reopen'}
          </button>
        ) : (
          onUndo &&
          !gone &&
          modeFor(item, mode) !== 'view' &&
          takeBack(item) === 'undo' && (
            <button
              className={styles.ghost}
              disabled={busy}
              onClick={() => onUndo(item)}
            >
              <Icon src={ICON.undo} size={12} />
              {busy ? 'Undoing…' : 'Undo'}
            </button>
          )
        )}
      </span>
    </div>
  )
}

function DoneList({
  items,
  kind,
  activeId,
  search,
  busyFor,
  errorFor,
  onUndo,
  onReopen,
  onOpen,
  fable,
  faceOf,
  onLogoError,
}: {
  items: QueueItem[]
  /** The tab it was opened from: its section comes first. */
  kind: Kind
  /** The decision picked in the search results: marked and scrolled to. */
  activeId: string | null
  /** The search in the box: `items` are its matches only. */
  search: SearchQuery | null
  busyFor: (id: string) => boolean
  errorFor: (id: string) => string | null
  /** Null for a view-only session: decisions are shown, not undone. */
  onUndo: ((item: QueueItem) => void) | null
  /** Bring a declined addition back (null for a view-only session). */
  onReopen: ((item: QueueItem) => void) | null
  /** Open a decision: the item as it was decided. */
  onOpen: (id: string) => void
  /** The decisions Fable is answering on, or has answered since they were
   *  last open: they go first, under "Fable chats", with the list's teal
   *  bar (Bryce, 26 Nov 2026: "If something in here has a Fable chat
   *  active or unread, a bit like our normal system it should be
   *  separated out so I can see it"). Once read, back in their place. */
  fable: Record<string, FableMark>
  /** The name and picture each goes by now. */
  faceOf: (item: QueueItem) => ListFace
  onLogoError: (item: QueueItem, shown: string | null) => void
}) {
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!activeId) return
    listRef.current
      ?.querySelector<HTMLElement>(`[data-id="${activeId}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [activeId])
  const chats = items.filter(i => fable[i.id])
  const rest = items.filter(i => !fable[i.id])
  // Additions, Changes and Rules apart, the tab it was opened from first
  // (Bryce, 11 Dec 2026: "we should have a rules section in done today …
  // additions and changes should be split into their own sections as
  // well … maybe the done today should differ depending on where it's
  // clicked from"). Every decision of the day stays in reach.
  const groups = [
    ...KINDS.filter(k => k.key === kind),
    ...KINDS.filter(k => k.key !== kind),
  ]
    .map(k => ({
      key: k.key,
      label: k.label,
      items: rest.filter(i => kindOf(i) === k.key),
    }))
    .filter(g => g.items.length > 0)
  const row = (item: QueueItem) => (
    <DoneRow
      key={item.id}
      item={item}
      active={item.id === activeId}
      search={search}
      busy={busyFor(item.id)}
      error={errorFor(item.id)}
      onUndo={onUndo}
      onReopen={onReopen}
      onOpen={() => onOpen(item.id)}
      fable={fable[item.id]}
      faceOf={faceOf}
      onLogoError={onLogoError}
    />
  )
  return (
    <div className={styles.detailInner}>
      <h2 className={`${styles.title} ${styles.withIcon}`}>
        <span className={styles.yes}>
          <Icon src={ICON.done} />
        </span>
        Done today
      </h2>
      {search && (
        <p className={styles.note}>
          {items.length
            ? 'Only the decisions that match the search.'
            : 'Nothing done today matches the search.'}
        </p>
      )}
      <div className={styles.doneList} ref={listRef}>
        {chats.length > 0 && (
          <>
            <div className={styles.doneGroupHead}>
              <span className={styles.groupIcon}>
                <Icon src={ICON.stars} size={16} />
              </span>
              Fable chats
              <span className={styles.groupCount}>{chats.length}</span>
            </div>
            {chats.map(row)}
          </>
        )}
        {groups.map(g => (
          <Fragment key={g.key}>
            <div className={styles.doneGroupHead}>
              {g.label}
              <span className={styles.groupCount}>{g.items.length}</span>
            </div>
            {g.items.map(row)}
          </Fragment>
        ))}
      </div>
    </div>
  )
}

/** "Done by Rob", "Done by the team". */
function doneByTitle(name: string): string {
  return `Done by ${name === 'Team' ? 'the team' : name}`
}

/** What the team did without a check, newest first under its day, for the
 *  owner to look through afterwards (queue-team-done.ts). Opening one checks
 *  it off. */
function TeamDoneList({
  lines,
  name,
  logos,
  fresh,
  activeId,
  onAll,
  onOpen,
  busyFor,
  errorFor,
  onUndo,
  onReopen,
  fable,
  faceOf,
  onLogoError,
}: {
  lines: TeamLine[]
  name: string
  logos: Record<string, string>
  fresh: (line: TeamLine) => boolean
  activeId: string | null
  /** Mark all as checked; null when they all are. */
  onAll: (() => void) | null
  onOpen: (line: TeamLine) => void
  busyFor: (id: string) => boolean
  errorFor: (id: string) => string | null
  onUndo: (item: QueueItem) => void
  onReopen: (item: QueueItem) => void
  fable: Record<string, FableMark>
  faceOf: (item: QueueItem) => ListFace
  onLogoError: (item: QueueItem, shown: string | null) => void
}) {
  const listRef = useRef<HTMLDivElement>(null)
  // Back from one: the list is where he left it.
  useEffect(() => {
    if (!activeId) return
    listRef.current
      ?.querySelector<HTMLElement>(`[data-id="${activeId}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [activeId])
  const named = new Set(lines.map(l => l.by)).size > 1
  const days: { day: string; lines: TeamLine[] }[] = []
  for (const line of lines) {
    const day = dayHead(line.at)
    const last = days.at(-1)
    if (last?.day === day) last.lines.push(line)
    else days.push({ day, lines: [line] })
  }
  return (
    <div className={styles.detailInner}>
      <div className={styles.teamDoneHead}>
        <h2 className={`${styles.title} ${styles.withIcon}`}>
          <span className={styles.yes}>
            <Icon src={ICON.done} />
          </span>
          {doneByTitle(name)}
        </h2>
        {onAll && (
          <button className={styles.button} onClick={onAll}>
            <Icon src={ICON.check} size={12} />
            Mark all as checked
          </button>
        )}
      </div>
      <div className={styles.doneList} ref={listRef}>
        {days.map(d => (
          <Fragment key={d.day}>
            <div className={styles.doneGroupHead}>
              {d.day}
              <span className={styles.groupCount}>{d.lines.length}</span>
            </div>
            {d.lines.map(line =>
              'edit' in line ? (
                <TeamEditRow
                  key={line.key}
                  edit={line.edit}
                  logo={logos[line.edit.record] ?? null}
                  fresh={fresh(line)}
                  named={named}
                  onOpen={() => onOpen(line)}
                />
              ) : (
                <DoneRow
                  key={line.key}
                  item={line.item}
                  done={line.done}
                  fresh={fresh(line)}
                  named={named}
                  active={line.key === activeId}
                  busy={busyFor(line.key)}
                  error={errorFor(line.key)}
                  onUndo={onUndo}
                  onReopen={onReopen}
                  onOpen={() => onOpen(line)}
                  fable={fable[line.key]}
                  faceOf={faceOf}
                  onLogoError={onLogoError}
                />
              )
            )}
          </Fragment>
        ))}
      </div>
    </div>
  )
}

/** A listing they edited where the search found it, with no Queue item. */
function TeamEditRow({
  edit,
  logo,
  fresh,
  named,
  onOpen,
}: {
  edit: TeamEdit
  logo: string | null
  fresh: boolean
  named: boolean
  onOpen: () => void
}) {
  return (
    <div
      className={`${styles.doneRow} ${styles.doneRowOpen}`}
      role="button"
      tabIndex={0}
      title="Open it"
      onClick={onOpen}
      onKeyDown={e => {
        if (e.key === 'Enter') {
          e.preventDefault()
          onOpen()
        }
      }}
    >
      <SafeImg
        className={styles.rowLogo}
        src={logo}
        empty={
          <span className={`${styles.rowLogo} ${styles.rowLogoEmpty}`}>
            <Icon src={ICON.pencil} />
          </span>
        }
      />
      <span className={styles.rowBody}>
        <span className={styles.rowTitle}>
          {fresh && <NewDot />}
          {edit.name || 'A listing with no name'}
        </span>
        <span className={styles.rowMeta}>
          {edit.page && <span>{edit.page}</span>}
          <span className={`${styles.withIcon} ${styles.yes}`}>
            <Icon src={ICON.pencil} size={12} />
            {sentence(changedWord(edit.fields))}
          </span>
          <span>{ago(edit.at)}</span>
          {named && <span>by {edit.by}</span>}
        </span>
      </span>
    </div>
  )
}
