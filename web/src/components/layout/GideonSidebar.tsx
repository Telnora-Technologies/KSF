import React from 'react';
import {
  Home,
  Map,
  ClipboardList,
  Radio,
  CalendarClock,
  FileText,
  Star,
  Settings,
  LogOut,
  Crosshair,
  Search,
  User,
  UserX,
  MessageCircle,
  Bell,
  GitBranch,
  AlertCircle,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import Button from '../ui/Button';

interface GideonSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentPage: string;
  onPageChange: (page: string) => void;
}

const GideonSidebar: React.FC<GideonSidebarProps> = ({
  isOpen,
  onClose,
  currentPage,
  onPageChange,
}) => {
  const menuItems = [
    { id: 'dashboard', title: 'Command Center', icon: Home },
    { id: 'map', title: 'Tactical Map', icon: Map },
    { id: 'incidents', title: 'Incidents', icon: ClipboardList },
    { id: 'broadcast', title: 'Broadcasts', icon: Radio },
    { id: 'shifts', title: 'Shift Scheduler', icon: CalendarClock },
    { id: 'operation-report', title: 'Send Operation Report', icon: FileText },
    { id: 'badge-pass', title: 'VIP Passes', icon: Star },
    { id: 'escalations', title: 'Escalations', icon: GitBranch },
    { id: 'central-map', title: 'Central Map', icon: Crosshair },
    { id: 'alerts', title: 'Alerts', icon: Bell },
    { id: 'emergency-push', title: 'Emergency Push', icon: AlertCircle },
    { id: 'blacklist', title: 'Blacklist', icon: UserX },
    { id: 'chat', title: 'Team Chat', icon: MessageCircle },
    { id: 'notifications', title: 'Notifications', icon: Bell },
    { id: 'settings', title: 'Settings', icon: Settings },
  ];

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={onClose}
        />
      )}

      <aside className={cn(
        'fixed left-0 top-0 z-50 h-full w-64 bg-gray-900 border-r border-gray-700 transform transition-transform duration-300 ease-in-out lg:relative lg:translate-x-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]',
        isOpen ? 'translate-x-0' : '-translate-x-full'
      )}>
        <div className="flex flex-col h-full">
          <div className="p-4 border-b border-gray-700">
            <div className="flex items-center space-x-3">
              <div className="w-8 h-8 bg-red-600 rounded-lg flex items-center justify-center">
                <Crosshair className="w-5 h-5 text-white" />
              </div>
              <span className="text-lg font-semibold text-gray-300">Gideon</span>
            </div>
          </div>

          <div className="p-4 border-b border-gray-700">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500" />
              <input
                type="text"
                placeholder="⌘ K"
                className="w-full pl-10 pr-4 py-2 bg-gray-800 border border-gray-600 rounded-lg text-gray-300 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-gray-500"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            <div className="space-y-1">
              {menuItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => { onPageChange(item.id); onClose(); }}
                  className={cn(
                    'w-full flex items-center space-x-3 px-3 py-2 rounded-lg text-left transition-colors',
                    currentPage === item.id
                      ? 'bg-gray-700 text-gray-300'
                      : 'text-gray-500 hover:text-gray-300 hover:bg-gray-800'
                  )}
                >
                  <item.icon className="w-5 h-5" />
                  <span className="text-sm font-medium">{item.title}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="p-4 border-t border-gray-700">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="w-8 h-8 bg-gray-600 rounded-full flex items-center justify-center">
                  <User className="w-4 h-4 text-gray-300" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-gray-300">Gideon</div>
                  <div className="text-xs text-gray-500">Operation Commander</div>
                </div>
              </div>
              <div className="flex items-center space-x-1">
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-gray-400 hover:text-white"
                  onClick={() => window.location.href = '/role-selector'}
                  title="Switch Role"
                >
                  <UserX className="w-4 h-4" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-gray-400 hover:text-white"
                  onClick={() => window.location.href = '/login'}
                  title="Logout"
                >
                  <LogOut className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};

export default GideonSidebar;
