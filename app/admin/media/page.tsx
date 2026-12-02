'use client';
import { useState } from 'react';
import { useAdminFetch } from '@/lib/useAdminFetch';
import { useAdmin } from '@/lib/adminContext';
import { IMG } from '@/lib/img';
import ImageUpload from '@/components/admin/ImageUpload';
import type { Settings } from '@/lib/types';

function MediaSlot({ label, value, fallback, onSaved }: {
  label: string; value: string; fallback: string; onSaved: (path: string) => void;
}) {
  return (
    <div className="adm-media-slot">
      <ImageUpload value={value || fallback} onChange={onSaved} aspectRatio="16/9" />
      <div className="lbl" style={{ color: 'var(--ink-faint)', marginTop: -8 }}>{label}</div>
    </div>
  );
}

export default function MediaPage() {
  const { data: settings, loading, error, reload } = useAdminFetch<Settings>('/settings');
  const { call, toast, L } = useAdmin();
  const [converting, setConverting] = useState(false);

  const save = async (key: string, path: string) => {
    try { await call('/settings', { method: 'PUT', body: JSON.stringify({ [key]: path }) }); toast(L('Saved', 'اتحفظت')); reload(); }
    catch (e) { toast(e instanceof Error ? e.message : String(e)); }
  };

  const convertToWebp = async () => {
    if (!confirm(L(
      'Convert every photo on the site (pieces, collections, reviews, marquee) to WebP? This can take a minute for a large catalogue. Nothing is deleted — originals stay in storage either way.',
      'تحويل كل صور الموقع (القطع، المجموعات، الآراء، الشريط المتحرك) لصيغة WebP؟ ممكن ياخد دقيقة لو الكتالوج كبير. مفيش حاجة هتتمسح — النسخ الأصلية هتفضل محفوظة برضه.'
    ))) return;
    setConverting(true);
    try {
      const r = await call('/migrate-images-webp', { method: 'POST' }) as { converted: number; failed: number; updatedRows: number };
      toast(L(
        `Done — ${r.converted} photo(s) converted, ${r.updatedRows} record(s) updated${r.failed ? `, ${r.failed} failed` : ''}.`,
        `خلصت — ${r.converted} صورة اتحوّلت، ${r.updatedRows} سجل اتحدّث${r.failed ? `، ${r.failed} فشلت` : ''}.`
      ));
      reload();
    } catch (e) { toast(e instanceof Error ? e.message : String(e)); }
    finally { setConverting(false); }
  };

  if (loading) return null;
  if (error) return <p className="body" style={{ padding: '40px 0', color: '#B75B5B' }}>{error}</p>;
  if (!settings) return null;

  return (
    <>
      <div className="adm-head">
        <h1>{L('Site images', 'صور الموقع')}</h1>
        <span className="lbl" style={{ color: 'var(--ink-faint)', maxWidth: 420, textAlign: 'end' }}>
          {L('Every non-product photo on the site, in one place — replace any of them, live, right away.', 'كل صور الموقع اللي مش تابعة لمنتج، في مكان واحد — استبدلي أي واحدة وهتتحدث على الموقع فورًا.')}
        </span>
      </div>

      <label className="toggle-card" style={{ cursor: 'default' }}>
        <div>
          <b>{L('Convert every photo to WebP', 'تحويل كل الصور لصيغة WebP')}</b>
          <span>{L('New uploads are already saved as WebP automatically. This converts everything already on the site — pieces, colours, collections, review photos, marquee banners — in one pass.', 'الصور الجديدة بتتحفظ WebP تلقائي من غير ما تعملي حاجة. الزرار ده بيحوّل كل اللي موجود بالفعل على الموقع — القطع، الألوان، المجموعات، صور الآراء، بانرات الشريط المتحرك — دفعة واحدة.')}</span>
        </div>
        <button type="button" className="btn" disabled={converting} onClick={convertToWebp} style={{ flex: '0 0 auto' }}>
          {converting ? L('Converting…', 'بتتحوّل…') : L('Convert now', 'حوّلي دلوقتي')}
        </button>
      </label>

      <div className="lbl" style={{ color: 'var(--gold)', margin: '30px 0 14px' }}>
        {L('Decorative photos (hero backdrops, atelier steps)', 'صور زخرفية (خلفيات، خطوات الأتيليه)')}
      </div>
      <div className="adm-media-grid">
        {IMG.map((fallback, i) => {
          const key = `img_stock_${String(i + 1).padStart(2, '0')}`;
          return (
            <MediaSlot
              key={key}
              label={`${L('Photo', 'صورة')} ${i + 1}`}
              value={settings[key] || ''} fallback={fallback}
              onSaved={(p) => save(key, p)}
            />
          );
        })}
      </div>
    </>
  );
}
