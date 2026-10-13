import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  UserPlus, CreditCard, BarChart3, Award, Flag, Gem, Navigation, Building2, BadgeCheck, Rocket, Calendar,
  Map, Car, MessagesSquare, AlertTriangle, Bell, Server, GraduationCap, Clock, FileText, Search,
  ShieldCheck, ChevronRight, Bot, ShieldAlert, type LucideIcon,
} from 'lucide-react';
import { adminApi } from '../../services/api';
import { GuideCard } from '../../components/shared/AttendanceCard';
import ForYouCard from '../../components/shared/ForYouCard';
import AssistantPanel from '../../components/shared/AssistantPanel';
import ProblemsCard from '../../components/shared/ProblemsCard';
import { findingsApi } from '../../services/findingsApi';

interface Tile {
  Icon: LucideIcon;
  color: string;
  title: string;
  subtitle: string;
  page: string;
}

// Colours mirror the phone's theme (info / success / warning / error) and the
// decorative accents it uses for a few tiles.
const INFO = '#3B82F6';
const SUCCESS = '#10B981';
const WARNING = '#F59E0B';
const ERROR = '#EF4444';

// Mirrors frontend/src/features/admin/screens/DashboardScreen.tsx (phone):
// the same header, the same two numbers, and the same five groups with the same
// tiles, in the same order, with the same titles and subtitles. Grid groups are
// two across; Monitoring & Access and Communication & Safety are full-width rows.
// Marks for the interactive tutor (see components/tutor/targets.ts)
const ADMIN_TILE_TOUR: Record<string, string> = {
  operations: 'admin.operations_tile',
  findings: 'admin.problems_tile',
  'user-management': 'admin.users_tile',
  communication: 'admin.broadcast_tile',
};

const HIERARCHY: Tile[] = [
  { Icon: UserPlus, color: INFO, title: 'Users', subtitle: 'Accounts', page: 'user-management' },
  { Icon: CreditCard, color: '#EC4899', title: 'Manage VIPs', subtitle: 'Directory & Vehicles', page: 'manage-vips' },
  { Icon: BarChart3, color: '#EC4899', title: 'VIP Report', subtitle: 'Visit Frequency', page: 'vip-report' },
  { Icon: Award, color: '#8B5CF6', title: 'Roles', subtitle: 'Permissions', page: 'roles' },
];

const OVERSIGHT: Tile[] = [
  { Icon: Flag, color: ERROR, title: 'Manage Ops', subtitle: 'View & Schedule', page: 'operations' },
  { Icon: Gem, color: WARNING, title: 'Gideon', subtitle: 'Commanders', page: 'assign-gideon' },
  { Icon: Navigation, color: INFO, title: 'GPS Live', subtitle: 'Tracking', page: 'gps-tracking' },
  { Icon: Building2, color: WARNING, title: 'Regional', subtitle: 'Structure', page: 'workforce-management' },
  { Icon: BadgeCheck, color: '#8A4A2F', title: 'ID Management', subtitle: 'Workforce IDs', page: 'id-management' },
  { Icon: Rocket, color: '#6366F1', title: 'Setup Wizard', subtitle: 'First-time Onboarding', page: 'onboarding-wizard' },
  { Icon: Calendar, color: SUCCESS, title: 'Shift Schedule', subtitle: 'Create & manage shifts', page: 'schedules' },
  { Icon: Clock, color: SUCCESS, title: 'Check-ins', subtitle: 'Who checked in, and where', page: 'attendance' },
  { Icon: FileText, color: INFO, title: 'Routine Checks', subtitle: 'Status reports from the field', page: 'routine-checks' },
  { Icon: Map, color: INFO, title: 'Operation Map', subtitle: 'Venue, people and incidents', page: 'operation-map' },
];

const MONITORING: Tile[] = [
  { Icon: Map, color: '#8B5CF6', title: 'Central Map', subtitle: 'Live operations map', page: 'central-map' },
  { Icon: Car, color: '#0EA5E9', title: 'Vehicles', subtitle: 'Access & entry logs', page: 'vehicles' },
  { Icon: BarChart3, color: WARNING, title: 'Analytics', subtitle: 'Reports & metrics', page: 'analytics' },
];

const COMMUNICATION: Tile[] = [
  { Icon: MessagesSquare, color: SUCCESS, title: 'Broadcast Hub', subtitle: 'Global announcements & alerts', page: 'communication' },
  { Icon: AlertTriangle, color: ERROR, title: 'Emergency Push', subtitle: 'Instant system-wide emergency alert', page: 'emergency-push' },
  { Icon: Bell, color: WARNING, title: 'Alerts', subtitle: 'System alerts & notices', page: 'alerts' },
];

const AUDIT: Tile[] = [
  { Icon: Server, color: '#64748B', title: 'System Logs', subtitle: 'Audit Trail', page: 'audit-logs' },
  { Icon: GraduationCap, color: '#A855F7', title: 'Training', subtitle: 'SOPs/Docs', page: 'training-center' },
  { Icon: Clock, color: ERROR, title: 'Incident History', subtitle: 'Past Incidents', page: 'incidents' },
  { Icon: FileText, color: '#A855F7', title: 'SOPs', subtitle: 'Procedures', page: 'sops' },
  { Icon: Search, color: '#64748B', title: 'Lost & Found', subtitle: 'Item Registry', page: 'lost-and-found' },
  { Icon: BarChart3, color: SUCCESS, title: 'Daily Analytics', subtitle: 'Attendance, incidents & trends', page: 'daily-summary' },
  { Icon: BarChart3, color: INFO, title: 'Analytics Studio', subtitle: 'Charts, trends & estimates', page: 'insights' },
  { Icon: ShieldAlert, color: ERROR, title: 'Problems', subtitle: 'What the system found by itself', page: 'findings' },
];

