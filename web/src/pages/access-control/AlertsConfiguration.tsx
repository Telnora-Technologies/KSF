import React from 'react';
import { 
  AlertTriangle, 
  Plus, 
  User,
  Settings,
  MoreHorizontal,
  Eye
} from 'lucide-react';
import Button from '../../components/ui/Button';

const AlertsConfiguration: React.FC = () => {
  const permissions = [
    {
      title: 'View Alerts',
      description: 'Access to view existing alerts and their status',
      allUsers: true,
      managers: true,
      admins: true
    },
    {
      title: 'Create Alerts',
      description: 'Permission to create new alert configurations',
      allUsers: false,
      managers: true,
      admins: true
    },
    {
      title: 'Modify Alert Thresholds',
      description: 'Change alert trigger conditions and thresholds',
      allUsers: false,
      managers: true,
      admins: true
    },
    {
      title: 'Manage Notification Settings',
      description: 'Configure email, SMS, and other notification channels',
      allUsers: false,
      managers: false,
      admins: true
    },
    {
      title: 'Delete Alerts',
      description: 'Remove alert configurations permanently',
      allUsers: false,
      managers: false,
      admins: true
    },
    {
      title: 'Emergency Override',
      description: 'Disable all alerts during maintenance or emergencies',
      allUsers: false,
      managers: false,
      admins: true
    }
  ];

  const activeAlerts = [
    {
      name: 'High CPU Usage',
      threshold: '>85%',
      createdBy: 'Mike Chen',
      status: 'active'
    },
    {
      name: 'Memory Warning',
      threshold: '>75%',
      createdBy: 'Sarah Johnson',
      status: 'active'
    },
    {
      name: 'System Downtime',
      threshold: '>5 min',
      createdBy: 'Admin User',
      status: 'active'
    },
    {
      name: 'Low Disk Space',
      threshold: '<20%',
      createdBy: 'Alex Rodriguez',
      status: 'active'
    }
  ];

  return (
    <div className="p-6 space-y-6 bg-white min-h-screen">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Alert Configuration Permissions</h1>
          <p className="text-sm text-gray-600 mt-1">Control who can create, modify, and manage alert settings</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Alert Configuration Permissions */}
        <div className="lg:col-span-2 bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <div className="space-y-6">
            {permissions.map((permission, index) => (
              <div key={index} className="border-b border-gray-200 pb-6 last:border-b-0 last:pb-0">
                <div className="mb-4">
                  <h4 className="text-base font-medium text-gray-900">{permission.title}</h4>
                  <p className="text-sm text-gray-600 mt-1">{permission.description}</p>
                </div>
                
                <div className="flex items-center space-x-8">
                  <label className="flex items-center">
                    <input 
                      type="checkbox" 
                      defaultChecked={permission.allUsers}
                      className="mr-3 h-4 w-4 text-blue-600 bg-white border-gray-300 rounded focus:ring-blue-500"
                    />
                    <span className="text-sm text-gray-900">All Users</span>
                  </label>
                  <label className="flex items-center">
                    <input 
                      type="checkbox" 
                      defaultChecked={permission.managers}
                      className="mr-3 h-4 w-4 text-blue-600 bg-white border-gray-300 rounded focus:ring-blue-500"
                    />
                    <span className="text-sm text-gray-900">Managers</span>
                  </label>
                  <label className="flex items-center">
                    <input 
                      type="checkbox" 
                      defaultChecked={permission.admins}
                      className="mr-3 h-4 w-4 text-blue-600 bg-white border-gray-300 rounded focus:ring-blue-500"
                    />
                    <span className="text-sm text-gray-900">Admins</span>
                  </label>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-end space-x-3 mt-8 pt-6 border-t border-gray-200">
            <Button variant="outline" className="text-gray-700 border-gray-300 hover:bg-gray-900">
              Cancel
            </Button>
            <Button className="bg-gray-900 text-white hover:bg-gray-700">
              Save Changes
            </Button>
          </div>
        </div>

        {/* Active Alert Rules */}
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <div className="mb-6">
            <h3 className="text-lg font-semibold text-gray-900">Active Alert Rules</h3>
            <p className="text-sm text-gray-600 mt-1">Currently configured alerts</p>
          </div>

          <div className="space-y-4">
            {activeAlerts.map((alert, index) => (
              <div key={index} className="p-4 bg-gray-50 rounded-lg">
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center space-x-2">
                    <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                    <h4 className="text-sm font-medium text-gray-900">{alert.name}</h4>
                  </div>
                  <Button variant="ghost" size="sm" className="w-6 h-6 p-0">
                    <MoreHorizontal className="w-4 h-4" />
                  </Button>
                </div>
                <div className="text-xs text-gray-600 mb-2">
                  Threshold: {alert.threshold}
                </div>
                <div className="text-xs text-gray-600">
                  Created by: {alert.createdBy}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-6 pt-4 border-t border-gray-200">
            <Button variant="ghost" className="w-full text-gray-600 hover:text-gray-900 hover:bg-gray-50">
              <Plus className="w-4 h-4 mr-2" />
              View All Alerts
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AlertsConfiguration;