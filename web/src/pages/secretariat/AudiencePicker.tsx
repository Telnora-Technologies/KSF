import React, { useEffect, useRef, useState } from 'react';
import { secretariatApi, SecPerson } from '../../services/api';
import OperationSelect from './OperationSelect';
import { PersonPicker, inputCls } from './ui';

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

/**
 * Who in KSF receives a letter or memo in the app ("Deliver to people in KSF"). The value is "" (nobody: the letter is
 * only printed and entered in the register), "user:<id>,<id>" (named people), "all", "role:<name>" or "operation:<id>".
 */
export const DeliverPicker: React.FC<{ value: string; onChange: (v: string) => void }> = ({ value, onChange }) => {
  const kind = !value ? 'none' : value.startsWith('user:') ? 'user' : value.startsWith('role:') ? 'role' : value.startsWith('operation:') ? 'operation' : 'all';
  const [people, setPeople] = useState<SecPerson[]>([]);
  const known = useRef<Record<number, SecPerson>>({});
  const ids = value.startsWith('user:') ? value.slice(5).split(',').map((x) => Number(x)).filter((n) => n > 0) : [];

  // Names for people already chosen (a saved draft only remembers their numbers).
  useEffect(() => {
    if (kind !== 'user' || ids.every((i) => known.current[i])) return;
    let live = true;
    secretariatApi.allPeople().then((r) => {
      if (!live || !r.success || !r.data) return;
      (r.data.people ?? []).forEach((p) => { known.current[p.id] = { id: p.id, name: p.name, user_name: p.user_name }; });
      setPeople(ids.map((i) => known.current[i]).filter(Boolean));
    }).catch(() => { /* the chips just show without names */ });
    return () => { live = false; };
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  const selected = ids.map((i) => known.current[i] ?? people.find((p) => p.id === i) ?? { id: i, name: `Person ${i}`, user_name: '' });
  const setPeopleChosen = (list: SecPerson[]) => {
    list.forEach((p) => { known.current[p.id] = p; });
    onChange(list.length ? `user:${list.map((p) => p.id).join(',')}` : 'user:');
  };

  return (
    <div className="space-y-2">
      <select
        value={kind}
        onChange={(e) => {
          const k = e.target.value;
          onChange(k === 'none' ? '' : k === 'user' ? 'user:' : k === 'all' ? 'all' : k === 'role' ? `role:${ROLE_CHOICES[0][0]}` : 'operation:0');
        }}
        className={inputCls}
        aria-label="Deliver to people in KSF"
      >
        <option value="none">Nobody in the app (print and register only)</option>
        <option value="user">Named people</option>
        <option value="all">Everyone</option>
        <option value="role">Everyone who holds a role</option>
        <option value="operation">The people on one operation</option>
      </select>
      {kind === 'user' && <PersonPicker selected={selected} onChange={setPeopleChosen} placeholder="Type a name to add a person" />}
      {kind === 'role' && (
        <select value={value.slice(5)} onChange={(e) => onChange(`role:${e.target.value}`)} className={inputCls} aria-label="Which role">
          {ROLE_CHOICES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      )}
      {kind === 'operation' && <OperationSelect value={Number(value.slice(10)) || 0} onChange={(id) => onChange(`operation:${id}`)} />}
    </div>
  );
};

export default AudiencePicker;
