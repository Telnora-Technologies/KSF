import React, { useMemo, useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useSelector } from 'react-redux'
import type { RootState } from '../../state/store'
import {
  useGetTutorHistoryQuery,
  useGetTutorLessonsQuery,
  useGetTutorNextQuery,
  useStartTutorLessonMutation,
  useTutorFirstDayDismissMutation,
  useTutorFirstDayOfferedMutation,
} from '../../state/features/apiSlice'
import type { TutorHistoryItem, TutorLessonSummary } from '../../types'
import { useAppTheme } from '../../theme/useAppTheme'
import type { AppTheme } from '../../theme/theme'
import { emitTutorRefresh } from './tutorEvents'
import { routeForScreen } from './tutorScreens'

// "Learn step by step": the way in to the interactive tutor, at the top of the Guide screen.
// A new person gets one friendly offer; everyone can start, continue or repeat a lesson from the list.

const errorText = (e: any) => e?.data?.message || e?.message || 'Something went wrong. Please try again.'

const statusText = (l: TutorLessonSummary) =>
  l.status === 'done' ? 'Done ✓' : l.status === 'in_progress' ? `In progress ${l.steps_done} of ${l.steps_total}` : 'New'

const buttonText = (l: TutorLessonSummary) => (l.status === 'done' ? 'Do again' : l.status === 'in_progress' ? 'Continue' : 'Start')

// Dates are shown in Nigerian time, such as 13 Oct 2026.
const niceDate = (iso?: string | null): string => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  try {
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' })
  } catch {
    return d.toDateString()
  }
}

const historyLine = (h: TutorHistoryItem): string => {
  if (h.status === 'done') {
    const score = h.quiz_answered > 0 ? ` · got ${h.quiz_correct} of ${h.quiz_answered}` : ''
    return `Finished ${niceDate(h.finished_at)}${score}`.replace('Finished  ', 'Finished ').trim()
  }
  const last = h.finished_at ? ` · last finished ${niceDate(h.finished_at)}` : ''
  return `In progress ${h.steps_done} of ${h.steps_total} steps${last}`
}

