import React, { useEffect, useRef, useState } from 'react';
import { MessageCircle, Mic, Square, Send, Megaphone, Loader2, X, Play, Pause } from 'lucide-react';
import {
  operationsApi,
  specialRolesApi,
  broadcastApi,
  ApiOperation,
  ApiSpecialRoleAssignment,
  ApiBroadcast,
  ApiBroadcastTarget,
  ApiBroadcastReceipt,
} from '../../services/api';

// Mirrors frontend/src/features/gideon/screens/BroadcastScreen.tsx (phone):
// "Command Broadcast / Force-wide Instructions", Target Recipients (Everyone /
// Team Leads Only / Specific Users), Broadcast Type (Text / Voice), Content,
// EXECUTE BROADCAST, Recent History (latest five). "Everyone" sends no targets
// - the server resolves it to everyone rostered on the operation(s) this
// Gideon commands. Kept from the old web page: "Who read it" on each item.
const PRIMARY = '#4F46E5';

const formatTime = (s: string) => new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(s));

const GideonBroadcast: React.FC = () => {
  const [operation, setOperation] = useState<ApiOperation | null>(null);
  const [roster, setRoster] = useState<ApiSpecialRoleAssignment[]>([]);
  const [broadcasts, setBroadcasts] = useState<ApiBroadcast[]>([]);
  const [isSending, setIsSending] = useState(false);

  const [targetMode, setTargetMode] = useState<'everyone' | 'team_leads' | 'users'>('everyone');
  const [selectedUserIds, setSelectedUserIds] = useState<number[]>([]);
  const [broadcastType, setBroadcastType] = useState<'text' | 'audio'>('text');
  const [message, setMessage] = useState('');

  const [recording, setRecording] = useState(false);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const [receiptsFor, setReceiptsFor] = useState<ApiBroadcast | null>(null);
  const [receipts, setReceipts] = useState<ApiBroadcastReceipt[]>([]);
  const [loadingReceipts, setLoadingReceipts] = useState(false);

  const [playingId, setPlayingId] = useState<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const load = async () => {
    try {
      const opsRes = await operationsApi.getGideonOperations();
      const ops = opsRes.success ? opsRes.data : [];
      const activeOp = ops.find((o) => o.status === 'active') || ops[0] || null;
      setOperation(activeOp);
      if (activeOp) {
        const r = await specialRolesApi.getAssignments(activeOp.id);
        if (r.success) setRoster(r.data);
      }
    } catch { /* roster only feeds the Specific Users list */ }
    try {
      const b = await broadcastApi.getUsersBroadcasts();
      if (b.success) setBroadcasts([...b.data].sort((a, c) => new Date(c.created_at).getTime() - new Date(a.created_at).getTime()));
    } catch { setBroadcasts([]); }
  };

  useEffect(() => { load(); }, []);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : undefined;
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunksRef.current = [];
      rec.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onload = () => setRecordedUrl(String(reader.result));
        reader.readAsDataURL(blob);
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      alert('Could not start recording. Allow microphone access and try again.');
    }
  };
  const stopRecording = () => { recorderRef.current?.stop(); setRecording(false); };

  const handleSend = async () => {
    let payloadMessage = message.trim();
    if (broadcastType === 'audio') {
      if (!recordedUrl) { alert('Record audio first'); return; }
      payloadMessage = recordedUrl;
    } else if (!payloadMessage) { alert('Enter message'); return; }
    if (targetMode === 'users' && selectedUserIds.length === 0) { alert('Select at least one user'); return; }

    let targets: ApiBroadcastTarget[] | undefined;
    if (targetMode === 'team_leads') targets = [{ team_leads_only: true }];
    else if (targetMode === 'users') targets = selectedUserIds.map((user_id) => ({ user_id }));

    setIsSending(true);
    try {
      const res = await broadcastApi.createBroadcast({
        title: broadcastType === 'audio' ? 'Audio Broadcast' : 'Gideon Broadcast',
        type: broadcastType,
        message: payloadMessage,
        targets,
      });
      if (!res.success) throw new Error((res as any).message || 'Failed to send');
      alert('Broadcast sent');
      setMessage(''); setRecordedUrl(null); setTargetMode('everyone'); setSelectedUserIds([]);
      load();
    } catch (e: any) {
      alert(e?.message || 'Failed to send');
    } finally {
      setIsSending(false);
    }
  };

  const openReceipts = async (b: ApiBroadcast) => {
    setReceiptsFor(b); setReceipts([]); setLoadingReceipts(true);
    try {
      const res = await broadcastApi.getBroadcastReceipts(b.id);
      if (res.success) setReceipts(res.data);
    } catch { setReceipts([]); } finally { setLoadingReceipts(false); }
  };

  const playAudio = (b: ApiBroadcast) => {
    if (!b.message || !String(b.message).startsWith('http')) { alert('The broadcast does not contain a valid audio URL.'); return; }
    if (playingId === b.id) { audioRef.current?.pause(); setPlayingId(null); return; }
    audioRef.current?.pause();
    const a = new Audio(b.message);
    a.onended = () => setPlayingId(null);
    audioRef.current = a;
    a.play().then(() => setPlayingId(b.id)).catch(() => alert('Could not play the audio file.'));
  };

  const chip = (label: string, active: boolean, onClick: () => void, key?: string | number) => (
    <button key={key ?? label} type="button" onClick={onClick} aria-label={label}
      className={`flex-shrink-0 px-4 py-2 rounded-full border text-[11px] font-extrabold ${active ? 'text-white border-indigo-600' : 'bg-white text-gray-500 border-gray-200'}`}
      style={active ? { backgroundColor: PRIMARY } : undefined}>
      {label}
    </button>
  );
  const sectionTitle = 'text-xl font-extrabold text-gray-900 mb-3';
  const userName = (r: ApiSpecialRoleAssignment) =>
    r.user ? `${r.user.firstname ?? ''} ${r.user.lastname ?? ''}`.trim() || r.user.user_name || `User #${r.user_id}` : `User #${r.user_id}`;

  return (
    <div className="p-6 bg-gray-50 h-full overflow-y-auto">
      <div className="max-w-2xl space-y-6">
        <div className="flex items-center gap-4">
          <span className="w-12 h-12 rounded-full bg-indigo-100 flex items-center justify-center"><Megaphone className="w-6 h-6 text-indigo-600" /></span>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Command Broadcast</h1>
            <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase">Force-wide Instructions</p>
          </div>
        </div>

        <section data-tour="gideon.broadcast_targets">
          <h2 className={sectionTitle}>Target Recipients</h2>
          <div className="flex gap-2.5 overflow-x-auto pb-1">
            {chip('EVERYONE', targetMode === 'everyone', () => setTargetMode('everyone'))}
            {chip('TEAM LEADS ONLY', targetMode === 'team_leads', () => setTargetMode('team_leads'))}
            {chip('SPECIFIC USERS', targetMode === 'users', () => setTargetMode('users'))}
          </div>
          {targetMode === 'users' && (
            <div className="flex gap-2.5 overflow-x-auto pb-1 mt-2.5">
              {roster.map((r) => chip(userName(r), selectedUserIds.includes(r.user_id),
                () => setSelectedUserIds((p) => (p.includes(r.user_id) ? p.filter((x) => x !== r.user_id) : [...p, r.user_id])), r.id))}
              {roster.length === 0 && <p className="text-sm text-gray-500">{operation ? 'No one is rostered to this operation yet.' : 'You are not currently commanding an active operation.'}</p>}
            </div>
          )}
        </section>

        <section>
          <h2 className={sectionTitle}>Broadcast Type</h2>
          <div className="flex bg-white border border-gray-200 rounded-xl p-1">
            <button onClick={() => setBroadcastType('text')} aria-label="Text broadcast"
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg font-bold ${broadcastType === 'text' ? 'text-white' : 'text-gray-500'}`}
              style={broadcastType === 'text' ? { backgroundColor: PRIMARY } : undefined}>
              <MessageCircle className="w-5 h-5" /> Text
            </button>
            <button onClick={() => setBroadcastType('audio')} aria-label="Voice broadcast"
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg font-bold ${broadcastType === 'audio' ? 'text-white' : 'text-gray-500'}`}
              style={broadcastType === 'audio' ? { backgroundColor: PRIMARY } : undefined}>
              <Mic className="w-5 h-5" /> Voice
            </button>
          </div>
        </section>

        <section>
          <h2 className={sectionTitle}>Content</h2>
          {broadcastType === 'text' ? (
            <textarea placeholder="Enter tactical instructions..." value={message} onChange={(e) => setMessage(e.target.value)}
              className="w-full h-[120px] bg-white border border-gray-200 rounded-2xl p-4 text-[15px] text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          ) : (
            <div className="bg-white border border-gray-200 rounded-2xl p-8 flex flex-col items-center gap-3">
              <button onClick={recording ? stopRecording : startRecording} aria-label={recording ? 'Stop recording' : 'Start recording'}
                className="w-[70px] h-[70px] rounded-full flex items-center justify-center text-white shadow-md"
                style={{ backgroundColor: recording ? '#EF4444' : PRIMARY }}>
                {recording ? <Square className="w-8 h-8" /> : <Mic className="w-8 h-8" />}
              </button>
              <p className="font-bold text-gray-900">{recording ? 'Recording...' : recordedUrl ? 'Audio Captured' : 'Hold to Record'}</p>
            </div>
          )}
        </section>

        <button onClick={handleSend} disabled={isSending} aria-label="Execute broadcast" data-tour="broadcast.send_button"
          className="w-full flex items-center justify-center gap-2.5 text-white font-black text-base tracking-wide p-[18px] rounded-2xl disabled:opacity-60"
          style={{ backgroundColor: '#10B981' }}>
          {isSending ? <Loader2 className="w-5 h-5 animate-spin" /> : <><Send className="w-5 h-5" /> EXECUTE BROADCAST</>}
        </button>

        <section data-tour="gideon.broadcast_history">
          <h2 className={sectionTitle}>Recent History</h2>
          {broadcasts.slice(0, 5).map((b) => (
            <div key={b.id} className="flex gap-3 py-3.5 border-b border-gray-200">
              <span className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0" style={{ backgroundColor: `${PRIMARY}1A` }}>
                {b.type === 'audio' ? <Mic className="w-[18px] h-[18px] text-indigo-600" /> : <MessageCircle className="w-[18px] h-[18px] text-indigo-600" />}
              </span>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-bold text-gray-900 truncate mb-0.5">{b.title}</div>
                {b.type !== 'audio' ? (
                  <div className="text-[13px] text-gray-500 mb-1 line-clamp-2">{b.message}</div>
                ) : (
                  <button onClick={() => playAudio(b)} aria-label={playingId === b.id ? 'Pause audio' : 'Play audio'} className="flex items-center gap-1.5 py-1.5 text-sm font-semibold text-indigo-600">
                    {playingId === b.id ? <Pause className="w-7 h-7" /> : <Play className="w-7 h-7" />} {playingId === b.id ? 'Pause' : 'Play Audio'}
                  </button>
                )}
                <div className="flex items-center justify-between text-[11px] text-gray-500">
                  <span>{formatTime(b.created_at)}</span>
                  <button onClick={() => openReceipts(b)} className="font-bold text-indigo-600">Who read it →</button>
                </div>
              </div>
            </div>
          ))}
          {broadcasts.length === 0 && <p className="text-sm text-gray-500">No broadcasts found.</p>}
        </section>
      </div>

      {receiptsFor && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setReceiptsFor(null)}>
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md max-h-[80vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center">
              <h3 className="text-lg font-bold text-gray-900 truncate">{receiptsFor.title}</h3>
              <button onClick={() => setReceiptsFor(null)} aria-label="Close" className="p-1 hover:bg-gray-100 rounded-full"><X className="w-5 h-5 text-gray-400" /></button>
            </div>
            <div className="p-4">
              {loadingReceipts ? (
                <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-gray-500" /></div>
              ) : receipts.length === 0 ? (
                <p className="text-sm text-gray-500 text-center py-8">Nobody was reached by this broadcast.</p>
              ) : (
                <>
                  <p className="font-bold text-gray-900 mb-2">{receipts.filter((r) => r.is_read).length} of {receipts.length} have read it</p>
                  <div className="divide-y divide-gray-100">
                    {receipts.map((r) => (
                      <div key={r.user_id} className="flex items-center justify-between py-2 text-sm">
                        <span className="text-gray-900">{r.name}</span>
                        <span className={r.is_read ? 'text-emerald-600 font-bold' : 'text-gray-500 font-bold'}>{r.is_read ? 'Read' : 'Not read yet'}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default GideonBroadcast;