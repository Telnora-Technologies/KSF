import React, { useMemo, useState } from 'react';
import { XCircle, Search, X, ShieldCheck, Pencil, Trash2, Plus, Upload, Loader2 } from 'lucide-react';
import { ApiBlacklistEntry } from '../../services/api';

// The phone's BlacklistScreen (frontend/src/features/m_and_e/screens/BlacklistScreen.tsx)
// as one shared list: "Blacklist / Force Intelligence", Total / High Risk /
// Status boxes, "Search individuals...", All / Active / Inactive chips, a card
// per person, and ADD TO BLACKLIST + Bulk Import for the roles that can manage
// it (Admin and M&E). Everyone else gets the same list without those buttons.
const THREAT: Record<string, { bg: string; text: string }> = {
  High: { bg: '#FEE2E2', text: '#DC2626' },
  Critical: { bg: '#FEE2E2', text: '#DC2626' },
  Medium: { bg: '#FFFBEB', text: '#D97706' },
  Med: { bg: '#FFFBEB', text: '#D97706' },
  Low: { bg: '#EFF6FF', text: '#2563EB' },
};

interface Props {
  entries: ApiBlacklistEntry[];
  loading: boolean;
  error: string | null;
  onOpen: (entry: ApiBlacklistEntry) => void;
  onEdit?: (entry: ApiBlacklistEntry) => void;
  onRemove?: (entry: ApiBlacklistEntry) => void;
  onAdd?: () => void;
  onBulk?: () => void;
}

