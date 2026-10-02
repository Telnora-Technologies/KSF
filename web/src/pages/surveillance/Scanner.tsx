import React, { useState } from 'react';
import {
  Search,
  ShieldAlert,
  Star,
  FrownIcon,
  Siren,
  Loader2,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { accessControlApi, incidentApi, ApiBadge } from '../../services/api';

// The phone's ScannerScreen.tsx is a manual entry checkpoint: look a badge
// up, verify it visually (no auto face/badge recognition wired up there
// either), then log the outcome as an incident. This mirrors that - badge
// number lookup backed by the same access-control badge API, plus the
// same four alert actions (Unauthorized / VIP / Mismatch / Emergency).
type AlertKind = 'unauthorized' | 'vip' | 'mismatch' | 'emergency';

const alertConfigs: Record<AlertKind, { title: string; type: string; severity: 'critical' | 'moderate' | 'minor'; icon: React.ReactNode; color: string }> = {
  unauthorized: { title: 'Unauthorized Entry Attempt', type: 'unauthorized_entry', severity: 'critical', icon: <ShieldAlert className="w-5 h-5" />, color: 'bg-red-600 hover:bg-red-700' },
  vip: { title: 'VIP Access Logged', type: 'vip_access', severity: 'minor', icon: <Star className="w-5 h-5" />, color: 'bg-purple-600 hover:bg-purple-700' },
  mismatch: { title: 'ID Could Not Be Verified', type: 'id_mismatch', severity: 'moderate', icon: <FrownIcon className="w-5 h-5" />, color: 'bg-amber-500 hover:bg-amber-600' },
  emergency: { title: 'Emergency at Entry Point', type: 'emergency', severity: 'critical', icon: <Siren className="w-5 h-5" />, color: 'bg-red-600 hover:bg-red-700' },
};

const Scanner: React.FC = () => {
  const [badgeNumber, setBadgeNumber] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [foundBadge, setFoundBadge] = useState<ApiBadge | null>(null);
  const [loggingKind, setLoggingKind] = useState<AlertKind | null>(null);
  const [lastLogged, setLastLogged] = useState<string | null>(null);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!badgeNumber.trim()) return;
    setSearching(true);
    setSearchError(null);
    setFoundBadge(null);
    try {
      const res = await accessControlApi.getBadgeByNumber(badgeNumber.trim());
      if (res.success && res.data) {
        setFoundBadge(res.data);
      } else {
        setSearchError('No badge found with that number.');
      }
    } catch (err: any) {
      setSearchError(err.message || 'Badge not found.');
    } finally {
      setSearching(false);
    }
  };

  const handleLogAlert = async (kind: AlertKind) => {
    const config = alertConfigs[kind];
    if (!window.confirm(`${config.title} - log this entry-point event now?`)) return;
    setLoggingKind(kind);
    setLastLogged(null);
    try {
      await incidentApi.reportIncident({
        title: config.title,
        report_type: 'surveillance',
        type: config.type,
        description: `${config.title}, logged by a surveillance operator at the entry checkpoint.${foundBadge ? ` Badge checked: ${foundBadge.badge_number} (${foundBadge.first_name} ${foundBadge.last_name}).` : ''}`,
        severity: config.severity,
        incident_location: { address: 'Entry Checkpoint', region: 'Field' },
        media_urls: '',
      });
      setLastLogged(config.title);
    } catch (err: any) {
      alert(`Failed to log this entry: ${err.message || 'please try again.'}`);
    } finally {
      setLoggingKind(null);
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Entry Check</h1>
        <p className="text-sm text-gray-600 mt-1">Manual badge verification &amp; incident logging</p>
      </div>

      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-sm text-blue-800">
        Automatic face/badge recognition is not available yet - look the badge number up below to verify it, then log the outcome.
      </div>

      {/* Badge lookup */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Badge Lookup</h3>
        <form onSubmit={handleLookup} className="flex items-end gap-3">
          <div className="flex-1">
            <Input
              label="Badge Number"
              value={badgeNumber}
              onChange={(e) => setBadgeNumber(e.target.value)}
              placeholder="e.g. BDG-00123"
              icon={<Search className="w-4 h-4" />}
              className="bg-white border-gray-300 text-gray-900"
            />
          </div>
          <Button type="submit" disabled={searching} className="bg-gray-900 hover:bg-gray-800 text-white">
            {searching ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Search className="w-4 h-4 mr-2" />}
            Verify
          </Button>
        </form>

        {searchError && (
          <div className="mt-4 flex items-center space-x-2 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg p-3">
            <XCircle className="w-4 h-4" />
            <span>{searchError}</span>
          </div>
        )}

        {foundBadge && (
          <div className="mt-4 flex items-center space-x-4 bg-gray-50 border border-gray-200 rounded-lg p-4">
            <img
              src={foundBadge.photo || `https://ui-avatars.com/api/?name=${foundBadge.first_name}+${foundBadge.last_name}&background=e2e8f0&color=334155`}
              alt="badge holder"
              className="w-14 h-14 rounded-full object-cover"
            />
            <div className="flex-1">
              <div className="flex items-center space-x-2">
                <span className="font-medium text-gray-900">{foundBadge.first_name} {foundBadge.last_name}</span>
                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                  foundBadge.status === 'active' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'
                }`}>
                  {foundBadge.status === 'active' && <CheckCircle2 className="w-3 h-3 mr-1" />}
                  {foundBadge.status}
                </span>
              </div>
              <div className="text-sm text-gray-600 mt-1">{foundBadge.badge_number} - {foundBadge.access_type}</div>
              <div className="text-xs text-gray-500 mt-1">Expires: {foundBadge.expires_at ? new Date(foundBadge.expires_at).toLocaleDateString() : 'N/A'}</div>
            </div>
          </div>
        )}
      </div>

      {/* Alert actions */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Alert Actions</h3>
        <div className="grid grid-cols-2 gap-3">
          {(Object.keys(alertConfigs) as AlertKind[]).map(kind => {
            const config = alertConfigs[kind];
            return (
              <button
                key={kind}
                onClick={() => handleLogAlert(kind)}
                disabled={loggingKind !== null}
                className={`flex items-center justify-center gap-2 text-white font-medium py-4 rounded-lg transition-colors disabled:opacity-60 ${config.color}`}
              >
                {loggingKind === kind ? <Loader2 className="w-5 h-5 animate-spin" /> : config.icon}
                <span>{kind === 'unauthorized' ? 'Unauthorized' : kind === 'vip' ? 'VIP Access' : kind === 'mismatch' ? 'ID Mismatch' : 'Emergency'}</span>
              </button>
            );
          })}
        </div>
        {lastLogged && (
          <div className="mt-4 flex items-center space-x-2 text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg p-3">
            <CheckCircle2 className="w-4 h-4" />
            <span>Logged: {lastLogged}. Leadership has been notified.</span>
          </div>
        )}
      </div>
    </div>
  );
};

export default Scanner;
