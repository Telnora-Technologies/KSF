import React, { useEffect, useState } from 'react';
import { Construction, FileText, Search, Video, Mic, ChevronRight } from 'lucide-react';
import { adminApi, ApiTrainingMaterial } from '../../services/api';

// Mirrors frontend/app/(app)/sops.tsx: two tabs, SOPs and Training. The SOPs
// tab is a deliberate "Coming Soon" placeholder (C10b) - the phone app
// shows no fake data here, only an honest message, so web matches that
// exactly rather than inventing SOP content that doesn't exist yet.
const Sops: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'sops' | 'training'>('sops');
  const [trainings, setTrainings] = useState<ApiTrainingMaterial[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await adminApi.getAdminTrainingMaterials();
        setTrainings(res.success && Array.isArray(res.data) ? res.data : []);
      } catch {
        setTrainings([]);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const filtered = trainings.filter((t) => t.title.toLowerCase().includes(search.toLowerCase()));

  const typeIcon = (type: string) => {
    if (type === 'video') return <Video className="w-3.5 h-3.5" />;
    if (type === 'audio') return <Mic className="w-3.5 h-3.5" />;
    return <FileText className="w-3.5 h-3.5" />;
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center space-x-3">
        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center flex-shrink-0">
          <FileText className="w-5 h-5 text-gray-900" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Training Center</h1>
          <p className="text-sm text-gray-600">Standard Procedures</p>
        </div>
      </div>

      <div className="flex gap-2 bg-gray-100 p-1 rounded-lg w-full sm:w-80">
        {(['sops', 'training'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setActiveTab(t)}
            className={`flex-1 px-4 py-2 rounded-md text-sm font-bold uppercase transition-colors ${
              activeTab === t ? 'bg-gray-900 text-white' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <h2 className="text-lg font-bold text-gray-900">{activeTab === 'sops' ? 'SOP Registry' : 'Training Materials'}</h2>

      {activeTab === 'sops' ? (
        <div className="bg-white rounded-lg border border-gray-200 p-8 text-center space-y-2">
          <Construction className="w-7 h-7 text-gray-400 mx-auto" />
          <h3 className="text-base font-semibold text-gray-900">Coming Soon</h3>
          <p className="text-sm text-gray-500 max-w-md mx-auto">
            A real SOP document library is planned but not built yet. Contact your team lead for the current procedures.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Search training materials..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-white border border-gray-300 text-gray-900 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {loading ? (
            <div className="text-sm text-gray-500 text-center py-8">Loading...</div>
          ) : filtered.length > 0 ? (
            filtered.map((item) => (
              <div
                key={item.id}
                className="bg-white border border-gray-200 rounded-lg p-4 flex items-center justify-between"
              >
                <div className="min-w-0">
                  <h4 className="text-sm font-semibold text-gray-900 truncate">{item.title}</h4>
                  <p className="text-xs text-gray-500 mt-1 line-clamp-2">{item.message}</p>
                  <div className="flex items-center gap-1.5 mt-2 text-blue-600">
                    {typeIcon(item.type)}
                    <span className="text-xs font-medium capitalize">{item.type}</span>
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-gray-300 flex-shrink-0" />
              </div>
            ))
          ) : (
            <p className="text-sm text-gray-500 text-center py-8">No training materials posted for your unit yet.</p>
          )}
        </div>
      )}
    </div>
  );
};

export default Sops;
