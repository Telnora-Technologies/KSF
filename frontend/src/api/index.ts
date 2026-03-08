import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
    User, 
    UserRole, 
    Unit, 
    SubUnit,
    Department,
    Region,
    Workforce,
    NewWorkforcePayload,
    NewRegionPayload,
    NewDepartmentPayload
} from '../types';

import { MockUser, Operation } from './data'; 

// Create an Axios instance with the base URL
export const apiClient = axios.create({
  baseURL: 'https://api.koinoniaspecialforces.com/api/v1',
  headers: {
    'Content-Type': 'application/json',
  },
});

export default apiClient;

// Token storage and helper functions
const TOKEN_KEY = 'authToken';
let cachedToken: string | undefined = undefined;

export const setAuthToken = async (token: string) => {
    try {
        cachedToken = token;
        await AsyncStorage.setItem(TOKEN_KEY, token);
        console.log('✅ Token saved successfully');
    } catch (err) {
        console.log('❌ Error saving token:', err);
    }
};

export const clearAuthToken = async () => {
    try {
        cachedToken = undefined;
        await AsyncStorage.removeItem(TOKEN_KEY);
        console.log('🗑️ Token cleared');
    } catch (err) {
        console.log('❌ Error clearing token:', err);
    }
};

export const getStoredAuthToken = async (): Promise<string | undefined> => {
    if (cachedToken) {
        console.log('🔑 Using cached token');
        return cachedToken;
    }
    try {
        const t = await AsyncStorage.getItem(TOKEN_KEY);
        cachedToken = t ?? undefined;
        console.log('🔑 Token retrieved from storage:', !!t);
        return t ?? undefined;
    } catch (err) {
        console.log('❌ Error retrieving token:', err);
        return undefined;
    }
};

// Axios request interceptor to inject Authorization header from cache/storage
apiClient.interceptors.request.use(async (config) => {
    try {
        if (!config.headers) config.headers = {} as any;
        const token = cachedToken || await AsyncStorage.getItem(TOKEN_KEY);
        
        console.log('📡 API Request:', config.method?.toUpperCase(), config.url);
        console.log('🔑 Token exists:', !!token);
        
        if (token) {
            cachedToken = token;
            (config.headers as any)['Authorization'] = `Bearer ${token}`;
            console.log('✅ Authorization header added');
        } else {
            console.log('⚠️ No token available for request');
        }
    } catch (e) {
        console.log('❌ Interceptor error:', e);
    }
    return config;
}, (error) => {
    console.log('❌ Request interceptor error:', error);
    return Promise.reject(error);
});

// Response interceptor for logging
apiClient.interceptors.response.use(
    (response) => {
        console.log('✅ API Response:', response.config.url, 'Status:', response.status);
        return response;
    },
    (error) => {
        console.log('❌ API Error:', error.config?.url, 'Status:', error.response?.status);
        console.log('❌ Error message:', error.response?.data?.message || error.message);
        return Promise.reject(error);
    }
);

export interface Role {
    id: number;
    name: string;
}

export interface NewUserPayload {
    firstname: string;
    lastname: string;
    user_name: string;
    password?: string;
    contact?: string;
    photo?: string;
    roles: number[];
}

export interface Zone {
    id: number;
    name: string;
    zone: string;
    is_restricted: boolean;
}

export interface NewOperationPayload {
    name: string;
    venue: string;
    event_date: string;
    operational_zone_id: number;
}

export interface NewVipUserPayload {
    first_name: string;
    last_name: string;
    contact: string;
    photo?: string; // base64 encoded
    pass_number?: string; // auto-generated if not provided
    access_level: 'VIP' | 'SPECIAL' | 'ALL_ACCESS';
    area_access: string[];
    start_time: string; // ISO 8601 format
    end_time: string; // ISO 8601 format
    sponsor?: string;
}

export interface NewZonePayload {
    name: string;
    zone: string;
}

// ========================================================================
// AUTHENTICATION
// ========================================================================

interface LoginResponse {
  token: string;
  user: User;
}

