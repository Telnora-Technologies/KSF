import React, { useRef, useState } from 'react';
import { Download, ExternalLink, FileText } from 'lucide-react';
import { financeApi, FinDocIssued, FinDocKind, FinDocPreview, FinDocStatus } from '../../services/financeApi';
import { Badge, Btn, ErrorBox, errMsg, Good, Modal, Muted, plainDate, useLoad, useOnce, Warn } from './ui';
import { formatKobo } from './money';
import { ConfirmLinkPanel, canConfirmKind } from './confirmLink';

// Official documents as PDFs: the official receipt, the payment voucher and the advance slip.
// Issuing one is recorded in Finance's private record. The first one is the ORIGINAL, later ones are marked DUPLICATE,
// and a document about a reversed entry is marked CANCELLED. The numbers and the PDF come from the server; this file
// only asks, shows the person what will happen, and opens or saves the file. No amount is ever put in an address.

export const DOC_NAME: Record<FinDocKind, string> = { receipt: 'official receipt', voucher: 'payment voucher', advance: 'advance slip' };
export const DOC_KIND_WORDS: Record<FinDocKind, string> = { receipt: 'Official receipt', voucher: 'Payment voucher', advance: 'Advance slip' };

/** Shows the amount: the server's own text, or a number of kobo through the one shared formatter. */
export const docMoney = (amount: string | number | undefined, kobo?: number): string => {
  if (typeof kobo === 'number') return formatKobo(kobo);
  if (typeof amount === 'string') return amount;
  return typeof amount === 'number' ? formatKobo(amount) : '';
};

/** A list row is one document: cancelled when its entry was reversed, a duplicate once more than one copy exists. */
export const rowStatus = (r: { cancelled: boolean; copies: number }): FinDocStatus => (r.cancelled ? 'cancelled' : r.copies > 1 ? 'duplicate' : 'original');

export const statusBadge = (status: FinDocStatus, copyNo?: number): React.ReactNode => (
  status === 'cancelled' ? <Badge tone="red">Cancelled</Badge>
    : status === 'duplicate' ? <Badge tone="amber">{copyNo && copyNo > 1 ? `Duplicate (copy ${copyNo})` : 'Duplicate'}</Badge>
    : <Badge tone="green">Original</Badge>
);

/** The plain sentence that says what pressing "Issue and open PDF" will do. */
export const issueSentence = (kind: FinDocKind, p: Pick<FinDocPreview, 'status' | 'number' | 'copy_no'>): string => {
  if (p.status === 'cancelled') return 'This entry was cancelled: the document will be marked CANCELLED.';
  if (p.status === 'duplicate') return `A copy has been issued before: this will be marked DUPLICATE (copy ${p.copy_no || 2}).`;
  return p.number ? `This will be the ORIGINAL ${DOC_NAME[kind]} ${p.number}.` : `This will be the ORIGINAL ${DOC_NAME[kind]}.`;
};

export const fileNameFor = (number: string | null | undefined, kind: FinDocKind): string => `${(number || DOC_NAME[kind]).replace(/[^A-Za-z0-9._-]+/g, '_')}.pdf`;

/** Saves a file to the computer. */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Puts a PDF into a window that was opened a moment earlier (a window opened after waiting for the server would be
 * blocked by the browser). Returns false when there was no window (pop-ups blocked).
 */
export function showPdfInWindow(win: Window | null, blob: Blob): boolean {
  if (!win) return false;
  const url = URL.createObjectURL(blob);
  win.location.href = url;
  setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
  return true;
}

/** Opens a PDF we already hold in a new window. Call it straight from a button press. */
export function openPdf(blob: Blob): boolean {
  const win = window.open('', '_blank');
  return showPdfInWindow(win, blob);
}

export const POPUP_SENTENCE = 'Your browser blocked the new window. Allow pop-ups for this site, then press "Open the PDF" again, or use Download.';

const Line: React.FC<{ k: string; v?: string }> = ({ k, v }) => (v ? <div className="flex justify-between gap-3 text-sm"><span className="text-gray-600">{k}</span><span className="font-semibold text-gray-900 text-right break-words min-w-0">{v}</span></div> : null);

export const PreviewFields: React.FC<{ p: FinDocPreview }> = ({ p }) => {
  const by = Array.isArray(p.issued_by_names) ? p.issued_by_names.join(', ') : p.issued_by_names;
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-1">
      <Line k={p.kind === 'receipt' ? 'Received from' : p.kind === 'voucher' ? 'Paid to' : 'Given to'} v={p.party_name} />
      <Line k="Amount" v={docMoney(p.amount, p.amount_kobo)} />
      {p.amount_words && <div className="text-xs text-gray-600 text-right">{p.amount_words}</div>}
      <Line k="Date" v={plainDate(p.date)} />
      <Line k="Account" v={p.account_name} />
      <Line k="Kind" v={p.category_name} />
      <Line k="Project" v={p.project_name} />
      <Line k="For" v={p.purpose} />
      <Line k="Method" v={p.method ? p.method.charAt(0).toUpperCase() + p.method.slice(1) : ''} />
      <Line k="Reference" v={p.reference} />
      <Line k="Issued by" v={by} />
      {p.reversed && <div className="text-sm font-bold text-red-700 pt-1">Cancelled on {plainDate(p.reversed.date)}: {p.reversed.reason}</div>}
    </div>
  );
};

/**
 * Open and Download for a PDF we hold, plus the pop-up sentence. Used after issuing and on the Documents page.
 * `fetchPdf` gets the file (again) when we do not hold it yet. It never creates a new issue.
 */
