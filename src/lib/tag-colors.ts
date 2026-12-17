/** The colors a <Tag> comes in, and the text color class behind each. The type
 *  colors (event-types.ts, training-types.ts) pick from these names. */
export const TAG_COLOR_CLASS = {
  orange: 'color-orange-300',
  pink: 'color-pink-300',
  green: 'color-green-300',
  blue: 'color-blue-300',
  cornflower: 'color-cornflower-300',
  purple: 'color-purple-300',
  yellow: 'color-yellow-300',
  teal: 'color-teal-400',
  grey: 'color-teal-grey-300',
  white: 'color-white',
  clear: 'color-teal-grey-300',
  opaque: 'color-teal-900',
} as const

export type TagColor = keyof typeof TAG_COLOR_CLASS

export const TAG_COLORS = Object.keys(TAG_COLOR_CLASS) as TagColor[]
