import React, { useEffect, useState } from 'react';
import { PlusCircle, Loader2, Link as LinkIcon, X, Star } from 'lucide-react';
import { vipVehicleApi, vipMemberApi, ApiVipVehicle, ApiVipMember } from '../../services/api';

interface Activity {
  id: number;
  activity_type: string;
  gate?: string;
  notes?: string;
  created_at: string;
}

const statusMeta = (status: string): { label: string; cls: string } => {
  switch (status) {
    case 'inactive': return { label: 'Inactive', cls: 'bg-gray-100 text-gray-700' };
    case 'blacklisted': return { label: 'Blocked', cls: 'bg-red-100 text-red-700' };
    case 'expired': return { label: 'Expired', cls: 'bg-amber-100 text-amber-700' };
    default: return { label: 'Active', cls: 'bg-green-100 text-green-700' };
  }
};

// Mirrors the phone's VehicleAccessScreen top to bottom: "New Entry Log"
// (plate, owner linked to the VIP directory, description), "Recent Activity"
// (latest 10 with Clear/Block and an Activity History sheet). The URGENT QRF
// button stays on the page below. The fuller management list (filters, edit,
// delete, entry/exit) remains underneath as a web-only extra.
const VehicleRegistryPanel: React.FC<{ vehicles: ApiVipVehicle[]; loading: boolean; onChanged: () => void }> = ({ vehicles, loading, onChanged }) => {
  const [plate, setPlate] = useState('');
  const [owner, setOwner] = useState('');
  const [make, setMake] = useState('');
  const [selectedVip, setSelectedVip] = useState<ApiVipMember | null>(null);
  const [suggestions, setSuggestions] = useState<ApiVipMember[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [activityVehicle, setActivityVehicle] = useState<ApiVipVehicle | null>(null);
  const [activities, setActivities] = useState<Activity[] | null>(null);

  useEffect(() => {
    const q = owner.trim();
    if (selectedVip || q.length < 2) { setSuggestions([]); return; }
    const t = setTimeout(() => {
      vipMemberApi.searchVipMembers({ page: 1, limit: 5, search: q })
        .then((res) => setSuggestions(res.success ? res.data?.vip_members || [] : []))
        .catch(() => setSuggestions([]));
    }, 350);
    return () => clearTimeout(t);
  }, [owner, selectedVip]);

  useEffect(() => {
    if (!activityVehicle) { setActivities(null); return; }
    setActivities(null);
    vipVehicleApi.getVipVehicleActivities(activityVehicle.id)
      .then((res) => setActivities(res.success ? res.data || [] : []))
      .catch(() => setActivities([]));
  }, [activityVehicle]);

  const handleRegister = async () => {
    if (!plate.trim() || !owner.trim()) {
      alert('Plate number and owner name are required.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await vipVehicleApi.createVipVehicle({
        plate_number: plate.trim().toUpperCase(),
        owner_name: owner.trim(),
        vehicle_type: 'car',
        vehicle_make: make.trim() || undefined,
        vip_member_id: selectedVip?.id,
      });
      await vipVehicleApi.markVipVehicleEntry(res.data.id);
      if (selectedVip) {
        try { await vipMemberApi.checkInVipMember(selectedVip.id); } catch { /* already checked in - the vehicle is still logged */ }
      }
      alert('Vehicle logged successfully.');
      setPlate(''); setOwner(''); setMake(''); setSelectedVip(null);
      onChanged();
    } catch (err: any) {
      alert(err?.message || 'Failed to log vehicle.');
    } finally {
      setSubmitting(false);
    }
  };

  const setStatus = async (id: number, status: 'active' | 'blacklisted') => {
    try {
      if (status === 'blacklisted') await vipVehicleApi.blockVipVehicle(id);
      else await vipVehicleApi.unblockVipVehicle(id);
      onChanged();
    } catch (err: any) {
      alert(err?.message || 'Failed to update vehicle status.');
    }
  };

  const recent = vehicles.slice(0, 10);
  const inputCls = 'w-full px-3.5 py-3 bg-gray-50 border border-gray-300 rounded-xl text-base text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500';

  return (
    <>
      <div>
        <h2 className="text-lg font-bold text-gray-900 mb-3">New Entry Log</h2>
        <div data-tour="ac.entry_form" className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm max-w-2xl">
          <label className="block text-sm font-bold text-gray-900 mb-2">License Plate *</label>
          <input className={`${inputCls} mb-4 uppercase`} placeholder="e.g. ABC-1234" value={plate} onChange={(e) => setPlate(e.target.value)} />

          <label className="block text-sm font-bold text-gray-900 mb-2">VIP / Owner Name *</label>
          <input
            className={inputCls}
            placeholder="Name for identification"
            value={owner}
            onChange={(e) => { setOwner(e.target.value); if (selectedVip) setSelectedVip(null); }}
          />
          {selectedVip ? (
            <div className="flex items-center gap-1.5 bg-green-50 rounded-lg p-2 mt-2 text-[11px] font-semibold text-green-700">
              <LinkIcon className="w-3.5 h-3.5" />
              <span className="flex-1">Linked to VIP directory — this arrival will count toward their visit history</span>
              <button onClick={() => setSelectedVip(null)} aria-label="Unlink VIP"><X className="w-4 h-4 text-gray-500" /></button>
            </div>
          ) : suggestions.length > 0 ? (
            <div className="mt-1.5 rounded-xl border border-gray-200 bg-white overflow-hidden">
              {suggestions.map((vip) => (
                <button
                  key={vip.id}
                  className="w-full flex items-center gap-2 px-3 py-2.5 border-b border-gray-200 last:border-b-0 text-left hover:bg-gray-50"
                  onClick={() => { setSelectedVip(vip); setOwner(`${vip.first_name} ${vip.last_name}`); }}
                >
                  <Star className="w-3.5 h-3.5 text-amber-500" />
                  <span className="text-[13px] font-semibold text-gray-900">{vip.first_name} {vip.last_name}{vip.title ? ` · ${vip.title}` : ''}</span>
                </button>
              ))}
            </div>
          ) : null}

          <label className="block text-sm font-bold text-gray-900 mb-2 mt-4">Vehicle Description</label>
          <input className={`${inputCls} mb-4`} placeholder="Make, Model, Color" value={make} onChange={(e) => setMake(e.target.value)} />

          <button
            onClick={handleRegister}
            data-tour="ac.log_entry_button"
            disabled={submitting}
            className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-extrabold text-base rounded-xl py-3.5"
          >
            {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <><PlusCircle className="w-5 h-5" /> Log Entry</>}
          </button>
        </div>
      </div>

      <div data-tour="ac.recent_activity">
        <h2 className="text-lg font-bold text-gray-900 mb-3">Recent Activity</h2>
        {loading ? (
          <div className="p-5 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-gray-500" /></div>
        ) : recent.length === 0 ? (
          <p className="text-center text-gray-500 p-5">No recent entries</p>
        ) : (
          <div className="space-y-3 max-w-2xl">
            {recent.map((v) => {
              const meta = statusMeta(v.status);
              return (
                <div
                  key={v.id}
                  onClick={() => setActivityVehicle(v)}
                  className="flex items-center bg-white rounded-2xl border border-gray-200 p-3.5 cursor-pointer hover:bg-gray-50"
                >
                  <div className="bg-gray-100 border border-gray-200 rounded-lg px-3 py-2 mr-3 font-extrabold text-sm text-gray-900">{v.plate_number}</div>
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-[15px] text-gray-900">{v.owner_name || 'VIP Arrival'}</div>
                    <div className="text-xs text-gray-500 mt-0.5">{[v.vehicle_make, v.vehicle_model].filter(Boolean).join(' ')}</div>
                    <div className="flex gap-2 mt-2" onClick={(e) => e.stopPropagation()}>
                      {v.status !== 'active' && (
                        <button className="px-2.5 py-1 rounded-md bg-green-50 text-[11px] font-extrabold text-emerald-600" onClick={() => setStatus(v.id, 'active')}>Clear</button>
                      )}
                      {v.status !== 'blacklisted' && (
                        <button className="px-2.5 py-1 rounded-md bg-red-50 text-[11px] font-extrabold text-red-600" onClick={() => setStatus(v.id, 'blacklisted')}>Block</button>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <span className="text-[11px] font-semibold text-gray-500">{new Date(v.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${meta.cls}`}>{meta.label}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {activityVehicle && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={() => setActivityVehicle(null)}>
          <div className="bg-white rounded-2xl w-full max-w-md max-h-[75vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="text-lg font-extrabold text-gray-900">Activity History</h3>
                <p className="text-xs text-gray-500 mt-0.5">{activityVehicle.plate_number} · {activityVehicle.owner_name}</p>
              </div>
              <button onClick={() => setActivityVehicle(null)} aria-label="Close activity history"><X className="w-6 h-6 text-gray-700" /></button>
            </div>
            {activities === null ? (
              <div className="p-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-gray-500" /></div>
            ) : activities.length === 0 ? (
              <p className="text-center text-gray-500 p-5">No activity recorded yet.</p>
            ) : (
              activities.map((a) => (
                <div key={a.id} className="flex items-center gap-2.5 py-2.5 border-b border-gray-200">
                  <div className="flex-1">
                    <div className="text-[13px] font-bold text-gray-900 capitalize">{a.activity_type.replace(/_/g, ' ')}</div>
                    {!!a.gate && <div className="text-xs text-gray-500">Gate: {a.gate}</div>}
                    {!!a.notes && <div className="text-xs text-gray-500">{a.notes}</div>}
                  </div>
                  <div className="text-[11px] text-gray-500 text-right">{new Date(a.created_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </>
  );
};

export default VehicleRegistryPanel;
