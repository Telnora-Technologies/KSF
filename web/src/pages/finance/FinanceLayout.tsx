import React, { useState } from 'react';
import { LogOut } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import FinanceSidebar from '../../components/layout/FinanceSidebar';
import FinanceDashboard from './FinanceDashboard';
import FinanceMoneyIn from './FinanceMoneyIn';
import FinancePayments from './FinancePayments';
import FinanceLedger from './FinanceLedger';
import FinanceAccounts from './FinanceAccounts';
import FinanceBudgets from './FinanceBudgets';
import FinanceReceipts from './FinanceReceipts';
import FinanceReports from './FinanceReports';
import FinanceSetup from './FinanceSetup';
import FinanceAudit from './FinanceAudit';
import FinanceAdvances from './FinanceAdvances';
import FinanceReconcile from './FinanceReconcile';
import FinanceWarnings from './FinanceWarnings';
import FinanceDocuments from './FinanceDocuments';
import FinanceSeat from './FinanceSeat';
import FinanceSeatGate from './FinanceSeatGate';
import TeamChat from '../shared/TeamChat';
import NotificationsPage from '../shared/NotificationsPage';
import Settings from '../shared/Settings';
import NotificationBell from '../../components/notifications/NotificationBell';
import RoleSwitcher from '../../components/layout/RoleSwitcher';

// The Faithful Steward's workspace (role "finance"): same shape as the other roles' layouts.
// Only a person who holds the Finance role gets here (the route is guarded in App.tsx and the server refuses everyone else).
const FinanceLayout: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const currentPage = new URLSearchParams(location.search).get('page') || 'dashboard';
  const { logout, user } = useAuth();

  const renderCurrentPage = () => {
    switch (currentPage) {
      case 'money-in': return <FinanceMoneyIn />;
      case 'payments': return <FinancePayments />;
      case 'ledger': return <FinanceLedger />;
      case 'accounts': return <FinanceAccounts />;
      case 'budgets': return <FinanceBudgets />;
      case 'receipts': return <FinanceReceipts />;
      case 'reports': return <FinanceReports />;
      case 'setup': return <FinanceSetup />;
      case 'audit': return <FinanceAudit />;
      case 'advances': return <FinanceAdvances />;
      case 'reconcile': return <FinanceReconcile />;
      case 'warnings': return <FinanceWarnings />;
      case 'documents': return <FinanceDocuments />;
      case 'seat': return <FinanceSeat />;
      case 'chat': return <TeamChat />;
      case 'notifications': return <NotificationsPage />;
      case 'settings': return <Settings />;
      default: return <FinanceDashboard />;
    }
  };

  return (
    <div className="h-screen bg-gray-900 flex overflow-hidden">
      <FinanceSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} currentPage={currentPage} onPageChange={(p) => navigate(`/finance?page=${p}`)} />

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
                <div className="text-xs text-gray-600">Finance (the Faithful Steward)</div>
              </div>
              <div className="w-8 h-8 bg-gray-300 rounded-full flex items-center justify-center flex-shrink-0">
                <span className="text-sm font-medium text-gray-700">FS</span>
              </div>
              <button data-tour="header.logout" onClick={logout} className="p-2 rounded-lg hover:bg-gray-100 text-gray-600 hover:text-gray-900 transition-colors flex-shrink-0" title="Logout">
                <LogOut className="w-5 h-5" />
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 bg-white overflow-y-auto"><FinanceSeatGate>{renderCurrentPage()}</FinanceSeatGate></main>
      </div>
    </div>
  );
};

export default FinanceLayout;
