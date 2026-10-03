import React from 'react';
import { LayoutGrid, Car, Star, Eye, Clock, MessageSquare, Settings, XCircle, ShieldCheck } from 'lucide-react';
import RoleSidebar, { RoleNavItem } from './RoleSidebar';

interface AccessControlSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentPage: string;
  onPageChange: (page: string) => void;
}

// Phone tabs for Access Control: Dashboard, Vehicles, VIP, Report, History, Chats, Settings, Blacklist.
const ITEMS: RoleNavItem[] = [
  { id: 'dashboard', title: 'Dashboard', icon: LayoutGrid },
  { id: 'vehicle-access-management', title: 'Vehicles', icon: Car },
  { id: 'vip-management', title: 'VIP', icon: Star },
  { id: 'incident-tagging', title: 'Report', icon: Eye },
  { id: 'incident-history', title: 'History', icon: Clock },
  { id: 'chat', title: 'Chats', icon: MessageSquare },
  { id: 'settings', title: 'Settings', icon: Settings },
  { id: 'blacklist', title: 'Blacklist', icon: XCircle },
  // Extra on the web: the phone reaches the team-lead screen from the dashboard.
  { id: 'my-leadership', title: 'My Team', icon: Star },
];
const PARENTS: Record<string, string> = {
  'badge-management': 'vip-management', 'vip-lookup': 'vip-management',
  'lost-found': 'dashboard', 'incident-logs': 'dashboard', 'emergency-push': 'dashboard', notifications: 'dashboard',
};

const AccessControlSidebar: React.FC<AccessControlSidebarProps> = (props) => (
  <RoleSidebar {...props} items={ITEMS} parents={PARENTS} roleTitle="Access Control" HeaderIcon={ShieldCheck} />
);

export default AccessControlSidebar;