export const PdfButtons: React.FC<{ name: string; fetchPdf: () => Promise<Blob>; initial?: Blob | null; openLabel?: string; autoNote?: React.ReactNode }> = ({ name, fetchPdf, initial = null, openLabel = 'Open the PDF', autoNote }) => {
  const held = useRef<Blob | null>(initial);
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState(false);
  const open = useOnce();
  const save = useOnce();
  const get = async (): Promise<Blob> => { if (!held.current) held.current = await fetchPdf(); return held.current; };

  const doOpen = () => open.run(async () => {
    setError(''); setBlocked(false);
    const win = window.open('', '_blank');
    try { const b = await get(); if (!showPdfInWindow(win, b)) setBlocked(true); } catch (e) { win?.close(); setError(errMsg(e)); }
  });
  const doSave = () => save.run(async () => {
    setError('');
    try { saveBlob(await get(), name); } catch (e) { setError(errMsg(e)); }
  });
  return (
    <div className="space-y-2">
      {autoNote}
      <div className="flex flex-wrap gap-2">
        <Btn busy={open.busy} onClick={doOpen}><ExternalLink className="w-4 h-4" />{openLabel}</Btn>
        <Btn kind="plain" busy={save.busy} onClick={doSave}><Download className="w-4 h-4" />Download</Btn>
      </div>
      {blocked && <Warn>{POPUP_SENTENCE}</Warn>}
      {error && <ErrorBox>{error}</ErrorBox>}
    </div>
  );
};

/**
 * The small sheet: reads the preview, says what will happen, and on "Issue and open PDF" records the issue then
 * opens the PDF. If recording worked but the PDF could not be fetched, "Try again" only fetches the PDF again
 * (it keeps the issue number), so nothing is ever issued twice.
 */
export const IssueDocumentDialog: React.FC<{ kind: FinDocKind; id: number; onClose: () => void; onIssued?: () => void }> = ({ kind, id, onClose, onIssued }) => {
  const pv = useLoad(() => financeApi.documentPreview(kind, id), [kind, id]);
  const issuedRef = useRef<FinDocIssued | null>(null);
  const [issued, setIssued] = useState<FinDocIssued | null>(null);
  const [pdf, setPdf] = useState<Blob | null>(null);
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState(false);
  const act = useOnce();

  const issueAndOpen = () => act.run(async () => {
    setError(''); setBlocked(false);
    // Open the window now, while the press still counts as the person's own action.
    const win = window.open('', '_blank');
    try {
      let rec = issuedRef.current;
      if (!rec) {
        rec = await financeApi.issueDocument(kind, id);
        issuedRef.current = rec; setIssued(rec);
        onIssued?.();
      }
      const blob = await financeApi.documentPdf(kind, id, rec.issue_id);
      setPdf(blob);
      if (!showPdfInWindow(win, blob)) setBlocked(true);
    } catch (e) {
      win?.close();
      setError(errMsg(e));
    }
  });

  const title = `${DOC_KIND_WORDS[kind]}`;
  const p = pv.data;
  const done = !!issued && !!pdf;
  return (
    <Modal title={title} onClose={act.busy ? () => undefined : onClose}>
      {pv.loading && !p ? <Muted>Loading...</Muted> : pv.error ? <ErrorBox onRetry={pv.reload}>{pv.error}</ErrorBox> : p && (
        <>
          {!issued && (
            <>
              <p className="text-base font-extrabold text-gray-900">{issueSentence(kind, p)}</p>
              <PreviewFields p={p} />
              <p className="text-sm text-gray-700">Issuing is recorded in Finance's private record.</p>
            </>
          )}
          {issued && (
            <div className="space-y-2">
              <Good>{done ? `Done. ${issued.number ? `${issued.number} - ` : ''}${issued.status === 'cancelled' ? 'CANCELLED' : issued.status === 'duplicate' ? `DUPLICATE (copy ${issued.copy_no})` : 'ORIGINAL'}. The PDF ${blocked ? 'is ready below' : 'is open in a new window'}.` : 'The document is recorded, but the PDF did not come through yet.'}</Good>
              {!done && <p className="text-sm text-gray-700">Press "Try again". Nothing will be issued a second time.</p>}
            </div>
          )}
          {blocked && <Warn>{POPUP_SENTENCE}</Warn>}
          {error && <ErrorBox>{error}</ErrorBox>}
          {done ? (
            <div className="space-y-3">
              <PdfButtons name={fileNameFor(issued!.number, kind)} fetchPdf={async () => pdf!} initial={pdf} />
              {canConfirmKind(kind) && <ConfirmLinkPanel kind={kind} id={id} party={issued!.party_name} cancelled={issued!.status === 'cancelled'} />}
              <Btn kind="plain" full onClick={onClose}>Close</Btn>
            </div>
          ) : (
            <div className="flex gap-2">
              <Btn busy={act.busy} onClick={issueAndOpen} className="flex-1"><FileText className="w-4 h-4" />{issued || error ? 'Try again' : 'Issue and open PDF'}</Btn>
              <Btn kind="plain" disabled={act.busy} onClick={onClose}>Cancel</Btn>
            </div>
          )}
        </>
      )}
    </Modal>
  );
};

/** A button that opens the sheet above. Put it wherever a line or an advance can have a document. */
export const DocumentButton: React.FC<{ kind: FinDocKind; id: number; label?: string; primary?: boolean; onIssued?: () => void }> = ({ kind, id, label, primary, onIssued }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Btn data-tour="fin.issue_document" kind={primary ? 'primary' : 'plain'} small={!primary} onClick={() => setOpen(true)}><FileText className="w-4 h-4" />{label || DOC_KIND_WORDS[kind]}</Btn>
      {open && <IssueDocumentDialog kind={kind} id={id} onClose={() => setOpen(false)} onIssued={onIssued} />}
    </>
  );
};
