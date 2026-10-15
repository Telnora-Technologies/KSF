import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Search, Link2, Hourglass } from 'lucide-react';
import { secretariatApi, SecMatter, SecMatterView, SecTimelineItem } from '../../services/api';
import {
  Badge, Btn, Card, Empty, ErrorBox, Field, Good, Modal, Muted, Page, ReasonDialog, Spinner,
  errMsg, inputCls, plainDate, useLoad, useSecNav, watDay,
} from './ui';

// "Matters": everything about one subject in one place. The list shows every matter (open ones first); tapping
// one shows its timeline (meetings, decisions, actions, letters, register entries, in time order).

const KIND_LABEL: Record<string, string> = {
  meeting: 'Meeting', decision: 'Decision', action: 'Action', letter: 'Letter', register: 'Letter in the register', notice: 'Notice',
};
const KIND_TONE: Record<string, 'indigo' | 'green' | 'red' | 'amber' | 'gray' | 'blue'> = {
  meeting: 'blue', decision: 'green', action: 'amber', letter: 'indigo', register: 'gray', notice: 'gray',
};

const STATUS_WORD: Record<string, string> = {
  draft: 'Draft', awaiting: 'Ready to send', sealed: 'Sent and numbered', withdrawn: 'Withdrawn',
  received: 'Received', with: 'With someone', answered: 'Answered', closed: 'Closed',
};

const count = (items: SecTimelineItem[], kinds: string[]) => items.filter((i) => kinds.includes(i.kind)).length;

// ---------------------------------------------------------------- open a new matter
const OpenMatter: React.FC<{ onClose: () => void; onOpened: (id: number, addNow: boolean) => void }> = ({ onClose, onOpened }) => {
  const [title, setTitle] = useState('');
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState<'' | 'plain' | 'add'>('');
  const [error, setError] = useState('');
  const save = async (addNow: boolean) => {
    if (!title.trim()) { setError('Please give the matter a name of a few words, for example “Lekki gate arrangements”.'); return; }
    setBusy(addNow ? 'add' : 'plain'); setError('');
    try {
      const r = await secretariatApi.openMatter({ title: title.trim(), keywords: words.trim() || undefined });
      if (!r.success) throw new Error(r.message || 'The matter could not be opened.');
      onOpened(r.data.id, addNow);
    } catch (e) { setError(errMsg(e)); setBusy(''); }
  };
  return (
    <Modal title="Open a new matter" onClose={onClose}>
      <Field label="What is it about" hint="A few words. Records with these words in them join the matter by themselves.">
        <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} placeholder="For example: Lekki gate arrangements" autoFocus />
      </Field>
      <Field label="Other words that belong to it (optional)" hint="Separate them with commas.">
        <input value={words} onChange={(e) => setWords(e.target.value)} className={inputCls} />
      </Field>
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="flex flex-col sm:flex-row gap-2">
        <Btn busy={busy === 'plain'} disabled={!!busy} onClick={() => save(false)} className="flex-1">Open the matter</Btn>
        <Btn kind="plain" busy={busy === 'add'} disabled={!!busy} onClick={() => save(true)} className="flex-1">Open it and add a record</Btn>
      </div>
      <Btn kind="plain" onClick={onClose} full>Not now</Btn>
    </Modal>
  );
};

// ---------------------------------------------------------------- add a record to the matter
type Kind = 'action' | 'meeting' | 'document' | 'register';
interface Choice { kind: Kind; id: number; title: string; sub: string; matterId: number }

