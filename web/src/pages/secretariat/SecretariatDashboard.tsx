import React, { useEffect, useRef, useState } from 'react';
import { CalendarDays, FileText, ListChecks, Megaphone, Archive, Search, Sparkles, Mail, PenLine, Library, Loader2, ClipboardCheck, FolderOpen } from 'lucide-react';
import { secretariatApi, SecAction, SecHit, SecMeeting } from '../../services/api';
import { GuideCard } from '../../components/shared/AttendanceCard';
import ForYouCard from '../../components/shared/ForYouCard';
import { useAuth } from '../../hooks/useAuth';
import ApprovalRow from './ApprovalRow';
import { Badge, Card, ErrorBox, Page, Spinner, errMsg, kindWord, plainDate, useLoad, useSecNav, watDay, watTime, inputCls } from './ui';

// The morning view. The Secretary (and the Admin, who also approves letters here) sees what needs attention today,
// and can ask the records a question in everyday words.
const Big: React.FC<{ icon: React.ReactNode; title: string; sub: string; onClick: () => void }> = ({ icon, title, sub, onClick }) => (
  <button onClick={onClick} className="text-left bg-white rounded-2xl border border-gray-200 p-4 shadow-sm hover:shadow-md hover:border-gray-300 transition min-h-[88px] w-full">
    <span className="block mb-2 text-indigo-700">{icon}</span>
    <span className="block text-base font-bold text-gray-900">{title}</span>
    <span className="block text-sm text-gray-600">{sub}</span>
  </button>
);

const MeetingLine: React.FC<{ m: SecMeeting; onClick: () => void }> = ({ m, onClick }) => (
  <button onClick={onClick} className="w-full text-left rounded-xl border border-gray-200 p-3 hover:bg-gray-50 min-h-[56px]">
    <div className="font-extrabold text-gray-900">{m.title}</div>
    <div className="text-sm text-gray-700">{watDay(m.starts_at)}, {watTime(m.starts_at)}{m.venue ? ` · ${m.venue}` : ''}</div>
    <div className="text-xs text-gray-600 mt-0.5">{m.coming} coming · {m.cannot} cannot · {m.pending} not answered yet</div>
  </button>
);

const ActionLine: React.FC<{ a: SecAction; onClick: () => void }> = ({ a, onClick }) => (
  <button onClick={onClick} className="w-full text-left rounded-xl border border-gray-200 p-3 hover:bg-gray-50 min-h-[56px]">
    <div className="font-bold text-gray-900">{a.text}</div>
    <div className="text-sm">
      <span className="text-gray-700">{a.owner_name}</span>
      {a.due_date && <span className={a.overdue ? 'text-red-700 font-extrabold' : 'text-gray-700'}> · {a.overdue ? `${a.days_overdue ?? ''} day(s) overdue` : `due ${plainDate(a.due_date)}`}</span>}
    </div>
  </button>
);

