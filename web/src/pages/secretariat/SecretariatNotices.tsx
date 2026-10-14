import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { secretariatApi } from '../../services/api';
import AudiencePicker from './AudiencePicker';
import {
  Badge, Btn, Card, Empty, ErrorBox, Field, Good, Modal, Muted, Page, Spinner,
  audienceWords, errMsg, inputCls, textareaCls, useLoad, useSecNav, watWhen,
} from './ui';

// ---------------------------------------------------------------- send a notice
const SendNotice: React.FC<{ onClose: () => void; onDone: (id?: number) => void }> = ({ onClose, onDone }) => {
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [audience, setAudience] = useState('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const send = async () => {
    if (!title.trim() || !text.trim()) { setError('Please write a title and the words of the notice.'); return; }
    if (audience === 'operation:0') { setError('Please choose the operation.'); return; }
    setBusy(true); setError('');
    try {
      const r = await secretariatApi.sendNotice({ title: title.trim(), body: text.trim(), audience });
      if (!r.success) throw new Error(r.message || 'The notice could not be sent.');
      onDone(r.data?.id);
    } catch (e) { setError(errMsg(e)); setBusy(false); }
  };

  return (
    <Modal title="Send a notice" onClose={onClose}>
      <Field label="Title"><input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} /></Field>
      <Field label="The words"><textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} className={textareaCls} /></Field>
      <Field label="Who gets it"><AudiencePicker value={audience} onChange={setAudience} /></Field>
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="flex gap-2">
        <Btn busy={busy} onClick={send} className="flex-1">Send the notice</Btn>
        <Btn kind="plain" onClick={onClose}>Not now</Btn>
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------- who has read it
const NoticeDetail: React.FC<{ id: number }> = ({ id }) => {
  const nav = useSecNav();
  const { data, loading, error, reload } = useLoad(async () => {
    const r = await secretariatApi.noticeReaders(id);
    if (!r.success) throw new Error(r.message || 'Could not load the notice.');
    return r.data;
  }, [id]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const remind = async () => {
    setBusy(true); setErr(''); setMsg('');
    try { const r = await secretariatApi.remindUnread(id); setMsg(r.message || 'Reminder sent.'); reload(); }
    catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };

  const unread = data?.unread ?? [];
  const read = data?.read ?? [];

  return (
    <Page title={data?.notice.title ?? 'Notice'} subtitle={data ? `${watWhen(data.notice.created_at)} · ${audienceWords(data.notice.audience)}` : undefined} back={{ label: 'All notices', onClick: () => nav.go('notices') }}>
      {loading && <Spinner />}
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {msg && <Good>{msg}</Good>}
      {err && <ErrorBox>{err}</ErrorBox>}
      {data && (
        <>
          <Card>
            {data.notice.ref_code && <Badge tone="indigo">{data.notice.ref_code}</Badge>}
            <div className="text-sm text-gray-900 whitespace-pre-wrap">{data.notice.body}</div>
            {data.notice.withdrawn_reason && <div className="text-sm font-bold text-red-700">Withdrawn: {data.notice.withdrawn_reason}</div>}
          </Card>
          <Card title={`Read by ${read.length} of ${data.total}`}>
            <div className="h-3 rounded-full bg-gray-200 overflow-hidden"><div className="h-full bg-emerald-500" style={{ width: `${data.total ? Math.round((read.length / data.total) * 100) : 0}%` }} /></div>
            {unread.length > 0 && <Btn kind="primary" busy={busy} onClick={remind} full>Remind the ones who have not read it</Btn>}
          </Card>
          <Card title={`Not read yet · ${unread.length}`}>
            {unread.length === 0 ? <Muted>Everybody has read it.</Muted> : <div className="text-sm text-gray-900 leading-7">{unread.join(', ')}</div>}
          </Card>
          <Card title={`Have read it · ${read.length}`}>
            {read.length === 0 ? <Muted>Nobody yet.</Muted> : <div className="text-sm text-gray-900 leading-7">{read.join(', ')}</div>}
          </Card>
        </>
      )}
    </Page>
  );
};

// ---------------------------------------------------------------- the list
const SecretariatNotices: React.FC = () => {
  const nav = useSecNav();
  const [send, setSend] = useState(false);
  const { data, loading, error, reload } = useLoad(async () => {
    const r = await secretariatApi.notices();
    return r.success && Array.isArray(r.data) ? r.data : [];
  }, []);

  if (nav.id) return <NoticeDetail id={nav.id} />;

  return (
    <Page title="Notices" subtitle="Sent to a group, with a list of who has read them" right={<Btn onClick={() => setSend(true)}><Plus className="w-4 h-4" />Send a notice</Btn>}>
      <Muted>Notice: has a read list, so you can see who has read it. Broadcast (Announce to everyone): a message that appears in everyone's messages.</Muted>
      <div><Btn kind="plain" onClick={() => nav.go('announce')}>Announce to everyone (Broadcast)</Btn></div>
      {loading && <Spinner />}
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {data && data.length === 0 && <Empty>No notice has been sent yet.</Empty>}
      {data && data.map((n) => (
        <button key={n.id} onClick={() => nav.go('notices', { id: n.id })} className="w-full text-left bg-white rounded-xl border border-gray-200 p-4 hover:shadow-md transition min-h-[64px] space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="font-extrabold text-gray-900">{n.title}</div>
            <Badge tone={n.total && n.read_count === n.total ? 'green' : 'amber'}>read by {n.read_count ?? 0} of {n.total ?? 0}</Badge>
          </div>
          <div className="text-sm text-gray-700">{watWhen(n.created_at)} · {audienceWords(n.audience)}</div>
        </button>
      ))}
      {send && <SendNotice onClose={() => setSend(false)} onDone={(id) => { setSend(false); if (id) nav.go('notices', { id }); else reload(); }} />}
    </Page>
  );
};

export default SecretariatNotices;
