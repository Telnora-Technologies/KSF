import React, { useCallback, useEffect, useState } from 'react';
import { PackageCheck, Loader2 } from 'lucide-react';
import { inventoryApi } from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import { confirmItIsYou } from '../../utils/secureCheckIn';

// Equipment the Guardian issued to this person that they have not confirmed yet. They confirm with the
// device's own unlock (fingerprint, face or PIN), so nobody can confirm for someone else. Shown only when
// something is waiting.
const PendingEquipment: React.FC = () => {
  const { user } = useAuth();
  const [items, setItems] = useState<{ move_id: number; text: string; at: string }[]>([]);
  const [busy, setBusy] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await inventoryApi.pending();
      setItems(res.success && Array.isArray(res.data) ? res.data : []);
    } catch {
      setItems([]);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const confirm = async (moveId: number) => {
    setBusy(moveId);
    setMessage(null);
    try {
      const method = await confirmItIsYou(user?.id ?? '', `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim());
      const res = await inventoryApi.confirm(moveId, { unlock_method: method });
      setMessage(res.message || 'Thank you. Your receipt is confirmed.');
      await load();
    } catch (e: any) {
      setMessage(e?.message || 'Could not confirm. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  if (items.length === 0 && !message) return null;
  return (
    <div className="bg-white rounded-2xl border border-amber-300 p-5 space-y-3 shadow-sm">
      <div className="flex items-center gap-3">
        <span className="w-12 h-12 rounded-2xl bg-amber-500 flex items-center justify-center shrink-0"><PackageCheck className="w-6 h-6 text-white" /></span>
        <div>
          <h3 className="text-xl font-black text-gray-900">Confirm your equipment</h3>
          <p className="text-sm text-gray-500">The Guardian issued this to you. Confirm you received it.</p>
        </div>
      </div>
      {items.map((p) => (
        <div key={p.move_id} className="flex items-center gap-3 rounded-xl bg-amber-50 border border-amber-200 p-3">
          <span className="flex-1 text-sm font-semibold text-gray-900">{p.text}</span>
          <button onClick={() => confirm(p.move_id)} disabled={busy === p.move_id}
            className="shrink-0 h-10 px-4 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-extrabold disabled:opacity-60 flex items-center gap-2">
            {busy === p.move_id ? <Loader2 className="w-4 h-4 animate-spin" /> : null} Confirm
          </button>
        </div>
      ))}
      {message && <div className="text-sm font-semibold text-emerald-700">{message}</div>}
    </div>
  );
};

export default PendingEquipment;
