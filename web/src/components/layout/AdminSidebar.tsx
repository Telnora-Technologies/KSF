import React from 'react';
import { 
  Home,
  Users,
  Shield,
  MapPin,
  MessageSquare,
  GraduationCap,
  AlertTriangle,
  FileText,
  Settings,
  User,
  Search,
  Bell,
  Calendar,
  Briefcase,   // Added
  BarChart3,
  FileBarChart,
  ClipboardList,
  ShieldCheck,
  Upload,
  BadgeCheck,
  Rocket,
  MessageCircle,
  Car,
  CreditCard,
  Map,
  Server,
  FileSearch,
  Star,
  Activity,
  Zap,
  Key,
  UserPlus,
  Gem
} from 'lucide-react';
import { cn } from '../../utils/cn';
import Button from '../ui/Button'; // This path is correct for this file

interface AdminSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentPage: string;
  onPageChange: (page: string) => void;
}

const AdminSidebar: React.FC<AdminSidebarProps> = ({ 
  isOpen,
  onClose,
  currentPage,
  onPageChange
}) => {
  const menuItems = [
    { id: 'dashboard', title: 'Dashboard', icon: Home },
    { id: 'operations', title: 'Operations', icon: Shield },
    { id: 'assign-gideon', title: 'Assign Commander', icon: Gem },
    { id: 'special-roles', title: 'Special Roles', icon: Star },
    { id: 'security', title: 'Security', icon: Zap },
    { id: 'operation-reports', title: 'Operation Reports', icon: FileBarChart },
    { id: 'schedules', title: 'Schedules', icon: Calendar },
    { id: 'daily-summary', title: 'Daily Summary', icon: ClipboardList },
    { id: 'verify-personnel', title: 'Verify Personnel', icon: ShieldCheck },
    { id: 'emergency-push', title: 'Emergency Push', icon: AlertTriangle },
    { id: 'bulk-import', title: 'Bulk Import', icon: Upload },
    { id: 'id-management', title: 'ID Management', icon: BadgeCheck },
    { id: 'onboarding-wizard', title: 'Admin Setup', icon: Rocket },
    { id: 'gps-tracking', title: 'GPS Tracking', icon: MapPin },
    { id: 'central-map', title: 'Central Map', icon: Map },
    { id: 'communication', title: 'Communication', icon: MessageSquare },
    { id: 'alerts', title: 'Alerts', icon: Bell },
    { id: 'training-center', title: 'Training Center', icon: GraduationCap },
    { id: 'sops', title: 'SOPs', icon: FileSearch },
    { id: 'incidents', title: 'Incidents', icon: AlertTriangle },
    { id: 'reports', title: 'BlackList Management', icon: FileText },
    { id: 'analytics', title: 'Analytics', icon: BarChart3 },
    { id: 'audit-logs', title: 'System Logs', icon: Server },
    { id: 'user-management', title: 'User Management', icon: Users },
    { id: 'roles', title: 'Roles', icon: Key },
    { id: 'personnel-status', title: 'Live Status', icon: Activity },
    { id: 'workforce-management', title: 'Workforce Management', icon: Briefcase },
    { id: 'manage-vips', title: 'Manage VIPs', icon: CreditCard },
    { id: 'add-vip', title: 'Add VIP', icon: UserPlus },
    { id: 'vip-report', title: 'VIP Report', icon: Star },
    { id: 'vehicles', title: 'Vehicles', icon: Car },
    { id: 'lost-and-found', title: 'Lost & Found', icon: FileSearch },
    { id: 'chat', title: 'Team Chat', icon: MessageCircle },
    { id: 'notifications', title: 'Notifications', icon: Bell },
    { id: 'settings', title: 'Settings', icon: Settings },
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
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center space-x-3 min-w-0">
                <div className="w-8 h-8 bg-gray-700 rounded-lg flex items-center justify-center flex-shrink-0">
                  <Shield className="w-5 h-5 text-white" />
                </div>
                <div className="min-w-0">
                  <span className="block text-lg font-semibold text-white truncate">Admin</span>
                  <div className="text-sm font-medium text-gray-300 truncate">Operations Admin</div>
                  <div className="text-xs text-gray-500 truncate">Admin Role</div>
                </div>
              </div>
              <div className="flex items-center space-x-1 flex-shrink-0">
                <Button size="sm" variant="ghost">
                  <Bell className="w-4 h-4 text-gray-400" />
                </Button>
                <Button size="sm" variant="ghost">
                  <Settings className="w-4 h-4 text-gray-400" />
                </Button>
              </div>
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
                      ? "bg-gray-700 text-gray-300" // Active state
                      : "text-gray-500 hover:text-gray-300 hover:bg-gray-800" // Inactive state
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
            <div className="flex items-center space-x-3">
              <div className="w-8 h-8 bg-gray-700 rounded-lg flex items-center justify-center">
                <User className="w-4 h-4 text-gray-300" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-white">Operations Admin</div>
                <div className="text-xs text-gray-400">Admin Role</div>
              </div>
              <span className="text-lg font-semibold text-gray-300">Admin</span>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};

export default AdminSidebar;