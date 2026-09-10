import React from 'react';
import { LogOut, User, Settings, Bell, Menu } from 'lucide-react';
import { User as UserType } from '../../types';
import { useAuth } from '../../hooks/useAuth';
import Button from '../ui/Button';

interface HeaderProps {
  onMenuClick: () => void;
  isSidebarOpen: boolean;
  onLogout?: () => void;
  user?: UserType | null;
}

const Header: React.FC<HeaderProps> = ({ onMenuClick, isSidebarOpen, onLogout, user: propUser }) => {
  const { user, logout } = useAuth();
  const currentUser = propUser || user;
  const handleLogout = onLogout || logout;

  return (
    <header className="bg-gray-800 border-b border-gray-700 px-6 py-4 flex items-center justify-between">
      <div className="flex items-center space-x-4">
        <Button
          variant="ghost"
          size="sm"
          onClick={onMenuClick}
          className="lg:hidden"
        >
          <Menu className="w-5 h-5" />
        </Button>

        <div>
          <h1 className="text-xl font-bold text-white">Koinonia Security Force</h1>
          <p className="text-sm text-gray-400">Surveillance Dashboard</p>
        </div>
      </div>

      <div className="flex items-center space-x-4">
        <div className="hidden md:flex items-center space-x-4 text-sm text-gray-300">
          <span>
            {currentUser?.role === 'admin' ? 'Admin' : 
             currentUser?.role === 'surveillance' ? 'Operator' : 
             'Security Officer'}: {user?.firstName} {user?.lastName}
          </span>
          <span>Shift: 14:30 - 22:30</span>
          <Button
            variant="danger"
            size="sm"
            className="bg-error-600 hover:bg-error-700"
          >
            End Shift
          </Button>
        </div>

        <div className="flex items-center space-x-2">
          <Button variant="ghost" size="sm">
            <Bell className="w-4 h-4" />
          </Button>
          
          <Button variant="ghost" size="sm">
            <Settings className="w-4 h-4" />
          </Button>

          <div className="flex items-center space-x-2 pl-2 border-l border-gray-600">
            <Button variant="ghost" size="sm">
              <User className="w-4 h-4" />
            </Button>
            
            <Button
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              className="text-gray-400 hover:text-white"
            >
              <LogOut className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;