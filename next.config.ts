import type { NextConfig } from 'next';

const IS_PROD = process.env.NODE_ENV === 'production';

// Applies to every response this app sends, including every app/api/*
// route handler — there's no separate backend process with its own
// header config anymore, everything is this one Next.js app.
// 'unsafe-inline' on script-src is required for Next's own hydration data
// scripts (self.__next_f.push(...)); unlike the old vanilla-JS site, this
// app has no onclick="" attributes (React uses event delegation), so no
// script-src-attr override is needed. Inline style="" attributes from
// React's style={{}} props need the equivalent allowance on style-src.
// 'unsafe-eval' is added in development only — React's dev build uses eval()
// for debugging features (e.g. reconstructing stack traces); it never does
// in production, so the production CSP stays free of it.
//
// connect.facebook.net (script-src) and www.facebook.com (connect-src,
// img-src) are the Meta Pixel's own script host and event-beacon target —
// components/MetaPixel.tsx loads fbevents.js from the former and it posts
// every tracked event to the latter. Without both, the browser silently
// blocks the pixel outright (a CSP violation, not a network error), which
// is exactly the "pixel isn't receiving events" Meta reports, and it also
// means the _fbp/_fbc cookies fbevents.js sets never exist — the same
// cookies app/api/orders/route.ts reads for Conversions API match quality
// (see lib/metaCapi.ts), so ad-click attribution was silently broken too.
//
// googletagmanager.com (script-src, connect-src) is GTM's own loader
// (gtm.js, in app/layout.tsx) and where it reports back to; the
// google-analytics.com/analytics.google.com hosts cover GA4, which is the
// tag almost every GTM container ships with by default. frame-src covers
// the <noscript> fallback iframe GTM's own install snippet requires
// (ns.html) for visitors with JS disabled. Same failure mode as the Meta
// Pixel above if any of these are missing: a silent CSP block, not an
// error GTM's own debug view would explain.
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://connect.facebook.net https://www.googletagmanager.com${IS_PROD ? '' : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  // pub-....r2.dev is the public Cloudflare R2 bucket every admin-uploaded
  // photo is served from directly (see lib/img.ts's imgSrc()) — without
  // it here the browser's own CSP blocks every product/collection photo
  // outright, the same silent-block failure mode as the Meta Pixel note
  // above.
  "img-src 'self' data: https://pub-2afc878bd6a24bb7bc600cc6c1f0b2a3.r2.dev https://www.facebook.com https://www.googletagmanager.com https://www.google-analytics.com",
  "font-src 'self'",
  "connect-src 'self' https://www.facebook.com https://www.googletagmanager.com https://www.google-analytics.com https://analytics.google.com",
  "frame-src https://www.googletagmanager.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ');

const nextConfig: NextConfig = {
  poweredByHeader: false, // don't advertise "X-Powered-By: Next.js" to every visitor
  // Every photo this site shows is already served directly from Cloudflare
  // R2 (see lib/img.ts's imgSrc()) — running them through Vercel's own
  // image optimizer on top of that would both re-introduce the exact
  // "Image Optimization Transformation / Cache Writes" billing this change
  // exists to eliminate, and buy nothing, since R2 is the origin either way.
  images: { unoptimized: true },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'Content-Security-Policy', value: CSP },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ...(IS_PROD ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }] : [])
      ]
    }];
  }
};

export default nextConfig;
