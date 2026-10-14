import React, { useState } from 'react';
import { financeApi, FinCategory, FinProject } from '../../services/financeApi';
import { Async, Badge, Btn, Card, ConfirmDialog, Empty, ErrorBox, errMsg, Field, Good, inputCls, Modal, MoneyField, Muted, Page, plainDate, readAmount, textareaCls, useLoad, useOnce } from './ui';
import { formatKobo, koboToPlain } from './money';

// Categories, projects and the receipt rules. Nothing is deleted anywhere: things are switched off and on.

const AddName: React.FC<{ label: string; placeholder: string; onAdd: (name: string) => Promise<void> }> = ({ label, placeholder, onAdd }) => {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const { busy, run } = useOnce();
  const add = () => run(async () => {
    setError('');
    if (name.trim().length < 2) { setError('Write a name of at least 2 letters.'); return; }
    try { await onAdd(name.trim()); setName(''); } catch (e) { setError(errMsg(e)); }
  });
  return (
    <div className="space-y-2">
      <div className="flex gap-2 items-end">
        <div className="flex-1"><Field label={label}><input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={placeholder} className={inputCls} /></Field></div>
        <Btn busy={busy} onClick={add}>Add</Btn>
      </div>
      {error && <ErrorBox>{error}</ErrorBox>}
    </div>
  );
};

const RenameBox: React.FC<{ title: string; current: string; onClose: () => void; onSave: (n: string) => Promise<void> }> = ({ title, current, onClose, onSave }) => {
  const [name, setName] = useState(current);
  const [error, setError] = useState('');
  const { busy, run } = useOnce();
  return (
    <Modal title={title} onClose={busy ? () => undefined : onClose}>
      <Field label="New name"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className={inputCls} /></Field>
      {error && <ErrorBox>{error}</ErrorBox>}
      <Btn full busy={busy} onClick={() => run(async () => { setError(''); try { await onSave(name.trim()); onClose(); } catch (e) { setError(errMsg(e)); } })}>Save the name</Btn>
    </Modal>
  );
};

type Edit = null | { what: 'rename-cat'; c: FinCategory } | { what: 'toggle-cat'; c: FinCategory } | { what: 'rename-proj'; p: FinProject } | { what: 'toggle-proj'; p: FinProject };

const Categories: React.FC<{ onNotice: (m: string) => void }> = ({ onNotice }) => {
  const list = useLoad(() => financeApi.categories(undefined, true), []);
  const [edit, setEdit] = useState<Edit>(null);
  const group = (kind: 'income' | 'expense', title: string) => (
    <Card title={title}>
      <Async state={list}>{(all) => {
        const rows = all.filter((c) => c.kind === kind);
        return rows.length === 0 ? <Empty>None yet.</Empty> : (
          <div className="space-y-2">{rows.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-2 flex-wrap rounded-xl border border-gray-200 p-3">
              <div className="flex items-center gap-2"><span className={`font-bold ${c.active ? '' : 'text-gray-500'}`}>{c.name}</span>{!c.active && <Badge tone="gray">Switched off</Badge>}</div>
              <div className="flex gap-2">
                <Btn kind="plain" small onClick={() => setEdit({ what: 'rename-cat', c })}>Rename</Btn>
                <Btn kind="plain" small onClick={() => setEdit({ what: 'toggle-cat', c })}>{c.active ? 'Switch off' : 'Switch on'}</Btn>
              </div>
            </div>
          ))}</div>
        );
      }}</Async>
      <AddName label="Add one" placeholder={kind === 'income' ? 'e.g. Special offering' : 'e.g. Printing'} onAdd={async (name) => { await financeApi.createCategory({ name, kind }); onNotice(`"${name}" was added.`); list.reload(); }} />
    </Card>
  );
  return (
    <>
      {group('expense', 'Kinds of spending')}
      {group('income', 'Kinds of income')}
      {edit?.what === 'rename-cat' && <RenameBox title="Rename" current={edit.c.name} onClose={() => setEdit(null)} onSave={async (n) => { await financeApi.updateCategory(edit.c.id, { name: n }); onNotice('The name was changed.'); list.reload(); }} />}
      {edit?.what === 'toggle-cat' && (
        <ConfirmDialog title={edit.c.active ? 'Switch off?' : 'Switch on?'} text={edit.c.active ? `Switch off "${edit.c.name}"? It will no longer be offered for new entries.` : `Switch "${edit.c.name}" on again?`} detail="Nothing is deleted. Old entries keep it."
          confirm={edit.c.active ? 'Yes, switch it off' : 'Yes, switch it on'} onClose={() => setEdit(null)}
          onConfirm={async () => { await financeApi.updateCategory(edit.c.id, { active: !edit.c.active }); setEdit(null); onNotice('Done.'); list.reload(); }} />
      )}
    </>
  );
};

