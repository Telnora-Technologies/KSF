import React, { useState } from 'react';
import { LogOut } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import GideonSidebar from '../../components/layout/GideonSidebar';
import GideonDashboard from './GideonDashboard';
import GideonMap from './GideonMap';
import GideonIncidents from './GideonIncidents';
import GideonBroadcast from './GideonBroadcast';
import Schedules from '../admin/Schedules';
import GideonOperationReport from './GideonOperationReport';
import VipPassManagement from '../access-control/VipPassManagement';
import GideonBlacklist from './GideonBlacklist';
import GideonEscalations from './GideonEscalations';
import CentralMap from '../admin/CentralMap';
import Alerts from '../admin/Alerts';
import EmergencyPush from '../shared/EmergencyPush';
import TeamChat from '../shared/TeamChat';
import NotificationsPage from '../shared/NotificationsPage';
import Settings from '../shared/Settings';
import AttendancePage from '../shared/AttendancePage';
import RoutineChecksPage from '../shared/RoutineChecksPage';
import OperationMapPage from '../shared/OperationMapPage';
import NotificationBell from '../../components/notifications/NotificationBell';
import RoleSwitcher from '../../components/layout/RoleSwitcher';

const GideonLayout: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const pageParam = searchParams.get('page');
  const [currentPage, setCurrentPage] = useState(pageParam || 'dashboard');
  const { logout, user } = useAuth();

  React.useEffect(() => {
    const newPage = searchParams.get('page') || 'dashboard';
    setCurrentPage(newPage);
  }, [location.search]);

  const renderCurrentPage = () => {
    switch (currentPage) {
      case 'dashboard':
        return <GideonDashboard />;
      case 'map':
        return <GideonMap />;
      case 'incidents':
        return <GideonIncidents />;
      case 'broadcast':
        return <GideonBroadcast />;
      case 'shifts':
        return <Schedules readOnly />;
      case 'operation-report':
        return <GideonOperationReport />;
      case 'badge-pass':
        return <VipPassManagement readOnly />;
      case 'blacklist':
        return <GideonBlacklist />;
      case 'escalations':
        return <GideonEscalations />;
      case 'central-map':
        return <CentralMap />;
      case 'alerts':
        return <Alerts />;
      case 'emergency-push':
        return <EmergencyPush reach="the people on your operation, plus Admin, QRF and M&E" />;
      case 'chat':
        return <TeamChat />;
      case 'notifications':
        return <NotificationsPage />;
      case 'operation-map':
        return <OperationMapPage />;
      case 'routine-checks':
        return <RoutineChecksPage />;
      case 'attendance':
        return <AttendancePage />;
      case 'settings':
        return <Settings />;
      default:
        return <GideonDashboard />;
    }
  };

  return (
    <div className="h-screen bg-gray-900 flex overflow-hidden">
      <GideonSidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        currentPage={currentPage}
        onPageChange={setCurrentPage}
      />

      <div className="flex-1 flex flex-col h-full min-w-0">
        <header className="bg-white border-b border-gray-200 px-6 pb-4 pt-[calc(1rem+env(safe-area-inset-top))] flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-3 -m-1 rounded-lg hover:bg-gray-100 text-gray-600"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
          </div>

          <div className="flex items-center space-x-4">
            <div className="flex items-center space-x-2 text-sm">
              <div className="w-2 h-2 bg-green-500 rounded-full"></div>
              <span className="text-green-400">Command Link Active</span>
            </div>
            <div className="flex items-center space-x-2">
              <RoleSwitcher />
              <NotificationBell />
              <div className="flex items-center space-x-3">
                <div className="text-right">
                  <div className="text-sm font-medium text-gray-900">{user?.firstName} {user?.lastName}</div>
                  <div className="text-xs text-gray-600">Gideon</div>
                </div>
                <div className="w-8 h-8 bg-gray-300 rounded-full flex items-center justify-center">
                  <span className="text-sm font-medium text-gray-700">GD</span>
                </div>
                <button
                  data-tour="header.logout"
                  onClick={logout}
                  className="p-2 rounded-lg hover:bg-gray-100 text-gray-600 hover:text-gray-900 transition-colors"
                  title="Logout"
                >
                  <LogOut className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 bg-white overflow-y-auto">
          {renderCurrentPage()}
        </main>
      </div>
    </div>
  );
};

export default GideonLayout;
