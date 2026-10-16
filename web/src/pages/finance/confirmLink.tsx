import React, { useState } from 'react';
import { Copy, Link2, Share2 } from 'lucide-react';
import { financeApi, FinConfirmLinkMade, FinDocKind, FinPayeeConfirmation } from '../../services/financeApi';
import { Badge, Btn, ErrorBox, errMsg, Good, Modal, Muted, useLoad, useOnce, Warn, watWhen } from './ui';

// The payee confirms by link. A person who was paid usually has no app. The Steward makes a private link for a payment
// voucher or an advance slip, sends it himself (WhatsApp, SMS or email: this app never sends it) and the person opens it
// on their own phone. The address of the link is shown ONLY inside the box that opens when it is made. It is never kept,
// never shown again and never put in a list. The server cannot give it back either.

/** True for the two kinds that can have a confirm link. */
export const canConfirmKind = (k: FinDocKind): boolean => k === 'voucher' || k === 'advance';

/** The small coloured line that says where the confirmation stands. Null when there is nothing worth saying. */
export const confirmChip = (c: FinPayeeConfirmation | null | undefined, party?: string): React.ReactNode => {
  if (!c) return null;
  const who = (c.typed_name || party || 'the person').trim();
  switch (c.status) {
    case 'open': return <Badge tone="amber">{`Waiting for ${party || 'the person'} to confirm`}</Badge>;
    case 'confirmed': return <Badge tone="green">{`Confirmed by ${who}${c.responded_at ? ` on ${watWhen(c.responded_at)}` : ''}`}</Badge>;
    case 'disputed': return <Badge tone="red">{`Disputed${c.dispute_note ? `: ${c.dispute_note}` : ''}`}</Badge>;
    case 'expired': return <Badge tone="gray">Link expired</Badge>;
    default: return null;
  }
};

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* fall through to the old way */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

/** The box that shows a new link once. Closing it forgets the address. */
const ConfirmLinkBox: React.FC<{ made: FinConfirmLinkMade; onClose: () => void }> = ({ made, onClose }) => {
  const [note, setNote] = useState('');
  const canShare = typeof navigator !== 'undefined' && typeof (navigator as Navigator & { share?: unknown }).share === 'function';
  const name = made.party_name || 'the person';
  const copy = async () => setNote((await copyText(made.url)) ? 'Copied. Now paste it into WhatsApp, SMS or an email.' : 'Could not copy. Press and hold the link above to copy it.');
  const share = async () => {
    if (!canShare) { await copy(); return; }
    try {
      await navigator.share({ title: 'Please confirm your payment', text: `Koinonia Special Forces: please confirm the payment ${made.number}.`, url: made.url });
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) await copy();
    }
  };
  return (
    <Modal title="Confirm link" onClose={onClose}>
      <p className="text-base font-extrabold text-gray-900">Send this to {name}. It works for {made.days} days.</p>
      <input readOnly value={made.url} onFocus={(e) => e.currentTarget.select()} aria-label="The confirm link"
        className="w-full rounded-lg border border-gray-300 bg-gray-50 px-3 h-11 text-sm text-gray-900" />
      <div className="flex flex-wrap gap-2">
        <Btn onClick={copy}><Copy className="w-4 h-4" />Copy link</Btn>
        <Btn kind="plain" onClick={share}><Share2 className="w-4 h-4" />Share</Btn>
      </div>
      {note && <Good>{note}</Good>}
      {made.replaced && <Muted>The older link for this document does not work any more.</Muted>}
      <Warn>You will not see this link again after you close this box. If you lose it, make a new one.</Warn>
      <Btn kind="plain" full onClick={onClose}>Close</Btn>
    </Modal>
  );
};

/**
 * "Get confirm link" for one voucher or advance slip, with where the confirmation stands.
 * Never shown for a receipt; says so plainly for a cancelled document.
 */
export const ConfirmLinkPanel: React.FC<{ kind: FinDocKind; id: number; party?: string; cancelled?: boolean; onChanged?: () => void }> = ({ kind, id, party, cancelled, onChanged }) => {
  const st = useLoad(() => (canConfirmKind(kind) && !cancelled ? financeApi.confirmLinkStatus(kind, id) : Promise.resolve(null)), [kind, id, cancelled]);
  const [made, setMade] = useState<FinConfirmLinkMade | null>(null);
  const [error, setError] = useState('');
  const act = useOnce();
  if (!canConfirmKind(kind)) return null;
  if (cancelled) return <Muted>This document was cancelled, so it cannot be confirmed.</Muted>;
  const c = st.data;
  const status = c?.status || 'none';
  const fresh = status === 'none' || status === 'withdrawn';
  const make = () => act.run(async () => {
    setError('');
    try { setMade(await financeApi.makeConfirmLink(kind, id)); st.reload(); onChanged?.(); } catch (e) { setError(errMsg(e)); }
  });
  const withdraw = () => act.run(async () => {
    setError('');
    try { await financeApi.withdrawConfirmLink(kind, id); st.reload(); onChanged?.(); } catch (e) { setError(errMsg(e)); }
  });
  return (
    <div className="space-y-2 rounded-xl border border-gray-200 bg-white p-3">
      <div className="text-sm font-extrabold text-gray-900">Payee confirmation</div>
      {st.loading && !c ? <Muted>Loading...</Muted> : st.error && !c ? <ErrorBox onRetry={st.reload}>{st.error}</ErrorBox> : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {confirmChip(c, party) || <span className="text-sm text-gray-600">{status === 'withdrawn' ? 'The last link was taken back.' : 'No link has been made yet.'}</span>}
          </div>
          {status === 'open' && c?.expires_at && <Muted>The link works until {watWhen(c.expires_at)}.</Muted>}
          {status === 'disputed' && <Muted>Look at the document, correct it if needed, then make a new link.</Muted>}
          {status !== 'confirmed' && (
            <div className="flex flex-wrap gap-2">
              <Btn data-tour="fin.confirm_link" small kind={fresh ? 'primary' : 'plain'} busy={act.busy} onClick={make}>
                <Link2 className="w-4 h-4" />{fresh ? 'Get confirm link' : 'Make a new link'}
              </Btn>
              {status === 'open' && <Btn small kind="plain" busy={act.busy} onClick={withdraw}>Take the link back</Btn>}
            </div>
          )}
          {status === 'confirmed' && <Muted>It is also printed under the signatures when you print the document again.</Muted>}
        </>
      )}
      {error && <ErrorBox>{error}</ErrorBox>}
      {made && <ConfirmLinkBox made={made} onClose={() => setMade(null)} />}
    </div>
  );
};
