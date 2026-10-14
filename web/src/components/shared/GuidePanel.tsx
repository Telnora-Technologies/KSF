import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { HelpCircle, Search, X, ChevronLeft, ChevronRight, Lightbulb, Navigation, Loader2 } from 'lucide-react';
import LearnSection from '../tutor/LearnSection';
import { guideApi, ApiGuideMe, ApiGuideTopic, ApiGuideAskResult, ApiGuideTopicSummary } from '../../services/api';

// KSF Guide: a rule-based helper (NOT AI). It greets the person from real facts about their day,
// lists the how-to guides for their role, answers typed questions by matching the guides we wrote,
// and saves (or passes on) a question it cannot answer. The server decides what each person sees.

// The website's pages for each role: the `?page=` names that role's layout understands (see the
// *Layout.tsx file of each role). A "Take me there" button is shown only when the guide's page
// exists for the person's role, so it never opens the wrong place.
export const LAYOUT_PAGES: Record<string, string[]> = {
  '/admin': ['dashboard', 'settings', 'notifications', 'operation-map', 'routine-checks', 'attendance', 'user-management', 'operations', 'special-roles', 'assign-gideon', 'bulk-import', 'gps-tracking', 'daily-summary', 'emergency-push', 'communication', 'insights', 'findings', 'sec-dashboard', 'sec-meetings', 'sec-minutes', 'sec-actions', 'sec-letters', 'sec-notices', 'sec-register', 'sec-library', 'sec-operation-file', 'sec-attendance', 'sec-matters'],
  '/secretariat': ['dashboard', 'meetings', 'minutes', 'actions', 'letters', 'notices', 'register', 'library', 'operation-file', 'attendance', 'matters', 'chat', 'settings', 'notifications'],
  '/inventory': ['dashboard', 'items', 'requests', 'reports', 'chat', 'settings', 'notifications'],
  '/m-and-e': ['dashboard', 'settings', 'notifications', 'operation-map', 'routine-checks', 'attendance', 'reports', 'blacklist', 'analytics', 'compliance', 'operation-history', 'my-leadership'],
  '/gideon': ['dashboard', 'settings', 'notifications', 'operation-map', 'routine-checks', 'attendance', 'broadcast', 'emergency-push', 'incidents', 'central-map'],
  '/access-control': ['dashboard', 'settings', 'notifications', 'operation-map', 'routine-checks', 'attendance', 'my-leadership', 'vehicle-access-management', 'incident-tagging', 'emergency-push', 'vip-management', 'lost-found'],
  '/surveillance': ['dashboard', 'settings', 'notifications', 'operation-map', 'routine-checks', 'attendance', 'my-leadership', 'tag-incident', 'incident-history', 'emergency-push'],
  '/crowd-control': ['dashboard', 'settings', 'notifications', 'operation-map', 'routine-checks', 'attendance', 'my-leadership', 'report-incident', 'incident-logging', 'alerts', 'emergency-push'],
  '/traffic-unit': ['dashboard', 'settings', 'notifications', 'operation-map', 'routine-checks', 'attendance', 'my-leadership', 'parking-zones', 'assign-zone-officers', 'emergency-push'],
  '/quick-response': ['dashboard', 'settings', 'notifications', 'operation-map', 'routine-checks', 'attendance', 'my-leadership', 'report', 'central-map', 'emergency-push'],
  '/transport': ['dashboard', 'settings', 'notifications', 'myteam'],
  '/conductor': ['dashboard', 'settings', 'notifications'],
  '/finance': ['dashboard', 'warnings', 'money-in', 'payments', 'advances', 'ledger', 'documents', 'accounts', 'budgets', 'reconcile', 'receipts', 'reports', 'setup', 'audit', 'chat', 'settings', 'notifications'],
};

