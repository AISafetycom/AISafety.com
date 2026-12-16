import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import Script from 'next/script'
import { Suspense } from 'react'
import './globals.css'
import CardClicks from '@/components/CardClicks'
import ChangeListingLoader from '@/components/ChangeListingLoader'
import LayoutShell from '@/components/LayoutShell'
import { callBannerScript } from '@/lib/call-banner'
import MatomoRouteTracker from '@/components/MatomoRouteTracker'
import PreviewBanner from '@/components/PreviewBanner'
import ScrollToHash from '@/components/ScrollToHash'
import SelectionMenu from '@/components/SelectionMenu'
import FeedbackPopover from '@/components/FeedbackPopover'
import SessionRecorder from '@/components/SessionRecorder'
import IosZoomLimit from '@/components/IosZoomLimit'
import { fetchAllCounts } from '@/lib/data/counts'
import { LIVE_SITE_HOSTS } from '@/lib/live-site'
import { isPreviewRequest } from '@/lib/preview'

const inter = Inter({
  subsets: ['latin'],
  weight: ['100', '200', '300', '400', '500', '600', '700', '800', '900'],
  variable: '--font-inter',
})

export const viewport: Viewport = {
  colorScheme: 'dark',
}

export const metadata: Metadata = {
  metadataBase: new URL('https://aisafety.com'),
  title: 'AISafety.com',
  description:
    'The hub for AI existential safety, providing resources to help you learn about and help mitigate the risks from advanced AI.',
  icons: {
    icon: '/images/favicon.png',
    apple: '/images/webclip.png',
  },
  openGraph: {
    siteName: 'AISafety.com',
    type: 'website',
    images: [{ url: '/images/link-preview.jpg' }],
  },
  // Card type only: title, description and image fall back to each page's
  // own (its metadata, or its opengraph-image.tsx), so X shows the page
  // rather than the homepage blurb.
  twitter: {
    card: 'summary_large_image',
  },
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const counts = await fetchAllCounts()
  const preview = await isPreviewRequest()

  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${inter.variable} antialiased`}>
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(performance.getEntriesByType('navigation')[0]?.type==='reload')document.documentElement.classList.add('is-reload')}catch(e){}`,
          }}
        />
        {/* Shows the callcongress.ai bar before the page is first drawn, so
            nothing moves when it appears (src/lib/call-banner.ts). */}
        <script dangerouslySetInnerHTML={{ __html: callBannerScript() }} />
        <Script id="matomo" strategy="afterInteractive">
          {`
            // Only the live site loads Matomo (LIVE_SITE_HOSTS in
            // src/lib/live-site.ts): dev servers and Vercel previews never
            // fetch the script or send a hit. Without window._paq, the route
            // tracker and the click events in src/lib/analytics.ts skip
            // Matomo too.
            if (${JSON.stringify(LIVE_SITE_HOSTS)}.indexOf(location.hostname) !== -1) {
              var _paq = window._paq = window._paq || [];
              _paq.push(["disableCookies"]);
              // 'aisafety_no_track' mirrors OPTOUT_KEY in src/lib/analytics.ts —
              // browsers opted out via the privacy page (or admin) send Matomo
              // nothing, matching the first-party analytics behavior.
              var noTrack = false;
              try { noTrack = !!localStorage.getItem('aisafety_no_track'); } catch (e) {}
              if (!noTrack) {
                // An org's private page (/stats/<token>) goes in as '/stats',
                // never its token (trackedPath in src/lib/analytics.ts).
                if (location.pathname.indexOf('/stats/') === 0)
                  _paq.push(['setCustomUrl', location.origin + '/stats']);
                // The same for a candidate's work test (/work-test/<token>).
                if (location.pathname.indexOf('/work-test/') === 0)
                  _paq.push(['setCustomUrl', location.origin + '/work-test']);
                // The newsletters page opened from an issue's "Manage
                // subscriptions" link carries the reader's key in its
                // #fragment (src/lib/newsletter-manage-link.ts): never send it.
                if (location.pathname === '/newsletter')
                  _paq.push(['setCustomUrl', location.origin + '/newsletter']);
                _paq.push(['trackPageView']);
                _paq.push(['enableLinkTracking']);
              }
              (function() {
                var u="https://aisafety.matomo.cloud/";
                _paq.push(['setTrackerUrl', u+'matomo.php']);
                _paq.push(['setSiteId', '1']);
                var d=document, g=d.createElement('script'), s=d.getElementsByTagName('script')[0];
                g.async=true; g.src='https://cdn.matomo.cloud/aisafety.matomo.cloud/matomo.js'; s.parentNode.insertBefore(g,s);
              })();
            }
          `}
        </Script>
        <Suspense fallback={null}>
          <MatomoRouteTracker />
        </Suspense>
        <SessionRecorder />
        <IosZoomLimit />
        <LayoutShell counts={counts} preview={preview}>
          <ScrollToHash />
          <CardClicks />
          <SelectionMenu />
          <FeedbackPopover />
          <ChangeListingLoader />
          {children}
        </LayoutShell>
        <PreviewBanner />
      </body>
    </html>
  )
}
