import React, { useState, useEffect } from 'react';
import { Star, Car, FileText, AlertCircle, List, Search, AlertTriangle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import ShiftCheckInCard from '../shared/ShiftCheckInCard';
import AttendanceCard from '../../components/shared/AttendanceCard';
import RoleEscalationQueue from '../shared/RoleEscalationQueue';
import { PageHeader, StatBox, StatRow, Section, TileGrid, COLORS, STAT } from '../../components/dashboard/DashboardParts';
import { vipMemberApi, trafficControlApi, incidentApi, broadcastApi } from '../../services/api';

// Mirrors frontend/src/features/access_control/screens/DashboardScreen.tsx
// ("VIP & Access / Security Perimeter"): three stats, the shift check-in card,
// "Core Functions", the role's escalation queue, Entry Guidelines and the
// CONTACT COMMAND button (a direct text broadcast to admin + gideon).
const AccessControlDashboard: React.FC = () => {
  const navigate = useNavigate();
  const [vipsPresent, setVipsPresent] = useState(0);
  const [totalVehicles, setTotalVehicles] = useState(0);
  const [totalIncidents, setTotalIncidents] = useState(0);
  const [contactSending, setContactSending] = useState(false);

  useEffect(() => {
    (async () => {
      const results = await Promise.allSettled([
        vipMemberApi.getAllVipMembers(),
        trafficControlApi.getAllVehicles(),
        incidentApi.getIncidents(),
      ]);
      if (results[0].status === 'fulfilled' && results[0].value.success) setVipsPresent(results[0].value.data.filter((v) => v.present).length);
      if (results[1].status === 'fulfilled' && results[1].value.success) setTotalVehicles(results[1].value.data.length);
      if (results[2].status === 'fulfilled' && results[2].value.success) setTotalIncidents(results[2].value.data.length);
    })();
  }, []);

  const handleContactCommand = async () => {
    setContactSending(true);
    try {
      await broadcastApi.createBroadcast({
        title: 'Emergency: Access Control Assistance',
        type: 'text',
        message: 'Access officer requesting assistance.',
        targets: [{ role_name: 'admin' }, { role_name: 'gideon' }],
      });
      alert('Command center notified.');
    } catch {
      alert('Failed to alert.');
    } finally {
      setContactSending(false);
    }
  };

  const go = (page: string) => () => navigate(`/access-control?page=${page}`);

  return (
    <div className="p-6 space-y-6 max-w-3xl">
      <PageHeader title="VIP & Access" subtitle="Security Perimeter" Icon={Star} />

      <StatRow>
        <StatBox value={vipsPresent} label="VIPs On Site" color={STAT.warning} />
        <StatBox value={totalVehicles} label="Vehicles" color={STAT.success} />
        <StatBox value={totalIncidents} label="Incidents" color={STAT.error} />
      </StatRow>

      <AttendanceCard />

      <ShiftCheckInCard />

      <Section title="Core Functions">
        <TileGrid items={[
          { Icon: Star, color: COLORS.warning, title: 'Manage VIPs', subtitle: 'Directory & Vehicles', tour: 'ac.vip_tile', onClick: go('vip-management') },
          { Icon: Car, color: COLORS.success, title: 'Vehicle Log', subtitle: 'Entry/Exit', tour: 'ac.vehicle_log_tile', onClick: go('vehicle-access-management') },
          { Icon: FileText, color: COLORS.info, title: 'Report Incident', subtitle: 'Create New', tour: 'incident.report_button', onClick: go('incident-tagging') },
          { Icon: AlertCircle, color: COLORS.error, title: 'Escalate', subtitle: 'Alert QRF', onClick: go('emergency-push') },
          { Icon: List, color: COLORS.violet, title: 'Incident History', subtitle: 'View Logs', onClick: go('incident-logs') },
          { Icon: Star, color: COLORS.warning, title: 'My Team', subtitle: 'Lead duties', tour: 'team.my_team', onClick: go('my-leadership') },
          { Icon: Search, color: COLORS.slate, title: 'Lost & Found', subtitle: 'Item Registry', onClick: go('lost-found') },
        ]} />
      </Section>

      <RoleEscalationQueue role="access_control" />

      <Section title="Entry Guidelines">
        <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-2">
          <p className="text-sm font-semibold text-gray-500">• Verify VIP identity using registry photo</p>
          <p className="text-sm font-semibold text-gray-500">• Capture vehicle plate for all VIP arrivals</p>
          <p className="text-sm font-semibold text-gray-500">• Escalate any unauthorized entry attempts</p>
        </div>
      </Section>

      <button onClick={handleContactCommand} disabled={contactSending} aria-label="Contact command center" data-tour="ac.contact_command"
        className="w-full flex items-center justify-center gap-3 py-[18px] rounded-2xl bg-red-500 text-white font-black text-base tracking-wide hover:bg-red-600 disabled:opacity-50">
        <AlertTriangle className="w-6 h-6" /> {contactSending ? 'SENDING...' : 'CONTACT COMMAND'}
      </button>
    </div>
  );
};

export default AccessControlDashboard;