export const apiLogin = async (username: string, password: string): Promise<LoginResponse> => {
  try {
    console.log('🔐 Attempting login for user:', username);
    
    const response = await apiClient.post('/auth/login', {
      user_name: username.trim(),
      password: password.trim(),
    });

    const responseData = response.data;

    if (!responseData.success || !responseData.data) {
      throw new Error(responseData.message || 'Login failed. Please try again.');
    }

    const { user: apiUser, token } = responseData.data;

    if (!apiUser.roles || apiUser.roles.length === 0) {
      throw new Error('User has no assigned roles.');
    }
    
    const userRoles = apiUser.roles.map(
        (r: any) => r.role.name.toLowerCase().replace(/\s+/g, '_')
    ) as UserRole[];
    
    const primaryRole = userRoles[0];

    // Extract unit info from API response
    const userUnit = apiUser.units && apiUser.units.length > 0 ? apiUser.units[0].unit : null;
    const userSubUnit = apiUser.sub_units && apiUser.sub_units.length > 0 ? apiUser.sub_units[0].sub_unit : null;

    const formattedUser: User = {
      id: apiUser.id.toString(),
      name: `${apiUser.firstname} ${apiUser.lastname}`,
      roles: userRoles,
      role: primaryRole,
      avatar: apiUser.photo || `https://i.pravatar.cc/150?u=${apiUser.id}`,
      details: apiUser.user_name,
      unit: userUnit ? {
        id: userUnit.id,
        name: userUnit.name,
        description: userUnit.description || '',
        created_at: userUnit.created_at || new Date().toISOString(),
        updated_at: userUnit.updated_at || new Date().toISOString(),
        created_by: userUnit.created_by || 0,
        user_count: userUnit.user_count || 0,
      } : undefined,
      subUnit: userSubUnit ? {
        id: userSubUnit.id,
        name: userSubUnit.name,
        description: userSubUnit.description || '',
        unit_id: userSubUnit.unit_id || 0,
        unit: userUnit ? {
          id: userUnit.id,
          name: userUnit.name,
          description: userUnit.description || '',
          created_at: userUnit.created_at || new Date().toISOString(),
          updated_at: userUnit.updated_at || new Date().toISOString(),
          created_by: userUnit.created_by || 0,
          user_count: userUnit.user_count || 0,
        } : {
          id: 0,
          name: '',
          description: '',
          created_at: '',
          updated_at: '',
          created_by: 0,
          user_count: 0,
        },
        created_at: userSubUnit.created_at || new Date().toISOString(),
        updated_at: userSubUnit.updated_at || new Date().toISOString(),
        created_by: userSubUnit.created_by || 0,
        user_count: userSubUnit.user_count || 0,
      } : undefined,
    };
    
    await setAuthToken(token);
    console.log('✅ Login successful for:', formattedUser.name);

    return {
        token,
        user: formattedUser,
    };
  } catch (error) {
    console.log('❌ Login error:', error);
    if (axios.isAxiosError(error) && error.response) {
      throw new Error(error.response.data.message || 'An error occurred during login.');
    }
    throw new Error('An unknown error occurred. Please check your network connection.');
  }
};

// ========================================================================
// ADMIN - DASHBOARD
// ========================================================================

export const getAdminDashboardStats = async () => {
    console.log('📊 Fetching dashboard stats...');
    try {
        const [usersResponse, operationsResponse] = await Promise.all([
            apiClient.get('/admin/users'),
            apiClient.get('/operations'),
        ]);

        const usersData = usersResponse.data.data || [];
        const operationsData: Operation[] = operationsResponse.data.data || [];
        
        const totalIncidents = operationsData.reduce((sum, op) => sum + (op.incidentCount || 0), 0);

        console.log('✅ Dashboard stats fetched:', { users: usersData.length, operations: operationsData.length, incidents: totalIncidents });

        return {
            activeUsers: usersData.length,
            operations: operationsData.length,
            incidents: totalIncidents,
        };
    } catch (error) {
        console.log('❌ Dashboard stats error:', error);
        if (axios.isAxiosError(error) && error.response) {
            throw new Error(error.response.data.message || 'Failed to fetch dashboard data.');
        }
        throw new Error('An unknown error occurred while fetching dashboard data.');
    }
};

// ========================================================================
// ADMIN - USER MANAGEMENT
// ========================================================================

