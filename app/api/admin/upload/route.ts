/* Every upload is converted to WebP (see lib/webp.ts) before it's
   pushed to R2 under its bare generated filename; the 'assets/uploads/'
   prefix returned below exists only so the DB-stored path reads
   sensibly — lib/img.ts's imgSrc() strips it back off to get the real
   object key when building the public R2 URL a photo is actually
   served from. See lib/imageValidation.ts for the magic-byte check
   that runs on the original file before conversion. */
export const runtime = 'nodejs';

import crypto from 'crypto';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/adminAuth';
import { r2, R2_BUCKET } from '@/lib/r2';
import { MAX_IMAGE_SIZE, detectImageSignature } from '@/lib/imageValidation';
import { toWebp } from '@/lib/webp';

export async function POST(req: Request) {
  const session = await requireAdmin();
  if (session instanceof NextResponse) return session;

  const form = await req.formData();
  const file = form.get('image');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'image file required (field name "image")' }, { status: 400 });
  }
  if (file.size > MAX_IMAGE_SIZE) {
    return NextResponse.json({ error: 'File too large (max 4MB)' }, { status: 400 });
  }
  if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) {
    return NextResponse.json({ error: 'File is not a recognised image (jpg/png/gif/webp)' }, { status: 400 });
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const sig = detectImageSignature(buf);
  if (!sig) return NextResponse.json({ error: 'File is not a recognised image (jpg/png/gif/webp)' }, { status: 400 });

  let webpBuf: Buffer;
  try { webpBuf = await toWebp(buf); }
  catch { return NextResponse.json({ error: 'Could not process this image' }, { status: 400 }); }

  const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.webp`;
  await r2.send(new PutObjectCommand({ Bucket: R2_BUCKET, Key: filename, Body: webpBuf, ContentType: 'image/webp' }));

  return NextResponse.json({ path: `assets/uploads/${filename}` }, { status: 201 });
}
