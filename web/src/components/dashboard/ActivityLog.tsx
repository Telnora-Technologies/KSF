import React from 'react';
import { Clock, AlertTriangle, CheckCircle, XCircle } from 'lucide-react';
import { ActivityLogEntry } from '../../types';

const ActivityLog: React.FC = () => {
  const activities: ActivityLogEntry[] = [
    {
      id: '1',
      timestamp: '14:45',
      level: 3,
      action: 'Unattended bag - Gate C',
      details: 'Escalated to QRF',
      status: 'escalated'
    },
    {
      id: '2',
      timestamp: '14:42',
      level: 2,
      action: 'Crowd clustering detected',
      details: 'Monitoring',
      status: 'pending'
    },
    {
      id: '3',
      timestamp: '14:38',
      level: 1,
      action: 'System check completed',
      details: 'Resolved',
      status: 'resolved'
    }
  ];

  const getLevelColor = (level: number) => {
    switch (level) {
      case 3: return 'text-error-400';
      case 2: return 'text-warning-400';
      case 1: return 'text-success-400';
      default: return 'text-gray-400';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'resolved': return <CheckCircle className="w-4 h-4 text-success-400" />;
      case 'escalated': return <AlertTriangle className="w-4 h-4 text-error-400" />;
      default: return <Clock className="w-4 h-4 text-warning-400" />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'resolved': return 'text-success-400';
      case 'escalated': return 'text-error-400';
      default: return 'text-warning-400';
    }
  };

  return (
    <div className="bg-gray-800 rounded-lg border border-gray-700 p-4">
      <h3 className="text-lg font-semibold text-white mb-4">Activity Log</h3>
      
      <div className="space-y-3">
        {activities.map((activity) => (
          <div key={activity.id} className="flex items-start space-x-3 p-3 bg-gray-700/50 rounded-lg">
            <div className="flex-shrink-0 mt-0.5">
              {getStatusIcon(activity.status)}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-medium text-white">{activity.timestamp}</span>
                <span className={`text-xs font-medium ${getLevelColor(activity.level)}`}>
                  Level {activity.level}
                </span>
              </div>
              <p className="text-sm text-gray-300 mb-1">{activity.action}</p>
              <div className="flex items-center justify-between">
                <span className="text-xs text-gray-400">{activity.details}</span>
                <span className={`text-xs font-medium capitalize ${getStatusColor(activity.status)}`}>
                  {activity.status}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4 pt-4 border-t border-gray-700">
        <div className="flex items-center justify-between text-xs text-gray-400">
          <span>Last updated: 14:45</span>
          <span>Auto-refresh: ON</span>
        </div>
      </div>
    </div>
  );
};

export default ActivityLog;