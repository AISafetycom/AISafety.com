// Refreshes src/lib/analytics/data-center-ranges.json: the IPv4 addresses of
// Google Cloud's and Amazon's rented servers, from the lists the two publish.
// robots.ts uses them as one half of its proof that a visitor is a robot.
//
//   node scripts/update-data-center-ranges.mjs
//
// Running it is optional. A range missing from the file only means a robot is
// counted as a visitor, never the other way round.
import { writeFileSync } from 'node:fs'

const get = async url => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url} answered ${res.status}`)
  return res.json()
}

const [google, amazon] = await Promise.all([
  get('https://www.gstatic.com/ipranges/cloud.json'),
  get('https://ip-ranges.amazonaws.com/ip-ranges.json'),
])
const cidrs = [
  ...google.prefixes.flatMap(p => p.ipv4Prefix ?? []),
  ...amazon.prefixes.filter(p => p.service === 'EC2').map(p => p.ip_prefix),
]
if (cidrs.length < 1000)
  throw new Error(`Only ${cidrs.length} ranges: a list has changed shape`)

const ranges = cidrs
  .map(cidr => {
    const [ip, bits] = cidr.split('/')
    const start = ip.split('.').reduce((n, part) => n * 256 + Number(part), 0)
    return [start, start + 2 ** (32 - Number(bits)) - 1]
  })
  .sort((a, b) => a[0] - b[0])
const merged = []
for (const [start, end] of ranges) {
  const last = merged[merged.length - 1]
  if (last && start <= last[1] + 1) last[1] = Math.max(last[1], end)
  else merged.push([start, end])
}

writeFileSync(
  new URL('../src/lib/analytics/data-center-ranges.json', import.meta.url),
  `[\n${merged.map(r => `  [${r.join(', ')}]`).join(',\n')}\n]\n`
)
console.log(`${merged.length} ranges written`)
