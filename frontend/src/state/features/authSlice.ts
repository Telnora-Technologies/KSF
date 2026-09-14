
import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { User, UserRole } from '../../types';

export interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  selectedRole: UserRole | null; // Add selectedRole
}

const initialState: AuthState = {
  user: null,
  token: null,
  isAuthenticated: false,
  selectedRole: null, // Initialize selectedRole
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    loginSuccess: (state, action: PayloadAction<{ user: User; token: string }>) => {
      state.user = action.payload.user;
      state.token = action.payload.token;
      state.isAuthenticated = true;
      state.selectedRole = null; // Reset role on new login
    },
    setSelectedRole: (state, action: PayloadAction<UserRole>) => {
      state.selectedRole = action.payload;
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

export const { loginSuccess, setSelectedRole, setActiveUnit, logout } = authSlice.actions;
export default authSlice.reducer;