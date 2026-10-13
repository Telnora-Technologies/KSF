import React, { useState } from 'react';
import { LogOut, Menu, Bell, User } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import TransportSidebar from '../../components/layout/TransportSidebar';
import TransportDashboard from './TransportDashboard';
import ProgramsManagement from './ProgramsManagement';
import RoutesManagement from './RoutesManagement';
import FleetManagement from './FleetManagement';
import VehicleAssignments from './VehicleAssignments';
import AlertsManagement from './AlertsManagement';
import OperationsLog from './OperationsLog';
import TransportMyTeam from './TransportMyTeam';
import CentralMap from '../admin/CentralMap';
import EmergencyPush from '../shared/EmergencyPush';
import TeamChat from '../shared/TeamChat';
import NotificationsPage from '../shared/NotificationsPage';
import Settings from '../shared/Settings';
import BlacklistReadOnly from '../shared/BlacklistReadOnly';
import NotificationBell from '../../components/notifications/NotificationBell';
import UnitSwitcher from '../../components/units/UnitSwitcher';
import RoleSwitcher from '../../components/layout/RoleSwitcher';

import { useLocation } from 'react-router-dom';

const TransportLayout: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const { logout, user } = useAuth();

  const [currentPage, setCurrentPage] = useState(() => {
    const searchParams = new URLSearchParams(location.search);
    return searchParams.get('page') || 'dashboard';
  });

  React.useEffect(() => {
    const searchParams = new URLSearchParams(location.search);
    const newPage = searchParams.get('page') || 'dashboard';
    setCurrentPage(newPage);
  }, [location.search]);

  const renderCurrentPage = () => {
    switch (currentPage) {
      case 'dashboard':
        return <TransportDashboard />;
      case 'programs':
        return <ProgramsManagement />;
      case 'routes':
        return <RoutesManagement />;
      case 'fleet':
        return <FleetManagement />;
      case 'assignments':
        return <VehicleAssignments isLead={user?.selectedRole !== 'transport_dispatcher'} />;
      case 'alerts':
        return <AlertsManagement />;
      case 'myteam':
        return <TransportMyTeam />;
      case 'operations':
        return <OperationsLog />;
      case 'central-map':
        return <CentralMap />;
      case 'emergency-push':
        return <EmergencyPush reach="your team, your team lead, your operation's Gideon, plus Admin, QRF and M&E" />;
      case 'blacklist':
        return <BlacklistReadOnly />;
      case 'chat':
        return <TeamChat />;
      case 'notifications':
        return <NotificationsPage />;
      case 'settings':
        return <Settings />;
      default:
        return <TransportDashboard />;
    }
  };

  return (
    <div className="h-screen bg-gray-900 flex overflow-hidden">
      <TransportSidebar 
        isOpen={sidebarOpen} 
        onClose={() => setSidebarOpen(false)}
        currentPage={currentPage}
        onPageChange={setCurrentPage}
        userRole={user?.selectedRole === 'transport_dispatcher' ? 'transport_dispatcher' : 'transport_lead'}
      />
      
      <div className="flex-1 flex flex-col h-full min-w-0">
        {/* Header */}
        <header className="bg-white border-b border-gray-200 px-4 sm:px-6 pb-4 pt-[calc(1rem+env(safe-area-inset-top))] flex items-center justify-between gap-2">
          <div className="flex items-center space-x-4 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-3 -m-1 rounded-lg hover:bg-gray-100 text-gray-600 flex-shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center space-x-2 min-w-0">
              <div className="w-8 h-8 bg-primary-500 rounded-lg flex items-center justify-center flex-shrink-0">
                <span className="text-white font-bold text-sm">KSF</span>
              </div>
              <h1 className="text-xl font-semibold text-gray-800 hidden sm:block truncate">Transport Management</h1>
            </div>
          </div>

          <div className="flex items-center space-x-2 sm:space-x-4">
            <div className="hidden md:flex items-center space-x-2 text-sm text-gray-600">
              <Bell className="w-4 h-4" />
              <span>Real-time Updates</span>
            </div>
            <div className="hidden sm:block">
              <UnitSwitcher />
            </div>
            <RoleSwitcher />
            <NotificationBell />
            <div className="hidden lg:flex items-center space-x-2 text-sm">
              <div className="w-2 h-2 bg-green-500 rounded-full"></div>
              <span className="text-green-400">All Systems Operational</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="w-8 h-8 bg-gray-200 rounded-full flex items-center justify-center flex-shrink-0">
                <User className="w-4 h-4 text-gray-600" />
              </div>
              <span className="text-sm font-medium text-gray-700 hidden md:block">
                {user?.firstName || user?.username || 'User'}
              </span>
            </div>
            <button
              data-tour="header.logout"
              onClick={() => logout()}
              className="p-2 rounded-lg hover:bg-gray-100 text-gray-600 flex-shrink-0"
              title="Logout"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 overflow-auto bg-gray-100 p-6">
          {renderCurrentPage()}
        </main>
      </div>

      {/* AI Chat Widget */}
    </div>
  );
};

export default TransportLayout;
