import React from 'react';
import { LayoutGrid, ClipboardList, List, Map, MessageSquare, Settings, XCircle, Users, Star } from 'lucide-react';
import RoleSidebar, { RoleNavItem } from './RoleSidebar';

interface CrowdControlSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentPage: string;
  onPageChange: (page: string) => void;
}

// Phone tabs for Crowd Control: Dashboard, Reports, Incidents, Map, Chats, Settings, Blacklist.
const ITEMS: RoleNavItem[] = [
  { id: 'dashboard', title: 'Dashboard', icon: LayoutGrid },
  { id: 'report-incident', title: 'Reports', icon: ClipboardList },
  { id: 'incident-history', title: 'Incidents', icon: List },
  { id: 'map', title: 'Map', icon: Map },
  { id: 'chat', title: 'Chats', icon: MessageSquare },
  { id: 'settings', title: 'Settings', icon: Settings },
  { id: 'blacklist', title: 'Blacklist', icon: XCircle },
  // Extra on the web: the phone reaches the team-lead screen from the dashboard.
  { id: 'my-leadership', title: 'My Team', icon: Star },
];
const PARENTS: Record<string, string> = {
  'incident-logging': 'report-incident', team: 'dashboard', 'emergency-alert': 'dashboard',
  'emergency-push': 'dashboard', alerts: 'dashboard', notifications: 'dashboard',
};

const CrowdControlSidebar: React.FC<CrowdControlSidebarProps> = (props) => (
  <RoleSidebar {...props} items={ITEMS} parents={PARENTS} roleTitle="Crowd Control" HeaderIcon={Users} />
);

export default CrowdControlSidebar;