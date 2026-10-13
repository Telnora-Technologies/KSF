import React, { useEffect, useMemo, useState } from 'react'
import { Modal, View, Text, TouchableOpacity, StyleSheet, Pressable } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useAppTheme } from '../theme/useAppTheme'
import type { AppTheme } from '../theme/theme'
import {
  WEEKDAYS, MONTH_NAMES, buildMonthGrid, shiftMonth, parseDay, friendlyDay, todayWAT, addDays, isDayAllowed,
} from '../utils/calendarGrid'

// A tappable date box that opens a real calendar. The value is "YYYY-MM-DD", or '' when no day is chosen,
// so it drops in where a typed date used to go. "Today" is Nigerian time, whatever the phone's clock says.

export interface DateFieldProps {
  value: string
  onChange: (day: string) => void
  label?: string
  placeholder?: string
  /** Earliest day that can be chosen ("YYYY-MM-DD"). */
  minDate?: string
  /** Latest day that can be chosen ("YYYY-MM-DD"). */
  maxDate?: string
  /** When true a Clear button and a small (x) are shown so the date can be left empty. */
  optional?: boolean
  accessibilityLabel?: string
}

const QUICK: { label: string; days: number }[] = [
  { label: 'Today', days: 0 }, { label: 'Tomorrow', days: 1 }, { label: 'In 3 days', days: 3 }, { label: 'In a week', days: 7 },
]

