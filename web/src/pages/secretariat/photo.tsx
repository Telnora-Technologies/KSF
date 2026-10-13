import React, { useRef, useState } from 'react';
import { Camera, Image as ImageIcon, X } from 'lucide-react';
import { Btn, ErrorBox } from './ui';

// Photos of incoming letters. A phone camera picture can be 5 to 12 MB, but the server accepts 8 MB at most, so every
// picture is made smaller here first (about 1600 pixels on the long side, JPEG quality 0.8) before it is sent.

const MAX_SIDE = 1600;
const QUALITY = 0.8;

/** Reads a picture file and returns a smaller JPEG as a data URL. Throws a plain sentence when it cannot. */
export async function shrinkPhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('That is not a picture. Please choose a photo.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('That picture could not be opened. Please try another one.'));
      i.src = url;
    });
    const w0 = img.naturalWidth || img.width;
    const h0 = img.naturalHeight || img.height;
    if (!w0 || !h0) throw new Error('That picture could not be opened. Please try another one.');
    const scale = Math.min(1, MAX_SIDE / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * scale));
    const h = Math.max(1, Math.round(h0 * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser cannot prepare the photo. Please try another browser.');
    ctx.fillStyle = '#ffffff'; // transparent pictures get a white page behind them
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', QUALITY);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Two big buttons (take a photo / choose one) hidden inside labels so the camera or the gallery opens on a phone. */
const PickButtons: React.FC<{ onFile: (f: File) => void; disabled?: boolean; label?: string }> = ({ onFile, disabled, label = 'Add a photo of the letter' }) => {
  const takeRef = useRef<HTMLInputElement>(null);
  const chooseRef = useRef<HTMLInputElement>(null);
  const handle = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = ''; // so the same picture can be chosen again
    if (f) onFile(f);
  };
  return (
    <div className="space-y-2">
      <div className="text-sm font-bold text-gray-800">{label}</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Btn type="button" kind="plain" disabled={disabled} onClick={() => takeRef.current?.click()}><Camera className="w-4 h-4" />Take a photo</Btn>
        <Btn type="button" kind="plain" disabled={disabled} onClick={() => chooseRef.current?.click()}><ImageIcon className="w-4 h-4" />Choose a picture</Btn>
      </div>
      <input ref={takeRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handle} />
      <input ref={chooseRef} type="file" accept="image/*" className="hidden" onChange={handle} />
    </div>
  );
};

/** Used in the "Log a letter" form: pick, preview, remove. `value` is the ready-to-send data URL ('' when none). */
export const LetterPhotoField: React.FC<{ value: string; onChange: (dataUrl: string) => void }> = ({ value, onChange }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pick = async (f: File) => {
    setBusy(true); setError('');
    try { onChange(await shrinkPhoto(f)); } catch (e) { setError(e instanceof Error ? e.message : 'That photo did not work.'); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-2">
      {value ? (
        <div className="space-y-2">
          <div className="text-sm font-bold text-gray-800">Photo of the letter</div>
          <img src={value} alt="The photo you chose" className="max-h-48 rounded-lg border border-gray-300 bg-white" />
          <Btn type="button" kind="plain" onClick={() => { onChange(''); setError(''); }}><X className="w-4 h-4" />Remove this photo</Btn>
        </div>
      ) : (
        <PickButtons onFile={pick} disabled={busy} />
      )}
      {busy && <div className="text-sm text-gray-600">Getting the photo ready...</div>}
      {error && <ErrorBox>{error}</ErrorBox>}
    </div>
  );
};

/** A small quiet "Add a photo" (or "Change the photo") button for a letter already in the book. */
export const AddPhotoButton: React.FC<{ has: boolean; onSend: (dataUrl: string) => Promise<void> }> = ({ has, onSend }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const send = async (f: File) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await onSend(await shrinkPhoto(f)); setOpen(false); } catch (e) { setError(e instanceof Error ? e.message : 'The photo could not be saved.'); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-2">
      {!open ? (
        <Btn type="button" kind="plain" onClick={() => { setOpen(true); setError(''); }}><Camera className="w-4 h-4" />{has ? 'Change the photo' : 'Add a photo'}</Btn>
      ) : (
        <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-2">
          <PickButtons onFile={send} disabled={busy} label={has ? 'Choose the new photo' : 'Add a photo of the letter'} />
          {busy && <div className="text-sm text-gray-600">Saving the photo, please wait...</div>}
          <Btn type="button" kind="plain" disabled={busy} onClick={() => setOpen(false)}>Not now</Btn>
        </div>
      )}
      {error && <ErrorBox>{error}</ErrorBox>}
    </div>
  );
};

/** A small picture that opens the full photo. */
export const PhotoThumb: React.FC<{ url: string; label: string }> = ({ url, label }) => {
  const [big, setBig] = useState(false);
  const [broken, setBroken] = useState(false);
  if (broken) return <div className="text-xs text-gray-600">The photo could not be shown.</div>;
  return (
    <>
      <button type="button" onClick={() => setBig(true)} aria-label={`Open the photo of ${label}`} className="block w-16 h-16 rounded-lg overflow-hidden border border-gray-300 bg-gray-100 shrink-0">
        <img src={url} alt={`Photo of ${label}`} loading="lazy" onError={() => setBroken(true)} className="w-full h-full object-cover" />
      </button>
      {big && (
        <div className="fixed inset-0 z-[80] bg-black/85 flex flex-col items-center justify-center p-3" role="dialog" aria-modal="true" aria-label="Photo of the letter" onClick={() => setBig(false)}>
          <div className="w-full max-w-3xl flex justify-end gap-2 pb-2" onClick={(e) => e.stopPropagation()}>
            <a href={url} target="_blank" rel="noopener noreferrer" className="h-11 px-4 rounded-lg bg-white text-gray-900 text-sm font-extrabold inline-flex items-center">Open in a new tab</a>
            <button type="button" onClick={() => setBig(false)} aria-label="Close" className="w-11 h-11 rounded-lg bg-white text-gray-900 flex items-center justify-center"><X className="w-5 h-5" /></button>
          </div>
          <img src={url} alt={`Photo of ${label}`} className="max-w-full max-h-[80vh] object-contain rounded-lg bg-white" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </>
  );
};
