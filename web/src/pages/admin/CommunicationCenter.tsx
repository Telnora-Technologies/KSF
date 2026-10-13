import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileText, Mic, Square, Loader2, X, Play, Pause, CheckSquare, Square as SquareIcon,
} from 'lucide-react';
import {
  broadcastApi,
  adminApi,
  operationsApi,
  ApiBroadcast,
  ApiUser,
  ApiOperation,
  ApiBroadcastTarget,
  ApiBroadcastReceipt,
} from '../../services/api';
import { roleDetails } from '../../constants/roleDetails';

// Mirrors frontend/src/features/admin/screens/AdminHubScreen.tsx (phone):
// one page, "Broadcast / Message center", a New Broadcast card (Text / Audio,
// Title, Send to Everyone / A Role / An Operation / People, message or audio
// recorder, Send Broadcast with a confirmation), then Recent Broadcasts (the
// latest four; tapping one opens "Who read it" with the Recall button) and
// "See More Broadcasts".
type RecipientMode = 'everyone' | 'role' | 'operation' | 'people';

const PRIMARY = '#4F46E5';

const formatTime = (dateString: string) =>
  new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(dateString));

const CommunicationCenter: React.FC = () => {
  const navigate = useNavigate();

  const [broadcastType, setBroadcastType] = useState<'text' | 'audio'>('text');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [isSending, setIsSending] = useState(false);

  const [broadcasts, setBroadcasts] = useState<ApiBroadcast[]>([]);
  const [loadingBroadcasts, setLoadingBroadcasts] = useState(true);

  const [recipientMode, setRecipientMode] = useState<RecipientMode>('everyone');
  const [selectedRole, setSelectedRole] = useState<string | null>(null);
  const [selectedOperationId, setSelectedOperationId] = useState<number | null>(null);
  const [selectedUserIds, setSelectedUserIds] = useState<number[]>([]);
  const [operations, setOperations] = useState<ApiOperation[]>([]);
  const [people, setPeople] = useState<ApiUser[]>([]);

  // Audio: record in the browser (like the phone's mic button) or pick a file.
  const [recording, setRecording] = useState(false);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Who read it
  const [receiptsFor, setReceiptsFor] = useState<{ id: number; title: string } | null>(null);
  const [receipts, setReceipts] = useState<ApiBroadcastReceipt[]>([]);
  const [loadingReceipts, setLoadingReceipts] = useState(false);
  const [isRecalling, setIsRecalling] = useState(false);

  const [playingId, setPlayingId] = useState<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const loadBroadcasts = async () => {
    setLoadingBroadcasts(true);
    try {
      const res = await broadcastApi.getUsersBroadcasts();
      if (res.success && Array.isArray(res.data)) {
        setBroadcasts([...res.data].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()));
      }
    } catch {
      setBroadcasts([]);
    } finally {
      setLoadingBroadcasts(false);
    }
  };

  useEffect(() => { loadBroadcasts(); }, []);

  useEffect(() => {
    if (recipientMode === 'operation' && operations.length === 0) {
      operationsApi.getAllOperations().then((r) => { if (r.success && Array.isArray(r.data)) setOperations(r.data); }).catch(() => undefined);
    }
    if (recipientMode === 'people' && people.length === 0) {
      adminApi.getAllUsers().then((r) => { if (r.success && Array.isArray(r.data)) setPeople(r.data); }).catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipientMode]);

  const toggleUser = (id: number) =>
    setSelectedUserIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const recipientTargets = (): ApiBroadcastTarget[] | undefined => {
    switch (recipientMode) {
      case 'role': return selectedRole ? [{ role_name: selectedRole }] : undefined;
      case 'operation': return selectedOperationId ? [{ operation_id: selectedOperationId }] : undefined;
      case 'people': return selectedUserIds.length > 0 ? selectedUserIds.map((user_id) => ({ user_id })) : undefined;
      default: return undefined;
    }
  };
  const recipientReady = recipientMode === 'everyone' || !!recipientTargets();
  const recipientSummary =
    recipientMode === 'everyone' ? 'Everyone' :
    recipientMode === 'role' ? (selectedRole ? (roleDetails as any)[selectedRole]?.title || selectedRole : 'Choose a role') :
    recipientMode === 'operation' ? (operations.find((o) => o.id === selectedOperationId)?.name || 'Choose an operation') :
    selectedUserIds.length > 0 ? `${selectedUserIds.length} ${selectedUserIds.length === 1 ? 'person' : 'people'}` : 'Choose people';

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
      alert('Could not start recording. Allow microphone access, or upload an audio file instead.');
    }
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
    setRecording(false);
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setRecordedUrl(String(reader.result));
    reader.readAsDataURL(file);
  };

  const handleSend = async () => {
    if (!title) { alert('Please provide a title for the broadcast.'); return; }
    if (!recipientReady) { alert('Pick a role, operation or at least one person, or switch back to Everyone.'); return; }
    const targets = recipientTargets();
    let payloadMessage: string;
    if (broadcastType === 'text') {
      if (!message) { alert('Please enter a message.'); return; }
      payloadMessage = message;
    } else {
      if (!recordedUrl) { alert('Please record an audio message.'); return; }
      payloadMessage = recordedUrl;
    }
    if (!window.confirm(
      `Send this broadcast to ${recipientSummary}${recipientMode === 'everyone' ? ' — every account in the system' : ''}? This creates an in-app notification for each recipient and can only be recalled before anyone reads it.`
    )) return;

    setIsSending(true);
    try {
      const res = await broadcastApi.createBroadcast({ title, type: broadcastType, message: payloadMessage, targets });
      if (!res.success) throw new Error((res as any).message || 'An error occurred.');
      alert(`Broadcast created and notifications recorded for: ${recipientSummary}.`);
      setTitle(''); setMessage(''); setRecordedUrl(null);
      setRecipientMode('everyone'); setSelectedRole(null); setSelectedOperationId(null); setSelectedUserIds([]);
      loadBroadcasts();
    } catch (err: any) {
      alert(err?.message || 'An error occurred.');
    } finally {
      setIsSending(false);
    }
  };

  const openReceipts = async (b: { id: number; title: string }) => {
    setReceiptsFor(b);
    setReceipts([]);
    setLoadingReceipts(true);
    try {
      const res = await broadcastApi.getBroadcastReceipts(b.id);
      if (res.success) setReceipts(res.data);
    } catch {
      setReceipts([]);
    } finally {
      setLoadingReceipts(false);
    }
  };

  const readCount = receipts.filter((r) => r.is_read).length;

  const handleRecall = async () => {
    if (!receiptsFor) return;
    if (!window.confirm('Recall this broadcast?\n\nThis removes it for everyone who has not read it yet. It cannot be undone.')) return;
    setIsRecalling(true);
    try {
      const res = await broadcastApi.recallBroadcast(receiptsFor.id);
      if (!res.success) throw new Error((res as any).message || 'At least one person may have already read it.');
      alert('The broadcast was removed.');
      setReceiptsFor(null);
      loadBroadcasts();
    } catch (err: any) {
      alert(err?.message || 'At least one person may have already read it.');
    } finally {
      setIsRecalling(false);
    }
  };

  const playAudio = (b: ApiBroadcast) => {
    if (!b.message || !String(b.message).startsWith('http')) {
      alert('The broadcast does not contain a valid audio URL.');
      return;
    }
    if (playingId === b.id) {
      audioRef.current?.pause();
      setPlayingId(null);
      return;
    }
    audioRef.current?.pause();
    const a = new Audio(b.message);
    a.onended = () => setPlayingId(null);
    audioRef.current = a;
    a.play().then(() => setPlayingId(b.id)).catch(() => alert('Could not play the audio file.'));
  };

  const segBtn = (active: boolean) =>
    `flex-1 flex items-center justify-center gap-2 py-2 rounded-md text-sm font-semibold ${active ? 'text-indigo-600 shadow-sm' : 'text-gray-500'}`;
  const segStyle = (active: boolean) => (active ? { backgroundColor: `${PRIMARY}1A` } : undefined);

  const recipientOptions: { key: RecipientMode; label: string }[] = [
    { key: 'everyone', label: 'Everyone' },
    { key: 'role', label: 'A Role' },
    { key: 'operation', label: 'An Operation' },
    { key: 'people', label: 'People' },
  ];

  return (
    <div className="p-6 bg-gray-50 h-full overflow-y-auto">
      <div className="max-w-2xl space-y-6">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Broadcast</h1>
          <p className="text-sm text-gray-500 mt-0.5">Message center</p>
        </div>

        <section className="bg-white rounded-xl p-4 border border-gray-200">
          <h2 className="text-lg font-bold text-gray-900 mb-4">New Broadcast</h2>

          <div className="flex bg-white rounded-lg p-1 mb-4 border border-gray-100">
            <button className={segBtn(broadcastType === 'text')} style={segStyle(broadcastType === 'text')} onClick={() => setBroadcastType('text')} aria-label="Text broadcast">
              <FileText className="w-5 h-5" /> Text
            </button>
            <button className={segBtn(broadcastType === 'audio')} style={segStyle(broadcastType === 'audio')} onClick={() => setBroadcastType('audio')} aria-label="Audio broadcast">
              <Mic className="w-5 h-5" /> Audio
            </button>
          </div>

          <input
            type="text" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)}
            className="w-full bg-white border border-gray-200 rounded-xl p-4 text-base text-gray-900 mb-3 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />

          <p className="text-xs text-gray-500 mb-1.5">Send to</p>
          <div data-tour="broadcast.send_to" className="flex bg-white rounded-lg p-1 mb-4 border border-gray-100">
            {recipientOptions.map((o) => (
              <button key={o.key} className={segBtn(recipientMode === o.key)} style={segStyle(recipientMode === o.key)}
                onClick={() => setRecipientMode(o.key)} aria-label={`Send to ${o.label}`}>
                {o.label}
              </button>
            ))}
          </div>

          {recipientMode === 'role' && (
            <div className="flex overflow-x-auto gap-2 mb-3.5 pb-1">
              {Object.entries(roleDetails).map(([role, details]) => (
                <button key={role} onClick={() => setSelectedRole(role)}
                  className={`flex-shrink-0 px-3 py-2 rounded-md text-sm font-semibold ${selectedRole === role ? 'text-indigo-600' : 'text-gray-500'}`}
                  style={segStyle(selectedRole === role)}>
                  {(details as any)?.title}
                </button>
              ))}
            </div>
          )}

          {recipientMode === 'operation' && (
            <div className="flex overflow-x-auto gap-2 mb-3.5 pb-1">
              {operations.map((op) => (
                <button key={op.id} onClick={() => setSelectedOperationId(op.id)}
                  className={`flex-shrink-0 px-3 py-2 rounded-md text-sm font-semibold max-w-[200px] truncate ${selectedOperationId === op.id ? 'text-indigo-600' : 'text-gray-500'}`}
                  style={segStyle(selectedOperationId === op.id)}>
                  {op.name}
                </button>
              ))}
              {operations.length === 0 && <p className="text-sm text-gray-900">No operations found.</p>}
            </div>
          )}

          {recipientMode === 'people' && (
            <div className="max-h-[180px] overflow-y-auto mb-3.5">
              {people.map((u) => {
                const picked = selectedUserIds.includes(u.id);
                return (
                  <button key={u.id} onClick={() => toggleUser(u.id)} role="checkbox" aria-checked={picked}
                    className="w-full flex items-center justify-between py-2.5 border-b border-gray-200 text-left">
                    <span className="text-base font-bold text-gray-900">{u.firstname} {u.lastname}</span>
                    {picked ? <CheckSquare className="w-5 h-5 text-indigo-600" /> : <SquareIcon className="w-5 h-5 text-gray-500" />}
                  </button>
                );
              })}
              {people.length === 0 && <p className="text-sm text-gray-900">Nobody available to pick.</p>}
            </div>
          )}

          {broadcastType === 'text' ? (
            <textarea
              placeholder="Type your message here..." value={message} onChange={(e) => setMessage(e.target.value)}
              className="w-full bg-white border border-gray-200 rounded-xl p-4 text-base text-gray-900 min-h-[120px] mb-4 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          ) : (
            <div className="flex flex-col items-center py-5">
              <button onClick={recording ? stopRecording : startRecording} aria-label={recording ? 'Stop recording' : 'Start recording'} className="mb-3">
                {recording ? <Square className="w-16 h-16 text-red-500" /> : <Mic className="w-16 h-16 text-indigo-600" />}
              </button>
              <p className="text-base text-gray-500">{recording ? 'Recording...' : (recordedUrl ? 'Recording complete' : 'Tap to record')}</p>
              <label className="mt-3 text-xs text-gray-500">
                or upload an audio file{' '}
                <input type="file" accept="audio/*" onChange={handleFile} className="text-xs" />
              </label>
            </div>
          )}

          <button onClick={handleSend} disabled={isSending} data-tour="admin.broadcast_send" aria-label="Send Broadcast"
            className="w-full py-4 rounded-xl text-white text-base font-semibold disabled:opacity-60" style={{ backgroundColor: PRIMARY }}>
            {isSending ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : 'Send Broadcast'}
          </button>
        </section>

        <section className="bg-white rounded-xl p-4 border border-gray-200">
          <h2 className="text-lg font-bold text-gray-900 mb-4">Recent Broadcasts</h2>
          {loadingBroadcasts ? (
            <div className="flex justify-center py-4"><Loader2 className="w-6 h-6 animate-spin text-gray-500" /></div>
          ) : broadcasts.slice(0, 4).map((b) => (
            <div key={b.id} onClick={() => openReceipts({ id: b.id, title: b.title })} role="button" aria-label={`View who read "${b.title}"`}
              className="border-b border-gray-200 py-4 cursor-pointer hover:bg-gray-50">
              <p className="text-base font-bold text-gray-900 mb-1">{b.title}</p>
              {b.type !== 'audio' ? (
                <p className="text-sm text-gray-900 mb-2 whitespace-pre-wrap">{b.message}</p>
              ) : (
                <button onClick={(e) => { e.stopPropagation(); playAudio(b); }} aria-label={playingId === b.id ? 'Pause audio message' : 'Play audio message'}
                  className="flex items-center gap-2 py-2.5 text-indigo-600 font-semibold">
                  {playingId === b.id ? <Pause className="w-8 h-8" /> : <Play className="w-8 h-8" />} Play Audio Message
                </button>
              )}
              <div className="flex justify-between items-center text-xs text-gray-500">
                <span>Sent: {formatTime(b.created_at)}</span>
                <span className="font-bold text-indigo-600">Who read it →</span>
              </div>
            </div>
          ))}
          {!loadingBroadcasts && broadcasts.length === 0 && <p className="text-sm text-gray-500">No broadcasts found.</p>}
          <div className="pt-4 text-center">
            <button onClick={() => navigate(`${window.location.pathname}?page=notifications`)} aria-label="See More Broadcasts"
              className="text-sm font-semibold text-indigo-600">See More Broadcasts</button>
          </div>
        </section>
      </div>

      {receiptsFor && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setReceiptsFor(null)}>
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="p-5 flex items-center gap-3">
              <button onClick={() => setReceiptsFor(null)} aria-label="Close" className="w-10 h-10 rounded-full bg-gray-100 flex items-center justify-center">
                <X className="w-5 h-5 text-gray-900" />
              </button>
              <div className="min-w-0 flex-1">
                <h3 className="text-xl font-bold text-gray-900 truncate">{receiptsFor.title}</h3>
                <p className="text-sm text-gray-500 mt-0.5">Who read it</p>
              </div>
            </div>
            <div className="px-5 pb-5">
              {loadingReceipts ? (
                <div className="flex justify-center py-6"><Loader2 className="w-6 h-6 animate-spin text-indigo-600" /></div>
              ) : (
                <>
                  <p className="text-lg font-bold text-gray-900 mb-3">{readCount} of {receipts.length} have read it</p>
                  {receipts.map((r) => (
                    <div key={r.user_id} className="flex items-center justify-between border-b border-gray-200 py-4">
                      <span className="text-base font-bold text-gray-900">{r.name}</span>
                      <span className={`font-bold ${r.is_read ? 'text-green-600' : 'text-gray-500'}`}>{r.is_read ? 'Read' : 'Not read yet'}</span>
                    </div>
                  ))}
                  {receipts.length === 0 && <p className="text-sm text-gray-900">Nobody was reached by this broadcast.</p>}
                  <button onClick={handleRecall} disabled={isRecalling || readCount > 0}
                    aria-label={readCount > 0 ? 'Cannot recall, already read' : 'Recall Broadcast'}
                    className={`w-full mt-5 py-4 rounded-xl bg-red-500 text-white text-base font-semibold ${(isRecalling || readCount > 0) ? 'opacity-50' : ''}`}>
                    {isRecalling ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : readCount > 0 ? 'Cannot recall — already read' : 'Recall Broadcast'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CommunicationCenter;
