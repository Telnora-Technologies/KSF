import React from 'react';
import { SecDocument } from '../../services/api';
import { watDay } from './ui';

// One letter that is ready to send (an old one left "waiting" before letters were sent directly). The Secretary
// opens it and sends it. There is no Admin approval step any more.
const ApprovalRow: React.FC<{ doc: SecDocument; onOpen?: () => void }> = ({ doc, onOpen }) => (
  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2 text-gray-900">
    <button onClick={onOpen} className="text-left w-full">
      <div className="font-extrabold text-gray-900">{doc.subject}</div>
      <div className="text-sm text-gray-700">{doc.kind === 'memo' ? 'Memo' : 'Letter'}{doc.to ? ` to ${doc.to}` : ''} · written by {doc.creator_name} · {watDay(doc.updated_at)}</div>
    </button>
    {doc.body && <div className="text-sm text-gray-800 whitespace-pre-wrap line-clamp-4">{doc.body}</div>}
    <div className="text-xs font-bold text-amber-900">Ready to send. Open it to send it.</div>
  </div>
);

export default ApprovalRow;
