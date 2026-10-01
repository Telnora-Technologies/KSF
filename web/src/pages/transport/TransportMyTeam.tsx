import React, { useState, useEffect } from 'react';
import { Users, UserCircle } from 'lucide-react';
import { transportApi } from '../../services/api';
import { TransportTeamGroup, TransportStaffMember } from '../../types';

const RoleGroup: React.FC<{ title: string; people: TransportStaffMember[] }> = ({ title, people }) => (
  <div className="bg-gray-50 rounded-lg p-4">
    <h4 className="text-sm font-semibold text-primary-600 mb-3">{title} ({people.length})</h4>
    {people.length === 0 ? (
      <p className="text-sm text-gray-500">No one rostered in this role yet.</p>
    ) : (
      <div className="space-y-2">
        {people.map((p) => (
          <div key={p.id} className="flex items-center space-x-2 bg-white rounded-lg px-3 py-2 border border-gray-100">
            <UserCircle className="w-5 h-5 text-gray-400" />
            <div>
              <p className="text-sm font-medium text-gray-700">{p.firstname} {p.lastname}</p>
              {p.contact && <p className="text-xs text-gray-500">{p.contact}</p>}
            </div>
          </div>
        ))}
      </div>
    )}
  </div>
);

const TransportMyTeam: React.FC = () => {
  const [team, setTeam] = useState<TransportTeamGroup[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchTeam();
  }, []);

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
        <p className="text-gray-600">Dispatchers, coordinators and conductors on your operation(s)</p>
      </div>

      {team.length === 0 ? (
        <div className="text-center py-12 bg-white rounded-xl shadow-sm border border-gray-100">
          <Users className="w-12 h-12 text-gray-300 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-700">No team found</h3>
          <p className="text-gray-500">You aren&apos;t the transport lead of any active operation right now.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {team.map((group) => (
            <div key={group.operation_id} className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
              <h3 className="text-lg font-semibold text-gray-800 mb-4">{group.operation_name}</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
