import type { TagColor } from './tag-colors'

export const EVENT_TYPES = [
  'Competition',
  'Conference',
  'Hackathon',
  'Meetup',
  'Protest',
  'Talk',
  'Workshop',
  'Other',
] as const

export type EventType = (typeof EVENT_TYPES)[number]

const EVENT_TYPE_COLOR: Record<string, TagColor> = {
  Conference: 'orange',
  Talk: 'pink',
  Workshop: 'green',
  Meetup: 'blue',
  Hackathon: 'purple',
  Competition: 'yellow',
  Protest: 'cornflower',
  Other: 'grey',
}

export function eventTypeColor(type: string): TagColor {
  return EVENT_TYPE_COLOR[type] ?? 'teal'
}
