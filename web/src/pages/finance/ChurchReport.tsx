import React, { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { financeApi, FinChurchReport } from '../../services/financeApi';
import { Async, Badge, Btn, Card, ErrorBox, errMsg, Field, monthLabel, Muted, plainDate, recentMonths, Select, thisMonthWat, useLoad, useOnce, Warn } from './ui';
import { clampPercent } from './money';

// The account for Koinonia Global: a month, a quarter or a year, shown as a clean page that matches the printable page
// and the spreadsheet the server makes. The figures are the server's own; this screen only lays them out.

const quarters = (n = 8): string[] => {
  const [y, m] = thisMonthWat().split('-').map(Number);
  let year = y; let q = Math.ceil(m / 3);
  const out: string[] = [];
  for (let i = 0; i < n; i++) { out.push(`${year}-Q${q}`); q -= 1; if (q === 0) { q = 4; year -= 1; } }
  return out;
};
const years = (n = 6): string[] => { const y = Number(thisMonthWat().slice(0, 4)); return Array.from({ length: n }, (_, i) => String(y - i)); };
const periodWord = (p: string): string => (/^\d{4}-Q[1-4]$/.test(p) ? `${p.slice(5)} ${p.slice(0, 4)}` : /^\d{4}$/.test(p) ? p : monthLabel(p));

const Table: React.FC<{ head: string[]; rows: React.ReactNode[][]; right?: number[] }> = ({ head, rows, right = [] }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-sm min-w-[420px] text-gray-900">
      <thead><tr className="text-left text-gray-600 border-b border-gray-200">{head.map((h, i) => <th key={h} className={`py-2 pr-2 ${right.includes(i) ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-gray-100">{r.map((c, j) => <td key={j} className={`py-2 pr-2 ${right.includes(j) ? 'text-right tabular-nums' : ''}`}>{c}</td>)}</tr>)}</tbody>
    </table>
  </div>
);

const Report: React.FC<{ r: FinChurchReport }> = ({ r }) => {
  const alloc = r.allocation;
  return (
    <div className="space-y-4">
      <Card title={r.title} right={<Badge tone={r.status === 'closed' ? 'gray' : r.status === 'open' ? 'green' : 'amber'}>{r.status === 'closed' ? 'Closed' : r.status === 'open' ? 'Open' : 'Partly closed'}</Badge>}>
        <Muted>Made on {plainDate(r.generated_on)}. {r.status !== 'closed' ? 'Some of this period is still open, so figures can still change.' : 'Every month in this period is closed.'}</Muted>
        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-lg bg-gray-50 p-3"><div className="text-xs text-gray-600">Opening balance</div><div className="text-lg font-extrabold tabular-nums text-gray-900">{r.opening}</div></div>
          <div className="rounded-lg bg-gray-50 p-3"><div className="text-xs text-gray-600">Closing balance</div><div className="text-lg font-extrabold tabular-nums text-gray-900">{r.closing}</div></div>
        </div>
        <Table head={['Account', 'Start', 'In', 'Out', 'End']} right={[1, 2, 3, 4]}
          rows={r.accounts.map((a) => [<b key="n">{a.name}</b>, a.opening, a.in, a.out, <b key="e">{a.closing}</b>])} />
        <Muted>"In" and "Out" count every movement, including transfers between accounts and advances being given and settled.</Muted>
      </Card>

      <Card title="The church allocation">
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg bg-gray-50 p-2"><div className="text-xs text-gray-600">Promised</div><div className="font-extrabold tabular-nums text-gray-900">{alloc.promised}</div></div>
          <div className="rounded-lg bg-gray-50 p-2"><div className="text-xs text-gray-600">Received</div><div className="font-extrabold tabular-nums text-gray-900">{alloc.received}</div></div>
          <div className="rounded-lg bg-gray-50 p-2"><div className="text-xs text-gray-600">Used (all spending)</div><div className="font-extrabold tabular-nums text-gray-900">{alloc.used}</div></div>
        </div>
        {alloc.received_kobo > 0 && (
          <div className="space-y-1">
            <div className="h-3 rounded-full bg-gray-200 overflow-hidden"><div className="h-full bg-indigo-600" style={{ width: `${clampPercent(alloc.used_percent_of_received)}%` }} /></div>
            <div className="text-sm text-gray-800">{alloc.used_percent_of_received}% of what was received has been used.</div>
          </div>
        )}
      </Card>

      <Card title="Money in and money out">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <div className="text-sm font-extrabold text-gray-800 mb-1">Money in, by kind</div>
            {r.income_by_category.length === 0 ? <Muted>Nothing.</Muted> : <Table head={['Kind', 'Total']} right={[1]} rows={[...r.income_by_category.map((c) => [c.name, c.total]), [<b key="t">Total</b>, <b key="v">{r.income}</b>]]} />}
          </div>
          <div>
            <div className="text-sm font-extrabold text-gray-800 mb-1">Money out, by kind</div>
            {r.expenses_by_category.length === 0 ? <Muted>Nothing.</Muted> : <Table head={['Kind', 'Total']} right={[1]} rows={[...r.expenses_by_category.map((c) => [c.name, c.total]), [<b key="t">Total</b>, <b key="v">{r.expenses}</b>]]} />}
          </div>
        </div>
        {!!r.count_adjustments_kobo && <Muted>Cash counts found a net difference of {r.count_adjustments}. It is not counted as income or spending.</Muted>}
      </Card>

      <Card title="Budget and what was really spent">
        {r.budget_vs_actual.length === 0 ? <Muted>No budgets were set for this period.</Muted> : (
          <Table head={['Kind', 'Budget', 'Spent', 'Left', '%']} right={[1, 2, 3, 4]}
            rows={r.budget_vs_actual.map((b) => [b.category, b.budget, b.spent, <span key="l" className={b.left_kobo < 0 ? 'text-red-700 font-bold' : ''}>{b.left}</span>, `${b.percent}%`])} />
        )}
      </Card>

      <Card title="Advances not yet settled">
        {r.advances_outstanding.length === 0 ? <Muted>No advances were outstanding at the end of this period.</Muted> : (
          <>
            <Table head={['Person', 'Amount', 'Given', 'Due']} right={[1]} rows={r.advances_outstanding.map((a) => [a.person, a.amount, plainDate(a.given_on), plainDate(a.due_on)])} />
            <div className="text-sm font-extrabold text-gray-900">Total outstanding: {r.advances_outstanding_total}</div>
          </>
        )}
      </Card>

      <Card title="Receipts and signatures">
        <div className="text-sm text-gray-900">{r.receipt_numbers.count === 0 ? 'No income receipts were issued in this period.' : `${r.receipt_numbers.count} income receipt${r.receipt_numbers.count === 1 ? '' : 's'} issued, from ${r.receipt_numbers.first} to ${r.receipt_numbers.last}.`}</div>
        {r.signatures.length === 0 ? <Muted>No Finance holder is on record.</Muted> : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            {r.signatures.map((s, i) => (
              <div key={i} className="border-t-2 border-gray-400 pt-1 text-sm text-gray-900"><b>{s.name}</b><div className="text-xs text-gray-600">{s.role}</div></div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};

const ChurchReport: React.FC = () => {
  const [kind, setKind] = useState<'month' | 'quarter' | 'year'>('month');
  const [month, setMonth] = useState(thisMonthWat());
  const [quarter, setQuarter] = useState(quarters(1)[0]);
  const [year, setYear] = useState(years(1)[0]);
  const period = kind === 'month' ? month : kind === 'quarter' ? quarter : year;
  const rep = useLoad(() => financeApi.churchReport(period), [period]);
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState(false);
  const print = useOnce();
  const csv = useOnce();

  // The printable page needs the sign-in header, so it is fetched here and shown from a temporary local address.
  const openPrintable = () => print.run(async () => {
    setError(''); setBlocked(false);
    const win = window.open('', '_blank');
    try {
      const blob = await financeApi.churchReportFile(period, 'html');
      const url = URL.createObjectURL(new Blob([blob], { type: 'text/html;charset=utf-8' }));
      if (!win) { setBlocked(true); URL.revokeObjectURL(url); return; }
      win.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) { win?.close(); setError(errMsg(e)); }
  });
  const downloadCsv = () => csv.run(async () => {
    setError('');
    try {
      const blob = await financeApi.churchReportFile(period, 'csv');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `account-for-koinonia-global-${period}.csv`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) { setError(errMsg(e)); }
  });

  return (
    <div className="space-y-4">
      <Muted>The account of the department's money for Koinonia Global. Choose the period, read it here, then open the printable page to print or save it, or download the spreadsheet.</Muted>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
        <Field label="Report for a">
          <Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}><option value="month">Month</option><option value="quarter">Quarter (3 months)</option><option value="year">Whole year</option></Select>
        </Field>
        {kind === 'month' && <Field label="Which month?"><Select value={month} onChange={(e) => setMonth(e.target.value)}>{recentMonths(36).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</Select></Field>}
        {kind === 'quarter' && <Field label="Which quarter?"><Select value={quarter} onChange={(e) => setQuarter(e.target.value)}>{quarters(12).map((q) => <option key={q} value={q}>{periodWord(q)}</option>)}</Select></Field>}
        {kind === 'year' && <Field label="Which year?"><Select value={year} onChange={(e) => setYear(e.target.value)}>{years().map((y) => <option key={y} value={y}>{y}</option>)}</Select></Field>}
      </div>
      <div className="flex gap-2 flex-wrap">
        <Btn busy={print.busy} onClick={openPrintable}><Printer className="w-4 h-4" />Open printable page</Btn>
        <Btn kind="plain" busy={csv.busy} onClick={downloadCsv}><Download className="w-4 h-4" />Download CSV</Btn>
      </div>
      {blocked && <Warn>Your browser blocked the new window. Allow pop-ups for this site, then press the button again.</Warn>}
      {error && <ErrorBox>{error}</ErrorBox>}
      <Async state={rep}>{(r) => <Report r={r} />}</Async>
    </div>
  );
};

export default ChurchReport;
