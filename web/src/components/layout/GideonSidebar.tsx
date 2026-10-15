import React from 'react';
import {
  LayoutGrid,
  Map,
  Megaphone,
  MessageSquare,
  Settings,
  XCircle,
  LogOut,
  Gem,
  ArrowLeftRight,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { useAuth } from '../../hooks/useAuth';

interface GideonSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentPage: string;
  onPageChange: (page: string) => void;
}

// Mirrors the phone's Gideon tab bar (frontend/app/(app)/_layout.tsx): Command,
// Map, Broadcast, Chats, Settings, Blacklist. Every other page is reached the
// way the phone reaches it - from the Command screen's rows - so those pages
// keep the Command tab highlighted.
const MENU_ITEMS = [
  { id: 'dashboard', title: 'Command', icon: LayoutGrid },
  { id: 'map', title: 'Map', icon: Map },
  { id: 'broadcast', title: 'Broadcast', icon: Megaphone },
  { id: 'chat', title: 'Chats', icon: MessageSquare },
  { id: 'settings', title: 'Settings', icon: Settings },
  { id: 'blacklist', title: 'Blacklist', icon: XCircle },
];

const PARENT_TAB: Record<string, string> = {
  incidents: 'dashboard',
  shifts: 'dashboard',
  'operation-report': 'dashboard',
  'badge-pass': 'dashboard',
  escalations: 'dashboard',
  'central-map': 'dashboard',
  alerts: 'dashboard',
  'emergency-push': 'dashboard',
  notifications: 'dashboard',
};

const GideonSidebar: React.FC<GideonSidebarProps> = ({ isOpen, onClose, currentPage, onPageChange }) => {
  const { user, logout } = useAuth();
  const activeTab = PARENT_TAB[currentPage] || currentPage;
  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() || user?.username || 'Gideon';
  const canSwitchRole = (user?.roles?.length ?? 0) > 1;

  return (
    <>
      {isOpen && <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={onClose} />}

      <aside className={cn(
        'fixed left-0 top-0 z-50 h-full w-64 bg-gray-900 border-r border-gray-700 transform transition-transform duration-300 ease-in-out lg:relative lg:translate-x-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]',
        isOpen ? 'translate-x-0' : '-translate-x-full'
      )}>
        <div className="flex flex-col h-full">
          <div className="p-4 border-b border-gray-700">
            <div className="flex items-center space-x-3 min-w-0">
              <div className="w-10 h-10 bg-red-600 rounded-lg flex items-center justify-center flex-shrink-0">
                <Gem className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <div className="text-base font-semibold text-white truncate">{fullName}</div>
                <div className="text-xs text-gray-400 truncate">Gideon</div>
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            <div className="space-y-1">
              {MENU_ITEMS.map((item) => (
                <button
                  key={item.id}
                  data-tour={item.id === 'chat' ? 'chat.open' : item.id === 'settings' ? 'nav.settings' : item.id === 'blacklist' ? 'nav.blacklist' : undefined}
                  onClick={() => { onPageChange(item.id); onClose(); }}
                  className={cn(
                    'w-full flex items-center space-x-3 px-3 py-2.5 rounded-lg text-left transition-colors',
                    activeTab === item.id
                      ? 'bg-gray-700 text-white'
                      : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800'
                  )}
                >
                  <item.icon className="w-5 h-5" />
                  <span className="text-sm font-medium">{item.title}</span>
                </button>
              ))}
              {canSwitchRole && (
                <button
                  onClick={() => { window.location.href = '/role-selector'; }}
                  className="w-full flex items-center space-x-3 px-3 py-2.5 rounded-lg text-left text-gray-400 hover:text-gray-200 hover:bg-gray-800"
                >
                  <ArrowLeftRight className="w-5 h-5" />
                  <span className="text-sm font-medium">Switch Role</span>
                </button>
              )}
            </div>
          </div>

          <div className="p-4 border-t border-gray-700">
            <button
              onClick={() => { if (window.confirm('Are you sure you want to logout?')) logout(); }}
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

export default GideonSidebar;