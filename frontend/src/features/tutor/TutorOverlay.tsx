import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router, usePathname } from 'expo-router'
import { useSelector } from 'react-redux'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { RootState } from '../../state/store'
import {
  useAdvanceTutorMutation,
  useAnswerTutorMutation,
  useGetTutorActiveQuery,
  useGetTutorNextQuery,
  useStartTutorLessonMutation,
  useStopTutorMutation,
} from '../../state/features/apiSlice'
import type { TutorAdvanceAction, TutorAnswerResult, TutorQuestionView } from '../../types'
import { useAppTheme } from '../../theme/useAppTheme'
import type { AppTheme } from '../../theme/theme'
import { measure, onRegistryChange, onTargetTap, presentScreens } from './targetRegistry'
import type { TargetRect } from './targetRegistry'
import { MENU_BUTTON_ID } from './targets'
import { onTutorRefresh, useTutorModalOpen } from './tutorEvents'
import { routeForScreen, screenKeyFromPathname, screenLabel } from './tutorScreens'

// The interactive tutor. It sits above every signed-in screen, asks the server which lesson step the
// person is on, highlights the REAL button, shows one short instruction and waits for the person.
// Nothing here is a pretend screen, and nothing here is AI: the lessons come from the server.

const PAD = 6 // space between the real element and the ring
const MISSING_AFTER_MS = 4000
const POLL_MS = 300

const errText = (e: any): string => e?.data?.message || e?.message || 'Something went wrong. Please try again.'

// Targets that live in the side menu: when the menu is closed we point at the menu button instead.
const isMenuTarget = (id: string) => id.startsWith('nav.') || id === 'chat.open'

type Found = { rect: TargetRect | null; status: 'found' | 'off' | 'none'; viaMenu: boolean }
const NOTHING: Found = { rect: null, status: 'none', viaMenu: false }

const sameFound = (a: Found, b: Found) =>
  a.status === b.status &&
  a.viaMenu === b.viaMenu &&
  (a.rect === b.rect ||
    (!!a.rect && !!b.rect && ['x', 'y', 'width', 'height'].every((k) => Math.abs((a.rect as any)[k] - (b.rect as any)[k]) < 1.5)))

type Shown = { question: TutorQuestionView; chosen: number; result: TutorAnswerResult }
type Finished = { title: string; correct: number; answered: number }

