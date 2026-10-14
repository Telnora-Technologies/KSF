import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, Download, Loader2 } from 'lucide-react';
import { financeApi, FinMyAdvance, FinMyAdvances } from '../../services/financeApi';
import { useAuth } from '../../hooks/useAuth';
import { confirmItIsYou } from '../../utils/secureCheckIn';
import { ReportForm } from '../../pages/finance/advanceParts';
import { formatKobo } from '../../pages/finance/money';
import { plainDate } from '../../pages/finance/ui';
import { saveBlob } from '../../pages/finance/documents';

// "My advances": money Finance has given this person for the work. They confirm they received it (fingerprint or
// the device's own unlock, like equipment), then report what they spent. Works for every signed-in person and only ever
// reads their OWN advances from /finance-me. It draws nothing when there are none, and shows no error if the list
// cannot be read (so a person who never had an advance never sees anything about money).
const MyAdvances: React.FC = () => {
  const { user } = useAuth();
  const [data, setData] = useState<FinMyAdvances>({ advances: [], expense_categories: [] });
  const [busy, setBusy] = useState<number | null>(null);
  const [message, setMessage] = useState<{ text: string; warn?: boolean } | null>(null);
  const [reporting, setReporting] = useState<FinMyAdvance | null>(null);
  const [slipBusy, setSlipBusy] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await financeApi.myAdvances();
      setData({ advances: Array.isArray(r?.advances) ? r.advances : [], expense_categories: Array.isArray(r?.expense_categories) ? r.expense_categories : [] });
    } catch {
      setData({ advances: [], expense_categories: [] });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const confirm = async (a: FinMyAdvance) => {
    setBusy(a.id); setMessage(null);
    try {
      const method = await confirmItIsYou(user?.id ?? '', `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim());
      const res = await financeApi.confirmMyAdvance(a.id, method);
      setMessage({ text: res.message || 'Thank you. Your receipt is confirmed.' });
      await load();
    } catch (e) {
      setMessage({ text: (e instanceof Error && e.message) || 'Could not confirm. Please try again.', warn: true });
    } finally {
      setBusy(null);
    }
  };

  // The person's own advance slip: fetched with their sign-in header, saved as a file. Only their own advance works.
  const downloadSlip = async (a: FinMyAdvance) => {
    if (slipBusy !== null) return;
    setSlipBusy(a.id); setMessage(null);
    try {
      const blob = await financeApi.myAdvanceSlip(a.id);
      saveBlob(blob, `advance-slip-${a.id}.pdf`);
      setMessage({ text: 'Your slip was downloaded.' });
    } catch (e) {
      setMessage({ text: (e instanceof Error && e.message) || 'Could not get your slip. Please try again.', warn: true });
    } finally {
      setSlipBusy(null);
    }
  };

  if (data.advances.length === 0 && !message) return null;
  return (
    <div id="my-advances" className="bg-white rounded-2xl border border-amber-300 p-5 space-y-3 shadow-sm text-gray-900">
      <div className="flex items-center gap-3">
        <span className="w-12 h-12 rounded-2xl bg-amber-500 flex items-center justify-center shrink-0"><Banknote className="w-6 h-6 text-white" /></span>
        <div>
          <h3 className="text-xl font-black text-gray-900">My advances</h3>
          <p className="text-sm text-gray-600">Money Finance gave you for the work. Confirm you got it, then report what you spent.</p>
        </div>
      </div>
      {data.advances.map((a) => (
        <div key={a.id} className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-2">
          {a.status === 'waiting_confirm' && (
            <div className="text-sm font-semibold text-gray-900">Finance has given you {a.amount} for {a.purpose} - confirm that you received it.</div>
          )}
          {a.status === 'open' && (
            <div className="text-sm font-semibold text-gray-900">You hold {a.amount} for {a.purpose}. Please report what you spent by {plainDate(a.due_on)}.</div>
          )}
          {a.status === 'retirement_pending' && (
            <div className="text-sm font-semibold text-gray-900">You sent your report for {a.amount} ({a.purpose}). Finance will look at it.</div>
          )}
          {a.overdue && a.status !== 'retirement_pending' && <div className="text-sm font-bold text-red-700">This is {a.days_overdue ? `${a.days_overdue} day${a.days_overdue === 1 ? '' : 's'}` : ''} late.</div>}
          {a.send_back_note && a.status === 'open' && <div className="text-sm font-bold text-amber-900">Finance sent your report back: {a.send_back_note}</div>}
          {a.report_sent && a.report_adds_up !== undefined && (a.report_adds_up
            ? <div className="text-sm font-bold text-emerald-800">Your report adds up.</div>
            : <div className="text-sm font-bold text-red-700">Your report does not add up{a.report_difference_kobo ? ` (${formatKobo(Math.abs(a.report_difference_kobo))} ${a.report_difference_kobo > 0 ? 'not accounted for' : 'more than was given'})` : ''}. Finance may send it back with a question.</div>)}
          <div className="flex flex-wrap gap-2">
            {a.can_confirm && (
              <button onClick={() => confirm(a)} disabled={busy === a.id}
                className="h-11 px-4 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-extrabold disabled:opacity-60 flex items-center gap-2">
                {busy === a.id ? <Loader2 className="w-4 h-4 animate-spin" /> : null} Confirm I received it
              </button>
            )}
            {a.can_retire && (
              <button onClick={() => { setMessage(null); setReporting(a); }}
                className="h-11 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-extrabold">Report what you spent</button>
            )}
            {a.status !== 'waiting_confirm' && a.status !== 'cancelled' && (
              <button onClick={() => downloadSlip(a)} disabled={slipBusy !== null}
                className="h-11 px-4 rounded-lg bg-white border border-gray-300 text-gray-800 hover:bg-gray-50 text-sm font-extrabold disabled:opacity-60 flex items-center gap-2">
                {slipBusy === a.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Download my slip
              </button>
            )}
          </div>
        </div>
      ))}
      {message && <div className={`text-sm font-semibold ${message.warn ? 'text-red-700' : 'text-emerald-700'}`}>{message.text}</div>}
      {reporting && (
        <ReportForm title="Report what you spent" categories={data.expense_categories} advanceKobo={reporting.amount_kobo}
          confirmTitle="Send your report?" submitLabel="Review and send"
          confirmSentence={(spent, back) => `Send your report to Finance? You spent ${spent} and are handing back ${back} of the ${reporting.amount} you were given for ${reporting.purpose}.`}
          onSubmit={async (b) => {
            const r = await financeApi.reportMyAdvance(reporting.id, b);
            setMessage(r.report_adds_up === false
              ? { text: 'Your report was sent, but it does not add up. Finance may send it back with a question.', warn: true }
              : { text: 'Your report was sent and it adds up. Thank you.' });
            await load();
          }}
          onClose={() => setReporting(null)} />
      )}
    </div>
  );
};

export default MyAdvances;
