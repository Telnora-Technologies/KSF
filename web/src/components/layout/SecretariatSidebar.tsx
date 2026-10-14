import React from 'react';
import { LayoutGrid, CalendarDays, FileText, ListChecks, PenLine, Megaphone, Radio, Mail, Library, Archive, MessageSquare, Settings, ScrollText, ClipboardCheck, FolderOpen } from 'lucide-react';
import RoleSidebar, { RoleNavItem } from './RoleSidebar';

interface SecretariatSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentPage: string;
  onPageChange: (page: string) => void;
}

// The Secretary's pages: Today, Meetings, Minutes, Actions, Letters, Notices, Register, Library, Operation File, Chats, Settings.
const ITEMS: RoleNavItem[] = [
  { id: 'dashboard', title: 'Today', icon: LayoutGrid },
  { id: 'meetings', title: 'Meetings', icon: CalendarDays },
  { id: 'minutes', title: 'Minutes', icon: FileText },
  { id: 'actions', title: 'Actions', icon: ListChecks },
  { id: 'letters', title: 'Letters', icon: PenLine },
  { id: 'notices', title: 'Notices', icon: Megaphone },
  { id: 'announce', title: 'Announce to everyone', icon: Radio },
  { id: 'register', title: 'Register', icon: Mail },
  { id: 'matters', title: 'Matters', icon: FolderOpen },
  { id: 'attendance', title: 'Attendance', icon: ClipboardCheck },
  { id: 'library', title: 'Library', icon: Library },
  { id: 'operation-file', title: 'Operation File', icon: Archive },
  { id: 'chat', title: 'Chats', icon: MessageSquare },
  { id: 'settings', title: 'Settings', icon: Settings },
];
const PARENTS: Record<string, string> = { notifications: 'dashboard' };

const SecretariatSidebar: React.FC<SecretariatSidebarProps> = (props) => (
  <RoleSidebar {...props} items={ITEMS} parents={PARENTS} roleTitle="Secretariat" HeaderIcon={ScrollText} />
);

export default SecretariatSidebar;
