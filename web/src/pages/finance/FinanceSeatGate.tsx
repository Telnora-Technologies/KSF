import React, { useCallback, useEffect, useState } from 'react';
import { financeApi, FinSeat, FIN_SEAT_REFUSED_EVENT } from '../../services/financeApi';
import { Btn, ErrorBox, Field, Spinner, errMsg, inputCls, useOnce } from './ui';

// Before any Finance page opens, the server is asked if this phone may use Finance (the protected seat).
// When it may not, one plain screen is shown instead. Nothing here is ever logged or kept: the codes live only in the boxes.

const Shell: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="h-full overflow-y-auto">
    <div className="p-4 sm:p-6 pb-24 max-w-md mx-auto">
      <div className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5 space-y-4 shadow-sm text-gray-900">
        <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
        {children}
      </div>
    </div>
  </div>
);

const CodeBox: React.FC<{ label: string; value: string; onChange: (v: string) => void; hint?: string }> = ({ label, value, onChange, hint }) => (
  <Field label={label} hint={hint}>
    <input type="password" autoComplete="off" maxLength={12} className={inputCls} value={value} onChange={(e) => onChange(e.target.value)} />
  </Field>
);

const ChooseCode: React.FC<{ prompt: string; onDone: () => void }> = ({ prompt, onDone }) => {
  const [code, setCode] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const { busy, run } = useOnce();
  const save = () => run(async () => {
    if (code.length < 6 || code.length > 12) { setError('Your seat code must be 6 to 12 letters or numbers.'); return; }
    if (code !== again) { setError('The two codes are not the same.'); return; }
    setError('');
    try { await financeApi.setSeatCode(code); setCode(''); setAgain(''); onDone(); } catch (e) { setError(errMsg(e)); }
  });
  return (
    <Shell title="Choose your seat code">
      <p className="text-sm text-gray-700">{prompt}</p>
      <CodeBox label="Seat code (6 to 12 characters)" value={code} onChange={setCode} />
      <CodeBox label="Type it again" value={again} onChange={setAgain} />
      {error && <ErrorBox>{error}</ErrorBox>}
      <Btn full busy={busy} onClick={save}>Save my seat code</Btn>
    </Shell>
  );
};

const NewPhone: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const { busy, run } = useOnce();
  const use = () => run(async () => {
    if (!code) { setError('Please type your seat code.'); return; }
    setError('');
    try { await financeApi.registerDevice(code); setCode(''); onDone(); } catch (e) { setError(errMsg(e)); }
  });
  return (
    <Shell title="New phone or browser">
      <p className="text-sm text-gray-700">This is not your registered Finance phone. Enter your seat code to use this phone.</p>
      <CodeBox label="Seat code" value={code} onChange={setCode} />
      {error && <ErrorBox>{error}</ErrorBox>}
      <Btn full busy={busy} onClick={use}>Use this phone</Btn>
    </Shell>
  );
};

/** Shows the children only when this phone may use Finance; otherwise the right plain screen. */
const FinanceSeatGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [seat, setSeat] = useState<FinSeat | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const check = useCallback(async () => {
    setError('');
    try { setSeat(await financeApi.seat()); } catch (e) { setError(errMsg(e, 'Could not check this phone. Please try again.')); } finally { setLoading(false); }
  }, []);

  useEffect(() => { void check(); }, [check]);
  // A Finance call was refused because of the seat: look again.
  useEffect(() => {
    const again = () => { void check(); };
    window.addEventListener(FIN_SEAT_REFUSED_EVENT, again);
    return () => window.removeEventListener(FIN_SEAT_REFUSED_EVENT, again);
  }, [check]);

  if (loading && !seat) return <Spinner />;
  if (!seat) return <div className="p-4"><ErrorBox onRetry={() => { setLoading(true); void check(); }}>{error || 'Could not check this phone. Please try again.'}</ErrorBox></div>;
  const r = seat.ready;
  if (r.ready) return <>{children}</>;
  if (r.reason === 'needs_seat_code') return <ChooseCode prompt={seat.seat_code_prompt} onDone={() => void check()} />;
  if (r.reason === 'wrong_device') return <NewPhone onDone={() => void check()} />;
  if (r.reason === 'update_app') return <Shell title="Finance"><p className="text-base font-semibold text-gray-900">Update your app to use Finance.</p></Shell>;
  return <Shell title="Finance"><p className="text-base font-semibold text-gray-900">{r.message || 'Finance will not open on this phone.'}</p><Btn full onClick={() => { setLoading(true); void check(); }}>Try again</Btn></Shell>;
};

export default FinanceSeatGate;
