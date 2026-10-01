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
import ShiftsManagement from './ShiftsManagement';
import OperationsLog from './OperationsLog';
import TransportMyTeam from './TransportMyTeam';
import TeamChat from '../shared/TeamChat';
import NotificationsPage from '../shared/NotificationsPage';
import Settings from '../shared/Settings';
import AIChatWidget from '../../components/AIChatWidget';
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
        return <VehicleAssignments />;
      case 'alerts':
        return <AlertsManagement />;
      case 'shifts':
        return <ShiftsManagement />;
      case 'myteam':
        return <TransportMyTeam />;
      case 'operations':
        return <OperationsLog />;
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
      
      <div className="flex-1 flex flex-col h-full">
        {/* Header */}
        <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg hover:bg-gray-100 text-gray-600"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center space-x-2">
              <div className="w-8 h-8 bg-primary-500 rounded-lg flex items-center justify-center">
                <span className="text-white font-bold text-sm">KSF</span>
              </div>
              <h1 className="text-xl font-semibold text-gray-800">Transport Management</h1>
            </div>
          </div>
          
          <div className="flex items-center space-x-4">
            <div className="hidden md:flex items-center space-x-2 text-sm text-gray-600">
              <Bell className="w-4 h-4" />
              <span>Real-time Updates</span>
            </div>
            <UnitSwitcher />
            <RoleSwitcher />
            <NotificationBell />
            <div className="flex items-center space-x-2 text-sm">
              <div className="w-2 h-2 bg-green-500 rounded-full"></div>
              <span className="text-green-400">All Systems Operational</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="w-8 h-8 bg-gray-200 rounded-full flex items-center justify-center">
                <User className="w-4 h-4 text-gray-600" />
              </div>
              <span className="text-sm font-medium text-gray-700 hidden md:block">
                {user?.firstName || user?.username || 'User'}
              </span>
            </div>
            <button
              onClick={() => logout()}
              className="p-2 rounded-lg hover:bg-gray-100 text-gray-600"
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
      <AIChatWidget />
    </div>
  );
};

export default TransportLayout;
