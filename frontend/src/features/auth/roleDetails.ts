import { Ionicons } from '@expo/vector-icons';
import { UserRole } from '../../types';

// Shared by RoleSelectorScreen and AppHeader - lives in its own file (not
// inside RoleSelectorScreen.tsx) so the two don't import each other, which
// used to create a require cycle logged once per app start.
export const roleDetails: { [key in UserRole]?: { title: string; icon: keyof typeof Ionicons.glyphMap } } = {
  admin: { title: 'Admin Control', icon: 'shield-checkmark' },
  gideon: { title: 'Gideon Commander', icon: 'star' },
  monitoring_evaluation: { title: 'M & E', icon: 'analytics' },
  inventory: { title: 'Inventory (Guardian)', icon: 'cube' },
  secretariat: { title: 'Secretariat (Secretary)', icon: 'document-text' },
  finance: { title: 'Finance (the Faithful Steward)', icon: 'wallet' },
  surveillance: { title: 'Surveillance', icon: 'videocam' },
  traffic_unit: { title: 'Traffic Unit', icon: 'car-sport' },
  crowd_control: { title: 'Crowd Control', icon: 'body' },
  access_control: { title: 'Access Control', icon: 'finger-print' },
  quick_response: { title: 'Quick Response Force', icon: 'flash' },
  transport_coordinator: { title: 'Transport Coordinator', icon: 'car-sport' },
  transport_dispatcher: { title: 'Transport Dispatcher', icon: 'bus' },
  transport_conductor: { title: 'Transport Conductor', icon: 'people' },
  transport_lead: { title: 'Transport Lead', icon: 'git-merge' },
};