const SecretariatDashboard: React.FC = () => {
  const nav = useSecNav();
  const { user } = useAuth();
  const isAdmin = user?.selectedRole === 'admin';
  const { data: b, loading, error, reload } = useLoad(async () => {
    const r = await secretariatApi.brief();
    if (!r.success) throw new Error(r.message || 'Could not load the morning view.');
    return r.data;
  }, []);

  // ---- "Ask the records"
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<SecHit[] | null>(null);
  const [hitMsg, setHitMsg] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState('');
  const seq = useRef(0);

  const ask = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = q.trim();
    if (!text) return;
    const mine = ++seq.current;
    setSearching(true); setSearchErr('');
    try {
      const r = await secretariatApi.search(text);
      if (mine !== seq.current) return;
      setHits(Array.isArray(r.data) ? r.data : []);
      setHitMsg(r.message || '');
    } catch (err) { if (mine === seq.current) setSearchErr(errMsg(err)); } finally { if (mine === seq.current) setSearching(false); }
  };
  useEffect(() => { if (!q.trim()) { setHits(null); setHitMsg(''); } }, [q]);

  const openHit = (h: SecHit) => {
    switch (h.kind) {
      case 'decision': case 'minutes': return nav.go('minutes', { id: h.id });
      case 'action': return nav.go('actions');
      case 'letter': case 'circular': case 'memo': return nav.go('letters', { id: h.id });
      case 'register': return nav.go('register');
      case 'meeting': return nav.go('meetings', { id: h.id });
      case 'notice': return nav.go('notices', { id: h.id });
      case 'library': return nav.go('library', { id: h.id });
      default: return undefined;
    }
  };

  const grouped = (hits ?? []).reduce<Record<string, SecHit[]>>((acc, h) => { (acc[h.kind] ||= []).push(h); return acc; }, {});

  return (
    <Page title="Secretariat" subtitle={isAdmin ? 'The force paperwork, with the Admin view' : 'Your morning view'}>
      <form onSubmit={ask} className="space-y-2">
        <label className="block text-sm font-bold text-gray-800" htmlFor="sec-ask">Ask the records</label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input id="sec-ask" value={q} onChange={(e) => setQ(e.target.value)} placeholder="For example: what did we decide about the Lekki gate" className={`${inputCls} pl-9 h-12`} />
          </div>
          <button type="submit" disabled={searching || !q.trim()} className="h-12 px-5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold disabled:opacity-50 flex items-center gap-2">
            {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : null}Search
          </button>
        </div>
      </form>
      {searchErr && <ErrorBox>{searchErr}</ErrorBox>}
      {hits && (
        <Card title={hits.length ? `Found ${hits.length}` : 'Nothing found'}>
          {hits.length === 0 && <div className="text-sm text-gray-700">{hitMsg || 'Nothing matched. Try fewer or different words.'}</div>}
          {Object.entries(grouped).map(([kind, list]) => (
            <div key={kind} className="space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wide text-gray-500">{kindWord(kind)}</div>
              {list.map((h) => (
                <button key={`${kind}-${h.id}`} onClick={() => openHit(h)} className="w-full text-left rounded-xl border border-gray-200 p-3 hover:bg-gray-50 min-h-[56px]">
                  <div className="font-bold text-gray-900">{h.title}{h.ref ? <span className="text-gray-500 font-semibold"> · {h.ref}</span> : null}</div>
                  <div className="text-sm text-gray-700">{h.snippet}</div>
                  {h.when && <div className="text-xs text-gray-500 mt-0.5">{plainDate(h.when)}</div>}
                </button>
              ))}
            </div>
          ))}
        </Card>
      )}

      {loading && <Spinner />}
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}

      {b && (
        <>
          <div className="text-lg font-extrabold text-gray-900">{b.greeting}</div>

          {b.letters_awaiting_approval.length > 0 && (
            <Card title={isAdmin ? 'Letters waiting for approval' : 'Letters waiting for the Admin'} tone="amber">
              {b.letters_awaiting_approval.map((d) => (
                <ApprovalRow key={d.id} doc={d} isAdmin={isAdmin} onOpen={() => nav.go('letters', { id: d.id })} onChanged={reload} />
              ))}
            </Card>
          )}

          {(b.meetings_today.length > 0 || b.meetings_soon.length > 0) && (
            <Card title="Meetings">
              {b.meetings_today.length > 0 && <div className="text-xs font-extrabold uppercase tracking-wide text-gray-500">Today</div>}
              {b.meetings_today.map((m) => <MeetingLine key={m.id} m={m} onClick={() => nav.go('meetings', { id: m.id })} />)}
              {b.meetings_soon.length > 0 && <div className="text-xs font-extrabold uppercase tracking-wide text-gray-500">Coming up this week</div>}
              {b.meetings_soon.map((m) => <MeetingLine key={m.id} m={m} onClick={() => nav.go('meetings', { id: m.id })} />)}
            </Card>
          )}

          {b.actions_overdue.length > 0 && (
            <Card title={`Overdue actions · ${b.actions_overdue.length}`} tone="red">
              {b.actions_overdue.map((a) => <ActionLine key={a.id} a={a} onClick={() => nav.go('actions')} />)}
            </Card>
          )}
          {b.actions_due.length > 0 && (
            <Card title={`Due today or tomorrow · ${b.actions_due.length}`}>
              {b.actions_due.map((a) => <ActionLine key={a.id} a={a} onClick={() => nav.go('actions')} />)}
            </Card>
          )}
          {b.actions_without_owner.length > 0 && (
            <Card title={`Actions with nobody to do them · ${b.actions_without_owner.length}`} tone="amber">
              {b.actions_without_owner.map((a) => <ActionLine key={a.id} a={a} onClick={() => nav.go('actions')} />)}
            </Card>
          )}

          {b.drafts.length > 0 && (
            <Card title={`Drafts you have not sent · ${b.drafts.length}`}>
              {b.drafts.map((d) => (
                <button key={d.id} onClick={() => nav.go('letters', { id: d.id })} className="w-full text-left rounded-xl border border-gray-200 p-3 hover:bg-gray-50 min-h-[56px]">
                  <div className="font-bold text-gray-900">{d.subject}</div>
                  {d.return_note && <div className="text-sm text-amber-800 font-semibold">Sent back: {d.return_note}</div>}
                </button>
              ))}
            </Card>
          )}

          {b.replies_awaited.length > 0 && (
            <Card title={`Replies we are waiting for · ${b.replies_awaited.length}`}>
              {b.replies_awaited.map((r) => (
                <button key={r.id} onClick={() => nav.go('register')} className="w-full text-left rounded-xl border border-gray-200 p-3 hover:bg-gray-50 min-h-[56px]">
                  <div className="font-bold text-gray-900">{r.subject}</div>
                  <div className="text-sm text-gray-700">{r.party}{r.waiting_days ? ` · waiting ${r.waiting_days} day(s)` : ''}{r.reply_late ? <span className="text-red-700 font-extrabold"> · late</span> : null}</div>
                </button>
              ))}
            </Card>
          )}

          {b.notices_with_unread.length > 0 && (
            <Card title="Notices not read by everyone yet">
              {b.notices_with_unread.map((n) => (
                <button key={n.id} onClick={() => nav.go('notices', { id: n.id })} className="w-full text-left rounded-xl border border-gray-200 p-3 hover:bg-gray-50 min-h-[56px] flex items-center justify-between gap-2">
                  <span className="font-bold text-gray-900">{n.title}</span>
                  <Badge tone="amber">read by {n.read_count ?? 0} of {n.total ?? 0}</Badge>
                </button>
              ))}
            </Card>
          )}

          {b.operations_starting.length > 0 && (
            <Card title="Operations starting soon">
              {b.operations_starting.map((s, i) => <div key={i} className="text-sm text-gray-900">• {s}</div>)}
            </Card>
          )}

          {(b.priorities ?? []).length > 0 && (
            <Card title="What matters most (in this order)" tone="red">
              {(b.priorities ?? []).map((p, i) => (
                <div key={i} className="text-sm text-gray-900 border-b border-gray-100 pb-2 last:border-0">
                  <div className="font-extrabold">{i + 1}. {p.title}</div>
                  <div className="text-gray-700">{p.why}</div>
                </div>
              ))}
            </Card>
          )}
          {(b.patterns ?? []).length > 0 && (
            <Card title="What keeps slipping" tone="amber">
              {(b.patterns ?? []).map((p, i) => (
                <div key={i} className="text-sm text-gray-900">• {p.text}</div>
              ))}
            </Card>
          )}
          {b.things_noticed.length > 0 && (
            <Card title="Things I noticed" tone="green">
              {b.things_noticed.map((s, i) => (
                <div key={i} className="text-sm text-gray-900 flex gap-2"><Sparkles className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />{s}</div>
              ))}
            </Card>
          )}

          {b.letters_awaiting_approval.length + b.meetings_today.length + b.meetings_soon.length + b.actions_overdue.length + b.actions_due.length +
            b.actions_without_owner.length + b.drafts.length + b.replies_awaited.length + b.notices_with_unread.length + b.operations_starting.length + b.things_noticed.length === 0 && (
            <Card tone="green"><div className="text-sm font-bold text-gray-900">All clear. Nothing needs your attention right now.</div></Card>
          )}
        </>
      )}

      <ForYouCard />
      <GuideCard />

      <div className="text-xl font-extrabold text-gray-900 pt-2">Go to</div>
      <div className="grid grid-cols-2 gap-3">
        <Big icon={<CalendarDays className="w-7 h-7" />} title="Meetings" sub="Plan and invite" onClick={() => nav.go('meetings')} />
        <Big icon={<FileText className="w-7 h-7" />} title="Minutes" sub="Write them in a minute" onClick={() => nav.go('minutes')} />
        <Big icon={<ListChecks className="w-7 h-7" />} title="Actions" sub="Who must do what" onClick={() => nav.go('actions')} />
        <Big icon={<PenLine className="w-7 h-7" />} title="Letters" sub="Write and send" onClick={() => nav.go('letters')} />
        <Big icon={<Megaphone className="w-7 h-7" />} title="Notices" sub="Who has read them" onClick={() => nav.go('notices')} />
        <Big icon={<Mail className="w-7 h-7" />} title="Register" sub="Letters in and out" onClick={() => nav.go('register')} />
        <Big icon={<FolderOpen className="w-7 h-7" />} title="Matters" sub="Everything about one subject" onClick={() => nav.go('matters')} />
        <Big icon={<ClipboardCheck className="w-7 h-7" />} title="Attendance" sub="People, operations, roll calls" onClick={() => nav.go('attendance')} />
        <Big icon={<Library className="w-7 h-7" />} title="Library" sub="Rules and policies" onClick={() => nav.go('library')} />
        <Big icon={<Archive className="w-7 h-7" />} title="Operation File" sub="The pack for an operation" onClick={() => nav.go('operation-file')} />
      </div>
    </Page>
  );
};

export default SecretariatDashboard;
