import React from 'react';
import { LayoutGrid, ArrowDownCircle, ArrowUpCircle, BookOpen, Landmark, PiggyBank, Receipt, BarChart3, ListChecks, History, MessageSquare, Settings, HandCoins, Scale, ShieldAlert, FileText, Armchair } from 'lucide-react';
import RoleSidebar, { RoleNavItem } from './RoleSidebar';

interface FinanceSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  currentPage: string;
  onPageChange: (page: string) => void;
}

// The Faithful Steward's pages. The same list is on the phone (frontend/app/(app)/_layout.tsx, role "finance").
const ITEMS: RoleNavItem[] = [
  { id: 'dashboard', title: 'Dashboard', icon: LayoutGrid },
  { id: 'warnings', title: 'Warnings', icon: ShieldAlert },
  { id: 'money-in', title: 'Money in', icon: ArrowDownCircle },
  { id: 'payments', title: 'Payments', icon: ArrowUpCircle },
  { id: 'advances', title: 'Advances', icon: HandCoins },
  { id: 'ledger', title: 'Ledger', icon: BookOpen },
  { id: 'documents', title: 'Documents', icon: FileText },
  { id: 'accounts', title: 'Accounts', icon: Landmark },
  { id: 'budgets', title: 'Budgets', icon: PiggyBank },
  { id: 'reconcile', title: 'Reconciliation', icon: Scale },
  { id: 'receipts', title: 'Receipts to chase', icon: Receipt },
  { id: 'reports', title: 'Reports', icon: BarChart3 },
  { id: 'setup', title: 'Categories & rules', icon: ListChecks },
  { id: 'audit', title: 'Audit trail', icon: History },
  { id: 'seat', title: 'Seat', icon: Armchair },
  { id: 'chat', title: 'Chats', icon: MessageSquare },
  { id: 'settings', title: 'Settings', icon: Settings },
];
const PARENTS: Record<string, string> = { notifications: 'dashboard' };

const FinanceSidebar: React.FC<FinanceSidebarProps> = (props) => (
  <RoleSidebar {...props} items={ITEMS} parents={PARENTS} roleTitle="Finance (the Faithful Steward)" HeaderIcon={Landmark} />
);

export default FinanceSidebar;
