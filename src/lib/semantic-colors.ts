/* Which color does which job: the "Which color for what" table in
   docs/css-guidelines.md, as the /design-system page shows it. The guide is
   the source; semantic-colors.test.ts fails when the two differ. */

export interface SemanticColor {
  job: string
  /** Variable names without the dashes. Each has a .color-* class. */
  colors: readonly string[]
  /** The two colors fade into each other. */
  gradient?: 'default' | 'alt'
  /** How much of the color shows, in percent; the rest is see-through. */
  opacity?: 30
}

export const SEMANTIC_COLORS: readonly {
  group: string
  jobs: readonly SemanticColor[]
}[] = [
  {
    group: 'Text',
    jobs: [
      { job: 'Default: headings, body text, input text', colors: ['white'] },
      { job: 'Secondary text', colors: ['teal-grey-300'] },
      { job: 'Text highlights', colors: ['teal-300'] },
      {
        job: 'Links outside buttons',
        colors: ['teal-300', 'white', 'teal-grey-300'],
      },
      { job: 'Error text', colors: ['red-300'] },
      { job: 'Success text', colors: ['green-300'] },
      { job: 'Inverse', colors: ['teal-900'] },
    ],
  },
  {
    group: 'Backgrounds',
    jobs: [
      { job: 'Page background', colors: ['teal-900'] },
      { job: 'Solid surface default', colors: ['teal-850'] },
      { job: 'Solid surface light', colors: ['white'] },
      {
        job: 'Gradient surface default',
        colors: ['teal-800', 'teal-850'],
        gradient: 'default',
      },
      {
        job: 'Gradient surface alt',
        colors: ['teal-400', 'teal-500'],
        gradient: 'alt',
      },
    ],
  },
  {
    group: 'Lines',
    jobs: [
      { job: 'Border default and dividers default', colors: ['teal-800'] },
      {
        job: 'Border alt and dividers alt',
        colors: ['teal-300'],
        opacity: 30,
      },
      { job: 'Highlight', colors: ['teal-300'] },
    ],
  },
  {
    group: 'Accents',
    jobs: [
      {
        job: 'Tags',
        colors: [
          'orange-300',
          'pink-300',
          'green-300',
          'blue-300',
          'cornflower-300',
          'purple-300',
          'yellow-300',
        ],
      },
    ],
  },
]
