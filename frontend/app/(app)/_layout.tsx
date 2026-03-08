import React, { useEffect, useRef, useState } from 'react';
import { View, ActivityIndicator, TouchableOpacity, Modal, ScrollView, StyleSheet, Animated, Dimensions, Pressable, Text } from 'react-native';
import { Tabs, router, Redirect, usePathname } from 'expo-router';
import { useSelector, useDispatch } from 'react-redux';
import { Ionicons } from '@expo/vector-icons';
import { RootState } from '../../src/state/store';
import { theme } from '../../src/theme/theme';
import { useAppTheme } from '../../src/theme/useAppTheme';
import { useTheme } from '../../src/theme/ThemeContext';
import { logout } from '../../src/state/features/authSlice';
import * as Location from 'expo-location';
import { useUpdateUserLocationMutation, useGetLockdownStatusQuery } from '../../src/state/features/apiSlice';
import { canAccessScreen } from '../../src/utils/rolePermissions';
import { UserRole } from '../../src/types';
import FloatingAIChat from '../../src/features/shared/components/FloatingAIChat';
import LockdownBlockScreen from '../../src/features/shared/components/LockdownBlockScreen';
import { usePinLock } from '../../hooks/usePinLock';
import { apiClient } from '../../src/api';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const DRAWER_WIDTH = SCREEN_WIDTH * 0.75;

const LOCKDOWN_POLLING_INTERVAL = 10000;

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
}

const DrawerItem = ({ title, icon, onPress, isActive }: DrawerItemProps) => (
  <TouchableOpacity
    style={[styles.drawerItem, isActive && styles.drawerItemActive]}
    onPress={onPress}
    activeOpacity={0.7}
  >
    <Ionicons
      name={icon as keyof typeof Ionicons.glyphMap}
      size={22}
      color={isActive ? theme.colors.primary : theme.colors.text}
      style={styles.drawerItemIcon}
    />
    <Text style={[styles.drawerItemText, isActive && styles.drawerItemTextActive]}>
      {title}
    </Text>
  </TouchableOpacity>
);

