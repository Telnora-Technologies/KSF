import React, { useState } from 'react';
import { Plus, Search, Printer } from 'lucide-react';
import { secretariatApi, SecLibraryItem } from '../../services/api';
import {
  Badge, Btn, Card, Empty, ErrorBox, Field, Good, Modal, Muted, Page, PaperSheet, Spinner,
  errMsg, inputCls, printPaper, textareaCls, useLoad, useSecNav, watDay,
} from './ui';

// ---------------------------------------------------------------- add or revise
const Edit: React.FC<{ item?: SecLibraryItem; onClose: () => void; onDone: (id: number) => void }> = ({ item, onClose, onDone }) => {
  const [title, setTitle] = useState(item?.title ?? '');
  const [category, setCategory] = useState(item?.category ?? '');
  const [body, setBody] = useState(item?.body ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    if (!title.trim() || !body.trim()) { setError('Please write a title and the words.'); return; }
    setBusy(true); setError('');
    try {
      const p = { title: title.trim(), category: category.trim() || 'General', body: body.trim() };
      const r = item ? await secretariatApi.reviseLibrary(item.id, p) : await secretariatApi.addLibrary(p);
      if (!r.success) throw new Error(r.message || 'Could not save.');
      onDone(r.data?.id ?? item?.id ?? 0);
    } catch (e) { setError(errMsg(e)); setBusy(false); }
  };
  return (
    <Modal title={item ? 'Write a new version' : 'Add to the library'} onClose={onClose} wide>
      {item && <Muted>The old version stays in the history.</Muted>}
      <Field label="Title"><input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} /></Field>
      <Field label="What kind of document" hint="For example: Constitution, Policy, Standing orders."><input value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls} /></Field>
      <Field label="The words"><textarea value={body} onChange={(e) => setBody(e.target.value)} rows={14} className={textareaCls} /></Field>
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="flex gap-2">
        <Btn busy={busy} onClick={save} className="flex-1">{item ? 'Save the new version' : 'Add it'}</Btn>
        <Btn kind="plain" onClick={onClose}>Not now</Btn>
      </div>
    </Modal>
  );
};

const LibraryItemView: React.FC<{ id: number }> = ({ id }) => {
  const nav = useSecNav();
  const [edit, setEdit] = useState(false);
  const [msg, setMsg] = useState('');
  const { data: it, loading, error, reload } = useLoad(async () => {
    const r = await secretariatApi.libraryItem(id);
    if (!r.success) throw new Error(r.message || 'Could not load it.');
    return r.data;
  }, [id]);
  const sheet = it ? <PaperSheet letterhead title={it.title} body={it.body} footer={`${it.category} · version ${it.version}`} /> : null;
  return (
    <Page title={it?.title ?? 'Library'} subtitle={it ? `${it.category} · version ${it.version} · ${watDay(it.updated_at)}` : undefined} back={{ label: 'The library', onClick: () => nav.go('library') }}>
      {loading && <Spinner />}
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {msg && <Good>{msg}</Good>}
      {it && (
        <>
          <div className="flex flex-col sm:flex-row gap-2">
            <Btn onClick={() => sheet && printPaper(it.title, sheet)} className="flex-1"><Printer className="w-4 h-4" />Print</Btn>
            <Btn kind="plain" onClick={() => setEdit(true)} className="flex-1">Write a new version</Btn>
          </div>
          <div className="rounded-lg border border-gray-200 overflow-hidden bg-white">{sheet}</div>
        </>
      )}
      {edit && it && <Edit item={it} onClose={() => setEdit(false)} onDone={() => { setEdit(false); setMsg('New version saved. The old one stays in the history.'); reload(); }} />}
    </Page>
  );
};

const SecretariatLibrary: React.FC = () => {
  const nav = useSecNav();
  const [q, setQ] = useState('');
  const [applied, setApplied] = useState('');
  const [add, setAdd] = useState(false);
  const { data, loading, error, reload } = useLoad(async () => {
    const r = await secretariatApi.library(applied || undefined);
    return r.success && Array.isArray(r.data) ? r.data : [];
  }, [applied]);

  if (nav.id) return <LibraryItemView id={nav.id} />;

  const groups = (data ?? []).reduce<Record<string, SecLibraryItem[]>>((acc, i) => { (acc[i.category || 'General'] ||= []).push(i); return acc; }, {});

  return (
    <Page title="Library" subtitle="The force documents everyone can read" right={<Btn onClick={() => setAdd(true)}><Plus className="w-4 h-4" />Add a document</Btn>}>
      <form onSubmit={(e) => { e.preventDefault(); setApplied(q.trim()); }} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) setApplied(''); }} placeholder="Search the library" className={`${inputCls} pl-9`} />
        </div>
        <Btn type="submit">Search</Btn>
      </form>
      {loading && <Spinner />}
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {data && data.length === 0 && <Empty>{applied ? 'Nothing matches that.' : 'The library is empty. Add the first document.'}</Empty>}
      {Object.entries(groups).map(([cat, list]) => (
        <Card key={cat} title={cat}>
          {list.map((i) => (
            <button key={i.id} onClick={() => nav.go('library', { id: i.id })} className="w-full text-left rounded-xl border border-gray-200 p-3 hover:bg-gray-50 min-h-[56px] flex items-center justify-between gap-2">
              <span className="font-bold text-gray-900">{i.title}</span>
              <Badge tone="gray">version {i.version}</Badge>
            </button>
          ))}
        </Card>
      ))}
      {add && <Edit onClose={() => setAdd(false)} onDone={(id) => { setAdd(false); if (id) nav.go('library', { id }); else reload(); }} />}
    </Page>
  );
};

export default SecretariatLibrary;
