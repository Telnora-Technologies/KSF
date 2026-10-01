import React, { useState } from 'react';
import { LogOut } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import Button from '../../components/ui/Button';
import AdminSidebar from '../../components/layout/AdminSidebar';
import AdminDashboard from './AdminDashboard';
import TrainingResources from './TrainingResources';
import BlacklistManagement from './PerformanceAnalytics';
import IncidentManagement from './IncidentManagement';
import CommunicationCenter from './CommunicationCenter';
import UserManagement from './UserManagement';
import RoleAssignment from './RoleAssignment';
import LiveOperations from './LiveOperations';
import OperationReports from './OperationReports';
import Schedules from './Schedules';
import GPSTracking from './GPSTracking';
import UnitManagement from './UnitManagement'; // <-- 1. IMPORT THE NEW PAGE
import WorkforceManagement from './WorkforceManagement';
import DailySummary from './DailySummary';
import VerifyPersonnel from './VerifyPersonnel';
import EmergencyPush from './EmergencyPush';
import BulkImport from './BulkImport';
import IdManagement from './IdManagement';
import OnboardingWizard from './OnboardingWizard';
import TeamChat from '../shared/TeamChat';
import NotificationsPage from '../shared/NotificationsPage';
import Settings from '../shared/Settings';
import AIChatWidget from '../../components/AIChatWidget';
import NotificationBell from '../../components/notifications/NotificationBell';
import ChangePasswordModal from '../../components/modals/ChangePasswordModal';
import UnitSwitcher from '../../components/units/UnitSwitcher';
import RoleSwitcher from '../../components/layout/RoleSwitcher';

import { useLocation } from 'react-router-dom';


const AdminLayout: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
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
        return <AdminDashboard />;
      case 'training-center':
        return <TrainingResources />;
      case 'reports':
        return <BlacklistManagement />;
      case 'incidents':
        return <IncidentManagement />;
      case 'communication':
        return <CommunicationCenter />;
      case 'user-management':
        return <UserManagement />;
      case 'role-assignment':
        return <RoleAssignment />;
      case 'operations':
        return <LiveOperations />;
      case 'operation-reports':
        return <OperationReports />;
      case 'schedules':
        return <Schedules />;
      case 'gps-tracking':
        return <GPSTracking />;
      // --- UPDATED CASE ---
      case 'unit-management':
        return <UnitManagement />; // <-- 2. THIS NOW RENDERS YOUR IMPORTED FILE
      case 'workforce-management':
        return <WorkforceManagement />;
      case 'daily-summary':
        return <DailySummary />;
      case 'verify-personnel':
        return <VerifyPersonnel />;
      case 'emergency-push':
        return <EmergencyPush />;
      case 'bulk-import':
        return <BulkImport />;
      case 'id-management':
        return <IdManagement />;
      case 'onboarding-wizard':
        return <OnboardingWizard />;
      case 'chat':
        return <TeamChat />;
      case 'notifications':
        return <NotificationsPage />;
      case 'settings':
        return <Settings />;
      default:
        return <AdminDashboard />;
    }
  };

  return (
    <div className="h-screen bg-gray-900 flex overflow-hidden">
      <AdminSidebar 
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
              <span className="text-green-400">All Systems Online</span>
            </div>
            <UnitSwitcher />
            <RoleSwitcher />
            <NotificationBell />
            <div className="flex items-center space-x-3">
              <button
                onClick={() => setIsPasswordModalOpen(true)}
                className="text-right hover:opacity-70 transition-opacity"
                title="Change password"
              >
                <div className="text-sm font-medium text-gray-900">{user?.firstName} {user?.lastName}</div>
                <div className="text-xs text-gray-600">Administrator</div>
              </button>
              <div className="w-8 h-8 bg-gray-300 rounded-full flex items-center justify-center">
                <span className="text-sm font-medium text-gray-700">AD</span>
              </div>
              <Button
                size="sm" 
                variant="ghost" 
                onClick={logout}
                className="text-gray-600 hover:text-gray-900"
                title="Logout"
              >
                <LogOut className="w-5 h-5" />
              </Button>
            </div>
          </div>
        </header>
        
        <main className="flex-1 bg-gray-50 overflow-y-auto">
          {renderCurrentPage()}
          <AIChatWidget />
        </main>
      </div>

      <ChangePasswordModal isOpen={isPasswordModalOpen} onClose={() => setIsPasswordModalOpen(false)} />
    </div>
  );
};

export default AdminLayout;