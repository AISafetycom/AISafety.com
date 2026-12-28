/*
  Grants that funders on /funding have already made, from AISafety.fund's
  public data, and the search that finds the ones most like a project someone
  describes to the chatbot (its find_similar_grants tool).

  The data is AISafety.fund's own compact file, about 8,000 rows, read once a
  day by src/lib/data/past-grants.ts. It asks its readers not to work out who
  the people shown as "Individual #123" are: those labels are dropped here, and
  the chatbot is told never to name a person who got a grant.

  Pure module: no DOM, no next.
*/

export interface PastGrant {
  /** The AISafety.fund lists it belongs to: the funder's, and the program's
   *  when it names one. */
  lists: string[]
  /** What it was for, and which organization got it when that is public. */
  text: string
  /** In USD; null when AISafety.fund has only an estimate. */
  amount: number | null
  year: string
}

/** Which AISafety.fund lists hold each funder's grants, by the funder's
 *  Airtable record id. A list that is still empty there is named anyway, so
 *  its grants show up once AISafety.fund adds them. A funder that isn't here
 *  can still come out as a good fit, just with no past grants to name. */
export const GRANT_LISTS: Readonly<Record<string, readonly string[]>> = {
  recfh9GdUXGGrH038: ['manifund-sunlight-fund'],
  recuCwbbiYA20ujf7: ['far-ai-grantmaking'],
  recqNDsh7db83mXet: ['bluedot-media-grants'],
  recDu3i1y445KRj9w: ['bluedot-seed-grants'],
  recIKHnkdUj0EL90J: ['bluedot-career-transition-grants'],
  recwSJuaJ56O5EbI6: ['bluedot-rapid-grants'],
  // The Transformative AI Fund took over from the Long-Term Future Fund.
  recE2LOoRwkJphC9B: ['transformative-ai-fund', 'long-term-future-fund'],
  receNgpdmpBua9yHd: ['iliad'],
  // Coefficient Giving: Capacity-Building, Technical AI Safety, Tailwind.
  recyVsKgsXWCFI30j: ['cg-gcr', 'cg-ntai-capacity-building'],
  rec0SXnFiAo1AvHDY: ['cg-ntai', 'cg-ntai-technical-ai-safety-rfp'],
  recylKjMRlE4W2mQZ: ['cg-ntai-project-tailwind'],
  recxhIMwGXolzWkIt: ['sff-ispa-inspection-prize'],
  recC8UJWGF9CCt3Sc: ['mercor-ai-safety-fund'],
  recMf7cPhEJq0LZVK: ['ai-alignment-foundation'],
  recVPnPVJipbhf2dk: [
    'survival-and-flourishing-fund',
    'sff-speculation-grants',
  ],
  recp7fKbXOumUKejZ: ['paradigm-3'],
  recMjI8b5pKstyGHP: ['corrigibility-research-fund'],
  recPa13yvUanMzn1c: [
    'schmidt-sciences',
    'science-of-trustworthy-ai',
    'schmidt-multi-agent-safety-rfp',
  ],
  recV2KELuFcwxKcJq: ['ai2050'],
  recQnMYvXWDAPSeAn: ['middle-powers-rfp'],
  recEmtLtwswlHcoRX: ['leo-gao-microgrants'],
  reclvYudiaDaLRqp5: ['manifund'],
  rec48dbB5i9gnQAEW: ['foresight-institute-funding'],
  reciX5uMIAviNfwqg: ['grantmaking-ai'],
  recJNoVKr3Gu7r05V: ['advanced-research-invention-agency'],
  recvrirwYNEw1Rwy9: ['ai-safety-tactical-opportunities-fund'],
  recodMM7X19bDFNEg: ['ai-risk-mitigation-fund'],
  reclUiv5mMroA1kni: ['ea-infrastructure-fund'],
  receBQKAhEPUwFd7h: ['fli-digital-media-accelerator'],
  recBNYk9ZfVsVIliR: ['future-of-life-institute', 'fli-phd-fellowships'],
  rectcvlmlunb9J84N: ['longview-philanthropy'],
  rectEdBn67UA2aMtS: ['macroscopic-ventures'],
  recPOzET1fS2gQyf6: ['ai-forge'],
  recPVUBVHyMJiGWbW: ['tarbell-ai-reporting-grants'],
  recguxDRFMLc8WGdn: ['tarbell-institutional-grants'],
  recbwYgCHxkm1kLPL: ['astralis-foundation'],
  // The UK AI Security Institute runs the Alignment Project.
  recINoyOOOqkO7R0i: ['uk-aisi-challenge-fund', 'alignment-project'],
  rect5zmyCqlLsujk1: ['founders-pledge'],
  reckM3ExOCxw1TruI: ['halcyon-futures'],
  recSLgNvlJNqbcH1Q: ['openai-foundation'],
  recLhg7ZG3uvd2BcA: ['cooperative-ai-foundation'],
  recyXCSVhH1CsniNy: ['laidir-foundation'],
  recqwkkHMGCpjfdVO: ['center-on-long-term-risk'],
  recpYLACIlNHPXocJ: ['gtr-ai-safety-fund'],
  recNXIo6Ca6U9dYJp: ['saving-humanity-from-homo-sapiens'],
  rec70w26SResViKMF: ['astera-ai-safety'],
  rec00J4avO31xTWJA: ['nonlinear-ai-safety-advocacy-funding'],
  recErRJ37JfrlTQSd: ['the-navigation-fund'],
  recgJ8r2zWoOkmZbe: ['lightcone-commons'],
}

