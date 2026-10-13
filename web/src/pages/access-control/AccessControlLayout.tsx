import React, { useState } from 'react';
import { LogOut } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import AccessControlSidebar from '../../components/layout/AccessControlSidebar';
import AccessControlDashboard from './AccessControlDashboard';
import VehicleAccessManagement from './VehicleAccessManagement';
import BadgeManagement from './BadgeManagement';
import LostAndFound from './LostAndFound';
import VipPassManagement from './VipPassManagement';
import VipLookup from './VipLookup';
import IncidentTagging from './IncidentTagging';
import AccessControlIncidentHistory from './AccessControlIncidentHistory';
import IncidentHistory from '../shared/IncidentHistory';
import EmergencyPush from '../shared/EmergencyPush';
import MyLeadership from '../monitoring-evaluation/MyLeadership';
import TeamChat from '../shared/TeamChat';
import NotificationsPage from '../shared/NotificationsPage';
import Settings from '../shared/Settings';
import AttendancePage from '../shared/AttendancePage';
import RoutineChecksPage from '../shared/RoutineChecksPage';
import OperationMapPage from '../shared/OperationMapPage';
import BlacklistReadOnly from '../shared/BlacklistReadOnly';
import NotificationBell from '../../components/notifications/NotificationBell';
import UnitSwitcher from '../../components/units/UnitSwitcher';
import RoleSwitcher from '../../components/layout/RoleSwitcher';

import { useLocation } from 'react-router-dom';

const AccessControlLayout: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const pageParam = searchParams.get('page');
  const [currentPage, setCurrentPage] = useState(pageParam || 'dashboard');
  const { logout, user } = useAuth();

  // Update current page when URL changes
  React.useEffect(() => {
    const newPage = searchParams.get('page') || 'dashboard';
    setCurrentPage(newPage);
  }, [location.search]);

  const renderCurrentPage = () => {
    switch (currentPage) {
      case 'dashboard':
        return <AccessControlDashboard />;
      case 'vehicle-access-management':
        return <VehicleAccessManagement />;
      case 'badge-management':
        return <BadgeManagement />;
      case 'lost-found':
        return <LostAndFound />;
      case 'vip-management':
        return <VipPassManagement />;
      case 'vip-lookup':
        return <VipLookup />;
      case 'incident-tagging':
        return <IncidentTagging />;
      case 'incident-history':
        return <IncidentHistory subtitle="Full Force Audit" />;
      case 'incident-logs':
        return <AccessControlIncidentHistory />;
      case 'emergency-push':
        return <EmergencyPush reach="your team, your team lead, your operation's Gideon, plus Admin, QRF and M&E" />;
      case 'my-leadership':
        return <MyLeadership />;
      case 'blacklist':
        return <BlacklistReadOnly />;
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
        return <AccessControlDashboard />;
    }
  };

  return (
    <div className="h-screen bg-gray-900 flex overflow-hidden">
      <AccessControlSidebar 
        isOpen={sidebarOpen} 
        onClose={() => setSidebarOpen(false)}
        currentPage={currentPage}
        onPageChange={setCurrentPage}
      />
      
      <div className="flex-1 flex flex-col h-full min-w-0">
        {/* Header */}
        <header className="bg-white border-b border-gray-200 px-4 sm:px-6 pb-4 pt-[calc(1rem+env(safe-area-inset-top))] flex items-center justify-between gap-2">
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

          <div className="flex items-center space-x-2 sm:space-x-4 min-w-0">
            <div className="hidden lg:flex items-center space-x-2 text-sm text-gray-600">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span>Last updated: Just now</span>
            </div>
            <div className="hidden lg:flex items-center space-x-2 text-sm">
              <div className="w-2 h-2 bg-green-500 rounded-full"></div>
              <span className="text-green-400">All Systems Operational</span>
            </div>
            <div className="flex items-center space-x-2">
              <div className="hidden sm:block">
                <UnitSwitcher />
              </div>
              <RoleSwitcher />
              <NotificationBell />
              <div className="flex items-center space-x-2 sm:space-x-3">
                <div className="hidden sm:block text-right">
                  <div className="text-sm font-medium text-gray-900">{user?.firstName} {user?.lastName}</div>
                  <div className="text-xs text-gray-600">Access Control</div>
                </div>
                <div className="w-8 h-8 bg-gray-300 rounded-full flex items-center justify-center flex-shrink-0">
                  <span className="text-sm font-medium text-gray-700">AC</span>
                </div>
                <button
                  data-tour="header.logout"
                  onClick={logout}
                  className="p-2 rounded-lg hover:bg-gray-100 text-gray-600 hover:text-gray-900 transition-colors flex-shrink-0"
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

export default AccessControlLayout;