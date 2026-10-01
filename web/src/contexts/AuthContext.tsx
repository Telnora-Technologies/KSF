import React, { createContext, useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { User, AuthContextType } from '../types';
import { authApi, apiClient } from '../services/api';

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

interface AuthProviderProps {
  children: React.ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [needsRoleSelection, setNeedsRoleSelection] = useState(false);

  // Simulate JWT token storage and retrieval
  const getStoredToken = useCallback(() => {
    return localStorage.getItem('ksf_auth_token') || sessionStorage.getItem('ksf_auth_token');
  }, []);

  const getStoredUser = useCallback(() => {
    const userData = localStorage.getItem('ksf_user_data') || sessionStorage.getItem('ksf_user_data');
    return userData ? JSON.parse(userData) : null;
  }, []);

  const storeAuthData = useCallback((token: string, userData: User, rememberMe: boolean = false) => {
    if (rememberMe) {
      localStorage.setItem('ksf_auth_token', token);
      localStorage.setItem('ksf_user_data', JSON.stringify(userData));
    } else {
      sessionStorage.setItem('ksf_auth_token', token);
      sessionStorage.setItem('ksf_user_data', JSON.stringify(userData));
    }
  }, []);

  const clearAuthData = useCallback(() => {
    localStorage.removeItem('ksf_auth_token');
    localStorage.removeItem('ksf_user_data');
    sessionStorage.removeItem('ksf_auth_token');
    sessionStorage.removeItem('ksf_user_data');
  }, []);

  const login = useCallback(async (username: string, password: string, rememberMe: boolean = false) => {
    setIsLoading(true);

    try {
      console.log('Attempting login for user:', username);
      
      const response = await authApi.login({
        user_name: username,
        password: password
      });

      console.log('Login response:', response);

      if (response.success && response.data.token && response.data.user) {
        const { token, user: apiUser } = response.data;


        let userRoles: string[] = [];
        if (Array.isArray(apiUser.roles)) {
          userRoles = apiUser.roles
            .map((r: any) => r.role && r.role.name ? r.role.name.toLowerCase() : null)
            .filter(Boolean);
        } else if (apiUser.role && apiUser.role.name) {
          userRoles = [apiUser.role.name.toLowerCase()];
        }

        // Only allow these roles
        const allowedRoles: User['roles'] = [];
        if (userRoles.includes('admin')) allowedRoles.push('admin');
        if (userRoles.includes('surveillance')) allowedRoles.push('surveillance');
        if (userRoles.includes('access_control')) allowedRoles.push('access_control');
        if (userRoles.includes('transport_lead')) allowedRoles.push('transport_lead');
        if (userRoles.includes('transport_dispatcher')) allowedRoles.push('transport_dispatcher');
        if (userRoles.includes('transport_coordinator')) allowedRoles.push('transport_coordinator');
        if (userRoles.includes('gideon')) allowedRoles.push('gideon');
        if (userRoles.includes('crowd_control')) allowedRoles.push('crowd_control');
        if (userRoles.includes('traffic_unit')) allowedRoles.push('traffic_unit');
        if (userRoles.includes('quick_response')) allowedRoles.push('quick_response');
        if (userRoles.includes('monitoring_evaluation')) allowedRoles.push('monitoring_evaluation');
        if (userRoles.includes('transport_conductor')) allowedRoles.push('transport_conductor');

        if (allowedRoles.length === 0) {
          throw new Error(
            `Access denied. Your role(s) "${userRoles.join(', ') || 'none'}" are not authorized for this system. Required roles: admin, surveillance, access_control, transport_lead, transport_dispatcher, transport_coordinator, gideon, crowd_control, traffic_unit, quick_response, monitoring_evaluation, transport_conductor.`
          );
        }

        // Convert API user to our User type
        const units = Array.isArray(apiUser.units)
          ? apiUser.units.map((uu: any) => ({ id: uu.unit?.id ?? uu.unit_id, name: uu.unit?.name ?? 'Unit' }))
          : [];

        const userData: User = {
          id: apiUser.id.toString(),
          username: apiUser.user_name,
          email: `${apiUser.user_name}@koinonia-sf.mil`,
          roles: allowedRoles,
          firstName: apiUser.firstname,
          lastName: apiUser.lastname,
          contact: apiUser.contact,
          photo: apiUser.photo,
          units,
          activeUnitId: units.length > 0 ? units[0].id : undefined,
        };

        apiClient.setToken(token);
        storeAuthData(token, userData, rememberMe);
        setUser(userData);

        if (allowedRoles.length > 1) {
          setNeedsRoleSelection(true);
        } else {
          const selectedUser = { ...userData, selectedRole: allowedRoles[0] };
          setUser(selectedUser);
          storeAuthData(token, selectedUser, rememberMe);
          redirectToRole(allowedRoles[0]);
        }
      } else {
        throw new Error('Login failed - invalid response from server');
      }
    } catch (error) {
      if (error instanceof Error) {
        if (error.message.includes('ECONNREFUSED') || error.message.includes('fetch')) {
          throw new Error('Cannot connect to server. Please ensure the backend API server is running on port 1000.');
        } else if (error.message.includes('500 Internal Server Error')) {
          throw new Error('Server error occurred. Please try again or contact administrator.');
        } else if (error.message.includes('401') || error.message.includes('Unauthorized')) {
          throw new Error('Invalid username or password. Please try again.');
        } else if (error.message.includes('403') || error.message.includes('Forbidden')) {
          throw new Error('Access denied. You do not have permission to use this system.');
        } else {
          throw new Error(error.message);
        }
      } else {
        throw new Error('An unexpected error occurred. Please try again.');
      }
    } finally {
      setIsLoading(false);
    }
  }, [storeAuthData]);


  const selectRole = useCallback((role: Exclude<User['selectedRole'], undefined>) => {
    if (user && user.roles.includes(role)) {
      const updatedUser = { ...user, selectedRole: role };
      setUser(updatedUser);
      setNeedsRoleSelection(false);
      
      // Update stored user data
      const token = getStoredToken();
      if (token) {
        const rememberMe = !!localStorage.getItem('ksf_auth_token');
        storeAuthData(token, updatedUser, rememberMe);
      }
      
      redirectToRole(role);
    }
  }, [user, getStoredToken, storeAuthData]);

  const redirectToRole = useCallback((role: User['selectedRole']) => {
    if (!role) return;
    if (role === 'admin') {
      navigate('/admin');
    } else if (role === 'surveillance') {
      navigate('/surveillance');
    } else if (role === 'access_control') {
      navigate('/access-control');
    } else if (role === 'transport_lead' || role === 'transport_dispatcher') {
      navigate('/transport');
    } else if (role === 'transport_coordinator') {
      navigate('/coordinator');
    } else if (role === 'gideon') {
      navigate('/gideon');
    } else if (role === 'crowd_control') {
      navigate('/crowd-control');
    } else if (role === 'traffic_unit') {
      navigate('/traffic-unit');
    } else if (role === 'quick_response') {
      navigate('/quick-response');
    } else if (role === 'monitoring_evaluation') {
      navigate('/m-and-e');
    } else if (role === 'transport_conductor') {
      navigate('/conductor');
    }
  }, [navigate]);

  const setActiveUnit = useCallback((unitId: number) => {
    if (!user) return;
    const updatedUser = { ...user, activeUnitId: unitId };
    setUser(updatedUser);
    const token = getStoredToken();
    if (token) {
      const rememberMe = !!localStorage.getItem('ksf_auth_token');
      storeAuthData(token, updatedUser, rememberMe);
    }
  }, [user, getStoredToken, storeAuthData]);

  const logout = useCallback(() => {
    clearAuthData();
    setUser(null);
    setNeedsRoleSelection(false);
    apiClient.clearToken();
    window.location.href = '/login';
  }, [clearAuthData]);

  // Check for existing authentication on mount
  useEffect(() => {
    const token = getStoredToken();
    const userData = getStoredUser();
    
    if (token && userData) {
      apiClient.setToken(token);
      setUser(userData);
      
      // Check if user has selected role or needs to select one
      if (userData.roles.length > 1 && !userData.selectedRole) {
        setNeedsRoleSelection(true);
      } else if (userData.selectedRole) {
        setNeedsRoleSelection(false);
      }
    }
    
    setIsLoading(false);
  }, [getStoredToken, getStoredUser]);

  const value: AuthContextType = {
    user,
    login,
    selectRole,
    setActiveUnit,
    logout,
    isLoading,
    isAuthenticated: !!user,
    needsRoleSelection,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};
