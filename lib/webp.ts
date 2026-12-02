/* ==========================================================
   THAJ — WebP conversion
   Every admin-uploaded photo is normalized to WebP before it ever
   reaches R2 — smaller than JPEG/PNG at the same visual quality, which
   matters now that images are served straight from R2's own bucket URL
   with next/image's optimizer turned off (see next.config.ts's
   images.unoptimized and lib/img.ts's imgSrc()) — there's no longer any
   automatic format conversion happening anywhere else.
   `animated: true` on the decode side keeps a GIF's animation intact
   as an animated WebP instead of flattening it to its first frame.
   ========================================================== */
import sharp from 'sharp';

export async function toWebp(buf: Buffer, quality = 82): Promise<Buffer> {
  return sharp(buf, { animated: true }).webp({ quality }).toBuffer();
}