export const apiGetAllUsers = async (): Promise<User[]> => {
    console.log('👥 Fetching all users...');
    try {
        const response = await apiClient.get('/admin/users');
        const apiUsers = response.data.data || [];

        console.log('✅ Users fetched:', apiUsers.length);

        return apiUsers.map((apiUser: any): User => {
            const primaryRole = (apiUser.roles && apiUser.roles.length > 0)
                ? apiUser.roles[0].role.name.toLowerCase().replace(/\s+/g, '_')
                : 'team_member';

            const unit = apiUser.units && apiUser.units.length > 0 ? apiUser.units[0].unit : undefined;
            const subUnit = apiUser.sub_units && apiUser.sub_units.length > 0 ? apiUser.sub_units[0].sub_unit : undefined;

            return {
                id: apiUser.id.toString(),
                name: `${apiUser.firstname} ${apiUser.lastname}`,
                role: primaryRole as UserRole,
                roles: (apiUser.roles || []).map((r: any) => r.role?.name?.toLowerCase().replace(/\s+/g, '_')).filter(Boolean) as UserRole[],
                avatar: apiUser.photo || `https://i.pravatar.cc/150?u=${apiUser.id}`,
                details: apiUser.user_name,
                unit: unit,
                subUnit: subUnit,
                last_login: apiUser.last_login,
            };
        });
    } catch (error) {
        console.log('❌ Get users error:', error);
        if (axios.isAxiosError(error) && error.response) {
            throw new Error(error.response.data.message || 'Failed to fetch users.');
        }
        throw new Error('An unknown error occurred while fetching users.');
    }
};

export const apiGetRoles = async (): Promise<Role[]> => {
    console.log('🎭 Fetching roles...');
    try {
        const response = await apiClient.get('/auth/roles');
        console.log('✅ Roles fetched:', response.data.data?.length || 0);
        return response.data.data || [];
    } catch (error) {
        console.log('❌ Get roles error:', error);
        throw new Error('Failed to fetch roles.');
    }
};

export const apiCreateUser = async (userData: NewUserPayload): Promise<any> => {
    console.log('➕ Creating new user:', userData.user_name);
    try {
        const response = await apiClient.post('/admin/register', userData);
        console.log('✅ User created successfully');
        return response.data;
    } catch (error) {
        console.log('❌ Create user error:', error);
        if (axios.isAxiosError(error) && error.response) {
            throw new Error(error.response.data.message || 'Failed to create user.');
        }
        throw new Error('An unknown error occurred while creating the user.');
    }
};

export const apiUpdateUser =  async (userId: number, userData: Partial<NewUserPayload>): Promise<any> => {
    console.log('✏️ Updating user ID:', userId);
    try {
        const response = await apiClient.patch(`/admin/users/${userId}/roles`, userData);
        console.log('✅ User updated successfully');
        return response.data;
    } catch (error) {
        console.log('❌ Update user error:', error);
        if (axios.isAxiosError(error) && error.response) {
            throw new Error(error.response.data.message || 'Failed to update user.');
        }
        throw new Error('An unknown error occurred while updating the user.');
    }
}

export const apiCreateVipUser = async (userData: NewVipUserPayload): Promise<any> => {
    console.log('➕ Creating VIP user:', `${userData.first_name} ${userData.last_name}`);
    try {
        const response = await apiClient.post('/access_control/vip-passes', userData);
        console.log('✅ VIP user created successfully');
        return response.data;
    } catch (error) {
        console.log('❌ Create VIP user error:', error);
        if (axios.isAxiosError(error) && error.response) {
            throw new Error(error.response.data.message || 'Failed to create VIP user.');
        }
        throw new Error('An unknown error occurred while creating the VIP user.');
    }
};

export const apiUploadUsersCSV = async (fileUri: string): Promise<any> => {
    console.log('📤 Uploading CSV file:', fileUri);
    if (!fileUri) throw new Error('fileUri is required');
    
    const formData = new FormData();
    formData.append('csvFile', {
        uri: fileUri,
        name: 'users.csv',
        type: 'text/csv',
    } as any);

    try {
        const response = await apiClient.post('/admin/other-user/upload', formData, {
            headers: {
                'Content-Type': 'multipart/form-data',
            },
        });
        console.log('✅ CSV uploaded successfully');
        return response.data;
    } catch (error) {
        console.log('❌ Upload CSV error:', error);
        if (axios.isAxiosError(error) && error.response) {
            throw new Error(error.response.data.message || 'Failed to upload CSV.');
        }
        throw new Error('An unknown error occurred during CSV upload.');
    }
};

// ========================================================================
// ADMIN - OPERATIONS
// ========================================================================

