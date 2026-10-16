import React, { useState } from 'react';
import { financeApi, FinSeat, FinSeatPending } from '../../services/financeApi';
import { Async, Badge, Btn, Card, Empty, ErrorBox, Field, Good, Modal, Muted, Page, Warn, errMsg, inputCls, textareaCls, useLoad, useOnce, watWhen } from './ui';

// The protected Finance seat: who holds it, the seat code, changes waiting for the holders, handing the seat over.
// A seat code is only ever typed into a box, sent once, and cleared. It is never shown, kept or logged.

const CodeInput: React.FC<{ label: string; value: string; onChange: (v: string) => void; hint?: string }> = ({ label, value, onChange, hint }) => (
  <Field label={label} hint={hint}>
    <input type="password" autoComplete="off" maxLength={12} className={inputCls} value={value} onChange={(e) => onChange(e.target.value)} />
  </Field>
);

// ---- Change my seat code
const ChangeCode: React.FC = () => {
  const [oldCode, setOld] = useState('');
  const [newCode, setNew] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const { busy, run } = useOnce();
  const save = () => run(async () => {
    setDone('');
    if (!oldCode) { setError('Please type your present seat code.'); return; }
    if (newCode.length < 6 || newCode.length > 12) { setError('Your new seat code must be 6 to 12 letters or numbers.'); return; }
    if (newCode !== again) { setError('The two new codes are not the same.'); return; }
    setError('');
    try {
      const msg = await financeApi.changeSeatCode(oldCode, newCode);
      setDone(msg && msg !== 'Done.' ? msg : 'Your seat code is changed.');
    } catch (e) { setError(errMsg(e)); }
    finally { setOld(''); setNew(''); setAgain(''); }
  });
  return (
    <div data-tour="fin.seat_code">
      <Card title="My seat code">
        <Muted>You need your seat code to approve seat changes and to use Finance on a new phone. Nobody else can see it.</Muted>
        <form autoComplete="off" onSubmit={(e) => { e.preventDefault(); void save(); }} className="space-y-3">
          <CodeInput label="Present seat code" value={oldCode} onChange={setOld} />
          <CodeInput label="New seat code (6 to 12 characters)" value={newCode} onChange={setNew} />
          <CodeInput label="Type the new seat code again" value={again} onChange={setAgain} />
          {error && <ErrorBox>{error}</ErrorBox>}
          {done && <Good>{done}</Good>}
          <Btn type="submit" busy={busy}>Change my seat code</Btn>
        </form>
      </Card>
    </div>
  );
};

// ---- Changes waiting
const ApproveBox: React.FC<{ item: FinSeatPending; onClose: () => void; onDone: (msg: string) => void }> = ({ item, onClose, onDone }) => {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const { busy, run } = useOnce();
  const go = () => run(async () => {
    if (!code) { setError('Please type your seat code.'); return; }
    setError('');
    try { const r = await financeApi.approveProposal(item.id, code); setCode(''); onDone(r.message); onClose(); }
    catch (e) { setError(errMsg(e)); setCode(''); }
  });
  return (
    <Modal title="Approve this change" onClose={busy ? () => undefined : onClose}>
      <p className="text-sm font-semibold text-gray-800">{item.message}</p>
      <form autoComplete="off" onSubmit={(e) => { e.preventDefault(); void go(); }} className="space-y-3">
        <CodeInput label="Your seat code" value={code} onChange={setCode} />
        {error && <ErrorBox>{error}</ErrorBox>}
        <div className="flex gap-2">
          <Btn type="submit" kind="green" busy={busy} className="flex-1">Approve</Btn>
          <Btn kind="plain" disabled={busy} onClick={onClose}>Not now</Btn>
        </div>
      </form>
    </Modal>
  );
};

const RefuseBox: React.FC<{ item: FinSeatPending; onClose: () => void; onDone: (msg: string) => void }> = ({ item, onClose, onDone }) => {
  const [error, setError] = useState('');
  const { busy, run } = useOnce();
  const go = () => run(async () => {
    setError('');
    try { const r = await financeApi.refuseProposal(item.id); onDone(r.message); onClose(); } catch (e) { setError(errMsg(e)); }
  });
  return (
    <Modal title="Refuse this change?" onClose={busy ? () => undefined : onClose}>
      <p className="text-sm font-semibold text-gray-800">{item.message}</p>
      <p className="text-sm text-gray-700">If you refuse, the change does not happen.</p>
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="flex gap-2">
        <Btn kind="red" busy={busy} onClick={go} className="flex-1">Refuse</Btn>
        <Btn kind="plain" disabled={busy} onClick={onClose}>Not now</Btn>
      </div>
    </Modal>
  );
};