const DateField: React.FC<DateFieldProps> = ({ value, onChange, label, placeholder = 'Choose a date', minDate, maxDate, optional, accessibilityLabel }) => {
  const theme = useAppTheme()
  const styles = useMemo(() => createStyles(theme), [theme])
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState('')
  const [view, setView] = useState({ year: 2026, month: 1 })

  const today = todayWAT()
  const shown = friendlyDay(value)

  // Each time the calendar opens: start on the chosen day (or today) and remember the choice until Done.
  useEffect(() => {
    if (!open) return
    const start = parseDay(value) ?? parseDay(minDate && minDate > today ? minDate : today)
    if (start) setView({ year: start.y, month: start.m })
    setPicked(parseDay(value) ? value : '')
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const grid = useMemo(() => buildMonthGrid(view.year, view.month, minDate, maxDate), [view, minDate, maxDate])
  const prev = shiftMonth(view.year, view.month, -1)
  const next = shiftMonth(view.year, view.month, 1)
  const prevBlocked = !!minDate && parseDay(minDate) !== null && `${prev.year}-${String(prev.month).padStart(2, '0')}-31` < minDate
  const nextBlocked = !!maxDate && parseDay(maxDate) !== null && `${next.year}-${String(next.month).padStart(2, '0')}-01` > maxDate

  const quick = QUICK.map((q) => ({ ...q, day: addDays(today, q.days) })).filter((q) => q.day && isDayAllowed(q.day, minDate, maxDate))

  const choose = (day: string) => {
    const p = parseDay(day)
    setPicked(day)
    if (p) setView({ year: p.y, month: p.m })
  }
  const done = () => { if (picked) onChange(picked); setOpen(false) }

  return (
    <View>
      <View style={styles.fieldRow}>
        <TouchableOpacity
          style={styles.field}
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel ?? label ?? 'Date'}
          accessibilityHint="Opens a calendar"
          accessibilityValue={{ text: shown || 'No date chosen' }}
        >
          <Ionicons name="calendar-outline" size={20} color={theme.colors.textSecondary} />
          <Text style={shown ? styles.fieldText : styles.fieldHint} numberOfLines={1}>{shown || placeholder}</Text>
        </TouchableOpacity>
        {optional && shown ? (
          <TouchableOpacity style={styles.clearX} onPress={() => onChange('')} accessibilityRole="button" accessibilityLabel="Clear the date" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="close-circle" size={22} color={theme.colors.textSecondary} />
          </TouchableOpacity>
        ) : null}
      </View>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessibilityLabel="Close the calendar" />
        <View style={styles.sheetWrap} pointerEvents="box-none">
          <View style={styles.sheet}>
            {label ? <Text style={styles.sheetLabel}>{label}</Text> : null}

            <View style={styles.monthRow}>
              <TouchableOpacity style={[styles.arrow, prevBlocked && styles.off]} disabled={prevBlocked} onPress={() => setView({ year: prev.year, month: prev.month })} accessibilityRole="button" accessibilityLabel="Previous month">
                <Ionicons name="chevron-back" size={22} color={theme.colors.text} />
              </TouchableOpacity>
              <Text style={styles.monthTitle} accessibilityRole="header" adjustsFontSizeToFit numberOfLines={1} minimumFontScale={0.75}>
                {MONTH_NAMES[view.month - 1]} {view.year}
              </Text>
              <TouchableOpacity style={[styles.arrow, nextBlocked && styles.off]} disabled={nextBlocked} onPress={() => setView({ year: next.year, month: next.month })} accessibilityRole="button" accessibilityLabel="Next month">
                <Ionicons name="chevron-forward" size={22} color={theme.colors.text} />
              </TouchableOpacity>
            </View>

            <View style={styles.weekRow}>
              {WEEKDAYS.map((w) => <Text key={w} style={styles.weekday}>{w}</Text>)}
            </View>

            {grid.map((row, ri) => (
              <View key={ri} style={styles.weekRow}>
                {row.map((c) => {
                  const selected = c.day === picked
                  const isToday = c.day === today
                  if (!c.inMonth) return <View key={c.day} style={styles.cellBox} />
                  return (
                    <View key={c.day} style={styles.cellBox}>
                      <TouchableOpacity
                        style={[styles.cell, isToday && styles.cellToday, selected && styles.cellSelected]}
                        disabled={c.disabled}
                        onPress={() => choose(c.day)}
                        accessibilityRole="button"
                        accessibilityLabel={`${friendlyDay(c.day)}${isToday ? ', today' : ''}`}
                        accessibilityState={{ selected, disabled: c.disabled }}
                      >
                        <Text style={[styles.cellText, c.disabled && styles.cellTextOff, selected && styles.cellTextSelected]}>{c.date}</Text>
                      </TouchableOpacity>
                    </View>
                  )
                })}
              </View>
            ))}

            {quick.length > 0 ? (
              <View style={styles.quickRow}>
                {quick.map((q) => (
                  <TouchableOpacity key={q.label} style={styles.chip} onPress={() => choose(q.day)} accessibilityRole="button" accessibilityLabel={`${q.label}, ${friendlyDay(q.day)}`}>
                    <Text style={styles.chipText}>{q.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            <View style={styles.footer}>
              {optional ? (
                <TouchableOpacity style={styles.footBtn} onPress={() => { onChange(''); setOpen(false) }} accessibilityRole="button" accessibilityLabel="Clear the date">
                  <Text style={styles.footLink}>Clear</Text>
                </TouchableOpacity>
              ) : null}
              <View style={{ flex: 1 }} />
              <TouchableOpacity style={styles.footBtn} onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="Cancel">
                <Text style={styles.footLinkMuted}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.doneBtn, !picked && styles.off]} disabled={!picked} onPress={done} accessibilityRole="button" accessibilityLabel="Done">
                <Text style={styles.doneText}>Done</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  )
}

const createStyles = (theme: AppTheme) => StyleSheet.create({
  fieldRow: { flexDirection: 'row', alignItems: 'center' },
  field: {
    flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12,
    borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, backgroundColor: theme.colors.card,
  },
  fieldText: { flex: 1, color: theme.colors.text, fontSize: 15 },
  fieldHint: { flex: 1, color: theme.colors.textSecondary, fontSize: 15 },
  clearX: { marginLeft: 8, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheetWrap: { flex: 1, justifyContent: 'center', paddingHorizontal: 16 },
  sheet: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: theme.colors.border },
  sheetLabel: { color: theme.colors.textSecondary, fontSize: 13, marginBottom: 4, textAlign: 'center' },
  monthRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  monthTitle: { flex: 1, textAlign: 'center', color: theme.colors.text, fontSize: 17, fontWeight: '700' },
  weekRow: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', color: theme.colors.textSecondary, fontSize: 12, fontWeight: '600', paddingVertical: 6 },
  cellBox: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  cell: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' },
  cellToday: { borderColor: theme.colors.primary },
  cellSelected: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  cellText: { color: theme.colors.text, fontSize: 15 },
  cellTextOff: { color: theme.colors.textSecondary, opacity: 0.35 },
  cellTextSelected: { color: theme.colors.white, fontWeight: '700' },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: theme.colors.primary, alignItems: 'center', justifyContent: 'center' },
  chipText: { color: theme.colors.primary, fontSize: 14, fontWeight: '600' },
  footer: { flexDirection: 'row', alignItems: 'center', marginTop: 12, gap: 6 },
  footBtn: { minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' },
  footLink: { color: theme.colors.error, fontSize: 15, fontWeight: '600' },
  footLinkMuted: { color: theme.colors.textSecondary, fontSize: 15, fontWeight: '600' },
  doneBtn: { minHeight: 44, paddingHorizontal: 22, borderRadius: 10, backgroundColor: theme.colors.primary, alignItems: 'center', justifyContent: 'center' },
  doneText: { color: theme.colors.white, fontSize: 15, fontWeight: '700' },
  off: { opacity: 0.4 },
})

export default DateField