const AddProject: React.FC<{ onClose: () => void; onDone: () => void }> = ({ onClose, onDone }) => {
  const [name, setName] = useState('');
  const [startOn, setStartOn] = useState('');
  const [endOn, setEndOn] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const { busy, run } = useOnce();
  const save = () => run(async () => {
    setError('');
    if (name.trim().length < 2) { setError('Give the project a name of at least 2 letters.'); return; }
    try { await financeApi.createProject({ name: name.trim(), start_on: startOn || undefined, end_on: endOn || undefined, note: note.trim() || undefined }); onDone(); } catch (e) { setError(errMsg(e)); }
  });
  return (
    <Modal title="Add a project" onClose={busy ? () => undefined : onClose}>
      <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className={inputCls} placeholder="e.g. Annual camp" /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Starts (optional)"><input type="date" value={startOn} onChange={(e) => setStartOn(e.target.value)} className={inputCls} /></Field>
        <Field label="Ends (optional)"><input type="date" value={endOn} min={startOn || undefined} onChange={(e) => setEndOn(e.target.value)} className={inputCls} /></Field>
      </div>
      <Field label="Note (optional)"><textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} rows={2} className={textareaCls} /></Field>
      {error && <ErrorBox>{error}</ErrorBox>}
      <Btn full busy={busy} onClick={save}>Add the project</Btn>
    </Modal>
  );
};

const Projects: React.FC<{ onNotice: (m: string) => void }> = ({ onNotice }) => {
  const list = useLoad(() => financeApi.projects(true), []);
  const [edit, setEdit] = useState<Edit>(null);
  const [adding, setAdding] = useState(false);
  return (
    <Card title="Projects and events" right={<Btn small onClick={() => setAdding(true)}>Add a project</Btn>}>
      <Muted>A project is an event or camp. Any payment or budget can be tagged with one.</Muted>
      <Async state={list}>{(rows) => rows.length === 0 ? <Empty>No projects yet.</Empty> : (
        <div className="space-y-2">{rows.map((p) => (
          <div key={p.id} className="rounded-xl border border-gray-200 p-3 space-y-1">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2"><span className={`font-bold ${p.active ? '' : 'text-gray-500'}`}>{p.name}</span>{!p.active && <Badge tone="gray">Switched off</Badge>}</div>
              <div className="flex gap-2">
                <Btn kind="plain" small onClick={() => setEdit({ what: 'rename-proj', p })}>Rename</Btn>
                <Btn kind="plain" small onClick={() => setEdit({ what: 'toggle-proj', p })}>{p.active ? 'Switch off' : 'Switch on'}</Btn>
              </div>
            </div>
            {(p.start_on || p.end_on) && <div className="text-sm text-gray-600">{plainDate(p.start_on)}{p.end_on ? ` to ${plainDate(p.end_on)}` : ''}</div>}
            {p.note && <div className="text-sm text-gray-700">{p.note}</div>}
          </div>
        ))}</div>
      )}</Async>
      {adding && <AddProject onClose={() => setAdding(false)} onDone={() => { setAdding(false); onNotice('The project was added.'); list.reload(); }} />}
      {edit?.what === 'rename-proj' && <RenameBox title="Rename the project" current={edit.p.name} onClose={() => setEdit(null)} onSave={async (n) => { await financeApi.updateProject(edit.p.id, { name: n }); onNotice('The name was changed.'); list.reload(); }} />}
      {edit?.what === 'toggle-proj' && (
        <ConfirmDialog title={edit.p.active ? 'Switch off?' : 'Switch on?'} text={edit.p.active ? `Switch off "${edit.p.name}"? It will no longer be offered for new entries.` : `Switch "${edit.p.name}" on again?`} detail="Nothing is deleted. Old entries keep it."
          confirm={edit.p.active ? 'Yes, switch it off' : 'Yes, switch it on'} onClose={() => setEdit(null)}
          onConfirm={async () => { await financeApi.updateProject(edit.p.id, { active: !edit.p.active }); setEdit(null); onNotice('Done.'); list.reload(); }} />
      )}
    </Card>
  );
};