// --- Reading AISafety.fund's file -------------------------------------------

// Manifund's rows are single donations, often $20 each, to a project with a
// page there. Together they are what the project raised, which is the figure
// that compares with a grant.
const DONATION_LISTS = new Set(['manifund', 'manifund-sunlight-fund'])

/** Smaller ones say little about what a funder pays for: a Manifund project
 *  that hardly raised anything, or $50 of AI credits. */
const SMALLEST_USD = 1_000

// "[AI-safety share est. 20% of $25,000 (range…": the row's amount is the
// share, and the grant itself was the figure after "of".
const SHARE = /\s*\[AI-safety share est\. [\d.]+% of \$([\d,]+)/
// Rows that add up many grants ("All Seed Grants to date: about $1.5M…").
const SUMMED_UP = /^All .+ to date\b/

/** An unnamed person, on their own or beside others. */
const UNNAMED = /\bIndividual #\d+/

interface Row {
  amount: number
  date?: string
  purpose: string
  recipient?: string
  program?: string
  estimate?: boolean
}

function isRow(row: unknown): row is Row {
  const r = row as Record<string, unknown> | null
  return (
    typeof r === 'object' &&
    r !== null &&
    typeof r.amount === 'number' &&
    r.amount > 0 &&
    typeof r.purpose === 'string' &&
    r.purpose !== '' &&
    r.include !== false &&
    r.counted !== false &&
    !SUMMED_UP.test(r.purpose)
  )
}

/** What a grant was for, with the organization when it's public: "General
 *  support" says nothing without it. */
function grantText(row: Row): string {
  const purpose = row.purpose.split(' [')[0].trim()
  const recipient = (row.recipient ?? '').replace(/\s*\(via [^)]*\)/, '').trim()
  return recipient && !UNNAMED.test(recipient)
    ? `${purpose} (${recipient})`
    : purpose
}

/** AISafety.fund's grant lists as the grants the chatbot can use. Throws when
 *  the file no longer looks like one, so a change there is noticed. */