// ------------------------------------------------------------------ safety net
class TutorErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: unknown) {
    if (__DEV__) console.warn('[Tutor] hidden after an error:', error)
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

export const TutorOverlay: React.FC<{ inModal?: boolean }> = ({ inModal = false }) => (
  <TutorErrorBoundary>
    <TutorOverlayInner inModal={inModal} />
  </TutorErrorBoundary>
)

// ------------------------------------------------------------------ the overlay
const TutorOverlayInner: React.FC<{ inModal: boolean }> = ({ inModal }) => {
  const theme = useAppTheme()
  const styles = useMemo(() => createStyles(theme), [theme])
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const pathname = usePathname()
  const selectedRole = useSelector((s: RootState) => s.auth.selectedRole)
  const modalOpen = useTutorModalOpen()
  // The main copy steps aside while a pop-up is open (the copy inside the pop-up takes over).
  const enabled = inModal || !modalOpen

  const activeQ = useGetTutorActiveQuery(undefined, { refetchOnMountOrArgChange: true })
  const [advanceM] = useAdvanceTutorMutation()
  const [answerM] = useAnswerTutorMutation()
  const [stopM] = useStopTutorMutation()
  const [startM] = useStartTutorLessonMutation()

  const active = activeQ.data ?? null
  const step = active?.phase === 'step' ? active.step : undefined
  const stepKey = active ? `${active.lesson_id}:${active.phase}:${active.step_index}` : ''

  const [collapsed, setCollapsed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [hintText, setHintText] = useState<string | null>(null)
  const [shown, setShown] = useState<Shown | null>(null)
  const [finished, setFinished] = useState<Finished | null>(null)
  const [found, setFound] = useState<Found>(NOTHING)
  const [missingLong, setMissingLong] = useState(false)
  const [regTick, setRegTick] = useState(0)
  const [cardH, setCardH] = useState(220)
  const [reduceMotion, setReduceMotion] = useState(false)

  const containerRef = useRef<View>(null)
  const busyRef = useRef(false)
  const sentRef = useRef('')
  const stepRef = useRef(step)
  const stepKeyRef = useRef(stepKey)
  const enabledRef = useRef(enabled)
  stepRef.current = step
  stepKeyRef.current = stepKey
  enabledRef.current = enabled

  const refetchActive = useCallback(() => {
    if (!enabledRef.current) return
    try {
      activeQ.refetch()
    } catch {
      // nothing to do: the next trigger will try again
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---- when to ask the server again: coming to the front, moving to another screen, a screen telling us
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refetchActive()
    })
    const off = onTutorRefresh(refetchActive)
    const offReg = onRegistryChange(() => setRegTick((n) => n + 1))
    return () => {
      sub.remove()
      off()
      offReg()
    }
  }, [refetchActive])

  const firstPath = useRef(true)
  useEffect(() => {
    if (firstPath.current) {
      firstPath.current = false
      return
    }
    refetchActive()
  }, [pathname, refetchActive])

  useEffect(() => {
    let alive = true
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => alive && setReduceMotion(!!v))
      .catch(() => undefined)
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => setReduceMotion(!!v))
    return () => {
      alive = false
      sub.remove()
    }
  }, [])

  // a new step: forget the hint, the message and what was sent for the old one
  useEffect(() => {
    setHintText(null)
    setNotice(null)
    sentRef.current = ''
    setMissingLong(false)
    setCollapsed(false)
  }, [stepKey])

  // ---- sending moves to the server
  const advance = useCallback(
    async (action: TutorAdvanceAction) => {
      if (busyRef.current) return false
      busyRef.current = true
      setBusy(true)
      setNotice(null)
      try {
        const v = await advanceM({ action }).unwrap()
        if (action === 'hint') setHintText(v.hint ?? null)
        else if (action !== 'repeat') setHintText(null)
        if (v.phase === 'finished') {
          setFinished({ title: v.title, correct: v.score?.correct ?? 0, answered: v.score?.answered ?? 0 })
        }
      } catch (e: any) {
        setNotice(errText(e))
        refetchActive()
      } finally {
        busyRef.current = false
        setBusy(false)
      }
      return true
    },
    [advanceM, refetchActive],
  )

  // "tapped" / "arrived" are sent once per step
  const sendOnce = useCallback(
    (action: 'tapped' | 'arrived') => {
      const key = `${action}:${stepKeyRef.current}`
      if (sentRef.current === key || busyRef.current) return
      sentRef.current = key
      advance(action)
    },
    [advance],
  )

  // ---- a real tap on the highlighted element (listening only: the tap itself is never blocked)
  useEffect(() => {
    return onTargetTap((id) => {
      if (!enabledRef.current) return
      const s = stepRef.current
      if (s && s.kind === 'tap' && s.target === id) sendOnce('tapped')
    })
  }, [sendOnce])

  // ---- arriving at the right screen
  const currentKeys = useMemo(
    () => [screenKeyFromPathname(pathname), ...presentScreens()].filter(Boolean),
    // regTick: a pop-up screen (change password) came or went
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pathname, regTick],
  )
  const onRightScreen = !step?.screen || currentKeys.includes(step.screen)

  useEffect(() => {
    if (!enabled || !step || step.kind !== 'screen' || !onRightScreen) return
    const t = setTimeout(() => sendOnce('arrived'), 500)
    return () => clearTimeout(t)
  }, [enabled, step, onRightScreen, sendOnce, stepKey, busy])

  // ---- finding the real element (and following it while the screen moves or scrolls)
  const targetId = step?.target || ''
  useEffect(() => {
    if (!enabled || !targetId) {
      setFound(NOTHING)
      return
    }
    let cancelled = false
    let inFlight = false
    const t0 = Date.now()
    const win = { width, height }

    const origin = () =>
      new Promise<{ x: number; y: number }>((resolve) => {
        const node = containerRef.current
        if (!node) return resolve({ x: 0, y: 0 })
        const timer = setTimeout(() => resolve({ x: 0, y: 0 }), 300)
        try {
          node.measureInWindow((x, y) => {
            clearTimeout(timer)
            resolve({ x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 })
          })
        } catch {
          clearTimeout(timer)
          resolve({ x: 0, y: 0 })
        }
      })

    const tick = async () => {
      if (inFlight) return
      inFlight = true
      try {
        let m = await measure(targetId, win, inModal)
        let viaMenu = false
        if ((!m || !m.visible) && !inModal && isMenuTarget(targetId)) {
          const menu = await measure(MENU_BUTTON_ID, win, false)
          if (menu?.visible) {
            m = menu
            viaMenu = true
          }
        }
        if (cancelled) return
        let next: Found = NOTHING
        if (m) {
          const o = await origin()
          if (cancelled) return
          next = {
            rect: { x: m.rect.x - o.x, y: m.rect.y - o.y, width: m.rect.width, height: m.rect.height },
            status: m.visible ? 'found' : 'off',
            viaMenu,
          }
        }
        setFound((prev) => (sameFound(prev, next) ? prev : next))
        if (next.status === 'found' && !viaMenu) setMissingLong(false)
        else if (Date.now() - t0 > MISSING_AFTER_MS) setMissingLong(true)
      } finally {
        inFlight = false
      }
    }
    tick()
    const timer = setInterval(tick, POLL_MS)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [enabled, targetId, stepKey, width, height, inModal, regTick])

  // ---- the ring pulses a little (not when the phone asks for reduced motion)
  const pulse = useRef(new Animated.Value(1)).current
  useEffect(() => {
    if (reduceMotion) {
      pulse.setValue(1)
      return
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.45, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]),
    )
    loop.start()
    return () => loop.stop()
  }, [reduceMotion, pulse])

  // ---- quiz
  const answer = async (q: TutorQuestionView, choice: number) => {
    if (busyRef.current || shown) return
    busyRef.current = true
    setBusy(true)
    setNotice(null)
    try {
      const result = await answerM({ question: q.index, choice }).unwrap()
      setShown({ question: q, chosen: choice, result })
    } catch (e: any) {
      setNotice(errText(e))
      refetchActive()
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  const afterAnswer = () => {
    if (!shown) return
    const { result, question } = shown
    setShown(null)
    if (result.finished) {
      setFinished({ title: active?.title ?? '', correct: result.score.correct, answered: Math.max(result.score.answered, question.total) })
    }
    refetchActive()
  }

  const stop = async () => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      await stopM().unwrap()
      setShown(null)
    } catch (e: any) {
      setNotice(errText(e))
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  const goThere = () => {
    const route = routeForScreen(step?.screen ?? '', selectedRole)
    if (route) router.push(route as any)
  }

  const nextQ = useGetTutorNextQuery(undefined, { skip: !enabled || !finished })
  const suggested = useMemo(() => {
    const s = nextQ.data?.suggested
    if (!s) return null
    if (typeof s === 'string') return { id: s, title: 'the next lesson' }
    return { id: s.id, title: s.title }
  }, [nextQ.data])

  const startSuggested = async () => {
    if (!suggested || busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      const v = await startM(suggested.id).unwrap()
      setFinished(null)
      const key = v.step?.screen ?? ''
      if (key && !currentKeys.includes(key)) {
        const route = routeForScreen(key, selectedRole)
        if (route) router.push(route as any)
      }
    } catch (e: any) {
      setNotice(errText(e))
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  // ------------------------------------------------------------------ what to draw
  if (!enabled) return null
  if (!active && !finished && !shown) return null

  const quizView = active?.phase === 'quiz' || !!shown
  const spotlightOn = !!step && !!found.rect && found.status === 'found' && !quizView
  const rect = found.rect

  // dock at the bottom, unless the highlighted thing sits under the card and the top is free
  const cardBoxTop = height - insets.bottom - 8 - cardH
  const topBoxBottom = insets.top + 8 + cardH
  const overlapsBottom = !!rect && spotlightOn && rect.y + rect.height + PAD > cardBoxTop
  const overlapsTop = !!rect && spotlightOn && rect.y - PAD < topBoxBottom
  const dockTop = overlapsBottom && !overlapsTop

  const blockTouches = !!step && (step.kind === 'understand' || step.target_risky)
  const labelText = found.viaMenu
    ? 'Open the menu first'
    : step?.kind === 'tap'
      ? 'Tap this'
      : step?.kind === 'understand'
        ? 'Look, but do not press'
        : 'Look here'

  const route = step ? routeForScreen(step.screen, selectedRole) : null
  const canGo = !!step && !!step.screen && !onRightScreen && !!route
  const showGo = !!step && !!route && !!step.screen && (!onRightScreen || (missingLong && found.status !== 'found'))
  const lostTarget = !!step && !!step.target && missingLong && found.status !== 'found'
  const pillText = active ? `Lesson: ${active.title} · ${quizView ? 'quiz' : `step ${active.step_index + 1} of ${active.steps_total}`}` : 'Lesson'

  const spot = spotlightOn && rect ? renderSpot(rect, labelText, blockTouches && !found.viaMenu, insets.top, styles, theme, pulse) : null

  let card: React.ReactNode
  if (finished) {
    card = (
      <View style={styles.card}>
        <View style={styles.titleRow}>
          <Ionicons name="checkmark-circle" size={28} color={theme.colors.success} />
          <Text style={styles.cardTitle}>Lesson finished</Text>
        </View>
        {finished.title ? <Text style={styles.body}>{finished.title}</Text> : null}
        {finished.answered > 0 ? <Text style={styles.score}>You got {finished.correct} of {finished.answered}</Text> : <Text style={styles.body}>Well done.</Text>}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {suggested ? (
          <TouchableOpacity style={styles.primary} onPress={startSuggested} disabled={busy} accessibilityRole="button" accessibilityLabel={`Start the next lesson: ${suggested.title}`}>
            <Text style={styles.primaryText} numberOfLines={2}>Next lesson: {suggested.title}</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity style={styles.secondary} onPress={() => setFinished(null)} accessibilityRole="button" accessibilityLabel="Not now">
          <Text style={styles.secondaryText}>Not now</Text>
        </TouchableOpacity>
      </View>
    )
  } else if (collapsed && active) {
    card = (
      <TouchableOpacity style={styles.pill} onPress={() => setCollapsed(false)} accessibilityRole="button" accessibilityLabel={`${pillText}. Tap to open the lesson card.`}>
        <Ionicons name="school" size={18} color={theme.colors.white} />
        <Text style={styles.pillText} numberOfLines={1}>{pillText}</Text>
        <Ionicons name="chevron-up" size={18} color={theme.colors.white} />
      </TouchableOpacity>
    )
  } else if (quizView) {
    const q = shown?.question ?? active?.question
    card = (
      <View style={styles.card}>
        <Header title={pillText} onCollapse={() => setCollapsed(true)} styles={styles} theme={theme} />
        {q ? (
          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
            <Text style={styles.small}>Question {q.index + 1} of {q.total}</Text>
            <Text style={styles.stepText} accessibilityLiveRegion="polite">{q.text}</Text>
            {q.choices.map((c, i) => {
              const r = shown?.result
              const isRight = !!r && i === r.correct_choice
              const isChosen = !!shown && i === shown.chosen
              return (
                <TouchableOpacity
                  key={i}
                  style={[styles.choice, isRight && { borderColor: theme.colors.success, borderWidth: 2 }, isChosen && !isRight && { borderColor: theme.colors.warning, borderWidth: 2 }]}
                  onPress={() => answer(q, i)}
                  disabled={busy || !!shown}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: busy || !!shown, selected: isChosen }}
                  accessibilityLabel={c}
                >
                  <Text style={styles.choiceText}>{c}</Text>
                  {isRight ? <Ionicons name="checkmark-circle" size={22} color={theme.colors.success} /> : null}
                </TouchableOpacity>
              )
            })}
            {shown ? (
              <View style={styles.explain}>
                <Text style={styles.explainTitle}>{shown.result.correct ? 'Correct, well done.' : `Good try. The right answer is ${shown.result.correct_text}.`}</Text>
                {shown.result.explanation ? <Text style={styles.body}>{shown.result.explanation}</Text> : null}
              </View>
            ) : null}
            {notice ? <Text style={styles.notice}>{notice}</Text> : null}
          </ScrollView>
        ) : (
          <ActivityIndicator color={theme.colors.primary} style={{ marginVertical: 16 }} />
        )}
        <View style={styles.row}>
          {shown ? (
            <TouchableOpacity style={[styles.primary, { flex: 1 }]} onPress={afterAnswer} accessibilityRole="button" accessibilityLabel={shown.result.finished ? 'Finish' : 'Next question'}>
              <Text style={styles.primaryText}>{shown.result.finished ? 'Finish' : 'Next question'}</Text>
            </TouchableOpacity>
          ) : (
            <>
              {q && q.index === 0 ? (
                <TouchableOpacity style={styles.secondary} onPress={() => advance('back')} disabled={busy} accessibilityRole="button" accessibilityLabel="Back">
                  <Text style={styles.secondaryText}>Back</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity style={styles.secondary} onPress={stop} disabled={busy} accessibilityRole="button" accessibilityLabel="Stop lesson">
                <Text style={styles.secondaryText}>Stop lesson</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    )
  } else if (step && active) {
    const primaryLabel = step.kind === 'look' ? 'Got it' : step.kind === 'understand' ? 'I understand' : null
    card = (
      <View style={styles.card}>
        <Header title={pillText} onCollapse={() => setCollapsed(true)} styles={styles} theme={theme} />
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <Text style={styles.stepText} accessibilityLiveRegion="polite">{step.text}</Text>
          {hintText || active.hint ? (
            <View style={styles.hintBox}>
              <Ionicons name="bulb-outline" size={18} color={theme.colors.warning} />
              <Text style={styles.hintText}>{hintText || active.hint}</Text>
            </View>
          ) : null}
          {step.kind === 'understand' ? <Text style={styles.small}>This one sends or changes something, so just read about it. Please do not press it now.</Text> : null}
          {lostTarget ? (
            <Text style={styles.notice}>
              {found.status === 'off'
                ? 'It is further along on this screen. Scroll a little to find it.'
                : canGo || (route && step.screen)
                  ? "I can't see it on this screen. Tap Take me there, or Skip."
                  : "I can't see it on this screen. Tap Skip."}
            </Text>
          ) : null}
          {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        </ScrollView>
        <View style={styles.row}>
          {showGo ? (
            <TouchableOpacity style={styles.go} onPress={goThere} accessibilityRole="button" accessibilityLabel={`Take me there: ${screenLabel(step.screen)}`}>
              <Ionicons name="navigate" size={16} color={theme.colors.primary} />
              <Text style={styles.goText}>Take me there</Text>
            </TouchableOpacity>
          ) : null}
          {primaryLabel ? (
            <TouchableOpacity style={[styles.primary, { flex: 1 }]} onPress={() => advance('next')} disabled={busy} accessibilityRole="button" accessibilityLabel={primaryLabel}>
              {busy ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.primaryText}>{primaryLabel}</Text>}
            </TouchableOpacity>
          ) : (
            <View style={[styles.waiting, { flex: 1 }]} accessible accessibilityLabel="Waiting for you">
              <Text style={styles.waitingText}>Waiting for you…</Text>
            </View>
          )}
        </View>
        <View style={styles.row}>
          {active.step_index > 0 ? (
            <TouchableOpacity style={styles.secondary} onPress={() => advance('back')} disabled={busy} accessibilityRole="button" accessibilityLabel="Back">
              <Text style={styles.secondaryText}>Back</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={styles.secondary} onPress={() => advance('repeat')} disabled={busy} accessibilityRole="button" accessibilityLabel="Repeat">
            <Text style={styles.secondaryText}>Repeat</Text>
          </TouchableOpacity>
          {step.has_hint ? (
            <TouchableOpacity style={styles.secondary} onPress={() => advance('hint')} disabled={busy} accessibilityRole="button" accessibilityLabel="Hint">
              <Text style={styles.secondaryText}>Hint</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={styles.secondary} onPress={() => advance('skip')} disabled={busy} accessibilityRole="button" accessibilityLabel="Skip">
            <Text style={styles.secondaryText}>Skip</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondary} onPress={stop} disabled={busy} accessibilityRole="button" accessibilityLabel="Stop lesson">
            <Text style={styles.secondaryText}>Stop lesson</Text>
          </TouchableOpacity>
        </View>
      </View>
    )
  } else {
    return null
  }

  return (
    <View ref={containerRef} collapsable={false} style={styles.container} pointerEvents="box-none">
      {spot}
      <View
        style={[styles.dock, dockTop ? { top: insets.top + 8 } : { bottom: insets.bottom + 8 }]}
        pointerEvents="box-none"
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height
          if (h > 0 && Math.abs(h - cardH) > 2) setCardH(h)
        }}
      >
        {card}
      </View>
    </View>
  )
}

// ------------------------------------------------------------------ pieces
const Header: React.FC<{ title: string; onCollapse: () => void; styles: ReturnType<typeof createStyles>; theme: AppTheme }> = ({ title, onCollapse, styles, theme }) => (
  <View style={styles.headerRow}>
    <Ionicons name="school" size={18} color={theme.colors.primary} />
    <Text style={styles.headerText} numberOfLines={1}>{title}</Text>
    <TouchableOpacity style={styles.collapseBtn} onPress={onCollapse} accessibilityRole="button" accessibilityLabel="Make the lesson card small">
      <Ionicons name="chevron-down" size={22} color={theme.colors.textSecondary} />
    </TouchableOpacity>
  </View>
)

// The dimmed layer is four rectangles around the target, so the target itself is never covered.
// None of the dim rectangles take touches; only for "look, do not press" steps a transparent shield sits
// right over the target so it cannot be pressed by accident.
function renderSpot(
  rect: TargetRect,
  label: string,
  shield: boolean,
  topInset: number,
  styles: ReturnType<typeof createStyles>,
  theme: AppTheme,
  pulse: Animated.Value,
) {
  const x = Math.max(0, rect.x - PAD)
  const y = Math.max(0, rect.y - PAD)
  const w = rect.width + PAD * 2
  const h = rect.height + PAD * 2
  const labelAbove = y > topInset + 48
  return (
    <>
      <View pointerEvents="none" style={[styles.dim, { top: 0, left: 0, right: 0, height: y }]} />
      <View pointerEvents="none" style={[styles.dim, { top: y + h, left: 0, right: 0, bottom: 0 }]} />
      <View pointerEvents="none" style={[styles.dim, { top: y, left: 0, width: x, height: h }]} />
      <View pointerEvents="none" style={[styles.dim, { top: y, left: x + w, right: 0, height: h }]} />
      <Animated.View pointerEvents="none" style={[styles.ring, { top: y, left: x, width: w, height: h, borderColor: theme.colors.warning, opacity: pulse }]} />
      {shield ? <Pressable style={{ position: 'absolute', top: y, left: x, width: w, height: h }} accessible={false} /> : null}
      <View pointerEvents="none" style={[styles.labelWrap, labelAbove ? { top: y - 38 } : { top: y + h + 6 }, { left: Math.max(8, Math.min(x, 400)) }]}>
        <Text style={styles.labelText}>{label}</Text>
      </View>
    </>
  )
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    container: { ...StyleSheet.absoluteFillObject, zIndex: 9999, elevation: 9999 },
    dim: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.62)' },
    ring: { position: 'absolute', borderWidth: 3, borderRadius: 14 },
    labelWrap: { position: 'absolute', backgroundColor: theme.colors.warning, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5 },
    labelText: { color: '#101214', fontWeight: '800', fontSize: 13 },
    dock: { position: 'absolute', left: 12, right: 12 },
    card: {
      backgroundColor: theme.colors.card,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 14,
      gap: 10,
      maxHeight: '100%',
      shadowColor: '#000',
      shadowOpacity: 0.3,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 3 },
      elevation: 12,
    },
    scroll: { flexGrow: 0, maxHeight: 190 },
    scrollContent: { gap: 8 },
    headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    headerText: { flex: 1, fontSize: 12, fontWeight: '800', color: theme.colors.textSecondary },
    collapseBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -8, marginVertical: -8 },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    cardTitle: { fontSize: 20, fontWeight: '800', color: theme.colors.text },
    stepText: { fontSize: 16, lineHeight: 23, fontWeight: '600', color: theme.colors.text },
    body: { fontSize: 14, lineHeight: 20, color: theme.colors.text },
    small: { fontSize: 13, lineHeight: 18, color: theme.colors.textSecondary },
    score: { fontSize: 18, fontWeight: '800', color: theme.colors.text },
    notice: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: theme.colors.warning },
    hintBox: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: theme.colors.background, borderRadius: 12, padding: 10, borderWidth: 1, borderColor: theme.colors.border },
    hintText: { flex: 1, fontSize: 14, lineHeight: 20, color: theme.colors.text },
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
    primary: { minHeight: 48, borderRadius: 12, backgroundColor: theme.colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
    primaryText: { color: theme.colors.white, fontWeight: '800', fontSize: 16, textAlign: 'center' },
    secondary: { minHeight: 44, minWidth: 44, borderRadius: 12, borderWidth: 1.5, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
    secondaryText: { color: theme.colors.text, fontWeight: '700', fontSize: 14 },
    go: { minHeight: 48, borderRadius: 12, borderWidth: 2, borderColor: theme.colors.primary, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
    goText: { color: theme.colors.primary, fontWeight: '800', fontSize: 14 },
    waiting: { minHeight: 48, borderRadius: 12, backgroundColor: theme.colors.background, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
    waitingText: { color: theme.colors.textSecondary, fontWeight: '700', fontSize: 15 },
    pill: { minHeight: 44, alignSelf: 'center', maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 24, backgroundColor: theme.colors.primary, paddingHorizontal: 16, paddingVertical: 10, elevation: 12 },
    pillText: { flexShrink: 1, color: theme.colors.white, fontWeight: '700', fontSize: 13 },
    choice: { minHeight: 52, borderRadius: 12, borderWidth: 1.5, borderColor: theme.colors.border, backgroundColor: theme.colors.background, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 14, paddingVertical: 10 },
    choiceText: { flex: 1, fontSize: 15, fontWeight: '600', color: theme.colors.text },
    explain: { backgroundColor: theme.colors.background, borderRadius: 12, padding: 12, gap: 4, borderWidth: 1, borderColor: theme.colors.border },
    explainTitle: { fontSize: 15, fontWeight: '800', color: theme.colors.text },
  })

export default TutorOverlay
