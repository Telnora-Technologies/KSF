import React, { createContext, useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { User, AuthContextType } from '../types';
import { authApi, apiClient, userApi } from '../services/api';
import { setActingRole, setRoleChangedHandler } from '../utils/actingRole';

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

// The only roles this dashboard knows how to show. Mirrors the phone app's
// RoleSelectorScreen: a person with none of these (not currently rostered on
// a running operation) still logs in - they land on a "not on an active
// operation" state instead of being refused at the login step.
const ALLOWED_ROLES: User['roles'] = [
  'admin', 'surveillance', 'access_control', 'transport_lead', 'transport_dispatcher',
  'transport_coordinator', 'gideon', 'crowd_control', 'traffic_unit', 'quick_response',
  'monitoring_evaluation', 'transport_conductor', 'inventory', 'secretariat', 'finance',
];

function extractAllowedRoles(apiUser: any): User['roles'] {
  let userRoles: string[] = [];
  if (Array.isArray(apiUser.roles)) {
    userRoles = apiUser.roles
      .map((r: any) => r.role && r.role.name ? r.role.name.toLowerCase() : null)
      .filter(Boolean);
  } else if (apiUser.role && apiUser.role.name) {
    userRoles = [apiUser.role.name.toLowerCase()];
  }
  return ALLOWED_ROLES.filter((r) => userRoles.includes(r));
}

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
    setActingRole(undefined); // a new sign-in starts with no hat until a role is picked

    try {
      console.log('Attempting login for user:', username);
      
      const response = await authApi.login({
        user_name: username,
        password: password
      });

      console.log('Login response:', response);

      if (response.success && response.data.token && response.data.user) {
        const { token, user: apiUser } = response.data;


        const allowedRoles = extractAllowedRoles(apiUser);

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

        if (allowedRoles.length === 1) {
          const selectedUser = { ...userData, selectedRole: allowedRoles[0] };
          setUser(selectedUser);
          storeAuthData(token, selectedUser, rememberMe);
          setActingRole(allowedRoles[0]); // before the page opens, so its first requests carry the right hat
          redirectToRole(allowedRoles[0]);
        } else {
          // Zero roles (not yet rostered on a running operation) or multiple
          // roles both land on the role selector - mirrors the phone app's
          // RoleSelectorScreen, which shows a "not on an active operation"
          // state instead of refusing the login outright.
          setNeedsRoleSelection(true);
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
      setActingRole(role); // before the page opens, so its first requests carry the right hat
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
    } else if (role === 'inventory') {
      navigate('/inventory');
    } else if (role === 'secretariat') {
      navigate('/secretariat');
    } else if (role === 'finance') {
      navigate('/finance');
    } else if (role === 'transport_conductor') {
      navigate('/conductor');
    }
  }, [navigate]);

  // Re-reads this person's roles from the server. Mirrors the phone app's
  // RoleRefreshContext "check again" - roles come and go with operations, so
  // someone with none right now may have just been rostered onto one.
  const refreshRoles = useCallback(async (): Promise<'same' | 'changed' | 'error'> => {
    if (!user) return 'error';
    try {
      const res = await userApi.getUserProfile();
      if (!res.success || !res.data) return 'error';
      const allowedRoles = extractAllowedRoles(res.data);

      const current = user.roles || [];
      const same = allowedRoles.length === current.length && allowedRoles.every((r) => current.includes(r));
      if (same) return 'same';

      const token = getStoredToken();
      const rememberMe = !!localStorage.getItem('ksf_auth_token');

      if (allowedRoles.length === 1) {
        const selectedUser = { ...user, roles: allowedRoles, selectedRole: allowedRoles[0] };
        setActingRole(allowedRoles[0]);
        setUser(selectedUser);
        setNeedsRoleSelection(false);
        if (token) storeAuthData(token, selectedUser, rememberMe);
        redirectToRole(allowedRoles[0]);
      } else {
        const updatedUser = { ...user, roles: allowedRoles, selectedRole: undefined };
        setActingRole(undefined);
        setUser(updatedUser);
        setNeedsRoleSelection(true);
        if (token) storeAuthData(token, updatedUser, rememberMe);
      }
      return 'changed';
    } catch {
      return 'error';
    }
  }, [user, getStoredToken, storeAuthData, redirectToRole]);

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
    setActingRole(undefined);
    clearAuthData();
    setUser(null);
    setNeedsRoleSelection(false);
    apiClient.clearToken();
    window.location.href = '/login';
  }, [clearAuthData]);

  // The hat (the role this tab is acting as) is kept in memory for the requests: it follows the picked role of THIS
  // tab, not whatever another open tab last saved.
  useEffect(() => {
    if (user) setActingRole(user.selectedRole);
  }, [user?.selectedRole, user?.id]);

  // When the server says the hat is no longer one of the person's roles, read the roles again.
  useEffect(() => {
    setRoleChangedHandler(() => refreshRoles());
    return () => setRoleChangedHandler(null);
  }, [refreshRoles]);

  // Check for existing authentication on mount
  useEffect(() => {
    const token = getStoredToken();
    const userData = getStoredUser();
    
    if (token && userData) {
      apiClient.setToken(token);
      setUser(userData);
      
      // Check if user has selected role or needs to select one (zero roles -
      // not on an active operation right now - lands here too, same as > 1)
      if (userData.roles.length !== 1 && !userData.selectedRole) {
        setNeedsRoleSelection(true);
      } else if (userData.selectedRole) {
        setNeedsRoleSelection(false);
      }
    }
    
    setIsLoading(false);
  }, [getStoredToken, getStoredUser]);

  // "I'm here": about once a minute while a dashboard tab is open and visible, so
  // the server can show this person as Online (it counts someone online for 3
  // minutes after the last beat). Nothing is stored. A hidden tab sends nothing.
  useEffect(() => {
    if (!user) return;
    const beat = () => {
      if (document.visibilityState !== 'visible') return;
      apiClient.sendHeartbeat().catch(() => undefined);
    };
    beat();
    const timer = window.setInterval(beat, 60000);
    document.addEventListener('visibilitychange', beat);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', beat);
    };
  }, [user?.id]);

  const value: AuthContextType = {
    user,
    login,
    selectRole,
    setActiveUnit,
    logout,
    isLoading,
    isAuthenticated: !!user,
    needsRoleSelection,
    refreshRoles,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};
