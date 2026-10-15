import React, { useMemo, useState } from 'react';
import { Plus, Printer, FileText } from 'lucide-react';
import { secretariatApi, SecDocument, SecTemplate } from '../../services/api';
import ApprovalRow from './ApprovalRow';
import AudiencePicker, { DeliverPicker } from './AudiencePicker';
import OperationSelect from './OperationSelect';
import {
  Badge, Btn, Card, Empty, ErrorBox, Field, Good, Muted, Page, PaperSheet, ReasonDialog, Spinner,
  audienceWords, errMsg, inputCls, printPaper, textareaCls, useLoad, useSecNav, watDay,
} from './ui';

const kindName = (k: string) => (k === 'circular' ? 'Circular' : k === 'memo' ? 'Memo' : 'Letter');
const statusBadge = (s: string) =>
  s === 'draft' ? <Badge tone="gray">Draft</Badge> : s === 'awaiting' ? <Badge tone="amber">Ready to send</Badge>
  : s === 'sealed' ? <Badge tone="green">Sent</Badge> : <Badge tone="red">Withdrawn</Badge>;

const BLANK_RE = /\[([a-z_]+)\]/g;
const blanksIn = (...texts: string[]): string[] => {
  const found: string[] = [];
  texts.forEach((t) => { for (const m of t.matchAll(BLANK_RE)) if (!found.includes(m[1])) found.push(m[1]); });
  return found;
};
const BLANK_LABEL: Record<string, string> = { name: 'Name of the person written to', event: 'The event', date: 'The date', venue: 'The venue', subject: 'What it is about', operation: 'The operation', start: 'Start time', end: 'End time', gideon: 'The Gideon' };

// ---------------------------------------------------------------- start a new one
const NewLetter: React.FC = () => {
  const nav = useSecNav();
  const tpls = useLoad(async () => { const r = await secretariatApi.templates(); return r.success && Array.isArray(r.data) ? r.data : []; }, []);
  const [t, setT] = useState<SecTemplate | null>(null);
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [opId, setOpId] = useState(0);
  const [audience, setAudience] = useState('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const create = async () => {
    if (!t) return;
    if (t.needs_operation && !opId) { setError('This one needs an operation. Please choose it.'); return; }
    if ((t.key === 'blank' || t.key === 'circular') && !subject.trim()) { setError('Please write what it is about.'); return; }
    setBusy(true); setError('');
    try {
      const r = await secretariatApi.draftDocument({
        template: t.key, to: to.trim() || undefined, subject: subject.trim() || undefined,
        operation_id: opId || undefined, audience: t.kind === 'circular' ? audience : undefined,
      });
      if (!r.success) throw new Error(r.message || 'The draft could not be made.');
      nav.go('letters', { id: r.data.id });
    } catch (e) { setError(errMsg(e)); setBusy(false); }
  };

  return (
    <Page title="Write a letter" subtitle="Pick the kind, I fill in what I know" back={{ label: 'All letters', onClick: () => nav.go('letters') }}>
      {tpls.loading && <Spinner />}
      {tpls.error && <ErrorBox onRetry={tpls.reload}>{tpls.error}</ErrorBox>}
      {!t && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(tpls.data ?? []).map((x) => (
            <button key={x.key} onClick={() => { setT(x); setError(''); }} className="text-left bg-white rounded-xl border border-gray-200 p-4 hover:shadow-md min-h-[72px]">
              <div className="font-extrabold text-gray-900">{x.name}</div>
              <div className="text-xs text-gray-600">{kindName(x.kind)}{x.needs_operation ? ' · about an operation' : ''}</div>
            </button>
          ))}
        </div>
      )}
      {t && (
        <Card title={t.name}>
          <Muted>{t.kind === 'circular' ? 'A circular goes out to a group as a notice.' : 'A letter is numbered and sent by you; the Admin receives it like everyone else.'}</Muted>
          {t.needs_operation && <Field label="Which operation"><OperationSelect value={opId} onChange={setOpId} /></Field>}
          {t.kind !== 'circular' && <Field label="Who it is written to" hint="Name and title, as it should appear on the letter."><textarea value={to} onChange={(e) => setTo(e.target.value)} rows={2} className={textareaCls} /></Field>}
          {(t.key === 'blank' || t.key === 'circular' || t.kind === 'letter') && (
            <Field label={t.key === 'blank' || t.key === 'circular' ? 'What it is about' : 'What it is about (if the form asks)'}>
              <input value={subject} onChange={(e) => setSubject(e.target.value)} className={inputCls} />
            </Field>
          )}
          {t.kind === 'circular' && <Field label="Who gets it"><AudiencePicker value={audience} onChange={setAudience} /></Field>}
          {error && <ErrorBox>{error}</ErrorBox>}
          <div className="flex gap-2">
            <Btn busy={busy} onClick={create} className="flex-1">Make the draft</Btn>
            <Btn kind="plain" onClick={() => { setT(null); setError(''); }}>Pick another</Btn>
          </div>
        </Card>
      )}
    </Page>
  );
};

