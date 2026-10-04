import React from 'react';
import { LayoutGrid, Map, List, MessageSquare, Settings, XCircle, Zap, Star } from 'lucide-react';
import RoleSidebar, { RoleNavItem } from './RoleSidebar';

interface QuickResponseSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentPage: string;
  onPageChange: (page: string) => void;
}

// Phone tabs for Quick Response: Dashboard, Map, Incidents, Chats, Settings, Blacklist.
const ITEMS: RoleNavItem[] = [
  { id: 'dashboard', title: 'Dashboard', icon: LayoutGrid },
  { id: 'map', title: 'Map', icon: Map },
  { id: 'incident-history', title: 'Incidents', icon: List },
  { id: 'chat', title: 'Chats', icon: MessageSquare },
  { id: 'settings', title: 'Settings', icon: Settings },
  { id: 'blacklist', title: 'Blacklist', icon: XCircle },
  // Extra on the web: the phone reaches the team-lead screen from the dashboard.
  { id: 'my-leadership', title: 'My Team', icon: Star },
];
const PARENTS: Record<string, string> = {
  // The phone's Incidents tab is the Full Force Audit; the QRF Assignments list is
  // reached from the dashboard's Incident History tile.
  'assigned-incidents': 'dashboard', 'incident-detail': 'dashboard',
  'vehicle-entry': 'dashboard', report: 'dashboard', 'central-map': 'dashboard',
  'emergency-push': 'dashboard', notifications: 'dashboard',
};

const QuickResponseSidebar: React.FC<QuickResponseSidebarProps> = (props) => (
  <RoleSidebar {...props} items={ITEMS} parents={PARENTS} roleTitle="Quick Response" HeaderIcon={Zap} />
);

export default QuickResponseSidebar;