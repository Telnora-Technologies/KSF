import React, { useCallback, useEffect, useRef, useState } from 'react';
import { secretariatApi, SecMyLetter, SecMyLetterFull } from '../../services/api';
import { Badge, Btn, ErrorBox, Modal, Spinner, errMsg, watDay } from '../../pages/secretariat/ui';

// "Letters for me": the letters, memos and circulars the Secretary sent to this person. Open to every role, so it
// is a pop-up that works inside any dashboard (the "For you" card opens it, and so does a tap on the notification).
// Unread first, then the newest. Tap one to read it in full; opening it marks it read.

const kindName = (k: string) => (k === 'circular' ? 'Circular' : k === 'memo' ? 'Memo' : 'Letter');

const LettersForMe: React.FC<{ onClose: () => void; openId?: number; onChanged?: () => void }> = ({ onClose, openId, onChanged }) => {
  const [items, setItems] = useState<SecMyLetter[] | null>(null);
  const [error, setError] = useState('');
  const [reading, setReading] = useState<SecMyLetterFull | null>(null);
  const [opening, setOpening] = useState<number | null>(null);
  // The parent may pass a new onChanged function on every draw; the latest one is kept here so opening a letter
  // never depends on it (it used to open the letter again and again).
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;
  const openedFromNotice = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await secretariatApi.myLetters();
      const list = r.success && r.data && Array.isArray(r.data.items) ? r.data.items : [];
      setItems([...list].sort((a, b) => Number(a.read) - Number(b.read) || b.sealed_at.localeCompare(a.sealed_at)));
      setError('');
    } catch (e) { setError(errMsg(e, 'Could not open your letters.')); }
  }, []);

  const open = useCallback(async (id: number) => {
    setOpening(id); setError('');
    try {
      const r = await secretariatApi.myLetter(id);
      if (!r.success || !r.data) throw new Error(r.message || 'That letter was not found.');
      setReading(r.data);
      setItems((cur) => (cur ? cur.map((x) => (x.id === id ? { ...x, read: true } : x)) : cur));
      onChangedRef.current?.();
    } catch (e) { setError(errMsg(e, 'That letter was not found.')); } finally { setOpening(null); }
  }, []);

  useEffect(() => { load(); }, [load]);
  // A letter asked for from outside (a tapped notification) opens once, however often the parent draws again.
  useEffect(() => {
    if (!openId || openedFromNotice.current === openId) return;
    openedFromNotice.current = openId;
    open(openId);
  }, [openId, open]);

  if (reading) {
    return (
      <Modal title={reading.subject} onClose={onClose} wide>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="indigo">{kindName(reading.kind)}</Badge>
          {reading.ref_code && <Badge tone="gray">{reading.ref_code}</Badge>}
        </div>
        <div className="text-xs text-gray-600">From {reading.from} · {watDay(reading.sealed_at)}</div>
        {reading.to && <div className="text-sm text-gray-800 whitespace-pre-wrap">To: {reading.to}</div>}
        <div className="text-sm text-gray-900 whitespace-pre-wrap">{reading.body}</div>
        <Btn full onClick={onClose}>Close</Btn>
      </Modal>
    );
  }

  return (
    <Modal title="Letters for me" onClose={onClose} wide>
      {items === null && !error && <Spinner />}
      {error && <ErrorBox onRetry={load}>{error}</ErrorBox>}
      {items && items.length === 0 && <div className="text-sm text-gray-700 py-4 text-center">No letters have been sent to you.</div>}
      {(items ?? []).map((l) => (
        <button key={l.id} data-tour={items && items[0]?.id === l.id ? 'letters.first_letter' : undefined} onClick={() => open(l.id)} disabled={opening === l.id}
          className={`w-full text-left rounded-xl border p-3 min-h-[56px] space-y-1 ${l.read ? 'border-gray-200 bg-white' : 'border-indigo-300 bg-indigo-50'}`}>
          <div className="flex items-start justify-between gap-2">
            <div className={`text-sm text-gray-900 ${l.read ? 'font-semibold' : 'font-extrabold'}`}>{l.subject}</div>
            {!l.read && <Badge tone="indigo">New</Badge>}
          </div>
          <div className="text-xs text-gray-700">{kindName(l.kind)} · From {l.from} · {watDay(l.sealed_at)}{l.ref_code ? ` · ${l.ref_code}` : ''}</div>
          {l.preview && <div className="text-xs text-gray-600 line-clamp-2">{l.preview}</div>}
        </button>
      ))}
      <Btn full kind="plain" onClick={onClose}>Close</Btn>
    </Modal>
  );
};

export default LettersForMe;
