import React from 'react'
import { View } from 'react-native'
import { financeApi } from '../financeApi'
import { AddReceiptPanel } from '../ReceiptPhoto'
import { Async, Empty, EntryCard, FinPage, useLoad } from '../ui'

// Receipts to chase: payments that still have no receipt photo, oldest first.
const ReceiptsScreen = () => {
  const list = useLoad(() => financeApi.missingReceipts(), [])
  return (
    <FinPage title="Receipts to chase" subtitle="Payments with no receipt photo yet" icon="receipt" refreshing={list.loading && !!list.data} onRefresh={list.reload}>
      <Async state={list}>{(rows) => rows.length === 0 ? <Empty text="Well done. Every payment has its receipt." /> : (
        <View style={{ gap: 10 }}>
          {rows.map((e) => (
            <EntryCard key={e.id} e={e}>
              <AddReceiptPanel onSend={async (d) => { await financeApi.addReceipt(e.id, d); list.reload() }} />
            </EntryCard>
          ))}
        </View>
      )}</Async>
    </FinPage>
  )
}

export default ReceiptsScreen
