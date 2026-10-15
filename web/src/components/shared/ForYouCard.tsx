import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ScrollText, CalendarDays, Megaphone, ListChecks, BookOpen, Search, Mail } from 'lucide-react';
import { secretariatApi, SecAction, SecMeeting, SecNotice, SecLibraryItem } from '../../services/api';
import { Badge, Btn, ErrorBox, Modal, ReasonDialog, errMsg, inputCls, plainDate, watDay, watTime } from '../../pages/secretariat/ui';
import LettersForMe from './LettersForMe';

// "For you": what the Secretariat has for this person - actions to do, meetings they are invited to, notices not
// read yet - on every working role's dashboard. It hides itself when there is nothing for the person and shows
// nothing at all if the server cannot be reached (it never gets in the way of the dashboard).
// Letters the Secretary sent to this person show as "N new letters" and open "Letters for me" (a pop-up that works in
// every role's layout); a tap on a letter notification opens it too (the address carries ?letter=<id>).

const LibraryModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<SecLibraryItem[] | null>(null);
  const [open, setOpen] = useState<SecLibraryItem | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      secretariatApi.library(q.trim() || undefined)
        .then((r) => { if (live) { setItems(r.success && Array.isArray(r.data) ? r.data : []); setError(''); } })
        .catch((e) => { if (live) setError(errMsg(e, 'Could not open the library.')); });
    }, q ? 250 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [q]);

  return (
    <Modal title={open ? open.title : 'The library'} onClose={onClose} wide>
      {open ? (
        <>
          <button onClick={() => setOpen(null)} className="text-sm font-bold text-indigo-700 min-h-[44px] -my-2">&larr; Back to the list</button>
          <div className="text-xs text-gray-600">{open.category} · version {open.version}</div>
          <div className="text-sm text-gray-900 whitespace-pre-wrap">{open.body}</div>
        </>
      ) : (
        <>
          <div className="relative">
            <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the library" className={`${inputCls} pl-9`} />
          </div>
          {error && <ErrorBox>{error}</ErrorBox>}
          {items && items.length === 0 && <div className="text-sm text-gray-600 py-4 text-center">Nothing here yet.</div>}
          {(items ?? []).map((i) => (
            <button key={i.id} onClick={() => setOpen(i)} className="w-full text-left rounded-xl border border-gray-200 p-3 hover:bg-gray-50 min-h-[56px]">
              <div className="font-bold text-gray-900">{i.title}</div>
              <div className="text-xs text-gray-600">{i.category}</div>
            </button>
          ))}
        </>
      )}
    </Modal>
  );
};

