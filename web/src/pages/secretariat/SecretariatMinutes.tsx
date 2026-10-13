import React, { useRef, useState } from 'react';
import { Plus, Search, Printer, CheckCircle2, AlertTriangle, Mic, Square } from 'lucide-react';
import { useVoiceInput } from '../../utils/voiceInput';
import { secretariatApi, SecMinutesResult, SecParsed } from '../../services/api';
import {
  Badge, Btn, Card, Empty, ErrorBox, Field, Good, Muted, Page, PaperSheet, ReasonDialog, Spinner,
  errMsg, inputCls, plainDate, printPaper, textareaCls, useLoad, useSecNav, watDay,
} from './ui';

const CHEAT = `title: Weekly briefing
present: Gideon Obi, Mia Obi
apologies: Sam Bello
discussed: the venue for Rising Sun
decided: use the Lekki gate for Rising Sun
action: Mia - confirm radios - Friday`;

// ---------------------------------------------------------------- what the typed lines turned into
const ParsedView: React.FC<{ p: SecParsed; body: string }> = ({ p, body }) => {
  const decisions = p.decisions ?? [];
  const actions = p.actions ?? [];
  const warnings = p.warnings ?? [];
  return (
    <div className="space-y-3">
      {warnings.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-1 text-gray-900">
          <div className="flex items-center gap-2 font-extrabold"><AlertTriangle className="w-5 h-5 text-amber-700" />Please check</div>
          {warnings.map((w, i) => <div key={i} className="text-sm">• {w}</div>)}
        </div>
      )}
      <Card title="How the minutes will read">
        <div className="rounded-lg border border-gray-200 bg-white overflow-hidden"><PaperSheet body={body} /></div>
      </Card>
      <Card title={`Decisions · ${decisions.length}`}>
        {decisions.length === 0 ? <Muted>No decision was written (start a line with “decided:”).</Muted> : decisions.map((d, i) => <div key={i} className="text-sm text-gray-900">{i + 1}. {d}</div>)}
      </Card>
      <Card title={`Actions · ${actions.length}`}>
        {actions.length === 0 ? <Muted>No action was written (start a line with “action:”).</Muted> : actions.map((a, i) => (
          <div key={i} className="rounded-lg border border-gray-200 p-2.5 text-sm text-gray-900">
            <div className="font-bold">{a.text}</div>
            <div className="flex flex-wrap gap-2 items-center mt-1">
              <span>{a.owner_name || 'nobody yet'}</span>
              {a.matched ? <Badge tone="green">Found in the app</Badge> : <Badge tone="amber">Name not matched</Badge>}
              {a.due && <span className="text-gray-700">due {plainDate(a.due)}</span>}
            </div>
          </div>
        ))}
      </Card>
      {((p.present ?? []).length > 0 || (p.apologies ?? []).length > 0 || (p.guests ?? []).length > 0) && (
        <Card title="Who">
          {(p.present ?? []).length > 0 && <div className="text-sm text-gray-900"><b>Present:</b> {(p.present ?? []).join(', ')}</div>}
          {(p.apologies ?? []).length > 0 && <div className="text-sm text-gray-900"><b>Apologies:</b> {(p.apologies ?? []).join(', ')}</div>}
          {(p.guests ?? []).length > 0 && <div className="text-sm text-gray-900"><b>Guests:</b> {(p.guests ?? []).join(', ')}</div>}
        </Card>
      )}
    </div>
  );
};

