import React, { useEffect, useState } from 'react';
import { operationsApi, secretariatApi } from '../../services/api';
import { inputCls } from './ui';

export interface OpChoice { id: number; name: string }

/**
 * The operations to choose from. Uses the Secretariat's light list (one quick request); if that fails, falls back to the
 * general list, newest first. Fails quietly: an empty list just shows "Choose an operation".
 */
export function useOperations(): OpChoice[] {
  const [ops, setOps] = useState<OpChoice[]>([]);
  useEffect(() => {
    let live = true;
    const fallback = () => operationsApi.getAllOperations().then((r) => {
      if (live && r.success && Array.isArray(r.data)) setOps(r.data.map((o: any) => ({ id: o.id, name: o.name })).sort((a: OpChoice, b: OpChoice) => b.id - a.id));
    }).catch(() => undefined);
    secretariatApi.operationChoices('all').then((r) => {
      if (!live) return;
      if (r.success && Array.isArray(r.data)) setOps(r.data.map((o) => ({ id: o.id, name: o.name })));
      else return fallback();
    }).catch(() => fallback());
    return () => { live = false; };
  }, []);
  return ops;
}

const OperationSelect: React.FC<{ value: number; onChange: (id: number) => void; ops?: OpChoice[]; label?: string }> = ({ value, onChange, ops, label = 'Operation' }) => {
  const own = useOperations();
  const list = ops ?? own;
  return (
    <select value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} className={inputCls}>
      <option value={0}>Choose an operation</option>
      {list.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
    </select>
  );
};

export default OperationSelect;
