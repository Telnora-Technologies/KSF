import React, { useState } from 'react';
import { broadcastApi } from '../../services/api';
import type { ApiBroadcast, ApiBroadcastReceipt } from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import { Btn, Card, Empty, ErrorBox, Field, Good, Modal, Muted, Page, Spinner, errMsg, inputCls, textareaCls, useLoad, watWhen } from './ui';

// "Announce to everyone": the Secretary sends an ordinary message (never an emergency alert) to every person in
// KSF through the Broadcast Hub. It appears in everyone's messages. Only "Everyone" is offered. The Secretary sees
// the announcements sent by this account, who has read them, and can take one back while nobody has read it.
// A Notice is different: it has a read list (see the Notices page).

const Receipts: React.FC<{ b: ApiBroadcast; onClose: () => void; onChanged: (m: string) => void }> = ({ b, onClose, onChanged }) => {
  const { data, loading, error } = useLoad(async () => {
    const r = await broadcastApi.getBroadcastReceipts(b.id);
    return (r.success && Array.isArray(r.data) ? r.data : []) as ApiBroadcastReceipt[];
  }, [b.id]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const readCount = (data ?? []).filter((r) => r.is_read).length;

  const recall = async () => {
    if (!window.confirm('Take this announcement back?\n\nIt is removed for everyone who has not read it yet.')) return;
    setBusy(true); setErr('');
    try {
      const r = await broadcastApi.recallBroadcast(b.id);
      if (!r.success) throw new Error(r.message || 'Someone may have already read it.');
      onChanged('The announcement was taken back.');
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <Modal title={b.title} onClose={onClose}>
      {loading && <Spinner />}
      {error && <ErrorBox>{error}</ErrorBox>}
      {data && (
        <>
          <div className="text-lg font-extrabold text-gray-900">{readCount} of {data.length} have read it</div>
          {data.length === 0 && <Muted>Nobody was reached by this announcement.</Muted>}
          {data.map((r) => (
            <div key={r.user_id} className="flex items-center justify-between border-b border-gray-200 py-2">
              <span className="font-bold text-gray-900">{r.name}</span>
              <span className={`font-bold ${r.is_read ? 'text-green-700' : 'text-gray-600'}`}>{r.is_read ? 'Read' : 'Not read yet'}</span>
            </div>
          ))}
          {err && <ErrorBox>{err}</ErrorBox>}
          <Btn kind="red" full busy={busy} disabled={readCount > 0} onClick={recall}>
            {readCount > 0 ? 'Cannot take back: someone has read it' : 'Take it back'}
          </Btn>
        </>
      )}
    </Modal>
  );
};

const SecretariatAnnounce: React.FC = () => {
  const { user } = useAuth();
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState<ApiBroadcast | null>(null);

  const { data, loading, error: loadError, reload } = useLoad(async () => {
    const r = await broadcastApi.getUsersBroadcasts();
    const all = (r.success && Array.isArray(r.data) ? r.data : []) as ApiBroadcast[];
    // Only the announcements this account sent (an emergency alert is never listed here).
    return all.filter((b) => b.type !== 'emergency' && (!user?.id || String(b.creator_id) === String(user.id)));
  }, [user?.id]);

  const send = async () => {
    setError(''); setMsg('');
    if (!title.trim() || !text.trim()) { setError('Please write a title and the message.'); return; }
    if (!window.confirm('Send this to everyone in KSF now?')) return;
    setBusy(true);
    try {
      // A normal text message to everyone: no targets means everyone, and it is never an emergency alert.
      const r = await broadcastApi.createBroadcast({ title: title.trim(), type: 'text', message: text.trim() });
      if (!r.success) throw new Error((r as { message?: string }).message || 'It could not be sent.');
      setTitle(''); setText('');
      setMsg('Sent to everyone.');
      reload();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <Page title="Announce to everyone" subtitle="A message that appears in everyone's messages">
      <Card>
        <Muted>An announcement appears in everyone's messages. If you want a read list you can chase, send a Notice instead.</Muted>
        <div data-tour="sec.announce_form" className="space-y-3">
        <Field label="Title"><input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} placeholder="e.g. Sunday service starts at 8am" /></Field>
        <Field label="The message"><textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} className={textareaCls} /></Field>
        </div>
        {error && <ErrorBox>{error}</ErrorBox>}
        {msg && <Good>{msg}</Good>}
        <Btn data-tour="sec.announce_send" kind="green" busy={busy} onClick={send}>Send to everyone</Btn>
      </Card>

      <div className="text-lg font-extrabold text-gray-900">Sent by you</div>
      {loading && <Spinner />}
      {loadError && <ErrorBox onRetry={reload}>{loadError}</ErrorBox>}
      {data && data.length === 0 && <Empty>You have not sent an announcement yet.</Empty>}
      {data && data.slice(0, 30).map((b) => (
        <button key={b.id} data-tour={data[0]?.id === b.id ? 'sec.announce_sent' : undefined} onClick={() => setOpen(b)} className="w-full text-left bg-white rounded-xl border border-gray-200 p-4 hover:shadow-md transition min-h-[64px] space-y-1">
          <div className="font-extrabold text-gray-900">{b.title}</div>
          <div className="text-sm text-gray-800 line-clamp-2">{b.message}</div>
          <div className="text-xs text-gray-600">{watWhen(b.created_at)} · click to see who has read it</div>
        </button>
      ))}
      {open && <Receipts b={open} onClose={() => setOpen(null)} onChanged={(m) => { setOpen(null); setMsg(m); reload(); }} />}
    </Page>
  );
};

export default SecretariatAnnounce;