// ---------------------------------------------------------------- the builder
const Builder: React.FC = () => {
  const nav = useSecNav();
  const [meetingId, setMeetingId] = useState(Number(nav.param('meeting')) || 0);
  const [title, setTitle] = useState('');
  const [lines, setLines] = useState('');
  const [conf, setConf] = useState('normal');
  // Dictation: what is spoken is added after what is already typed, on a new line. It never files anything by itself.
  const typedBefore = useRef('');
  const voice = useVoiceInput((t) => {
    const base = typedBefore.current;
    setLines(base ? base.replace(/\s+$/, '') + String.fromCharCode(10) + t : t);
    setResult(null);
  });
  const toggleMic = () => { if (!voice.listening) typedBefore.current = lines; voice.toggle(); };
  const [cheat, setCheat] = useState(false);
  const [result, setResult] = useState<SecMinutesResult | null>(null);
  const [busy, setBusy] = useState<'' | 'preview' | 'file'>('');
  const [error, setError] = useState('');

  const meetings = useLoad(async () => {
    const r = await secretariatApi.meetings('all');
    return r.success && Array.isArray(r.data) ? r.data.filter((m) => m.status !== 'cancelled') : [];
  }, []);

  const send = async (preview: boolean) => {
    if (!lines.trim()) { setError('Please type what happened first.'); return; }
    if (!meetingId && !title.trim()) { setError('Please choose the meeting, or type a title.'); return; }
    setBusy(preview ? 'preview' : 'file'); setError('');
    try {
      const r = await secretariatApi.buildMinutes({ meeting_id: meetingId || undefined, title: meetingId ? undefined : title.trim(), lines, confidentiality: conf, preview });
      if (!r.success) throw new Error(r.message || 'The minutes could not be made.');
      if (preview) setResult(r.data);
      else if (r.data.minute) nav.go('minutes', { id: r.data.minute.id, filed: 1 });
    } catch (e) { setError(errMsg(e)); } finally { setBusy(''); }
  };

  return (
    <Page title="Write the minutes" subtitle="Type what happened in plain lines. I do the rest." back={{ label: 'All minutes', onClick: () => nav.go('minutes') }}>
      <Card>
        <Field label="Which meeting">
          <select value={meetingId} onChange={(e) => { setMeetingId(Number(e.target.value)); setResult(null); }} className={inputCls}>
            <option value={0}>None of these (I will type a title)</option>
            {(meetings.data ?? []).map((m) => <option key={m.id} value={m.id}>{m.title} · {watDay(m.starts_at)}</option>)}
          </select>
        </Field>
        {!meetingId && <Field label="Title of the meeting"><input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} /></Field>}
        <Field label="What happened">
          <textarea data-tour="sec.minutes_lines" value={lines} onChange={(e) => { setLines(e.target.value); setResult(null); }} rows={10} className={textareaCls} placeholder={CHEAT} />
        </Field>
        {voice.supported && (
          <div className="space-y-1">
            <button type="button" data-tour="sec.minutes_mic" onClick={toggleMic} aria-label={voice.listening ? 'Stop the microphone' : 'Speak the minutes'}
              className={`min-h-[44px] px-4 rounded-lg text-sm font-extrabold inline-flex items-center gap-2 border ${voice.listening ? 'bg-red-600 border-red-600 text-white' : 'bg-white border-gray-300 text-gray-800 hover:bg-gray-50'}`}>
              {voice.listening ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              {voice.listening ? 'Listening... tap to stop' : 'Speak instead of typing'}
            </button>
            <Muted>Your words are added to the box. Read them and fix anything before you press Preview. Nothing is filed by itself.</Muted>
            {voice.error && <ErrorBox>{voice.error}</ErrorBox>}
          </div>
        )}
        <button onClick={() => setCheat(!cheat)} className="text-sm font-bold text-indigo-700 min-h-[44px]">{cheat ? 'Hide the cheat sheet' : 'Show the cheat sheet'}</button>
        {cheat && (
          <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-3 text-sm text-gray-900 space-y-1">
            <div>One thing per line. Start each line with one of these words:</div>
            <div><b>present:</b> names, with a comma between them</div>
            <div><b>apologies:</b> names of people who could not come</div>
            <div><b>discussed:</b> what was talked about</div>
            <div><b>decided:</b> what was decided</div>
            <div><b>action:</b> Mia - confirm radios - Friday (who - what - by when)</div>
            <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-white border border-indigo-200 p-2 text-xs text-gray-900">{CHEAT}</pre>
          </div>
        )}
        <Field label="Who may read these minutes">
          <select value={conf} onChange={(e) => setConf(e.target.value)} className={inputCls}>
            <option value="normal">Normal</option>
            <option value="restricted">Only the people at the meeting</option>
            <option value="admin">Admin only</option>
          </select>
        </Field>
        {error && <ErrorBox>{error}</ErrorBox>}
        <div className="flex flex-col sm:flex-row gap-2">
          <Btn data-tour="sec.minutes_preview" kind="plain" busy={busy === 'preview'} onClick={() => send(true)} className="flex-1">Preview</Btn>
          <Btn data-tour="sec.minutes_file" kind="green" busy={busy === 'file'} onClick={() => send(false)} className="flex-1" disabled={!result}>File the minutes</Btn>
        </div>
        {!result && <Muted>Press Preview first, check it, then file it.</Muted>}
      </Card>
      {result && <ParsedView p={result.parsed} body={result.body} />}
    </Page>
  );
};

