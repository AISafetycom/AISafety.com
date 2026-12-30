import { NextResponse, type NextRequest } from 'next/server'
import { loadPlaces, searchPlaces } from '@/lib/places/search'

/** GET /api/places?q=wells: up to eight places whose name matches, for the
 *  city box on /communities. */
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get('q') ?? '').slice(0, 100)
  try {
    return NextResponse.json(searchPlaces(await loadPlaces(), q), {
      headers: { 'Cache-Control': 'public, max-age=86400, s-maxage=86400' },
    })
  } catch (err) {
    console.error('[places] the list did not load', err)
    return NextResponse.json({ error: 'Places unavailable' }, { status: 500 })
  }
}
