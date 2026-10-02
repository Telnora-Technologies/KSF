import React from 'react';
import {
  Home,
  AlertTriangle,
  History,
  Car,
  CarFront,
  ParkingCircle,
  UserX,
  Settings,
  LogOut,
  Shield,
  User,
  Search,
  PlusCircle,
  Users as UsersIcon,
  MessageCircle,
  Bell,
  Star,
  AlertCircle,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import Button from '../ui/Button';

interface TrafficUnitSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentPage: string;
  onPageChange: (page: string) => void;
  isLead?: boolean;
}

const TrafficUnitSidebar: React.FC<TrafficUnitSidebarProps> = ({
  isOpen,
  onClose,
  currentPage,
  onPageChange,
  isLead
}) => {
  const menuItems = [
    { id: 'dashboard', title: 'Dashboard', icon: Home },
    { id: 'incident-report', title: 'Report Incident', icon: AlertTriangle },
    { id: 'incident-history', title: 'Incident History', icon: History },
    { id: 'vehicles', title: 'Vehicles', icon: CarFront },
    { id: 'vip-vehicles', title: 'VIP Vehicles', icon: Car },
    { id: 'parking-zones', title: 'Live Map (Parking Zones)', icon: ParkingCircle },
    { id: 'my-leadership', title: 'My Team', icon: Star },
    { id: 'emergency-push', title: 'Emergency Alert', icon: AlertCircle },
    { id: 'blacklist', title: 'Blacklist', icon: UserX },
    { id: 'chat', title: 'Team Chat', icon: MessageCircle },
    { id: 'notifications', title: 'Notifications', icon: Bell },
  ];

  // Create Zone is lead-only on the phone app (gated there on
  // isTrafficTeamLead from /incident/my-leadership) and already lives
  // inside the Parking Zones page's "Zones Config" tab (New Zone button),
  // so this shortcut jumps straight there - still hidden client-side for
  // non-leads. The backend enforces the real permission check regardless.
  //
  // Assign Zone Officers used to point at the same Parking Zones page too,
  // but that page has zero officer-related code - it's a real, separate
  // feature (assign/remove officers per zone), now its own page.
  const leadShortcuts = isLead ? [
    { id: 'parking-zones', title: 'Create Zone', icon: PlusCircle },
    { id: 'assign-zone-officers', title: 'Assign Zone Officers', icon: UsersIcon },
  ] : [];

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
              <span className="text-lg font-semibold text-gray-300">Traffic Unit</span>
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
              {leadShortcuts.length > 0 && (
                <div className="pt-3 mt-3 border-t border-gray-800">
                  <div className="px-3 pb-1 text-xs font-semibold text-gray-600 uppercase tracking-wider">Team Lead</div>
                  {leadShortcuts.map((item) => (
                    <button
                      key={item.title}
                      onClick={() => { onPageChange(item.id); onClose(); }}
                      className="w-full flex items-center space-x-3 px-3 py-2 rounded-lg text-left transition-colors text-gray-500 hover:text-gray-300 hover:bg-gray-800"
                    >
                      <item.icon className="w-5 h-5" />
                      <span className="text-sm font-medium">{item.title}</span>
                    </button>
                  ))}
                </div>
              )}
              <button
                onClick={() => { onPageChange('settings'); onClose(); }}
                className={cn(
                  "w-full flex items-center space-x-3 px-3 py-2 rounded-lg text-left transition-colors",
                  currentPage === 'settings'
                    ? "bg-gray-700 text-gray-300"
                    : "text-gray-500 hover:text-gray-300 hover:bg-gray-800"
                )}
              >
                <Settings className="w-5 h-5" />
                <span className="text-sm font-medium">Settings</span>
              </button>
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
                  <div className="text-sm font-medium text-gray-300">Traffic Unit</div>
                  <div className="text-xs text-gray-500">{isLead ? 'Team Lead' : 'Officer'}</div>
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

export default TrafficUnitSidebar;
