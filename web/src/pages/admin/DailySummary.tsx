import React, { useState, useEffect } from 'react';
import {
  ClipboardList,
  Loader2,
  AlertCircle,
  Users,
  CheckCircle2,
  UserX,
  ShieldAlert,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import { performanceApi, ApiOrgComplianceSummary } from '../../services/api';

// Mirrors frontend/src/features/admin/screens/DailySummaryScreen.tsx (phone
// app, built earlier this session) - same real backend endpoint
// (GET /performance/compliance-summary), same real roster/attendance/
// incident numbers, framed the same way for Admin.
const DailySummary: React.FC = () => {
  const [summary, setSummary] = useState<ApiOrgComplianceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSummary = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await performanceApi.getComplianceSummary();
      if (res.success) {
        setSummary(res.data);
      } else {
        throw new Error('Failed to load the daily summary');
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Failed to fetch the daily summary');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSummary();
  }, []);

  const hasData = !!summary?.has_data;
  const resolutionRate = summary && summary.incident_count > 0
    ? (summary.resolved_incident_count / summary.incident_count) * 100
    : null;

  return (
    <div className="p-6 space-y-6 bg-gray-50 min-h-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center">
            <ClipboardList className="w-6 h-6 mr-3 text-blue-600" />
            Daily Summary
          </h1>
          <p className="text-sm text-gray-600 mt-1">Org-wide roster, attendance, and incident resolution across every currently active operation.</p>
        </div>
        <Button
          variant="outline"
          className="bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
          onClick={fetchSummary}
        >
          Refresh
        </Button>
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex justify-center items-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
          <span className="ml-3 text-gray-600 font-medium">Loading today's numbers...</span>
        </div>
      ) : error ? (
        <div className="p-6 bg-red-50 border border-red-200 rounded-lg text-center">
          <AlertCircle className="w-8 h-8 text-red-500 mx-auto mb-2" />
          <h3 className="text-lg font-medium text-red-800">Error Loading Data</h3>
          <p className="text-red-600 mb-4">{error}</p>
          <Button onClick={fetchSummary} className="bg-red-600 hover:bg-red-700 text-white">Try Again</Button>
        </div>
      ) : !hasData || !summary ? (
        <div className="col-span-full py-12 text-center bg-white rounded-xl border border-gray-200 border-dashed">
          <ClipboardList className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <h3 className="text-lg font-medium text-gray-900">No Data Available Yet</h3>
          <p className="text-gray-500">This summary appears once there is an active operation with a roster.</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
            <div className="bg-blue-50 p-4 rounded-xl border border-blue-100 text-center">
              <Users className="w-5 h-5 mx-auto mb-1 text-blue-600" />
              <div className="text-3xl font-bold text-blue-700">{summary.roster_count}</div>
              <div className="text-xs font-semibold text-blue-600 uppercase mt-1">Personnel Deployed</div>
            </div>
            <div className="bg-green-50 p-4 rounded-xl border border-green-100 text-center">
              <CheckCircle2 className="w-5 h-5 mx-auto mb-1 text-green-600" />
              <div className="text-3xl font-bold text-green-700">{Math.round(summary.attendance_rate)}%</div>
              <div className="text-xs font-semibold text-green-600 uppercase mt-1">Attendance</div>
            </div>
            <div className="bg-orange-50 p-4 rounded-xl border border-orange-100 text-center">
              <UserX className="w-5 h-5 mx-auto mb-1 text-orange-600" />
              <div className="text-3xl font-bold text-orange-700">{summary.missed_count}</div>
              <div className="text-xs font-semibold text-orange-600 uppercase mt-1">Missed</div>
            </div>
            <div className="bg-purple-50 p-4 rounded-xl border border-purple-100 text-center">
              <ShieldAlert className="w-5 h-5 mx-auto mb-1 text-purple-600" />
              <div className="text-3xl font-bold text-purple-700">{resolutionRate === null ? 'N/A' : `${Math.round(resolutionRate)}%`}</div>
              <div className="text-xs font-semibold text-purple-600 uppercase mt-1">Incident Resolution</div>
            </div>
          </div>

          <div className="bg-white border border-gray-200 rounded-lg p-6 space-y-3">
            <div className="flex justify-between items-center text-sm">
              <span className="text-gray-600">Active operations measured</span>
              <span className="font-semibold text-gray-900">{summary.operation_count}</span>
            </div>
            <div className="flex justify-between items-center text-sm">
              <span className="text-gray-600">Rostered checked in</span>
              <span className="font-semibold text-gray-900">{summary.present_count} of {summary.roster_count}</span>
            </div>
            <div className="flex justify-between items-center text-sm">
              <span className="text-gray-600">Incidents resolved</span>
              <span className="font-semibold text-gray-900">
                {resolutionRate === null ? 'No incidents reported' : `${summary.resolved_incident_count} of ${summary.incident_count}`}
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default DailySummary;