export default function AppLayout() {
  const pathname = usePathname();
  const appTheme = useAppTheme();
  const { user, isAuthenticated, selectedRole, token } = useSelector((state: RootState) => state.auth);
  const dispatch = useDispatch();
  const { theme, isDark, toggleTheme } = useTheme();
  const [updateUserLocation] = useUpdateUserLocationMutation();
  const [isLockdown, setIsLockdown] = useState(false);
  const [isLoadingLockdown, setIsLoadingLockdown] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const slideAnim = useRef(new Animated.Value(-DRAWER_WIDTH)).current;
  const overlayAnim = useRef(new Animated.Value(0)).current;

  const { data: lockdownData } = useGetLockdownStatusQuery(undefined, {
    pollingInterval: token ? LOCKDOWN_POLLING_INTERVAL : 0,
    skip: !token,
  });

  const lastLocationRef = useRef<{ latitude: number; longitude: number; address: string } | null>(null);

  useEffect(() => {
    if (lockdownData !== undefined) {
      const lockdownStatus = lockdownData.lockdown || false;
      setIsLockdown(lockdownStatus);
      
      const userRoles = user?.roles || [];
      const hasElevatedRole = userRoles.some((role: string) => 
        role === 'admin' || role === 'gideon'
      );
      
      setIsLoadingLockdown(false);
    }
  }, [lockdownData, user?.roles]);

  usePinLock();

  useEffect(() => {
    let locationInterval: any;

    const startLocationTracking = async () => {
      if (!token) return;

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
  }, [token, updateUserLocation]);

  useEffect(() => {
    if (!isAuthenticated) {
      router.replace('/(auth)/login');
    } else if (isAuthenticated && !selectedRole) {
      router.replace('/(auth)/roleSelector');
    }
  }, [isAuthenticated, selectedRole]);

  const handleLogout = () => {
    dispatch(logout());
    router.replace('/(auth)/login');
  };

  const goToRoleSelector = () => {
    router.replace('/(auth)/roleSelector');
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
    const screenName = pathname.replace('/(app)/', '').replace(/^\//, '');
    // Allow dashboard and settings for all roles
    if (!screenName || screenName === 'dashboard' || screenName === 'settings') return;
    if (!canAccessScreen(selectedRole as UserRole, screenName)) {
      console.warn(`[RouteGuard] Role "${selectedRole}" cannot access "${screenName}". Redirecting.`);
      router.replace('/(app)/dashboard');
    }
  }, [pathname, selectedRole]);

  if (!isAuthenticated || !selectedRole || isLoadingLockdown) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: appTheme.colors.background }}>
        <ActivityIndicator color={appTheme.colors.primary} />
      </View>
    );
  }

  const userRoles = user?.roles || [];
  const hasElevatedRole = userRoles.some((role: string) => 
    role === 'admin' || role === 'gideon'
  );

  if (isLockdown && !hasElevatedRole) {
    return <LockdownBlockScreen />;
  }

  const getIcon = (name: keyof typeof Ionicons.glyphMap) =>
    ({ color, size }: { color: string; size: number }) =>
      <Ionicons name={name} color={color} size={size} />;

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
    teamCommunication: { title: 'Communication', icon: 'chatbubbles-outline' },
    fullCameraGrid: { title: 'Camera Grid', icon: 'grid-outline' },
    badgePass: { title: 'Badge Pass', icon: 'card-outline' },
    centralMap: { title: 'Central Map', icon: 'map-outline' },
    vehicles: { title: 'Vehicles', icon: 'car-sport-outline' },
    crowdAnalytics: { title: 'Crowd Analytics', icon: 'analytics-outline' },
    liveVehicleEntry: { title: 'Live Vehicle Entry', icon: 'car-outline' },
    notifications: { title: 'Notifications', icon: 'notifications-outline' },
    analytics: { title: 'Analytics', icon: 'bar-chart-outline' },
    settings: { title: 'Settings', icon: 'settings-outline' },
    bulkOperations: { title: 'Bulk Operations', icon: 'layers-outline' },
    auditLogs: { title: 'Audit Logs', icon: 'document-text-outline' },
    idManagement: { title: 'ID Management', icon: 'id-card-outline' },
    roleSelector: { title: 'Role Selector', icon: 'swap-horizontal-outline' },
    manageStructure: { title: 'Manage Structure', icon: 'business-outline' },
    addUnit: { title: 'Add Unit', icon: 'add-circle-outline' },
    addRegion: { title: 'Add Region', icon: 'add-circle-outline' },
    addWorkforce: { title: 'Add Workforce', icon: 'people-add-outline' },
    addDepartment: { title: 'Add Department', icon: 'business-outline' },
    roleAssignment: { title: 'Role Assignment', icon: 'person-add-outline' },
    createShift: { title: 'Create Shift', icon: 'time-outline' },
    transportCoordinator: { title: 'Coordinator', icon: 'person-outline' },
    transportRouteDetail: { title: 'Routes', icon: 'car-outline' },
    transportDispatcher: { title: 'Dispatcher', icon: 'car-sport-outline' },
    transportUpdateReport: { title: 'Update Report', icon: 'analytics-outline' },
    transportRoutes: { title: 'Routes', icon: 'car-outline' },
    transportFleet: { title: 'Fleet', icon: 'bus-outline' },
    transportAlerts: { title: 'Alerts', icon: 'warning-outline' },
    transportAlertsTasks: { title: 'Alerts', icon: 'warning-outline' },
    transportLeadDashboard: { title: 'Lead Dashboard', icon: 'grid-outline' },
    transportVehicleAssignment: { title: 'Assign Vehicle', icon: 'add-circle-outline' },
    transportVehicleDetail: { title: 'Vehicle', icon: 'bus-outline' },
    transportOperationsLog: { title: 'Operations Log', icon: 'document-text-outline' },
    transportShiftRoster: { title: 'Shifts', icon: 'calendar-outline' },
    geofencing: { title: 'Geofencing', icon: 'location-outline' },
    emergencyPush: { title: 'Emergency Alerts', icon: 'alert-circle-outline' },
    unitHeadAssignment: { title: 'Unit Head Assignment', icon: 'person-add-outline' },
    lockdown: { title: 'Lockdown', icon: 'lock-closed-outline' },
    unitPerformance: { title: 'Performance', icon: 'analytics-outline' },
    dailySummary: { title: 'Daily Summary', icon: 'document-text-outline' },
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
    addSubUnit: { title: 'Add Sub-Unit', icon: 'add-circle-outline' },
  };

  const roleTabConfigs: Record<string, Record<string, { title?: string; icon?: string }>> = {
    admin: {
      dashboard: { title: 'Dashboard', icon: 'grid' },
      users: { title: 'Users', icon: 'people' },
      operations: { title: 'Operations', icon: 'server' },
      tracking: { title: 'Tracking', icon: 'navigate' },
      addSubUnit: { title: 'Add Sub-Unit', icon: 'add-circle-outline' },
      trainingCenter: { title: 'Training Center', icon: 'school-outline' },
    },
    gideon: {
      dashboard: { title: 'Dashboard', icon: 'grid-outline' },
      map: { title: 'Map', icon: 'map-outline' },
      reports: { title: 'Reports', icon: 'document-text-outline' },
      broadcast: { title: 'Broadcast', icon: 'megaphone-outline' },
      settings: { title: 'Settings', icon: 'settings-outline' },
    },
    unit_head: {
      dashboard: { title: 'Dashboard', icon: 'home-outline' },
      team: { title: 'Team', icon: 'people-outline' },
      status: { title: 'Status', icon: 'notifications-outline' },
      reports: { title: 'Reports', icon: 'bar-chart-outline' },
      settings: { title: 'Settings', icon: 'settings-outline' },
    },
    team_member: {
      dashboard: { title: 'Home', icon: 'home-outline' },
      reports: { title: 'Report', icon: 'document-text' },
      teamCommunication: { title: 'Chat', icon: 'chatbubbles-outline' },
      tracking: { title: 'Check', icon: 'checkmark-circle-outline' },
      map: { title: 'SOS', icon: 'alert-circle-outline' },
    },
    monitoring_evaluation: {
      dashboard: { title: 'Dashboard', icon: 'grid-outline' },
      analytics: { title: 'Analytics', icon: 'bar-chart-outline' },
      'blacklist/': { title: 'Blacklist', icon: 'close-circle-outline' },
      'rule_engine/': { title: 'Triggers', icon: 'flash-outline' },
      'compliance/': { title: 'Compliance', icon: 'shield-checkmark-outline' },
    },
    surveillance: {
      dashboard: { title: 'Surveillance', icon: 'videocam' },
      reports: { title: 'Report', icon: 'document-text' },
      incidentHistory: { title: 'History', icon: 'time-outline' },
      settings: { title: 'Settings', icon: 'settings-outline' },
    },
    traffic_unit: {
      dashboard: { title: 'Dashboard', icon: 'speedometer-outline' },
      liveVehicleEntry: { title: 'Entry', icon: 'car-outline' },
      reports: { title: 'Reports', icon: 'clipboard-outline' },
      settings: { title: 'Settings', icon: 'settings-outline' },
    },
    crowd_control: {
      dashboard: { title: 'Dashboard', icon: 'grid-outline' },
      reports: { title: 'Reports', icon: 'clipboard-outline' },
      teamCommunication: { title: 'Chat', icon: 'chatbubbles-outline' },
    },
    access_control: {
      dashboard: { title: 'Dashboard', icon: 'grid-outline' },
      vehicles: { title: 'Vehicles', icon: 'car-sport-outline' },
      badgePass: { title: 'VIP', icon: 'star-outline' },
      reports: { title: 'Report', icon: 'eye-outline' },
    },
    quick_response: {
      dashboard: { title: 'Dashboard', icon: 'speedometer-outline' },
      map: { title: 'Map', icon: 'map-outline' },
      incidentHistory: { title: 'Closed Today', icon: 'time-outline' },
      settings: { title: 'Settings', icon: 'settings-outline' },
    },
    transport_coordinator: {
      dashboard: { title: 'Dashboard', icon: 'grid-outline' },
      transportCoordinator: { title: 'My Route', icon: 'car-outline' },
      transportRouteDetail: { title: 'Routes', icon: 'car-sport-outline' },
      transportUpdateReport: { title: 'Report', icon: 'analytics-outline' }
    },
    transport_dispatcher: {
      dashboard: { title: 'Dashboard', icon: 'grid-outline' },
      transportDispatcher: { title: 'Dispatch', icon: 'car-outline' },
      transportRouteDetail: { title: 'Routes', icon: 'car-sport-outline' },
      transportAlertsTasks: { title: 'Alerts', icon: 'warning-outline' }
    },
    transport_lead: {
      dashboard: { title: 'Overview', icon: 'grid-outline' },
      transportRoutes: { title: 'Routes', icon: 'car-outline' },
      transportFleet: { title: 'Fleet', icon: 'bus-outline' },
      transportAlerts: { title: 'Alerts', icon: 'warning-outline' }
    }
  };

  // Validate selected role exists in config
  if (!selectedRole || !roleTabConfigs[selectedRole]) {
    console.warn(`Role not found in config: ${selectedRole}`);
    return <Redirect href="/(auth)/roleSelector" />;
  }

  const visibleTabs = roleTabConfigs[selectedRole] || {};
  const currentPath = pathname.replace('/(app)/', '').replace('/', '');

  const getDrawerItems = () => {
    return Object.keys(visibleTabs).map((screenName) => {
      const config = visibleTabs[screenName] || screenConfigs[screenName];
      const icon = config.icon || 'ellipse';
      return {
        screenName,
        title: config.title || screenName,
        icon,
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
      backgroundColor: appTheme.colors.black,
    },
    headerTintColor: appTheme.colors.text,
    headerLeft: () => (
      <TouchableOpacity onPress={openDrawer} style={{ marginLeft: 15 }}>
        <Ionicons name="menu-outline" size={24} color={appTheme.colors.text} />
      </TouchableOpacity>
    ),
    headerRight: () => (
      <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: 15 }}>
        <TouchableOpacity onPress={goToRoleSelector} style={{ marginRight: 15 }}>
          <Ionicons name="swap-horizontal-outline" size={24} color={appTheme.colors.text} />
        </TouchableOpacity>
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
                backgroundColor: appTheme.colors.black,
              },
            ]}
          >
            <View style={[styles.drawerHeader, { backgroundColor: appTheme.colors.primary }]}>
              <Ionicons name="person-circle" size={50} color="#FFFFFF" />
              <View style={styles.drawerHeaderText}>
                <Text style={styles.drawerUserName}>{user?.name}</Text>
                <Text style={styles.drawerRoleName}>{selectedRole?.replace(/_/g, ' ').toUpperCase()}</Text>
              </View>
            </View>

            <ScrollView style={styles.drawerContent} showsVerticalScrollIndicator={false}>
              {drawerItems.map((item) => (
                <DrawerItem
                  key={item.screenName}
                  title={item.title}
                  icon={item.icon}
                  isActive={item.isActive}
                  onPress={() => navigateToScreen(item.screenName)}
                />
              ))}

              <View style={styles.drawerDivider} />

              <DrawerItem
                title="Logout"
                icon="log-out-outline"
                onPress={handleLogout}
              />
            </ScrollView>
          </Animated.View>
        </View>
      </Modal>

      <Tabs screenOptions={screenOptions}>
        {renderTabs()}
      </Tabs>
      <FloatingAIChat />
    </View>
  );
}

const styles = StyleSheet.create({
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
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '600',
  },
  drawerRoleName: {
    color: 'rgba(255, 255, 255, 0.8)',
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
  drawerItemActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  drawerItemIcon: {
    marginRight: 15,
  },
  drawerItemText: {
    fontSize: 16,
    fontWeight: '500',
    color: theme.colors.text,
  },
  drawerItemTextActive: {
    fontWeight: '700',
    color: theme.colors.primary,
  },
  drawerDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    marginVertical: 10,
    marginHorizontal: 20,
  },
});