export const LearnSection: React.FC = () => {
  const theme = useAppTheme()
  const styles = useMemo(() => createStyles(theme), [theme])
  const role = useSelector((s: RootState) => s.auth.selectedRole)
  const nextQ = useGetTutorNextQuery()
  const lessonsQ = useGetTutorLessonsQuery()
  const historyQ = useGetTutorHistoryQuery()
  const [startLesson] = useStartTutorLessonMutation()
  const [markOffered] = useTutorFirstDayOfferedMutation()
  const [dismiss] = useTutorFirstDayDismissMutation()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  // Starts a lesson, wakes the tutor, and goes to the screen where the first step lives (or Home).
  const begin = async (id: string, beforeStart?: () => Promise<unknown>) => {
    if (busyId) return
    setBusyId(id)
    setMessage(null)
    try {
      if (beforeStart) await beforeStart()
      const view = await startLesson(id).unwrap()
      emitTutorRefresh()
      const key = view.step?.screen ?? ''
      router.push((routeForScreen(key, role) ?? '/(app)/dashboard') as any)
    } catch (e: any) {
      setMessage(errorText(e))
    } finally {
      setBusyId(null)
    }
  }

  const startFirstDay = () => begin('first-day', () => markOffered().unwrap())

  const notNow = async () => {
    setMessage(null)
    try {
      await dismiss().unwrap()
    } catch (e: any) {
      setMessage(errorText(e))
    }
  }

  const offer = nextQ.data?.offer_first_day === true
  const lessons = lessonsQ.data ?? []
  const history = historyQ.data ?? []

  return (
    <View style={styles.wrap}>
      <Text style={styles.heading}>Learn step by step</Text>

      {offer ? (
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.iconBox}>
              <Ionicons name="school" size={26} color={theme.colors.white} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>New here?</Text>
              <Text style={styles.body}>Let me show you around, about 5 minutes.</Text>
            </View>
          </View>
          <TouchableOpacity style={styles.primary} onPress={startFirstDay} disabled={!!busyId} accessibilityRole="button" accessibilityLabel="Start the tour">
            {busyId === 'first-day' ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.primaryText}>Start</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={styles.plain} onPress={notNow} accessibilityRole="button" accessibilityLabel="Not now">
            <Text style={styles.plainText}>Not now</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {message ? <Text style={styles.error}>{message}</Text> : null}

      {lessonsQ.isLoading ? (
        <ActivityIndicator color={theme.colors.primary} style={{ marginVertical: 12 }} />
      ) : lessonsQ.isError ? (
        <View style={styles.card}>
          <Text style={styles.body}>I could not load the lessons. Check your connection and try again.</Text>
          <TouchableOpacity style={styles.primary} onPress={() => lessonsQ.refetch()} accessibilityRole="button" accessibilityLabel="Try again">
            <Text style={styles.primaryText}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : lessons.length === 0 ? (
        <Text style={styles.body}>There are no lessons for you yet.</Text>
      ) : (
        lessons.map((l) => (
          <View key={l.id} style={styles.card}>
            <View style={styles.badgeRow}>
              <View style={[styles.badge, l.status === 'done' && { borderColor: theme.colors.success }, l.status === 'in_progress' && { borderColor: theme.colors.warning }]}>
                <Text style={[styles.badgeText, l.status === 'done' && { color: theme.colors.success }]}>{statusText(l)}</Text>
              </View>
              {l.recommended ? <Text style={styles.suggested}>Suggested for you</Text> : null}
              <Text style={styles.minutes}>{l.minutes} min</Text>
            </View>
            <Text style={styles.title}>{l.title}</Text>
            {l.summary ? <Text style={styles.body}>{l.summary}</Text> : null}
            <TouchableOpacity
              style={[styles.primary, l.status === 'done' && styles.ghost]}
              onPress={() => begin(l.id)}
              disabled={!!busyId}
              accessibilityRole="button"
              accessibilityLabel={`${buttonText(l)}: ${l.title}`}
            >
              {busyId === l.id ? (
                <ActivityIndicator color={l.status === 'done' ? theme.colors.primary : theme.colors.white} />
              ) : (
                <Text style={[styles.primaryText, l.status === 'done' && { color: theme.colors.primary }]}>{buttonText(l)}</Text>
              )}
            </TouchableOpacity>
          </View>
        ))
      )}

      {!lessonsQ.isLoading && !lessonsQ.isError ? (
        <View style={styles.card}>
          <Text style={styles.historyHeading}>Your history</Text>
          {history.length === 0 ? (
            <Text style={styles.body}>You have not started a lesson yet.</Text>
          ) : (
            history.map((h) => (
              <View key={h.lesson_id} style={styles.historyRow}>
                <Text style={styles.historyTitle}>{h.title}</Text>
                <Text style={styles.body}>{historyLine(h)}</Text>
              </View>
            ))
          )}
        </View>
      ) : null}
    </View>
  )
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    wrap: { gap: 10 },
    heading: { fontSize: 14, fontWeight: '800', color: theme.colors.text, textTransform: 'uppercase', letterSpacing: 0.5 },
    card: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: theme.colors.border, gap: 8 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    iconBox: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.primary },
    title: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
    body: { fontSize: 14, lineHeight: 20, color: theme.colors.text },
    historyHeading: { fontSize: 13, fontWeight: '800', color: theme.colors.text, textTransform: 'uppercase', letterSpacing: 0.5 },
    historyRow: { gap: 2 },
    historyTitle: { fontSize: 15, fontWeight: '800', color: theme.colors.text },
    error: { fontSize: 13, fontWeight: '600', color: theme.colors.warning },
    badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    badge: { borderWidth: 1.5, borderColor: theme.colors.border, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3 },
    badgeText: { fontSize: 12, fontWeight: '800', color: theme.colors.textSecondary },
    suggested: { fontSize: 12, fontWeight: '700', color: theme.colors.primary },
    minutes: { marginLeft: 'auto', fontSize: 12, color: theme.colors.textSecondary },
    primary: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.primary, paddingHorizontal: 16, marginTop: 4 },
    primaryText: { color: theme.colors.white, fontWeight: '800', fontSize: 16 },
    ghost: { backgroundColor: 'transparent', borderWidth: 2, borderColor: theme.colors.primary },
    plain: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    plainText: { color: theme.colors.primary, fontWeight: '700', fontSize: 14 },
  })

export default LearnSection