const AddRecord: React.FC<{ matterId: number; onClose: () => void; onAdded: () => void }> = ({ matterId, onClose, onAdded }) => {
  const [tab, setTab] = useState<Kind>('action');
  const [q, setQ] = useState('');
  const [busyId, setBusyId] = useState(0);
  const [error, setError] = useState('');

  const { data, loading, error: loadError, reload } = useLoad(async () => {
    const [a, m, d, g] = await Promise.all([
      secretariatApi.actions({ status: 'open' }), secretariatApi.meetings('all'), secretariatApi.documents(), secretariatApi.register({}),
    ]);
    const out: Choice[] = [];
    (a.success && Array.isArray(a.data) ? a.data : []).forEach((x) => out.push({ kind: 'action', id: x.id, title: x.text, sub: `${x.owner_name}${x.due_date ? `, by ${plainDate(x.due_date)}` : ''}`, matterId: x.matter_id ?? 0 }));
    (m.success && Array.isArray(m.data) ? m.data : []).filter((x) => x.status !== 'cancelled').forEach((x) => out.push({ kind: 'meeting', id: x.id, title: x.title, sub: watDay(x.starts_at), matterId: x.matter_id ?? 0 }));
    (d.success && Array.isArray(d.data) ? d.data : []).filter((x) => x.status !== 'withdrawn').forEach((x) => out.push({ kind: 'document', id: x.id, title: x.subject, sub: `${x.ref_code || 'Not numbered yet'} · ${STATUS_WORD[x.status] ?? x.status}`, matterId: x.matter_id ?? 0 }));
    (g.success && Array.isArray(g.data) ? g.data : []).filter((x) => !x.withdrawn_reason).forEach((x) => out.push({ kind: 'register', id: x.id, title: x.subject, sub: `${x.direction === 'out' ? 'To' : 'From'} ${x.party} · ${x.ref_code}`, matterId: x.matter_id ?? 0 }));
    return out;
  }, []);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data ?? []).filter((c) => c.kind === tab && c.matterId !== matterId && (!s || `${c.title} ${c.sub}`.toLowerCase().includes(s)));
  }, [data, tab, q, matterId]);

  const add = async (c: Choice) => {
    setBusyId(c.id); setError('');
    try {
      const r = await secretariatApi.linkToMatter(matterId, c.kind, c.id);
      if (!r.success) throw new Error(r.message || 'It could not be added.');
      onAdded(); onClose();
    } catch (e) { setError(errMsg(e)); setBusyId(0); }
  };

  const tabs: { k: Kind; label: string }[] = [{ k: 'action', label: 'Actions' }, { k: 'meeting', label: 'Meetings' }, { k: 'document', label: 'Letters' }, { k: 'register', label: 'Register' }];

  return (
    <Modal title="Add to this matter" onClose={onClose} wide>
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button key={t.k} onClick={() => setTab(t.k)} className={`h-11 px-4 rounded-full text-sm font-extrabold ${tab === t.k ? 'bg-indigo-600 text-white' : 'bg-white border border-gray-300 text-gray-800'}`}>{t.label}</button>
        ))}
      </div>
      <div className="relative">
        <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a few words to find it" className={`${inputCls} pl-9`} />
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
      {loading && <Spinner />}
      {loadError && <ErrorBox onRetry={reload}>{loadError}</ErrorBox>}
      {data && shown.length === 0 && <Empty>{q.trim() ? 'Nothing matches those words.' : 'Nothing here to add. Everything of this kind is already on this matter.'}</Empty>}
      <div className="space-y-2 max-h-[50vh] overflow-y-auto">
        {shown.map((c) => (
          <div key={`${c.kind}-${c.id}`} className="rounded-xl border border-gray-200 bg-white p-3 flex items-center gap-3 text-gray-900">
            <div className="min-w-0 flex-1">
              <div className="font-bold text-sm break-words">{c.title}</div>
              <div className="text-xs text-gray-600">{c.sub}</div>
              {c.matterId !== 0 && <div className="text-xs text-amber-800 font-semibold">It is on another matter now. Adding it here moves it.</div>}
            </div>
            <Btn busy={busyId === c.id} disabled={busyId !== 0} onClick={() => add(c)}>Add</Btn>
          </div>
        ))}
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------- one matter: its timeline
const Detail: React.FC<{ id: number }> = ({ id }) => {
  const nav = useSecNav();
  const [adding, setAdding] = useState(nav.param('add') === '1');
  const [closing, setClosing] = useState(false);
  const [msg, setMsg] = useState(nav.param('new') === '1' ? 'The matter is open. Records with the same words join it by themselves, and you can add more by hand.' : '');

  const { data: m, loading, error, reload } = useLoad<SecMatterView>(async () => {
    const r = await secretariatApi.matter(id);
    if (!r.success) throw new Error(r.message || 'Could not load this matter.');
    return r.data;
  }, [id]);

  // who waits for whom, to show next to the actions in the timeline
  const open = useLoad(async () => {
    const r = await secretariatApi.actions({ status: 'open' });
    const map: Record<number, { blocked: boolean; text: string }> = {};
    (r.success && Array.isArray(r.data) ? r.data : []).forEach((a) => { map[a.id] = { blocked: !!a.blocked, text: a.blocker_text || '' }; });
    return map;
  }, [id]);

  const items = m?.items ?? [];
  const isOpen = m?.status === 'open';

  return (
    <Page title={m?.title ?? 'Matter'} subtitle={m ? `Started ${watDay(m.created_at)}` : undefined} back={{ label: 'All matters', onClick: () => nav.go('matters') }}>
      {loading && <Spinner />}
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {msg && <Good>{msg}</Good>}
      {m && (
        <>
          <Card>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={isOpen ? 'green' : 'gray'}>{isOpen ? 'Open' : 'Closed'}</Badge>
              <span className="text-sm text-gray-800">{count(items, ['meeting'])} meeting(s) · {count(items, ['action'])} action(s), {m.open_actions} still open · {count(items, ['letter', 'register'])} letter(s)</span>
            </div>
            {m.keywords && <Muted>Other words: {m.keywords}</Muted>}
            {!isOpen && m.closed_note && <Muted>Closed with the note: {m.closed_note}</Muted>}
            {isOpen ? (
              <div className="flex flex-col sm:flex-row gap-2">
                <Btn onClick={() => setAdding(true)} className="flex-1"><Link2 className="w-4 h-4" />Add to this matter</Btn>
                <Btn data-tour="sec.matter_close" kind="plain" onClick={() => setClosing(true)} className="flex-1">Close this matter</Btn>
              </div>
            ) : <Muted>A closed matter stays in the record. Nothing is deleted.</Muted>}
          </Card>

          <Card title="What happened, in order">
            {items.length === 0 && <Empty>Nothing is on this matter yet. Use “Add to this matter”, or new records join it when their words match its name.</Empty>}
            {items.map((it, i) => {
              const dep = it.kind === 'action' && it.id ? open.data?.[it.id] : undefined;
              return (
                <div key={`${it.kind}-${it.id ?? i}-${i}`} className="rounded-xl border border-gray-200 bg-white p-3 text-gray-900 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={KIND_TONE[it.kind] ?? 'gray'}>{KIND_LABEL[it.kind] ?? it.kind}</Badge>
                    <span className="text-xs text-gray-600">{watDay(it.when)}</span>
                    {it.ref && <span className="text-xs font-bold text-indigo-800">{it.ref}</span>}
                  </div>
                  <div className="text-sm font-bold break-words">{it.title}</div>
                  {it.detail && <div className="text-xs text-gray-700">{STATUS_WORD[it.detail] ?? it.detail}</div>}
                  {dep?.blocked && (
                    <div data-tour="sec.matter_waiting" className="inline-flex items-start gap-1.5 text-xs font-bold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-2 py-1.5">
                      <Hourglass className="w-3.5 h-3.5 mt-0.5 shrink-0" /><span>Waiting for: {dep.text}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </Card>
        </>
      )}
      {adding && m && <AddRecord matterId={m.id} onClose={() => setAdding(false)} onAdded={() => { setMsg('Added to this matter.'); reload(); open.reload(); }} />}
      {closing && m && (
        <ReasonDialog title="Close this matter" label="A note (optional)" confirm="Close the matter" required={false} kind="primary"
          hint="The matter and everything on it stays in the record. You can still read it."
          onClose={() => setClosing(false)}
          onSubmit={async (note) => {
            const r = await secretariatApi.closeMatter(m.id, note);
            if (!r.success) throw new Error(r.message || 'Could not close it.');
            setMsg('The matter is closed.'); reload();
          }} />
      )}
    </Page>
  );
};

// ---------------------------------------------------------------- the list
const SecretariatMatters: React.FC = () => {
  const nav = useSecNav();
  const [q, setQ] = useState('');
  const [openNew, setOpenNew] = useState(false);
  const [counts, setCounts] = useState<Record<number, { meetings: number; actions: number; letters: number }>>({});

  const { data, loading, error, reload } = useLoad(async () => {
    const r = await secretariatApi.matters();
    const list: SecMatter[] = r.success && Array.isArray(r.data) ? r.data : [];
    // open first, then closed; the server already puts the most recent first
    return [...list.filter((x) => x.status === 'open'), ...list.filter((x) => x.status !== 'open')];
  }, []);

  // The list itself carries no counts, so the first 30 matters are asked about one by one, in the background.
  useEffect(() => {
    let cancelled = false;
    (data ?? []).slice(0, 30).forEach((x) => {
      secretariatApi.matter(x.id).then((r) => {
        if (cancelled || !r.success) return;
        const items = r.data.items ?? [];
        setCounts((c) => ({ ...c, [x.id]: { meetings: count(items, ['meeting']), actions: count(items, ['action']), letters: count(items, ['letter', 'register']) } }));
      }).catch(() => { /* the card simply shows no counts */ });
    });
    return () => { cancelled = true; };
  }, [data]);

  if (nav.id) return <Detail id={nav.id} />;

  const s = q.trim().toLowerCase();
  const shown = (data ?? []).filter((x) => !s || `${x.title} ${x.keywords ?? ''}`.toLowerCase().includes(s));

  return (
    <Page title="Matters" subtitle="Everything about one subject, in one place"
      right={<Btn data-tour="sec.matter_open_button" onClick={() => setOpenNew(true)}><Plus className="w-4 h-4" />Open a new matter</Btn>}>
      <div className="relative">
        <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the matters" className={`${inputCls} pl-9`} />
      </div>
      {loading && <Spinner />}
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {data && data.length === 0 && <Empty>No matters yet. Open one for a subject you want to follow, for example “Lekki gate arrangements”.</Empty>}
      {data && data.length > 0 && shown.length === 0 && <Empty>No matter matches those words.</Empty>}
      {shown.map((x) => {
        const c = counts[x.id];
        return (
          <button key={x.id} data-tour={shown[0]?.id === x.id ? 'sec.matter_row' : undefined} onClick={() => nav.go('matters', { id: x.id })} className="w-full text-left bg-white rounded-xl border border-gray-200 p-4 hover:shadow-md transition min-h-[64px] space-y-1 text-gray-900">
            <div className="flex items-center justify-between gap-2">
              <div className="font-extrabold text-gray-900 break-words min-w-0">{x.title}</div>
              <Badge tone={x.status === 'open' ? 'green' : 'gray'}>{x.status === 'open' ? 'Open' : 'Closed'}</Badge>
            </div>
            <div className="text-sm text-gray-700">
              {c ? `${c.meetings} meeting(s) · ${c.actions} action(s) · ${c.letters} letter(s)` : 'Counting what is on it...'}
            </div>
            <div className="text-xs text-gray-600">Last activity {watDay(x.updated_at)}</div>
          </button>
        );
      })}
      {openNew && <OpenMatter onClose={() => setOpenNew(false)} onOpened={(id, addNow) => nav.go('matters', { id, new: 1, add: addNow ? 1 : undefined })} />}
    </Page>
  );
};

export default SecretariatMatters;
