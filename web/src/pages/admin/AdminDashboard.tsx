import React, { useState, useEffect } from 'react';
import { 
  Users, 
  GraduationCap, 
  Activity, 
  AlertTriangle,
  ArrowRight,
  Settings,
  TrendingUp,
  TrendingDown,
  FileBarChart,
  Shield,
  Package
} from 'lucide-react';
import Button from '../../components/ui/Button';
import { adminApi, operationsApi, unitsApi, incidentApi } from '../../services/api';
import { exportToCsv } from '../../utils/exportCsv';

const AdminDashboard: React.FC = () => {
  const [stats, setStats] = useState([
    { title: 'Total Users', value: '0', change: 'Loading...', trend: 'up', icon: Users, color: 'text-blue-400' },
    { title: 'Total Operations', value: '0', change: 'Loading...', trend: 'up', icon: Shield, color: 'text-green-400' },
    { title: 'Total Units', value: '0', change: 'Loading...', trend: 'up', icon: Users, color: 'text-yellow-400' },
    { title: 'Training Materials', value: '0', change: 'Loading...', trend: 'up', icon: GraduationCap, color: 'text-purple-400' },
    { title: 'Total Incidents', value: '0', change: 'Loading...', trend: 'down', icon: AlertTriangle, color: 'text-red-400' }
  ]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        setLoading(true);
        
        // Fetch all necessary data in parallel
        const [
            usersResponse, 
            operationsResponse, 
            unitsResponse,
            trainingResponse,
            incidentsResponse
        ] = await Promise.all([
          adminApi.getAllUsers(),
          operationsApi.getAllOperations(),
          unitsApi.getAllUnits(),
          adminApi.getAdminTrainingMaterials(),
          incidentApi.getIncidents()
        ]);

        // Safely extract counts
        const totalUsers = (usersResponse as any)?.success && Array.isArray((usersResponse as any).data) ? (usersResponse as any).data.length : 0;
        const totalOperations = (operationsResponse as any)?.success && Array.isArray((operationsResponse as any).data) ? (operationsResponse as any).data.length : 0;
        const totalUnits = (unitsResponse as any)?.success && Array.isArray((unitsResponse as any).data) ? (unitsResponse as any).data.length : 0;
        const totalTraining = (trainingResponse as any)?.success && Array.isArray((trainingResponse as any).data) ? (trainingResponse as any).data.length : 0;
        const totalIncidents = (incidentsResponse as any)?.success && Array.isArray((incidentsResponse as any).data) ? (incidentsResponse as any).data.length : 0;
        
        setStats([
          {
            title: 'Total Users',
            value: totalUsers.toLocaleString(),
            change: 'Active personnel',
            trend: 'up',
            icon: Users,
            color: 'text-blue-400'
          },
          {
            title: 'Total Operations',
            value: totalOperations.toLocaleString(),
            change: 'Missions logged',
            trend: 'up',
            icon: Shield,
            color: 'text-green-400'
          },
          {
            title: 'Total Units',
            value: totalUnits.toLocaleString(),
            change: 'Operational units',
            trend: 'up',
            icon: Users,
            color: 'text-yellow-400'
          },
          {
            title: 'Training Materials',
            value: totalTraining.toLocaleString(),
            change: 'Resources available',
            trend: 'up',
            icon: GraduationCap,
            color: 'text-purple-400'
          },
          {
            title: 'Total Incidents',
            value: totalIncidents.toLocaleString(),
            change: 'Reports logged',
            trend: totalIncidents > 0 ? 'down' : 'neutral',
            icon: AlertTriangle,
            color: 'text-red-400'
          }
        ]);

      } catch (error) {
        console.error('Error fetching dashboard data:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchDashboardData();
  }, []);

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-primary-600 rounded-lg flex items-center justify-center">
            <Settings className="w-5 h-5 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Admin Dashboard</h1>
        </div>
        <div className="flex items-center space-x-3 relative">
          <Button
            variant="outline"
            className="text-gray-900 border-gray-600"
            onClick={() => exportToCsv('dashboard-summary', stats.map(s => ({ metric: s.title, value: s.value, note: s.change })))}
          >
            Export Data
          </Button>
        </div>
      </div>

      {loading && (
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-500"></div>
          <span className="ml-2 text-gray-400">Loading dashboard data...</span>
        </div>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6">
        {stats.map((stat, index) => (
          <div key={index} className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div className="text-sm text-gray-600">{stat.title}</div>
              <stat.icon className={`w-5 h-5 ${stat.color}`} />
            </div>
            <div className="text-2xl font-bold text-gray-900 mb-2">{stat.value}</div>
            <div className="flex items-center text-sm">
              {stat.trend === 'up' ? (
                <TrendingUp className="w-4 h-4 text-green-600 mr-1" />
              ) : stat.trend === 'down' ? (
                <TrendingDown className="w-4 h-4 text-red-600 mr-1" />
              ) : null }
              <span className={stat.trend === 'up' ? 'text-green-600' : stat.trend === 'down' ? 'text-red-600' : 'text-gray-500'}>
                {stat.change}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Quick Actions Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div 
          onClick={() => window.location.href = '/admin?page=training-center'}
          className="bg-white rounded-lg border border-gray-200 p-6 hover:border-gray-300 transition-colors cursor-pointer shadow-sm"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="w-10 h-10 bg-gray-100 rounded-lg flex items-center justify-center">
              <GraduationCap className="w-5 h-5 text-gray-900" />
            </div>
            <ArrowRight className="w-5 h-5 text-gray-600" />
          </div>
          <h3 className="text-lg font-semibold text-gray-900 mb-2">Training Center</h3>
          <p className="text-sm text-gray-600 mb-4">Manage training programs, sessions, and certifications</p>
          <div className="text-sm text-gray-700">Manage Resources</div>
        </div>
        
        <div 
          onClick={() => window.location.href = '/admin?page=reports'}
          className="bg-white rounded-lg border border-gray-200 p-6 hover:border-gray-300 transition-colors cursor-pointer shadow-sm"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="w-10 h-10 bg-gray-100 rounded-lg flex items-center justify-center">
              <FileBarChart className="w-5 h-5 text-gray-900" />
            </div>
            <ArrowRight className="w-5 h-5 text-gray-600" />
          </div>
          <h3 className="text-lg font-semibold text-gray-900 mb-2">Blacklist & Reports</h3>
          <p className="text-sm text-gray-600 mb-4">Generate and view detailed analytics and reports</p>
          <div className="text-sm text-gray-700">View Analytics</div>
        </div>
        
        {/* Replaced System Control with Unit Management */}
        <div 
          onClick={() => window.location.href = '/admin?page=unit-management'}
          className="bg-white rounded-lg border border-gray-200 p-6 hover:border-gray-300 transition-colors cursor-pointer shadow-sm"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="w-10 h-10 bg-gray-100 rounded-lg flex items-center justify-center">
              <Package className="w-5 h-5 text-gray-900" />
            </div>
            <ArrowRight className="w-5 h-5 text-gray-600" />
          </div>
          <h3 className="text-lg font-semibold text-gray-900 mb-2">Unit Management</h3>
          <p className="text-sm text-gray-600 mb-4">Manage organizational units and sub-units</p>
          <div className="text-sm text-gray-700">Configure Structure</div>
        </div>
        
        <div 
          onClick={() => window.location.href = '/admin?page=user-management'}
          className="bg-white rounded-lg border border-gray-200 p-6 hover:border-gray-300 transition-colors cursor-pointer shadow-sm"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="w-10 h-10 bg-gray-100 rounded-lg flex items-center justify-center">
              <Users className="w-5 h-5 text-gray-900" />
            </div>
            <ArrowRight className="w-5 h-5 text-gray-600" />
          </div>
          <h3 className="text-lg font-semibold text-gray-900 mb-2">User Management</h3>
          <p className="text-sm text-gray-600 mb-4">Add, edit, and manage user accounts and permissions</p>
          <div className="text-sm text-gray-700">Manage Access</div>
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;