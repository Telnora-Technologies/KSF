import React, { useState } from 'react'
import { Text, View } from 'react-native'
import { financeApi } from '../financeApi'
import { Async, Empty, FinPage, Pager, useFin, useLoad, whenLabel } from '../ui'

// Finance's own audit trail: who did what, and when. Read-only; only the Finance holders can see it.
const AuditScreen = () => {
  const { s } = useFin()
  const [page, setPage] = useState(1)
  const list = useLoad(() => financeApi.audit(page, 50), [page])
  return (
    <FinPage title="Audit trail" subtitle="Nobody can change or remove these lines" icon="time" refreshing={list.loading && !!list.data} onRefresh={list.reload}>
      <Async state={list}>{(p) => p.items.length === 0 ? <Empty text="Nothing has been done in Finance yet." /> : (
        <View style={{ gap: 10 }}>
          {p.items.map((a) => (
            <View key={a.id} style={s.card}>
              <Text style={s.cardTitle}>{a.action}</Text>
              {a.details ? <Text style={s.line}>{a.details}</Text> : null}
              <Text style={s.meta}>By {a.user_name || 'someone'} · {whenLabel(a.created_at)}</Text>
            </View>
          ))}
          <Pager page={p.page} limit={p.limit} total={p.total} onPage={setPage} />
        </View>
      )}</Async>
    </FinPage>
  )
}

export default AuditScreen
