import React, { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';
import { operationsApi, ApiPurgeSummary } from '../../services/api';

// Permanent delete of an operation and everything recorded under it (Admin only). It shows exactly
// what will go, and the Admin must type the operation's name before the Delete button works.

interface Props {
  operationId: number;
  onClose: () => void;
  onDeleted: () => void;
}

const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong. Please try again.');

const PurgeOperationDialog: React.FC<Props> = ({ operationId, onClose, onDeleted }) => {
  const [summary, setSummary] = useState<ApiPurgeSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    operationsApi.purgePreview(operationId)
      .then((res) => { if (res.success) setSummary(res.data); else setError('I could not load what would be deleted.'); })
      .catch((e) => setError(errorText(e)));
  }, [operationId]);

  const matches = !!summary && typed.trim() === summary.operation_name;

  const remove = async () => {
    if (!summary || !matches) return;
    setBusy(true);
    setError(null);
    try {
      const res = await operationsApi.purge(operationId, typed.trim());
      if (!res.success) throw new Error(res.message || 'The delete failed.');
      onDeleted();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4" role="dialog" aria-label="Delete operation permanently">
      <div className="bg-white w-full sm:max-w-md max-h-[92vh] overflow-y-auto sm:rounded-2xl rounded-t-2xl shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
          <div className="flex items-center gap-2 text-red-700 font-extrabold"><AlertTriangle className="w-5 h-5" /> Delete permanently</div>
          <button onClick={onClose} aria-label="Close" className="p-2 rounded-lg hover:bg-gray-100"><X className="w-5 h-5 text-gray-600" /></button>
        </div>
        <div className="p-5 space-y-4">
          {!summary && !error && <Loader2 className="w-6 h-6 animate-spin text-gray-400 mx-auto" />}
          {summary && (
            <>
              <p className="text-sm text-gray-900">
                You are about to delete <b>{summary.operation_name}</b> and everything recorded under it. This <b>cannot be undone</b>.
              </p>
              <ul className="text-sm text-gray-900 bg-red-50 border border-red-200 rounded-xl divide-y divide-red-100">
                {summary.counts.map((c) => (
                  <li key={c.label} className="flex justify-between px-4 py-2"><span>{c.label}</span><b>{c.count}</b></li>
                ))}
                <li className="flex justify-between px-4 py-2 font-extrabold"><span>Total records</span><span>{summary.total}</span></li>
              </ul>
              {summary.detached_transport_programs > 0 && (
                <p className="text-xs text-gray-600">{summary.detached_transport_programs} transport program(s) linked to it are kept; they just stop pointing at this operation.</p>
              )}
              <p className="text-xs text-gray-600">If you only want it out of the way, use Archive instead: nothing is lost and you can bring it back.</p>
              <label className="block text-sm font-bold text-gray-900">
                Type the operation name to confirm
                <input
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder={summary.operation_name}
                  autoComplete="off"
                  className="mt-1 w-full h-12 rounded-xl border border-gray-300 px-4 text-sm font-normal"
                />
              </label>
            </>
          )}
          {error && <div className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl p-3">{error}</div>}
          <div className="flex gap-2">
            <button onClick={onClose} className="flex-1 h-12 rounded-xl border-2 border-gray-300 text-gray-700 font-bold hover:bg-gray-50">Keep it</button>
            <button onClick={remove} disabled={!matches || busy} className="flex-1 h-12 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white font-extrabold flex items-center justify-center gap-2">
              {busy && <Loader2 className="w-4 h-4 animate-spin" />} Delete everything
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PurgeOperationDialog;
