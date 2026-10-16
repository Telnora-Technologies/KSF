import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { inventoryApi, operationsApi, ApiInventoryHolder, ApiInventoryReadiness, ApiInventoryChase } from '../../services/api';
import { itemSentence } from '../../utils/inventoryLabel';

// Reports for the Guardian: who holds what, whether an operation is ready, how much is back after one, patterns
// worth a look, and how long a stock will last. All worked out from the real records.
const Card: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3">
    <h2 className="text-lg font-extrabold text-gray-900">{title}</h2>
    {children}
  </section>
);

const InventoryReports: React.FC = () => {
  const [holders, setHolders] = useState<ApiInventoryHolder[] | null>(null);
  const [patterns, setPatterns] = useState<string[] | null>(null);
  const [ops, setOps] = useState<{ id: number; name: string }[]>([]);
  const [opId, setOpId] = useState(0);
  const [ready, setReady] = useState<ApiInventoryReadiness | null>(null);
  const [chase, setChase] = useState<ApiInventoryChase | null>(null);
  const [fname, setFname] = useState('');
  const [forecast, setForecast] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    inventoryApi.holders().then((r) => setHolders(r.success ? r.data : [])).catch(() => setHolders([]));
    inventoryApi.patterns().then((r) => setPatterns(r.success ? r.data : [])).catch(() => setPatterns([]));
    operationsApi.getAllOperations().then((r) => {
      if (r.success && Array.isArray(r.data)) setOps(r.data.map((o: any) => ({ id: o.id, name: o.name })).sort((a: any, b: any) => b.id - a.id));
    }).catch(() => undefined);
  }, []);

  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(what); setError(null);
    try { await fn(); } catch (e: any) { setError(e?.message || 'Could not do that.'); } finally { setBusy(''); }
  };

  const check = () => run('ready', async () => { const r = await inventoryApi.readiness(opId); setReady(r.data); setChase(null); });
  const back = (doChase: boolean) => run('chase', async () => { const r = await inventoryApi.collectBack(opId, doChase); setChase(r.data); });
  const fc = () => run('fc', async () => { const r = await inventoryApi.forecast(fname.trim()); setForecast(r.data?.message || r.message || ''); });

  const select = (
    <select value={opId} onChange={(e) => { setOpId(Number(e.target.value)); setReady(null); setChase(null); }} aria-label="Operation"
      className="h-11 rounded-lg border border-gray-200 bg-white px-3 text-sm font-semibold text-gray-700 max-w-full">
      <option value={0}>Choose an operation</option>
      {ops.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
    </select>
  );
  const btn = 'h-11 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-extrabold disabled:opacity-50 flex items-center gap-2';

  return (
    <div className="h-full overflow-y-auto">
      <div className="p-6 pb-24 space-y-5 max-w-3xl">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Reports</h1>
          <p className="text-sm text-gray-600">Who holds what, readiness, returns and patterns</p>
        </div>
        {error && <div className="p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">{error}</div>}

        <Card title="Operation readiness and returns">
          <div className="flex flex-wrap gap-2 items-center">
            {select}
            <button className={btn} disabled={!opId || busy !== ''} onClick={check}>{busy === 'ready' && <Loader2 className="w-4 h-4 animate-spin" />}Is it ready?</button>
            <button className={btn} disabled={!opId || busy !== ''} onClick={() => back(false)}>{busy === 'chase' && <Loader2 className="w-4 h-4 animate-spin" />}How much is back?</button>
          </div>
          {ready && (
            <div className="space-y-1 text-sm text-gray-800">
              <div className={`font-bold ${ready.ready ? 'text-emerald-700' : 'text-amber-700'}`}>{ready.summary}</div>
              {ready.lines.map((l, i) => (
                <div key={i}>• {l.name}: needs {l.need} ({l.note}), {l.out} already out, {l.have} in the store{l.short > 0 ? <b className="text-red-700"> · SHORT by {l.short}</b> : ''}</div>
              ))}
              {ready.service_due.length > 0 && <div className="text-blue-700">Due for service (not issued): {ready.service_due.join(', ')}</div>}
            </div>
          )}
          {chase && (
            <div className="space-y-2 text-sm text-gray-800">
              <div className="font-bold">{chase.message}</div>
              {chase.people.length > 0 && <div>Still holding: {chase.people.join(', ')}</div>}
              {chase.out > 0 && <button className={btn} disabled={busy !== ''} onClick={() => back(true)}>Message them and chase the returns</button>}
              {chase.notified > 0 && <div className="text-emerald-700 font-semibold">Messaged {chase.notified} {chase.notified === 1 ? 'person' : 'people'}{chase.escalated ? `, and told their team leads about ${chase.escalated} overdue item(s)` : ''}.</div>}
            </div>
          )}
        </Card>

        <Card title="Who holds what">
          {holders === null ? <Loader2 className="w-5 h-5 animate-spin text-indigo-600" /> : holders.length === 0 ? <div className="text-sm text-gray-500">Nothing is out right now.</div> : (
            <ul className="divide-y divide-gray-100">
              {holders.map((h, i) => (
                <li key={i} className="py-2 flex items-center gap-3 text-sm">
                  <div className="flex-1 min-w-0"><b className="text-gray-900">{h.holder_name}</b> has {h.quantity} {itemSentence(h.item_name, h.item_code, h.item_renamed)}
                    <div className="text-xs text-gray-500">since {new Date(h.since).toLocaleDateString([], { day: 'numeric', month: 'short' })}{h.due_at ? ` · back by ${new Date(h.due_at).toLocaleDateString([], { day: 'numeric', month: 'short' })}` : ''}{h.confirmed ? ' · confirmed' : ' · not confirmed yet'}</div></div>
                  {h.overdue && <span className="text-[11px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-red-100 text-red-800">Overdue</span>}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Will it last?">
          <div className="flex gap-2">
            <input value={fname} onChange={(e) => setFname(e.target.value)} placeholder="An item, for example Vest" aria-label="Item"
              className="flex-1 h-11 rounded-lg border border-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
            <button className={btn} disabled={!fname.trim() || busy !== ''} onClick={fc}>Forecast</button>
          </div>
          {forecast && <div className="text-sm font-semibold text-gray-800">{forecast}</div>}
        </Card>

        <Card title="Patterns worth a look">
          {patterns === null ? <Loader2 className="w-5 h-5 animate-spin text-indigo-600" /> : patterns.length === 0 ? <div className="text-sm text-gray-500">Nothing worrying in the last 90 days.</div> : (
            <ul className="text-sm text-gray-800 space-y-1">{patterns.map((p, i) => <li key={i}>• {p}</li>)}</ul>
          )}
        </Card>
      </div>
    </div>
  );
};

export default InventoryReports;
