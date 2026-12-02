/* One-time (but safely re-runnable) admin action: converts every
   already-uploaded photo that isn't WebP yet — pieces (main image,
   gallery, trousers photo, every colour's own images), collections,
   customer review photos, marquee banner images, and any admin-
   overridden stock/media photo — and repoints every DB reference at
   the new file. Triggered from /admin/media's "Convert all images to
   WebP" button.

   Deliberately non-destructive: the old R2 object is left in place,
   just unreferenced, rather than deleted — if anything about a
   converted photo looks wrong afterward, the original is still there
   to recover from by hand. Safe to run more than once: a path already
   ending in .webp is left alone, so a partial run (timeout, a single
   failed conversion) just picks up the remaining ones next time. */
export const runtime = 'nodejs';
export const maxDuration = 60;

import crypto from 'crypto';
import { GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { requireAdmin } from '@/lib/adminAuth';
import { r2, R2_BUCKET } from '@/lib/r2';
import { toWebp } from '@/lib/webp';
import { normalizePieceColors } from '@/lib/serverMappers';

const UPLOADS_PREFIX = 'assets/uploads/';
const CONCURRENCY = 4;

function isUploadPath(p: unknown): p is string {
  return typeof p === 'string' && p.startsWith(UPLOADS_PREFIX) && !p.endsWith('.webp');
}

function parseStrArray(v: unknown): string[] {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') { try { return JSON.parse(v || '[]'); } catch { return []; } }
  return [];
}

// Bounded-concurrency map — a catalog's worth of images converted a
// handful at a time, not all at once (R2 rate limits, Vercel's own
// function timeout) and not fully sequential either (every image would
// otherwise wait on every other image's round trip).
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      results[idx] = await fn(items[idx]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

export async function POST() {
  const session = await requireAdmin();
  if (session instanceof NextResponse) return session;

  const pieces = await sql`SELECT id, image, images, pants_image, colors FROM pieces`;
  const collections = await sql`SELECT key, image FROM collections`;
  const reviewPhotos = await sql`SELECT id, image FROM review_photos`;
  const marqueeItems = await sql`SELECT id, image FROM marquee_items WHERE kind = 'image'`;
  const settingsRows = await sql`SELECT key, value FROM settings WHERE key LIKE 'img_stock_%'`;

  // 1. Every distinct non-WebP upload path referenced anywhere.
  const paths = new Set<string>();
  for (const p of pieces) {
    if (isUploadPath(p.image)) paths.add(p.image);
    if (isUploadPath(p.pants_image)) paths.add(p.pants_image);
    for (const img of parseStrArray(p.images)) if (isUploadPath(img)) paths.add(img);
    for (const c of normalizePieceColors(p.colors)) for (const img of c.images) if (isUploadPath(img)) paths.add(img);
  }
  for (const c of collections) if (isUploadPath(c.image)) paths.add(c.image);
  for (const r of reviewPhotos) if (isUploadPath(r.image)) paths.add(r.image);
  for (const m of marqueeItems) if (isUploadPath(m.image)) paths.add(m.image);
  for (const s of settingsRows) if (isUploadPath(s.value)) paths.add(s.value);

  // 2. Convert each one, a few at a time. Old object is left alone.
  const renamed = new Map<string, string>();
  const failed: string[] = [];
  await mapLimit(Array.from(paths), CONCURRENCY, async (oldPath) => {
    const oldKey = oldPath.slice(UPLOADS_PREFIX.length);
    try {
      const obj = await r2.send(new GetObjectCommand({ Bucket: R2_BUCKET, Key: oldKey }));
      const bytes = await obj.Body!.transformToByteArray();
      const webpBuf = await toWebp(Buffer.from(bytes));
      const newKey = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.webp`;
      await r2.send(new PutObjectCommand({ Bucket: R2_BUCKET, Key: newKey, Body: webpBuf, ContentType: 'image/webp' }));
      renamed.set(oldPath, `${UPLOADS_PREFIX}${newKey}`);
    } catch {
      failed.push(oldPath);
    }
  });

  if (!renamed.size) {
    return NextResponse.json({ converted: 0, failed: failed.length, updatedRows: 0 });
  }

  // 3. Repoint every reference that touched a converted path.
  let updatedRows = 0;
  for (const p of pieces) {
    let changed = false;
    const image = renamed.get(p.image) ?? p.image;
    const pantsImage = renamed.get(p.pants_image) ?? p.pants_image;
    if (image !== p.image || pantsImage !== p.pants_image) changed = true;
    const images = parseStrArray(p.images).map((img) => {
      const next = renamed.get(img);
      if (next) changed = true;
      return next ?? img;
    });
    const colors = normalizePieceColors(p.colors).map((c) => ({
      ...c,
      images: c.images.map((img) => {
        const next = renamed.get(img);
        if (next) changed = true;
        return next ?? img;
      })
    }));
    if (changed) {
      await sql`UPDATE pieces SET image = ${image}, pants_image = ${pantsImage}, images = ${JSON.stringify(images)}, colors = ${JSON.stringify(colors)} WHERE id = ${p.id}`;
      updatedRows++;
    }
  }
  for (const c of collections) {
    const next = renamed.get(c.image);
    if (next) { await sql`UPDATE collections SET image = ${next} WHERE key = ${c.key}`; updatedRows++; }
  }
  for (const r of reviewPhotos) {
    const next = renamed.get(r.image);
    if (next) { await sql`UPDATE review_photos SET image = ${next} WHERE id = ${r.id}`; updatedRows++; }
  }
  for (const m of marqueeItems) {
    const next = renamed.get(m.image);
    if (next) { await sql`UPDATE marquee_items SET image = ${next} WHERE id = ${m.id}`; updatedRows++; }
  }
  for (const s of settingsRows) {
    const next = renamed.get(s.value);
    if (next) { await sql`UPDATE settings SET value = ${next} WHERE key = ${s.key}`; updatedRows++; }
  }

  return NextResponse.json({ converted: renamed.size, failed: failed.length, updatedRows });
}
