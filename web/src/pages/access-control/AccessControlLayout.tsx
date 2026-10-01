import React, { useState } from 'react';
import { LogOut } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import AccessControlSidebar from '../../components/layout/AccessControlSidebar';
import AccessControlDashboard from './AccessControlDashboard';
import EntryManagement from './EntryManagement';
import VehicleAccessManagement from './VehicleAccessManagement';
import BadgeManagement from './BadgeManagement';
import LostAndFound from './LostAndFound';
import AnalyticsAccess from './AnalyticsAccess';
import VipPassManagement from './VipPassManagement';
import ParkingManagement from './ParkingManagement';
import TeamChat from '../shared/TeamChat';
import NotificationsPage from '../shared/NotificationsPage';
import AIChatWidget from '../../components/AIChatWidget';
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
      case 'entry-management':
        return <EntryManagement />;
      case 'parking-management':
        return <ParkingManagement />;
      case 'vehicle-access-management':
        return <VehicleAccessManagement />;
      case 'badge-management':
        return <BadgeManagement />;
      case 'lost-found':
        return <LostAndFound />;
      case 'analytics':
        return <AnalyticsAccess />;
      case 'vip-management':
        return <VipPassManagement />;
      case 'chat':
        return <TeamChat />;
      case 'notifications':
        return <NotificationsPage />;
      case 'settings':
        return (
          <div className="p-6 flex items-center justify-center h-full">
            <div className="text-center">
              <h1 className="text-2xl font-bold text-white mb-4">Settings</h1>
              <p className="text-gray-400">Coming soon...</p>
            </div>
          </div>
        );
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
      
      <div className="flex-1 flex flex-col h-full">
        {/* Header */}
        <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg hover:bg-gray-100 text-gray-600"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
          </div>
          
          <div className="flex items-center space-x-4">
            <div className="flex items-center space-x-2 text-sm text-gray-600">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span>Last updated: Just now</span>
            </div>
            <div className="flex items-center space-x-2 text-sm">
              <div className="w-2 h-2 bg-green-500 rounded-full"></div>
              <span className="text-green-400">All Systems Operational</span>
            </div>
            <div className="flex items-center space-x-2">
              <UnitSwitcher />
              <RoleSwitcher />
              <NotificationBell />
              <div className="flex items-center space-x-3">
                <div className="text-right">
                  <div className="text-sm font-medium text-gray-900">{user?.firstName} {user?.lastName}</div>
                  <div className="text-xs text-gray-600">Access Control</div>
                </div>
                <div className="w-8 h-8 bg-gray-300 rounded-full flex items-center justify-center">
                  <span className="text-sm font-medium text-gray-700">AC</span>
                </div>
                <button 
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
          <AIChatWidget />
        </main>
      </div>
    </div>
  );
};

export default AccessControlLayout;