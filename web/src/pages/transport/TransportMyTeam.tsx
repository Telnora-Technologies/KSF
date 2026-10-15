import React, { useState, useEffect, useCallback } from 'react';
import { Star, UserCircle, Plus, XCircle, UserPlus, X } from 'lucide-react';
import { transportApi } from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import { TransportTeamGroup, TransportStaffMember } from '../../types';

type PoolUser = { id: number; firstname: string; lastname: string; user_name?: string };

const personLabel = (p: { firstname?: string; lastname?: string; id?: number }) =>
  `${p.firstname || ''} ${p.lastname || ''}`.trim() || `User #${p.id}`;

const PersonRow: React.FC<{ person: TransportStaffMember; onRemove?: () => void }> = ({ person, onRemove }) => (
  <div className="flex items-center gap-2.5">
    <UserCircle className="w-[22px] h-[22px] text-gray-400 flex-shrink-0" />
    <div className="flex-1 min-w-0">
      <p className="text-sm font-semibold text-gray-800">{personLabel(person)}</p>
      {person.contact ? <p className="text-xs text-gray-500">{person.contact}</p> : null}
    </div>
    {onRemove && (
      <button onClick={onRemove} aria-label={`Remove ${personLabel(person)}`} className="text-error-500 hover:text-error-600">
        <XCircle className="w-5 h-5" />
      </button>
    )}
  </div>
);

const RoleGroup: React.FC<{
  title: string;
  people: TransportStaffMember[];
  onAdd?: () => void;
  onRemove?: (p: TransportStaffMember) => void;
}> = ({ title, people, onAdd, onRemove }) => (
  <div className="bg-white rounded-[14px] border border-gray-200 p-3.5 space-y-2.5">
    <div className="flex items-center justify-between">
      <h4 className="text-[13px] font-bold text-primary-600">{title} ({people.length})</h4>
      {onAdd && (
        <button onClick={onAdd} data-tour="trn.team_add" aria-label={`Add to ${title}`} className="text-primary-600 hover:text-primary-700">
          <Plus className="w-5 h-5" />
        </button>
      )}
    </div>
    {people.length === 0 ? (
      <p className="text-xs text-gray-500">No one in this role yet.</p>
    ) : (
      people.map((p, i) => <PersonRow key={p.id ?? i} person={p} onRemove={onRemove ? () => onRemove(p) : undefined} />)
    )}
  </div>
);

const ROLE_GROUPS: { key: 'dispatchers' | 'coordinators' | 'conductors'; title: string; role: string }[] = [
  { key: 'dispatchers', title: 'Dispatchers', role: 'transport_dispatcher' },
  { key: 'coordinators', title: 'Coordinators', role: 'transport_coordinator' },
  { key: 'conductors', title: 'Conductors', role: 'transport_conductor' },
];

const TransportMyTeam: React.FC = () => {
  const { user } = useAuth();
  const canManage = user?.selectedRole === 'transport_lead' || user?.selectedRole === 'admin';
  const [team, setTeam] = useState<TransportTeamGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState<{ programId: number; role: string; title: string; already: Set<number> } | null>(null);
  const [pool, setPool] = useState<PoolUser[]>([]);
  const [poolLoading, setPoolLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const fetchTeam = useCallback(async () => {
    try {
      const res = await transportApi.getMyTransportTeam();
      if (res.success) setTeam(res.data || []);
    } catch (error) {
      console.error('Failed to fetch transport team:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTeam();
  }, [fetchTeam]);

  const openAdd = async (programId: number, role: string, title: string, people: TransportStaffMember[]) => {
    setAdding({ programId, role, title, already: new Set(people.map((p) => Number(p.id))) });
    setPool([]);
    setPoolLoading(true);
    try {
      const res = await transportApi.getTransportStaffPool(role);
      if (res.success) setPool(res.data || []);
    } catch (error) {
      console.error('Failed to load staff pool:', error);
    } finally {
      setPoolLoading(false);
    }
  };

  const add = async (userId: number) => {
    if (!adding) return;
    setBusy(true);
    try {
      await transportApi.addProgramStaff(adding.programId, userId, adding.role);
      setAdding(null);
      await fetchTeam();
    } catch (error) {
      console.error('Failed to add staff:', error);
      alert('Could not add this person. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (programId: number, role: string, p: TransportStaffMember) => {
    if (!window.confirm(`Take ${personLabel(p)} off this program's team?`)) return;
    try {
      await transportApi.removeProgramStaff(programId, Number(p.id), role);
      await fetchTeam();
    } catch (error) {
      console.error('Failed to remove staff:', error);
      alert('Could not remove this person. Please try again.');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-500"></div>
      </div>
    );
  }

  const options = pool.filter((u) => !adding?.already.has(Number(u.id)));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-800">My Team</h1>
        <p className="text-gray-600">Transport Command</p>
      </div>

      {team.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 py-16 px-8">
          <Star className="w-7 h-7 text-gray-400" />
          <p className="text-[13px] text-gray-500 text-center">
            You are not on any transport program yet. Create a program and add its team here.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {team.map((group) => (
            <div key={`${group.program_id}-${group.operation_id}`} data-tour="trn.team_groups" className="space-y-3">
              <div>
                <h3 className="text-base font-extrabold text-gray-800">{group.program_name || group.operation_name}</h3>
                {group.program_id && group.operation_name ? (
                  <p className="text-xs text-gray-500">Operation: {group.operation_name}</p>
                ) : null}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {ROLE_GROUPS.map((rg) => {
                  const people = group[rg.key];
                  const manageHere = canManage && !!group.program_id;
                  return (
                    <RoleGroup
                      key={rg.key}
                      title={rg.title}
                      people={people}
                      onAdd={manageHere ? () => openAdd(group.program_id, rg.role, rg.title.replace(/s$/, ''), people) : undefined}
                      onRemove={manageHere ? (p) => remove(group.program_id, rg.role, p) : undefined}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {adding && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-5 w-full max-w-md mx-4 space-y-3">
            <div className="flex items-start justify-between">
              <h2 className="text-lg font-bold text-gray-800">Add {adding.title}</h2>
              <button onClick={() => setAdding(null)} aria-label="Close"><X className="w-5 h-5 text-gray-500" /></button>
            </div>
            <p className="text-xs text-gray-500">
              People who hold this transport role. Ask an Admin to give someone the role first if they are not listed.
            </p>
            {poolLoading ? (
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary-500 mx-auto my-4"></div>
            ) : options.length === 0 ? (
              <p className="text-sm text-gray-500">Nobody else to add.</p>
            ) : (
              <div className="max-h-80 overflow-y-auto divide-y divide-gray-100">
                {options.map((u) => (
                  <button
                    key={u.id}
                    disabled={busy}
                    onClick={() => add(u.id)}
                    className="w-full flex items-center gap-2.5 py-3 text-left hover:bg-gray-50 disabled:opacity-60"
                  >
                    <UserPlus className="w-5 h-5 text-primary-600" />
                    <span className="text-sm font-semibold text-gray-800">{personLabel(u)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default TransportMyTeam;
