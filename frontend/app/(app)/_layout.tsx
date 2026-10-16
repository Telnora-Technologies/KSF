import React, { useEffect, useRef, useState } from 'react';
import { View, ActivityIndicator, TouchableOpacity, Modal, ScrollView, StyleSheet, Animated, Dimensions, Pressable, Text, AppState } from 'react-native';
import { Tabs, router, Redirect, usePathname } from 'expo-router';
import { useSelector, useDispatch } from 'react-redux';
import { Ionicons } from '@expo/vector-icons';
import { RootState } from '../../src/state/store';
import { useAppTheme } from '../../src/theme/useAppTheme';
import { setSelectedRole } from '../../src/state/features/authSlice';
import { roleDetails } from '../../src/features/auth/screens/RoleSelectorScreen';
import * as Location from 'expo-location';
import { useUpdateUserLocationMutation, useSendHeartbeatMutation, useGetChatConversationsQuery, useGetMyLeadershipDashboardQuery, useGetMyAttendanceQuery } from '../../src/state/features/apiSlice';
import { startBackgroundLocation, stopBackgroundLocation } from '../../src/utils/backgroundLocation';
import { canAccessScreen } from '../../src/utils/rolePermissions';
import { UserRole } from '../../src/types';
import OperationChoiceHost from '../../src/features/shared/components/OperationChoiceHost';
import { signOut } from '../../src/utils/signOut';
import { entryRoute, ROUTE_DASHBOARD } from '../../src/utils/entryRoute';
import NotificationScreen from '../../src/features/shared/notifications/NotificationScreen';
import ChatScreen from '../../src/features/shared/chat/ChatScreen';
import { TutorOverlay } from '../../src/features/tutor/TutorOverlay';
import { TutorModalHost } from '../../src/features/tutor/TutorModalHost';
import { TourTarget } from '../../src/features/tutor/TourTarget';
import { MENU_BUTTON_ID } from '../../src/features/tutor/targets';

// A person with no active role right now (roster roles come and go with
// operations) still has notifications addressed to them personally — including
// the one telling them a role arrived — and chat, whose own scoping (see the
// server's chatDirectoryUserIds) already shows them nobody until they have a
// team, so there is nobody unwanted to reach. These are the only two routes
// let through the role gate below without one.
const NO_ROLE_ALLOWED_ROUTES = new Set(['notifications', 'chat']);

// Side-menu entries the interactive tutor can point at.
const DRAWER_TOUR_IDS: Record<string, string> = {
  guide: 'nav.guide',
  assistant: 'nav.assistant',
  settings: 'nav.settings',
  chat: 'chat.open',
  'blacklist/': 'nav.blacklist',
};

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
  tourId?: string;
  colors: ReturnType<typeof useAppTheme>['colors'];
}

