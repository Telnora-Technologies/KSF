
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
  // True after the server ended the session (it timed out or was ended by an Admin), so
  // the sign-in screen can say so instead of leaving the person guessing.
  sessionEnded?: boolean;
}

const initialState: AuthState = {
  user: null,
  token: null,
  isAuthenticated: false,
  selectedRole: null, // Initialize selectedRole
  remember: true,
  sessionEnded: false,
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
      state.sessionEnded = false;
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
    // The server refused a request because a password change is pending (403). Mark it,
    // so the app moves the person to the change-password screen even if it had lost track.
    passwordChangeRequired: state => {
      if (state.user) state.user.must_change_password = true;
    },
    // The person has chosen their own password after an Admin reset.
    passwordChangeCompleted: state => {
      if (state.user) state.user.must_change_password = false;
    },
    logout: state => {
      state.user = null;
      state.token = null;
      state.isAuthenticated = false;
      state.selectedRole = null; // Clear role on logout
      state.sessionEnded = false; // a deliberate sign-out is not news
    },
    // The server refused the pass (401): the session ended. Same as logging out, plus a
    // note so the sign-in screen can explain. Does nothing if nobody was signed in (a
    // late answer after a normal sign-out).
    sessionExpired: state => {
      if (!state.isAuthenticated) return;
      state.user = null;
      state.token = null;
      state.isAuthenticated = false;
      state.selectedRole = null;
      state.sessionEnded = true;
    },
  },
});

export const { loginSuccess, setSelectedRole, rolesRefreshed, passwordChangeCompleted, passwordChangeRequired, logout, sessionExpired } = authSlice.actions;
export default authSlice.reducer;