// Which website page each guide is about. The first page that exists for the person's role wins;
// `notOn` lists roles whose dashboard does not have what the guide describes (no check-in card).
const NO_CHECK_IN = ['/admin', '/m-and-e', '/inventory', '/secretariat', '/transport', '/conductor'];
const GUIDE_PAGES: Record<string, { pages: string[]; notOn?: string[] }> = {
  'check-in': { pages: ['dashboard'], notOn: NO_CHECK_IN },
  'check-out': { pages: ['dashboard'], notOn: NO_CHECK_IN },
  'routine-send': { pages: ['routine-checks'] },
  'routine-asked': { pages: ['routine-checks'] },
  'routine-ask': { pages: ['routine-checks'] },
  'routine-overview': { pages: ['routine-checks'] },
  'notifications-on': { pages: ['settings'] },
  'location-always': { pages: ['settings'] },
  'change-password': { pages: ['settings'] },
  'change-pin': { pages: ['settings'] },
  'switch-role': { pages: ['settings'] },
  'operation-map': { pages: ['operation-map'] },
  'notifications-open': { pages: ['notifications'] },
  'my-team': { pages: ['my-leadership', 'myteam'] },
  'who-checked-in': { pages: ['attendance'] },
  'find-person': { pages: ['operation-map'] },
  // Traffic Unit
  'zone-count': { pages: ['parking-zones'] },
  'zone-full-reopen': { pages: ['parking-zones'] },
  'zone-over': { pages: ['parking-zones'] },
  'zone-assign': { pages: ['assign-zone-officers'] },
  // Access Control
  'vehicle-log': { pages: ['vehicle-access-management'] },
  'report-access': { pages: ['incident-tagging'] },
  'alert-qrf': { pages: ['emergency-push'] },
  'vip-lostfound': { pages: ['vip-management'] },
  // Surveillance, Crowd Control, QRF
  'surv-report': { pages: ['tag-incident'] },
  'cc-report': { pages: ['report-incident'] },
  'cc-alerts': { pages: ['alerts'] },
  'qrf-report': { pages: ['report'] },
  // Gideon
  'gideon-command': { pages: ['operation-map'] },
  'gideon-broadcast': { pages: ['broadcast'] },
  'gideon-emergency': { pages: ['emergency-push'] },
  'gideon-events': { pages: ['incidents'] },
  // Admin
  'admin-new-operation': { pages: ['operations'] },
  'admin-assign-gideon': { pages: ['assign-gideon'] },
  'admin-roster': { pages: ['special-roles'] },
  'admin-add-user': { pages: ['user-management'] },
  'admin-bulk-import': { pages: ['bulk-import'] },
  'admin-reset-password': { pages: ['user-management'] },
  'admin-end-operation': { pages: ['operations'] },
  'admin-checkins': { pages: ['attendance'] },
  'admin-tracking': { pages: ['gps-tracking'] },
  // Secretariat. The Secretary's own section uses the plain page names; the Admin opens the same screens as
  // "sec-..." pages inside the Admin section, so each guide lists both (the first one that exists for the person wins).
  'sec-minutes': { pages: ['sec-minutes', 'minutes'] },
  'sec-actions': { pages: ['sec-actions', 'actions'] },
  'sec-blocked': { pages: ['sec-actions', 'actions'] },
  'sec-letter': { pages: ['sec-letters', 'letters'] },
  'sec-approve': { pages: ['sec-letters', 'letters'] },
  'sec-notice': { pages: ['sec-notices', 'notices'] },
  'sec-meeting': { pages: ['sec-meetings', 'meetings'] },
  'sec-brief': { pages: ['sec-meetings', 'meetings'] },
  'sec-priorities': { pages: ['sec-dashboard', 'dashboard'] },
  'sec-matter': { pages: ['sec-dashboard', 'dashboard'] },
  'sec-find': { pages: ['sec-dashboard', 'dashboard'] },
  'sec-attendance': { pages: ['sec-attendance', 'attendance'] },
  'sec-register': { pages: ['sec-register', 'register'] },
  'sec-opfile': { pages: ['sec-operation-file', 'operation-file'] },
  'sec-library': { pages: ['sec-library', 'library'] },
  // what is addressed to everyone is shown on the "For you" card of every working dashboard
  'sec-my-actions': { pages: ['dashboard'] },
  'sec-my-invitation': { pages: ['dashboard'] },
  'sec-my-notices': { pages: ['dashboard'] },
  // Inventory (the Guardian's section)
  'inv-issue': { pages: ['items'] },
  'inv-return': { pages: ['items'] },
  'inv-add': { pages: ['items'] },
  'inv-find': { pages: ['items'] },
  'inv-requests': { pages: ['requests'] },
  'inv-ready': { pages: ['reports'] },
  'inv-confirm': { pages: ['dashboard'] },
  // Admin: charts, problems and the Assistant
  'admin-insights': { pages: ['insights'] },
  'admin-problems': { pages: ['findings'] },
  'admin-checks-settings': { pages: ['findings'] },
  'admin-assistant-agent': { pages: ['dashboard'] },
  // M&E
  'me-review-report': { pages: ['reports'] },
  'me-blacklist': { pages: ['blacklist'] },
  'me-analytics': { pages: ['analytics'] },
  'me-operations': { pages: ['operation-history'] },
  'me-my-team': { pages: ['my-leadership'] },
};

