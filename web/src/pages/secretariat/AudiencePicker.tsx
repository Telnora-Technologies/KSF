import React from 'react';
import OperationSelect from './OperationSelect';
import { inputCls } from './ui';

export const ROLE_CHOICES: [string, string][] = [
  ['gideon', 'Gideons'], ['crowd_control', 'Crowd Control'], ['traffic_unit', 'Traffic Unit'], ['quick_response', 'Quick Response'],
  ['surveillance', 'Surveillance'], ['access_control', 'Access Control'], ['monitoring_evaluation', 'M & E'], ['inventory', 'Inventory (the Guardian)'],
  ['secretariat', 'Secretariat'], ['transport_lead', 'Transport Leads'], ['transport_dispatcher', 'Dispatchers'],
  ['transport_coordinator', 'Coordinators'], ['transport_conductor', 'Conductors'], ['admin', 'Admins'],
];

/** Who a notice or circular goes to: everyone, one role, or one operation. The value is "all", "role:<name>" or "operation:<id>". */
const AudiencePicker: React.FC<{ value: string; onChange: (v: string) => void }> = ({ value, onChange }) => {
  const kind = value.startsWith('role:') ? 'role' : value.startsWith('operation:') ? 'operation' : 'all';
  const role = value.startsWith('role:') ? value.slice(5) : ROLE_CHOICES[0][0];
  const op = value.startsWith('operation:') ? Number(value.slice(10)) || 0 : 0;
  return (
    <div className="space-y-2">
      <select value={kind} onChange={(e) => {
        const k = e.target.value;
        onChange(k === 'all' ? 'all' : k === 'role' ? `role:${role}` : 'operation:0');
      }} className={inputCls} aria-label="Who gets it">
        <option value="all">Everyone</option>
        <option value="role">Everyone who holds a role</option>
        <option value="operation">The people on one operation</option>
      </select>
      {kind === 'role' && (
        <select value={role} onChange={(e) => onChange(`role:${e.target.value}`)} className={inputCls} aria-label="Which role">
          {ROLE_CHOICES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      )}
      {kind === 'operation' && <OperationSelect value={op} onChange={(id) => onChange(`operation:${id}`)} />}
    </div>
  );
};

export default AudiencePicker;
