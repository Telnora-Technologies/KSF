import React, { useState } from 'react';
import { Download, Lock, Printer } from 'lucide-react';
import { financeApi, FinCategoryTotal } from '../../services/financeApi';
import { Async, Badge, Btn, Card, ConfirmDialog, Empty, ErrorBox, errMsg, Field, Good, inputCls, Modal, monthLabel, monthRange, Muted, Page, plainDate, recentMonths, Select, thisMonthWat, useLoad, useOnce, Warn, watWhen } from './ui';
import ChurchReport from './ChurchReport';

import { formatKobo as fmt } from './money';

// Reports: the monthly statement, spending by category, the audit pack (with a spreadsheet file), and closing a month.

const CategoryTable: React.FC<{ title: string; rows: FinCategoryTotal[]; total: string }> = ({ title, rows, total }) => (
  <div className="space-y-1">
    <div className="text-sm font-extrabold text-gray-800">{title}</div>
    {rows.length === 0 ? <Muted>Nothing.</Muted> : (
      <table className="w-full text-sm">
        <tbody>
          {rows.map((r) => <tr key={r.category_id} className="border-b border-gray-100"><td className="py-2">{r.name}</td><td className="py-2 text-right font-bold tabular-nums">{r.total}</td></tr>)}
          <tr><td className="py-2 font-extrabold">Total</td><td className="py-2 text-right font-extrabold tabular-nums">{total}</td></tr>
        </tbody>
      </table>
    )}
  </div>
);

const Statement: React.FC = () => {
  const [month, setMonth] = useState(thisMonthWat());
  const st = useLoad(() => financeApi.statement(month), [month]);
  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <Field label="Month"><Select value={month} onChange={(e) => setMonth(e.target.value)}>{recentMonths(24).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</Select></Field>
        <Btn kind="plain" onClick={() => window.print()}><Printer className="w-4 h-4" />Print</Btn>
      </div>
      <Async state={st}>{(s) => (
        <Card title={`Statement for ${monthLabel(s.month)}`} right={<Badge tone={s.status === 'closed' ? 'gray' : 'green'}>{s.status === 'closed' ? 'Closed' : 'Open'}</Badge>}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[480px]">
              <thead><tr className="text-left text-gray-600 border-b border-gray-200"><th className="py-2">Account</th><th className="py-2 text-right">Start</th><th className="py-2 text-right">In</th><th className="py-2 text-right">Out</th><th className="py-2 text-right">End</th></tr></thead>
              <tbody>{s.accounts.map((a) => (
                <tr key={a.account_id} className="border-b border-gray-100"><td className="py-2 font-bold">{a.name}</td><td className="py-2 text-right tabular-nums">{a.opening}</td><td className="py-2 text-right tabular-nums">{a.in}</td><td className="py-2 text-right tabular-nums">{a.out}</td><td className="py-2 text-right font-bold tabular-nums">{a.closing}</td></tr>
              ))}</tbody>
            </table>
          </div>
          {s.accounts.length === 0 && <Empty>No accounts.</Empty>}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <CategoryTable title="Money in, by kind" rows={s.income_by_category} total={fmt(s.income_kobo)} />
            <CategoryTable title="Money out, by kind" rows={s.expenses_by_category} total={fmt(s.expenses_kobo)} />
          </div>
          <Muted>A reversal is counted in the month it was made.</Muted>
        </Card>
      )}</Async>
    </div>
  );
};

const ByCategory: React.FC = () => {
  const r0 = monthRange(thisMonthWat());
  const [from, setFrom] = useState(r0.from);
  const [to, setTo] = useState(r0.to);
  const rep = useLoad(() => financeApi.byCategory(from, to), [from, to]);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 max-w-md">
        <Field label="From"><input type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} className={inputCls} /></Field>
        <Field label="To"><input type="date" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} className={inputCls} /></Field>
      </div>
      <Async state={rep}>{(r) => (
        <Card title={`${plainDate(r.from)} to ${plainDate(r.to)}`}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <CategoryTable title="Money in, by kind" rows={r.income} total={fmt(r.income_kobo)} />
            <CategoryTable title="Money out, by kind" rows={r.expenses} total={fmt(r.expenses_kobo)} />
          </div>
        </Card>
      )}</Async>
    </div>
  );
};

