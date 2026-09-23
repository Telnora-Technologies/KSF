import React, { useEffect, useRef, useState } from 'react';
import { View, ActivityIndicator, TouchableOpacity, Modal, ScrollView, StyleSheet, Animated, Dimensions, Pressable, Text, AppState, AppStateStatus } from 'react-native';
import { Tabs, router, Redirect, usePathname } from 'expo-router';
import { useSelector, useDispatch } from 'react-redux';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { RootState } from '../../src/state/store';
import { useAppTheme } from '../../src/theme/useAppTheme';
import { setSelectedRole } from '../../src/state/features/authSlice';
import { roleDetails } from '../../src/features/auth/screens/RoleSelectorScreen';
import * as Location from 'expo-location';
import { useUpdateUserLocationMutation, useGetChatConversationsQuery, useGetUnitsQuery, useGetMyLeadershipDashboardQuery } from '../../src/state/features/apiSlice';
import { canAccessScreen, getFunctionalScreensForUnitTypes } from '../../src/utils/rolePermissions';
import { UserRole } from '../../src/types';
import OperationChoiceHost from '../../src/features/shared/components/OperationChoiceHost';
import { signOut } from '../../src/utils/signOut';
import { entryRoute, ROUTE_DASHBOARD } from '../../src/utils/entryRoute';
import NotificationScreen from '../../src/features/shared/notifications/NotificationScreen';
import ChatScreen from '../../src/features/shared/chat/ChatScreen';

// A person with no active role right now (roster roles come and go with
// operations) still has notifications addressed to them personally — including
// the one telling them a role arrived — and chat, whose own scoping (see the
// server's chatDirectoryUserIds) already shows them nobody until they have a
// team, so there is nobody unwanted to reach. These are the only two routes
// let through the role gate below without one.
const NO_ROLE_ALLOWED_ROUTES = new Set(['notifications', 'chat']);

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const DRAWER_WIDTH = SCREEN_WIDTH * 0.75;


const getDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const R = 6371e3;
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
};

interface DrawerItemProps {
  title: string;
  icon: string;
  onPress: () => void;
  isActive?: boolean;
  badgeCount?: number;
  colors: ReturnType<typeof useAppTheme>['colors'];
}

const DrawerItem = ({ title, icon, onPress, isActive, badgeCount, colors }: DrawerItemProps) => (
  <TouchableOpacity
    style={[styles.drawerItem, isActive && { backgroundColor: colors.primary + '1A' }]}
    onPress={onPress}
    activeOpacity={0.7}
  >
    <Ionicons
      name={icon as keyof typeof Ionicons.glyphMap}
      size={22}
      color={isActive ? colors.primary : colors.text}
      style={styles.drawerItemIcon}
    />
    <Text style={[styles.drawerItemText, { color: colors.text }, isActive && [styles.drawerItemTextActive, { color: colors.primary }]]}>
      {title}
    </Text>
    {!!badgeCount && (
      <View style={[styles.drawerBadge, { backgroundColor: colors.error }]}>
        <Text style={[styles.drawerBadgeText, { color: colors.white }]}>
          {badgeCount > 99 ? '99+' : badgeCount}
        </Text>
      </View>
    )}
  </TouchableOpacity>
);

