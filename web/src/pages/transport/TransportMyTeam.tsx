import React, { useState, useEffect } from 'react';
import { Star, UserCircle } from 'lucide-react';
import { transportApi } from '../../services/api';
import { TransportTeamGroup, TransportStaffMember } from '../../types';

const PersonRow: React.FC<{ person: TransportStaffMember }> = ({ person }) => (
  <div className="flex items-center gap-2.5">
    <UserCircle className="w-[22px] h-[22px] text-gray-400 flex-shrink-0" />
    <div className="flex-1 min-w-0">
      <p className="text-sm font-semibold text-gray-800">
        {`${person.firstname || ''} ${person.lastname || ''}`.trim() || `User #${person.id}`}
      </p>
      {person.contact ? <p className="text-xs text-gray-500">{person.contact}</p> : null}
    </div>
  </div>
);

const RoleGroup: React.FC<{ title: string; people: TransportStaffMember[] }> = ({ title, people }) => (
  <div className="bg-white rounded-[14px] border border-gray-200 p-3.5 space-y-2.5">
    <h4 className="text-[13px] font-bold text-primary-600">{title} ({people.length})</h4>
    {people.length === 0 ? (
      <p className="text-xs text-gray-500">No one rostered in this role yet.</p>
    ) : (
      people.map((p, i) => <PersonRow key={p.id ?? i} person={p} />)
    )}
  </div>
);

const TransportMyTeam: React.FC = () => {
  const [team, setTeam] = useState<TransportTeamGroup[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchTeam = async () => {
      try {
        const res = await transportApi.getMyTransportTeam();
        if (res.success) setTeam(res.data || []);
      } catch (error) {
        console.error('Failed to fetch transport team:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchTeam();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-500"></div>
      </div>
    );
  }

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
            You aren&apos;t the transport lead of any active operation right now.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {team.map((group) => (
            <div key={group.operation_id} className="space-y-3">
              <h3 className="text-base font-extrabold text-gray-800">{group.operation_name}</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <RoleGroup title="Dispatchers" people={group.dispatchers} />
                <RoleGroup title="Coordinators" people={group.coordinators} />
                <RoleGroup title="Conductors" people={group.conductors} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default TransportMyTeam;