const AuditPack: React.FC = () => {
  const r0 = monthRange(thisMonthWat());
  const [from, setFrom] = useState(r0.from);
  const [to, setTo] = useState(r0.to);
  const pack = useLoad(() => financeApi.auditPack(from, to), [from, to]);
  const [error, setError] = useState('');
  const { busy, run } = useOnce();
  const download = () => run(async () => {
    setError('');
    try {
      const blob = await financeApi.auditPackCsv(from, to);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `finance-audit-pack-${from}-to-${to}.csv`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) { setError(errMsg(e)); }
  });
  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div className="grid grid-cols-2 gap-3 max-w-md flex-1">
          <Field label="From"><input type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} className={inputCls} /></Field>
          <Field label="To"><input type="date" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} className={inputCls} /></Field>
        </div>
        <Btn busy={busy} onClick={download}><Download className="w-4 h-4" />Download CSV</Btn>
      </div>
      <Muted>The audit pack lists every line in the period, including reversals, so an auditor can follow the whole story. The CSV file opens in Excel.</Muted>
      {error && <ErrorBox>{error}</ErrorBox>}
      <Async state={pack}>{(rows) => rows.length === 0 ? <Empty>There are no lines in this period.</Empty> : (
        <div className="overflow-x-auto bg-white rounded-xl border border-gray-200">
          <table className="w-full text-sm min-w-[720px]">
            <thead><tr className="text-left text-gray-600 border-b border-gray-200"><th className="p-2">Date</th><th className="p-2">Account</th><th className="p-2">Kind</th><th className="p-2">Who</th><th className="p-2">Category</th><th className="p-2 text-right">Amount</th><th className="p-2">Receipt</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className="border-b border-gray-100 align-top">
                <td className="p-2 whitespace-nowrap">{plainDate(r.date)}</td><td className="p-2">{r.account}</td><td className="p-2">{r.kind}{r.reverses_id ? ` (reverses ${r.reverses_id})` : ''}{r.reversed_by_id ? ' (reversed)' : ''}</td>
                <td className="p-2">{r.counterparty}</td><td className="p-2">{r.category}</td><td className="p-2 text-right tabular-nums whitespace-nowrap">{r.direction === 'in' ? '+' : '-'}{r.amount}</td>
                <td className="p-2">{r.receipt_number || (r.has_receipt ? 'Photo' : '')}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}</Async>
    </div>
  );
};

