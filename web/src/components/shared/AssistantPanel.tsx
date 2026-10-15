import React, { useEffect, useRef, useState } from 'react';
import { Bot, X, Send, Loader2, Check, KeyRound, Mic, Square } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useVoiceInput } from '../../utils/voiceInput';
import { ChartView } from '../charts/ChartView';
import { assistantApi, ApiAssistantRequest, ApiAssistantResponse, ApiAssistantOption, ApiInsightsChart } from '../../services/api';

// KSF Assistant (Admin only, rule-based, NOT AI): it does things for the Admin one step at a time.
// The server asks one question at a time, shows a summary, and acts only after "Yes, do it".
// This panel only shows what the server says and sends the answers back.

type Bubble = { from: 'bot' | 'me'; text: string; charts?: ApiInsightsChart[] };

const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong. Please try again.');

export const AssistantPanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { user } = useAuth();
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [state, setState] = useState<ApiAssistantResponse | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  // Voice typing: the spoken words appear in the box, to be read and fixed before sending.
  const voice = useVoiceInput((t) => setText(t.slice(0, 300)));

  const push = (items: Bubble[]) => setBubbles((b) => [...b, ...items]);

  // The role being acted as, always the latest: a reply that comes back after the person switched role is dropped.
  const actingRole = user?.selectedRole ?? '';
  const hatNow = useRef(actingRole);
  hatNow.current = actingRole;

  const send = async (req: ApiAssistantRequest, shown?: string) => {
    const hatAtSend = hatNow.current;
    let stale = false;
    if (shown) push([{ from: 'me', text: shown }]);
    setBusy(true);
    try {
      const res = await assistantApi.send(req);
      if (hatNow.current !== hatAtSend) { stale = true; return; }
      if (!res.success) throw new Error('The Assistant could not answer.');
      const r = res.data;
      // a lesson may have been started or changed by this reply: tell the tutor overlay to look again
      try { window.dispatchEvent(new Event('ksf:tutor-refresh')); } catch { /* harmless */ }
      push((r.messages ?? []).map((m) => ({ from: 'bot' as const, text: m })));
      if (r.charts?.length) push([{ from: 'bot', text: '', charts: r.charts }]);
      if (r.summary?.length) push([{ from: 'bot', text: r.summary.join('\n') }]);
      if (r.ask) push([{ from: 'bot', text: r.ask.prompt }]);
      if (r.secret) setSecret(r.secret);
      setState(r);
    } catch (e) {
      if (hatNow.current !== hatAtSend) { stale = true; return; }
      push([{ from: 'bot', text: errorText(e) }]);
    } finally {
      if (!stale) setBusy(false);
    }
  };

  // Each hat has its own conversation: the opening line is asked once for the role being acted as, and
  // switching role clears the old hat's talk and starts a fresh one.
  const startedFor = useRef<string | null>(null);
  useEffect(() => {
    if (startedFor.current === actingRole) return; // dev mode runs effects twice; ask for the menu once per hat
    if (startedFor.current !== null) { setBubbles([]); setState(null); setSecret(null); setText(''); }
    startedFor.current = actingRole;
    send({ flow: '', fields: {} });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actingRole]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [bubbles, state]);

  // A finished action or look-up is over: the next thing typed starts something new, it is not
  // another answer to the one that just finished.
  const flow = state?.done ? '' : state?.flow ?? '';
  const fields = state?.done ? {} : state?.fields ?? {};

  const choose = (o: ApiAssistantOption) => {
    setSecret(null);
    if (o.flow) {
      send({ flow: o.flow, fields: o.fields ?? {} }, o.label);
    } else if (state?.ask) {
      send({ flow, fields, choice: o.value }, o.label);
    } else {
      send({ flow: '', fields: {}, answer: o.label }, o.label);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || busy) return;
    setText('');
    setSecret(null);
    send({ flow, fields, answer: t }, t);
  };

  // Tap a chip to change just that answer; tap a helper to ask Why, go back or start again.
  const tapUnderstood = (o: ApiAssistantOption) => { setSecret(null); send({ flow, fields, choice: o.value }, `Change: ${o.label}`); };
  const tapExtra = (o: ApiAssistantOption) => { setSecret(null); send({ flow, fields, answer: o.value }, o.label); };

  const skip = () => send({ flow, fields, choice: '-' }, 'Skip');
  const confirm = () => send({ flow, fields, confirm: true }, 'Yes, do it');
  const cancel = () => { setSecret(null); push([{ from: 'me', text: 'No, cancel' }]); send({ flow: '', fields: {} }); };

  const ask = state?.ask;
  const inputType = ask?.kind === 'date' ? 'date' : ask?.kind === 'time' ? 'time' : 'text';
  const typing = !!ask && ask.kind !== 'choice' && ask.kind !== 'yesno';
  const lastBotIdx = bubbles.reduce((acc, b, i) => (b.from === 'bot' && b.text ? i : acc), -1);
  const idle = !ask && !state?.needs_confirm; // finished, or at the start: free text picks an action

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" role="dialog" aria-label="KSF Assistant">
      <div className="bg-gray-50 w-full sm:max-w-xl h-[92vh] sm:h-[80vh] sm:rounded-2xl rounded-t-2xl shadow-xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 bg-white border-b border-gray-200">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center"><Bot className="w-5 h-5 text-white" /></span>
            <div>
              <div className="font-extrabold text-gray-900">KSF Assistant</div>
              <div className="text-xs text-gray-500">I do it step by step and always ask before I act</div>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close the Assistant" className="p-2 rounded-lg hover:bg-gray-100"><X className="w-5 h-5 text-gray-600" /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {bubbles.map((b, i) => (
            <div key={i} data-tour={i === lastBotIdx ? 'assistant.reply' : undefined} className={b.from === 'me' ? 'flex justify-end' : 'flex justify-start'}>
              {b.charts?.length ? (
                <div className="w-full min-w-0 space-y-3">{b.charts.map((c) => <ChartView key={c.id} chart={c} compact />)}</div>
              ) : (
                <div className={`max-w-[85%] whitespace-pre-line text-sm rounded-2xl px-4 py-2.5 ${b.from === 'me' ? 'bg-emerald-600 text-white' : 'bg-white border border-gray-200 text-gray-900'}`}>{b.text}</div>
              )}
            </div>
          ))}
          {busy && <Loader2 className="w-5 h-5 animate-spin text-gray-400" />}

          {secret && (
            <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 space-y-1">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-gray-900"><KeyRound className="w-4 h-4" /> Temporary password</div>
              <div className="text-xl font-mono font-bold text-gray-900 select-all">{secret}</div>
              <p className="text-xs text-gray-700">Write it down now. I will not show it again, and the person must change it the first time they sign in.</p>
            </div>
          )}

          {!busy && state?.needs_confirm && (
            <div className="flex gap-2">
              <button onClick={confirm} data-tour="assistant.yes_button" className="flex-1 h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold flex items-center justify-center gap-2"><Check className="w-5 h-5" /> Yes, do it</button>
              <button onClick={cancel} className="flex-1 h-12 rounded-xl border-2 border-gray-300 text-gray-700 font-bold hover:bg-gray-100">No, cancel</button>
            </div>
          )}

          {!busy && (ask || state?.needs_confirm) && state?.understood && state.understood.length > 0 && (
            <div>
              <div className="text-xs font-bold text-gray-500 mb-1">I understood (tap one to change it):</div>
              <div className="flex flex-wrap gap-2">
                {state.understood.map((o) => (
                  <button key={o.value} onClick={() => tapUnderstood(o)} className="px-3 py-1.5 rounded-full bg-gray-100 border border-gray-300 text-gray-800 text-xs font-semibold hover:bg-gray-200">{o.label} ✎</button>
                ))}
              </div>
            </div>
          )}
          {!busy && (ask || state?.needs_confirm) && state?.extras && state.extras.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {state.extras.map((o) => (
                <button key={o.value} onClick={() => tapExtra(o)} className="px-3 py-1.5 rounded-full border border-gray-300 text-gray-600 text-xs font-semibold hover:bg-gray-100">{o.label}</button>
              ))}
            </div>
          )}

          {!busy && ask?.options && ask.options.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {ask.options.map((o) => (
                <button key={o.value} onClick={() => choose(o)} className="px-4 py-2 rounded-full bg-white border border-emerald-600 text-emerald-700 text-sm font-bold hover:bg-emerald-50">{o.label}</button>
              ))}
            </div>
          )}

          {!busy && !ask && !state?.needs_confirm && state?.menu && state.menu.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {state.menu.map((o) => (
                <button key={o.value + o.label} onClick={() => choose(o)} className="px-4 py-2 rounded-full bg-white border border-emerald-600 text-emerald-700 text-sm font-bold hover:bg-emerald-50">{o.label}</button>
              ))}
            </div>
          )}
          <div ref={endRef} />
        </div>

        {voice.error && <p className="px-4 pt-2 text-xs text-amber-700 bg-white">{voice.error}</p>}
        {(typing || idle || state?.needs_confirm) && (
          <form onSubmit={submit} className="p-3 bg-white border-t border-gray-200 flex gap-2">
            <input
              type={inputType}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={300}
              placeholder={voice.listening ? 'Listening… speak now' : state?.needs_confirm ? 'Change something? e.g. make it 20' : idle ? 'Tell me what to do, e.g. create an operation' : ask?.kind === 'person' ? 'Type a name' : 'Type your answer'}
              aria-label="Your answer"
              data-tour="assistant.input"
              className="flex-1 h-12 rounded-xl border border-gray-300 px-4 text-sm bg-white"
            />
            {ask?.optional && <button type="button" onClick={skip} className="px-4 h-12 rounded-xl border border-gray-300 text-sm font-bold text-gray-700">Skip</button>}
            {voice.supported && inputType === 'text' && (
              <button type="button" onClick={voice.toggle} disabled={busy} data-tour="assistant.mic" aria-label={voice.listening ? 'Stop voice typing' : 'Speak instead of typing'}
                className={`w-12 h-12 rounded-xl border-2 flex items-center justify-center ${voice.listening ? 'bg-red-600 border-red-600 text-white animate-pulse' : 'border-emerald-600 text-emerald-700 bg-white hover:bg-emerald-50'}`}>
                {voice.listening ? <Square className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>
            )}
            <button type="submit" disabled={busy} aria-label="Send" className="w-12 h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white flex items-center justify-center"><Send className="w-5 h-5" /></button>
          </form>
        )}
      </div>
    </div>
  );
};

export default AssistantPanel;
