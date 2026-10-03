import React from 'react';
import { Video, FileText, Clock, MessageSquare, Settings, XCircle, Star } from 'lucide-react';
import RoleSidebar, { RoleNavItem } from './RoleSidebar';

interface SurveillanceSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentPage: string;
  onPageChange: (page: string) => void;
}

// Phone tabs for Surveillance: Surveillance, Report, History, Chats, Settings, Blacklist.
const ITEMS: RoleNavItem[] = [
  { id: 'dashboard', title: 'Surveillance', icon: Video },
  { id: 'tag-incident', title: 'Report', icon: FileText },
  { id: 'incident-history', title: 'History', icon: Clock },
  { id: 'chat', title: 'Chats', icon: MessageSquare },
  { id: 'settings', title: 'Settings', icon: Settings },
  { id: 'blacklist', title: 'Blacklist', icon: XCircle },
  // Extra on the web: the phone reaches the team-lead screen from the dashboard.
  { id: 'my-leadership', title: 'My Team', icon: Star },
];
const PARENTS: Record<string, string> = { 'emergency-push': 'dashboard', notifications: 'dashboard' };

const SurveillanceSidebar: React.FC<SurveillanceSidebarProps> = (props) => (
  <RoleSidebar {...props} items={ITEMS} parents={PARENTS} roleTitle="Surveillance" HeaderIcon={Video} />
);

export default SurveillanceSidebar;