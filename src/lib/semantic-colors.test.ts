import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SEMANTIC_COLORS } from './semantic-colors'

const guide = readFileSync(
  join(process.cwd(), 'docs/css-guidelines.md'),
  'utf8'
)
const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8')

/** The guide's table, a line per job: "Text | Error text | --red-300". */
function guideRows() {
  const section = guide
    .split('#### Which color for what')[1]
    .split('\n### ')[0]
    .split('\n')
    .filter(line => line.startsWith('|'))
    .slice(2) // the header and the line under it
  const rows: string[] = []
  let group = ''
  for (const line of section) {
    const [job, use] = line.split('|').slice(1, 3)
    const heading = job.match(/\*\*(.+)\*\*/)
    if (heading) group = heading[1]
    else {
      const colors = use.match(/--[a-z]+(?:-[a-z]+)*(?:-\d+)?/g) ?? []
      const opacity = use.match(/(\d+)%/)?.[1]
      rows.push(row(group, job.trim(), colors, opacity))
    }
  }
  return rows
}

function row(
  group: string,
  job: string,
  colors: readonly string[],
  opacity?: string | number
) {
  return [group, job, colors.join(' '), opacity && `${opacity}%`]
    .filter(Boolean)
    .join(' | ')
}

describe('SEMANTIC_COLORS', () => {
  it('says the same as the table in the guide', () => {
    const page = SEMANTIC_COLORS.flatMap(({ group, jobs }) =>
      jobs.map(j =>
        row(
          group,
          j.job,
          j.colors.map(c => `--${c}`),
          j.opacity
        )
      )
    )
    expect(page).toEqual(guideRows())
  })

  it('uses only colors with a text class in globals.css', () => {
    const colors = SEMANTIC_COLORS.flatMap(g => g.jobs.flatMap(j => j.colors))
    const missing = colors.filter(c => !css.includes(`\n.color-${c} {`))
    expect(missing).toEqual([])
  })
})
