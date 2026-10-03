import { operationsApi } from '../services/api';

export interface PhoneOp {
  id: number;
  title: string;
  location: string;
  date: string;
  time: string;
  status: 'Active' | 'Completed' | 'Archived' | 'Cancelled';
  gideon: string;
  gideonAssigned: boolean;
  personnel: number;
  incidents: number;
  checkins: number;
  hasSummary: boolean;
}

// Same mapping the phone's operations list uses (apiSlice.ts): labels, the
// "Not Assigned" text, and real personnel / incident / check-in counts.
export const loadPhoneOps = async (): Promise<PhoneOp[]> => {
  const res = await operationsApi.getAllOperations();
  const list: any[] = res.success && Array.isArray(res.data) ? res.data : [];
  return list.map((op) => {
    const raw = String(op.status || '').toLowerCase();
    const day = String(op.event_date || '').slice(0, 10);
    const d = day ? new Date(`${day}T00:00:00`) : null;
    const start = op.start_time ? String(op.start_time).slice(0, 5) : '';
    const end = op.end_time ? String(op.end_time).slice(0, 5) : '';
    return {
      id: op.id,
      title: op.title || op.name,
      location: op.location || op.venue || '',
      date: d && !isNaN(d.getTime()) ? d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '',
      time: start && end ? `${start} - ${end}` : start || 'Not set',
      status: raw === 'completed' ? 'Completed' : raw === 'archived' ? 'Archived' : raw === 'cancelled' ? 'Cancelled' : 'Active',
      gideon: op.gideon_id ? (op.gideon ? `${op.gideon.firstname} ${op.gideon.lastname}` : `Gideon #${op.gideon_id}`) : 'Not Assigned',
      gideonAssigned: !!op.gideon_id,
      personnel: op.personnelCount || 0,
      incidents: op.incidentCount || 0,
      checkins: op.checkinCount || 0,
      hasSummary: !!(op.event_summary && Object.keys(op.event_summary).length > 0),
    };
  });
};