export const apiGetAllOperations = async (): Promise<Operation[]> => {
    console.log('📋 Fetching all operations...');
    try {
        const response = await apiClient.get('/operations');
        const apiOperations = response.data.data || [];
        
        console.log('✅ Operations fetched:', apiOperations.length);

        return apiOperations.map((op: any): Operation => ({
            id: op.id.toString(),
            title: op.name,
            date: new Date(op.event_date).toLocaleDateString('en-US', {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
            }),
            time: new Date(op.event_date).toLocaleTimeString('en-US', {
                hour: '2-digit',
                minute: '2-digit',
            }),
            location: op.venue,
            gideon: op.gideon_id
                ? (op.gideon ? `${op.gideon.firstname} ${op.gideon.lastname}` : `Gideon #${op.gideon_id}`)
                : 'Not Assigned',
            gideon_id: op.gideon_id || null,
            status: op.status === 'pending' ? 'Standby' : 'Active',
            personnel: op.gideon_id ? 1 : 0,
            incidents: op.incidentCount || 0,
            checkins: op.checkinCount || 0,
            event_summary: op.event_summary || null,
        }));
    } catch (error) {
        console.log('❌ Get operations error:', error);
        if (axios.isAxiosError(error) && error.response) {
            throw new Error(error.response.data.message || 'Failed to fetch operations.');
        }
        throw new Error('An unknown error occurred while fetching operations.');
    }
};

export const apiCreateOperation = async (operationData: NewOperationPayload): Promise<any> => {
    console.log('➕ Creating operation:', operationData.name);
    if (!operationData) throw new Error('operationData is required');
    
    try {
        const response = await apiClient.post('/operations', operationData);
        console.log('✅ Operation created successfully');
        return response.data;
    } catch (error) {
        console.log('❌ Create operation error:', error);
        if (axios.isAxiosError(error) && error.response) {
            throw new Error(error.response.data.message || 'Failed to create operation.');
        }
        throw new Error('An unknown error occurred while creating the operation.');
    }
};

export const apiAttachGideonToOperation = async (operationId: number, gideonId: number): Promise<any> => {
    console.log('🔗 Attaching Gideon', gideonId, 'to operation', operationId);
    if (operationId === undefined || gideonId === undefined) {
        throw new Error('operationId and gideonId are required');
    }
    
    try {
        const response = await apiClient.patch(`/operations/${operationId}/gideon/${gideonId}`, {});
        console.log('✅ Gideon attached successfully');
        return response.data;
    } catch (error) {
        console.log('❌ Attach Gideon error:', error);
        if (axios.isAxiosError(error) && error.response) {
            throw new Error(error.response.data.message || 'Failed to attach gideon.');
        }
        throw new Error('An unknown error occurred while attaching gideon.');
    }
};

export const apiCreateZone = async (zoneData: NewZonePayload): Promise<any> => {
    console.log('➕ Creating zone:', zoneData.name);
    if (!zoneData) throw new Error('zoneData is required');
    
    try {
        const response = await apiClient.post('/operations/zone/create', zoneData);
        console.log('✅ Zone created successfully');
        return response.data;
    } catch (error) {
        console.log('❌ Create zone error:', error);
        if (axios.isAxiosError(error) && error.response) {
            throw new Error(error.response.data.message || 'Failed to create zone.');
        }
        throw new Error('An unknown error occurred while creating the zone.');
    }
};

export const apiGetAllZones = async (): Promise<Zone[]> => {
    console.log('🗺️ Fetching all zones...');
    try {
        const response = await apiClient.get('/operations/zone');
        console.log('✅ Zones fetched:', response.data.data?.length || 0);
        return response.data.data || [];
    } catch (error) {
        console.log('❌ Get zones error:', error);
        throw new Error('Failed to fetch zones.');
    }
};

export const apiGetUnits = async (): Promise<Unit[]> => {
    console.log('🏢 Fetching units...');
    try {
        const response = await apiClient.get('/units');
        console.log('✅ Units fetched:', response.data.data?.length || 0);
        return response.data.data || [];
    } catch (error) {
        console.log('❌ Get units error:', error);
        if (axios.isAxiosError(error) && error.response) {
            throw new Error(error.response.data.message || 'Failed to fetch units.');
        }
        throw new Error('An unknown error occurred while fetching units.');
    }
};

export const apiGetSubUnits = async (): Promise<SubUnit[]> => {
    console.log('🏢 Fetching sub-units...');
    try {
        const response = await apiClient.get('/units/subunits');
        console.log('✅ Sub-units fetched:', response.data.data?.length || 0);
        return response.data.data || [];
    } catch (error) {
        console.log('❌ Get sub-units error:', error);
        if (axios.isAxiosError(error) && error.response) {
            throw new Error(error.response.data.message || 'Failed to fetch sub-units.');
        }
        throw new Error('An unknown error occurred while fetching sub-units.');
    }
};

