import { User } from '../types';

export interface MockUser {
  id: string;
  username: string;
  password: string;
  name: string;
  role: string;
  avatar: string;
  email: string;
  department: string;
  badgeNumber: string;
  clearanceLevel: string;
  lastLogin?: string;
}

export interface Operation {
  id: string;
  title: string;
  date: string;
  time: string;
  event_date_raw?: string;
  location: string;
  venue?: string;
  gideon: string;
  gideon_id?: number | null;
  event_summary?: Record<string, any> | null;
  personnel: number;
  incidents: number;
  checkins: number;
  status: 'Active' | 'Standby';
  status_raw?: 'active' | 'pending';
  operational_zone_id?: number;
  incidentCount?: number;
}


export const mockUsers: MockUser[] = [
  // Admin Users
  {
    id: 'admin-001',
    username: 'admin.control',
    password: 'admin123',
    name: 'Administrator Control',
    role: 'admin',
    avatar: 'https://i.pravatar.cc/150?u=admin001',
    email: 'admin@ksfsecurity.com',
    department: 'Security Administration',
    badgeNumber: 'ADM-001',
    clearanceLevel: 'Level 5 - Full Access',
    lastLogin: '2024-12-15 08:00:00'
  },
  {
    id: 'admin-002',
    username: 'security.admin',
    password: 'secure456',
    name: 'Security Administrator',
    role: 'admin',
    avatar: 'https://i.pravatar.cc/150?u=admin002',
    email: 'security.admin@ksfsecurity.com',
    department: 'Security Administration',
    badgeNumber: 'ADM-002',
    clearanceLevel: 'Level 5 - Full Access',
    lastLogin: '2024-12-15 07:30:00'
  },

  // Gideon Commanders
  {
    id: 'gideon-001',
    username: 'gideon.alpha',
    password: 'gideon789',
    name: 'John Mitchell',
    role: 'gideon',
    avatar: 'https://i.pravatar.cc/150?u=gideon001',
    email: 'j.mitchell@ksfsecurity.com',
    department: 'Tactical Operations',
    badgeNumber: 'GID-001',
    clearanceLevel: 'Level 4 - Command Access',
    lastLogin: '2024-12-15 14:00:00'
  },
  {
    id: 'gideon-002',
    username: 'commander.bravo',
    password: 'command321',
    name: 'Sarah Commander',
    role: 'gideon',
    avatar: 'https://i.pravatar.cc/150?u=gideon002',
    email: 's.commander@ksfsecurity.com',
    department: 'Tactical Operations',
    badgeNumber: 'GID-002',
    clearanceLevel: 'Level 4 - Command Access',
    lastLogin: '2024-12-15 13:45:00'
  },

  // Unit Head Officers
  {
    id: 'unit-001',
    username: 'unit.martinez',
    password: 'unit654',
    name: 'Officer Martinez',
    role: 'unit_head',
    avatar: 'https://i.pravatar.cc/150?u=martinez',
    email: 'martinez@ksfsecurity.com',
    department: 'Quick Response Force',
    badgeNumber: 'QRF-001',
    clearanceLevel: 'Level 3 - Unit Command',
    lastLogin: '2024-12-15 14:30:00'
  },
  {
    id: 'unit-002',
    username: 'qrf.leader',
    password: 'qrf987',
    name: 'Team Leader Johnson',
    role: 'unit_head',
    avatar: 'https://i.pravatar.cc/150?u=johnson',
    email: 'johnson@ksfsecurity.com',
    department: 'Quick Response Force',
    badgeNumber: 'QRF-002',
    clearanceLevel: 'Level 3 - Unit Command',
    lastLogin: '2024-12-15 14:15:00'
  },

  // Team Members
  {
    id: 'team-001',
    username: 'officer.chen',
    password: 'team123',
    name: 'Officer Chen',
    role: 'team_member',
    avatar: 'https://i.pravatar.cc/150?u=chen',
    email: 'chen@ksfsecurity.com',
    department: 'Security Operations',
    badgeNumber: 'SEC-001',
    clearanceLevel: 'Level 2 - Field Operations',
    lastLogin: '2024-12-15 14:35:00'
  },
  {
    id: 'team-002',
    username: 'patrol.williams',
    password: 'patrol456',
    name: 'Officer Williams',
    role: 'team_member',
    avatar: 'https://i.pravatar.cc/150?u=williams',
    email: 'williams@ksfsecurity.com',
    department: 'Security Operations',
    badgeNumber: 'SEC-002',
    clearanceLevel: 'Level 2 - Field Operations',
    lastLogin: '2024-12-15 14:20:00'
  },
  {
    id: 'team-003',
    username: 'security.davis',
    password: 'secure789',
    name: 'Officer Davis',
    role: 'team_member',
    avatar: 'https://i.pravatar.cc/150?u=davis',
    email: 'davis@ksfsecurity.com',
    department: 'Security Operations',
    badgeNumber: 'SEC-003',
    clearanceLevel: 'Level 2 - Field Operations',
    lastLogin: '2024-12-15 14:10:00'
  },

  // M&E Analysts
  {
    id: 'me-001',
    username: 'analyst.smith',
    password: 'analyst123',
    name: 'Data Analyst Smith',
    role: 'm_and_e',
    avatar: 'https://i.pravatar.cc/150?u=analyst001',
    email: 'smith@ksfsecurity.com',
    department: 'Monitoring & Evaluation',
    badgeNumber: 'ME-001',
    clearanceLevel: 'Level 3 - Intelligence Access',
    lastLogin: '2024-12-15 09:00:00'
  },
  {
    id: 'me-002',
    username: 'intelligence.brown',
    password: 'intel456',
    name: 'Intelligence Officer Brown',
    role: 'm_and_e',
    avatar: 'https://i.pravatar.cc/150?u=analyst002',
    email: 'brown@ksfsecurity.com',
    department: 'Monitoring & Evaluation',
    badgeNumber: 'ME-002',
    clearanceLevel: 'Level 3 - Intelligence Access',
    lastLogin: '2024-12-15 08:45:00'
  },

  // Surveillance Operators
  {
    id: 'surv-001',
    username: 'surveillance.ops',
    password: 'surv123',
    name: 'Surveillance Operator',
    role: 'surveillance',
    avatar: 'https://i.pravatar.cc/150?u=surveillance001',
    email: 'surveillance@ksfsecurity.com',
    department: 'Surveillance Operations',
    badgeNumber: 'SUR-001',
    clearanceLevel: 'Level 2 - Monitoring Access',
    lastLogin: '2024-12-15 14:25:00'
  },
  {
    id: 'surv-002',
    username: 'camera.control',
    password: 'camera456',
    name: 'Camera Control Officer',
    role: 'surveillance',
    avatar: 'https://i.pravatar.cc/150?u=surveillance002',
    email: 'camera.control@ksfsecurity.com',
    department: 'Surveillance Operations',
    badgeNumber: 'SUR-002',
    clearanceLevel: 'Level 2 - Monitoring Access',
    lastLogin: '2024-12-15 14:00:00'
  },

  // Traffic Unit Officers
  {
    id: 'traffic-001',
    username: 'traffic.control',
    password: 'traffic123',
    name: 'Traffic Control Officer',
    role: 'traffic_unit',
    avatar: 'https://i.pravatar.cc/150?u=traffic001',
    email: 'traffic@ksfsecurity.com',
    department: 'Traffic Management',
    badgeNumber: 'TRF-001',
    clearanceLevel: 'Level 2 - Traffic Operations',
    lastLogin: '2024-12-15 14:40:00'
  },
  {
    id: 'traffic-002',
    username: 'parking.manager',
    password: 'parking456',
    name: 'Parking Manager',
    role: 'traffic_unit',
    avatar: 'https://i.pravatar.cc/150?u=traffic002',
    email: 'parking@ksfsecurity.com',
    department: 'Traffic Management',
    badgeNumber: 'TRF-002',
    clearanceLevel: 'Level 2 - Traffic Operations',
    lastLogin: '2024-12-15 13:30:00'
  }

  ,
  {
    id: 'crowd-001',
    username: 'crowd.control',
    password: 'crowd123',
    name: 'Crowd Controller',
    role: 'crowd_control',
    avatar: 'https://i.pravatar.cc/150?u=crowd001',
    email: 'crowd@ksfsecurity.com',
    department: 'Crowd Management',
    badgeNumber: 'CRD-001',
    clearanceLevel: 'Level 2 - Crowd Operations',
    lastLogin: '2025-09-22 10:00:00'
  }
];

// Legacy team members data for backward compatibility
export const teamMembers: User[] = [
  { id: '1', name: 'John Mitchell', role: 'gideon', roles: ['gideon'], avatar: 'https://i.pravatar.cc/150?u=mitchell', details: 'Security Officer • Unit Alpha' },
  { id: '2', name: 'Sarah Johnson', role: 'unit_head', roles: ['unit_head'], avatar: 'https://i.pravatar.cc/150?u=johnson', details: 'Team Lead • Unit Bravo' },
  { id: '3', name: 'Mike Rodriguez', role: 'team_member', roles: ['team_member'], avatar: 'https://i.pravatar.cc/150?u=rodriguez', details: 'Specialist • Unit Charlie' },
  { id: '4', name: 'Emily White', role: 'team_member', roles: ['team_member'], avatar: 'https://i.pravatar.cc/150?u=white', details: 'Patrol • Unit Alpha' },
  { id: '5', name: 'David Green', role: 'team_member', roles: ['team_member'], avatar: 'https://i.pravatar.cc/150?u=green', details: 'Specialist • Unit Bravo' },
];
