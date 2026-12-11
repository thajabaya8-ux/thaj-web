import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SiteProvider } from '@/lib/siteContext';
import { getSiteData } from '@/lib/api';
import Curtain from '@/components/Curtain';
import Header from '@/components/Header';
import MobileMenu from '@/components/MobileMenu';
import Footer from '@/components/Footer';
import CartDrawer from '@/components/CartDrawer';
import SearchOverlay from '@/components/SearchOverlay';
import SocialFab from '@/components/SocialFab';
import Toast from '@/components/Toast';
import RouteEffects from '@/components/RouteEffects';

// title.template lets every route below just set title:'Shop' (etc.) and
// have it resolve to "Shop — THAJ" automatically, instead of repeating
// "— THAJ" in every route's own metadata.
export const metadata: Metadata = {
  title: { default: 'THAJ — Maison', template: '%s — THAJ' },
  description: 'THAJ — an abaya fashion house in Riyadh. Pieces catalogued and editioned, cut in Riyadh and finished by hand.'
};

// Most pages under this layout have no dynamic segment or cookie/header
// read, so Next would otherwise prerender them once at build time and
// serve that same snapshot until the next deploy — a piece added (or
// hidden) through the live admin panel wouldn't show up on the site
// until someone redeployed.
//
// force-dynamic (re-reading the DB on every single request, for every
// visitor) fixed that, but it was also the single biggest driver of
// Vercel's "Fast Origin Transfer" billing — getSiteData() below is the
// whole catalog (every piece, every colour, every collection), and
// force-dynamic meant that full payload went origin → edge again on
// every page view, from every visitor, with zero caching at all.
// getSiteData() is pure, unpersonalized DB data (no cookies, no
// per-user state — see lib/api.ts), so it's exactly what ISR exists
// for: revalidate re-reads the DB at most once per this many seconds
// and serves everyone else a cached copy from the edge in between,
// which is what actually gets billed less. An admin's change can take
// up to this long to show up — real stock is never stale, though: the
// order API (app/api/orders/route.ts) always re-checks and reserves
// against the live DB at order time, regardless of what this cache
// still shows.
export const revalidate = 30;

export default async function SiteLayout({ children }: { children: ReactNode }) {
  const { pieces, collections, settings } = await getSiteData();

  return (
    <SiteProvider
      initialPieces={pieces}
      initialCollections={collections}
      initialSettings={settings}
    >
      <RouteEffects />
      <Curtain />
      <Header />
      <MobileMenu />
      <main id="view">{children}</main>
      <Footer />
      <CartDrawer />
      <SearchOverlay />
      <SocialFab />
      <Toast />
    </SiteProvider>
  );
}
