import React from 'react';
import {
  LayoutDashboard,
  Bus,
  Route,
  Users,
  Calendar,
  Bell,
  History,
  Truck,
  UserX,
  Settings,
  X,
  MessageCircle,
  Map,
  AlertCircle,
} from 'lucide-react';

interface TransportSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentPage: string;
  onPageChange: (page: string) => void;
  userRole?: 'transport_lead' | 'transport_dispatcher' | 'transport_conductor';
}

const menuItemsLead = [
  { id: 'dashboard', label: 'Command Overview', icon: LayoutDashboard },
  { id: 'programs', label: 'Programs', icon: Calendar },
  { id: 'routes', label: 'Routes', icon: Route },
  { id: 'fleet', label: 'Fleet', icon: Truck },
  { id: 'assignments', label: 'Route Operations', icon: Bus },
  { id: 'alerts', label: 'Alerts', icon: Bell },
  { id: 'myteam', label: 'My Team', icon: Users },
  { id: 'operations', label: 'Operations Log', icon: History },
  { id: 'central-map', label: 'Central Map', icon: Map },
  { id: 'emergency-push', label: 'Emergency Push', icon: AlertCircle },
  { id: 'chat', label: 'Team Chat', icon: MessageCircle },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const menuItemsDispatcher = [
  { id: 'dashboard', label: 'Command Overview', icon: LayoutDashboard },
  { id: 'assignments', label: 'Route Operations', icon: Bus },
  { id: 'alerts', label: 'Alerts', icon: Bell },
  { id: 'fleet', label: 'Fleet', icon: Truck },
  { id: 'operations', label: 'Operations Log', icon: History },
  { id: 'central-map', label: 'Central Map', icon: Map },
  { id: 'emergency-push', label: 'Emergency Push', icon: AlertCircle },
  { id: 'chat', label: 'Team Chat', icon: MessageCircle },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const menuItemsConductor = [
  { id: 'dashboard', label: 'My Vehicle', icon: LayoutDashboard },
  { id: 'blacklist', label: 'Blacklist', icon: UserX },
  { id: 'emergency-push', label: 'Emergency Push', icon: AlertCircle },
  { id: 'chat', label: 'Team Chat', icon: MessageCircle },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const TransportSidebar: React.FC<TransportSidebarProps> = ({
  isOpen,
  onClose,
  currentPage,
  onPageChange,
  userRole
}) => {
  const menuItems =
    userRole === 'transport_dispatcher' ? menuItemsDispatcher :
    userRole === 'transport_conductor' ? menuItemsConductor :
    menuItemsLead;
  return (
    <>
      {/* Mobile overlay */}
      {isOpen && (
        <div 
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar */}
      <aside 
        className={`
          fixed lg:static inset-y-0 left-0 z-50
          w-64 bg-gray-800 border-r border-gray-700
          pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]
          transform transition-transform duration-300 ease-in-out
          ${isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
        `}
      >
        <div className="flex flex-col h-full">
          {/* Logo */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-700">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 bg-primary-500 rounded-lg flex items-center justify-center">
                <Bus className="w-6 h-6 text-white" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">KSF Transport</h2>
                <p className="text-xs text-gray-400">Management System</p>
              </div>
            </div>
            <button 
              onClick={onClose}
              className="lg:hidden p-2 rounded-lg hover:bg-gray-700 text-gray-400"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Navigation */}
          <nav className="flex-1 px-4 py-6 space-y-1 overflow-y-auto">
            {menuItems.map((item) => {
              const Icon = item.icon;
              const isActive = currentPage === item.id;
              
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    onPageChange(item.id);
                    onClose();
                  }}
                  className={`
                    w-full flex items-center space-x-3 px-4 py-3 rounded-lg
                    transition-colors duration-200
                    ${isActive 
                      ? 'bg-primary-500/10 text-primary-400 border border-primary-500/20' 
                      : 'text-gray-400 hover:bg-gray-700/50 hover:text-white'
                    }
                  `}
                >
                  <Icon className="w-5 h-5" />
                  <span className="font-medium">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Footer */}
          <div className="px-4 py-4 border-t border-gray-700">
            <div className="flex items-center space-x-3 px-4 py-3 rounded-lg bg-gray-700/30">
              <div className="w-2 h-2 bg-green-500 rounded-full"></div>
              <span className="text-sm text-gray-300">System Status: Online</span>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};

export default TransportSidebar;
