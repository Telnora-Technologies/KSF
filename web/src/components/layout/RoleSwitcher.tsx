import React, { useState, useRef, useEffect } from 'react';
import { Shield, Eye, DoorOpen, Truck, Radio, MapPin, Check, ChevronDown, Crosshair, Users, Siren, Zap, ClipboardCheck, Package, ScrollText, Landmark } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { User } from '../../types';
import { cn } from '../../utils/cn';

interface RoleSwitcherProps {
  dark?: boolean;
}

type Role = Exclude<User['selectedRole'], undefined>;

const ROLE_INFO: Record<Role, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  admin: { label: 'Administrator', icon: Shield },
  surveillance: { label: 'Surveillance', icon: Eye },
  access_control: { label: 'Access Control', icon: DoorOpen },
  transport_lead: { label: 'Transport Lead', icon: Truck },
  transport_dispatcher: { label: 'Dispatcher', icon: Radio },
  transport_coordinator: { label: 'Coordinator', icon: MapPin },
  transport_conductor: { label: 'Conductor', icon: Truck },
  gideon: { label: 'Gideon', icon: Crosshair },
  crowd_control: { label: 'Crowd Control', icon: Users },
  traffic_unit: { label: 'Traffic Unit', icon: Siren },
  quick_response: { label: 'Quick Response', icon: Zap },
  monitoring_evaluation: { label: 'M & E', icon: ClipboardCheck },
  inventory: { label: 'Inventory', icon: Package },
  secretariat: { label: 'Secretariat', icon: ScrollText },
  finance: { label: 'Finance', icon: Landmark },
};

const RoleSwitcher: React.FC<RoleSwitcherProps> = ({ dark = false }) => {
  const { user, selectRole } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const roles = user?.roles || [];
  if (roles.length <= 1) return null;

  const activeRole = user?.selectedRole;
  const ActiveIcon = activeRole ? ROLE_INFO[activeRole].icon : Shield;

  return (
    <div className="relative" ref={containerRef}>
      <button
        onClick={() => setIsOpen((prev) => !prev)}
        data-tour="header.role_switch"
        className={cn(
          'flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors',
          dark ? 'hover:bg-gray-800 text-gray-300' : 'hover:bg-gray-100 text-gray-700'
        )}
        title="Switch role"
      >
        <ActiveIcon className="w-4 h-4" />
        <span className="max-w-[10rem] truncate">{activeRole ? ROLE_INFO[activeRole].label : 'Switch Role'}</span>
        <ChevronDown className="w-3.5 h-3.5" />
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-56 bg-white rounded-lg border border-gray-200 shadow-lg z-50 overflow-hidden">
          <div className="px-4 py-2 border-b border-gray-100">
            <span className="text-xs font-semibold uppercase tracking-wide text-gray-400">My Roles</span>
          </div>
          {roles.map((role) => {
            const info = ROLE_INFO[role];
            const RoleIcon = info.icon;
            return (
              <button
                key={role}
                onClick={() => {
                  setIsOpen(false);
                  if (role !== activeRole) selectRole(role);
                }}
                className="w-full flex items-center justify-between px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <RoleIcon className="w-4 h-4 text-gray-500" />
                  {info.label}
                </span>
                {role === activeRole && <Check className="w-4 h-4 text-green-600" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default RoleSwitcher;
