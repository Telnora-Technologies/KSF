import { TourTarget } from '../../tutor/TourTarget'
import React, { useState } from 'react'
import { Text, View } from 'react-native'
import DateField from '../../../components/DateField'
import { financeApi, FinCategory, FinProject } from '../financeApi'
import { formatKobo, koboToPlain } from '../money'
import { Async, Banner, Btn, Card, ConfirmSheet, Empty, Err, errText, Field, FinPage, MoneyInput, Muted, Pill, Sheet, plainDay, readAmount, useFin, useLoad, useOnce } from '../ui'

// Categories, projects and the receipt rules. Nothing is deleted anywhere: things are switched off and on.

const AddName: React.FC<{ label: string; placeholder: string; onAdd: (name: string) => Promise<void> }> = ({ label, placeholder, onAdd }) => {
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const { busy, run } = useOnce()
  return (
    <View style={{ gap: 8 }}>
      <Field label={label} value={name} onChangeText={setName} maxLength={80} placeholder={placeholder} />
      <Err text={error} />
      <Btn label="Add" small busy={busy} onPress={() => run(async () => {
        setError(null)
        if (name.trim().length < 2) { setError('Write a name of at least 2 letters.'); return }
        try { await onAdd(name.trim()); setName('') } catch (e) { setError(errText(e)) }
      })} />
    </View>
  )
}

const RenameSheet: React.FC<{ title: string; current: string; onClose: () => void; onSave: (n: string) => Promise<void> }> = ({ title, current, onClose, onSave }) => {
  const [name, setName] = useState(current)
  const [error, setError] = useState<string | null>(null)
  const { busy, run } = useOnce()
  return (
    <Sheet title={title} onClose={busy ? () => undefined : onClose}>
      <Field label="New name" value={name} onChangeText={setName} maxLength={120} />
      <Err text={error} />
      <Btn label="Save the name" busy={busy} onPress={() => run(async () => { setError(null); try { await onSave(name.trim()); onClose() } catch (e) { setError(errText(e)) } })} />
    </Sheet>
  )
}

type Edit = null | { what: 'rename-cat'; c: FinCategory } | { what: 'toggle-cat'; c: FinCategory } | { what: 'rename-proj'; p: FinProject } | { what: 'toggle-proj'; p: FinProject }

const Categories: React.FC<{ onNotice: (m: string) => void }> = ({ onNotice }) => {
  const { s } = useFin()
  const list = useLoad(() => financeApi.categories(undefined, true), [])
  const [edit, setEdit] = useState<Edit>(null)
  const group = (kind: 'income' | 'expense', title: string) => (
    <Card title={title}>
      <Async state={list}>{(all) => {
        const rows = all.filter((c) => c.kind === kind)
        return rows.length === 0 ? <Empty text="None yet." /> : (
          <View style={{ gap: 8 }}>{rows.map((c) => (
            <View key={c.id} style={[s.card, { padding: 10 }]}>
              <View style={s.row}><Text style={[s.cardTitle, { flex: 1 }, !c.active && { opacity: 0.6 }]}>{c.name}</Text>{!c.active ? <Pill text="Switched off" /> : null}</View>
              <View style={s.row}>
                <Btn label="Rename" tone="plain" small flex onPress={() => setEdit({ what: 'rename-cat', c })} />
                <Btn label={c.active ? 'Switch off' : 'Switch on'} tone="plain" small flex onPress={() => setEdit({ what: 'toggle-cat', c })} />
              </View>
            </View>
          ))}</View>
        )
      }}</Async>
      <AddName label="Add one" placeholder={kind === 'income' ? 'e.g. Special offering' : 'e.g. Printing'} onAdd={async (name) => { await financeApi.createCategory({ name, kind }); onNotice(`"${name}" was added.`); list.reload() }} />
    </Card>
  )
  return (
    <>
      {group('expense', 'Kinds of spending')}
      {group('income', 'Kinds of income')}
      {edit?.what === 'rename-cat' && <RenameSheet title="Rename" current={edit.c.name} onClose={() => setEdit(null)} onSave={async (n) => { await financeApi.updateCategory(edit.c.id, { name: n }); onNotice('The name was changed.'); list.reload() }} />}
      {edit?.what === 'toggle-cat' && (
        <ConfirmSheet title={edit.c.active ? 'Switch off?' : 'Switch on?'} text={edit.c.active ? `Switch off "${edit.c.name}"? It will no longer be offered for new entries.` : `Switch "${edit.c.name}" on again?`} detail="Nothing is deleted. Old entries keep it."
          confirm={edit.c.active ? 'Yes, switch it off' : 'Yes, switch it on'} onClose={() => setEdit(null)}
          onConfirm={async () => { await financeApi.updateCategory(edit.c.id, { active: !edit.c.active }); setEdit(null); onNotice('Done.'); list.reload() }} />
      )}
    </>
  )
}

