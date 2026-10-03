import React from 'react';
import { Home, Map, Car, BarChart3, MessageSquare, Settings, XCircle, Bus } from 'lucide-react';
import RoleSidebar, { RoleNavItem } from './RoleSidebar';

interface TransportSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentPage: string;
  onPageChange: (page: string) => void;
  userRole?: 'transport_lead' | 'transport_dispatcher' | 'transport_conductor';
}

import { useAuth } from '../../hooks/useAuth';

// Phone tabs for the transport roles. Lead and Dispatcher: Overview, Routes, Fleet, Alerts, Chats,
// Settings, Blacklist. Coordinator: Dashboard, Routes, Chats, Settings, Blacklist.
const COMMON_TAIL: RoleNavItem[] = [
  { id: 'chat', title: 'Chats', icon: MessageSquare },
  { id: 'settings', title: 'Settings', icon: Settings },
  { id: 'blacklist', title: 'Blacklist', icon: XCircle },
];
const FULL: RoleNavItem[] = [
  { id: 'dashboard', title: 'Overview', icon: Home },
  { id: 'routes', title: 'Routes', icon: Map },
  { id: 'fleet', title: 'Fleet', icon: Car },
  { id: 'alerts', title: 'Alerts', icon: BarChart3 },
  ...COMMON_TAIL,
];
const COORDINATOR: RoleNavItem[] = [
  { id: 'dashboard', title: 'Dashboard', icon: Home },
  { id: 'routes', title: 'Routes', icon: Map },
  ...COMMON_TAIL,
];
const CONDUCTOR: RoleNavItem[] = [
  { id: 'dashboard', title: 'My Vehicle', icon: Home },
  ...COMMON_TAIL,
];
const PARENTS: Record<string, string> = {
  programs: 'dashboard', assignments: 'fleet', myteam: 'dashboard', operations: 'dashboard',
  'central-map': 'dashboard', 'emergency-push': 'dashboard', notifications: 'dashboard',
};

const TransportSidebar: React.FC<TransportSidebarProps> = ({ userRole, ...props }) => {
  const { user } = useAuth();
  const isConductor = userRole === 'transport_conductor' || user?.selectedRole === 'transport_conductor';
  const items = isConductor ? CONDUCTOR : user?.selectedRole === 'transport_coordinator' ? COORDINATOR : FULL;
  const title = isConductor ? 'Transport Conductor' : user?.selectedRole === 'transport_dispatcher' ? 'Transport Dispatcher'
    : user?.selectedRole === 'transport_coordinator' ? 'Transport Coordinator' : 'Transport Lead';
  return <RoleSidebar {...props} items={items} parents={PARENTS} roleTitle={title} HeaderIcon={Bus} />;
};

export default TransportSidebar;