const PendingList: React.FC<{ seat: FinSeat; onChanged: (msg: string) => void }> = ({ seat, onChanged }) => {
  const [approve, setApprove] = useState<FinSeatPending | null>(null);
  const [refuse, setRefuse] = useState<FinSeatPending | null>(null);
  return (
    <div data-tour="fin.seat_pending">
      <Card title="Changes waiting">
        {seat.pending.length === 0 ? <Empty>No seat changes are waiting.</Empty> : (
          <div className="space-y-3">
            {seat.pending.map((p) => (
              <div key={p.id} className="rounded-xl border border-gray-200 p-3 space-y-2">
                <div className="font-extrabold text-gray-900 break-words">{p.message}</div>
                {p.reason && <div className="text-sm text-gray-700 break-words">Reason: {p.reason}</div>}
                <div className="text-xs text-gray-600">Asked {watWhen(p.created_at)}. It ends {watWhen(p.expires_at)}.</div>
                <div className="text-sm text-gray-800">Still to answer: {p.needed_from.length ? p.needed_from.join(', ') : 'nobody'}</div>
                {p.approved_by.length > 0 && <div className="text-sm text-emerald-800">Approved by: {p.approved_by.join(', ')}</div>}
                {p.refused_by.length > 0 && <div className="text-sm text-red-800">Refused by: {p.refused_by.join(', ')}</div>}
                {p.about_me && <Warn>This is about your own seat. The other holder decides.</Warn>}
                {p.my_decision && <div className="text-sm font-bold text-gray-800">You answered.</div>}
                {p.can_decide && (
                  <div className="flex gap-2 flex-wrap">
                    <Btn kind="green" onClick={() => setApprove(p)}>Approve</Btn>
                    <Btn kind="red" onClick={() => setRefuse(p)}>Refuse</Btn>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
      {approve && <ApproveBox item={approve} onClose={() => setApprove(null)} onDone={onChanged} />}
      {refuse && <RefuseBox item={refuse} onClose={() => setRefuse(null)} onDone={onChanged} />}
    </div>
  );
};

// ---- Hand over my seat
const HandOver: React.FC<{ onGone: (msg: string) => void }> = ({ onGone }) => {
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const { busy, run } = useOnce();
  const close = () => { setStep(0); setCode(''); setError(''); };
  const go = () => run(async () => {
    if (!code) { setError('Please type your seat code.'); return; }
    setError('');
    try { const r = await financeApi.handover(code); setCode(''); onGone(r.message); }
    catch (e) { setError(errMsg(e)); setCode(''); }
  });
  return (
    <div data-tour="fin.seat_handover">
      <Card title="Hand over my seat" tone="red">
        <Muted>Use this when you are leaving the Finance seat for good.</Muted>
        <Btn kind="red" onClick={() => setStep(1)}>Hand over my seat</Btn>
      </Card>
      {step === 1 && (
        <Modal title="Hand over your seat?" onClose={close}>
          <p className="text-base font-semibold text-gray-900">Your seat will be empty at once and you will lose Finance. This cannot be undone by you.</p>
          <div className="flex gap-2">
            <Btn kind="red" onClick={() => setStep(2)} className="flex-1">Yes, continue</Btn>
            <Btn kind="plain" onClick={close}>No, keep my seat</Btn>
          </div>
        </Modal>
      )}
      {step === 2 && (
        <Modal title="Type your seat code" onClose={busy ? () => undefined : close}>
          <form autoComplete="off" onSubmit={(e) => { e.preventDefault(); void go(); }} className="space-y-3">
            <CodeInput label="Your seat code" value={code} onChange={setCode} />
            {error && <ErrorBox>{error}</ErrorBox>}
            <div className="flex gap-2">
              <Btn type="submit" kind="red" busy={busy} className="flex-1">Hand over my seat</Btn>
              <Btn kind="plain" disabled={busy} onClick={close}>Not now</Btn>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};

// ---- Remove the other holder
const RemoveOther: React.FC<{ id: number; name: string; onDone: (msg: string) => void }> = ({ id, name, onDone }) => {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const { busy, run } = useOnce();
  const close = () => { setOpen(false); setReason(''); setCode(''); setError(''); };
  const go = () => run(async () => {
    const r = reason.trim();
    if (r.length < 3 || r.length > 255) { setError('Please write a reason of 3 to 255 letters.'); return; }
    if (!code) { setError('Please type your seat code.'); return; }
    setError('');
    try { const res = await financeApi.removeOther(id, code, r); close(); onDone(res.message); }
    catch (e) { setError(errMsg(e)); setCode(''); }
  });
  return (
    <Card title={`Remove ${name}`} tone="red">
      <Warn>Use this only if they have left, cannot be reached or have died. It is kept on record and the owner is told.</Warn>
      <Btn kind="red" onClick={() => setOpen(true)}>Remove {name}</Btn>
      {open && (
        <Modal title={`Remove ${name}`} onClose={busy ? () => undefined : close}>
          <Warn>Use this only if they have left, cannot be reached or have died. It is kept on record and the owner is told.</Warn>
          <form autoComplete="off" onSubmit={(e) => { e.preventDefault(); void go(); }} className="space-y-3">
            <Field label="Why? (3 to 255 letters)">
              <textarea className={textareaCls} rows={3} maxLength={255} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
            <CodeInput label="Your seat code" value={code} onChange={setCode} />
            {error && <ErrorBox>{error}</ErrorBox>}
            <div className="flex gap-2">
              <Btn type="submit" kind="red" busy={busy} className="flex-1">Remove {name}</Btn>
              <Btn kind="plain" disabled={busy} onClick={close}>Not now</Btn>
            </div>
          </form>
        </Modal>
      )}
    </Card>
  );
};

// ---- Alert emails: one harmless test message, so the owner can see the mail settings work
const AlertEmails: React.FC = () => {
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const { busy, run } = useOnce();
  const send = () => run(async () => {
    setResult(null);
    try {
      const r = await financeApi.sendTestEmail();
      const to = r.addresses && r.addresses.length ? ` (${r.addresses.join(', ')})` : '';
      setResult({ ok: true, text: `${r.message}${to}` });
    } catch (e) { setResult({ ok: false, text: errMsg(e) }); }
  });
  return (
    <div data-tour="fin.seat_test_email">
      <Card title="Alert emails">
        <Muted>Finance alerts are also emailed to the owner's private addresses.</Muted>
        <Btn busy={busy} onClick={send}>Send a test email</Btn>
        {result && (result.ok ? <Good>{result.text}</Good> : <Warn>{result.text}</Warn>)}
      </Card>
    </div>
  );
};

const FinanceSeat: React.FC = () => {
  const state = useLoad(() => financeApi.seat(), []);
  const [notice, setNotice] = useState('');
  const [gone, setGone] = useState('');
  const changed = (msg: string) => { setNotice(msg); state.reload(); };

  if (gone) {
    return (
      <Page title="Seat">
        <Card title="Your seat is handed over">
          <Good>{gone}</Good>
          <p className="text-sm text-gray-700">You no longer hold Finance.</p>
          <Btn onClick={() => window.location.assign('/role-selector')}>Go to the main dashboard</Btn>
        </Card>
      </Page>
    );
  }

  return (
    <Page title="Seat" subtitle="The Finance seat is protected. Changes need the other holder.">
      {notice && <Good>{notice}</Good>}
      <Async state={state}>{(seat) => (
        <div className="space-y-5">
          <div data-tour="fin.seat_holders">
            <Card title="Who holds the seat">
              <div className="space-y-2">
                {seat.holders.map((h) => (
                  <div key={h.id} className="flex items-center gap-2 flex-wrap">
                    <span className="font-extrabold text-gray-900">{h.name}</span>
                    {h.is_me && <Badge tone="indigo">You</Badge>}
                  </div>
                ))}
                {seat.holders.length === 0 && <Muted>Nobody holds the seat now.</Muted>}
              </div>
              <Muted>At most {seat.max_holders || 2} people can hold it.</Muted>
            </Card>
          </div>
          <ChangeCode />
          <PendingList seat={seat} onChanged={changed} />
          <AlertEmails />
          <HandOver onGone={setGone} />
          {seat.can_remove_other && seat.others.map((o) => <RemoveOther key={o.id} id={o.id} name={o.name} onDone={changed} />)}
        </div>
      )}</Async>
    </Page>
  );
};

export default FinanceSeat;
