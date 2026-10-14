import React from 'react';
import { HandCoins, ShieldAlert } from 'lucide-react';
import { Section } from '../../components/dashboard/DashboardParts';
import MyAdvances from '../../components/shared/MyAdvances';
import { financeApi } from '../../services/financeApi';
import { Async, Badge, Btn, Card, useLoad } from './ui';

// The Steward's extra dashboard sections (listed in FinanceDashboard's EXTRA_SECTIONS): the private warnings, the
// advances out, and any advance the Steward has been given as a person.
type SectionProps = { go: (page: string, extra?: Record<string, string>) => void };

export const WarningsSection: React.FC<SectionProps> = ({ go }) => {
  const summary = useLoad(() => financeApi.summary(), []);
  return (
    <Section title="Warnings" action={<Btn kind="plain" small onClick={() => go('warnings')}>Open warnings</Btn>}>
      <Async state={summary}>{(s) => (
        <Card tone={s.warnings.serious > 0 ? 'red' : s.things_to_look_at > 0 ? 'amber' : 'green'}>
          <div className="flex items-start gap-2 text-gray-900">
            <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="font-extrabold">{s.morning_line}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge tone="red">{s.warnings.serious} serious</Badge>
            <Badge tone="amber">{s.warnings.warning} to look at</Badge>
            <Badge tone="blue">{s.warnings.info} for information</Badge>
            {s.advances_overdue > 0 && <Badge tone="red">{s.advances_overdue} advance{s.advances_overdue === 1 ? '' : 's'} late</Badge>}
            {s.month_end_items > 0 && <Badge tone="gray">{s.month_end_items} month-end item{s.month_end_items === 1 ? '' : 's'}</Badge>}
          </div>
        </Card>
      )}</Async>
    </Section>
  );
};

export const AdvancesSection: React.FC<SectionProps> = ({ go }) => {
  const holdings = useLoad(() => financeApi.holdings(), []);
  const summary = useLoad(() => financeApi.summary(), []);
  return (
    <Section title="Advances" action={<Btn kind="plain" small onClick={() => go('advances')}>See all advances</Btn>}>
      <Card>
        <Async state={holdings}>{(rows) => {
          const open = rows.reduce((n, h) => n + h.count, 0);
          return (
            <div className="flex items-center gap-3 flex-wrap text-gray-900">
              <HandCoins className="w-6 h-6 text-indigo-600" />
              <div className="font-extrabold">{open === 0 ? 'No advances are out right now.' : `${open} advance${open === 1 ? ' is' : 's are'} out with ${rows.length} ${rows.length === 1 ? 'person' : 'people'}.`}</div>
              {(summary.data?.advance_reports_waiting ?? 0) > 0 && <Badge tone="amber">{summary.data?.advance_reports_waiting} report{summary.data?.advance_reports_waiting === 1 ? '' : 's'} waiting</Badge>}
            </div>
          );
        }}</Async>
        <Btn full onClick={() => go('advances', { new: '1' })}>Give an advance</Btn>
      </Card>
    </Section>
  );
};

/** The Steward may also be given an advance by the other holder. Draws nothing when there is none. */
export const MyAdvancesSection: React.FC<SectionProps> = () => <MyAdvances />;
