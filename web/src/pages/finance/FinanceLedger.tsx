import React, { useEffect, useState } from 'react';
import { Search, Undo2 } from 'lucide-react';
import { financeApi, FinEntry } from '../../services/financeApi';
import { Async, Btn, Empty, Field, inputCls, KIND_WORDS, monthLabel, Page, ReasonDialog, recentMonths, Select, useLoad, useLookups, Good } from './ui';
import EntryRow from './EntryRow';
import { DocumentButton } from './documents';
import Pager from './Pager';
import { useFinNav } from './nav';

// The ledger: every line, newest first. Filter by account, category, project, month, kind or words.
// Nothing here can be changed or deleted. "Reverse" adds a matching line with the reason.

const REASON_CHIPS = ['Entered by mistake', 'Wrong amount', 'Wrong account'];
const KIND_FILTER: [string, string][] = [['', 'All kinds'], ...(['opening', 'income', 'expense', 'transfer_in', 'transfer_out', 'reversal'] as const).map((k) => [k, KIND_WORDS[k]] as [string, string])];

const FinanceLedger: React.FC = () => {
  const { param } = useFinNav();
  const lk = useLookups(true);
  const [account, setAccount] = useState(param('account'));
  const [category, setCategory] = useState('');
  const [project, setProject] = useState('');
  const [month, setMonth] = useState('');
  const [kind, setKind] = useState('');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [reversing, setReversing] = useState<FinEntry | null>(null);
  const [notice, setNotice] = useState('');

  // Search runs a moment after typing stops.
  useEffect(() => { const t = setTimeout(() => { setQ(text.trim()); setPage(1); }, 350); return () => clearTimeout(t); }, [text]);

  const list = useLoad(() => financeApi.ledger({
    account: account ? Number(account) : undefined, category: category ? Number(category) : undefined,
    project: project ? Number(project) : undefined, month: month || undefined, kind: kind || undefined, q: q || undefined, page, limit: 25,
  }), [account, category, project, month, kind, q, page]);

  const change = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLSelectElement>) => { set(e.target.value); setPage(1); };
  const filtersOn = !!(account || category || project || month || kind || q);

  return (
    <Page title="Ledger" subtitle="Every line of money, newest first. Nothing is ever deleted here.">
      {notice && <Good>{notice}</Good>}

      <div data-tour="fin.ledger_filters" className="bg-white rounded-2xl border border-gray-200 p-3 sm:p-4 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search a name (who was paid or who gave)" className={`${inputCls} pl-9`} aria-label="Search the ledger" />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          <Field label="Account">
            <Select value={account} onChange={change(setAccount)}>
              <option value="">All accounts</option>
              {lk.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}{a.active ? '' : ' (switched off)'}</option>)}
            </Select>
          </Field>
          <Field label="Category">
            <Select value={category} onChange={change(setCategory)}>
              <option value="">All categories</option>
              {lk.allCategories.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.kind === 'income' ? 'in' : 'out'})</option>)}
            </Select>
          </Field>
          <Field label="Project">
            <Select value={project} onChange={change(setProject)}>
              <option value="">All projects</option>
              {lk.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
          <Field label="Month">
            <Select value={month} onChange={change(setMonth)}>
              <option value="">Any month</option>
              {recentMonths(24).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </Select>
          </Field>
          <Field label="Kind of line">
            <Select value={kind} onChange={change(setKind)}>
              {KIND_FILTER.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </Field>
          {filtersOn && (
            <div className="flex items-end">
              <Btn kind="plain" full onClick={() => { setAccount(''); setCategory(''); setProject(''); setMonth(''); setKind(''); setText(''); setQ(''); setPage(1); }}>Clear the filters</Btn>
            </div>
          )}
        </div>
      </div>

      <Async state={list}>{(p) => (
        p.items.length === 0 ? <Empty>{filtersOn ? 'Nothing matches those filters.' : 'The ledger is empty. Add an account with an opening balance, or record money in.'}</Empty> : (
          <div className="space-y-2">
            <div className="text-sm text-gray-600">{p.total} line{p.total === 1 ? '' : 's'}</div>
            {p.items.map((e) => (
              <EntryRow key={e.id} e={e} showReceipt
                actions={(e.kind === 'income' || e.kind === 'expense' || !e.reversed) ? <>
                  {!e.reversed && e.kind !== 'reversal' && <Btn data-tour="fin.ledger_reverse" kind="plain" small onClick={() => setReversing(e)}><Undo2 className="w-4 h-4" />Reverse</Btn>}
                  {e.kind === 'income' && <DocumentButton kind="receipt" id={e.id} label="Document" />}
                  {e.kind === 'expense' && <DocumentButton kind="voucher" id={e.id} label="Document" />}
                </> : undefined} />
            ))}
            <Pager page={p.page} limit={p.limit} total={p.total} onPage={setPage} />
          </div>
        )
      )}</Async>

      {reversing && (
        <ReasonDialog
          title="Reverse this line"
          sentence="This does not delete anything: a matching reverse line is added with your reason."
          label={`Why are you reversing ${reversing.amount} (${reversing.counterparty || KIND_WORDS[reversing.kind]})?`}
          confirm="Reverse it" chips={REASON_CHIPS} min={3} max={200}
          onClose={() => setReversing(null)}
          onSubmit={async (reason) => {
            await financeApi.reverse(reversing.id, reason);
            setNotice('Done. A reverse line was added with your reason. The first line stays in the ledger, marked as reversed.');
            list.reload();
          }}
        />
      )}
    </Page>
  );
};

export default FinanceLedger;