export default function AppLayout() {
  const pathname = usePathname();
  const appTheme = useAppTheme();
  const { user, isAuthenticated, selectedRole } = useSelector((state: RootState) => state.auth);
  const dispatch = useDispatch();
  const [updateUserLocation] = useUpdateUserLocationMutation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isRolePickerVisible, setIsRolePickerVisible] = useState(false);
  const slideAnim = useRef(new Animated.Value(-DRAWER_WIDTH)).current;
  const overlayAnim = useRef(new Animated.Value(0)).current;

  const handleLogout = React.useCallback(async () => {
    // The shared sign-out: cancels the pass on the server (waiting at most 3 seconds),
    // then clears the phone.
    await signOut();
    router.replace('/(auth)/login');
  }, []);

  const { data: chatConversations = [] } = useGetChatConversationsQuery(undefined, {
    pollingInterval: isAuthenticated ? 15000 : 0,
    skip: !isAuthenticated,
  });

  // A Unit Head should see the same dashboard/screens as a regular member of
  // whatever functional role(s) their unit(s) are tied to (e.g. heading an
  // Access Control unit unlocks the Access Control screens), on top of their
  // own unit-head management screens.
  const { data: allUnitsForHead = [] } = useGetUnitsQuery(undefined, { skip: selectedRole !== 'unit_head' });
  const headedUnitTypes = React.useMemo(() => {
    if (selectedRole !== 'unit_head' || !user?.id) return [];
    return allUnitsForHead
      .filter((u) => u.unit_head_id === Number(user.id) && !!u.unit_type)
      .map((u) => u.unit_type as string);
  }, [selectedRole, user?.id, allUnitsForHead]);
  const unitHeadFunctionalScreens = React.useMemo(
    () => getFunctionalScreensForUnitTypes(headedUnitTypes),
    [headedUnitTypes]
  );

  // A real per-operation Team Lead (a roster row with is_lead=true — not a
  // permanent role of its own, so it can never appear in rolePermissions.ts)
  // is who the shift-scheduling screens' own picker logic already scopes
  // correctly to ("everyone I currently lead"), and the backend already
  // authorizes via IsUserMemberOfGroupsLedBy — but the role-only screen gate
  // below had no way to recognize them at all, blocking every real team
  // lead who isn't ALSO a permanent admin/gideon/unit_head. An empty result
  // here just means "not currently leading anyone" — same non-blocking
  // fallback used elsewhere in this file.
  const { data: myLeadershipGroups = [] } = useGetMyLeadershipDashboardQuery(undefined, { skip: !isAuthenticated });
  const teamLeadFunctionalScreens = React.useMemo(
    () => (myLeadershipGroups.length > 0 ? ['shiftScheduler', 'createShift'] : []),
    [myLeadershipGroups]
  );
  const roleExtraScreens = React.useMemo(
    () => [...unitHeadFunctionalScreens, ...teamLeadFunctionalScreens],
    [unitHeadFunctionalScreens, teamLeadFunctionalScreens]
  );

  const lastLocationRef = useRef<{ latitude: number; longitude: number; address: string } | null>(null);


  // The role list is kept fresh by RoleRefreshProvider (root layout), which also runs on
  // the no-role screen outside this layout.

  useEffect(() => {
    let locationInterval: any;

    const startLocationTracking = async () => {
      if (!isAuthenticated) return;

      let { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        console.error('Permission to access location was denied');
        return;
      }

      locationInterval = setInterval(async () => {
        try {
          let location = await Location.getCurrentPositionAsync({});
          const { latitude, longitude } = location.coords as any;

          const lastLocation = lastLocationRef.current;
          let address = lastLocation?.address || "Fetching address...";

          const distanceMoved = lastLocation ? getDistance(lastLocation.latitude, lastLocation.longitude, latitude, longitude) : Infinity;

          if (distanceMoved > 50) {
            console.log("User moved significantly, fetching new address...");
            let addressResponse = await Location.reverseGeocodeAsync({ latitude, longitude });

            if (addressResponse && addressResponse.length > 0) {
              const { name, street, city } = addressResponse[0];
              address = name || `${street}, ${city}`;
            } else {
              address = "Unknown Location";
            }
          }

          if (!address || !address.trim() || !latitude || !longitude) {
            console.error("Invalid location data:", { address, latitude, longitude });
            return;
          }

          lastLocationRef.current = { latitude, longitude, address };

          console.log("Updating location:", { latitude, longitude, address });
          await updateUserLocation({ address, latitude, longitude }).unwrap();

        } catch (error) {
          console.error("Failed to update location:", error);
        }
      }, 30000);
    };

    startLocationTracking();

    return () => {
      if (locationInterval) {
        clearInterval(locationInterval);
      }
    };
  }, [isAuthenticated, updateUserLocation]);

  // Send the person to the step they still owe (sign-in, a forced new password, a role) —
  // except the two routes a role-less person is allowed to sit on (see NO_ROLE_ALLOWED_ROUTES).
  const mustChangePassword = !!user?.must_change_password;
  useEffect(() => {
    const target = entryRoute({ isAuthenticated, mustChangePassword, selectedRole });
    const currentScreen = (pathname || '').replace('/(app)/', '').replace(/^\//, '');
    const exemptNoRole = !selectedRole && NO_ROLE_ALLOWED_ROUTES.has(currentScreen);
    if (target !== ROUTE_DASHBOARD && !exemptNoRole) router.replace(target as any);
  }, [isAuthenticated, mustChangePassword, selectedRole, pathname]);

  // --- Session Timeout Logic (5 Minutes Background/Close) ---
  useEffect(() => {
    const checkSessionTimeout = async () => {
      try {
        const lastBackgroundTime = await AsyncStorage.getItem('app_background_time');
        if (lastBackgroundTime && isAuthenticated) {
          const elapsed = Date.now() - parseInt(lastBackgroundTime, 10);
          const FIVE_MINUTES_MS = 5 * 60 * 1000;
          
          if (elapsed >= FIVE_MINUTES_MS) {
            console.log('[Session] Auto-logout: App was closed for > 5 minutes');
            handleLogout();
          }
        }
        // Always clear timestamp after check to prevent repeated logouts
        await AsyncStorage.removeItem('app_background_time');
      } catch (error) {
        console.error('[Session] Error checking timeout:', error);
      }
    };

    const handleAppStateChange = async (nextAppState: AppStateStatus) => {
      if (nextAppState === 'active') {
        await checkSessionTimeout();
      } else if (nextAppState === 'background' || nextAppState === 'inactive') {
        // Only track if user is currently logged in
        if (isAuthenticated) {
          await AsyncStorage.setItem('app_background_time', Date.now().toString());
        }
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    
    // Initial check on mount
    checkSessionTimeout();

    return () => {
      subscription.remove();
    };
  }, [isAuthenticated, handleLogout]);

  const handleRoleSwitch = (role: typeof selectedRole) => {
    if (!role) return;
    setIsRolePickerVisible(false);
    if (role !== selectedRole) {
      dispatch(setSelectedRole(role));
      router.replace('/(app)/dashboard');
    }
  };

  const openDrawer = () => {
    setDrawerOpen(true);
    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 250,
        useNativeDriver: true,
      }),
      Animated.timing(overlayAnim, {
        toValue: 1,
        duration: 250,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const closeDrawer = () => {
    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: -DRAWER_WIDTH,
        duration: 250,
        useNativeDriver: true,
      }),
      Animated.timing(overlayAnim, {
        toValue: 0,
        duration: 250,
        useNativeDriver: true,
      }),
    ]).start(() => setDrawerOpen(false));
  };

  const navigateToScreen = (screenName: string) => {
    closeDrawer();
    router.push(screenName as any);
  };

  // ── Route Guard: block navigation to screens the role cannot access ──
  useEffect(() => {
    if (!selectedRole || !pathname) return;
    // Extract screen name from pathname (e.g. "/(app)/scanner" → "scanner")
    const rawScreenName = pathname.replace('/(app)/', '').replace(/^\//, '');
    const screenAliases: Record<string, string> = {
      transportRoutes: 'transportRoutesManagement',
      transportAlerts: 'transportAlertsTasks',
    };
    let screenName = screenAliases[rawScreenName] || rawScreenName;

    if (rawScreenName === 'transportRouteDetail' && !canAccessScreen(selectedRole as UserRole, screenName, roleExtraScreens)) {
      if (selectedRole === 'transport_coordinator') screenName = 'transportCoordinator';
      if (selectedRole === 'transport_lead') screenName = 'transportRoutesManagement';
    }

    if (rawScreenName === 'transportVehicleAssignment' && !canAccessScreen(selectedRole as UserRole, screenName, roleExtraScreens)) {
      if (selectedRole === 'transport_lead') screenName = 'transportRoutesManagement';
    }
    // Allow dashboard and settings for all roles
    if (!screenName || screenName === 'dashboard' || screenName === 'settings') return;
    if (!canAccessScreen(selectedRole as UserRole, screenName, roleExtraScreens)) {
      console.warn(`[RouteGuard] Role "${selectedRole}" cannot access "${screenName}". Redirecting.`);
      router.replace('/(app)/dashboard');
    }
  }, [pathname, selectedRole, roleExtraScreens]);

  if (!isAuthenticated || mustChangePassword) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: appTheme.colors.background }}>
        <ActivityIndicator color={appTheme.colors.primary} />
      </View>
    );
  }

  if (!selectedRole) {
    const currentScreen = (pathname || '').replace('/(app)/', '').replace(/^\//, '');
    // The real screen, not the tabbed/drawer chrome (which needs a role to know
    // what to show) — each already has its own back button.
    if (currentScreen === 'notifications') return <NotificationScreen />;
    if (currentScreen === 'chat') return <ChatScreen />;
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: appTheme.colors.background }}>
        <ActivityIndicator color={appTheme.colors.primary} />
      </View>
    );
  }

  const userRoles = user?.roles || [];

  const getIcon = (name: keyof typeof Ionicons.glyphMap) => {
    const IconComponent = ({ color, size }: { color: string; size: number }) => (
      <Ionicons name={name} color={color} size={size} />
    )
    IconComponent.displayName = `TabIcon(${name})`
    return IconComponent
  }

  const screenConfigs: Record<string, { title: string; icon: string }> = {
    dashboard: { title: 'Dashboard', icon: 'grid' },
    users: { title: 'Users', icon: 'people' },
    operations: { title: 'Operations', icon: 'server' },
    tracking: { title: 'Tracking', icon: 'navigate' },
    map: { title: 'Map', icon: 'map-outline' },
    broadcast: { title: 'Broadcast', icon: 'megaphone-outline' },
    reports: { title: 'Reports', icon: 'document-text-outline' },
    addUser: { title: 'Add User', icon: 'person-add-outline' },
    addOperation: { title: 'Add Operation', icon: 'add-circle-outline' },
    incidentHistory: { title: 'Incident History', icon: 'time-outline' },
    addVip: { title: 'Add VIP', icon: 'star-outline' },
    assignGideon: { title: 'Assign Gideon', icon: 'person-outline' },
    shiftScheduler: { title: 'Shift Scheduler', icon: 'calendar-outline' },
    team: { title: 'Team', icon: 'people-outline' },
    status: { title: 'Status', icon: 'notifications-outline' },
    logging: { title: 'Logging', icon: 'archive-outline' },
    crowdControl: { title: 'Crowd Control', icon: 'people-circle-outline' },
    aiIntelligence: { title: 'AI Intelligence', icon: 'bulb-outline' },
    scanner: { title: 'Scanner', icon: 'scan-outline' },
    control: { title: 'Control', icon: 'settings-outline' },
    fullCameraGrid: { title: 'Camera Grid', icon: 'grid-outline' },
    badgePass: { title: 'Badge Pass', icon: 'card-outline' },
    centralMap: { title: 'Central Map', icon: 'map-outline' },
    vehicles: { title: 'Vehicles', icon: 'car-sport-outline' },
    crowdAnalytics: { title: 'Crowd Analytics', icon: 'analytics-outline' },
    liveVehicleEntry: { title: 'Live Vehicle Entry', icon: 'car-outline' },
    chat: { title: 'Chats', icon: 'chatbubbles-outline' },
    notifications: { title: 'Notifications', icon: 'notifications-outline' },
    analytics: { title: 'Analytics', icon: 'bar-chart-outline' },
    settings: { title: 'Settings', icon: 'settings-outline' },
    bulkOperations: { title: 'Bulk Operations', icon: 'layers-outline' },
    auditLogs: { title: 'Audit Logs', icon: 'document-text-outline' },
    idManagement: { title: 'ID Management', icon: 'id-card-outline' },
    roleSelector: { title: 'Role Selector', icon: 'swap-horizontal-outline' },
    manageStructure: { title: 'Manage Structure', icon: 'business-outline' },
    addRegion: { title: 'Add Location', icon: 'add-circle-outline' },
    addOrganization: { title: 'Add Organization', icon: 'add-circle-outline' },
    addWorkforce: { title: 'Add Workforce', icon: 'people-add-outline' },
    addDepartment: { title: 'Add Department', icon: 'business-outline' },
    roleAssignment: { title: 'Role Assignment', icon: 'person-add-outline' },
    createShift: { title: 'Create Shift', icon: 'time-outline' },
    transportCoordinator: { title: 'Coordinator', icon: 'person-outline' },
    transportRouteDetail: { title: 'Routes', icon: 'car-outline' },
    transportUpdateReport: { title: 'Update Report', icon: 'analytics-outline' },
    transportRoutes: { title: 'Routes', icon: 'car-outline' },
    transportRoutesManagement: { title: 'Routes', icon: 'car-outline' },
    transportCreateProgram: { title: 'Create Program', icon: 'add-circle-outline' },
    transportFleet: { title: 'Fleet', icon: 'bus-outline' },
    transportAlerts: { title: 'Alerts', icon: 'warning-outline' },
    transportAlertsTasks: { title: 'Alerts', icon: 'warning-outline' },
    transportLeadDashboard: { title: 'Lead Dashboard', icon: 'grid-outline' },
    transportVehicleAssignment: { title: 'Assign Vehicle', icon: 'add-circle-outline' },
    transportVehicleDetail: { title: 'Vehicle', icon: 'bus-outline' },
    transportOperationsLog: { title: 'Operations Log', icon: 'document-text-outline' },
    transportShiftRoster: { title: 'Shifts', icon: 'calendar-outline' },
    manageZones: { title: 'Operational Zones', icon: 'map-outline' },
    emergencyPush: { title: 'Emergency Alerts', icon: 'alert-circle-outline' },
    sendOperationReport: { title: 'Send Operation Report', icon: 'document-attach-outline' },
    alerts: { title: 'Alerts', icon: 'alert-circle-outline' },
    sops: { title: 'SOPs', icon: 'book-outline' },
    'blacklist/index': { title: 'Blacklist', icon: 'close-circle-outline' },
    'blacklist/add': { title: 'Add Blacklist', icon: 'add-circle-outline' },
    'blacklist/details': { title: 'Blacklist Details', icon: 'information-circle-outline' },
    'blacklist/edit': { title: 'Edit Blacklist', icon: 'create-outline' },
    'blacklist/items': { title: 'Blacklist Items', icon: 'cube-outline' },
    'rule_engine/index': { title: 'Triggers', icon: 'flash-outline' },
    'rule_engine/logs': { title: 'Trigger Logs', icon: 'list-outline' },
    'compliance/index': { title: 'Compliance', icon: 'shield-checkmark-outline' },
    'lost_and_found/index': { title: 'Lost & Found', icon: 'archive-outline' },
    'lost_and_found/add': { title: 'Add Lost & Found', icon: 'add-circle-outline' },
    'lost_and_found/[id]': { title: 'Lost & Found Details', icon: 'information-circle-outline' },
    gps_checkin: { title: 'GPS Check-In', icon: 'navigate-outline' },
    trainingCenter: { title: 'Training Center', icon: 'school-outline' },
    qrfIncidentDetail: { title: 'Incident Detail', icon: 'document-text-outline' },
    qrfIncidentHistory: { title: 'QRF History', icon: 'time-outline' },
    vipVehicles: { title: 'VIP Vehicles', icon: 'star-outline' },
  };

  const roleTabConfigs: Record<string, Record<string, { title?: string; icon?: string }>> = {
    admin: {
      dashboard: { title: 'Dashboard', icon: 'grid' },
      users: { title: 'Users', icon: 'people' },
      operations: { title: 'Operations', icon: 'server' },
      tracking: { title: 'Tracking', icon: 'navigate' },
      chat: { title: 'Chats', icon: 'chatbubbles-outline' },
      trainingCenter: { title: 'Training Center', icon: 'school-outline' },
      settings: { title: 'Settings', icon: 'settings-outline' },
      'blacklist/': { title: 'Blacklist', icon: 'close-circle-outline' },
    },
    gideon: {
      dashboard: { title: 'Command', icon: 'grid-outline' },
      map: { title: 'Map', icon: 'map-outline' },
      broadcast: { title: 'Broadcast', icon: 'megaphone-outline' },
      chat: { title: 'Chats', icon: 'chatbubbles-outline' },
      settings: { title: 'Settings', icon: 'settings-outline' },
      'blacklist/': { title: 'Blacklist', icon: 'close-circle-outline' },
    },
    unit_head: {
      dashboard: { title: 'Dashboard', icon: 'home-outline' },
      team: { title: 'Team', icon: 'people-outline' },
      status: { title: 'Status', icon: 'notifications-outline' },
      reports: { title: 'Reports', icon: 'bar-chart-outline' },
      chat: { title: 'Chats', icon: 'chatbubbles-outline' },
      settings: { title: 'Settings', icon: 'settings-outline' },
      'blacklist/': { title: 'Blacklist', icon: 'close-circle-outline' },
    },
    team_member: {
      dashboard: { title: 'Home', icon: 'home-outline' },
      schedule: { title: 'Schedule', icon: 'calendar-outline' },
      reports: { title: 'Report', icon: 'document-text' },
      tracking: { title: 'Check', icon: 'checkmark-circle-outline' },
      map: { title: 'SOS', icon: 'alert-circle-outline' },
      settings: { title: 'Settings', icon: 'settings-outline' },
      'blacklist/': { title: 'Blacklist', icon: 'close-circle-outline' },
    },
    monitoring_evaluation: {
      dashboard: { title: 'Dashboard', icon: 'grid-outline' },
      analytics: { title: 'Analytics', icon: 'bar-chart-outline' },
      'blacklist/': { title: 'Blacklist', icon: 'close-circle-outline' },
      'rule_engine/': { title: 'Triggers', icon: 'flash-outline' },
      'compliance/': { title: 'Compliance', icon: 'shield-checkmark-outline' },
      chat: { title: 'Chats', icon: 'chatbubbles-outline' },
      settings: { title: 'Settings', icon: 'settings-outline' },
    },
    surveillance: {
      dashboard: { title: 'Surveillance', icon: 'videocam' },
      reports: { title: 'Report', icon: 'document-text' },
      incidentHistory: { title: 'History', icon: 'time-outline' },
      chat: { title: 'Chats', icon: 'chatbubbles-outline' },
      settings: { title: 'Settings', icon: 'settings-outline' },
      'blacklist/': { title: 'Blacklist', icon: 'close-circle-outline' },
    },
    traffic_unit: {
      dashboard: { title: 'Dashboard', icon: 'speedometer-outline' },
      liveVehicleEntry: { title: 'Entry', icon: 'car-outline' },
      vipVehicles: { title: 'VIP', icon: 'star-outline' },
      reports: { title: 'Reports', icon: 'clipboard-outline' },
      chat: { title: 'Chats', icon: 'chatbubbles-outline' },
      settings: { title: 'Settings', icon: 'settings-outline' },
      'blacklist/': { title: 'Blacklist', icon: 'close-circle-outline' },
    },
    crowd_control: {
      dashboard: { title: 'Dashboard', icon: 'grid-outline' },
      reports: { title: 'Reports', icon: 'clipboard-outline' },
      incidentHistory: { title: 'Incidents', icon: 'list-outline' },
      map: { title: 'Map', icon: 'map-outline' },
      chat: { title: 'Chats', icon: 'chatbubbles-outline' },
      settings: { title: 'Settings', icon: 'settings-outline' },
      'blacklist/': { title: 'Blacklist', icon: 'close-circle-outline' },
    },
    access_control: {
      dashboard: { title: 'Dashboard', icon: 'grid-outline' },
      vehicles: { title: 'Vehicles', icon: 'car-sport-outline' },
      badgePass: { title: 'VIP', icon: 'star-outline' },
      reports: { title: 'Report', icon: 'eye-outline' },
      incidentHistory: { title: 'History', icon: 'time-outline' },
      chat: { title: 'Chats', icon: 'chatbubbles-outline' },
      settings: { title: 'Settings', icon: 'settings-outline' },
      'blacklist/': { title: 'Blacklist', icon: 'close-circle-outline' },
    },
    quick_response: {
      dashboard: { title: 'Dashboard', icon: 'speedometer-outline' },
      map: { title: 'Map', icon: 'map-outline' },
      incidentHistory: { title: 'Incidents', icon: 'list-outline' },
      chat: { title: 'Chats', icon: 'chatbubbles-outline' },
      settings: { title: 'Settings', icon: 'settings-outline' },
      'blacklist/': { title: 'Blacklist', icon: 'close-circle-outline' },
    },
    transport_coordinator: {
      dashboard: { title: 'Dashboard', icon: 'home-outline' },
      transportCoordinator: { title: 'Routes', icon: 'map-outline' },
      chat: { title: 'Chats', icon: 'chatbubbles-outline' },
      settings: { title: 'Settings', icon: 'settings-outline' },
      'blacklist/': { title: 'Blacklist', icon: 'close-circle-outline' },
    },
    transport_dispatcher: {
      dashboard: { title: 'Overview', icon: 'home-outline' },
      transportRoutes: { title: 'Routes', icon: 'map-outline' },
      transportFleet: { title: 'Fleet', icon: 'car-sport-outline' },
      transportAlertsTasks: { title: 'Alerts', icon: 'stats-chart-outline' },
      chat: { title: 'Chats', icon: 'chatbubbles-outline' },
      settings: { title: 'Settings', icon: 'settings-outline' },
      'blacklist/': { title: 'Blacklist', icon: 'close-circle-outline' },
    },
    transport_lead: {
      dashboard: { title: 'Overview', icon: 'home-outline' },
      transportRoutesManagement: { title: 'Routes', icon: 'map-outline' },
      transportFleet: { title: 'Fleet', icon: 'car-sport-outline' },
      transportAlertsTasks: { title: 'Alerts', icon: 'stats-chart-outline' },
      chat: { title: 'Chats', icon: 'chatbubbles-outline' },
      settings: { title: 'Settings', icon: 'settings-outline' },
      'blacklist/': { title: 'Blacklist', icon: 'close-circle-outline' },
    },
    transport_conductor: {
      dashboard: { title: 'My Vehicle', icon: 'home-outline' },
      chat: { title: 'Chats', icon: 'chatbubbles-outline' },
      settings: { title: 'Settings', icon: 'settings-outline' },
      'blacklist/': { title: 'Blacklist', icon: 'close-circle-outline' },
    }
  };

  // Validate selected role exists in config
  if (!selectedRole || !roleTabConfigs[selectedRole]) {
    console.warn(`Role not found in config: ${selectedRole}`);
    return <Redirect href="/(auth)/roleSelector" />;
  }

  let visibleTabs = roleTabConfigs[selectedRole] || {};
  if (selectedRole === 'unit_head' && headedUnitTypes.length > 0) {
    const functionalTabs = headedUnitTypes.reduce(
      (acc, type) => ({ ...acc, ...(roleTabConfigs[type] || {}) }),
      {} as Record<string, { title?: string; icon?: string }>
    );
    visibleTabs = { ...visibleTabs, ...functionalTabs };
  }
  const currentPath = pathname.replace('/(app)/', '').replace('/', '');
  const unreadChatCount = chatConversations.reduce((total, conversation) => total + (conversation.unread_count || 0), 0);

  const getDrawerItems = () => {
    return Object.keys(visibleTabs).map((screenName) => {
      const config = visibleTabs[screenName] || screenConfigs[screenName];
      const icon = config.icon || 'ellipse';
      return {
        screenName,
        title: config.title || screenName,
        icon,
        badgeCount: screenName === 'chat' ? unreadChatCount : 0,
        isActive: currentPath === screenName || currentPath === screenName.replace('/[id]', ''),
      };
    });
  };

  const drawerItems = getDrawerItems();

  const screenOptions = {
    tabBarActiveTintColor: appTheme.colors.primary,
    tabBarInactiveTintColor: appTheme.colors.textSecondary,
    tabBarStyle: {
      display: 'none' as const,
    },
    headerShown: true,
    headerTitle: `${user?.name} (${selectedRole.replace(/_/g, ' ').toUpperCase()})`,
    headerStyle: {
      backgroundColor: appTheme.colors.foreground,
    },
    headerTintColor: appTheme.colors.text,
    headerLeft: () => (
      <TouchableOpacity onPress={openDrawer} style={{ marginLeft: 15 }}>
        <Ionicons name="menu-outline" size={24} color={appTheme.colors.text} />
      </TouchableOpacity>
    ),
    headerRight: () => (
      <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: 15 }}>
        {userRoles.length > 1 && (
          <TouchableOpacity onPress={() => setIsRolePickerVisible(true)} style={{ marginRight: 15 }}>
            <Ionicons name="swap-horizontal-outline" size={24} color={appTheme.colors.text} />
          </TouchableOpacity>
        )}
        <TouchableOpacity onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={24} color={appTheme.colors.error} />
        </TouchableOpacity>
      </View>
    ),
  };

  const renderTabs = () => {
    return Object.keys(screenConfigs).map((screenName) => {
      const isVisible = screenName in visibleTabs;
      const tabConfig = visibleTabs[screenName];
      const fallback = screenConfigs[screenName];

      if (isVisible && tabConfig?.title && tabConfig?.icon) {
        return (
          <Tabs.Screen
            key={screenName}
            name={screenName}
            options={{
              title: tabConfig.title,
              tabBarIcon: getIcon(tabConfig.icon as keyof typeof Ionicons.glyphMap),
            }}
          />
        );
      }

      // Hide from tab bar — still navigable via router.push()
      return (
        <Tabs.Screen
          key={screenName}
          name={screenName}
          options={{
            href: null,
            title: fallback?.title ?? screenName,
          }}
        />
      );
    });
  };

  if (!roleTabConfigs[selectedRole]) {
    return <Redirect href="/(auth)/roleSelector" />;
  }

  return (
    <View style={{ flex: 1 }}>
      <Modal
        visible={drawerOpen}
        transparent
        animationType="none"
        onRequestClose={closeDrawer}
      >
        <View style={styles.modalContainer}>
          <Animated.View
            style={[
              styles.overlay,
              {
                opacity: overlayAnim,
              },
            ]}
          >
            <Pressable style={styles.overlayPressable} onPress={closeDrawer} />
          </Animated.View>

          <Animated.View
            style={[
              styles.drawer,
              {
                transform: [{ translateX: slideAnim }],
                backgroundColor: appTheme.colors.foreground,
              },
            ]}
          >
            <View style={[styles.drawerHeader, { backgroundColor: appTheme.colors.primary }]}>
              <Ionicons name="person-circle" size={50} color={appTheme.colors.white} />
              <View style={styles.drawerHeaderText}>
                <Text style={[styles.drawerUserName, { color: appTheme.colors.white }]}>{user?.name}</Text>
                <Text style={[styles.drawerRoleName, { color: appTheme.colors.white + 'CC' }]}>{selectedRole?.replace(/_/g, ' ').toUpperCase()}</Text>
              </View>
            </View>

            <ScrollView style={styles.drawerContent} showsVerticalScrollIndicator={false}>
              {drawerItems.map((item) => (
                <DrawerItem
                  key={item.screenName}
                  title={item.title}
                  icon={item.icon}
                  badgeCount={item.badgeCount}
                  isActive={item.isActive}
                  onPress={() => navigateToScreen(item.screenName)}
                  colors={appTheme.colors}
                />
              ))}

              <View style={[styles.drawerDivider, { backgroundColor: appTheme.colors.border }]} />

              <DrawerItem
                title="Logout"
                icon="log-out-outline"
                onPress={handleLogout}
                colors={appTheme.colors}
              />
            </ScrollView>
          </Animated.View>
        </View>
      </Modal>

      <Modal
        visible={isRolePickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsRolePickerVisible(false)}
      >
        <Pressable style={styles.roleModalOverlay} onPress={() => setIsRolePickerVisible(false)}>
          <View style={[styles.roleModalContent, { backgroundColor: appTheme.colors.foreground, borderColor: appTheme.colors.border }]}>
            <Text style={[styles.roleModalTitle, { color: appTheme.colors.textSecondary }]}>Switch Role</Text>
            {userRoles.map((role) => {
              const details = roleDetails[role];
              if (!details) return null;
              return (
                <TouchableOpacity key={role} style={styles.roleModalItem} onPress={() => handleRoleSwitch(role)}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Ionicons name={details.icon} size={16} color={appTheme.colors.textSecondary} />
                    <Text style={{ color: appTheme.colors.text, fontSize: 14, fontWeight: '600' }}>{details.title}</Text>
                  </View>
                  {role === selectedRole && <Ionicons name="checkmark" size={18} color={appTheme.colors.primary} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </Pressable>
      </Modal>

      <OperationChoiceHost />

      <Tabs screenOptions={screenOptions}>
        {renderTabs()}
      </Tabs>
    </View>
  );
}

const styles = StyleSheet.create({
  roleModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-start',
    alignItems: 'flex-end',
    paddingTop: 90,
    paddingRight: 15,
  },
  roleModalContent: {
    borderRadius: 16,
    padding: 12,
    minWidth: 200,
    borderWidth: 1,
  },
  roleModalTitle: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
    paddingHorizontal: 8,
  },
  roleModalItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  modalContainer: {
    flex: 1,
    flexDirection: 'row',
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  overlayPressable: {
    flex: 1,
  },
  drawer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: DRAWER_WIDTH,
    shadowColor: '#000',
    shadowOffset: { width: 2, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 10,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 20,
    paddingTop: 50,
  },
  drawerHeaderText: {
    marginLeft: 12,
  },
  drawerUserName: {
    fontSize: 18,
    fontWeight: '600',
  },
  drawerRoleName: {
    fontSize: 14,
  },
  drawerContent: {
    flex: 1,
    paddingTop: 10,
  },
  drawerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 20,
  },
  drawerItemActive: {},
  drawerItemIcon: {
    marginRight: 15,
  },
  drawerItemText: {
    fontSize: 16,
    fontWeight: '500',
    flex: 1,
  },
  drawerItemTextActive: {
    fontWeight: '700',
  },
  drawerBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  drawerBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  drawerDivider: {
    height: 1,
    marginVertical: 10,
    marginHorizontal: 20,
  },
});