// What is still undone for a month, shown BEFORE it is closed. Closing is never refused because of these; they are only a reminder.
const ChecklistDialog: React.FC<{ month: string; canClose: boolean; onClose: () => void; onContinue: () => void }> = ({ month, canClose, onClose, onContinue }) => {
  const list = useLoad(() => financeApi.checklist(month), [month]);
  return (
    <Modal title={`Before closing ${monthLabel(month)}`} onClose={onClose} wide>
      <Async state={list}>{(c) => (
        <div className="space-y-3">
          {!c.ended && <Warn>{monthLabel(month)} has not ended yet, so it cannot be closed. This is how it looks so far.</Warn>}
          <Muted>{c.open_items === 0 ? 'Everything is done.' : `${c.open_items} thing${c.open_items === 1 ? ' is' : 's are'} still open. You can close the month anyway; this is only a reminder.`}</Muted>
          <ul className="space-y-2">
            {c.items.map((it) => (
              <li key={it.key} className={`rounded-lg border p-3 text-sm ${it.open ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}>
                <div className="font-extrabold">{it.open ? 'To do: ' : 'Done: '}{it.label}{it.open ? ` (${it.count})` : ''}</div>
                <div>{it.detail}</div>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            {canClose && c.ended && <Btn kind="red" className="flex-1" onClick={onContinue}>{c.open_items === 0 ? 'Continue to close the month' : 'Close the month anyway'}</Btn>}
            <Btn kind="plain" onClick={onClose}>{canClose && c.ended ? 'Not now' : 'Close this window'}</Btn>
          </div>
        </div>
      )}</Async>
    </Modal>
  );
};

const Months: React.FC = () => {
  const closed = useLoad(() => financeApi.months(), []);
  const [closing, setClosing] = useState<string | null>(null);
  const [checking, setChecking] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; warn?: boolean; list?: string[] } | null>(null);
  const now = thisMonthWat();
  return (
    <div className="space-y-4">
      {notice && (notice.warn ? <Warn>{notice.text}</Warn> : <Good>{notice.text}</Good>)}
      {notice?.list && notice.list.length > 0 && (
        <Warn>
          <div className="font-extrabold">These things were still open when the month was closed:</div>
          <ul className="list-disc pl-5">{notice.list.map((w, i) => <li key={i}>{w}</li>)}</ul>
        </Warn>
      )}
      <Muted>A month can be closed only after it has ended. Closing it locks it: no money can be dated into it any more.</Muted>
      <Async state={closed}>{(rows) => {
        const status = new Map(rows.map((m) => [m.month, m]));
        const months = recentMonths(14);
        return (
          <div className="space-y-2">{months.map((m) => {
            const c = status.get(m);
            const over = m < now;
            return (
              <div key={m} className="rounded-xl border border-gray-200 bg-white p-3 flex items-center justify-between gap-2 flex-wrap text-gray-900">
                <div>
                  <div className="font-extrabold">{monthLabel(m)}</div>
                  <div className="text-xs text-gray-600">{c ? `Closed ${watWhen(c.closed_at)}` : over ? 'Over, not closed yet' : 'Open (still running)'}</div>
                </div>
                {c ? <Badge tone="gray"><Lock className="w-3 h-3 inline" /> Closed</Badge> : over ? (
                  <div className="flex gap-2 flex-wrap"><Btn data-tour="fin.close_month_button" kind="plain" small onClick={() => setChecking(m)}>Close this month</Btn></div>
                ) : <div className="flex items-center gap-2 flex-wrap"><Badge tone="green">Open</Badge><Btn kind="plain" small onClick={() => setChecking(`view:${m}`)}>See the checklist</Btn></div>}
              </div>
            );
          })}</div>
        );
      }}</Async>
      {checking && (
        <ChecklistDialog month={checking.replace('view:', '')} canClose={!checking.startsWith('view:')} onClose={() => setChecking(null)}
          onContinue={() => { const m = checking; setChecking(null); setClosing(m); }} />
      )}
      {closing && (
        <ConfirmDialog
          title={`Close ${monthLabel(closing)}?`}
          text={`Close ${monthLabel(closing)}? After this, nothing can be dated into ${monthLabel(closing)}.`}
          detail="A closed month can never be opened again. If a mistake is found later, you correct it with a reversal, and the reversal is dated into the month that is open."
          confirm="Yes, close the month" kind="red" onClose={() => setClosing(null)}
          onConfirm={async () => {
            const r = await financeApi.closeMonth(closing);
            setClosing(null);
            setNotice(r.receipts_missing > 0 || (r.warnings && r.warnings.length > 0)
              ? { text: `${monthLabel(closing)} is closed.${r.receipts_missing > 0 ? ` ${r.receipts_missing} payment${r.receipts_missing === 1 ? ' still has' : 's still have'} no receipt, so please keep chasing ${r.receipts_missing === 1 ? 'it' : 'them'}.` : ''}`, warn: true, list: r.warnings }
              : { text: `${monthLabel(closing)} is closed.` });
            closed.reload();
          }} />
      )}
    </div>
  );
};

const TABS = [['statement', 'Monthly statement'], ['church', 'Report for Koinonia Global'], ['category', 'By category'], ['pack', 'Audit pack'], ['months', 'Months']] as const;

const FinanceReports: React.FC = () => {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('statement');
  return (
    <Page title="Reports" subtitle="The account for the church, month by month.">
      <div data-tour="fin.reports_tabs" className="flex gap-2 flex-wrap" role="tablist">
        {TABS.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-[44px] px-4 rounded-lg text-sm font-extrabold ${tab === k ? 'bg-indigo-600 text-white' : 'bg-white border border-gray-300 text-gray-800'}`}>{l}</button>
        ))}
      </div>
      {tab === 'statement' && <Statement />}
      {tab === 'church' && <ChurchReport />}
      {tab === 'category' && <ByCategory />}
      {tab === 'pack' && <AuditPack />}
      {tab === 'months' && <Months />}
    </Page>
  );
};

export default FinanceReports;
