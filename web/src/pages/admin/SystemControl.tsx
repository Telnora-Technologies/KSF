import React, { useState } from 'react';
import {
  Settings,
  RefreshCw,
  Download,
  Database,
  Wifi,
  Shield,
  Cloud,
  HardDrive,
  BarChart3,
  Bug,
  Heart,
  Cpu,
  MemoryStick as Memory,
  // HardDrive as HardDisk, // Duplicate import removed
  Activity,
  Info,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Wrench,
  Trash2,
  Clock,
  X // Added X for potential close buttons
} from 'lucide-react';
import Button from '../../components/ui/Button';

const SystemControl: React.FC = () => {
  // State for the active page, default to 'General Settings'
  const [activePage, setActivePage] = useState<string>('General Settings');
  // States for toggles (remain the same)
  const [autoBackup, setAutoBackup] = useState(true);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [debugLogging, setDebugLogging] = useState(true);
  const [sslEncryption, setSslEncryption] = useState(true);

  // Mock data (remain the same)
  const stats = [
    {
      title: 'System Uptime',
      value: '99.8%',
      subtitle: '247 days, 12 hours',
      icon: Clock,
    },
    {
      title: 'CPU Usage',
      value: '34%',
      subtitle: '5% from average',
      trend: 'down',
      icon: Cpu,
    },
    {
      title: 'Memory Usage',
      value: '67%',
      subtitle: '12% from average',
      trend: 'up',
      icon: Memory,
    },
    {
      title: 'Active Services',
      value: '18/20',
      subtitle: '2 services down',
      icon: Activity,
    },
  ];

  const services = [
    { name: 'Authentication', status: 'Running', color: 'bg-green-500' },
    { name: 'Database', status: 'Running', color: 'bg-green-500' },
    { name: 'Email Service', status: 'Stopped', color: 'bg-red-500' },
    { name: 'File Storage', status: 'Running', color: 'bg-green-500' },
    { name: 'Backup Service', status: 'Error', color: 'bg-red-500' },
  ];

  const performance = [
    { name: 'CPU Load', value: 34, color: 'bg-blue-500' },
    { name: 'Memory', value: 67, color: 'bg-yellow-500' },
    { name: 'Disk Space', value: 45, color: 'bg-green-500' },
    { name: 'Network I/O', value: 23, color: 'bg-purple-500' },
  ];

  const recentEvents = [
    {
      type: 'info',
      title: 'System backup completed successfully',
      time: '2 minutes ago',
      icon: CheckCircle,
    },
    {
      type: 'warning',
      title: 'Email service restarted due to timeout',
      time: '15 minutes ago',
      icon: AlertTriangle,
    },
    {
      type: 'error',
      title: 'Database connection timeout detected',
      time: '32 minutes ago',
      icon: XCircle,
    },
    {
      type: 'info',
      title: 'Security scan completed - no threats found',
      time: '1 hour ago',
      icon: Shield,
    },
  ];

  // Sidebar items definition (removed 'active' property)
  const sidebarItems = [
    { title: 'General Settings', icon: Settings },
    { title: 'Database', icon: Database },
    { title: 'Network', icon: Wifi },
    { title: 'Security', icon: Shield },
    { title: 'Cloud Sync', icon: Cloud },
    { title: 'Backup', icon: HardDrive },
    { title: 'Performance', icon: BarChart3 },
    { title: 'Error Logs', icon: Bug },
    { title: 'Health Check', icon: Heart },
  ];

  const quickActions = [
    { name: 'Restart Services', description: 'Restart all system services', icon: RefreshCw },
    { name: 'Run Backup', description: 'Start manual backup process', icon: HardDrive },
    { name: 'Clear Cache', description: 'Clear system cache files', icon: Trash2 },
    { name: 'Maintenance', description: 'Enable maintenance mode', icon: Wrench },
  ];

  // Adjusted event icon colors for light theme visibility
  const getEventIcon = (type: string) => {
    switch (type) {
      case 'info': return <Info className="w-4 h-4 text-blue-600" />;
      case 'warning': return <AlertTriangle className="w-4 h-4 text-yellow-600" />;
      case 'error': return <XCircle className="w-4 h-4 text-red-600" />;
      default: return <Info className="w-4 h-4 text-gray-500" />;
    }
  };

   // --- Main Content Rendering Logic ---
   const renderMainContent = () => {
       const currentPageInfo = sidebarItems.find(item => item.title === activePage);
       const HeaderIcon = currentPageInfo?.icon || Settings;
       const headerTitle = currentPageInfo?.title || "System Control";

       switch (activePage) {
           case 'General Settings':
               return (
                   <>
                       {/* Header */}
                       <div className="flex items-center justify-between mb-6">
                         <div className="flex items-center space-x-3">
                           <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                             <HeaderIcon className="w-5 h-5 text-gray-900" />
                           </div>
                           <h1 className="text-2xl font-bold text-gray-900">{headerTitle}</h1>
                         </div>
                         <div className="flex items-center space-x-3">
                           <Button className="bg-gray-900 hover:bg-gray-800 text-white">
                             <RefreshCw className="w-4 h-4 mr-2" />
                             Restart Services
                           </Button>
                           <Button variant="outline" className="text-gray-700 border-gray-300 hover:bg-gray-900">
                             Export Config
                           </Button>
                         </div>
                       </div>

                       {/* Stats Grid */}
                       <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
                         {stats.map((stat, index) => (
                           <div key={index} className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
                             <div className="flex items-center justify-between mb-4">
                               <div className="text-sm text-gray-600">{stat.title}</div>
                               <stat.icon className="w-5 h-5 text-gray-600" />
                             </div>
                             <div className="text-2xl font-bold text-gray-900 mb-2">{stat.value}</div>
                             <div className="text-sm text-gray-600">{stat.subtitle}</div>
                           </div>
                         ))}
                       </div>

                       <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
                         {/* General Configuration */}
                         <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
                           <div className="flex items-center justify-between mb-6">
                             <h3 className="text-lg font-semibold text-gray-900">General Configuration</h3>
                             <Button size="sm" variant="ghost" className="text-gray-600 hover:bg-gray-100">
                               <Settings className="w-4 h-4" />
                             </Button>
                           </div>

                           <div className="space-y-4">
                              {/* Toggle Buttons */}
                              <div className="flex items-center justify-between">
                                <div>
                                <div className="text-sm font-medium text-gray-900">Auto Backup</div>
                                <div className="text-xs text-gray-600">Automatic system backup</div>
                                </div>
                                <button
                                onClick={() => setAutoBackup(!autoBackup)}
                                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                                    autoBackup ? 'bg-green-600' : 'bg-gray-300'
                                }`}
                                >
                                <span
                                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                    autoBackup ? 'translate-x-6' : 'translate-x-1'
                                    }`}
                                />
                                </button>
                              </div>
                                <div className="flex items-center justify-between">
                                    <div>
                                    <div className="text-sm font-medium text-gray-900">Maintenance Mode</div>
                                    <div className="text-xs text-gray-600">System maintenance mode</div>
                                    </div>
                                    <button
                                    onClick={() => setMaintenanceMode(!maintenanceMode)}
                                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                                        maintenanceMode ? 'bg-yellow-500' : 'bg-gray-300' // Adjusted yellow
                                    }`}
                                    >
                                    <span
                                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                        maintenanceMode ? 'translate-x-6' : 'translate-x-1'
                                        }`}
                                    />
                                    </button>
                                </div>
                                 <div className="flex items-center justify-between">
                                    <div>
                                    <div className="text-sm font-medium text-gray-900">Debug Logging</div>
                                    <div className="text-xs text-gray-600">Enable debug logs</div>
                                    </div>
                                    <button
                                    onClick={() => setDebugLogging(!debugLogging)}
                                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                                        debugLogging ? 'bg-blue-600' : 'bg-gray-300'
                                    }`}
                                    >
                                    <span
                                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                        debugLogging ? 'translate-x-6' : 'translate-x-1'
                                        }`}
                                    />
                                    </button>
                                </div>
                                <div className="flex items-center justify-between">
                                    <div>
                                    <div className="text-sm font-medium text-gray-900">SSL Encryption</div>
                                    <div className="text-xs text-gray-600">Enable SSL encryption</div>
                                    </div>
                                    <button
                                    onClick={() => setSslEncryption(!sslEncryption)}
                                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                                        sslEncryption ? 'bg-green-600' : 'bg-gray-300'
                                    }`}
                                    >
                                    <span
                                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                        sslEncryption ? 'translate-x-6' : 'translate-x-1'
                                        }`}
                                    />
                                    </button>
                                </div>
                           </div>
                         </div>

                         {/* Service Status */}
                         <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
                           <h3 className="text-lg font-semibold text-gray-900 mb-6">Service Status</h3>

                           <div className="space-y-4">
                             {services.map((service, index) => (
                               <div key={index} className="flex items-center justify-between">
                                 <div className="flex items-center space-x-3">
                                   <div className={`w-2 h-2 ${service.color} rounded-full`}></div>
                                   <span className="text-sm text-gray-700">{service.name}</span>
                                 </div>
                                  {/* More descriptive status badges */}
                                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                                    service.status === 'Running' ? 'bg-green-100 text-green-800' :
                                    service.status === 'Stopped' ? 'bg-gray-100 text-gray-800' :
                                    service.status === 'Error' ? 'bg-red-100 text-red-800' :
                                    'bg-yellow-100 text-yellow-800' // Default/Warning
                                  }`}>
                                    {service.status}
                                  </span>
                               </div>
                             ))}
                           </div>
                         </div>

                         {/* Performance */}
                         <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
                           <h3 className="text-lg font-semibold text-gray-900 mb-6">Performance</h3>

                           <div className="space-y-4">
                             {performance.map((item, index) => (
                               <div key={index} className="space-y-2">
                                 <div className="flex items-center justify-between">
                                   <span className="text-sm text-gray-700">{item.name}</span>
                                   <span className="text-sm font-medium text-gray-900">{item.value}%</span>
                                 </div>
                                 <div className="w-full bg-gray-200 rounded-full h-2">
                                   <div
                                     className={`${item.color} h-2 rounded-full transition-all duration-300`}
                                     style={{ width: `${item.value}%` }}
                                   ></div>
                                 </div>
                               </div>
                             ))}
                           </div>
                         </div>
                       </div>

                       <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                         {/* Quick Actions */}
                         <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
                           <h3 className="text-lg font-semibold text-gray-900 mb-6">Quick Actions</h3>

                           <div className="grid grid-cols-2 gap-4">
                             {quickActions.map((action, index) => (
                               <Button
                                 key={index}
                                  // Adjusted styles for light theme
                                 className="h-auto p-4 flex flex-col items-center space-y-2 bg-gray-50 hover:bg-gray-100 text-gray-700 border border-gray-200 rounded-lg"
                               >
                                 <action.icon className="w-6 h-6 text-gray-600" />
                                 <div className="text-center">
                                   <div className="text-sm font-medium text-gray-900">{action.name}</div>
                                   <div className="text-xs text-gray-500">{action.description}</div>
                                 </div>
                               </Button>
                             ))}
                           </div>
                         </div>

                         {/* Recent System Events */}
                         <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
                           <div className="flex items-center justify-between mb-6">
                             <h3 className="text-lg font-semibold text-gray-900">Recent System Events</h3>
                             <Button variant="ghost" size="sm" className="text-gray-600 hover:text-gray-900 hover:bg-gray-100">
                               View All
                             </Button>
                           </div>

                           <div className="space-y-4">
                             {recentEvents.map((event, index) => (
                               <div key={index} className="flex items-start space-x-3">
                                 <div className="flex-shrink-0 mt-0.5">
                                   {getEventIcon(event.type)}
                                 </div>
                                 <div className="flex-1 min-w-0">
                                   <div className="text-sm text-gray-800">{event.title}</div> {/* Slightly darker text */}
                                   <div className="text-xs text-gray-500 mt-1">{event.time}</div>
                                 </div>
                               </div>
                             ))}
                           </div>
                         </div>
                       </div>
                   </>
               );
           default:
                return (
                     <div className="relative h-full flex flex-col">
                         {/* Header for the specific view */}
                         <div className="flex items-center justify-between mb-6 flex-shrink-0">
                             <div className="flex items-center space-x-3">
                                 <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                                     <HeaderIcon className="w-5 h-5 text-gray-900" />
                                 </div>
                                 <h1 className="text-2xl font-bold text-gray-900">{headerTitle}</h1>
                             </div>
                              {/* Optional: Add relevant buttons */}
                              <Button variant="outline" className="text-gray-700 border-gray-300 hover:bg-gray-900">
                                  <Settings className="w-4 h-4 mr-2" />
                                  Configure {headerTitle}
                              </Button>
                         </div>
                         {/* Centered "Coming Soon" message */}
                         <div className="flex-grow flex items-center justify-center">
                             <h2 className="text-xl font-semibold text-gray-500">
                                 {activePage} - Coming Soon...
                             </h2>
                         </div>
                     </div>
                );
       }
   };


  return (
    // Parent background is light gray (bg-gray-50) from AdminLayout, container is flex
    <div className="flex h-full overflow-hidden">
      {/* Sidebar */}
      <div className="w-64 bg-white border-r border-gray-200 p-4 flex-shrink-0 overflow-y-auto">
        {/* Configuration Section */}
        <div className="mb-6">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-3">CONFIGURATION</div>
          <div className="space-y-1">
            {sidebarItems.slice(0, 3).map((item, index) => (
              <button
                key={index}
                onClick={() => setActivePage(item.title)}
                className={`w-full flex items-center space-x-3 px-3 py-2 rounded-lg text-left transition-colors ${
                  activePage === item.title
                    ? 'bg-gray-100 text-gray-900 font-medium'
                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                }`}
              >
                <item.icon className="w-4 h-4" />
                <span className="text-sm">{item.title}</span>
              </button>
            ))}
          </div>
        </div>
        {/* Services Section */}
        <div className="mb-6">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-3">SERVICES</div>
          <div className="space-y-1">
            {sidebarItems.slice(3, 6).map((item, index) => (
              <button
                key={index}
                onClick={() => setActivePage(item.title)}
                className={`w-full flex items-center space-x-3 px-3 py-2 rounded-lg text-left transition-colors ${
                  activePage === item.title
                    ? 'bg-gray-100 text-gray-900 font-medium'
                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                }`}
              >
                <item.icon className="w-4 h-4" />
                <span className="text-sm">{item.title}</span>
              </button>
            ))}
          </div>
        </div>
        {/* Monitoring Section */}
        <div>
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-3">MONITORING</div>
          <div className="space-y-1">
            {sidebarItems.slice(6).map((item, index) => (
              <button
                key={index}
                onClick={() => setActivePage(item.title)}
                className={`w-full flex items-center space-x-3 px-3 py-2 rounded-lg text-left transition-colors ${
                  activePage === item.title
                    ? 'bg-gray-100 text-gray-900 font-medium'
                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                }`}
              >
                <item.icon className="w-4 h-4" />
                <span className="text-sm">{item.title}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Content Area */}
       <div className="flex-1 p-6 bg-gray-50 overflow-y-auto"> {/* Light gray background */}
         {renderMainContent()}
       </div>
    </div>
  );
};

export default SystemControl;