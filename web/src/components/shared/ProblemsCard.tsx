import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, AlertOctagon, AlertTriangle, ChevronRight } from 'lucide-react';
import { findingsApi, ApiFindingsSummary } from '../../services/findingsApi';

// Small card at the top of the Admin dashboard: how many problems the system found by itself.
// Fails quietly (shows nothing) when the numbers cannot be read.
const ProblemsCard: React.FC = () => {
  const navigate = useNavigate();
  const [s, setS] = useState<ApiFindingsSummary | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await findingsApi.summary();
        if (!cancelled && res.success && res.data) setS(res.data);
      } catch { /* keep the last numbers */ }
    };
    load();
    const t = setInterval(load, 60000);
    return () => { cancelled = true; clearInterval(t); };
  }, []);

  if (!s) return null;
  // Open problems only: "seen" ones are already being handled.
  const needs = s.open;
  const clear = needs === 0;
  const tone = clear ? 'border-emerald-300' : s.critical > 0 ? 'border-red-300' : 'border-amber-300';

  return (
    <div data-tour="dashboard.problems_card" className={`bg-white rounded-2xl border-2 ${tone} p-4 shadow-sm space-y-2`}>
      <button onClick={() => navigate('/admin?page=findings')} className="w-full flex items-center gap-3 text-left" aria-label="Problems - open the list">
        <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${clear ? 'bg-emerald-600' : s.critical > 0 ? 'bg-red-600' : 'bg-amber-500'}`}>
          {clear ? <CheckCircle2 className="w-6 h-6 text-white" /> : s.critical > 0 ? <AlertOctagon className="w-6 h-6 text-white" /> : <AlertTriangle className="w-6 h-6 text-white" />}
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-base font-bold text-gray-900">Problems</span>
          <span className="block text-sm text-gray-700">
            {clear ? 'All clear' : `${needs} need attention (${s.critical} critical)`}
          </span>
        </span>
        <ChevronRight className="w-5 h-5 text-gray-400 shrink-0" />
      </button>
      {!s.jobs_ok && (
        <p className="flex items-center gap-2 text-sm font-semibold text-red-700 bg-red-50 rounded-lg px-3 py-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> A background job has stopped
        </p>
      )}
    </div>
  );
};

export default ProblemsCard;
