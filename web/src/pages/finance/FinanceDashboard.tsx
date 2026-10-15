import React, { useState } from 'react';
import { Landmark, ArrowDownCircle, ArrowUpCircle, AlertTriangle, HandCoins, Bot } from 'lucide-react';
import { PageHeader, StatRow, Section, STAT } from '../../components/dashboard/DashboardParts';
import { financeApi } from '../../services/financeApi';
import { Async, Btn, Card, Empty, Money, MoneyStat, useLoad, monthLabel } from './ui';
import EntryRow from './EntryRow';
import { AdvancesSection, WarningsSection } from './DashboardCards';
import { useFinNav } from './nav';
import AssistantPanel from '../../components/shared/AssistantPanel';
import { GuideCard } from '../../components/shared/AttendanceCard';

// The Steward's home: balances per account, this month in and out, receipts to chase, the two big buttons
// (Add money in / Record a payment) and the latest ten ledger lines.
//
// EXTENSION POINT for the next helper (advances, warnings, the church report): write a section component
// and list it in EXTRA_SECTIONS below; nothing else in this file needs to change. Each one gets `go`.
type SectionProps = { go: (page: string, extra?: Record<string, string>) => void };
const EXTRA_SECTIONS: React.FC<SectionProps>[] = [
  WarningsSection,
  AdvancesSection,
];

const FinanceDashboard: React.FC = () => {
  const { go } = useFinNav();
  const [assistantOpen, setAssistantOpen] = useState(false);
  const dash = useLoad(() => financeApi.dashboard(), []);
  const latest = useLoad(() => financeApi.ledger({ page: 1, limit: 10 }), []);

  return (
    <div className="p-4 sm:p-6 pb-24 space-y-6 max-w-4xl">
      <PageHeader title="Finance" subtitle="The Faithful Steward" Icon={Landmark} />

      {/* The Guide card opens the lessons; the Assistant button below already exists, so no second one here. */}
      <GuideCard withAssistant={false} />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button data-tour="fin.add_money_button" onClick={() => go('money-in', { new: '1' })} className="min-h-[64px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-lg font-extrabold flex items-center justify-center gap-3 px-4">
          <ArrowDownCircle className="w-6 h-6" />Add money in
        </button>
        <button data-tour="fin.record_payment_button" onClick={() => go('payments', { new: '1' })} className="min-h-[64px] rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-lg font-extrabold flex items-center justify-center gap-3 px-4">
          <ArrowUpCircle className="w-6 h-6" />Record a payment
        </button>
        <button data-tour="fin.give_advance_button" onClick={() => go('advances', { new: '1' })} className="min-h-[64px] rounded-2xl bg-amber-600 hover:bg-amber-700 text-white text-lg font-extrabold flex items-center justify-center gap-3 px-4 sm:col-span-2">
          <HandCoins className="w-6 h-6" />Give an advance
        </button>
        <button onClick={() => setAssistantOpen(true)} data-tour="nav.assistant" className="min-h-[64px] rounded-2xl bg-slate-800 hover:bg-slate-900 text-white text-lg font-extrabold flex items-center justify-center gap-3 px-4 sm:col-span-2">
          <Bot className="w-6 h-6" />Ask the Assistant (type or speak what you want done)
        </button>
      </div>
      {assistantOpen && <AssistantPanel onClose={() => setAssistantOpen(false)} />}

      <Async state={dash}>{(d) => (
        <>
          {d.past_months_still_open?.length > 0 && (
            <Card tone="amber">
              <div className="flex items-start gap-2 text-sm font-semibold text-amber-900">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <span>{d.past_months_still_open.length === 1 ? `${monthLabel(d.past_months_still_open[0])} is over but not closed yet.` : `These months are over but not closed yet: ${d.past_months_still_open.map(monthLabel).join(', ')}.`}</span>
              </div>
              <Btn kind="plain" onClick={() => go('reports')}>Go to Reports to close a month</Btn>
            </Card>
          )}

          <StatRow>
            <MoneyStat value={d.month_in} label={`In, ${monthLabel(d.month)}`} color={STAT.success} />
            <MoneyStat value={d.month_out} label={`Out, ${monthLabel(d.month)}`} color={STAT.info} />
            <button data-tour="fin.receipts_card" onClick={() => go('receipts')} className="text-left" aria-label="Receipts to chase">
              <MoneyStat value={d.receipts_missing} label={d.receipts_overdue > 0 ? `Receipts to chase (${d.receipts_overdue} late)` : 'Receipts to chase'} color={d.receipts_overdue > 0 ? STAT.error : STAT.warning} />
            </button>
          </StatRow>

          <Section title="Balances" action={<span className="text-sm font-bold text-gray-700">All accounts: <Money kobo={d.total_kobo} text={d.total} /></span>}>
            {d.accounts.length === 0 ? (
              <>
                <Empty>There are no accounts yet. Add your first account (for example Cash on hand) in Accounts, then you can record money in.</Empty>
                <Btn onClick={() => go('accounts')}>Go to Accounts</Btn>
              </>
            ) : (
              <div data-tour="fin.balances" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {d.accounts.filter((a) => a.active).map((a) => (
                  <button key={a.id} onClick={() => go('ledger', { account: String(a.id) })} className="text-left bg-white rounded-2xl border border-gray-200 p-4 shadow-sm hover:shadow-md" aria-label={`${a.name}, balance ${a.balance}`}>
                    <div className="text-sm font-bold text-gray-600">{a.name}</div>
                    <div className="text-2xl font-extrabold"><Money kobo={a.balance_kobo} text={a.balance} /></div>
                  </button>
                ))}
              </div>
            )}
          </Section>
        </>
      )}</Async>

      {EXTRA_SECTIONS.map((S, i) => <S key={i} go={go} />)}

      <Section title="Latest ten lines" action={<Btn kind="plain" small onClick={() => go('ledger')}>See the whole ledger</Btn>}>
        <Async state={latest}>{(p) => (
          p.items.length === 0 ? <Empty>Nothing has been recorded yet.</Empty> : (
            <div className="space-y-2">{p.items.map((e) => <EntryRow key={e.id} e={e} />)}</div>
          )
        )}</Async>
      </Section>
    </div>
  );
};

export default FinanceDashboard;
