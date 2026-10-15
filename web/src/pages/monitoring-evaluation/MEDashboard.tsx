import React, { useState, useEffect } from 'react';
import { XCircle, Zap, ShieldCheck, BarChart3, Layers, Star, List, Download, Car, Clock, LineChart } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PageHeader, StatBox, StatRow, Section, TileGrid, RowList, COLORS, STAT } from '../../components/dashboard/DashboardParts';
import { GuideCard } from '../../components/shared/AttendanceCard';
import ForYouCard from '../../components/shared/ForYouCard';
import { blacklistApi, incidentApi, ruleEngineApi, ApiBlacklistEntry, ApiIncident, ApiTriggerLog } from '../../services/api';

// Mirrors frontend/src/features/m_and_e/screens/DashboardScreen.tsx (phone):
// "M&E Dashboard / Monitoring & Evaluation", Alerts / Blacklist / Events,
// M&E Controls, Recent Trigger Events, Quick Actions.
const MEDashboard: React.FC = () => {
  const navigate = useNavigate();
  const [blacklist, setBlacklist] = useState<ApiBlacklistEntry[]>([]);
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [triggerLogs, setTriggerLogs] = useState<ApiTriggerLog[]>([]);

  useEffect(() => {
    (async () => {
      const results = await Promise.allSettled([
        blacklistApi.getBlacklistedUsers(),
        incidentApi.getIncidents(),
        ruleEngineApi.getTriggerLogs(),
      ]);
      if (results[0].status === 'fulfilled' && results[0].value.success) setBlacklist(results[0].value.data || []);
      if (results[1].status === 'fulfilled' && results[1].value.success) setIncidents(results[1].value.data || []);
      if (results[2].status === 'fulfilled' && results[2].value.success) setTriggerLogs(results[2].value.data || []);
    })();
  }, []);

  const activeAlerts = incidents.filter((i) => (i.status as string) !== 'Resolved' && i.status !== 'Closed').length;
  const go = (page: string) => () => navigate(`/m-and-e?page=${page}`);

  return (
    <div className="p-6 space-y-6 max-w-3xl">
      <PageHeader title="M&E Dashboard" subtitle="Monitoring & Evaluation" Icon={LineChart} />

      <div data-tour="me.stats">
        <StatRow>
          <StatBox value={activeAlerts} label="Alerts" color={STAT.error} />
          <StatBox value={blacklist.length} label="Blacklist" color={STAT.warning} />
          <StatBox value={triggerLogs.length} label="Events" color={STAT.info} />
        </StatRow>
      </div>

      <ForYouCard />
      <GuideCard />

      <div data-tour="me.controls"><Section title="M&E Controls">
        <TileGrid items={[
          { Icon: XCircle, color: COLORS.error, title: 'Blacklist', subtitle: 'Threat Intel', onClick: go('blacklist') },
          { Icon: Zap, color: COLORS.violet, title: 'Rule Engine', subtitle: 'Detections', onClick: go('triggers') },
          { Icon: ShieldCheck, color: COLORS.success, title: 'Compliance', subtitle: 'Metrics', onClick: go('compliance') },
          { Icon: BarChart3, color: COLORS.info, title: 'Analytics', subtitle: 'Efficiency', tour: 'analytics.tile', onClick: go('analytics') },
          { Icon: Layers, color: COLORS.warning, title: 'Operations', subtitle: 'For Assessment', onClick: go('operation-history') },
          { Icon: Star, color: COLORS.warning, title: 'My Team', subtitle: 'Lead duties', tour: 'team.my_team', onClick: go('my-leadership') },
          { Icon: Clock, color: COLORS.success, title: 'Check-ins', subtitle: 'Who checked in, and where', tour: 'attendance.see_who_button', onClick: go('attendance') },
          { Icon: List, color: COLORS.info, title: 'Routine Checks', subtitle: 'Status reports from the field', tour: 'me.routine_tile', onClick: go('routine-checks') },
          { Icon: Layers, color: COLORS.info, title: 'Operation Map', subtitle: 'Venue, people and incidents', onClick: go('operation-map') },
        ]} />
      </Section></div>

      <div data-tour="me.recent_events"><Section title="Recent Trigger Events">
        {triggerLogs.slice(0, 4).map((log) => (
          <div key={log.id} className="flex items-center bg-white rounded-xl border border-gray-200 p-4">
            <div className="flex-1 min-w-0">
              <div className="text-base font-bold text-gray-900">{log.trigger?.name || 'System Alert'}</div>
              <div className="text-xs text-gray-500 truncate">{log.details}</div>
            </div>
            <span className="text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 ml-3">{log.trigger?.escalation_target || 'INFO'}</span>
          </div>
        ))}
        {triggerLogs.length === 0 && <p className="text-center text-sm italic text-gray-500 py-3">No recent trigger events</p>}
      </Section></div>

      <div data-tour="me.quick_actions"><Section title="Quick Actions">
        <RowList items={[
          { Icon: List, color: COLORS.warning, title: 'View Trigger Logs', subtitle: 'Full history of fired rules', onClick: go('triggers') },
          { Icon: Download, color: COLORS.success, title: 'Export Compliance', subtitle: 'Download audit reports', onClick: go('compliance') },
          { Icon: Car, color: COLORS.info, title: 'Transport Reports', subtitle: 'Routes, vehicles & alert activity log', tour: 'me.transport_reports_row', onClick: go('transport-reports') },
          { Icon: Clock, color: COLORS.error, title: 'Incident History', subtitle: 'Past Incidents', tour: 'me.incident_history_row', onClick: go('incident-history') },
          { Icon: Star, color: COLORS.warning, title: 'VIP Report', subtitle: 'Visit frequency & attendance', tour: 'me.vip_report_row', onClick: go('vip-report') },
        ]} />
      </Section></div>
    </div>
  );
};

export default MEDashboard;