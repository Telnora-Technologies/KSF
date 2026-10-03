import React, { useEffect, useState } from 'react';
import { Gem, Loader2 } from 'lucide-react';
import Button from '../../components/ui/Button';
import { adminApi, operationsApi, ApiUser, ApiOperation } from '../../services/api';

// Mirrors the mobile app's own standalone "Assign Commander" screen (its own
// dashboard tile, "Operation Gideon") - pick a leader AND an operation as two
// independent choices, not a modal pre-locked to one operation (that's the
// separate per-row "Assign Gideon" button on the Operations page, which stays
// as-is). Any active user can be picked - the gideon role isn't granted
// separately beforehand, it's granted automatically the moment someone is
// assigned here.
const AssignGideon: React.FC = () => {
  const [users, setUsers] = useState<ApiUser[]>([]);
  const [operations, setOperations] = useState<ApiOperation[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedUserId, setSelectedUserId] = useState('');
  // ?operationId=<id> (from Operation Control / History) preselects the operation.
  const [selectedOperationId, setSelectedOperationId] = useState(new URLSearchParams(window.location.search).get('operationId') || '');
  const [isAssigning, setIsAssigning] = useState(false);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [usersRes, opsRes] = await Promise.all([adminApi.getAllUsers(), operationsApi.getAllOperations()]);
        setUsers(usersRes.success && Array.isArray(usersRes.data) ? usersRes.data : []);
        setOperations(opsRes.success && Array.isArray(opsRes.data) ? opsRes.data : []);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const doAssign = async () => {
    if (!selectedUserId || !selectedOperationId) return;
    setIsAssigning(true);
    try {
      await operationsApi.attachGideonToOperation({
        user_id: Number(selectedUserId),
        operation_id: Number(selectedOperationId),
      });
      alert('Commander assigned.');
      setSelectedUserId('');
      setSelectedOperationId('');
    } catch (err: any) {
      alert(err?.message || 'Assignment failed');
    } finally {
      setIsAssigning(false);
    }
  };

  const handleAssign = () => {
    if (!selectedUserId || !selectedOperationId) {
      alert('Selection required');
      return;
    }
    const operation = operations.find(op => String(op.id) === selectedOperationId);
    const newGideon = users.find(u => String(u.id) === selectedUserId);
    const newGideonName = newGideon ? `${newGideon.firstname} ${newGideon.lastname}` : 'this person';
    const message = operation?.gideon_id
      ? `Assign ${newGideonName} as commander of ${operation.name}? This will remove ${operation.gideon ? `${operation.gideon.firstname} ${operation.gideon.lastname}` : 'the current commander'} as the current commander and revoke their Gideon access.`
      : `Assign ${newGideonName} as commander of ${operation?.name || 'this operation'}?`;
    if (window.confirm(message)) doAssign();
  };

  return (
    <div className="p-4 sm:p-6 max-w-xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
          <Gem className="w-5 h-5 text-gray-900" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Assign Commander</h1>
          <p className="text-xs text-gray-500 uppercase tracking-wide">Operation Gideon</p>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center p-16"><Loader2 className="animate-spin h-8 w-8 text-blue-600" /></div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm space-y-6">
          <div>
            <h2 className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">Leader Selection</h2>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">Select Gideon Officer</label>
            <select
              value={selectedUserId}
              onChange={e => setSelectedUserId(e.target.value)}
              className="w-full bg-gray-50 border border-gray-300 rounded-md px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">-- Choose Leader --</option>
              {users.map(u => <option key={u.id} value={u.id}>{u.firstname} {u.lastname}</option>)}
            </select>
          </div>

          <div>
            <h2 className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">Operation Target</h2>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">Operational Command</label>
            <select
              value={selectedOperationId}
              onChange={e => setSelectedOperationId(e.target.value)}
              className="w-full bg-gray-50 border border-gray-300 rounded-md px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">-- Choose Operation --</option>
              {operations.map(op => <option key={op.id} value={op.id}>{op.name}</option>)}
            </select>
          </div>

          <Button
            onClick={handleAssign}
            disabled={!selectedUserId || !selectedOperationId || isAssigning}
            className="w-full bg-gray-900 hover:bg-gray-800 text-white flex items-center justify-center gap-2"
          >
            {isAssigning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Gem className="w-4 h-4" />}
            Confirm Commander
          </Button>
        </div>
      )}
    </div>
  );
};

export default AssignGideon;
