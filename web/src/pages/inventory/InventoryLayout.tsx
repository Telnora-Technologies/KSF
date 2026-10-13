import React, { useState } from 'react';
import { LogOut } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import InventorySidebar from '../../components/layout/InventorySidebar';
import InventoryDashboard from './InventoryDashboard';
import InventoryItems from './InventoryItems';
import InventoryPeople from './InventoryPeople';
import InventoryRequests from './InventoryRequests';
import InventoryReports from './InventoryReports';
import TeamChat from '../shared/TeamChat';
import NotificationsPage from '../shared/NotificationsPage';
import Settings from '../shared/Settings';
import NotificationBell from '../../components/notifications/NotificationBell';
import RoleSwitcher from '../../components/layout/RoleSwitcher';

// The Guardian's workspace (role "inventory"): same shape as the other roles' layouts.
const InventoryLayout: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  const [currentPage, setCurrentPage] = useState(searchParams.get('page') || 'dashboard');
  const { logout, user } = useAuth();

  React.useEffect(() => {
    setCurrentPage(new URLSearchParams(location.search).get('page') || 'dashboard');
  }, [location.search]);

  const renderCurrentPage = () => {
    switch (currentPage) {
      case 'items':
        return <InventoryItems />;
      case 'people':
        return <InventoryPeople />;
      case 'requests':
        return <InventoryRequests />;
      case 'reports':
        return <InventoryReports />;
      case 'chat':
        return <TeamChat />;
      case 'notifications':
        return <NotificationsPage />;
      case 'settings':
        return <Settings />;
      default:
        return <InventoryDashboard />;
    }
  };

  return (
    <div className="h-screen bg-gray-900 flex overflow-hidden">
      <InventorySidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} currentPage={currentPage} onPageChange={setCurrentPage} />

      <div className="flex-1 flex flex-col h-full min-w-0">
        <header className="bg-white border-b border-gray-200 px-4 sm:px-6 pb-4 pt-[calc(1rem+env(safe-area-inset-top))] flex items-center justify-between gap-2">
          <div className="flex items-center space-x-4">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-3 -m-1 rounded-lg hover:bg-gray-100 text-gray-600" aria-label="Open the menu">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
          </div>
          <div className="flex items-center space-x-2 sm:space-x-4 min-w-0">
            <RoleSwitcher />
            <NotificationBell />
            <div className="flex items-center space-x-2 sm:space-x-3">
              <div className="hidden sm:block text-right">
                <div className="text-sm font-medium text-gray-900">{user?.firstName} {user?.lastName}</div>
                <div className="text-xs text-gray-600">Guardian (Inventory)</div>
              </div>
              <div className="w-8 h-8 bg-gray-300 rounded-full flex items-center justify-center flex-shrink-0">
                <span className="text-sm font-medium text-gray-700">GD</span>
              </div>
              <button data-tour="header.logout" onClick={logout} className="p-2 rounded-lg hover:bg-gray-100 text-gray-600 hover:text-gray-900 transition-colors flex-shrink-0" title="Logout">
                <LogOut className="w-5 h-5" />
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 bg-white overflow-y-auto">{renderCurrentPage()}</main>
      </div>
    </div>
  );
};

export default InventoryLayout;
