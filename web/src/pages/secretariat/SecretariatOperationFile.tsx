import React, { useState } from 'react';
import { Printer } from 'lucide-react';
import { secretariatApi, SecOperationFile } from '../../services/api';
import OperationSelect from './OperationSelect';
import { Badge, Btn, Card, ErrorBox, Muted, Page, PaperSheet, Spinner, errMsg, printPaper, useSecNav } from './ui';

// The Operation File: everything the records already know about one operation, in one clean pack.
const SecretariatOperationFile: React.FC = () => {
  const nav = useSecNav();
  const [opId, setOpId] = useState(Number(nav.param('op')) || 0);
  const [file, setFile] = useState<SecOperationFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const build = async (id: number) => {
    setOpId(id); setFile(null); setError('');
    if (!id) return;
    setBusy(true);
    try {
      const r = await secretariatApi.operationFile(id);
      if (!r.success) throw new Error(r.message || 'The file could not be built.');
      setFile(r.data);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  const f = file;
  const sheet = f ? <PaperSheet letterhead body={f.body} /> : null;

  return (
    <Page title="Operation File" subtitle="The whole pack for one operation, built from the records">
      <Card>
        <label className="block text-sm font-bold text-gray-800">Which operation</label>
        <OperationSelect value={opId} onChange={build} />
      </Card>
      {busy && <Spinner />}
      {error && <ErrorBox onRetry={() => build(opId)}>{error}</ErrorBox>}
      {f && (
        <>
          <Btn full onClick={() => sheet && printPaper(`Operation File - ${f.name}`, sheet)}><Printer className="w-4 h-4" />Print the file</Btn>
          <Card title={f.name}>
            <div className="flex flex-wrap gap-2"><Badge tone="indigo">{f.status}</Badge></div>
            <div className="text-sm text-gray-900 space-y-1">
              {f.venue && <div><b>Venue:</b> {f.venue}</div>}
              {f.dates && <div><b>Dates:</b> {f.dates}</div>}
              {f.times && <div><b>Times:</b> {f.times}</div>}
              {f.gideon && <div><b>Gideon:</b> {f.gideon}</div>}
            </div>
            <Muted>Built {f.built_at}</Muted>
          </Card>
          <Card title={`The people · ${(f.roster ?? []).length}`}>
            {(f.roster ?? []).length === 0 ? <Muted>Nobody was on the roster.</Muted> : (f.roster ?? []).map((p, i) => (
              <div key={i} className="text-sm text-gray-900 flex justify-between gap-2 border-b border-gray-100 py-1"><span className="font-semibold">{p.name}</span><span className="text-gray-600">{p.role}</span></div>
            ))}
          </Card>
          <Card title="Attendance">
            {(f.attendance ?? []).length === 0 ? <Muted>No check-ins recorded.</Muted> : (f.attendance ?? []).map((a, i) => (
              <div key={i} className="text-sm text-gray-900 flex justify-between gap-2 border-b border-gray-100 py-1"><span className="font-semibold">{a.name}</span><span className="text-gray-600">{a.days} day(s), {Math.round(a.hours * 10) / 10} hours</span></div>
            ))}
          </Card>
          <Card title={`Incidents · ${(f.incidents ?? []).length}`}>
            {(f.incidents ?? []).length === 0 ? <Muted>No incident was reported.</Muted> : (f.incidents ?? []).map((x, i) => (
              <div key={i} className="rounded-lg border border-gray-200 p-2.5 text-sm text-gray-900">
                <div className="font-bold">{x.title}</div>
                <div className="text-gray-700">{x.severity} · {x.status} · {x.when}</div>
                {x.outcome && <div className="text-gray-700">How it ended: {x.outcome}</div>}
              </div>
            ))}
          </Card>
          <Card title="Routine checks">
            <div className="text-sm text-gray-900">{f.checks_ok} all well · {f.checks_issue} with a problem</div>
            {(f.issue_notes ?? []).map((n, i) => <div key={i} className="text-sm text-gray-700">• {n}</div>)}
          </Card>
          {(f.equipment_still_out ?? []).length > 0 && (
            <Card title="Equipment still out" tone="amber">
              {(f.equipment_still_out ?? []).map((e, i) => <div key={i} className="text-sm text-gray-900">• {e.n} × {e.item}</div>)}
            </Card>
          )}
          {(f.paperwork ?? []).length > 0 && (
            <Card title="Paperwork">
              {(f.paperwork ?? []).map((p, i) => <div key={i} className="text-sm text-gray-900">• {p}</div>)}
            </Card>
          )}
          {(f.open_actions ?? []).length > 0 && (
            <Card title="Actions still open" tone="amber">
              {(f.open_actions ?? []).map((p, i) => <div key={i} className="text-sm text-gray-900">• {p}</div>)}
            </Card>
          )}
        </>
      )}
    </Page>
  );
};

export default SecretariatOperationFile;