// ---------------------------------------------------------------- the viewer
const Viewer: React.FC<{ id: number }> = ({ id }) => {
  const nav = useSecNav();
  const [withdraw, setWithdraw] = useState(false);
  const { data: m, loading, error, reload } = useLoad(async () => {
    const r = await secretariatApi.minute(id);
    if (!r.success) throw new Error(r.message || 'Could not load the minutes.');
    return r.data;
  }, [id]);

  // The finished text already carries the decisions and actions, so the printed page is just the letterhead and that text.
  const content = m ? <PaperSheet letterhead body={m.body} /> : null;

  return (
    <Page title={m?.title ?? 'Minutes'} subtitle={m ? `${m.ref_code} · ${watDay(m.created_at)}` : undefined} back={{ label: 'All minutes', onClick: () => nav.go('minutes') }}>
      {loading && <Spinner />}
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {nav.param('filed') && <Good><CheckCircle2 className="inline w-4 h-4 mr-1" />The minutes are filed. The people with actions were told in their app.</Good>}
      {m && (
        <>
          {m.status === 'withdrawn' && <Card tone="red"><div className="font-extrabold text-red-800">Withdrawn</div><div className="text-sm text-gray-900">{m.withdrawn_reason}</div><Muted>They stay in the record.</Muted></Card>}
          <div className="flex flex-col sm:flex-row gap-2">
            <Btn onClick={() => content && printPaper(m.ref_code, content)} className="flex-1"><Printer className="w-4 h-4" />Print</Btn>
            {m.status === 'filed' && <Btn kind="plain" onClick={() => setWithdraw(true)} className="flex-1">Withdraw (with a reason)</Btn>}
          </div>
          <div className="rounded-lg border border-gray-200 overflow-hidden bg-white">{content}</div>
          {(m.decisions ?? []).length > 0 && (
            <Card title="Decisions">
              {(m.decisions ?? []).map((d, i) => <div key={d.id} className="text-sm text-gray-900">{i + 1}. {d.text}</div>)}
            </Card>
          )}
          {(m.actions ?? []).length > 0 && (
            <Card title="Actions">
              {(m.actions ?? []).map((a) => (
                <div key={a.id} className="rounded-lg border border-gray-200 p-2.5 text-sm text-gray-900">
                  <div className="font-bold">{a.text}</div>
                  <div className="text-gray-700">{a.owner_name}{a.due_date ? ` · by ${plainDate(a.due_date)}` : ''} · {a.status === 'done' ? 'Done' : a.status === 'withdrawn' ? 'Withdrawn' : a.overdue ? 'Overdue' : 'Open'}</div>
                </div>
              ))}
            </Card>
          )}
        </>
      )}
      {withdraw && m && (
        <ReasonDialog title="Withdraw these minutes" label="Why are they withdrawn?" confirm="Withdraw"
          hint="They are not deleted. They stay in the record, marked as withdrawn, with your reason."
          onClose={() => setWithdraw(false)}
          onSubmit={async (reason) => { await secretariatApi.withdrawMinute(m.id, reason); reload(); }} />
      )}
    </Page>
  );
};

// ---------------------------------------------------------------- the list
const SecretariatMinutes: React.FC = () => {
  const nav = useSecNav();
  const [q, setQ] = useState('');
  const [applied, setApplied] = useState('');
  const { data, loading, error, reload } = useLoad(async () => {
    const r = await secretariatApi.minutes(applied || undefined);
    return r.success && Array.isArray(r.data) ? r.data : [];
  }, [applied]);

  if (nav.param('new')) return <Builder />;
  if (nav.id) return <Viewer id={nav.id} />;

  return (
    <Page title="Minutes" subtitle="Every set of minutes, filed and numbered" right={<Btn data-tour="sec.minutes_write_button" onClick={() => nav.go('minutes', { new: 1 })}><Plus className="w-4 h-4" />Write the minutes</Btn>}>
      <form onSubmit={(e) => { e.preventDefault(); setApplied(q.trim()); }} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) setApplied(''); }} placeholder="Search the minutes" className={`${inputCls} pl-9`} />
        </div>
        <Btn type="submit">Search</Btn>
      </form>
      {loading && <Spinner />}
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {data && data.length === 0 && <Empty>{applied ? 'No minutes match that.' : 'No minutes have been filed yet.'}</Empty>}
      {data && data.map((m) => (
        <button key={m.id} onClick={() => nav.go('minutes', { id: m.id })} className="w-full text-left bg-white rounded-xl border border-gray-200 p-4 hover:shadow-md transition min-h-[64px] space-y-0.5">
          <div className="flex items-center justify-between gap-2">
            <div className="font-extrabold text-gray-900">{m.title}</div>
            {m.status === 'withdrawn' ? <Badge tone="red">Withdrawn</Badge> : <Badge tone="indigo">{m.ref_code}</Badge>}
          </div>
          <div className="text-sm text-gray-700">{watDay(m.created_at)}</div>
        </button>
      ))}
    </Page>
  );
};

export default SecretariatMinutes;