export const apiCreateUnit = async (unitData: { name: string; description: string }): Promise<any> => {
    console.log('➕ Creating unit:', unitData.name);
    if (!unitData) throw new Error('unitData is required');
    
    try {
        const response = await apiClient.post('/units', unitData);
        console.log('✅ Unit created successfully');
        return response.data;
    } catch (error) {
        console.log('❌ Create unit error:', error);
        if (axios.isAxiosError(error) && error.response) {
            throw new Error(error.response.data.message || 'Failed to create unit.');
        }
        throw new Error('An unknown error occurred while creating the unit.');
    }
}

// Workforce management APIs can be added here following similar patterns.
export const apiGetRegions = async (): Promise<Region[]> => {
    console.log('🌍 Fetching regions...');
    try {
        const response = await apiClient.get('/workforce/region');
        console.log('✅ Regions fetched:', response.data.data?.length || 0);
        return response.data.data || [];
    } catch (error) {
        console.log('❌ Get regions error:', error);
        if (axios.isAxiosError(error) && error.response) {
            throw new Error(error.response.data.message || 'Failed to fetch regions.');
        }
        throw new Error('An unknown error occurred while fetching regions.');
    }
};

export const apiCreateRegion = async (regionData: NewRegionPayload): Promise<any> => {
    console.log('➕ Creating region:', regionData.name);
    if (!regionData) throw new Error('regionData is required');
    
    try {
        const response = await apiClient.post('/workforce/region', regionData);
        console.log('✅ Region created successfully');
        return response.data;
    } catch (error) {
        console.log('❌ Create region error:', error);
        if (axios.isAxiosError(error) && error.response) {
            throw new Error(error.response.data.message || 'Failed to create region.');
        }
        throw new Error('An unknown error occurred while creating the region.');
    }
};

export const apiCreateDepartment = async (departmentData: NewDepartmentPayload): Promise<any> => {
    console.log('➕ Creating department:', departmentData.name);
    if (!departmentData) throw new Error('departmentData is required');
    
    try {
        const response = await apiClient.post('/workforce/department', departmentData);
        console.log('✅ Department created successfully');
        return response.data;
    } catch (error) {
        console.log('❌ Create department error:', error);
        if (axios.isAxiosError(error) && error.response) {
            throw new Error(error.response.data.message || 'Failed to create department.');
        }
        throw new Error('An unknown error occurred while creating the department.');
    }
};

export const apiGetDepartments = async (): Promise<Department[]> => {
    console.log('🏬 Fetching departments...');
    try {
        const response = await apiClient.get('/workforce/department');
        console.log('✅ Departments fetched:', response.data.data?.length || 0);
        return response.data.data || [];
    } catch (error) {
        console.log('❌ Get departments error:', error);
        if (axios.isAxiosError(error) && error.response) {
            throw new Error(error.response.data.message || 'Failed to fetch departments.');
        }
        throw new Error('An unknown error occurred while fetching departments.');
    }
};

export const apiGetWorkforce = async (): Promise<Workforce[]> => {
    console.log('👷 Fetching workforce...');
    try {
        const response = await apiClient.get('/workforce');
        console.log('✅ Workforce fetched:', response.data.data?.length || 0);
        return response.data.data || [];
    } catch (error) {
        console.log('❌ Get workforce error:', error);
        if (axios.isAxiosError(error) && error.response) {
            throw new Error(error.response.data.message || 'Failed to fetch workforce.');
        }
        throw new Error('An unknown error occurred while fetching workforce.');
    }
};

export const apiCreateWorkforce = async (workforceData: NewWorkforcePayload): Promise<any> => {
    console.log('➕ Creating workforce for user ID:', workforceData.user_id);
    if (!workforceData) throw new Error('workforceData is required');
    
    try {
        const response = await apiClient.post('/workforce', workforceData);
        console.log('✅ Workforce created successfully');
        return response.data;
    } catch (error) {
        console.log('❌ Create workforce error:', error);
        if (axios.isAxiosError(error) && error.response) {
            throw new Error(error.response.data.message || 'Failed to create workforce.');
        }
        throw new Error('An unknown error occurred while creating the workforce.');
    }
};