// ---------------------------------------------------------------- the sealed letter, ready to print
const SealedSheet: React.FC<{ d: SecDocument }> = ({ d }) => (
  <PaperSheet letterhead refCode={d.ref_code} dateText={watDay(d.sealed_at ?? d.created_at)} to={d.kind === 'circular' ? undefined : d.to}
    subject={d.subject} body={d.body} footer={d.footer || (d.ref_code ? `${d.ref_code}.` : undefined)} />
);

// ---------------------------------------------------------------- one document
const DocumentView: React.FC<{ id: number }> = ({ id }) => {
  const nav = useSecNav();
  const { data: d, loading, error, reload } = useLoad(async () => {
    const r = await secretariatApi.document(id);
    if (!r.success) throw new Error(r.message || 'Could not load it.');
    return r.data;
  }, [id]);
  const [to, setTo] = useState<string | null>(null);
  const [subject, setSubject] = useState<string | null>(null);
  const [body, setBody] = useState<string | null>(null);
  const [audience, setAudience] = useState<string | null>(null);
  const [fills, setFills] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [withdraw, setWithdraw] = useState(false);

  const curTo = to ?? d?.to ?? '';
  const curSubject = subject ?? d?.subject ?? '';
  const curBody = body ?? d?.body ?? '';
  const circular = d?.kind === 'circular';
  const curAudience = audience ?? d?.audience ?? (circular ? 'all' : '');
  const blanks = useMemo(() => blanksIn(curSubject, curBody), [curSubject, curBody]);

  const fillIn = (text: string) => text.replace(BLANK_RE, (m, k: string) => (fills[k]?.trim() ? fills[k].trim() : m));
  const applyBlanks = () => { setSubject(fillIn(curSubject)); setBody(fillIn(curBody)); setFills({}); };

  const save = async (): Promise<boolean> => {
    if (!d) return false;
    setBusy('save'); setErr('');
    try {
      const r = await secretariatApi.updateDocument(d.id, {
        to: curTo, subject: curSubject, body: curBody,
        // a letter or memo: 'none' takes the people in KSF off again; a circular always has an audience
        audience: d.kind === 'circular' ? curAudience : audience === null ? undefined : (audience === '' || audience === 'user:' ? 'none' : audience),
      });
      if (!r.success) throw new Error(r.message || 'Could not save.');
      setTo(null); setSubject(null); setBody(null); setAudience(null);
      return true;
    } catch (e) { setErr(errMsg(e)); return false; } finally { setBusy(''); }
  };

  const saveOnly = async () => { if (await save()) { setMsg('Saved.'); reload(); } };
  const send = async () => {
    if (!d) return;
    const aud = curAudience === 'user:' ? '' : curAudience;
    let who = '';
    if (d.kind !== 'circular' && aud) {
      try {
        const p = await secretariatApi.audiencePreview(aud);
        const names = p.data?.names ?? [];
        const n = p.data?.count ?? 0;
        who = n === 0 ? '' : n === 1 || n === 2 ? names.slice(0, n).join(' and ') : `${names[0]} and ${n - 1} others`;
      } catch (e) { setErr(errMsg(e)); return; }
    }
    if (!window.confirm(`Send this letter now${who ? ` to ${who}` : ''}? It will be numbered KSF-... and cannot be changed after sending.`)) return;
    if (!(await save())) return;
    setBusy('send'); setErr('');
    try {
      const r = await secretariatApi.submitDocument(d.id);
      if (!r.success) throw new Error(r.message || 'Could not send it.');
      setMsg(r.message || 'Done.');
      reload();
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(''); }
  };

  return (
    <Page title={d ? (d.subject || kindName(d.kind)) : 'Letter'} subtitle={d ? `${kindName(d.kind)}${d.ref_code ? ` · ${d.ref_code}` : ''}` : undefined} back={{ label: 'All letters', onClick: () => nav.go('letters') }}>
      {loading && <Spinner />}
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {msg && <Good>{msg}</Good>}
      {d && (
        <>
          <div className="flex flex-wrap gap-2 items-center">
            {statusBadge(d.status)}
            {d.kind === 'circular' && <Badge tone="blue">{audienceWords(d.audience ?? 'all')}</Badge>}
            <span className="text-sm text-gray-600">Written by {d.creator_name}</span>
          </div>

          {(d.status === 'draft' || d.status === 'awaiting') && (
            <>
              {blanks.length > 0 && (
                <Card title="Fill the blanks" tone="amber">
                  <Muted>These words in square brackets still need filling in before it can be sent.</Muted>
                  {blanks.map((k) => (
                    <Field key={k} label={BLANK_LABEL[k] ?? k}>
                      <input value={fills[k] ?? ''} onChange={(e) => setFills({ ...fills, [k]: e.target.value })} className={inputCls} />
                    </Field>
                  ))}
                  <Btn kind="plain" onClick={applyBlanks}>Put these in the letter</Btn>
                </Card>
              )}
              <Card title="The letter">
                {d.kind !== 'circular' && <div data-tour="sec.letter_written_to"><Field label="Written to"><textarea value={curTo} onChange={(e) => setTo(e.target.value)} rows={2} className={textareaCls} /></Field></div>}
                <Field label="About"><input value={curSubject} onChange={(e) => setSubject(e.target.value)} className={inputCls} /></Field>
                <Field label="The words"><textarea value={curBody} onChange={(e) => setBody(e.target.value)} rows={12} className={textareaCls} /></Field>
                {d.kind === 'circular' && <Field label="Who gets it"><AudiencePicker value={curAudience} onChange={setAudience} /></Field>}
                {d.kind !== 'circular' && (
                  <Field label="Deliver to people in KSF" hint="They get a short notification and find the letter under Letters for me. Leave it as 'Nobody' to only print it and enter it in the Register.">
                    <div data-tour="sec.letter_deliver_to"><DeliverPicker value={curAudience} onChange={setAudience} /></div>
                  </Field>
                )}
                {err && <ErrorBox>{err}</ErrorBox>}
                <div className="flex flex-col sm:flex-row gap-2">
                  <Btn kind="plain" busy={busy === 'save'} onClick={saveOnly} className="flex-1">Save</Btn>
                  <Btn data-tour="sec.letters_send" kind="green" busy={busy === 'send'} onClick={send} className="flex-1" disabled={blanks.length > 0}>
                    Send
                  </Btn>
                </div>
                {blanks.length > 0 && <Muted>Fill the blanks first.</Muted>}
              </Card>
              <div className="rounded-lg border border-gray-200 overflow-hidden bg-white">
                <PaperSheet letterhead to={d.kind === 'circular' ? undefined : curTo} subject={curSubject} body={curBody} />
              </div>
              <Btn kind="plain" full onClick={() => setWithdraw(true)}>Withdraw (with a reason)</Btn>
            </>
          )}

          {d.status === 'sealed' && (
            <>
              <div className="flex flex-col sm:flex-row gap-2">
                <Btn onClick={() => printPaper(d.ref_code || d.subject, <SealedSheet d={d} />)} className="flex-1"><Printer className="w-4 h-4" />Print the letter</Btn>
                <Btn kind="plain" onClick={() => setWithdraw(true)} className="flex-1">Withdraw (with a reason)</Btn>
              </div>
              <div className="rounded-lg border border-gray-200 overflow-hidden bg-white"><SealedSheet d={d} /></div>
              {d.kind === 'letter' && <Muted>It is also entered in the Register.</Muted>}
              {d.kind !== 'circular' && (d.recipient_count ?? 0) > 0 && <Muted>Delivered to {d.recipient_count} {d.recipient_count === 1 ? 'person' : 'people'} in KSF. They find it under Letters for me.</Muted>}
              {d.kind === 'circular' && <Btn kind="plain" full onClick={() => nav.go('notices', d.notice_id ? { id: d.notice_id } : undefined)}>See who has read it</Btn>}
            </>
          )}

          {d.status === 'withdrawn' && (
            <Card tone="red"><div className="font-extrabold text-red-800">Withdrawn</div><div className="text-sm text-gray-900">{d.withdrawn_reason}</div><Muted>It stays in the record.</Muted></Card>
          )}
        </>
      )}
      {withdraw && d && (
        <ReasonDialog title="Withdraw this" label="Why is it withdrawn?" confirm="Withdraw"
          hint="It is not deleted. It stays in the record with your reason."
          onClose={() => setWithdraw(false)}
          onSubmit={async (reason) => { await secretariatApi.withdrawDocument(d.id, reason); reload(); }} />
      )}
    </Page>
  );
};

