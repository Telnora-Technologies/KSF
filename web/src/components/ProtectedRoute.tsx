import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { UserRole } from '../types';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requiredRole?: UserRole;
  allowedRoles?: UserRole[];
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, requiredRole, allowedRoles }) => {
  const { isAuthenticated, user, isLoading, needsRoleSelection } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-500"></div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // Redirect to role selector if user needs to select a role
  if (needsRoleSelection) {
    return <Navigate to="/role-selector" replace />;
  }
  // Check role permissions
  const hasAccess = () => {
    if (!user) return false;
    
    // If specific role is required
    if (requiredRole) {
      return user.selectedRole === requiredRole;
    }
    
    // If multiple roles are allowed
    if (allowedRoles) {
      return user.selectedRole ? allowedRoles.includes(user.selectedRole) : false;
    }
    
    // Default: allow access
    return true;
  };

  if (!hasAccess()) {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-100 mb-4">Access Denied</h1>
          <p className="text-gray-400">
            You don't have permission to access this page. Your role: {user?.selectedRole}
          </p>
          <button
            onClick={() => window.location.href = '/role-selector'}
            className="mt-4 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700"
          >
            Select Different Role
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

export default ProtectedRoute;