// The website page for a guide, for the role whose dashboard the person is on (or undefined).
const webPageFor = (guideId: string, pathname: string): string | undefined => {
  const base = `/${pathname.split('/')[1] || ''}`;
  const entry = GUIDE_PAGES[guideId];
  if (!entry || entry.notOn?.includes(base)) return undefined;
  const existing = LAYOUT_PAGES[base] ?? [];
  return entry.pages.find((p) => existing.includes(p));
};

// A direct answer ("Am I checked in?") carries a phone screen path; these two have a web page.
const ANSWER_GUIDES: Record<string, string> = {
  '/(app)/dashboard': 'check-in',
  '/(app)/myLeadership': 'my-team',
};

const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong. Please try again.');

interface GuidePanelProps {
  onClose: () => void;
}

const GuidePanel: React.FC<GuidePanelProps> = ({ onClose }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [me, setMe] = useState<ApiGuideMe | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [text, setText] = useState('');
  const [asked, setAsked] = useState('');
  const [answer, setAnswer] = useState<ApiGuideAskResult | null>(null);
  const [asking, setAsking] = useState(false);
  const [topic, setTopic] = useState<ApiGuideTopic | null>(null);
  const [topicLoading, setTopicLoading] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = () => {
    setLoadFailed(false);
    guideApi.me().then((res) => { if (res.success) setMe(res.data); else setLoadFailed(true); }).catch(() => setLoadFailed(true));
  };
  useEffect(load, []);

  const groups = useMemo(() => {
    const map = new Map<string, ApiGuideTopicSummary[]>();
    for (const t of me?.topics ?? []) map.set(t.category, [...(map.get(t.category) ?? []), t]);
    return Array.from(map.entries());
  }, [me]);

  const ask = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = text.trim();
    if (!q) return;
    setTopic(null);
    setNote(null);
    setAsked(q);
    setAnswer(null);
    setAsking(true);
    try {
      const res = await guideApi.ask(q);
      setAnswer(res.success ? res.data : null);
      if (!res.success) setNote('I could not answer that just now. Please try again.');
    } catch (err) {
      setNote(errorText(err));
    } finally {
      setAsking(false);
    }
  };

  const openTopic = async (id: string) => {
    setTopicLoading(true);
    setNote(null);
    try {
      const res = await guideApi.topic(id);
      if (res.success) setTopic(res.data);
      else setNote('I could not open that guide.');
    } catch (err) {
      setNote(errorText(err));
    } finally {
      setTopicLoading(false);
    }
  };

  const send = async (sendTo?: 'team_lead' | 'admin') => {
    setSaving(true);
    try {
      const res = await guideApi.saveQuestion({ text: asked, send_to: sendTo });
      setNote(res.message || 'Thank you.');
      if (!sendTo) { setAsked(''); setText(''); setAnswer(null); }
    } catch (err) {
      setNote(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const goToPage = (page?: string) => {
    if (page) {
      onClose();
      navigate(`${location.pathname}?page=${page}`);
    }
  };
  const answerPage = webPageFor(ANSWER_GUIDES[answer?.answer_route ?? ''] ?? '', location.pathname);
  const topicPage = topic ? webPageFor(topic.id, location.pathname) : undefined;

  const topicButton = (t: ApiGuideTopicSummary) => (
    <button key={t.id} onClick={() => openTopic(t.id)} className="w-full flex items-center justify-between gap-3 text-left bg-white border border-gray-200 hover:bg-gray-50 rounded-xl px-4 py-3">
      <span className="text-sm font-semibold text-gray-900">{t.title}</span>
      <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
    </button>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" role="dialog" aria-label="KSF Guide">
      <div className="bg-gray-50 w-full sm:max-w-xl max-h-[92vh] sm:rounded-2xl rounded-t-2xl shadow-xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 bg-white border-b border-gray-200">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center"><HelpCircle className="w-5 h-5 text-white" /></span>
            <div>
              <div className="font-extrabold text-gray-900">KSF Guide</div>
              <div className="text-xs text-gray-500">Ask me how to do things</div>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close the Guide" className="p-2 rounded-lg hover:bg-gray-100"><X className="w-5 h-5 text-gray-600" /></button>
        </div>

        <div className="overflow-y-auto p-5 space-y-4">
          {note && <div className="text-sm text-gray-800 bg-amber-50 border border-amber-200 rounded-xl p-3">{note}</div>}

          {!topic && !topicLoading && <LearnSection onClose={onClose} />}

          {topic ? (
            <div className="space-y-3">
              <button onClick={() => setTopic(null)} className="flex items-center gap-1 text-sm font-bold text-indigo-600"><ChevronLeft className="w-4 h-4" /> All topics</button>
              <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-3">
                <h2 className="text-xl font-extrabold text-gray-900">{topic.title}</h2>
                {topic.intro && <p className="text-sm text-gray-600">{topic.intro}</p>}
                <ol className="space-y-2.5">
                  {topic.steps.map((s, i) => (
                    <li key={i} className="flex gap-3 items-start">
                      <span className="w-7 h-7 rounded-full bg-indigo-600 text-white text-sm font-bold flex items-center justify-center shrink-0">{i + 1}</span>
                      <span className="text-sm text-gray-900 leading-relaxed pt-0.5">{s}</span>
                    </li>
                  ))}
                </ol>
                {topic.tip && (
                  <div className="flex gap-2 items-start bg-amber-50 rounded-xl p-3 text-sm text-gray-800">
                    <Lightbulb className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" /> <span>{topic.tip}</span>
                  </div>
                )}
                {topicPage && (
                  <button onClick={() => goToPage(topicPage)} className="w-full h-12 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold flex items-center justify-center gap-2">
                    <Navigation className="w-4 h-4" /> Take me there
                  </button>
                )}
                <p className="text-xs text-gray-500">The steps are written for the phone app. On the website the buttons carry the same names.</p>
              </div>
            </div>
          ) : topicLoading ? (
            <Loader2 className="w-6 h-6 animate-spin text-gray-400 mx-auto" />
          ) : !me ? (
            loadFailed ? (
              <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-3">
                <p className="text-sm text-gray-600">I could not load the Guide. Check your connection and try again.</p>
                <button onClick={load} className="h-11 px-5 rounded-xl bg-indigo-600 text-white font-bold">Try again</button>
              </div>
            ) : (
              <Loader2 className="w-6 h-6 animate-spin text-gray-400 mx-auto" />
            )
          ) : (
            <>
              <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-2">
                <div className="text-xl font-extrabold text-gray-900">{me.greeting}</div>
                {me.lines.map((l, i) => <p key={i} className="text-sm text-gray-800">{l}</p>)}
                <p className="text-sm text-gray-800">If you have any questions, please ask me.</p>
              </div>

              <form onSubmit={ask} className="flex gap-2">
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={200}
                  placeholder="Ask a question, e.g. how do I check out?"
                  aria-label="Ask the KSF Guide a question"
                  className="flex-1 h-12 rounded-xl border border-gray-300 px-4 text-sm bg-white"
                />
                <button type="submit" aria-label="Ask" className="w-12 h-12 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center"><Search className="w-5 h-5" /></button>
              </form>

              {asked && (
                <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-3">
                  <div className="text-xs font-extrabold uppercase tracking-wide text-gray-900">You asked: “{asked}”</div>
                  {asking && <Loader2 className="w-5 h-5 animate-spin text-gray-400" />}
                  {answer?.answer && (
                    <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 space-y-2">
                      <p className="text-sm text-gray-900">{answer.answer}</p>
                      {answerPage && (
                        <button onClick={() => goToPage(answerPage)} className="text-sm font-bold text-indigo-600">Take me there</button>
                      )}
                    </div>
                  )}
                  {answer && answer.topics.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs text-gray-500">These guides may help:</p>
                      {answer.topics.map(topicButton)}
                    </div>
                  )}
                  {answer?.not_found && (
                    <div className="space-y-2">
                      <p className="text-sm text-gray-900">I don’t have a guide for that yet.</p>
                      <p className="text-xs text-gray-500">I can save your question so we write a guide for it, or pass it to a person.</p>
                      <button disabled={saving} onClick={() => send('team_lead')} className="w-full h-11 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold">Ask my team lead</button>
                      <button disabled={saving} onClick={() => send('admin')} className="w-full h-11 rounded-xl border-2 border-indigo-600 text-indigo-600 font-bold hover:bg-indigo-50 disabled:opacity-60">Ask Admin</button>
                      <button disabled={saving} onClick={() => send()} className="w-full text-sm font-bold text-indigo-600 py-2">Just save my question</button>
                    </div>
                  )}
                </div>
              )}

              {groups.map(([category, topics]) => (
                <div key={category} className="space-y-2">
                  <div className="text-xs font-extrabold uppercase tracking-wide text-gray-900">{category}</div>
                  {topics.map(topicButton)}
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default GuidePanel;