const ReceiptRules: React.FC<{ onNotice: (m: string) => void }> = ({ onNotice }) => {
  const st = useLoad(() => financeApi.settingsDetail(), []);
  const meta = (key: string) => st.data?.find((x) => x.key === key);
  const [large, setLarge] = useState('');
  const [small, setSmall] = useState('');
  const [threshold, setThreshold] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const { busy, run } = useOnce();
  if (st.data && !loaded) {
    setLarge(meta('receipt_days_large')?.value_text ?? ''); setSmall(meta('receipt_days_small')?.value_text ?? '');
    setThreshold(meta('receipt_large_threshold_kobo')?.value_text ?? ''); setLoaded(true);
  }
  const save = () => run(async () => {
    setError('');
    const dl = Number(large), ds = Number(small);
    if (!Number.isInteger(dl) || dl < 1 || dl > 90 || !Number.isInteger(ds) || ds < 1 || ds > 90) { setError('Days must be whole numbers from 1 to 90.'); return; }
    let kobo = 0;
    try { kobo = readAmount(threshold, { allowZero: true }).kobo; } catch (e) { setError(errMsg(e)); return; }
    try {
      await financeApi.saveSettings({ receipt_days_large: dl, receipt_days_small: ds, receipt_large_threshold_kobo: koboToPlain(kobo) });
      onNotice('The receipt rules were saved.'); st.reload();
    } catch (e) { setError(errMsg(e)); }
  });
  return (
    <Card title="Receipt rules">
      <Muted>Every payment should have a receipt photo. These rules decide when a missing receipt is counted as late.</Muted>
      <Async state={st}>{() => (
        <div data-tour="fin.receipt_rules" className="space-y-3">
          <MoneyField label={meta('receipt_large_threshold_kobo')?.label ?? 'A payment counts as large from'} value={threshold} onChange={setThreshold} hint={st.data ? `${meta('receipt_large_threshold_kobo')?.help ?? ''} Now: ${formatKobo(meta('receipt_large_threshold_kobo')?.value ?? 0)}` : undefined} />
          <div className="grid grid-cols-2 gap-3">
            <Field label={meta('receipt_days_large')?.label ?? 'Days to bring the receipt for a large payment'} hint={meta('receipt_days_large')?.help}><input inputMode="numeric" value={large} onChange={(e) => setLarge(e.target.value.replace(/\D/g, ''))} className={inputCls} /></Field>
            <Field label={meta('receipt_days_small')?.label ?? 'Days for a smaller payment'} hint={meta('receipt_days_small')?.help}><input inputMode="numeric" value={small} onChange={(e) => setSmall(e.target.value.replace(/\D/g, ''))} className={inputCls} /></Field>
          </div>
          {error && <ErrorBox>{error}</ErrorBox>}
          <Btn busy={busy} onClick={save}>Save the rules</Btn>
        </div>
      )}</Async>
    </Card>
  );
};

const FinanceSetup: React.FC = () => {
  const [notice, setNotice] = useState('');
  const n = (m: string) => setNotice(m);
  return (
    <Page title="Categories and rules" subtitle="The kinds of spending and income, projects, and the receipt rules. Nothing is ever deleted: things are switched off.">
      {notice && <Good>{notice}</Good>}
      <Categories onNotice={n} />
      <Projects onNotice={n} />
      <ReceiptRules onNotice={n} />
    </Page>
  );
};

export default FinanceSetup;
