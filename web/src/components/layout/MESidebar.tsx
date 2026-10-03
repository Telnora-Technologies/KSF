import React from 'react';
import { LayoutGrid, BarChart3, FileText, XCircle, Zap, ShieldCheck, MessageSquare, Settings, Star } from 'lucide-react';
import RoleSidebar, { RoleNavItem } from './RoleSidebar';

interface MESidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentPage: string;
  onPageChange: (page: string) => void;
}

// Phone tabs for Monitoring & Evaluation: Dashboard, Analytics, Reports, Blacklist, Triggers,
// Compliance, Chats, Settings.
const ITEMS: RoleNavItem[] = [
  { id: 'dashboard', title: 'Dashboard', icon: LayoutGrid },
  { id: 'analytics', title: 'Analytics', icon: BarChart3 },
  { id: 'reports', title: 'Reports', icon: FileText },
  { id: 'blacklist', title: 'Blacklist', icon: XCircle },
  { id: 'triggers', title: 'Triggers', icon: Zap },
  { id: 'compliance', title: 'Compliance', icon: ShieldCheck },
  { id: 'chat', title: 'Chats', icon: MessageSquare },
  { id: 'settings', title: 'Settings', icon: Settings },
  // Extra on the web: the phone reaches the team-lead screen from the dashboard.
  { id: 'my-leadership', title: 'My Leadership', icon: Star },
];
const PARENTS: Record<string, string> = {
  operations: 'dashboard', 'operation-history': 'dashboard', 'operation-summaries': 'dashboard', 'incident-history': 'dashboard', 'vip-report': 'dashboard',
  'transport-reports': 'dashboard', notifications: 'dashboard',
};

const MESidebar: React.FC<MESidebarProps> = (props) => (
  <RoleSidebar {...props} items={ITEMS} parents={PARENTS} roleTitle="Monitoring & Evaluation" HeaderIcon={BarChart3} />
);

export default MESidebar;