const AddProject: React.FC<{ onClose: () => void; onDone: () => void }> = ({ onClose, onDone }) => {
  const { s } = useFin()
  const [name, setName] = useState('')
  const [startOn, setStartOn] = useState('')
  const [endOn, setEndOn] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const { busy, run } = useOnce()
  const save = () => run(async () => {
    setError(null)
    if (name.trim().length < 2) { setError('Give the project a name of at least 2 letters.'); return }
    try { await financeApi.createProject({ name: name.trim(), start_on: startOn || undefined, end_on: endOn || undefined, note: note.trim() || undefined }); onDone() } catch (e) { setError(errText(e)) }
  })
  return (
    <Sheet title="Add a project" onClose={busy ? () => undefined : onClose}>
      <Field label="Name" value={name} onChangeText={setName} maxLength={120} placeholder="e.g. Annual camp" />
      <Text style={s.label}>Starts (optional)</Text>
      <DateField value={startOn} onChange={setStartOn} optional label="Starts" />
      <Text style={s.label}>Ends (optional)</Text>
      <DateField value={endOn} onChange={setEndOn} optional minDate={startOn || undefined} label="Ends" />
      <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={255} multiline />
      <Err text={error} />
      <Btn label="Add the project" busy={busy} onPress={save} />
    </Sheet>
  )
}

const Projects: React.FC<{ onNotice: (m: string) => void }> = ({ onNotice }) => {
  const { s } = useFin()
  const list = useLoad(() => financeApi.projects(true), [])
  const [edit, setEdit] = useState<Edit>(null)
  const [adding, setAdding] = useState(false)
  return (
    <Card title="Projects and events">
      <Muted text="A project is an event or camp. Any payment or budget can be tagged with one." />
      <Btn label="Add a project" small onPress={() => setAdding(true)} />
      <Async state={list}>{(rows) => rows.length === 0 ? <Empty text="No projects yet." /> : (
        <View style={{ gap: 8 }}>{rows.map((p) => (
          <View key={p.id} style={[s.card, { padding: 10 }]}>
            <View style={s.row}><Text style={[s.cardTitle, { flex: 1 }, !p.active && { opacity: 0.6 }]}>{p.name}</Text>{!p.active ? <Pill text="Switched off" /> : null}</View>
            {p.start_on || p.end_on ? <Text style={s.meta}>{plainDay(p.start_on)}{p.end_on ? ` to ${plainDay(p.end_on)}` : ''}</Text> : null}
            {p.note ? <Text style={s.line}>{p.note}</Text> : null}
            <View style={s.row}>
              <Btn label="Rename" tone="plain" small flex onPress={() => setEdit({ what: 'rename-proj', p })} />
              <Btn label={p.active ? 'Switch off' : 'Switch on'} tone="plain" small flex onPress={() => setEdit({ what: 'toggle-proj', p })} />
            </View>
          </View>
        ))}</View>
      )}</Async>
      {adding && <AddProject onClose={() => setAdding(false)} onDone={() => { setAdding(false); onNotice('The project was added.'); list.reload() }} />}
      {edit?.what === 'rename-proj' && <RenameSheet title="Rename the project" current={edit.p.name} onClose={() => setEdit(null)} onSave={async (n) => { await financeApi.updateProject(edit.p.id, { name: n }); onNotice('The name was changed.'); list.reload() }} />}
      {edit?.what === 'toggle-proj' && (
        <ConfirmSheet title={edit.p.active ? 'Switch off?' : 'Switch on?'} text={edit.p.active ? `Switch off "${edit.p.name}"? It will no longer be offered for new entries.` : `Switch "${edit.p.name}" on again?`} detail="Nothing is deleted. Old entries keep it."
          confirm={edit.p.active ? 'Yes, switch it off' : 'Yes, switch it on'} onClose={() => setEdit(null)}
          onConfirm={async () => { await financeApi.updateProject(edit.p.id, { active: !edit.p.active }); setEdit(null); onNotice('Done.'); list.reload() }} />
      )}
    </Card>
  )
}

