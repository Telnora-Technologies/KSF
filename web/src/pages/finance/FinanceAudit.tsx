import React, { useState } from 'react';
import { financeApi } from '../../services/financeApi';
import { Async, Empty, Page, useLoad, watWhen } from './ui';
import Pager from './Pager';

// Finance's own audit trail: who did what, and when. Read-only; only the Finance holders can see it.
const FinanceAudit: React.FC = () => {
  const [page, setPage] = useState(1);
  const list = useLoad(() => financeApi.audit(page, 50), [page]);
  return (
    <Page title="Audit trail" subtitle="Everything done in Finance, with who did it. Nobody can change or remove these lines.">
      <Async state={list}>{(p) => p.items.length === 0 ? <Empty>Nothing has been done in Finance yet.</Empty> : (
        <div className="space-y-2">
          {p.items.map((a) => (
            <div key={a.id} className="rounded-xl border border-gray-200 bg-white p-3 text-gray-900">
              <div className="flex items-start justify-between gap-2 flex-wrap">
                <div className="font-extrabold">{a.action}</div>
                <div className="text-xs text-gray-600">{watWhen(a.created_at)}</div>
              </div>
              {a.details && <div className="text-sm text-gray-700 break-words">{a.details}</div>}
              <div className="text-xs text-gray-500">By {a.user_name || 'someone'}</div>
            </div>
          ))}
          <Pager page={p.page} limit={p.limit} total={p.total} onPage={setPage} />
        </div>
      )}</Async>
    </Page>
  );
};

export default FinanceAudit;