const BlacklistCards: React.FC<Props> = ({ entries, loading, error, onOpen, onEdit, onRemove, onAdd, onBulk }) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const canManage = !!(onAdd || onEdit || onRemove);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return entries.filter((item) => {
      if (statusFilter === 'active' && item.is_active === false) return false;
      if (statusFilter === 'inactive' && item.is_active !== false) return false;
      return (
        item.name?.toLowerCase().includes(q) ||
        item.reason?.toLowerCase().includes(q) ||
        item.identification?.toLowerCase().includes(q) ||
        item.other_user?.name?.toLowerCase().includes(q)
      );
    });
  }, [entries, search, statusFilter]);

  const highRisk = filtered.filter((i) => i.threat_level === 'High' || i.threat_level === 'Critical').length;
  const chipLabel = (f: string) => (f === 'all' ? 'All' : f === 'active' ? 'Active' : 'Inactive');

  return (
    <div className="p-6 bg-gray-50 h-full overflow-y-auto">
      <div className="max-w-3xl space-y-4">
        <div className="flex items-center gap-4">
          <span className="w-12 h-12 rounded-full bg-indigo-100 flex items-center justify-center"><XCircle className="w-6 h-6 text-indigo-600" /></span>
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Blacklist</h1>
            <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase">Force Intelligence</p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="bg-white border border-gray-200 rounded-2xl p-3.5 text-center">
            <div className="text-xl font-bold text-gray-900">{filtered.length}</div>
            <div className="text-[11px] text-gray-500 mt-0.5">Total</div>
          </div>
          <div className="bg-white border border-gray-200 rounded-2xl p-3.5 text-center">
            <div className="text-xl font-bold text-red-500">{highRisk}</div>
            <div className="text-[11px] text-gray-500 mt-0.5">High Risk</div>
          </div>
          <div className="bg-white border border-gray-200 rounded-2xl p-3.5 text-center">
            <div className="text-xl font-bold text-green-500">LIVE</div>
            <div className="text-[11px] text-gray-500 mt-0.5">Status</div>
          </div>
        </div>

        <div className="relative" data-tour="blacklist.search">
          <Search className="w-5 h-5 absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" />
          <input type="text" placeholder="Search individuals..." value={search} onChange={(e) => setSearch(e.target.value)}
            className="w-full h-12 pl-12 pr-10 bg-white border border-gray-200 rounded-xl text-[15px] text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          {search && (
            <button onClick={() => setSearch('')} aria-label="Clear search" className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-500"><X className="w-5 h-5" /></button>
          )}
        </div>

        <div className="flex gap-2">
          {(['all', 'active', 'inactive'] as const).map((f) => (
            <button key={f} onClick={() => setStatusFilter(f)} aria-label={`Filter: ${chipLabel(f)}`}
              className={`px-3.5 py-1.5 rounded-full border text-xs font-semibold ${statusFilter === f ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-gray-200 text-gray-500'}`}>
              {chipLabel(f)}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex justify-center py-10"><Loader2 className="h-8 w-8 animate-spin text-indigo-600" /></div>
        ) : error ? (
          <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-14 px-5">
            <ShieldCheck className="w-14 h-14 text-gray-400 mx-auto" />
            <p className="text-lg font-semibold text-gray-900 mt-4">No entries found</p>
            <p className="text-sm text-gray-500 mt-1.5">
              {search ? 'Try a different search term' : (canManage ? 'Tap + to add someone to the blacklist' : 'Nobody has been added to the blacklist yet')}
            </p>
          </div>
        ) : filtered.map((person, pi) => {
          const threat = THREAT[person.threat_level] || THREAT.Low;
          const displayName = person.name || person.other_user?.name || 'Unknown';
          const inactive = person.is_active === false;
          const photo = person.other_user?.photo;
          return (
            <div key={person.id} data-tour={pi === 0 ? 'blacklist.entry' : undefined} onClick={() => onOpen(person)} role="button" aria-label={`View blacklist details for ${displayName}`}
              className="flex items-center bg-white border border-gray-200 rounded-2xl p-3.5 cursor-pointer hover:border-gray-300">
              {photo
                ? <img src={photo} alt="" className="w-12 h-12 rounded-full object-cover mr-3" />
                : <span className="w-12 h-12 rounded-full bg-gray-200 text-gray-600 font-bold flex items-center justify-center mr-3">{(displayName[0] || '?').toUpperCase()}</span>}
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <span className="text-[15px] font-bold text-gray-900 truncate flex-1 mr-2">{displayName}</span>
                  <span className="flex gap-1.5 flex-shrink-0">
                    <span className="px-2 py-[3px] rounded-md text-[10px] font-bold uppercase" style={{ backgroundColor: threat.bg, color: threat.text }}>{person.threat_level || 'Low'}</span>
                    <span className={`px-2 py-[3px] rounded-md text-[10px] font-bold uppercase ${inactive ? 'bg-gray-100 text-gray-500' : 'bg-green-100 text-green-600'}`}>{inactive ? 'Inactive' : 'Active'}</span>
                  </span>
                </div>
                <div className="text-xs text-gray-500 mt-[3px] truncate">{person.reason || 'No reason'}</div>
                <div className="flex items-center gap-2.5 mt-1">
                  {person.identification ? <span className="text-[11px] text-gray-500 truncate">{person.identification}</span> : null}
                  {person.blacklist_type ? <span className="text-[10px] text-gray-500 capitalize bg-gray-100 px-1.5 py-0.5 rounded">{person.blacklist_type}</span> : null}
                </div>
              </div>
              {(onEdit || onRemove) && (
                <div className="flex gap-1.5 ml-2" onClick={(e) => e.stopPropagation()}>
                  {onEdit && (
                    <button onClick={() => onEdit(person)} aria-label={`Edit ${displayName}`} className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center text-indigo-600 hover:bg-gray-200"><Pencil className="w-[18px] h-[18px]" /></button>
                  )}
                  {onRemove && (
                    <button onClick={() => onRemove(person)} aria-label={`Remove ${displayName} from blacklist`} className="w-9 h-9 rounded-full bg-gray-100 flex items-center justify-center text-red-500 hover:bg-gray-200"><Trash2 className="w-[18px] h-[18px]" /></button>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {(onAdd || onBulk) && (
          <div className="pt-2 space-y-2.5">
            {onAdd && (
              <button onClick={onAdd} aria-label="Add to blacklist"
                className="w-full flex items-center justify-center gap-3 bg-gray-900 text-white p-[18px] rounded-2xl font-black text-[15px] tracking-wide hover:bg-gray-800">
                <Plus className="w-6 h-6" /> ADD TO BLACKLIST
              </button>
            )}
            {onBulk && (
              <button onClick={onBulk} aria-label="Bulk import blacklist entries from a spreadsheet"
                className="w-full flex items-center justify-center gap-2 border border-gray-200 bg-white text-indigo-600 p-3.5 rounded-2xl font-bold text-sm hover:bg-gray-50">
                <Upload className="w-5 h-5" /> Bulk Import
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default BlacklistCards;