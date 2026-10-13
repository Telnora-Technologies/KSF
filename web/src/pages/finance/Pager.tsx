import React from 'react';
import { Btn } from './ui';

/** Previous / Next with "Page 2 of 7". */
const Pager: React.FC<{ page: number; limit: number; total: number; onPage: (p: number) => void }> = ({ page, limit, total, onPage }) => {
  const pages = Math.max(1, Math.ceil(total / Math.max(1, limit)));
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-2">
      <Btn kind="plain" small disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Btn>
      <span className="text-sm font-bold text-gray-700">Page {page} of {pages}</span>
      <Btn kind="plain" small disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Btn>
    </div>
  );
};

export default Pager;
