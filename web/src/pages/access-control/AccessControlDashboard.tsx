import React, { useState, useEffect, useMemo } from 'react';
import { 
  Home, 
  Car, 
  CreditCard, 
  AlertTriangle, 
  Clock, 
  TrendingUp,
  TrendingDown,
  Activity,
  Search,
  ChevronDown,
  ParkingCircle
} from 'lucide-react';
import Button from '../../components/ui/Button';
import ShiftCheckInCard from '../shared/ShiftCheckInCard';
import { 
  accessControlApi, 
  trafficControlApi,
  parkingApi,
  ApiBadge,
  ApiVehicleRegistration,
  ApiLostPassRequest,
  ApiParkingRecord
} from '../../services/api';

const AccessControlDashboard: React.FC = () => {
  // Stats State
  const [stats, setStats] = useState([
    { title: 'Currently Parked', value: '0', change: 'Loading...', trend: 'neutral', icon: ParkingCircle },
    { title: 'Vehicles Authorized', value: '0', change: 'Loading...', trend: 'neutral', icon: Car },
    { title: 'Active Badges', value: '0', change: 'Loading...', trend: 'neutral', icon: CreditCard },
    { title: 'Pending Requests', value: '0', change: 'Loading...', trend: 'neutral', icon: AlertTriangle }
  ]);
  
  // Activity State
  const [allActivities, setAllActivities] = useState<any[]>([]);
  const [activitySearch, setActivitySearch] = useState('');
  const [visibleCount, setVisibleCount] = useState(4); // Start with 4 items
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchAccessControlData = async () => {
      try {
        setLoading(true);
        
        // Fetch real data from all relevant sub-systems
        // Using Promise.allSettled to prevent one failure from breaking the dashboard
        const results = await Promise.allSettled([
          parkingApi.getSummary(),                  // Index 0: Parking Stats
          accessControlApi.getAllBadges(),          // Index 1: Badges
          trafficControlApi.getAllVehicles(),       // Index 2: Vehicles
          accessControlApi.getAllLostPassRequests(),// Index 3: Requests
          parkingApi.getCurrentParking()            // Index 4: Recent Parking Logs
        ]);

        const getResultData = (index: number) => {
          if (results[index].status === 'fulfilled') {
            // @ts-ignore
            const res = results[index].value;
            return res.success ? res.data : null;
          }
          return null;
        };

        const parkingStatsData = getResultData(0);
        const badgesData = getResultData(1);
        const vehiclesData = getResultData(2);
        const requestsData = getResultData(3);
        const currentParkingData = getResultData(4);
        
        // --- 1. Process Stats ---
        
        // Currently Parked
        const parkedCount = parkingStatsData?.currently_parked || 0;
        const totalParkingRecords = parkingStatsData?.total_records || 0;

        // Active Badges
        const activeBadgesCount = Array.isArray(badgesData) 
          ? badgesData.filter((b: ApiBadge) => b.status === 'active').length 
          : 0;

        // Authorized Vehicles
        const authorizedVehiclesCount = Array.isArray(vehiclesData) 
          ? vehiclesData.length 
          : 0;

        // Pending Requests
        const pendingRequestsCount = Array.isArray(requestsData)
          ? requestsData.filter((r: ApiLostPassRequest) => r.status === 'Pending').length
          : 0;

        setStats([
          {
            title: 'Currently Parked',
            value: parkedCount.toString(),
            change: `${totalParkingRecords} Total Moves`,
            trend: 'neutral',
            icon: ParkingCircle
          },
          {
            title: 'Vehicles Authorized',
            value: authorizedVehiclesCount.toString(),
            change: 'Total Registry',
            trend: 'up',
            icon: Car
          },
          {
            title: 'Active Badges',
            value: activeBadgesCount.toString(),
            change: 'Active status',
            trend: 'up',
            icon: CreditCard
          },
          {
            title: 'Pending Requests',
            value: pendingRequestsCount.toString(),
            change: 'Needs Attention',
            trend: pendingRequestsCount > 0 ? 'down' : 'neutral',
            icon: AlertTriangle
          }
        ]);
        
        // --- 2. Process Recent Activity (Aggregate all) ---
        let activities: any[] = [];

        // Parking Events
        if (currentParkingData && Array.isArray(currentParkingData.data)) {
          activities = [
            ...activities,
            ...currentParkingData.data.map((record: ApiParkingRecord) => ({
              id: `park-${record.id}`,
              type: 'parking',
              title: `Vehicle ${record.status}`,
              subtitle: `Plate: ${record.plate_number} • Zone: ${record.sub_zone}`,
              timestamp: new Date(record.updated_at || record.time_in)
            }))
          ];
        }

        // New Vehicles
        if (Array.isArray(vehiclesData)) {
          activities = [
            ...activities,
            ...vehiclesData.map((vehicle: ApiVehicleRegistration) => ({
              id: `vehicle-${vehicle.id}`,
              type: 'vehicle',
              title: `New Vehicle Registered`,
              subtitle: `Plate: ${vehicle.plate_number} • ${vehicle.make}`,
              timestamp: new Date(vehicle.created_at)
            }))
          ];
        }

        // Lost Pass Requests
        if (Array.isArray(requestsData)) {
           activities = [
             ...activities,
             ...requestsData.map((req: ApiLostPassRequest) => ({
                id: `req-${req.id}`,
                type: 'alert',
                title: `Pass Request: ${req.status}`,
                subtitle: `${req.pass_type} #${req.pass_number}`,
                timestamp: new Date(req.reported_at)
             }))
           ];
        }

        // Sort by newest first
        activities.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
        setAllActivities(activities);
        
      } catch (error) {
        console.error('Error fetching dashboard data:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchAccessControlData();
  }, []);

  // --- Filtering & Pagination Logic ---
  const displayedActivities = useMemo(() => {
    const lowerSearch = activitySearch.toLowerCase();
    const filtered = allActivities.filter(item => 
      item.title.toLowerCase().includes(lowerSearch) ||
      item.subtitle.toLowerCase().includes(lowerSearch)
    );
    return filtered.slice(0, visibleCount);
  }, [allActivities, activitySearch, visibleCount]);

  const hasMoreActivities = displayedActivities.length < allActivities.filter(item => 
    item.title.toLowerCase().includes(activitySearch.toLowerCase()) ||
    item.subtitle.toLowerCase().includes(activitySearch.toLowerCase())
  ).length;

  const handleLoadMore = () => {
    setVisibleCount(prev => prev + 4);
  };

  const getActivityIcon = (type: string) => {
    switch (type) {
      case 'parking': return <ParkingCircle className="w-4 h-4 text-blue-400" />;
      case 'vehicle': return <Car className="w-4 h-4 text-green-400" />;
      case 'badge': return <CreditCard className="w-4 h-4 text-purple-400" />;
      case 'alert': return <AlertTriangle className="w-4 h-4 text-red-400" />;
      default: return <Activity className="w-4 h-4 text-gray-400" />;
    }
  };

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Access Control Dashboard</h1>
          <div className="mt-2">
            <h2 className="text-lg font-medium text-gray-900">System Overview</h2>
            <p className="text-sm text-gray-500">Real-time monitoring of all access control systems</p>
          </div>
        </div>
        <div className="flex items-center space-x-3">
          <div className="flex items-center space-x-2 text-sm text-gray-500">
            <Clock className="w-4 h-4" />
            <span>Last updated: Just now</span>
          </div>
          <div className="flex items-center space-x-2 text-sm text-green-600">
            <div className="w-2 h-2 bg-green-500 rounded-full"></div>
            <span>System Operational</span>
          </div>
        </div>
      </div>

      <ShiftCheckInCard />

      {loading && (
        <div className="flex items-center justify-center py-8">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-500"></div>
          <span className="ml-2 text-gray-400">Loading dashboard data...</span>
        </div>
      )}

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {stats.map((stat, index) => (
          <div key={index} className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <stat.icon className="w-6 h-6 text-gray-400" />
              <div className="flex items-center text-sm">
                {stat.trend === 'up' ? (
                  <TrendingUp className="w-4 h-4 text-green-600 mr-1" />
                ) : stat.trend === 'down' ? (
                  <TrendingDown className="w-4 h-4 text-red-600 mr-1" />
                ) : null}
                <span className={
                  stat.trend === 'up' ? 'text-green-600' : 
                  stat.trend === 'down' ? 'text-red-600' : 
                  'text-gray-600'
                }>
                  {stat.change}
                </span>
              </div>
            </div>
            <div className="text-2xl font-bold text-gray-900 mb-1">{stat.value}</div>
            <div className="text-sm text-gray-600">{stat.title}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1">
        {/* Recent Activity */}
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-6 gap-4">
            <h3 className="text-lg font-semibold text-gray-900">Recent Activity Feed</h3>
            
            {/* Search Activity */}
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-900" />
              <input 
                type="text" 
                placeholder="Search activities..." 
                value={activitySearch}
                onChange={(e) => setActivitySearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 text-gray-900 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="space-y-4">
            {displayedActivities.length > 0 ? (
              displayedActivities.map((activity) => (
                <div key={activity.id} className="flex items-start space-x-4 p-4 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors animate-fade-in">
                  <div className="w-10 h-10 bg-white rounded-full border border-gray-200 flex items-center justify-center flex-shrink-0 shadow-sm">
                    {getActivityIcon(activity.type)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-start">
                      <div className="text-sm font-medium text-gray-900">{activity.title}</div>
                      <div className="text-xs text-gray-500 whitespace-nowrap ml-2">
                        {activity.timestamp.toLocaleString()}
                      </div>
                    </div>
                    <div className="text-sm text-gray-600 mt-1">{activity.subtitle}</div>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-8 text-gray-500">
                <Activity className="w-12 h-12 mx-auto text-gray-300 mb-3" />
                <p>No activities found matching your search.</p>
              </div>
            )}
          </div>

          {/* View More Button */}
          {hasMoreActivities && (
            <div className="mt-6 text-center border-t border-gray-100 pt-4">
              <button 
                onClick={handleLoadMore}
                className="text-sm font-medium text-blue-600 hover:text-blue-800 flex items-center justify-center mx-auto transition-colors"
              >
                View More Activity <ChevronDown className="w-4 h-4 ml-1" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        
        <div
          onClick={() => window.location.href = '/access-control?page=parking-management'}
          className="bg-white rounded-lg border border-gray-200 p-6 hover:border-gray-300 transition-colors cursor-pointer shadow-sm group"
        >
          <div className="flex items-center space-x-3 mb-4">
            <div className="w-10 h-10 bg-blue-50 rounded-lg flex items-center justify-center group-hover:bg-blue-100 transition-colors">
              <ParkingCircle className="w-5 h-5 text-blue-600" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900">Parking Management</h3>
          </div>
          <p className="text-sm text-gray-600 mb-6">Manage parking zones, capacity, and live monitoring.</p>
          <Button className="w-full bg-gray-900 hover:bg-gray-800 text-white">
            Manage Parking
          </Button>
        </div>
        
        <div
          onClick={() => window.location.href = '/access-control?page=vehicle-access-management'}
          className="bg-white rounded-lg border border-gray-200 p-6 hover:border-gray-300 transition-colors cursor-pointer shadow-sm group"
        >
          <div className="flex items-center space-x-3 mb-4">
            <div className="w-10 h-10 bg-green-50 rounded-lg flex items-center justify-center group-hover:bg-green-100 transition-colors">
              <Car className="w-5 h-5 text-green-600" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900">Vehicle Access</h3>
          </div>
          <p className="text-sm text-gray-600 mb-6">Control registry and vehicle permissions.</p>
          <Button className="w-full bg-gray-900 hover:bg-gray-800 text-white">
            Manage Vehicles
          </Button>
        </div>
        
        <div 
          onClick={() => window.location.href = '/access-control?page=badge-management'}
          className="bg-white rounded-lg border border-gray-200 p-6 hover:border-gray-300 transition-colors cursor-pointer shadow-sm group"
        >
          <div className="flex items-center space-x-3 mb-4">
            <div className="w-10 h-10 bg-purple-50 rounded-lg flex items-center justify-center group-hover:bg-purple-100 transition-colors">
              <CreditCard className="w-5 h-5 text-purple-600" />
            </div>
            <h3 className="text-lg font-semibold text-gray-900">Badge Management</h3>
          </div>
          <p className="text-sm text-gray-600 mb-6">Issue, activate, and deactivate access badges.</p>
          <Button className="w-full bg-gray-900 hover:bg-gray-800 text-white">
            Manage Badges
          </Button>
        </div>
      </div>
    </div>
  );
};

export default AccessControlDashboard;