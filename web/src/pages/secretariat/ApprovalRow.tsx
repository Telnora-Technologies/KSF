import React, { useState } from 'react';
import { secretariatApi, SecDocument } from '../../services/api';
import { Btn, ErrorBox, Good, ReasonDialog, errMsg, watDay } from './ui';

// One letter waiting for the Admin. Only the Admin sees the buttons: Approve (numbers, seals and sends it) or
// Send back (with a note, so the Secretary knows what to change).
const ApprovalRow: React.FC<{ doc: SecDocument; isAdmin: boolean; onOpen?: () => void; onChanged: () => void }> = ({ doc, isAdmin, onOpen, onChanged }) => {
  const [busy, setBusy] = useState(false);
  const [back, setBack] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const approve = async () => {
    setBusy(true); setError('');
    try {
      const r = await secretariatApi.approveDocument(doc.id);
      setDone(r.message || 'Approved.');
      onChanged();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2 text-gray-900">
      <button onClick={onOpen} className="text-left w-full">
        <div className="font-extrabold text-gray-900">{doc.subject}</div>
        <div className="text-sm text-gray-700">{doc.kind === 'memo' ? 'Memo' : 'Letter'}{doc.to ? ` to ${doc.to}` : ''} · written by {doc.creator_name} · {watDay(doc.updated_at)}</div>
      </button>
      {doc.body && <div className="text-sm text-gray-800 whitespace-pre-wrap line-clamp-4">{doc.body}</div>}
      {error && <ErrorBox>{error}</ErrorBox>}
      {done && <Good>{done}</Good>}
      {isAdmin && !done && (
        <div className="flex gap-2">
          <Btn kind="green" busy={busy} onClick={approve} className="flex-1">Approve</Btn>
          <Btn kind="plain" onClick={() => setBack(true)}>Send back</Btn>
        </div>
      )}
      {!isAdmin && <div className="text-xs font-bold text-amber-900">Waiting for the Admin to approve it.</div>}
      {back && (
        <ReasonDialog title="Send it back" label="What should the Secretary change?" confirm="Send back" kind="primary"
          onClose={() => setBack(false)}
          onSubmit={async (note) => { await secretariatApi.returnDocument(doc.id, note); onChanged(); }} />
      )}
    </div>
  );
};

export default ApprovalRow;
