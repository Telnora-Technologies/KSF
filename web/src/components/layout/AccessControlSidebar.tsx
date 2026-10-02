import React from 'react';
import {
  Home,
  Car,
  CreditCard,
  Search,
  LogOut,
  Shield,
  User,
  UserX,
  Ticket,
  MessageCircle,
  Bell,
  AlertTriangle,
  AlertCircle,
  History,
  Star,
  ScanLine
} from 'lucide-react';
import { cn } from '../../utils/cn';
import Button from '../ui/Button';

interface AccessControlSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentPage: string;
  onPageChange: (page: string) => void;
}

const AccessControlSidebar: React.FC<AccessControlSidebarProps> = ({ 
  isOpen, 
  onClose, 
  currentPage, 
  onPageChange 
}) => {
  const menuItems = [
    { id: 'dashboard', title: 'Dashboard', icon: Home },
    { id: 'vip-management', title: 'VIP Management', icon: Ticket },
    { id: 'vip-lookup', title: 'VIP Lookup', icon: ScanLine },
    { id: 'vehicle-access-management', title: 'Vehicle Access Management', icon: Car },
    { id: 'badge-management', title: 'Badge Management', icon: CreditCard },
    { id: 'lost-found', title: 'Lost & Found', icon: Search },
    { id: 'incident-tagging', title: 'Incident Tagging', icon: AlertTriangle },
    { id: 'incident-history', title: 'Incident History', icon: History },
    { id: 'emergency-push', title: 'Escalate', icon: AlertCircle },
    { id: 'my-leadership', title: 'My Team', icon: Star },
    { id: 'chat', title: 'Team Chat', icon: MessageCircle },
    { id: 'notifications', title: 'Notifications', icon: Bell },
    // { id: 'settings', title: 'Settings', icon: Settings }
  ];

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div 
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar */}
      <aside className={cn(
        "fixed left-0 top-0 z-50 h-full w-64 bg-gray-900 border-r border-gray-700 transform transition-transform duration-300 ease-in-out lg:relative lg:translate-x-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]",
        isOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        <div className="flex flex-col h-full">
          {/* Header */}
          <div className="p-4 border-b border-gray-700">
            <div className="flex items-center space-x-3">
              <div className="w-8 h-8 bg-gray-700 rounded-lg flex items-center justify-center">
                <Shield className="w-5 h-5 text-gray-900" />
              </div>
              <span className="text-lg font-semibold text-gray-300">Access Control</span>
            </div>
          </div>

          {/* Search */}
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

          {/* Navigation */}
          <div className="flex-1 overflow-y-auto p-4">
            <div className="space-y-1">
              {menuItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => { onPageChange(item.id); onClose(); }}
                  className={cn(
                    "w-full flex items-center space-x-3 px-3 py-2 rounded-lg text-left transition-colors",
                    currentPage === item.id
                      ? "bg-gray-700 text-gray-300"
                      : "text-gray-500 hover:text-gray-300 hover:bg-gray-800"
                  )}
                >
                  <item.icon className="w-5 h-5" />
                  <span className="text-sm font-medium">{item.title}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Footer */}
          <div className="p-4 border-t border-gray-700">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="w-8 h-8 bg-gray-600 rounded-full flex items-center justify-center">
                  <User className="w-4 h-4 text-gray-300" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-gray-300">Access Control</div>
                  <div className="text-xs text-gray-500">Level 1</div>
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

export default AccessControlSidebar;