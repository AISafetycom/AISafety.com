import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // How long one page may take to build, in seconds (Next's default is 60).
  // When Airtable answers 429 it wants 30 seconds of quiet, and the build's
  // fetch waits 30 to 60 seconds before asking again (BUILD_RETRY in
  // src/lib/data/airtable.ts). At 60 seconds Next gave up on the page in the
  // middle of that wait and started it over, which sent a fresh burst of
  // requests and tripped the limit again: three rounds of that failed the
  // production build on 17 Nov 2026. Five minutes covers the first three
  // waits, so a rate-limited page sits the cool-off out and then finishes.
  staticPageGenerationTimeout: 300,
  env: {
    // Timestamp when this build started. Used by /api/check-rebuild to decide
    // whether Airtable has been edited since the last deploy.
    BUILD_TIME: new Date().toISOString(),
  },
  async redirects() {
    return [
      // Old domains that used to sit on a separate shared-hosting account, which only redirected them
      // (closed 29 Nov 2026 so it can't be broken into). They now point at this Vercel project, and
      // every page on them lands where the old redirect sent it. The first match wins, so map. comes
      // before the bare domain.
      ...[
        { host: 'map\\.aisafety\\.world', to: '/map' },
        { host: '(www\\.)?aisafety\\.world', to: '/map' },
        { host: '(www\\.)?aisafety\\.careers', to: '/jobs' },
        { host: '(www\\.)?aisafety\\.training', to: '/training' },
      ].map(({ host, to }) => ({
        source: '/:path*',
        has: [{ type: 'host' as const, value: host }],
        destination: `https://aisafety.com${to}`,
        permanent: true,
      })),
      // Vercel's edge routing serves the homepage under its internal alias
      // /index (Next itself 404s it — try `next start`). Left reachable it's
      // a duplicate page for search engines and lets a public request
      // repopulate the homepage ISR cache under the alias. Internal
      // revalidations invoke the function directly and never pass through
      // redirects, so this only affects public requests.
      { source: '/index', destination: '/', permanent: true },
      {
        source: '/founder-toolkit',
        destination: '/founders',
        permanent: true,
      },
      // The page with every newsletter is /newsletter (each newsletter's own
      // page sits under it, /newsletter/events); the plural is an easy guess.
      {
        source: '/newsletters/:path*',
        destination: '/newsletter/:path*',
        permanent: true,
      },
      // Admin routes renamed: /admin/assistant -> /admin/chatbot.
      {
        source: '/admin/assistant',
        destination: '/admin/chatbot/playground',
        permanent: false,
      },
      {
        source: '/admin/assistant/conversations',
        destination: '/admin/chatbot/log',
        permanent: false,
      },
      // Migrated from Webflow redirects (exported 6 April 2026).
      // Redirects whose destination doesn't exist on the new site
      // were skipped: /ai-safety-reading-guide, /landscape-map/suggest,
      // /jobs-old, /reading-guide.
      // Chains through /stay-informed were collapsed to /media-channels.
      { source: '/donating', destination: '/donation-guide', permanent: true },
      { source: '/database', destination: '/communities', permanent: true },
      // The split page: /events-and-training's traffic goes to /training
      // (Bryce's call, 27 Jul 2026).
      {
        source: '/events-and-training',
        destination: '/training',
        permanent: true,
      },
      { source: '/talk-to-a-human', destination: '/advisors', permanent: true },
      { source: '/landscape-map', destination: '/map', permanent: true },
      { source: '/landscape-map-2025', destination: '/map', permanent: true },
      { source: '/reading-group', destination: '/', permanent: true },
      { source: '/courses', destination: '/self-study', permanent: true },
      { source: '/funders', destination: '/funding', permanent: true },
      {
        source: '/stay-informed',
        destination: '/media-channels',
        permanent: true,
      },
      {
        source: '/learn-and-stay-informed',
        destination: '/media-channels',
        permanent: true,
      },
      // /projects (Volunteer projects) was retired on 19 October 2026: few of
      // the people it sent to listing contacts went on to help. Temporary on
      // purpose, because a rebuilt projects page is on the way and should be
      // able to take the address back without browsers remembering /about.
      // The page's code is still in src/app/projects for that rebuild.
      // /volunteer-projects was its Webflow-era alias.
      { source: '/projects', destination: '/about', permanent: false },
      {
        source: '/volunteer-projects',
        destination: '/about',
        permanent: false,
      },
      // /media used to redirect to /media-channels (a Webflow-era alias). It
      // is the press and media page since September 2026; /press is its
      // alias. Browsers that cached the old permanent redirect keep following
      // it until that cache expires.
      { source: '/press', destination: '/media', permanent: true },
      // /donate is the short address for giving to AISafety.com itself (the
      // footer's Donate link goes to the same Every.org page). Temporary on
      // purpose: if the site ever gets its own support page, the address can
      // move there without browsers remembering the old target. Not to be
      // confused with /donating, which is the guide to funding AI safety
      // organizations.
      {
        source: '/donate',
        destination:
          'https://www.every.org/aisafetycom?donateTo=aisafetycom#/donate/card',
        permanent: false,
      },
    ]
  },
  async rewrites() {
    return [
      // The pictures in the newsletters (icons, logos, the glow), at a short
      // address: Gmail cuts an email off at about 102 KB, and the store's own
      // address repeated 150 times is 7 KB of it. Pictures only, so nothing
      // else in the store is served from this domain. The /n/ address must
      // NEVER go or change: every email sent since January 2027 needs it to
      // show its pictures (render.py `SHORT_PICTURES` in the newsletter
      // builder). If the store ever moves, copy every picture to the new place
      // first, then change the destination here.
      {
        source: '/n/:path(.+\\.(?:png|jpg))',
        destination:
          'https://vfnmdozpctvdobh7.public.blob.vercel-storage.com/newsletter/:path',
      },
    ]
  },
  async headers() {
    return [
      // An org's private page (/stats/<token>): its address never goes out
      // in a Referer, not even on the logo requests that start before the
      // page's own meta tag is read, and it's never indexed, its 404s
      // included.
      {
        source: '/stats/:path*',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
    ]
  },
}

export default nextConfig
