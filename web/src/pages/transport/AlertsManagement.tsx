import React, { useState, useEffect } from 'react';
import { Bell, AlertTriangle, CheckCircle, Clock, ArrowUpCircle, PlayCircle } from 'lucide-react';
import { transportApi } from '../../services/api';
import { TransportProgram, TransportAlert } from '../../types';

const AlertsManagement: React.FC = () => {
  const [alerts, setAlerts] = useState<TransportAlert[]>([]);
  const [programs, setPrograms] = useState<TransportProgram[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedProgram, setSelectedProgram] = useState<number | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const [resolveNote, setResolveNote] = useState('');
  const [selectedAlert, setSelectedAlert] = useState<TransportAlert | null>(null);
  const [actioningId, setActioningId] = useState<number | null>(null);

  useEffect(() => {
    fetchData();
  }, [selectedProgram]);

  const fetchData = async () => {
    try {
      const programsRes = await transportApi.getAllTransportPrograms();

      if (programsRes.success) setPrograms(programsRes.data || []);

      if (programsRes.data?.length > 0) {
        // G: this used to ignore the `selectedProgram` filter dropdown
        // entirely and always fetch the first non-closed program's alerts
        // no matter what the user selected.
        const targetProgram = selectedProgram
          ? programsRes.data.find((p) => p.id === selectedProgram)
          : programsRes.data.find((p) => p.status !== 'closed');
        if (targetProgram) {
          const res = await transportApi.getProgramAlerts(targetProgram.id);
          if (res.success) setAlerts(res.data || []);
        } else {
          setAlerts([]);
        }
      }
    } catch (error) {
      console.error('Failed to fetch alerts:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleResolve = async (id: number) => {
    if (!resolveNote.trim()) {
      alert('Please provide resolution notes');
      return;
    }
    try {
      await transportApi.resolveTransportAlert(id, resolveNote);
      setResolveNote('');
      setSelectedAlert(null);
      fetchData();
    } catch (error) {
      console.error('Failed to resolve alert:', error);
    }
  };

  const handleMarkInProgress = async (id: number) => {
    setActioningId(id);
    try {
      await transportApi.markTransportAlertInProgress(id);
      fetchData();
    } catch (error) {
      console.error('Failed to mark alert in progress:', error);
    } finally {
      setActioningId(null);
    }
  };

  const handleEscalate = async (id: number) => {
    setActioningId(id);
    try {
      await transportApi.escalateTransportAlert(id);
      fetchData();
    } catch (error) {
      console.error('Failed to escalate alert:', error);
    } finally {
      setActioningId(null);
    }
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'critical': return 'bg-red-100 text-red-700 border-red-200';
      case 'high': return 'bg-orange-100 text-orange-700 border-orange-200';
      case 'medium': return 'bg-yellow-100 text-yellow-700 border-yellow-200';
      case 'low': return 'bg-blue-100 text-blue-700 border-blue-200';
      default: return 'bg-gray-100 text-gray-700 border-gray-200';
    }
  };

  const getSeverityIcon = (severity: string) => {
    switch (severity) {
      case 'critical': return <AlertTriangle className="w-5 h-5 text-red-500" />;
      case 'high': return <AlertTriangle className="w-5 h-5 text-orange-500" />;
      case 'medium': return <Bell className="w-5 h-5 text-yellow-500" />;
      default: return <Bell className="w-5 h-5 text-blue-500" />;
    }
  };

  const filteredAlerts = alerts.filter(alert => showResolved || !alert.is_resolved);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Alerts Management</h1>
          <p className="text-gray-600">Monitor and resolve transport alerts</p>
        </div>
        <div className="flex items-center space-x-3">
          <select
            value={selectedProgram || ''}
            onChange={(e) => setSelectedProgram(e.target.value ? parseInt(e.target.value) : null)}
            className="w-full sm:w-auto px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            <option value="">All Programs</option>
            {programs.map((prog) => (
              <option key={prog.id} value={prog.id}>{prog.name}</option>
            ))}
          </select>
          <label className="flex items-center space-x-2 text-sm">
            <input
              type="checkbox"
              checked={showResolved}
              onChange={(e) => setShowResolved(e.target.checked)}
              className="w-4 h-4 text-primary-500 rounded"
            />
            <span className="text-gray-600">Show resolved</span>
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-red-100 rounded-lg">
              <AlertTriangle className="w-5 h-5 text-red-600" />
            </div>
            <div>
              <p className="text-sm text-gray-500">Critical</p>
              <p className="text-xl font-bold text-gray-800">
                {alerts.filter(a => a.severity === 'critical' && !a.is_resolved).length}
              </p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-orange-100 rounded-lg">
              <AlertTriangle className="w-5 h-5 text-orange-600" />
            </div>
            <div>
              <p className="text-sm text-gray-500">High</p>
              <p className="text-xl font-bold text-gray-800">
                {alerts.filter(a => a.severity === 'high' && !a.is_resolved).length}
              </p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-yellow-100 rounded-lg">
              <Bell className="w-5 h-5 text-yellow-600" />
            </div>
            <div>
              <p className="text-sm text-gray-500">Medium</p>
              <p className="text-xl font-bold text-gray-800">
                {alerts.filter(a => a.severity === 'medium' && !a.is_resolved).length}
              </p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-green-100 rounded-lg">
              <CheckCircle className="w-5 h-5 text-green-600" />
            </div>
            <div>
              <p className="text-sm text-gray-500">Resolved Today</p>
              <p className="text-xl font-bold text-gray-800">
                {alerts.filter(a => a.is_resolved).length}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        {filteredAlerts.map((alert) => (
          <div 
            key={alert.id}
            className={`bg-white rounded-xl shadow-sm border p-4 ${getSeverityColor(alert.severity)}`}
          >
            <div className="flex items-start justify-between">
              <div className="flex items-start space-x-3">
                {getSeverityIcon(alert.severity)}
                <div>
                  <h3 className="font-semibold text-gray-800">{alert.title}</h3>
                  <p className="text-sm text-gray-600 mt-1">{alert.description}</p>
                  <div className="flex items-center space-x-4 mt-2 text-xs text-gray-500">
                    <span className="flex items-center space-x-1">
                      <Clock className="w-3 h-3" />
                      <span>{new Date(alert.created_at).toLocaleString()}</span>
                    </span>
                    {alert.route_name && <span>Route: {alert.route_name}</span>}
                  </div>
                </div>
              </div>
              <div className="flex items-center space-x-2">
                {alert.is_resolved ? (
                  <span className="flex items-center space-x-1 text-green-600 text-sm">
                    <CheckCircle className="w-4 h-4" />
                    <span>Resolved</span>
                  </span>
                ) : (
                  <>
                    <button
                      onClick={() => handleMarkInProgress(alert.id)}
                      disabled={actioningId === alert.id}
                      className="flex items-center space-x-1 px-3 py-1 bg-yellow-500 text-white rounded-lg text-sm hover:bg-yellow-600 disabled:opacity-60"
                      title="Mark In Progress"
                    >
                      <PlayCircle className="w-4 h-4" />
                      <span>In Progress</span>
                    </button>
                    <button
                      onClick={() => handleEscalate(alert.id)}
                      disabled={actioningId === alert.id}
                      className="flex items-center space-x-1 px-3 py-1 bg-orange-500 text-white rounded-lg text-sm hover:bg-orange-600 disabled:opacity-60"
                      title="Escalate"
                    >
                      <ArrowUpCircle className="w-4 h-4" />
                      <span>Escalate</span>
                    </button>
                    <button
                      onClick={() => setSelectedAlert(alert)}
                      className="px-3 py-1 bg-primary-500 text-white rounded-lg text-sm hover:bg-primary-600"
                    >
                      Resolve
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {filteredAlerts.length === 0 && (
        <div className="text-center py-12 bg-white rounded-xl shadow-sm border border-gray-100">
          <Bell className="w-12 h-12 text-gray-300 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-700">No alerts</h3>
          <p className="text-gray-500">All clear for the selected program</p>
        </div>
      )}

      {selectedAlert && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-md mx-4 max-h-[90vh] overflow-y-auto">
            <h2 className="text-xl font-bold text-gray-800 mb-4">Resolve Alert</h2>
            <div className="mb-4 p-3 bg-gray-50 rounded-lg">
              <p className="font-medium text-gray-700">{selectedAlert.title}</p>
              <p className="text-sm text-gray-500 mt-1">{selectedAlert.description}</p>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Resolution Notes</label>
              <textarea
                value={resolveNote}
                onChange={(e) => setResolveNote(e.target.value)}
                rows={4}
                required
                className="w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                placeholder="Describe how this alert was resolved..."
              />
            </div>
            <div className="flex items-center justify-end space-x-3 mt-4">
              <button
                onClick={() => setSelectedAlert(null)}
                className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                onClick={() => handleResolve(selectedAlert.id)}
                className="px-4 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600"
              >
                Mark Resolved
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AlertsManagement;
