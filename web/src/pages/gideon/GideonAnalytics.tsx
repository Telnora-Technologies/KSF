import React, { useEffect, useState } from 'react';
import { BarChart3, Users, AlertTriangle, ShieldAlert, CalendarClock, Loader2 } from 'lucide-react';
import {
  operationsApi,
  specialRolesApi,
  shiftsApi,
  ApiOperation,
  ApiSpecialRoleAssignment,
  ApiIncident,
  ApiShift,
} from '../../services/api';

// There is no dedicated "Analytics" screen in frontend/src/features/gideon -
// this nav item has no phone-app equivalent. Rather than inventing a new
// backend endpoint, this is a lightweight operation-performance summary
// built from data the Gideon already has access to: roster size, incident
// counts/severity split, and shift coverage for the operation.
const GideonAnalytics: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [operation, setOperation] = useState<ApiOperation | null>(null);
  const [roster, setRoster] = useState<ApiSpecialRoleAssignment[]>([]);
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [shifts, setShifts] = useState<ApiShift[]>([]);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const opsRes = await operationsApi.getGideonOperations();
        const ops = opsRes.success ? opsRes.data : [];
        const activeOp = ops.find((o) => o.status === 'active') || ops[0] || null;
        setOperation(activeOp);

        if (activeOp) {
          const [rosterRes, incidentsRes] = await Promise.allSettled([
            specialRolesApi.getAssignments(activeOp.id),
            operationsApi.getOperationIncidents(activeOp.id),
          ]);
          const members = rosterRes.status === 'fulfilled' && rosterRes.value.success ? rosterRes.value.data : [];
          setRoster(members);
          if (incidentsRes.status === 'fulfilled' && incidentsRes.value.success) setIncidents(incidentsRes.value.data);

          const shiftLists = await Promise.all(
            members.map((m) => shiftsApi.getShiftsByUser(m.user_id).catch(() => ({ success: false, data: [] as ApiShift[] })))
          );
          setShifts(shiftLists.flatMap((res) => (res.success && Array.isArray(res.data) ? res.data : [])));
        }
      } catch (err: any) {
        setError(err.message || 'Failed to load analytics.');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  if (loading) {
    return <div className="p-6 flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-gray-500" /></div>;
  }

  const critical = incidents.filter((i) => i.severity === 'critical').length;
  const moderate = incidents.filter((i) => i.severity === 'moderate').length;
  const minor = incidents.filter((i) => i.severity === 'minor').length;
  const open = incidents.filter((i) => i.status === 'Open' || i.status === 'In Progress').length;
  const closed = incidents.filter((i) => i.status === 'Closed').length;

  const completedShifts = shifts.filter((s) => s.status === 'Completed').length;
  const activeShifts = shifts.filter((s) => s.status === 'Active').length;
  const upcomingShifts = shifts.filter((s) => !s.status || s.status === 'Upcoming').length;
  const leadCount = roster.filter((r) => r.is_lead).length;
  const maxSeverity = Math.max(critical, moderate, minor, 1);

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center space-x-3">
        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center"><BarChart3 className="w-5 h-5 text-gray-900" /></div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Analytics</h1>
          <p className="text-sm text-gray-600">{operation ? operation.name : 'No operation currently assigned'}</p>
        </div>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg p-4">{error}</div>}

      {!operation ? (
        <div className="bg-yellow-50 border border-yellow-200 text-yellow-800 text-sm rounded-lg p-4">
          You are not currently commanding an active operation.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              { title: 'Roster Size', value: roster.length, sub: `${leadCount} lead${leadCount === 1 ? '' : 's'}`, icon: Users },
              { title: 'Total Incidents', value: incidents.length, sub: `${open} open, ${closed} closed`, icon: AlertTriangle },
              { title: 'Critical Incidents', value: critical, sub: `${moderate} moderate, ${minor} minor`, icon: ShieldAlert },
              { title: 'Shift Coverage', value: shifts.length, sub: `${activeShifts} active, ${upcomingShifts} upcoming`, icon: CalendarClock },
            ].map((stat) => (
              <div key={stat.title} className="bg-white border border-gray-200 rounded-xl p-6">
                <div className="flex items-center justify-between mb-2"><stat.icon className="w-5 h-5 text-red-600" /></div>
                <div className="text-2xl font-bold text-gray-900">{stat.value}</div>
                <div className="text-sm text-gray-600">{stat.title}</div>
                <div className="text-xs text-gray-400 mt-1">{stat.sub}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-gray-200 rounded-xl p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Incidents by Severity</h2>
              {incidents.length === 0 ? (
                <p className="text-sm text-gray-500">No incidents reported for this operation yet.</p>
              ) : (
                <div className="space-y-3">
                  {[
                    { label: 'Critical', value: critical, color: 'bg-red-500' },
                    { label: 'Moderate', value: moderate, color: 'bg-orange-500' },
                    { label: 'Minor', value: minor, color: 'bg-green-500' },
                  ].map((row) => (
                    <div key={row.label} className="flex items-center gap-3">
                      <div className="w-20 text-sm text-gray-700">{row.label}</div>
                      <div className="flex-1 bg-gray-100 rounded-full h-3">
                        <div className={`${row.color} h-3 rounded-full`} style={{ width: `${(row.value / maxSeverity) * 100}%` }} />
                      </div>
                      <div className="w-8 text-right text-sm font-semibold text-gray-900">{row.value}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-gray-200 rounded-xl p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Shift Coverage</h2>
              {shifts.length === 0 ? (
                <p className="text-sm text-gray-500">No shifts scheduled for this operation's roster yet.</p>
              ) : (
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between"><span className="text-gray-600">Active now</span><span className="font-semibold text-gray-900">{activeShifts}</span></div>
                  <div className="flex justify-between"><span className="text-gray-600">Upcoming</span><span className="font-semibold text-gray-900">{upcomingShifts}</span></div>
                  <div className="flex justify-between"><span className="text-gray-600">Completed</span><span className="font-semibold text-gray-900">{completedShifts}</span></div>
                  <div className="flex justify-between pt-2 border-t border-gray-100"><span className="text-gray-600">Roster with a shift scheduled</span><span className="font-semibold text-gray-900">{new Set(shifts.map((s) => s.assigned_personnel_id)).size} of {roster.length}</span></div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default GideonAnalytics;
