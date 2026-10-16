import React, { useEffect, useState } from 'react';
import { Package, Users, ClipboardList, BarChart3, MessageSquare, AlertTriangle, Clock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PageHeader, StatBox, StatRow, Section, TileGrid, COLORS, STAT } from '../../components/dashboard/DashboardParts';
import { GuideCard } from '../../components/shared/AttendanceCard';
import PendingEquipment from '../../components/shared/PendingEquipment';
import ForYouCard from '../../components/shared/ForYouCard';
import { inventoryApi, ApiInventoryAttention } from '../../services/api';
import { itemSentence } from '../../utils/inventoryLabel';

// The Guardian's home: what needs attention in the store, the Assistant (type "issue 10 vests to Mia",
// "where is radio 14", "what is low"), and the way in to items, requests and reports.
const InventoryDashboard: React.FC = () => {
  const navigate = useNavigate();
  const [a, setA] = useState<ApiInventoryAttention | null>(null);

  useEffect(() => {
    inventoryApi.attention().then((res) => { if (res.success) setA(res.data); }).catch(() => undefined);
  }, []);

  const go = (page: string) => () => navigate(`/inventory?page=${page}`);
  const low = a?.low?.length ?? 0;
  const overdue = a?.overdue?.length ?? 0;
  const requests = a?.requests_waiting ?? 0;

  return (
    <div className="p-6 space-y-6 max-w-3xl">
      <PageHeader title="Inventory" subtitle="Guardian" Icon={Package} />

      <StatRow>
        <StatBox value={low} label="Running low" color={STAT.warning} />
        <StatBox value={overdue} label="Overdue" color={STAT.error} />
        <StatBox value={requests} label="Requests" color={STAT.info} />
      </StatRow>

      <PendingEquipment />
      <ForYouCard />
      <GuideCard />

      {a && (low > 0 || overdue > 0 || (a.service?.length ?? 0) > 0) && (
        <Section title="Needs your attention">
          <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-2">
            {a.low.map((l) => (
              <div key={`low-${l.item_id}`} className="flex items-center gap-2 text-sm text-gray-800"><AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" /><b>{l.name}</b> is low: {l.reason}</div>
            ))}
            {a.overdue.map((h, i) => (
              <div key={`od-${i}`} className="flex items-center gap-2 text-sm text-gray-800"><Clock className="w-4 h-4 text-red-600 shrink-0" /><b>{h.holder_name}</b> has {h.quantity} {itemSentence(h.item_name, h.item_code, h.item_renamed)} overdue</div>
            ))}
            {a.service.map((s) => (
              <div key={`sv-${s.item_id}`} className="flex items-center gap-2 text-sm text-gray-800"><AlertTriangle className="w-4 h-4 text-blue-600 shrink-0" /><b>{s.name}</b> is {s.reason}</div>
            ))}
          </div>
        </Section>
      )}

      <Section title="Inventory">
        <TileGrid items={[
          { Icon: Package, color: COLORS.info, title: 'Items & stock', subtitle: 'Search, issue and take back', onClick: go('items') },
          { Icon: Users, color: COLORS.violet, title: 'Hand-out desk', subtitle: 'Start from a person', onClick: go('people') },
          { Icon: ClipboardList, color: COLORS.warning, title: 'Requests', subtitle: 'From operations', onClick: go('requests') },
          { Icon: BarChart3, color: COLORS.success, title: 'Reports', subtitle: 'Who holds what, readiness, returns', onClick: go('reports') },
          { Icon: MessageSquare, color: COLORS.violet, title: 'Chats', subtitle: 'Talk to your team', onClick: go('chat') },
        ]} />
      </Section>
    </div>
  );
};

export default InventoryDashboard;
