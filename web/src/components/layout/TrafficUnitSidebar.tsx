import React from 'react';
import { Gauge, Car, Star, ClipboardList, MessageSquare, Settings, XCircle, Users } from 'lucide-react';
import RoleSidebar, { RoleNavItem } from './RoleSidebar';

interface TrafficUnitSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentPage: string;
  onPageChange: (page: string) => void;
  isLead?: boolean;
}

// Phone tabs for Traffic Unit: Dashboard, Entry, VIP, Reports, Chats, Settings, Blacklist.
const ITEMS: RoleNavItem[] = [
  { id: 'dashboard', title: 'Dashboard', icon: Gauge },
  { id: 'entry', title: 'Entry', icon: Car },
  { id: 'vip-vehicles', title: 'VIP', icon: Star },
  { id: 'incident-report', title: 'Reports', icon: ClipboardList },
  { id: 'chat', title: 'Chats', icon: MessageSquare },
  { id: 'settings', title: 'Settings', icon: Settings },
  { id: 'blacklist', title: 'Blacklist', icon: XCircle },
  // Extra on the web: the phone reaches the team-lead screen from the dashboard.
  { id: 'my-leadership', title: 'My Team', icon: Star },
];
const PARENTS: Record<string, string> = {
  'incident-history': 'incident-report', vehicles: 'dashboard', 'parking-zones': 'dashboard', 'assign-zone-officers': 'dashboard',
  'emergency-push': 'dashboard', notifications: 'dashboard',
};

const TrafficUnitSidebar: React.FC<TrafficUnitSidebarProps> = ({ isLead, ...props }) => (
  <RoleSidebar {...props} items={isLead ? [...ITEMS, { id: 'assign-zone-officers', title: 'Assign Zone Officers', icon: Users }] : ITEMS} parents={PARENTS} roleTitle={isLead ? 'Traffic Unit - Team Lead' : 'Traffic Unit'} HeaderIcon={Car} />
);

export default TrafficUnitSidebar;