const ForYouCard: React.FC = () => {
  const [actions, setActions] = useState<SecAction[]>([]);
  const [invites, setInvites] = useState<SecMeeting[]>([]);
  const [notices, setNotices] = useState<SecNotice[]>([]);
  const [shown, setShown] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [doneFor, setDoneFor] = useState<SecAction | null>(null);
  const [cannotFor, setCannotFor] = useState<SecMeeting | null>(null);
  const [reading, setReading] = useState<SecNotice | null>(null);
  const [library, setLibrary] = useState(false);
  const [lettersUnread, setLettersUnread] = useState(0);
  const [letters, setLetters] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const letterParam = Number(searchParams.get('letter')) || 0;
  const [letterId, setLetterId] = useState(0);
  const [busy, setBusy] = useState<number | null>(null);
  const [problem, setProblem] = useState('');

  const load = useCallback(async () => {
    try {
      const s = await secretariatApi.mySummary();
      if (!s.success || !s.data) { setShown(false); return; }
      const lu = s.data.letters_unread ?? 0;
      setLettersUnread(lu);
      if (s.data.open_actions + s.data.invitations + s.data.unread_notices + lu === 0) { setShown(false); setActions([]); setInvites([]); setNotices([]); return; }
      const [a, i, n] = await Promise.all([
        s.data.open_actions > 0 ? secretariatApi.myActions() : Promise.resolve(null),
        s.data.invitations > 0 ? secretariatApi.myInvitations() : Promise.resolve(null),
        s.data.unread_notices > 0 ? secretariatApi.myNotices() : Promise.resolve(null),
      ]);
      setActions(a && a.success && Array.isArray(a.data) ? a.data.filter((x) => x.status === 'open') : []);
      setInvites(i && i.success && Array.isArray(i.data) ? i.data : []);
      setNotices(n && n.success && Array.isArray(n.data) ? n.data.filter((x) => !x.read) : []);
      setShown(true);
    } catch {
      setShown(false); // fail quietly: the dashboard carries on without this card
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!letterParam) return;
    setLetterId(letterParam); setLetters(true);
    const next = new URLSearchParams(searchParams); next.delete('letter'); setSearchParams(next, { replace: true });
  }, [letterParam]); // eslint-disable-line react-hooks/exhaustive-deps

  const reply = async (m: SecMeeting, r: 'coming' | 'cannot', reason?: string) => {
    setBusy(m.id); setProblem('');
    try { await secretariatApi.replyToMeeting(m.id, r, reason); await load(); }
    catch (e) { setProblem(errMsg(e)); } finally { setBusy(null); }
  };
  const openNotice = async (n: SecNotice) => {
    setReading(n);
    try { await secretariatApi.readNotice(n.id); setNotices((cur) => cur.filter((x) => x.id !== n.id)); } catch { /* it will still be unread next time */ }
  };

  // Opening a letter changes the unread count: ask the server again, so the number is exact (a letter that was already
  // read does not lower it). Kept in useCallback so the pop-up is not told about a new function on every draw.
  const onLetterOpened = useCallback(() => { load(); }, [load]);
  const closeLetters = useCallback(() => { setLetters(false); setLetterId(0); load(); }, [load]);

  if (!shown && !library && !letters) return null;

  const visible = showAll ? actions : actions.slice(0, 4);

  return (
    <>
      {shown && (
        <div data-tour="dashboard.for_you_card" className="bg-white rounded-2xl border border-indigo-300 p-5 space-y-4 shadow-sm text-gray-900">
          <div className="flex items-center gap-3">
            <span className="w-12 h-12 rounded-2xl bg-indigo-600 flex items-center justify-center shrink-0"><ScrollText className="w-6 h-6 text-white" /></span>
            <div className="min-w-0">
              <h3 className="text-xl font-black text-gray-900">For you</h3>
              <p className="text-sm text-gray-500">Things the Secretariat has for you</p>
            </div>
          </div>

          {problem && <ErrorBox>{problem}</ErrorBox>}

          {actions.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-gray-500"><ListChecks className="w-4 h-4" />Things to do · {actions.length}</div>
              {visible.map((a) => (
                <div key={a.id} className={`rounded-xl border p-3 space-y-2 ${a.overdue ? 'border-red-300 bg-red-50' : 'border-gray-200 bg-gray-50'}`}>
                  <div className="text-sm font-bold text-gray-900">{a.text}</div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-xs font-semibold ${a.overdue ? 'text-red-700' : 'text-gray-600'}`}>
                      {a.overdue ? `${a.days_overdue ?? ''} day(s) overdue` : a.due_date ? `by ${plainDate(a.due_date)}` : 'no day set'}
                    </span>
                    <button onClick={() => setDoneFor(a)} className="h-11 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold">Done</button>
                  </div>
                </div>
              ))}
              {actions.length > 4 && (
                <button onClick={() => setShowAll(!showAll)} className="text-sm font-bold text-indigo-700 min-h-[44px]">{showAll ? 'Show fewer' : `Show all ${actions.length}`}</button>
              )}
            </div>
          )}

          {invites.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-gray-500"><CalendarDays className="w-4 h-4" />You are invited</div>
              {invites.map((m) => (
                <div key={m.id} className="rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-2">
                  <div className="text-sm font-bold text-gray-900">{m.title}</div>
                  <div className="text-xs text-gray-700">{watDay(m.starts_at)}, {watTime(m.starts_at)}{m.venue ? ` · ${m.venue}` : ''}</div>
                  <div className="flex flex-wrap items-center gap-2">
                    {m.my_reply === 'coming' && <Badge tone="green">You said: Coming</Badge>}
                    {m.my_reply === 'cannot' && <Badge tone="red">You said: Cannot come</Badge>}
                    {m.my_reply !== 'coming' && (
                      <button disabled={busy === m.id} onClick={() => reply(m, 'coming')} className="h-11 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold disabled:opacity-60">Coming</button>
                    )}
                    {m.my_reply !== 'cannot' && (
                      <button disabled={busy === m.id} onClick={() => setCannotFor(m)} className="h-11 px-5 rounded-lg border border-gray-300 bg-white text-gray-800 text-sm font-extrabold hover:bg-gray-50 disabled:opacity-60">Cannot come</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {lettersUnread > 0 && (
            <div className="space-y-2">
              <button onClick={() => { setLetterId(0); setLetters(true); }} className="w-full text-left rounded-xl border border-indigo-300 bg-indigo-50 p-3 min-h-[56px] flex items-center gap-3">
                <Mail className="w-5 h-5 text-indigo-700 shrink-0" />
                <span className="text-sm font-bold text-gray-900">{lettersUnread} new {lettersUnread === 1 ? 'letter' : 'letters'}<span className="block text-xs font-normal text-gray-700">Tap to read them</span></span>
              </button>
            </div>
          )}

          {notices.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-gray-500"><Megaphone className="w-4 h-4" />Notices to read · {notices.length}</div>
              {notices.map((n) => (
                <button key={n.id} onClick={() => openNotice(n)} className="w-full text-left rounded-xl border border-amber-300 bg-amber-50 p-3 min-h-[56px]">
                  <div className="text-sm font-bold text-gray-900">{n.title}</div>
                  <div className="text-xs text-gray-700">From {n.creator_name} · tap to read</div>
                </button>
              ))}
            </div>
          )}

          <button data-tour="letters.for_me_link" onClick={() => { setLetterId(0); setLetters(true); }} className="flex items-center gap-2 text-sm font-bold text-indigo-700 min-h-[44px]"><Mail className="w-4 h-4" />Letters for me</button>
          <button onClick={() => setLibrary(true)} className="flex items-center gap-2 text-sm font-bold text-indigo-700 min-h-[44px]"><BookOpen className="w-4 h-4" />Open the library (rules and policies)</button>
        </div>
      )}

      {doneFor && (
        <ReasonDialog title="Mark as done" label="A note for the Secretary (optional)" confirm="Done" required={false} kind="green"
          onClose={() => setDoneFor(null)}
          onSubmit={async (note) => { await secretariatApi.done(doneFor.id, note); await load(); }} />
      )}
      {cannotFor && (
        <ReasonDialog title="You cannot come" label="Why can you not come?" confirm="Tell the Secretary" kind="primary"
          onClose={() => setCannotFor(null)}
          onSubmit={async (reason) => { await secretariatApi.replyToMeeting(cannotFor.id, 'cannot', reason); await load(); }} />
      )}
      {reading && (
        <Modal title={reading.title} onClose={() => setReading(null)}>
          <div className="text-xs text-gray-600">From {reading.creator_name} · {watDay(reading.created_at)}</div>
          <div className="text-sm text-gray-900 whitespace-pre-wrap">{reading.body}</div>
          <Btn full onClick={() => setReading(null)}>Close</Btn>
        </Modal>
      )}
      {library && <LibraryModal onClose={() => setLibrary(false)} />}
      {letters && <LettersForMe openId={letterId || undefined} onClose={closeLetters} onChanged={onLetterOpened} />}
    </>
  );
};

export default ForYouCard;
