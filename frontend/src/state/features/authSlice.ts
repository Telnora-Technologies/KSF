
import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { User, UserRole } from '../../types';

export interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  selectedRole: UserRole | null; // Add selectedRole
  // Whether the user opted to stay logged in across app restarts. Drives
  // whether store.ts persists this slice at all — see stripTokenTransform.
  remember: boolean;
}

const initialState: AuthState = {
  user: null,
  token: null,
  isAuthenticated: false,
  selectedRole: null, // Initialize selectedRole
  remember: true,
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    loginSuccess: (state, action: PayloadAction<{ user: User; token: string; remember?: boolean }>) => {
      state.user = action.payload.user;
      state.token = action.payload.token;
      state.isAuthenticated = true;
      state.selectedRole = null; // Reset role on new login
      state.remember = action.payload.remember ?? true;
    },
    setSelectedRole: (state, action: PayloadAction<UserRole>) => {
      state.selectedRole = action.payload;
    },
    // The server re-reads a person's roles on every request, but the app only
    // got them at login. This applies a fresh list (roster roles come and go
    // as operations start and end). If the role currently being used is gone,
    // fall back to another one; with none left, selectedRole becomes null and
    // the app layout sends the user back to the role selector.
    rolesRefreshed: (state, action: PayloadAction<UserRole[]>) => {
      if (!state.user) return;
      const next = action.payload;
      const current = state.user.roles || [];
      const same = next.length === current.length && next.every(r => current.includes(r));
      if (same) return;
      state.user.roles = next;
      state.user.role = (next[0] ?? 'team_member') as UserRole;
      if (state.selectedRole && !next.includes(state.selectedRole)) {
        state.selectedRole = next.length > 0 ? next[0] : null;
      }
    },
    setActiveUnit: (state, action: PayloadAction<number>) => {
      if (state.user) {
        state.user.activeUnitId = action.payload;
      }
    },
    logout: state => {
      state.user = null;
      state.token = null;
      state.isAuthenticated = false;
      state.selectedRole = null; // Clear role on logout
    },
  },
});

export const { loginSuccess, setSelectedRole, rolesRefreshed, setActiveUnit, logout } = authSlice.actions;
export default authSlice.reducer;