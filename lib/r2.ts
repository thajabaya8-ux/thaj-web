/* ==========================================================
   THAJ — r2
   Cloudflare R2 client (S3-compatible API), used server-side for
   writes (admin photo uploads, payment receipts) and for reading
   back the private payment receipts (app/api/orders/receipt,
   app/api/admin/orders/[id]/receipt) — those stay proxied through
   this app since they're not public. Public piece/collection
   photos are served straight from R2's own public bucket URL
   instead (see lib/img.ts's imgSrc()), bypassing this client, this
   app's origin, and Vercel's image optimizer entirely.
   ========================================================== */
import { S3Client } from '@aws-sdk/client-s3';

const accountId = process.env.R2_ACCOUNT_ID;
const accessKeyId = process.env.R2_ACCESS_KEY_ID;
const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;

if (!accountId || !accessKeyId || !secretAccessKey) {
  throw new Error('R2_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY must be set');
}

export const r2 = new S3Client({
  region: 'auto',
  endpoint: process.env.R2_ENDPOINT || `https://${accountId}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId, secretAccessKey }
});

export const R2_BUCKET = process.env.R2_BUCKET_NAME;
if (!R2_BUCKET) throw new Error('R2_BUCKET_NAME is not set');
