import axios from 'axios';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LoginResponse } from '../types';
import { extractRenewedToken } from '../utils/sessionRenewal';
import { FALLBACK_AVATAR_URL } from '../utils/userAvatar';
import { ACTING_ROLE_HEADER, noticeRoleChanged, toServerRoleName } from '../utils/actingRole';
import { DEVICE_ID_HEADER, getFinanceDeviceId, needsFinanceDeviceId } from '../utils/financeDevice';

// Release builds stay quiet: these lines (token events, every request URL) only help
// while developing, and cost time and logcat noise on a low-end phone.
const devLog = (...args: unknown[]) => {
  if (__DEV__) console.log(...args);
};

// A development build (Metro) must NEVER fall back to the live server: if its settings are lost (for example after the
// developer-menu Reload) it uses an address that cannot resolve, so requests fail harmlessly. Release builds are unchanged.
const API_HOST = process.env.EXPO_PUBLIC_API_HOST || (__DEV__ ? 'env-missing.invalid' : 'api.koinoniaspecialforces.site');
const API_PROTOCOL = process.env.EXPO_PUBLIC_API_PROTOCOL || 'https';

// Create an Axios instance with the base URL
// G7: no timeout at all used to mean a stalled or dropped connection left a
// screen spinning forever, with no way for the app to give up and tell the
// person something went wrong. 45s comfortably covers a slow-network photo/
// video upload while still eventually giving up on a truly stuck request.
export const apiClient = axios.create({
  baseURL: `${API_PROTOCOL}://${API_HOST}/api/v1`,
  timeout: 45000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export default apiClient;

// Token storage and helper functions. Uses SecureStore (Keychain/Keystore
// backed), not AsyncStorage — the bearer token grants full API access
// (including admin/gideon-gated endpoints once a role is selected), so it
// gets the same protection PIN storage already has, instead of sitting in
// plaintext on disk.
const TOKEN_KEY = 'authToken';
let cachedToken: string | undefined = undefined;
// The role being acted as, kept here so every request can carry it. Set from the store (state/store.ts).
let actingRole: string | undefined = undefined;
export const setActingRole = (role: string | null | undefined) => { actingRole = toServerRoleName(role); };
// Whether the current sign-in was made with "Remember me". A renewed token is saved the same way.
let rememberToken = true;

// One-time migration cleanup: installs from before the SecureStore switch
// left the real JWT sitting in plaintext AsyncStorage under this same key.
// That code path is never read from again, so without this the stale token
// would otherwise linger in plaintext indefinitely.
AsyncStorage.removeItem(TOKEN_KEY).catch(() => {});

// `remember` controls whether the token survives an app cold start. When
// false (the "Remember me" checkbox is unchecked), the token is kept only
// in memory for the current app session and never written to SecureStore —
// the user has to log in again next launch.
export const setAuthToken = async (token: string, remember: boolean = true) => {
    try {
        cachedToken = token;
        rememberToken = remember;
        if (remember) {
            await SecureStore.setItemAsync(TOKEN_KEY, token);
        } else {
            await SecureStore.deleteItemAsync(TOKEN_KEY);
        }
        devLog('✅ Token saved successfully');
    } catch (err) {
        devLog('❌ Error saving token:', err);
    }
};

export const clearAuthToken = async () => {
    try {
        cachedToken = undefined;
        await SecureStore.deleteItemAsync(TOKEN_KEY);
        devLog('🗑️ Token cleared');
    } catch (err) {
        devLog('❌ Error clearing token:', err);
    }
};

export const getStoredAuthToken = async (): Promise<string | undefined> => {
    if (cachedToken) {
        devLog('🔑 Using cached token');
        return cachedToken;
    }
    try {
        const t = await SecureStore.getItemAsync(TOKEN_KEY);
        cachedToken = t ?? undefined;
        devLog('🔑 Token retrieved from storage:', !!t);
        return t ?? undefined;
    } catch (err) {
        devLog('❌ Error retrieving token:', err);
        return undefined;
    }
};

// Axios request interceptor to inject Authorization header from cache/storage
apiClient.interceptors.request.use(async (config) => {
    try {
        if (!config.headers) config.headers = {} as any;
        const token = cachedToken || await SecureStore.getItemAsync(TOKEN_KEY) || undefined;

        devLog('📡 API Request:', config.method?.toUpperCase(), config.url);

        // The role the person is acting as (their hat); an old server ignores this header.
        if (actingRole) {
            (config.headers as any)[ACTING_ROLE_HEADER] = actingRole;
        }

        // The Finance phone id: Finance, Assistant, Guide and Tutor calls only. Never logged.
        if (needsFinanceDeviceId(config.url)) {
            const deviceId = await getFinanceDeviceId();
            if (deviceId) (config.headers as any)[DEVICE_ID_HEADER] = deviceId;
        }

        if (token) {
            cachedToken = token;
            (config.headers as any)['Authorization'] = `Bearer ${token}`;
        }
    } catch (e) {
        devLog('❌ Interceptor error:', e);
    }
    return config;
}, (error) => {
    return Promise.reject(error);
});

// The server sends a fresh sign-in pass when the current one is getting old. Swap it in
// (only while a pass is held: a person who has just signed out must not be signed back in).
const swapInRenewedToken = (headers: unknown) => {
    const fresh = extractRenewedToken(headers);
    if (fresh && cachedToken && fresh !== cachedToken) {
        setAuthToken(fresh, rememberToken);
    }
};

// Response interceptor for logging and for renewed sign-in passes
apiClient.interceptors.response.use(
    (response) => {
        swapInRenewedToken(response.headers);
        return response;
    },
    (error) => {
        devLog('❌ API Error:', error.config?.url, 'Status:', error.response?.status);
        swapInRenewedToken(error.response?.headers);
        // The hat the phone sends is no longer one of the person's roles: check the roles again (once, never in a loop).
        noticeRoleChanged(error.response?.status, error.response?.data?.message);
        if (error.response?.status === 401) {
            clearAuthToken();
        }
        return Promise.reject(error);
    }
);

/**
 * apiLogin remains here as it's the entry point that initializes the auth state
 * outside of the RTK Query lifecycle (though it could be migrated later).
 */
export const apiLogin = async (username: string, password: string, remember: boolean = true): Promise<LoginResponse> => {
    try {
        const response = await apiClient.post('/auth/login', { user_name: username, password });
        const payload = response.data?.data || response.data;
        const { token } = payload;
        if (token) {
            await setAuthToken(token, remember);
        }
        // Transform raw API user to match frontend User type
        const rawUser = payload.user;
        if (rawUser) {
            const units = Array.isArray(rawUser.units)
                ? rawUser.units.map((uu: any) => ({ id: uu.unit?.id ?? uu.unit_id, name: uu.unit?.name ?? 'Unit' }))
                : [];
            payload.user = {
                ...rawUser,
                id: String(rawUser.id),
                name: rawUser.name || `${rawUser.firstname || ''} ${rawUser.lastname || ''}`.trim(),
                role: rawUser.roles?.[0]?.role?.name?.toLowerCase().replace(/\s+/g, '_') || null,
                roles: (rawUser.roles || []).map((r: any) =>
                    r.role?.name?.toLowerCase().replace(/\s+/g, '_')
                ).filter(Boolean),
                avatar: rawUser.avatar || rawUser.photo || FALLBACK_AVATAR_URL,
                details: rawUser.details || rawUser.user_name,
                units,
            };
        }
        return payload;
    } catch (error: any) {
        devLog('❌ Login failed:', error.response?.data || error.message);
        throw new Error(error.response?.data?.message || 'Authentication failed');
    }
};