const AdminDashboard: React.FC = () => {
  const navigate = useNavigate();
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [totalUsers, setTotalUsers] = useState(0);
  const [problems, setProblems] = useState<{ open: number; critical: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const [analytics, counts] = await Promise.allSettled([
          adminApi.getAdminAnalytics(),
          adminApi.getAdminUserCounts(),
        ]);
        if (cancelled) return;
        const a = analytics.status === 'fulfilled' && analytics.value.success ? analytics.value.data : null;
        const c = counts.status === 'fulfilled' && counts.value.success ? counts.value.data : null;
        setTotalUsers(a?.total_users ?? c?.total ?? 0);
      } catch {
        // keep the last numbers shown
      }
    };
    load();
    const loadProblems = () => findingsApi.summary()
      .then((r) => { if (!cancelled && r.success && r.data) setProblems({ open: r.data.open, critical: r.data.critical }); })
      .catch(() => { /* no badge */ });
    loadProblems();
    // The phone re-reads these every 60 seconds while the screen is open.
    const timer = setInterval(() => { load(); loadProblems(); }, 60000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  const go = (page: string) => navigate(`/admin?page=${page}`);

  const renderGrid = (items: Tile[]) => (
    <div className="grid grid-cols-2 gap-4">
      {items.map((t) => (
        <button
          key={t.title}
          onClick={() => go(t.page)}
          data-tour={ADMIN_TILE_TOUR[t.page]}
          aria-label={`${t.title} - ${t.subtitle}`}
          className="text-left bg-white rounded-2xl border border-gray-200 p-5 shadow-sm hover:shadow-md hover:border-gray-300 transition"
        >
          <span className="relative w-12 h-12 rounded-xl flex items-center justify-center mb-4" style={{ backgroundColor: t.color }}>
            <t.Icon className="w-6 h-6 text-white" />
            {t.page === 'findings' && problems && problems.open > 0 && (
              <span
                className={`absolute -top-2 -right-2 min-w-[1.5rem] h-6 px-1.5 rounded-full text-xs font-extrabold text-white flex items-center justify-center ${problems.critical > 0 ? 'bg-red-600' : 'bg-amber-500'}`}
                aria-label={`${problems.open} need attention`}
              >
                {problems.open}
              </span>
            )}
          </span>
          <span className="block text-base font-bold text-gray-900">{t.title}</span>
          <span className="block text-sm text-gray-500 mt-0.5">{t.subtitle}</span>
        </button>
      ))}
    </div>
  );

  const renderRows = (items: Tile[]) => (
    <div className="space-y-3">
      {items.map((t) => (
        <button
          key={t.title}
          onClick={() => go(t.page)}
          data-tour={ADMIN_TILE_TOUR[t.page]}
          aria-label={`${t.title} - ${t.subtitle}`}
          className="w-full flex items-center gap-4 text-left bg-white rounded-2xl border border-gray-200 p-4 shadow-sm hover:shadow-md hover:border-gray-300 transition"
        >
          <span className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: t.color }}>
            <t.Icon className="w-6 h-6 text-white" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-base font-bold text-gray-900">{t.title}</span>
            <span className="block text-sm text-gray-500">{t.subtitle}</span>
          </span>
          <ChevronRight className="w-5 h-5 text-gray-400 flex-shrink-0" />
        </button>
      ))}
    </div>
  );

  const section = (title: string, body: React.ReactNode) => (
    <section className="space-y-3">
      <h2 className="text-xl font-extrabold text-gray-900">{title}</h2>
      {body}
    </section>
  );

  return (
    <div className="p-6 space-y-6 max-w-3xl">
      <div className="flex items-center gap-4">
        <span className="w-12 h-12 rounded-full bg-indigo-100 flex items-center justify-center">
          <ShieldCheck className="w-6 h-6 text-indigo-600" />
        </span>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">System Admin</h1>
          <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase">Architecture &amp; Governance</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3">
        <div className="rounded-xl text-white p-5 text-center shadow-sm" style={{ backgroundColor: '#0C7A52' }}>
          <div className="text-4xl font-extrabold">{totalUsers}</div>
          <div className="text-sm font-bold mt-1">Total Users</div>
        </div>
      </div>

      <ProblemsCard />
      <ForYouCard />
      <GuideCard withAssistant={false} />

      <div data-tour="dashboard.assistant_card" className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3 shadow-sm">
        <div className="flex items-center gap-4">
          <span className="w-14 h-14 rounded-2xl bg-emerald-600 flex items-center justify-center shrink-0"><Bot className="w-7 h-7 text-white" /></span>
          <div className="min-w-0">
            <h3 className="text-2xl font-black text-gray-900">KSF Assistant</h3>
            <p className="text-sm text-gray-500">Tell me what to do and I will do it with you, step by step.</p>
          </div>
        </div>
        <button onClick={() => setAssistantOpen(true)} data-tour="nav.assistant" className="w-full h-14 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-lg font-extrabold flex items-center justify-center gap-2">
          <Bot className="w-5 h-5" /> Open the Assistant
        </button>
        {assistantOpen && <AssistantPanel onClose={() => setAssistantOpen(false)} />}
      </div>

      {section('Hierarchy Management', renderGrid(HIERARCHY))}
      {section('Operation Oversight', renderGrid(OVERSIGHT))}
      {section('Monitoring & Access', renderRows(MONITORING))}
      {section('Communication & Safety', renderRows(COMMUNICATION))}
      {section('Audit & Compliance', renderGrid(AUDIT))}
    </div>
  );
};

export default AdminDashboard;
