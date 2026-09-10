import React, { useState, useEffect } from 'react';
import {
  Eye,
  Plus,
  Users,
  Activity,
  AlertTriangle,
  BarChart3,
  User,
  X,
  Loader2,
  Save,
  Search,
  Shield,
  CheckCircle,
  Clock
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import {
  adminApi,
  operationsApi,
  ApiZone,
  ApiIncident,
} from '../../services/api';
import { exportToCsv } from '../../utils/exportCsv';

// Helper to format date
const formatDate = (dateString: string) => {
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return "Invalid Date";
    return date.toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch (e) {
    return dateString;
  }
};

const LiveOperations: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Data State
  const [stats, setStats] = useState([
    { title: 'Active Personnel', value: '0', change: 'Loading...', trend: 'up', icon: Users },
    { title: 'Total Operations', value: '0', change: 'Loading...', trend: 'up', icon: Activity },
    { title: 'Critical Alerts', value: 'N/A', change: 'No endpoint', trend: 'neutral', icon: AlertTriangle },
    { title: 'System Health', value: 'N/A', change: 'No endpoint', trend: 'neutral', icon: BarChart3 },
  ]);
  const [operations, setOperations] = useState<any[]>([]);
  const [operationSearchTerm, setOperationSearchTerm] = useState('');
  const [archivingOperationId, setArchivingOperationId] = useState<number | null>(null);
  const [isOperationReportsModalOpen, setIsOperationReportsModalOpen] = useState(false);
  const [selectedOperationTitle, setSelectedOperationTitle] = useState('');
  const [selectedOperationReports, setSelectedOperationReports] = useState<ApiIncident[]>([]);
  const [loadingOperationReports, setLoadingOperationReports] = useState(false);
  const [zones, setZones] = useState<ApiZone[]>([]);

  // Modal State: Operation
  const [isOpModalOpen, setIsOpModalOpen] = useState(false);
  const [newOperationName, setNewOperationName] = useState('');
  const [newOperationVenue, setNewOperationVenue] = useState('');
  const [newOperationDate, setNewOperationDate] = useState('');
  const [selectedZoneId, setSelectedZoneId] = useState<number | null>(null);

  // Mock Data (Static)
  const systemStatus = [
    { name: 'Facial Recognition', status: 'Online', color: 'bg-green-500' },
    { name: 'GPS Tracking', status: 'Online', color: 'bg-green-500' },
    { name: 'Communication', status: 'Warning', color: 'bg-yellow-500' },
    { name: 'Training Center', status: 'Online', color: 'bg-green-500' },
    { name: 'Incident System', status: 'Error', color: 'bg-red-500' },
  ];

  // Fetch all data on load
  const fetchLiveData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [
        usersResponse,
        operationsResponse,
        zonesResponse,
      ] = await Promise.all([
        adminApi.getAllUsers(),
        operationsApi.getAllOperations(),
        operationsApi.getAllZones(),
      ]);

      const activePersonnelCount = usersResponse.success ? usersResponse.data.length : 0;
      const allOperationsData = (operationsResponse.success && Array.isArray(operationsResponse.data)) ? operationsResponse.data : [];

      setOperations(allOperationsData.map((op: any) => ({
        id: op.id,
        title: op.name,
        startTime: formatDate(op.event_date),
        assignee: op.gideon || 'Unassigned',
        status: op.status || 'Active',
        icon: getOperationIcon(op.status || 'Active'),
      })));

      setZones(zonesResponse.success ? zonesResponse.data : []);

      setStats([
        { title: 'Active Personnel', value: activePersonnelCount.toLocaleString(), change: 'Fetched from API', trend: 'up', icon: Users },
        { title: 'Total Operations', value: allOperationsData.length.toLocaleString(), change: 'Fetched from API', trend: 'up', icon: Activity },
        { title: 'Critical Alerts', value: 'N/A', change: 'No endpoint', trend: 'neutral', icon: AlertTriangle },
        { title: 'System Health', value: 'N/A', change: 'No endpoint', trend: 'neutral', icon: BarChart3 },
      ]);
    } catch (error: any) {
      console.error('Error fetching live operations data:', error);
      setError(error.message || "Failed to fetch data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLiveData();
  }, []);

  // --- Handlers: Operations ---
  const handleCreateOperation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOperationName || !newOperationVenue || !newOperationDate || !selectedZoneId) {
      alert('Please fill all fields, including selecting a zone.');
      return;
    }
    setIsSubmitting(true);
    try {
      await operationsApi.createOperation({
        name: newOperationName,
        venue: newOperationVenue,
        event_date: new Date(newOperationDate).toISOString(),
        operational_zone_id: selectedZoneId,
      });
      setIsOpModalOpen(false);
      setNewOperationName('');
      setNewOperationVenue('');
      setNewOperationDate('');
      setSelectedZoneId(null);
      fetchLiveData();
    } catch (error: any) {
      alert(`Failed to create operation: ${error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleArchiveOperation = async (operationId: number) => {
    if (!window.confirm('Archive this operation? It will move out of the active list.')) return;
    setArchivingOperationId(operationId);
    try {
      await operationsApi.archiveOperation(operationId);
      fetchLiveData();
    } catch (error: any) {
      alert(`Failed to archive operation: ${error.message}`);
    } finally {
      setArchivingOperationId(null);
    }
  };

  const handleViewOperationReports = async (operationId: number, title: string) => {
    setSelectedOperationTitle(title);
    setIsOperationReportsModalOpen(true);
    setLoadingOperationReports(true);
    try {
      const res = await operationsApi.getOperationIncidents(operationId);
      setSelectedOperationReports(res.success && Array.isArray(res.data) ? res.data : []);
    } catch (error) {
      console.error('Failed to fetch operation reports:', error);
      setSelectedOperationReports([]);
    } finally {
      setLoadingOperationReports(false);
    }
  };

  const getStatusColor = (status: string) => {
    if (!status) return 'text-gray-400';
    switch (status.toLowerCase()) {
      case 'active': return 'text-green-400';
      case 'critical': return 'text-red-400';
      case 'warning': return 'text-yellow-400';
      default: return 'text-gray-400';
    }
  };

  const getStatusIcon = (status: string) => {
    if (!status) return <Clock className="w-4 h-4 text-gray-400" />;
    switch (status.toLowerCase()) {
      case 'active': return <CheckCircle className="w-4 h-4 text-green-400" />;
      case 'critical': return <AlertTriangle className="w-4 h-4 text-red-400" />;
      case 'warning': return <Clock className="w-4 h-4 text-yellow-400" />;
      default: return <Clock className="w-4 h-4 text-gray-400" />;
    }
  };

  function getOperationIcon(status: string) {
    if (!status) return Eye;
    switch (status.toLowerCase()) {
      case 'active': return Shield;
      case 'critical': return AlertTriangle;
      default: return Eye;
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
          <Loader2 className="w-8 h-8 animate-spin text-gray-500" />
          <span className="ml-3 text-gray-600">Loading Operations Data...</span>
      </div>
    );
  }

  if (error) {
    return (
        <div className="p-6 text-center text-red-600">
            <p>Error: {error}</p>
            <Button onClick={fetchLiveData} className="mt-4">Try Again</Button>
        </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto bg-gray-50 p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
            <Eye className="w-5 h-5 text-gray-900" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">
            Live Operations Dashboard
          </h1>
        </div>
        <div className="flex items-center space-x-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Search operations..."
              value={operationSearchTerm}
              onChange={(e) => setOperationSearchTerm(e.target.value)}
              className="pl-9 pr-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500 w-56"
            />
          </div>
          <Button
            className="bg-gray-900 hover:bg-gray-800 text-white"
            onClick={() => setIsOpModalOpen(true)}
          >
            <Plus className="w-4 h-4 mr-2" />
            New Operation
          </Button>
          <Button
            variant="outline"
            className="text-gray-600 border-gray-300 hover:bg-gray-900"
            onClick={() => exportToCsv('operations', operations.map((op: any) => ({
              id: op.id, title: op.title, status: op.status, startTime: op.startTime, assignee: op.assignee,
            })))}
          >
            Export
          </Button>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        {stats.map((stat, index) => (
          <div
            key={index}
            className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm"
          >
            <div className="flex items-center justify-between mb-4">
              <div className="text-sm text-gray-600">{stat.title}</div>
              <stat.icon className="w-5 h-5 text-gray-600" />
            </div>
            <div className="text-2xl font-bold text-gray-900 mb-2">
              {stat.value}
            </div>
            <div className="flex items-center text-sm text-green-600">
              <span>{stat.change}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Active Operations */}
        <div className="lg:col-span-2 bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-semibold text-gray-900">
              Operations
            </h3>
          </div>
          <div className="space-y-4">
            {(() => {
              const filteredOps = operations.filter((op) =>
                op.title?.toLowerCase().includes(operationSearchTerm.toLowerCase())
              );
              if (filteredOps.length === 0) {
                return <p className="text-gray-500 text-sm text-center">No operations found.</p>;
              }
              return filteredOps.map((operation) => {
                const OperationIcon = operation.icon;
                const isArchived = operation.status === 'archived';
                return (
                  <div
                    key={operation.id}
                    className="flex items-center space-x-4 p-4 bg-gray-50 rounded-lg"
                  >
                    <div className="w-10 h-10 bg-gray-100 rounded-lg flex items-center justify-center">
                      <OperationIcon className="w-5 h-5 text-gray-700" />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center space-x-3 mb-1">
                        <h4 className="text-sm font-medium text-gray-900">
                          {operation.title}
                        </h4>
                        {getStatusIcon(operation.status)}
                      </div>
                      <div className="text-xs text-gray-600">
                        {operation.startTime}
                      </div>
                    </div>
                    <div className="flex items-center space-x-3">
                      <div className="flex items-center space-x-2">
                        <div className="w-6 h-6 bg-gray-200 rounded-full flex items-center justify-center">
                          <User className="w-3 h-3 text-gray-700" />
                        </div>
                        <span className="text-sm text-gray-700">
                          {operation.assignee}
                        </span>
                      </div>
                      <span
                        className={`text-sm font-medium ${getStatusColor(
                          operation.status
                        )}`}
                      >
                        {operation.status}
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-blue-600 hover:bg-blue-50"
                        onClick={() => handleViewOperationReports(operation.id, operation.title)}
                      >
                        Reports
                      </Button>
                      {!isArchived && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-gray-600 hover:bg-gray-100"
                          disabled={archivingOperationId === operation.id}
                          onClick={() => handleArchiveOperation(operation.id)}
                        >
                          {archivingOperationId === operation.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Archive'}
                        </Button>
                      )}
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </div>

        {/* System Status */}
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <h3 className="text-lg font-semibold text-gray-900 mb-6">
            System Status
          </h3>
          <div className="space-y-4">
            {systemStatus.map((system, index) => (
              <div
                key={index}
                className="flex items-center justify-between"
              >
                <div className="flex items-center space-x-3">
                  <div
                    className={`w-2 h-2 ${system.color} rounded-full`}
                  ></div>
                  <span className="text-sm text-gray-700">
                    {system.name}
                  </span>
                </div>
                <span className="text-xs text-gray-600">
                  {system.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* --- Modals --- */}
      {isOpModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">Create New Operation</h3>
              <Button variant="ghost" size="sm" onClick={() => setIsOpModalOpen(false)}><X className="w-4 h-4" /></Button>
            </div>
            <form onSubmit={handleCreateOperation} className="space-y-4">
                <Input label="Operation Name" value={newOperationName} onChange={(e) => setNewOperationName(e.target.value)} required />
                <Input label="Venue" value={newOperationVenue} onChange={(e) => setNewOperationVenue(e.target.value)} required />
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Operational Zone</label>
                  <select value={selectedZoneId || ''} onChange={(e) => setSelectedZoneId(Number(e.target.value))} required className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500">
                    <option value="" disabled>Select a zone</option>
                    {zones.map((zone) => (<option key={zone.id} value={zone.id}>{zone.name}</option>))}
                  </select>
                </div>
                <Input label="Event Date" type="datetime-local" value={newOperationDate} onChange={(e) => setNewOperationDate(e.target.value)} required />
              <div className="mt-6 flex justify-end space-x-3">
                <Button type="button" variant="outline" onClick={() => setIsOpModalOpen(false)} className="text-gray-700 border-gray-300 hover:bg-gray-50">Cancel</Button>
                <Button type="submit" className="bg-gray-900 hover:bg-gray-800 text-white" disabled={isSubmitting}>
                    {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Create
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isOperationReportsModalOpen && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
              <div className="bg-white rounded-lg p-6 w-full max-w-2xl max-h-[80vh] overflow-y-auto">
                  <div className="flex justify-between items-center mb-4 border-b pb-2">
                      <h3 className="text-lg font-bold">Reports — {selectedOperationTitle}</h3>
                      <button onClick={() => setIsOperationReportsModalOpen(false)}><X className="text-gray-500"/></button>
                  </div>

                  {loadingOperationReports ? (
                      <div className="flex justify-center p-8"><Loader2 className="animate-spin h-8 w-8 text-blue-600"/></div>
                  ) : selectedOperationReports.length > 0 ? (
                      <div className="space-y-2">
                          {selectedOperationReports.map(report => (
                              <div key={report.id} className="border p-3 rounded-lg bg-gray-50">
                                  <div className="flex justify-between items-start mb-1">
                                      <div>
                                          <p className="text-sm font-medium text-gray-900">{report.type}</p>
                                          <p className="text-xs text-gray-500">
                                              {report.creator?.firstname} {report.creator?.lastname} &middot; {new Date(report.created_at).toLocaleString()}
                                          </p>
                                      </div>
                                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                                          report.severity === 'critical' ? 'bg-red-100 text-red-800' :
                                          report.severity === 'moderate' ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-700'
                                      }`}>
                                          {report.severity}
                                      </span>
                                  </div>
                                  <p className="text-sm text-gray-700">{report.description}</p>
                                  <span className="inline-block mt-2 text-xs text-gray-500">Status: {report.status}</span>
                              </div>
                          ))}
                      </div>
                  ) : (
                      <p className="text-center text-gray-500 py-6">No reports have been submitted for this operation yet.</p>
                  )}
              </div>
          </div>
      )}
    </div>
  );
};

export default LiveOperations;