const ReceiptRules: React.FC<{ onNotice: (m: string) => void }> = ({ onNotice }) => {
  const st = useLoad(() => financeApi.settingsDetail(), [])
  const meta = (key: string) => st.data?.find((x) => x.key === key)
  const [large, setLarge] = useState('')
  const [small, setSmall] = useState('')
  const [threshold, setThreshold] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { busy, run } = useOnce()
  if (st.data && !loaded) {
    setLarge(meta('receipt_days_large')?.value_text ?? ''); setSmall(meta('receipt_days_small')?.value_text ?? '')
    setThreshold(meta('receipt_large_threshold_kobo')?.value_text ?? ''); setLoaded(true)
  }
  const save = () => run(async () => {
    setError(null)
    const dl = Number(large), ds = Number(small)
    if (!Number.isInteger(dl) || dl < 1 || dl > 90 || !Number.isInteger(ds) || ds < 1 || ds > 90) { setError('Days must be whole numbers from 1 to 90.'); return }
    let kobo = 0
    try { kobo = readAmount(threshold, { allowZero: true }).kobo } catch (e) { setError(errText(e)); return }
    try {
      await financeApi.saveSettings({ receipt_days_large: dl, receipt_days_small: ds, receipt_large_threshold_kobo: koboToPlain(kobo) })
      onNotice('The receipt rules were saved.'); st.reload()
    } catch (e) { setError(errText(e)) }
  })
  return (
    <Card title="Receipt rules">
      <Muted text="Every payment should have a receipt photo. These rules decide when a missing receipt is counted as late." />
      <Async state={st}>{(d) => (
        <TourTarget id="fin.receipt_rules"><View style={{ gap: 10 }}>
          <MoneyInput label={meta('receipt_large_threshold_kobo')?.label ?? 'A payment counts as large from'} value={threshold} onChange={setThreshold} allowZero hint={`${meta('receipt_large_threshold_kobo')?.help ?? ''} Now: ${formatKobo(d.find((x) => x.key === 'receipt_large_threshold_kobo')?.value ?? 0)}`} />
          <Field label={meta('receipt_days_large')?.label ?? 'Days to bring the receipt for a large payment'} hint={meta('receipt_days_large')?.help} value={large} onChangeText={(t) => setLarge(t.replace(/\D/g, ''))} keyboardType="number-pad" />
          <Field label={meta('receipt_days_small')?.label ?? 'Days for a smaller payment'} hint={meta('receipt_days_small')?.help} value={small} onChangeText={(t) => setSmall(t.replace(/\D/g, ''))} keyboardType="number-pad" />
          <Err text={error} />
          <Btn label="Save the rules" busy={busy} onPress={save} />
        </View></TourTarget>
      )}</Async>
    </Card>
  )
}

const SetupScreen = () => {
  const [notice, setNotice] = useState<string | null>(null)
  return (
    <FinPage title="Categories and rules" subtitle="Switched off, never deleted" icon="list">
      {notice ? <Banner text={notice} onClose={() => setNotice(null)} /> : null}
      <Categories onNotice={setNotice} />
      <Projects onNotice={setNotice} />
      <ReceiptRules onNotice={setNotice} />
    </FinPage>
  )
}

export default SetupScreen