export function readGrants(data: unknown): PastGrant[] {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new Error("AISafety.fund's grant file isn't a set of lists")
  }
  const grants: PastGrant[] = []
  const raised = new Map<string, PastGrant>()
  for (const [key, list] of Object.entries(data)) {
    // A long list is split by year: "manifund@2025".
    const id = key.split('@')[0]
    const rows = (list as { grants?: unknown } | null)?.grants
    if (!Array.isArray(rows)) {
      throw new Error(`AISafety.fund's list "${key}" has no grants`)
    }
    for (const row of rows) {
      if (!isRow(row)) continue
      const share = SHARE.exec(row.purpose)
      const amount = share
        ? Number(share[1].replaceAll(',', ''))
        : row.estimate
          ? null
          : row.amount
      const grant: PastGrant = {
        lists: row.program && row.program !== id ? [id, row.program] : [id],
        text: grantText(row),
        amount,
        year: (row.date ?? '').slice(0, 4),
      }
      if (!DONATION_LISTS.has(id)) {
        grants.push(grant)
        continue
      }
      const project = `${id} ${row.purpose}`
      const sofar = raised.get(project)
      if (!sofar) {
        raised.set(project, grant)
      } else {
        sofar.amount = (sofar.amount ?? 0) + (grant.amount ?? 0)
        if (grant.year > sofar.year) sofar.year = grant.year
      }
    }
  }
  const kept = [...grants, ...raised.values()].filter(
    g => g.amount === null || g.amount >= SMALLEST_USD
  )
  if (kept.length === 0) {
    throw new Error("AISafety.fund's grant file has no grants in it")
  }
  return kept
}

// --- Finding similar grants -------------------------------------------------

const COMMON_WORDS = new Set(
  'a about ai also an and are as at be been but by can do for from general get had has have how i if in into is it its of on or our out over so some support than that the their them they this those to up us was we were what when which who will with work would you your year month project grant fund funding'.split(
    ' '
  )
)

/** The words worth comparing, cut back to a rough stem, so "workshops" finds
 *  "workshop" and "policymakers" finds "policymaking". */
export function searchWords(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? [])
    .filter(w => w.length > 1 && !COMMON_WORDS.has(w))
    .map(w =>
      w.length > 4
        ? w.replace(/(ings?|ers?|ed|es|s|ability|able|ation)$/, '')
        : w
    )
    .filter(w => !COMMON_WORDS.has(w))
}

/** Usual BM25 settings: how fast repeats stop counting, and how much a long
 *  text is marked down. */
const REPEATS = 1.2
const LENGTH = 0.75

export type FindGrants = (
  text: string,
  lists: readonly string[],
  most: number
) => PastGrant[]

/** Gets the grants ready to search. The function it returns gives the grants
 *  on the named lists that share the most, and the rarest, words with a text
 *  (BM25), best first. */
export function grantFinder(grants: PastGrant[]): FindGrants {
  const words = grants.map(g => searchWords(g.text))
  const average = words.reduce((n, w) => n + w.length, 0) / words.length
  const holders = new Map<string, number>()
  for (const w of words) {
    for (const word of new Set(w)) {
      holders.set(word, (holders.get(word) ?? 0) + 1)
    }
  }
  const byList = new Map<string, number[]>()
  grants.forEach((g, i) => {
    for (const list of g.lists) {
      byList.set(list, [...(byList.get(list) ?? []), i])
    }
  })

  return (text, lists, most) => {
    const asked = new Set(searchWords(text))
    const scored = new Map<number, number>()
    for (const i of lists.flatMap(list => byList.get(list) ?? [])) {
      let score = 0
      for (const word of asked) {
        const times = words[i].filter(w => w === word).length
        if (times === 0) continue
        const held = holders.get(word) ?? 0
        const rarity = Math.log(1 + (grants.length - held + 0.5) / (held + 0.5))
        score +=
          (rarity * times * (REPEATS + 1)) /
          (times +
            REPEATS * (1 - LENGTH + (LENGTH * words[i].length) / average))
      }
      if (score > 0) scored.set(i, score)
    }
    return [...scored]
      .sort(([a, x], [b, y]) => y - x || a - b)
      .slice(0, most)
      .map(([i]) => grants[i])
  }
}
