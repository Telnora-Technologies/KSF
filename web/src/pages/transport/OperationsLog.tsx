import React, { useState, useEffect } from 'react';
import { History, Search, User } from 'lucide-react';
import { transportApi } from '../../services/api';
import { TransportOperationsLog } from '../../types';

const OperationsLog: React.FC = () => {
  const [logs, setLogs] = useState<TransportOperationsLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<string>('all');

  useEffect(() => {
    fetchLogs();
  }, []);

  const fetchLogs = async () => {
    try {
      const response = await transportApi.getTransportOperationsLog();
      if (response.success) {
        setLogs(response.data || []);
      }
    } catch (error) {
      console.error('Failed to fetch operations log:', error);
    } finally {
      setLoading(false);
    }
  };

  const getEntityIcon = (type: string) => {
    switch (type) {
      case 'program': return '📅';
      case 'route': return '🛣️';
      case 'vehicle': return '🚌';
      case 'assignment': return '✅';
      case 'alert': return '⚠️';
      case 'shift': return '⏰';
      default: return '📋';
    }
  };

  const getActionColor = (action: string) => {
    if (action.includes('Created') || action.includes('Assigned')) return 'text-green-600';
    if (action.includes('Updated') || action.includes('Changed')) return 'text-blue-600';
    if (action.includes('Deleted') || action.includes('Removed')) return 'text-red-600';
    if (action.includes('Resolved')) return 'text-purple-600';
    return 'text-gray-600';
  };

  const filteredLogs = logs.filter(log => {
    const matchesSearch = 
      log.action.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (log.user_name?.toLowerCase().includes(searchTerm.toLowerCase()) ?? false);
    const matchesFilter = filterType === 'all' || log.entity_type === filterType;
    return matchesSearch && matchesFilter;
  });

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
        <h1 className="text-2xl font-bold text-gray-800">Operations Log</h1>
        <p className="text-gray-600">Track all transport operations and activities</p>
      </div>

      <div className="flex items-center space-x-4 bg-white p-4 rounded-lg shadow-sm border border-gray-100">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
          <input
            type="text"
            placeholder="Search logs..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
        </div>
        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
        >
          <option value="all">All Types</option>
          <option value="program">Programs</option>
          <option value="route">Routes</option>
          <option value="vehicle">Vehicles</option>
          <option value="assignment">Assignments</option>
          <option value="alert">Alerts</option>
          <option value="shift">Shifts</option>
        </select>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
        <div className="space-y-6">
          {filteredLogs.length === 0 ? (
            <p className="text-center text-gray-500 py-8">No operations log found</p>
          ) : (
            filteredLogs.map((log, index) => (
              <div key={log.id} className="relative flex items-start space-x-4">
                {index < filteredLogs.length - 1 && (
                  <div className="absolute left-5 top-10 bottom-0 w-0.5 bg-gray-200"></div>
                )}
                <div className="relative z-10 flex-shrink-0 w-10 h-10 bg-gray-100 rounded-full flex items-center justify-center text-lg">
                  {getEntityIcon(log.entity_type)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className={`font-medium ${getActionColor(log.action)}`}>{log.action}</span>
                      <p className="text-sm text-gray-500 mt-1">{log.description}</p>
                    </div>
                    <span className="text-xs text-gray-400">
                      {new Date(log.created_at).toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center space-x-4 mt-2 text-xs text-gray-500">
                    <span className="flex items-center space-x-1">
                      <User className="w-3 h-3" />
                      <span>{log.user_name || `User #${log.user_id}`}</span>
                    </span>
                    <span className="px-2 py-0.5 bg-gray-100 rounded text-gray-600">
                      {log.entity_type}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {filteredLogs.length === 0 && (
        <div className="text-center py-12 bg-white rounded-xl shadow-sm border border-gray-100">
          <History className="w-12 h-12 text-gray-300 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-700">No logs found</h3>
          <p className="text-gray-500">Try adjusting your search or filters</p>
        </div>
      )}
    </div>
  );
};

export default OperationsLog;
