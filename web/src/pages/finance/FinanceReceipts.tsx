import React from 'react';
import { financeApi } from '../../services/financeApi';
import { AddReceiptButton, Async, Empty, Page, useLoad } from './ui';
import EntryRow from './EntryRow';

// Receipts to chase: payments that still have no receipt photo, oldest first.
const FinanceReceipts: React.FC = () => {
  const list = useLoad(() => financeApi.missingReceipts(), []);
  return (
    <Page title="Receipts to chase" subtitle="Payments that still have no receipt photo, oldest first. Add the photo as soon as you have it.">
      <Async state={list}>{(rows) => rows.length === 0 ? <Empty>Well done. Every payment has its receipt.</Empty> : (
        <div className="space-y-2">
          {rows.map((e) => (
            <EntryRow key={e.id} e={e} actions={<AddReceiptButton onSend={async (d) => { await financeApi.addReceipt(e.id, d); list.reload(); }} />} />
          ))}
        </div>
      )}</Async>
    </Page>
  );
};

export default FinanceReceipts;
