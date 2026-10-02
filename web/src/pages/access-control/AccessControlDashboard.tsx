import React, { useState, useEffect } from 'react';
import {
  Star,
  Car,
  FileText,
  AlertCircle,
  List,
  Search,
  AlertTriangle,
} from 'lucide-react';
import ShiftCheckInCard from '../shared/ShiftCheckInCard';
import { vipMemberApi, trafficControlApi, incidentApi, broadcastApi } from '../../services/api';

// Mirrors frontend/src/features/access_control/screens/DashboardScreen.tsx
// ("VIP & Access") exactly: three stats, a shift check-in card, the "Core
// Functions" action grid (every tile in rolePermissions.ts's allowedScreens
// list for this role), entry guidelines, and the Contact Command button
// (a direct text broadcast to admin+gideon, not the Escalate/emergencyPush
// screen - that's a separate tile on the phone too).
const AccessControlDashboard: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [vipsPresent, setVipsPresent] = useState(0);
  const [totalVehicles, setTotalVehicles] = useState(0);
  const [totalIncidents, setTotalIncidents] = useState(0);
  const [contactSending, setContactSending] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const results = await Promise.allSettled([
          vipMemberApi.getAllVipMembers(),
          trafficControlApi.getAllVehicles(),
          incidentApi.getIncidents(),
        ]);
        if (results[0].status === 'fulfilled' && results[0].value.success) {
          setVipsPresent(results[0].value.data.filter(v => v.present).length);
        }
        if (results[1].status === 'fulfilled' && results[1].value.success) {
          setTotalVehicles(results[1].value.data.length);
        }
        if (results[2].status === 'fulfilled' && results[2].value.success) {
          setTotalIncidents(results[2].value.data.length);
        }
      } finally {
        setLoading(false);
      }
    };
    fetchData();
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

  const tiles = [
    { title: 'Manage VIPs', subtitle: 'Directory & Vehicles', icon: Star, color: 'text-amber-600', bg: 'bg-amber-50', page: 'vip-management' },
    { title: 'Vehicle Log', subtitle: 'Entry/Exit', icon: Car, color: 'text-green-600', bg: 'bg-green-50', page: 'vehicle-access-management' },
    { title: 'Report Incident', subtitle: 'Create New', icon: FileText, color: 'text-blue-600', bg: 'bg-blue-50', page: 'incident-tagging' },
    { title: 'Escalate', subtitle: 'Alert QRF', icon: AlertCircle, color: 'text-red-600', bg: 'bg-red-50', page: 'emergency-push' },
    { title: 'Incident History', subtitle: 'View Logs', icon: List, color: 'text-violet-600', bg: 'bg-violet-50', page: 'incident-history' },
    { title: 'My Team', subtitle: 'Lead duties', icon: Star, color: 'text-amber-600', bg: 'bg-amber-50', page: 'my-leadership' },
    { title: 'Lost & Found', subtitle: 'Item Registry', icon: Search, color: 'text-slate-600', bg: 'bg-slate-50', page: 'lost-found' },
  ];

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">VIP &amp; Access</h1>
          <p className="text-sm text-gray-600 mt-1">Security Perimeter</p>
        </div>
      </div>

      <ShiftCheckInCard />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
          <div className="text-xs text-gray-500 mb-1">VIPs On Site</div>
          <div className="text-2xl font-bold text-amber-600">{loading ? '-' : vipsPresent}</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
          <div className="text-xs text-gray-500 mb-1">Vehicles</div>
          <div className="text-2xl font-bold text-green-600">{loading ? '-' : totalVehicles}</div>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-sm">
          <div className="text-xs text-gray-500 mb-1">Incidents</div>
          <div className="text-2xl font-bold text-red-600">{loading ? '-' : totalIncidents}</div>
        </div>
      </div>

      <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-6">
        <h3 className="text-sm font-semibold text-gray-900 mb-4">Core Functions</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {tiles.map(tile => (
            <button
              key={tile.page}
              onClick={() => window.location.href = `/access-control?page=${tile.page}`}
              className="flex flex-col items-center gap-2 p-4 rounded-lg border border-gray-200 hover:bg-gray-50 text-center"
            >
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${tile.bg}`}>
                <tile.icon className={`w-5 h-5 ${tile.color}`} />
              </div>
              <div>
                <div className="text-xs font-semibold text-gray-900">{tile.title}</div>
                <div className="text-xs text-gray-500">{tile.subtitle}</div>
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-6">
        <h3 className="text-sm font-semibold text-gray-900 mb-3">Entry Guidelines</h3>
        <ul className="space-y-2 text-sm text-gray-600">
          <li>&bull; Verify VIP identity using registry photo</li>
          <li>&bull; Capture vehicle plate for all VIP arrivals</li>
          <li>&bull; Escalate any unauthorized entry attempts</li>
        </ul>
      </div>

      <button
        onClick={handleContactCommand}
        disabled={contactSending}
        className="w-full flex items-center justify-center gap-3 py-4 rounded-lg bg-red-600 text-white font-extrabold tracking-wide hover:bg-red-700 disabled:opacity-50"
      >
        <AlertTriangle className="w-5 h-5" />
        {contactSending ? 'SENDING...' : 'CONTACT COMMAND'}
      </button>
    </div>
  );
};

export default AccessControlDashboard;
