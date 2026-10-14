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
import SpecialRoles from './SpecialRoles';
import OperationReports from './OperationReports';
import OperationReportsReview from '../shared/OperationReportsReview';
import Schedules from './Schedules';
import GPSTracking from './GPSTracking';
import WorkforceManagement from './WorkforceManagement';
import DailySummary from './DailySummary';
import InsightsStudio from './InsightsStudio';
import Problems from './Problems';
import VerifyPersonnel from './VerifyPersonnel';
import EmergencyPush from './EmergencyPush';
import BulkImport from './BulkImport';
import IdManagement from './IdManagement';
import OnboardingWizard from './OnboardingWizard';
import VipPassManagement from '../access-control/VipPassManagement';
import AssignGideon from './AssignGideon';
import OperationControl from './OperationControl';
import OperationHistory from './OperationHistory';
import OperationRecords from './OperationRecords';
import VipReportPage from '../monitoring-evaluation/VipReport';
import VehicleAccessManagement from '../access-control/VehicleAccessManagement';
import LostAndFound from '../access-control/LostAndFound';
import MEAnalytics from '../monitoring-evaluation/MEAnalytics';
import CentralMap from './CentralMap';
import Alerts from './Alerts';
import Sops from './Sops';
import AuditLogs from './AuditLogs';
import PersonnelStatus from './PersonnelStatus';
import Triggers from '../monitoring-evaluation/Triggers';
import TeamChat from '../shared/TeamChat';
import NotificationsPage from '../shared/NotificationsPage';
import Settings from '../shared/Settings';
import AttendancePage from '../shared/AttendancePage';
import RoutineChecksPage from '../shared/RoutineChecksPage';
import OperationMapPage from '../shared/OperationMapPage';
import NotificationBell from '../../components/notifications/NotificationBell';
import ChangePasswordModal from '../../components/modals/ChangePasswordModal';
import UnitSwitcher from '../../components/units/UnitSwitcher';
import RoleSwitcher from '../../components/layout/RoleSwitcher';

import { useLocation, useNavigate } from 'react-router-dom';
import SecretariatPages from '../secretariat/SecretariatPages';


const AdminLayout: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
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
      case 'roles':
        return <RoleAssignment />;
      case 'operations':
        return <LiveOperations />;
      case 'operation-control':
        return <OperationControl />;
      case 'operation-history':
        return <OperationHistory />;
      case 'operation-records':
        return <OperationRecords />;
      case 'special-roles':
        return <SpecialRoles />;
      case 'operation-reports':
        // Summary deep links (?opId=) still open the event-summary page; the Reports tile opens the phone's Operations overview.
        return new URLSearchParams(window.location.search).get('opId')
          ? <OperationReports />
          : <OperationReportsReview onOpenSummaries={() => setCurrentPage('operation-summaries')} />;
      case 'operation-summaries':
        return <OperationReports />;
      case 'schedules':
        return <Schedules />;
      case 'gps-tracking':
        return <GPSTracking />;
      case 'workforce-management':
        return <WorkforceManagement />;
      case 'daily-summary':
        return <DailySummary />;
      case 'insights':
        return <InsightsStudio />;
      case 'findings':
        return <Problems />;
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
      case 'manage-vips':
        return <VipPassManagement />;
      case 'assign-gideon':
        return <AssignGideon />;
      case 'vip-report':
        return <VipReportPage />;
      case 'vehicles':
        return <VehicleAccessManagement />;
      case 'lost-and-found':
        return <LostAndFound />;
      case 'analytics':
        return <MEAnalytics />;
      case 'central-map':
        return <CentralMap />;
      case 'alerts':
        return <Alerts />;
      case 'sops':
        return <Sops />;
      case 'audit-logs':
        return <AuditLogs />;
      case 'personnel-status':
        return <PersonnelStatus />;
      case 'security':
        return <Triggers />;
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
        // The Secretariat pages (sec-meetings, sec-letters, ...) open inside the Admin section, so the Admin can
        // approve letters and see everything the Secretary sees.
        if (currentPage.startsWith('sec-')) return <SecretariatPages page={currentPage.slice(4)} />;
        return <AdminDashboard />;
    }
  };

  return (
    <div className="h-screen bg-gray-900 flex overflow-hidden">
      <AdminSidebar 
        isOpen={sidebarOpen} 
        onClose={() => setSidebarOpen(false)}
        currentPage={currentPage}
        onPageChange={(p) => { if (p.startsWith('sec-') || p === 'operation-records') navigate(`/admin?page=${p}`); else setCurrentPage(p); }}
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
              <span className="text-green-400">All Systems Online</span>
            </div>
            <div className="hidden sm:block">
              <UnitSwitcher />
            </div>
            <RoleSwitcher />
            <NotificationBell />
            <div className="flex items-center space-x-2 sm:space-x-3">
              <button
                onClick={() => setIsPasswordModalOpen(true)}
                className="hidden sm:block text-right hover:opacity-70 transition-opacity"
                title="Change password"
                data-tour="header.change_password"
              >
                <div className="text-sm font-medium text-gray-900">{user?.firstName} {user?.lastName}</div>
                <div className="text-xs text-gray-600">Administrator</div>
              </button>
              <div className="w-8 h-8 bg-gray-300 rounded-full flex items-center justify-center flex-shrink-0">
                <span className="text-sm font-medium text-gray-700">AD</span>
              </div>
              <Button
                size="sm"
                variant="ghost"
                data-tour="header.logout"
                  onClick={logout}
                className="text-gray-600 hover:text-gray-900 flex-shrink-0"
                title="Logout"
              >
                <LogOut className="w-5 h-5" />
              </Button>
            </div>
          </div>
        </header>
        
        <main className="flex-1 bg-gray-50 overflow-y-auto">
          {renderCurrentPage()}
        </main>
      </div>

      <ChangePasswordModal isOpen={isPasswordModalOpen} onClose={() => setIsPasswordModalOpen(false)} />
    </div>
  );
};

export default AdminLayout;