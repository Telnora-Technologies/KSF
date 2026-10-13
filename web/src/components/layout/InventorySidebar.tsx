import React from 'react';
import { LayoutGrid, Users, Package, ClipboardList, BarChart3, MessageSquare, Settings } from 'lucide-react';
import RoleSidebar, { RoleNavItem } from './RoleSidebar';

interface InventorySidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentPage: string;
  onPageChange: (page: string) => void;
}

// The Guardian's pages: Dashboard, Items, Hand-out desk, Requests, Reports, Chats, Settings.
const ITEMS: RoleNavItem[] = [
  { id: 'dashboard', title: 'Dashboard', icon: LayoutGrid },
  { id: 'items', title: 'Items & stock', icon: Package },
  { id: 'people', title: 'Hand-out desk', icon: Users },
  { id: 'requests', title: 'Requests', icon: ClipboardList },
  { id: 'reports', title: 'Reports', icon: BarChart3 },
  { id: 'chat', title: 'Chats', icon: MessageSquare },
  { id: 'settings', title: 'Settings', icon: Settings },
];
const PARENTS: Record<string, string> = { notifications: 'dashboard' };

const InventorySidebar: React.FC<InventorySidebarProps> = (props) => (
  <RoleSidebar {...props} items={ITEMS} parents={PARENTS} roleTitle="Inventory" HeaderIcon={Package} />
);

export default InventorySidebar;
