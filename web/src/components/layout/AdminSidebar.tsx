import React from 'react';
import { useAuth } from '../../hooks/useAuth';
import {
  LayoutGrid,
  Users,
  Server,
  Navigation,
  MessageSquare,
  GraduationCap,
  Settings,
  XCircle,
  LogOut,
  Shield,
  ScrollText,
  BarChart3,
  ClipboardList,
} from 'lucide-react';
import { cn } from '../../utils/cn';

interface AdminSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentPage: string;
  onPageChange: (page: string) => void;
}

// Mirrors the phone's Admin tab bar (frontend/app/(app)/_layout.tsx): Dashboard,
// Users, Operations, Tracking, Chats, Training Center, Settings, Blacklist.
// Every other page is reached the way the phone reaches it - from a tile or
// row on those screens - so a page that belongs to one of these tabs keeps
// that tab highlighted.
const MENU_ITEMS = [
  { id: 'dashboard', title: 'Dashboard', icon: LayoutGrid },
  { id: 'user-management', title: 'Users', icon: Users },
  { id: 'operations', title: 'Operations', icon: Server },
  { id: 'gps-tracking', title: 'Tracking', icon: Navigation },
  { id: 'chat', title: 'Chats', icon: MessageSquare },
  { id: 'training-center', title: 'Training Center', icon: GraduationCap },
  { id: 'settings', title: 'Settings', icon: Settings },
  { id: 'reports', title: 'Blacklist', icon: XCircle },
  { id: 'insights', title: 'Analytics Studio', icon: BarChart3 },
  { id: 'operation-records', title: 'Operation records', icon: ClipboardList },
  { id: 'sec-dashboard', title: 'Secretariat', icon: ScrollText },
];

const PARENT_TAB: Record<string, string> = {
  roles: 'user-management',
  'bulk-import': 'user-management',
  'personnel-status': 'user-management',
  'audit-logs': 'user-management',
  'operation-control': 'operations',
  'operation-history': 'operations',
  'operation-reports': 'operations', 'operation-summaries': 'operations',
  'special-roles': 'operations',
  security: 'operations',
  'assign-gideon': 'operations',
  'verify-personnel': 'operations',
  'emergency-push': 'operations',
  notifications: 'dashboard',
  findings: 'dashboard',
};

const AdminSidebar: React.FC<AdminSidebarProps> = ({ isOpen, onClose, currentPage, onPageChange }) => {
  const { user, logout } = useAuth();
  const activeTab = currentPage.startsWith('sec-') ? 'sec-dashboard' : (PARENT_TAB[currentPage] || currentPage);

  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() || user?.username || 'Admin';
  const roleLabel = (user?.selectedRole || 'admin').replace(/_/g, ' ');

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={onClose} />
      )}

      {/* Sidebar */}
      <aside className={cn(
        "fixed left-0 top-0 z-50 h-full w-64 bg-gray-900 border-r border-gray-700 transform transition-transform duration-300 ease-in-out lg:relative lg:translate-x-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]",
        isOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        <div className="flex flex-col h-full">
          {/* Header: who is signed in */}
          <div className="p-4 border-b border-gray-700">
            <div className="flex items-center space-x-3 min-w-0">
              <div className="w-10 h-10 bg-gray-700 rounded-lg flex items-center justify-center flex-shrink-0">
                <Shield className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <div className="text-base font-semibold text-white truncate">{fullName}</div>
                <div className="text-xs text-gray-400 capitalize truncate">{roleLabel}</div>
              </div>
            </div>
          </div>

          {/* Navigation */}
          <div className="flex-1 overflow-y-auto p-4">
            <div className="space-y-1">
              {MENU_ITEMS.map((item) => (
                <button
                  key={item.id}
                  data-tour={item.id === 'chat' ? 'chat.open' : item.id === 'settings' ? 'nav.settings' : undefined}
                  onClick={() => { onPageChange(item.id); onClose(); }}
                  className={cn(
                    "w-full flex items-center space-x-3 px-3 py-2.5 rounded-lg text-left transition-colors",
                    activeTab === item.id
                      ? "bg-gray-700 text-white"
                      : "text-gray-400 hover:text-gray-200 hover:bg-gray-800"
                  )}
                >
                  <item.icon className="w-5 h-5" />
                  <span className="text-sm font-medium">{item.title}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Logout */}
          <div className="p-4 border-t border-gray-700">
            <button
              onClick={() => { if (window.confirm('Are you sure you want to logout?')) logout(); }}
              data-tour="header.logout"
              className="w-full flex items-center space-x-3 px-3 py-2.5 rounded-lg text-left text-red-400 hover:bg-gray-800"
            >
              <LogOut className="w-5 h-5" />
              <span className="text-sm font-medium">Logout</span>
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};

export default AdminSidebar;