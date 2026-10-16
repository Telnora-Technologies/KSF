import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { financeApi, FinDocRow } from '../../services/financeApi';
import { Async, Badge, Btn, Empty, ErrorBox, Field, inputCls, Modal, Muted, Page, plainDate, Select, useLoad, watWhen } from './ui';
import Pager from './Pager';
import { DOC_KIND_WORDS, DocumentButton, docMoney, fileNameFor, PdfButtons, PreviewFields, rowStatus, statusBadge } from './documents';
import { ConfirmLinkPanel, confirmChip } from './confirmLink';

// Documents: every official receipt, payment voucher and advance slip that was issued, newest first.
// "Print again" opens the same PDF as before (nothing new is issued). "Issue another copy" makes a new copy marked DUPLICATE.

const KINDS: [string, string][] = [['', 'All documents'], ['receipt', 'Official receipts'], ['voucher', 'Payment vouchers'], ['advance', 'Advance slips']];

/** The line or advance the document is about, and its newest copy (that is the one "Print again" opens). */
const sourceOf = (r: FinDocRow): number | undefined => r.subject_id;
const issueOf = (r: FinDocRow): number | undefined => r.last_issue_id;

const DocDetail: React.FC<{ row: FinDocRow; onClose: () => void; onChanged: () => void }> = ({ row, onClose, onChanged }) => {
  const src = sourceOf(row);
  const issue = issueOf(row);
  const pv = useLoad(async () => (src ? financeApi.documentPreview(row.kind, src) : Promise.reject(new Error('This document cannot be opened from here.'))), [row.kind, src]);
  return (
    <Modal title={`${DOC_KIND_WORDS[row.kind]} ${row.number}`} onClose={onClose} wide>
      <div className="flex flex-wrap gap-2 items-center">
        {statusBadge(rowStatus(row), row.copies)}
        <span className="text-sm text-gray-700">{row.copies} cop{row.copies === 1 ? 'y' : 'ies'} issued &middot; last on {watWhen(row.last_issued_at || row.issued_at)}</span>
      </div>
      {pv.loading && !pv.data ? <Muted>Loading...</Muted> : pv.error ? <ErrorBox onRetry={pv.reload}>{pv.error}</ErrorBox> : pv.data && <PreviewFields p={pv.data} />}
      {src && issue ? (
        <div className="space-y-3">
          <PdfButtons name={fileNameFor(row.number, row.kind)} openLabel="Print again" fetchPdf={() => financeApi.documentPdf(row.kind, src, issue)} />
          <ConfirmLinkPanel kind={row.kind} id={src} party={row.party_name} cancelled={row.cancelled} onChanged={onChanged} />
          <div className="border-t border-gray-200 pt-3 space-y-1">
            <Muted>Need another one? A new copy is marked DUPLICATE and recorded in Finance's private record.</Muted>
            <DocumentButton kind={row.kind} id={src} label="Issue another copy" onIssued={onChanged} />
          </div>
        </div>
      ) : null}
    </Modal>
  );
};

const FinanceDocuments: React.FC = () => {
  const [kind, setKind] = useState('');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<FinDocRow | null>(null);

  useEffect(() => { const t = setTimeout(() => { setQ(text.trim()); setPage(1); }, 350); return () => clearTimeout(t); }, [text]);
  const list = useLoad(() => financeApi.documents({ kind: kind || undefined, q: q || undefined, from: from || undefined, to: to || undefined, page, limit: 25 }), [kind, q, from, to, page]);
  const filtersOn = !!(kind || q || from || to);
  const badRange = !!(from && to && from > to);

  return (
    <Page title="Documents" subtitle="Official receipts, payment vouchers and advance slips that have been issued.">
      <div className="bg-white rounded-2xl border border-gray-200 p-3 sm:p-4 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search a name or a number" className={`${inputCls} pl-9`} aria-label="Search the documents" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="Kind of document">
            <Select value={kind} onChange={(e) => { setKind(e.target.value); setPage(1); }}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          </Field>
          <Field label="From"><input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className={inputCls} /></Field>
          <Field label="To"><input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className={inputCls} /></Field>
        </div>
        {badRange && <ErrorBox>The "From" day must not be after the "To" day.</ErrorBox>}
        {filtersOn && <Btn kind="plain" small onClick={() => { setKind(''); setText(''); setQ(''); setFrom(''); setTo(''); setPage(1); }}>Clear the filters</Btn>}
      </div>

      <Async state={list}>{(p) => (
        p.items.length === 0 ? <Empty>{filtersOn ? 'Nothing matches those filters.' : 'No document has been issued yet. Issue an official receipt from Money in, a payment voucher from Payments, or an advance slip from Advances.'}</Empty> : (
          <div data-tour="fin.documents_list" className="space-y-2">
            <div className="text-sm text-gray-600">{p.total} document{p.total === 1 ? '' : 's'}</div>
            {p.items.map((r, i) => (
              <button key={`${r.kind}-${issueOf(r) ?? r.number}-${i}`} type="button" onClick={() => setOpen(r)}
                className="w-full text-left rounded-xl border border-gray-200 bg-white p-3 sm:p-4 text-gray-900 hover:bg-gray-50 min-h-[44px]">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-base">{r.number}</span>
                      <Badge tone="blue">{DOC_KIND_WORDS[r.kind] || r.kind}</Badge>
                      {statusBadge(rowStatus(r), r.copies)}
                      {confirmChip(r.payee_confirmation, r.party_name)}
                    </div>
                    <div className="text-sm text-gray-800">{r.party_name}</div>
                    <div className="text-xs text-gray-600">{plainDate(r.issued_at?.slice(0, 10))} &middot; {r.copies} cop{r.copies === 1 ? 'y' : 'ies'} issued</div>
                  </div>
                  <div className="font-extrabold text-lg tabular-nums shrink-0">{docMoney(r.amount, r.amount_kobo)}</div>
                </div>
              </button>
            ))}
            <Pager page={p.page} limit={p.limit} total={p.total} onPage={setPage} />
          </div>
        )
      )}</Async>

      {open && <DocDetail row={open} onClose={() => setOpen(null)} onChanged={list.reload} />}
    </Page>
  );
};

export default FinanceDocuments;
