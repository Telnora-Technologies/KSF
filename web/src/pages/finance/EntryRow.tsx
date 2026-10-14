import React from 'react';
import { FinEntry } from '../../services/financeApi';
import { Badge, kindWord, plainDate, ReceiptLink } from './ui';

// One ledger line, written the same way everywhere (dashboard, ledger, money in, payments).
const EntryRow: React.FC<{ e: FinEntry; actions?: React.ReactNode; showReceipt?: boolean }> = ({ e, actions, showReceipt }) => {
  const isIn = e.direction === 'in';
  const who = e.counterparty || (e.kind === 'opening' ? 'Opening balance' : e.kind.startsWith('transfer') ? 'Transfer' : e.kind === 'reversal' ? 'Reversal' : '');
  return (
    <div className={`rounded-xl border p-3 sm:p-4 bg-white text-gray-900 ${e.reversed ? 'border-gray-200 opacity-80' : 'border-gray-200'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`font-extrabold text-base ${e.reversed ? 'line-through text-gray-500' : 'text-gray-900'}`}>{who || kindWord(e.kind)}</span>
            <Badge tone={e.kind === 'reversal' ? 'amber' : isIn ? 'green' : 'gray'}>{kindWord(e.kind)}</Badge>
            {e.reversed && <Badge tone="amber">Reversed</Badge>}
            {e.receipt_missing && <Badge tone="red">Receipt missing</Badge>}
            {e.receipt_number && <span data-tour="fin.receipt_number"><Badge tone="blue">{e.receipt_number}</Badge></span>}
          </div>
          <div className="text-sm text-gray-600">
            {plainDate(e.occurred_on || e.created_at?.slice(0, 10))} &middot; {e.account_name || 'Account'}
            {e.category_name ? <> &middot; {e.category_name}</> : null}
            {e.project_name ? <> &middot; {e.project_name}</> : null}
          </div>
          {(e.note || e.reference) && <div className="text-sm text-gray-700">{e.note}{e.note && e.reference ? ' - ' : ''}{e.reference ? `Ref: ${e.reference}` : ''}</div>}
          {e.receipt_missing && e.receipt_due_on && <div className="text-xs font-semibold text-red-700">Receipt due by {plainDate(e.receipt_due_on)}</div>}
          {e.created_by_name && <div className="text-xs text-gray-500">Recorded by {e.created_by_name}</div>}
          {showReceipt && e.has_receipt && <ReceiptLink url={e.receipt_url} />}
        </div>
        <div className={`text-right font-extrabold text-lg tabular-nums shrink-0 ${isIn ? 'text-emerald-700' : 'text-gray-900'}`}>
          {isIn ? '+' : '-'}{e.amount}
        </div>
      </div>
      {actions && <div className="mt-3 flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
};

export default EntryRow;
