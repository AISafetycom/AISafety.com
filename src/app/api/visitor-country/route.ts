import { NextRequest } from 'next/server'

export const dynamic = 'force-dynamic'

// The visitor's country, for things on the page that only make sense in one
// country (the callcongress.ai banner in src/components/CallBanner.tsx). The
// pages themselves are prerendered, so they can't know who is looking; the
// browser asks here instead. Vercel's edge fills x-vercel-ip-country from the
// visitor's IP, so this needs no lookup service and stores nothing. On
// localhost there is no such header and the answer is null.
export function GET(req: NextRequest) {
  const country = req.headers.get('x-vercel-ip-country')
  return Response.json(
    { country: country ? country.toUpperCase() : null },
    // Per visitor: never let a CDN or shared cache hand one visitor's
    // country to another.
    { headers: { 'Cache-Control': 'private, no-store' } }
  )
}
