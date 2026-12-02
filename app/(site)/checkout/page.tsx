'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSite } from '@/lib/siteContext';
import { computeOrderTotals, isCodEnabled, isFreeShipping } from '@/lib/payment';
import { deliveryEstimate } from '@/lib/delivery';
import { imgSrc } from '@/lib/img';
import { trackPixel } from '@/lib/pixel';
import { trackEvent } from '@/lib/analytics';
import Mast from '@/components/Mast';
import GovernorateSelect from '@/components/GovernorateSelect';
import type { Governorate, PaymentMethod } from '@/lib/types';

type FormEl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function PaymentOption({ active, onSelect, name, sub, account, handle, handleLabel, amount, note, L, esc }: {
  active: boolean; onSelect: () => void; name: string; sub: string;
  account?: string; handle?: string; handleLabel?: string; amount?: string; note?: string;
  L: <T = string>(e?: T, a?: T) => T; esc: (s: unknown) => string;
}) {
  return (
    <div className={`pm-option ${active ? 'on' : ''}`}>
      <button type="button" className={`pm-card ${active ? 'on' : ''}`} onClick={onSelect}>
        <span className="pm-radio" />
        <span className="pm-body"><b>{name}</b><small>{sub}</small></span>
      </button>
      {active && (
        <div className="pm-instructions">
          {note ? (
            <p className="body" style={{ fontSize: 12.5, lineHeight: 1.8 }}>{note}</p>
          ) : (
            <>
              <div className="lbl" style={{ color: 'var(--gold)', marginBottom: 10 }}>{L('Send the deposit to', 'حوّلي العربون على')}</div>
              <div className="pm-detail"><span>{L('Account name', 'اسم الحساب')}</span><b>{esc(account) || '—'}</b></div>
              <div className="pm-detail"><span>{handleLabel}</span><b>{esc(handle) || '—'}</b></div>
              <div className="pm-detail pm-detail-amount"><span>{L('Amount', 'المبلغ')}</span><b>{amount}</b></div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default function CheckoutPage() {
  const {
    L, esc, pName, cart, byId, itemPrice, cartTotalEgp, money, coData, setCoData, coStep, setCoStep,
    uploadReceipt, submitOrder, settings, toast
  } = useSite();
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [receiptKey, setReceiptKey] = useState<string | null>(null);
  const [receiptName, setReceiptName] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const steps = [L('Details', 'البيانات'), L('Shipping', 'الشحن'), L('Payment', 'الدفع')];

  const [govs, setGovs] = useState<Governorate[] | null>(null);
  const [govsError, setGovsError] = useState(false);
  const [govKey, setGovKey] = useState(coData.governorate || '');

  useEffect(() => {
    let cancelled = false;
    fetch('/api/governorates').then(async (r) => {
      if (cancelled) return;
      if (!r.ok) throw new Error();
      setGovs(await r.json());
    }).catch(() => { if (!cancelled) setGovsError(true); });
    return () => { cancelled = true; };
  }, []);

  const orderPlacedRef = useRef(false);
  useEffect(() => {
    if (!cart.length && !submitting && !orderPlacedRef.current) router.replace('/cart');
  }, [cart.length, submitting, router]);

  const initiatedRef = useRef(false);
  useEffect(() => {
    if (!cart.length || initiatedRef.current) return;
    initiatedRef.current = true;
    trackPixel('InitiateCheckout', {
      content_ids: cart.map((c) => c.pid),
      content_type: 'product',
      contents: cart.map((c) => ({ id: c.pid, quantity: c.q })),
      value: cartTotalEgp, currency: 'EGP',
      num_items: cart.reduce((s, c) => s + c.q, 0)
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart.length]);

  const selectedGov = useMemo(() => govs?.find((g) => g.key === govKey) || null, [govs, govKey]);
  const onSelectGov = (key: string) => {
    setGovKey(key);
    const g = govs?.find((x) => x.key === key);
    trackEvent('SelectGovernorate', { governorate_key: key, governorate_name: g ? L(g.name, g.nameAr) : key, shipping_fee: g?.price ?? null });
  };
  const onSelectMethod = (m: PaymentMethod) => {
    setMethod(m);
    trackEvent('SelectPaymentMethod', { method: m });
  };
  const totals = useMemo(
    () => computeOrderTotals(cartTotalEgp, selectedGov?.price || 0, settings),
    [cartTotalEgp, selectedGov, settings]
  );
  const freeShipping = isFreeShipping(settings);
  const delivery = deliveryEstimate(settings);
  const codEnabled = isCodEnabled(settings);

  if (!cart.length) {
    return (
      <section className="pad wrap-n" style={{ textAlign: 'center', minHeight: '70vh', display: 'flex', alignItems: 'center', justifyContent: 'center', paddingTop: 'calc(var(--nav-h) + 60px)' }}>
        <p className="lbl" style={{ color: 'var(--ink-faint)' }}>{L('One moment…', 'لحظة…')}</p>
      </section>
    );
  }

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const key = await uploadReceipt(file);
    setUploading(false);
    if (key) { setReceiptKey(key); setReceiptName(file.name); }
    else if (fileRef.current) fileRef.current.value = '';
  };

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const captured: Record<string, string> = {};
    e.currentTarget.querySelectorAll<FormEl>('[data-f]').forEach((el) => { if (el.dataset.f) captured[el.dataset.f] = el.value; });
    const merged = { ...coData, ...captured, governorate: govKey };
    setCoData(merged);

    if (coStep === 1 && !selectedGov) { toast(L('Choose your governorate to see the shipping fee', 'اختاري محافظتك عشان تشوفي رسوم الشحن')); return; }
    if (coStep < 2) {
      trackEvent('CheckoutStep', { step: coStep + 2, step_name: steps[coStep + 1] });
      setCoStep(coStep + 1);
      return;
    }

    if (!method) { toast(L('Choose a payment method', 'اختاري طريقة الدفع')); return; }
    // Cash on Delivery has nothing to upload — the deposit is arranged over
    // WhatsApp after the order is placed, not proven with a receipt here.
    if (method !== 'cash_on_delivery' && !receiptKey) { toast(L('Upload your transfer receipt to continue', 'ارفعي صورة إيصال التحويل عشان تكمّلي')); return; }

    trackEvent('ConfirmOrderClick', {
      value: totals.total, currency: 'EGP', payment_method: method, num_items: cart.reduce((s, c) => s + c.q, 0)
    });
    setSubmitting(true);
    const order = await submitOrder(method, receiptKey || '', selectedGov?.name, selectedGov?.nameAr);
    setSubmitting(false);
    if (order) {
      orderPlacedRef.current = true;
      router.push(`/checkout/confirm?order=${encodeURIComponent(order.n)}`);
    } else {
      trackEvent('OrderFailed', { value: totals.total, currency: 'EGP', payment_method: method });
    }
  };

  const methodInfo: Record<'vodafone_cash' | 'instapay', { name: string; sub: string; account: string; handle: string }> = {
    vodafone_cash: {
      name: 'Vodafone Cash', sub: L('Transfer to a mobile wallet', 'تحويل لمحفظة موبايل'),
      account: settings.vodafone_cash_name || '', handle: settings.vodafone_cash_number || ''
    },
    instapay: {
      name: 'InstaPay', sub: L('Bank transfer via app or link', 'تحويل بنكي بالتطبيق أو لينك'),
      account: settings.instapay_name || '', handle: settings.instapay_handle || ''
    }
  };

  return (
    <>
      <Mast label={L('Checkout', 'الدفع')} title={L('Quietly, then done', 'بهدوء، وخلاص')} desc={L('A 50% deposit confirms the order — the rest is settled on delivery.', 'عربون ٥٠٪ بيأكد الطلب — والباقي بيتحصّل عند التسليم.')} />
      <section className="wrap" style={{ paddingBottom: 'clamp(70px,11vh,140px)' }}>
        <div className="co">
          <div className="rv">
            <div className="steps">
              {steps.map((s, i) => <span key={s} className={i <= coStep ? 'on' : ''}>{i + 1} · {s}</span>)}
            </div>
            <form className="form" onSubmit={onSubmit}>
              {coStep === 0 && (
                <>
                  <div className="f2">
                    <div className="field"><label>{L('First name', 'الاسم الأول')}</label><input data-f="fn" defaultValue={coData.fn || ''} required /></div>
                    <div className="field"><label>{L('Last name', 'اسم العائلة')}</label><input data-f="ln" defaultValue={coData.ln || ''} required /></div>
                  </div>
                  <div className="field"><label>{L('Email', 'الإيميل')}</label><input data-f="email" type="email" defaultValue={coData.email || ''} required /></div>
                  <div className="field"><label>{L('Phone', 'الموبايل')}</label><input data-f="phone" defaultValue={coData.phone || ''} required placeholder="+20" /></div>
                </>
              )}
              {coStep === 1 && (
                <>
                  <div className="field">
                    <label>{L('Governorate', 'المحافظة')}</label>
                    <GovernorateSelect
                      governorates={govs} value={govKey} onChange={onSelectGov} L={L}
                      placeholder={L('Select your governorate', 'اختاري محافظتك')}
                      loading={!govs && !govsError} error={govsError} freeShipping={freeShipping}
                    />
                  </div>
                  <div className="field"><label>{L('City / area', 'المدينة / المنطقة')}</label><input data-f="city" defaultValue={coData.city || ''} required /></div>
                  <div className="field"><label>{L('Address', 'العنوان بالتفصيل')}</label>
                    <textarea data-f="address" defaultValue={coData.address || ''} required placeholder={L('Street, building, floor, apartment, landmark', 'الشارع، المبنى، الدور، الشقة، علامة مميزة')} />
                  </div>
                  <div className="field"><label>{L('Delivery notes (optional)', 'ملاحظات التوصيل (اختياري)')}</label><input data-f="notes" defaultValue={coData.notes || ''} /></div>
                </>
              )}
              {coStep === 2 && (
                <>
                  <div className="price-breakdown pay-summary rv">
                    <div className="pb-row"><span>{L('Products', 'المنتجات')}</span><b>{money(totals.subtotal, 'EGP')}</b></div>
                    <div className="pb-row"><span>{L('Shipping', 'الشحن')} {selectedGov ? `· ${L(selectedGov.name, selectedGov.nameAr)}` : ''}</span><b style={freeShipping ? { color: 'var(--emerald)' } : undefined}>{freeShipping ? L('Free', 'مجاني') : money(totals.shippingFee, 'EGP')}</b></div>
                    <div className="pb-row pb-total"><span>{L('Order total', 'إجمالي الطلب')}</span><b>{money(totals.total, 'EGP')}</b></div>
                    <div className="pb-row pb-deposit"><span>{L('Deposit required now', 'العربون المطلوب الآن')}</span><b>{money(totals.deposit, 'EGP')}</b></div>
                    <div className="pb-row"><span>{L('Remaining on delivery', 'الباقي عند التسليم')}</span><b>{money(totals.remaining, 'EGP')}</b></div>
                  </div>
                  <div className="ship-fee-line rv">
                    <span>{L('Delivery', 'التسليم')}</span>
                    <b>{L(delivery.en, delivery.ar)}</b>
                  </div>

                  <div className="lbl" style={{ color: 'var(--ink-faint)', margin: '28px 0 12px' }}>{L('Pay with', 'الدفع بواسطة')}</div>
                  <div className="pm-list">
                    <PaymentOption
                      active={method === 'vodafone_cash'} onSelect={() => onSelectMethod('vodafone_cash')}
                      name="Vodafone Cash" sub={methodInfo.vodafone_cash.sub}
                      account={methodInfo.vodafone_cash.account} handle={methodInfo.vodafone_cash.handle}
                      handleLabel={L('Number', 'الرقم')} amount={money(totals.deposit, 'EGP')} L={L} esc={esc}
                    />
                    <PaymentOption
                      active={method === 'instapay'} onSelect={() => onSelectMethod('instapay')}
                      name="InstaPay" sub={methodInfo.instapay.sub}
                      account={methodInfo.instapay.account} handle={methodInfo.instapay.handle}
                      handleLabel={L('Handle', 'المعرّف')} amount={money(totals.deposit, 'EGP')} L={L} esc={esc}
                    />
                    {codEnabled && <PaymentOption
                      active={method === 'cash_on_delivery'} onSelect={() => onSelectMethod('cash_on_delivery')}
                      name={L('Cash on Delivery', 'الدفع عند الاستلام')} sub={L('Confirm your deposit over WhatsApp instead', 'أكّدي العربون عن طريق واتساب')}
                      note={L('To complete and confirm your order, please send us a message on WhatsApp.', 'لإتمام وتأكيد طلبك، الرجاء إرسال رسالة على الواتساب.')}
                      L={L} esc={esc}
                    />}
                  </div>

                  {method && method !== 'cash_on_delivery' && (
                    <div className="receipt-upload">
                      <div className="lbl" style={{ color: 'var(--ink-faint)', margin: '18px 0 10px' }}>{L('Upload your transfer receipt', 'ارفعي صورة إيصال التحويل')}</div>
                      <label className={`receipt-drop ${receiptKey ? 'has-file' : ''} ${uploading ? 'busy' : ''}`}>
                        <input ref={fileRef} type="file" accept="image/*" disabled={uploading} onChange={onFile} />
                        {uploading ? L('Uploading…', 'بيترفع…') : receiptKey ? `✓ ${receiptName}` : L('Choose a photo of the receipt', 'اختاري صورة الإيصال')}
                      </label>
                    </div>
                  )}

                  <p className="body" style={{ fontSize: 11.5, marginTop: 20 }}>
                    {L('Your order is placed as "Under Review" once submitted — the atelier confirms your payment before it moves to preparation.', 'طلبك بيتسجّل بحالة "قيد المراجعة" بعد الإرسال — الأتيليه بيأكد الدفع قبل ما يبدأ التجهيز.')}
                  </p>
                </>
              )}
              <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
                {coStep > 0 && <button type="button" className="btn" onClick={() => setCoStep(coStep - 1)}>{L('Back', 'رجوع')}</button>}
                <button className="btn fill" type="submit" style={{ flex: 1 }} disabled={submitting || uploading}>
                  {submitting ? L('Placing order…', 'بيتسجّل…') : coStep < 2 ? L('Continue', 'كمّلي') : L('Confirm order', 'تأكيد الطلب')}
                </button>
              </div>
            </form>
          </div>
          <div className="sum rv">
            <div className="lbl" style={{ color: 'var(--ink-faint)', marginBottom: 22 }}>{L('Your selection', 'اختيارك')}</div>
            {cart.map((c, i) => {
              const p = byId(c.pid);
              if (!p) return null;
              const colr = c.color ? p.colors.find((x) => x.id === c.color) : null;
              const img = colr?.images[0] || p.img;
              return (
                <div className="citem" key={`${c.pid}-${c.size}-${c.color || ''}-${i}`} style={{ gridTemplateColumns: '64px 1fr' }}>
                  <img src={imgSrc(img)} alt="" />
                  <div className="ci">
                    <div className="top">
                      <span className="h-s" style={{ fontSize: 16 }}>{pName(p)}</span>
                      <span style={{ fontFamily: 'var(--display)', fontSize: 14 }}>{money(itemPrice(c) * c.q, p.currency)}</span>
                    </div>
                    <span className="lbl" style={{ color: 'var(--ink-faint)' }}>
                      {L('Height', 'الطول')} <b style={{ color: 'var(--emerald)' }}>{esc(c.size)}</b>
                      {colr ? ` · ${esc(L(colr.nameEn, colr.nameAr))}` : ''} · ×{c.q}{c.withPants ? ` · ${L('+ Trousers', '+ بنطلون')}` : ''}
                    </span>
                  </div>
                </div>
              );
            })}
            {selectedGov ? (
              <div className="tot" style={{ marginTop: 22 }}><span className="lbl">{L('Deposit due now', 'العربون المطلوب الآن')}</span><b>{money(totals.deposit, 'EGP')}</b></div>
            ) : (
              <p className="body" style={{ fontSize: 12, marginTop: 22, color: 'var(--ink-faint)' }}>{L('Choose a governorate to see your deposit amount.', 'اختاري محافظتك عشان تشوفي مبلغ العربون.')}</p>
            )}
            <p className="body" style={{ fontSize: 11, lineHeight: 1.9 }}>{L('50% deposit confirms the order; the remaining balance is paid on delivery. Returns accepted within 14 days on unworn pieces.', 'عربون ٥٠٪ بيأكد الطلب؛ والباقي بيتدفع عند التسليم. الإرجاع خلال ١٤ يوم للقطع غير الملبوسة.')}</p>
          </div>
        </div>
      </section>
    </>
  );
}