// ---------------------------------------------------------------- the list
type Tab = 'awaiting' | 'draft' | 'sealed' | 'withdrawn';

const SecretariatLetters: React.FC = () => {
  const nav = useSecNav();
  const [tab, setTab] = useState<Tab>('draft');
  const { data, loading, error, reload } = useLoad(async () => {
    const r = await secretariatApi.documents(tab);
    return r.success && Array.isArray(r.data) ? r.data : [];
  }, [tab]);

  if (nav.param('new')) return <NewLetter />;
  if (nav.id) return <DocumentView id={nav.id} />;

  const tabs: [Tab, string][] = [['draft', 'Drafts'], ['awaiting', 'Ready to send'], ['sealed', 'Sent'], ['withdrawn', 'Withdrawn']];

  return (
    <Page title="Letters" subtitle="Letters, memos and circulars" right={<Btn data-tour="sec.letters_write_button" onClick={() => nav.go('letters', { new: 1 })}><Plus className="w-4 h-4" />Write a letter</Btn>}>
      <div className="flex flex-wrap gap-2" data-tour="sec.letters_tabs">
        {tabs.map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`h-11 px-4 rounded-full text-sm font-extrabold ${tab === k ? 'bg-indigo-600 text-white' : 'bg-white border border-gray-300 text-gray-800'}`}>{l}</button>
        ))}
      </div>
      {loading && <Spinner />}
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {data && data.length === 0 && <Empty>Nothing here.</Empty>}
      {tab === 'awaiting' && data && data.map((d) => <ApprovalRow key={d.id} doc={d} onOpen={() => nav.go('letters', { id: d.id })} />)}
      {tab !== 'awaiting' && data && data.map((d) => (
        <button key={d.id} onClick={() => nav.go('letters', { id: d.id })} className="w-full text-left bg-white rounded-xl border border-gray-200 p-4 hover:shadow-md transition min-h-[64px] space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="font-extrabold text-gray-900 flex items-center gap-2"><FileText className="w-4 h-4 text-gray-500 shrink-0" />{d.subject}</div>
            {d.ref_code ? <Badge tone="indigo">{d.ref_code}</Badge> : statusBadge(d.status)}
          </div>
          <div className="text-sm text-gray-700">{kindName(d.kind)}{d.to ? ` to ${d.to}` : ''} · {watDay(d.sealed_at ?? d.updated_at)}</div>
        </button>
      ))}
    </Page>
  );
};

export default SecretariatLetters;
