import React, { useEffect, useState } from 'react';
import { Eye, PlusCircle, AlertCircle, Clock, Bell, Star, CheckCircle2, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import ShiftCheckInCard from '../shared/ShiftCheckInCard';
import AttendanceCard from '../../components/shared/AttendanceCard';
import RoleEscalationQueue from '../shared/RoleEscalationQueue';
import { PageHeader, StatBox, StatRow, Section, TileGrid, RowList, COLORS, STAT } from '../../components/dashboard/DashboardParts';
import { incidentApi, ApiIncident } from '../../services/api';

// Mirrors frontend/src/features/surveillance/screens/SurveillanceLogScreen.tsx
// (phone) - the real dashboard for this role: "Surveillance Log / Eyes on the
// Field", My Reports + Critical, shift card, Report & Escalate, the role's
// escalation queue, Recent Observations and VIEW REPORT HISTORY.
const SurveillanceLog: React.FC = () => {
  const navigate = useNavigate();
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await incidentApi.getIncidents();
        if (res.success && Array.isArray(res.data)) setIncidents(res.data);
      } catch {
        setIncidents([]);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const critical = incidents.filter((i) => i.severity === 'critical').length;
  const go = (page: string) => () => navigate(`/surveillance?page=${page}`);

  return (
    <div className="p-6 space-y-6 max-w-3xl">
      <PageHeader title="Surveillance Log" subtitle="Eyes on the Field" Icon={Eye} />

      <div data-tour="surv.stats">
      <StatRow>
        <StatBox value={incidents.length} label="My Reports" color={STAT.info} />
        <StatBox value={critical} label="Critical" color={STAT.error} />
      </StatRow>
      </div>

      <AttendanceCard />

      <ShiftCheckInCard />

      <Section title="Report & Escalate">
        <TileGrid items={[
          { Icon: PlusCircle, color: COLORS.info, title: 'Report', subtitle: 'Log Incident', tour: 'surv.report_tile', onClick: go('tag-incident') },
          { Icon: AlertCircle, color: COLORS.error, title: 'Alert QRF', subtitle: 'Escalate Now', onClick: go('emergency-push') },
          { Icon: Clock, color: COLORS.violet, title: 'My Reports', subtitle: 'Track Status', tour: 'surv.my_reports_tile', onClick: go('incident-history') },
          { Icon: Bell, color: COLORS.warning, title: 'Broadcasts', subtitle: 'Updates', onClick: go('notifications') },
          { Icon: Star, color: COLORS.warning, title: 'My Team', subtitle: 'Lead duties', tour: 'team.my_team', onClick: go('my-leadership') },
        ]} />
      </Section>

      <RoleEscalationQueue role="surveillance" />

      <div data-tour="surv.recent">
      <Section title="Recent Observations">
        {loading ? (
          <div className="flex justify-center py-3"><Loader2 className="w-5 h-5 animate-spin text-indigo-600" /></div>
        ) : incidents.length > 0 ? (
          <RowList items={incidents.slice(0, 5).map((incident) => ({
            Icon: incident.severity === 'critical' ? AlertCircle : CheckCircle2,
            color: incident.severity === 'critical' ? COLORS.error : COLORS.success,
            title: incident.type || 'Field Observation',
            subtitle: `${new Date(incident.created_at).toLocaleTimeString()} • ${incident.description}`,
            onClick: go('incident-history'),
          }))} />
        ) : (
          <p className="text-center text-gray-500 p-5">No recent observations logged</p>
        )}
      </Section>
      </div>

      <button onClick={go('incident-history')} aria-label="View report history"
        className="w-full py-[18px] rounded-xl bg-gray-100 border border-gray-200 text-indigo-600 font-extrabold text-sm tracking-wide hover:bg-gray-200">
        VIEW REPORT HISTORY
      </button>
    </div>
  );
};

export default SurveillanceLog;