const DrawerItem = ({ title, icon, onPress, isActive, badgeCount, tourId, colors }: DrawerItemProps) => {
  const item = (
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
  return tourId ? <TourTarget id={tourId}>{item}</TourTarget> : item;
};

export default function AppLayout() {
  const pathname = usePathname();
  const appTheme = useAppTheme();
  const { user, isAuthenticated, selectedRole } = useSelector((state: RootState) => state.auth);
  const dispatch = useDispatch();
  const [updateUserLocation] = useUpdateUserLocationMutation();
  const [sendHeartbeat] = useSendHeartbeatMutation();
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
    pollingInterval: isAuthenticated ? 15000 : 0, skipPollingIfUnfocused: true,
    skip: !isAuthenticated,
  });

  // A real per-operation Team Lead (a roster row with is_lead=true — not a
  // permanent role of its own, so it can never appear in rolePermissions.ts)
  // is who the shift-scheduling screens' own picker logic already scopes
  // correctly to ("everyone I currently lead"), and the backend already
  // authorizes via IsUserMemberOfGroupsLedBy — but the role-only screen gate
  // below had no way to recognize them at all, blocking every real team
  // lead who isn't ALSO a permanent admin/gideon. An empty result here just
  // means "not currently leading anyone" — same non-blocking fallback used
  // elsewhere in this file.
  const { data: myLeadershipGroups = [] } = useGetMyLeadershipDashboardQuery(undefined, { skip: !isAuthenticated });
  const roleExtraScreens = React.useMemo(
    () => (myLeadershipGroups.length > 0 ? ['shiftScheduler', 'createShift', 'teamMap'] : []),
    [myLeadershipGroups]
  );

  // On duty = checked in today and not checked out yet. While on duty (and only then) the
  // phone keeps sending its position with the app closed, if the person allowed location
  // 'all the time'; it stops by itself when they are off duty or signed out.
  const { data: dutyStatus } = useGetMyAttendanceQuery(undefined, { skip: !isAuthenticated, pollingInterval: 120000, skipPollingIfUnfocused: true });
  const onDuty = (dutyStatus?.records ?? []).some((r) => !r.checked_out_at);
  useEffect(() => {
    if (!isAuthenticated || user?.must_change_password) {
      stopBackgroundLocation();
      return;
    }
    if (dutyStatus === undefined) return; // not known yet: leave things as they are
    if (onDuty) startBackgroundLocation();
    else stopBackgroundLocation();
  }, [isAuthenticated, user?.must_change_password, dutyStatus, onDuty]);

  const lastLocationRef = useRef<{ latitude: number; longitude: number; address: string } | null>(null);
  // H7: on a device/emulator with no GPS this same failure repeats every 30s
  // forever - logging it as an error each time used to pop Metro's on-screen
  // warning notice again and again, on whatever screen happened to be open.
  // Track whether we've already told the developer once so it only surfaces
  // the first time, not on every single retry.
  const hasLoggedLocationErrorRef = useRef(false);


  // The role list is kept fresh by RoleRefreshProvider (root layout), which also runs on
  // the no-role screen outside this layout.

  // Send the phone's position every 30 s while the app is open. It only runs in the
  // foreground (only foreground location permission is asked for, and a background
  // app cannot read the GPS reliably), never starts a second reading while one is
  // still pending, gives up on a reading that hangs, and is cleaned up even when
  // the screen goes away before the permission question has been answered.
  useEffect(() => {
    if (!isAuthenticated || user?.must_change_password) return;
    let cancelled = false;
    let inFlight = false;
    let locationInterval: ReturnType<typeof setInterval> | undefined;

    const withTimeout = <T,>(promise: Promise<T>, ms: number) =>
      Promise.race([
        promise,
        new Promise<T>((_, reject) => setTimeout(() => reject(new Error('location timeout')), ms)),
      ]);

    const sendLocation = async () => {
      if (cancelled || inFlight || AppState.currentState !== 'active') return;
      inFlight = true;
      try {
        const location = await withTimeout(Location.getCurrentPositionAsync({}), 20000);
        const { latitude, longitude } = location.coords as any;

        const lastLocation = lastLocationRef.current;
        let address = lastLocation?.address || 'Fetching address...';

        const distanceMoved = lastLocation ? getDistance(lastLocation.latitude, lastLocation.longitude, latitude, longitude) : Infinity;

        if (distanceMoved > 50) {
          const addressResponse = await withTimeout(Location.reverseGeocodeAsync({ latitude, longitude }), 15000);
          if (addressResponse && addressResponse.length > 0) {
            const { name, street, city } = addressResponse[0];
            address = name || `${street}, ${city}`;
          } else {
            address = 'Unknown Location';
          }
        }

        if (!address || !address.trim() || !latitude || !longitude) return;

        lastLocationRef.current = { latitude, longitude, address };
        await updateUserLocation({ address, latitude, longitude }).unwrap();
        hasLoggedLocationErrorRef.current = false;
      } catch (error) {
        if (__DEV__ && !hasLoggedLocationErrorRef.current) {
          console.error('Failed to update location:', error);
        }
        hasLoggedLocationErrorRef.current = true;
      } finally {
        inFlight = false;
      }
    };

    const startLocationTracking = async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (cancelled) return; // signed out (or re-rendered) while the question was open
      if (status !== 'granted') return;
      locationInterval = setInterval(sendLocation, 30000);
    };

    startLocationTracking();

    return () => {
      cancelled = true;
      if (locationInterval) clearInterval(locationInterval);
    };
  }, [isAuthenticated, user?.must_change_password, updateUserLocation]);

  // "I'm here": about once a minute while the app is on screen, so the server
  // can show this person as Online (it counts someone online for 3 minutes
  // after the last beat). Independent of location permission. A phone puts a
  // background app to sleep, so Online honestly means "the app is open".
  useEffect(() => {
    if (!isAuthenticated) return;
    const beat = () => {
      if (AppState.currentState !== 'active') return;
      sendHeartbeat().unwrap().catch(() => undefined);
    };
    beat();
    const timer = setInterval(beat, 60000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') beat();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [isAuthenticated, sendHeartbeat]);

  // Send the person to the step they still owe (sign-in, a forced new password, a role) —
  // except the two routes a role-less person is allowed to sit on (see NO_ROLE_ALLOWED_ROUTES).
  const mustChangePassword = !!user?.must_change_password;
  useEffect(() => {
    const target = entryRoute({ isAuthenticated, mustChangePassword, selectedRole });
    const currentScreen = (pathname || '').replace('/(app)/', '').replace(/^\//, '');
    const exemptNoRole = !selectedRole && NO_ROLE_ALLOWED_ROUTES.has(currentScreen);
    if (target !== ROUTE_DASHBOARD && !exemptNoRole) router.replace(target as any);
  }, [isAuthenticated, mustChangePassword, selectedRole, pathname]);

  // U11b: the 5-minute background-timeout logic that used to live here was
  // only ever mounted while sitting on a screen inside this layout, so
  // backgrounding the app on one of the 4 root-level edit screens
  // (editRegion, editDepartment, editWorkforce, editOrganization) never got
  // tracked. Moved to PinLockContext (src/contexts/PinLockContext.tsx),
  // which already tracks real background duration at the true root of the
  // app for the PIN cover, so every screen is covered the same way now.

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
    // A bare, un-prefixed push (e.g. 'chat') resolves relative to whatever
    // screen the drawer happened to be opened from, not to this group's
    // root - from a screen nested under (app) (e.g. transportRouteDetail)
    // that silently tried to resolve a route that doesn't exist instead of
    // the intended top-level tab, so the drawer item did nothing. Always
    // pushing the absolute path removes that ambiguity.
    router.push(`/(app)/${screenName}` as any);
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
    transportCreateRoute: { title: 'Create Route', icon: 'add-circle-outline' },
    transportMyTeam: { title: 'My Team', icon: 'people-outline' },
    trafficCreateZone: { title: 'Create Zone', icon: 'add-circle-outline' },
    trafficAssignZoneOfficers: { title: 'Assign Team', icon: 'people-outline' },
    transportFleet: { title: 'Fleet', icon: 'bus-outline' },
    transportAlerts: { title: 'Alerts', icon: 'warning-outline' },
    transportAlertsTasks: { title: 'Alerts', icon: 'warning-outline' },
    transportLeadDashboard: { title: 'Lead Dashboard', icon: 'grid-outline' },
    transportVehicleAssignment: { title: 'Assign Vehicle', icon: 'add-circle-outline' },
    transportVehicleDetail: { title: 'Vehicle', icon: 'bus-outline' },
    transportAddVehicle: { title: 'Add Vehicle', icon: 'add-circle-outline' },
    transportOperationsLog: { title: 'Operations Log', icon: 'document-text-outline' },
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
    dailySummary: { title: 'Daily Analytics', icon: 'bar-chart-outline' },
    operationRecords: { title: 'Operation Records', icon: 'clipboard-outline' },
    insights: { title: 'Insights', icon: 'stats-chart-outline' },
    findings: { title: 'Problems', icon: 'warning-outline' },
    'lost_and_found/index': { title: 'Lost & Found', icon: 'archive-outline' },
    'lost_and_found/add': { title: 'Add Lost & Found', icon: 'add-circle-outline' },
    'lost_and_found/[id]': { title: 'Lost & Found Details', icon: 'information-circle-outline' },
    gps_checkin: { title: 'GPS Check-In', icon: 'navigate-outline' },
    trainingCenter: { title: 'Training Center', icon: 'school-outline' },
    qrfIncidentDetail: { title: 'Incident Detail', icon: 'document-text-outline' },
    qrfIncidentHistory: { title: 'QRF History', icon: 'time-outline' },
    vipVehicles: { title: 'VIP Vehicles', icon: 'star-outline' },
    guide: { title: 'KSF Guide', icon: 'help-circle-outline' },
    assistant: { title: 'KSF Assistant', icon: 'construct-outline' },
    inventoryItems: { title: 'Items & stock', icon: 'cube-outline' },
    inventoryPeople: { title: 'Hand-out desk', icon: 'people-outline' },
    inventoryRequests: { title: 'Requests', icon: 'clipboard-outline' },
    inventoryReports: { title: 'Reports', icon: 'bar-chart-outline' },
    secHome: { title: 'Secretariat', icon: 'documents-outline' },
    secMeetings: { title: 'Meetings', icon: 'calendar-outline' },
    secMinutes: { title: 'Minutes', icon: 'create-outline' },
    secActions: { title: 'Actions', icon: 'checkbox-outline' },
    secLetters: { title: 'Letters', icon: 'mail-outline' },
    secNotices: { title: 'Notices', icon: 'megaphone-outline' },
    secAnnounce: { title: 'Announce to everyone', icon: 'radio-outline' },
    secRegister: { title: 'Letter book', icon: 'journal-outline' },
    secLibrary: { title: 'Library', icon: 'library-outline' },
    secOperationFile: { title: 'Operation file', icon: 'folder-open-outline' },
    secMyWork: { title: 'For you', icon: 'person-circle-outline' },
    secMyLetters: { title: 'Letters for me', icon: 'mail-unread-outline' },
    secAttendance: { title: 'Attendance', icon: 'checkmark-done-outline' },
    secMatters: { title: 'Matters', icon: 'albums-outline' },
    financeMoneyIn: { title: 'Money in', icon: 'arrow-down-circle-outline' },
    financePayments: { title: 'Payments', icon: 'arrow-up-circle-outline' },
    financeLedger: { title: 'Ledger', icon: 'book-outline' },
    financeAccounts: { title: 'Accounts', icon: 'wallet-outline' },
    financeBudgets: { title: 'Budgets', icon: 'pie-chart-outline' },
    financeReceipts: { title: 'Receipts to chase', icon: 'receipt-outline' },
    financeReports: { title: 'Reports', icon: 'bar-chart-outline' },
    financeSetup: { title: 'Categories & rules', icon: 'list-outline' },
    financeAudit: { title: 'Audit trail', icon: 'time-outline' },
    financeAdvances: { title: 'Advances', icon: 'cash-outline' },
    financeReconcile: { title: 'Reconciliation', icon: 'scale-outline' },
    financeWarnings: { title: 'Warnings', icon: 'shield-checkmark-outline' },
    financeDocuments: { title: 'Documents', icon: 'document-text-outline' },
    financeSeat: { title: 'Seat', icon: 'key-outline' },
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
    inventory: {
      dashboard: { title: 'Inventory', icon: 'grid-outline' },
      inventoryItems: { title: 'Items', icon: 'cube-outline' },
      inventoryPeople: { title: 'Hand-out', icon: 'people-outline' },
      inventoryRequests: { title: 'Requests', icon: 'clipboard-outline' },
      inventoryReports: { title: 'Reports', icon: 'bar-chart-outline' },
      chat: { title: 'Chats', icon: 'chatbubbles-outline' },
      settings: { title: 'Settings', icon: 'settings-outline' },
    },
    finance: {
      dashboard: { title: 'Finance', icon: 'grid-outline' },
      financeMoneyIn: { title: 'Money in', icon: 'arrow-down-circle-outline' },
      financeWarnings: { title: 'Warnings', icon: 'shield-checkmark-outline' },
      financePayments: { title: 'Payments', icon: 'arrow-up-circle-outline' },
      financeAdvances: { title: 'Advances', icon: 'cash-outline' },
      financeLedger: { title: 'Ledger', icon: 'book-outline' },
      financeDocuments: { title: 'Documents', icon: 'document-text-outline' },
      financeAccounts: { title: 'Accounts', icon: 'wallet-outline' },
      financeBudgets: { title: 'Budgets', icon: 'pie-chart-outline' },
      financeReconcile: { title: 'Reconciliation', icon: 'scale-outline' },
      financeReceipts: { title: 'Receipts to chase', icon: 'receipt-outline' },
      financeReports: { title: 'Reports', icon: 'bar-chart-outline' },
      financeSetup: { title: 'Categories & rules', icon: 'list-outline' },
      financeAudit: { title: 'Audit trail', icon: 'time-outline' },
      financeSeat: { title: 'Seat', icon: 'key-outline' },
      chat: { title: 'Chats', icon: 'chatbubbles-outline' },
      settings: { title: 'Settings', icon: 'settings-outline' },
    },
    secretariat: {
      dashboard: { title: 'Secretariat', icon: 'grid-outline' },
      secMeetings: { title: 'Meetings', icon: 'calendar-outline' },
      secMinutes: { title: 'Minutes', icon: 'create-outline' },
      secActions: { title: 'Actions', icon: 'checkbox-outline' },
      secLetters: { title: 'Letters', icon: 'mail-outline' },
      secNotices: { title: 'Notices', icon: 'megaphone-outline' },
      secAnnounce: { title: 'Announce to everyone', icon: 'radio-outline' },
      secRegister: { title: 'Letter book', icon: 'journal-outline' },
      secLibrary: { title: 'Library', icon: 'library-outline' },
      secOperationFile: { title: 'Operation file', icon: 'folder-open-outline' },
      secAttendance: { title: 'Attendance', icon: 'checkmark-done-outline' },
      secMatters: { title: 'Matters', icon: 'albums-outline' },
      chat: { title: 'Chats', icon: 'chatbubbles-outline' },
      settings: { title: 'Settings', icon: 'settings-outline' },
    },
    monitoring_evaluation: {
      dashboard: { title: 'Dashboard', icon: 'grid-outline' },
      analytics: { title: 'Analytics', icon: 'bar-chart-outline' },
      // C13c: M&E has the same blacklist authority as Admin (C13b) - this is
      // the one entry point to review a report and link it to a blacklist
      // entry. Reuses Admin's own report screen, which already hides Admin/
      // Gideon-only actions (note/reassign/close) from M&E.
      reports: { title: 'Reports', icon: 'document-text-outline' },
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

  // The KSF Guide is in every role's menu; the KSF Assistant only in the Admin's.
  const visibleTabs: Record<string, { title?: string; icon?: string }> = {
    ...(roleTabConfigs[selectedRole] || {}),
    guide: screenConfigs.guide,
    ...(selectedRole === 'admin' ? { assistant: screenConfigs.assistant } : {}),
  };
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
        tourId: DRAWER_TOUR_IDS[screenName],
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
      <TourTarget id={MENU_BUTTON_ID}>
        <TouchableOpacity onPress={openDrawer} style={{ marginLeft: 15 }}>
          <Ionicons name="menu-outline" size={24} color={appTheme.colors.text} />
        </TouchableOpacity>
      </TourTarget>
    ),
    headerRight: () => (
      <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: 15 }}>
        {userRoles.length > 1 && (
          <TourTarget id="header.role_switch">
            <TouchableOpacity onPress={() => setIsRolePickerVisible(true)} style={{ marginRight: 15 }}>
              <Ionicons name="swap-horizontal-outline" size={24} color={appTheme.colors.text} />
            </TouchableOpacity>
          </TourTarget>
        )}
        <TourTarget id="header.logout">
          <TouchableOpacity onPress={handleLogout}>
            <Ionicons name="log-out-outline" size={24} color={appTheme.colors.error} />
          </TouchableOpacity>
        </TourTarget>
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
        <TutorModalHost>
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
                  tourId={item.tourId}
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
                tourId="header.logout"
                colors={appTheme.colors}
              />
            </ScrollView>
          </Animated.View>
        </View>
        </TutorModalHost>
      </Modal>

      <Modal
        visible={isRolePickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsRolePickerVisible(false)}
      >
        <TutorModalHost>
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
        </TutorModalHost>
      </Modal>

      <OperationChoiceHost />

      {/* This Tabs navigator wraps every authenticated screen purely to
          share one header (the tab bar itself is hidden, see tabBarStyle
          above) — it's never used for real tab-switching. Its router
          defaults backBehavior to 'firstRoute', which made every GO_BACK
          action (the header's own back arrow AND the Android hardware/
          gesture back, both of which dispatch GO_BACK against this same
          navigator) land on whichever screen happens to be first
          (dashboard), no matter which screen the person actually came
          from (tracker U1). 'history' makes it retrace the real navigation
          history instead. */}
      <Tabs screenOptions={screenOptions} backBehavior="history">
        {renderTabs()}
      </Tabs>

      {/* The interactive tutor: above every signed-in screen, never on the sign-in screens. */}
      <TutorOverlay />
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
