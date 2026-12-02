import type { Settings } from '@/lib/types';

// Admin-uploaded photos are pushed to Cloudflare R2 under their bare
// filename as the object key (see app/api/admin/upload/route.ts's
// PutObjectCommand) — the DB only ever stores that filename prefixed
// with 'assets/uploads/' so the path reads sensibly, which means the
// prefix has to come back off before it's a real R2 object key. These
// are served straight from R2's own public bucket URL — never through
// next/image's optimizer (see next.config.ts's images.unoptimized),
// which ran on Vercel and was the entire cost driver behind Vercel's
// "Image Optimization" billing line. Everything else — the bundled
// default stock photos under assets/pieces/*, the logo under
// assets/logo/* — is a static file in /public, already served by
// Next.js itself for free, and stays a plain relative path.
const R2_PUBLIC_BASE = 'https://pub-2afc878bd6a24bb7bc600cc6c1f0b2a3.r2.dev';
const UPLOADS_PREFIX = 'assets/uploads/';

export function imgSrc(path: string): string {
  if (!path) return '';
  const clean = path.replace(/^\/+/, '');
  return clean.startsWith(UPLOADS_PREFIX)
    ? `${R2_PUBLIC_BASE}/${clean.slice(UPLOADS_PREFIX.length)}`
    : `/${clean}`;
}

// Decorative stock photos used outside of any single piece/collection
// (hero backdrops, atelier steps) — these are the fallback defaults;
// an admin can replace any of them from /admin/media, which stores the
// override under the matching img_stock_NN settings key.
export const IMG: string[] = [
  'assets/pieces/01.jpg', 'assets/pieces/02.jpg', 'assets/pieces/03.jpg',
  'assets/pieces/04.jpg', 'assets/pieces/05.jpg', 'assets/pieces/06.jpg',
  'assets/pieces/07.jpg', 'assets/pieces/08.jpg', 'assets/pieces/09.jpg',
  'assets/pieces/10.jpg', 'assets/pieces/11.jpg'
];

export function stockImg(settings: Settings, i: number): string {
  return settings[stockImgKey(i)] || IMG[i];
}

export function stockImgKey(i: number): string {
  return `img_stock_${String(i + 1).padStart(2, '0')}`;
}

// Every settings key that holds a site image path — admin-editable from
// /admin/media, and readable by any visitor, so this list is shared by
// both the public and admin settings allowlists.
// The logo/wordmark are deliberately NOT here — the house mark is fixed
// and never editable through settings, even by an admin.
export const IMAGE_SETTINGS_KEYS = [
  ...IMG.map((_, i) => stockImgKey(i))
];
