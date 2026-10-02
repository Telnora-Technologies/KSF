import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  Search,
  Eye,
  Clock,
  CheckCircle,
  AlertCircle,
  Loader2,
  Download,
  X,
  MapPin,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import { incidentApi, adminApi, ApiIncident, ApiUser } from '../../services/api';
import { exportToCsv } from '../../utils/exportCsv';

const formatDate = (dateString: string) => {
  try {
    return new Date(dateString).toLocaleString();
  } catch {
    return dateString;
  }
};

// M&E has read-only view access to all incidents. This page reuses the same
// incidentApi/adminApi calls IncidentManagement.tsx (Admin) uses, but omits
// every edit/resolve/reassign/bulk action — M&E can look, not touch.
const Reports: React.FC = () => {
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [allUsers, setAllUsers] = useState<ApiUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'critical' | 'moderate' | 'minor'>('all');
  const [selectedIncident, setSelectedIncident] = useState<ApiIncident | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      setError(null);
      try {
        const [incidentRes, usersRes] = await Promise.all([
          incidentApi.getIncidents(),
          adminApi.getAllUsers(),
        ]);
        if (incidentRes.success) setIncidents(incidentRes.data || []);
        else setError('Failed to fetch incidents.');
        if (usersRes.success) setAllUsers(usersRes.data || []);
      } catch (err: any) {
        setError(err.message || 'Failed to load incidents.');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const filtered = incidents.filter((inc) => {
    if (severityFilter !== 'all' && inc.severity.toLowerCase() !== severityFilter) return false;
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      return (
        inc.type.toLowerCase().includes(q) ||
        inc.description.toLowerCase().includes(q) ||
        inc.incident_code?.toLowerCase().includes(q) ||
        inc.incident_location?.address?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const getSeverityClasses = (severity: string) => {
    switch (severity.toLowerCase()) {
      case 'critical': return 'text-red-700 bg-red-100 border-red-200';
      case 'moderate': return 'text-orange-700 bg-orange-100 border-orange-200';
      case 'minor': return 'text-green-700 bg-green-100 border-green-200';
      default: return 'text-gray-700 bg-gray-100 border-gray-200';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status.toLowerCase()) {
      case 'open': return <AlertCircle className="w-4 h-4 text-red-600" />;
      case 'in progress': return <Clock className="w-4 h-4 text-yellow-600" />;
      case 'closed': return <CheckCircle className="w-4 h-4 text-green-600" />;
      default: return <AlertCircle className="w-4 h-4 text-gray-500" />;
    }
  };

  const handleExport = () => {
    exportToCsv('me-incident-reports', filtered.map((i) => ({
      id: i.id,
      code: i.incident_code,
      type: i.type,
      severity: i.severity,
      status: i.status,
      description: i.description,
      location: i.incident_location?.address || '',
      created_at: i.created_at,
    })));
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center flex-shrink-0">
            <AlertTriangle className="w-5 h-5 text-gray-900" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Incident Reports</h1>
          <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-medium">Read-only</span>
        </div>
        <Button variant="outline" className="text-gray-700 border-gray-300 self-start" onClick={handleExport}>
          <Download className="w-4 h-4 mr-2" />
          Export
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Search incidents..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full sm:w-80 pl-10 pr-4 py-2 bg-white border border-gray-300 rounded-lg text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value as any)}
          className="px-3 py-2 bg-white border border-gray-300 rounded-lg text-sm text-gray-700"
        >
          <option value="all">All Severities</option>
          <option value="critical">Critical</option>
          <option value="moderate">Moderate</option>
          <option value="minor">Minor</option>
        </select>
      </div>

      {loading ? (
        <div className="flex justify-center items-center h-64"><Loader2 className="h-8 w-8 animate-spin text-gray-500" /></div>
      ) : error ? (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
          <div className="overflow-x-auto">
          <div className="min-w-[800px]">
          <div className="grid grid-cols-6 gap-4 px-4 py-3 bg-gray-50 rounded-t-lg text-sm font-medium text-gray-700">
            <div className="col-span-2">Incident Details</div>
            <div>Severity</div>
            <div>Assigned To</div>
            <div>Reported</div>
            <div className="text-right">View</div>
          </div>
          <div className="divide-y divide-gray-200">
            {filtered.length === 0 ? (
              <p className="p-4 text-gray-500 text-center">No incidents found.</p>
            ) : (
              filtered.map((incident) => {
                const assignee = allUsers.find((u) => u.id === incident.assigned_to);
                return (
                  <div key={incident.id} className="grid grid-cols-6 gap-4 px-4 py-4 items-center hover:bg-gray-50">
                    <div className="col-span-2">
                      <div className="flex items-center space-x-2 mb-1">
                        {getStatusIcon(incident.status)}
                        <h3 className="text-sm font-semibold text-gray-900 truncate" title={incident.description}>
                          {incident.incident_code}
                        </h3>
                      </div>
                      <p className="text-xs text-gray-600 line-clamp-2">{incident.description}</p>
                      <div className="mt-1 text-xs text-gray-400 capitalize">{incident.type}</div>
                    </div>
                    <div>
                      <span className={`px-2 py-1 rounded text-xs font-medium border inline-block uppercase ${getSeverityClasses(incident.severity)}`}>
                        {incident.severity}
                      </span>
                    </div>
                    <div className="text-xs">
                      <span className={assignee ? 'text-gray-900 font-medium' : 'text-gray-400 italic'}>
                        {assignee ? `${assignee.firstname} ${assignee.lastname}` : 'Unassigned'}
                      </span>
                    </div>
                    <div className="text-xs text-gray-500">{formatDate(incident.created_at)}</div>
                    <div className="text-right">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="w-8 h-8 p-0 text-gray-600 hover:text-blue-600 hover:bg-blue-50"
                        title="View Details"
                        onClick={() => { setSelectedIncident(incident); setIsDetailOpen(true); }}
                      >
                        <Eye className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          </div>
          </div>
          <div className="px-4 py-3 border-t border-gray-200 text-sm text-gray-600">
            Showing {filtered.length} of {incidents.length} incidents
          </div>
        </div>
      )}

      {isDetailOpen && selectedIncident && (
        <ReadOnlyIncidentModal incident={selectedIncident} onClose={() => setIsDetailOpen(false)} />
      )}
    </div>
  );
};

// M&E read-only detail view — no status/note/reassign/escalate/close
// actions, unlike Admin's IncidentDetailModal. Kept local to this page since
// it intentionally shows a subset of that modal's fields with zero write
// actions, rather than adding a read-only mode to the shared Admin modal.
const ReadOnlyIncidentModal: React.FC<{ incident: ApiIncident; onClose: () => void }> = ({ incident, onClose }) => (
  <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
    <div className="bg-white rounded-lg p-6 w-full max-w-lg mx-auto max-h-[90vh] overflow-y-auto">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-lg font-semibold text-gray-900">{incident.incident_code}</h3>
          <p className="text-xs text-gray-500 capitalize">{incident.type}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onClose}><X className="w-4 h-4" /></Button>
      </div>

      <div className="space-y-4 text-sm">
        <div>
          <div className="text-xs font-medium text-gray-500 uppercase mb-1">Status / Severity</div>
          <div className="flex items-center space-x-2">
            <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-800 text-xs font-medium">{incident.status}</span>
            <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-800 text-xs font-medium uppercase">{incident.severity}</span>
          </div>
        </div>

        <div>
          <div className="text-xs font-medium text-gray-500 uppercase mb-1">Description</div>
          <p className="text-gray-800">{incident.description}</p>
        </div>

        {incident.incident_location && (
          <div>
            <div className="text-xs font-medium text-gray-500 uppercase mb-1">Location</div>
            <div className="flex items-center text-gray-800">
              <MapPin className="w-4 h-4 mr-1 text-gray-400" />
              {incident.incident_location.address} ({incident.incident_location.region})
            </div>
          </div>
        )}

        {incident.action_taken && (
          <div>
            <div className="text-xs font-medium text-gray-500 uppercase mb-1">Action Taken</div>
            <p className="text-gray-800">{incident.action_taken}</p>
          </div>
        )}

        {incident.outcome && (
          <div>
            <div className="text-xs font-medium text-gray-500 uppercase mb-1">Outcome</div>
            <p className="text-gray-800">{incident.outcome}</p>
          </div>
        )}

        <div className="flex items-center text-xs text-gray-500">
          <Clock className="w-3.5 h-3.5 mr-1" />
          Reported {formatDate(incident.created_at)}
        </div>
      </div>
    </div>
  </div>
);

export default Reports;
