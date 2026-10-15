import React, { useEffect, useRef, useState } from 'react'
import { useSelector } from 'react-redux'
import type { RootState } from '../../../state/store'
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TouchableOpacity, TextInput, KeyboardAvoidingView, Platform, Keyboard } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSendAssistantMessageMutation } from '../../../state/features/apiSlice'
import type { AssistantRequest, AssistantResponse, AssistantOption, Chart } from '../../../types'
import ChartView from '../../shared/components/charts/ChartView'
import { useAppTheme } from '../../../theme/useAppTheme'
import type { AppTheme } from '../../../theme/theme'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import { useVoiceInput } from '../../../utils/voiceInput'
import { TourTarget } from '../../tutor/TourTarget'
import { emitTutorRefresh } from '../../tutor/tutorEvents'

// KSF Assistant (Admin only, rule-based, NOT AI): it does things for the Admin one step at a time.
// The server asks one question at a time, shows a summary, and acts only after "Yes, do it".
// This screen only shows what the server says and sends the answers back.

type Bubble = { from: 'bot' | 'me'; text: string; charts?: Chart[] }

const errorText = (e: any) => e?.data?.message || e?.message || 'Something went wrong. Please try again.'

const AssistantScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const [sendMessage, { isLoading: busy }] = useSendAssistantMessageMutation()
  const [bubbles, setBubbles] = useState<Bubble[]>([])
  const [state, setState] = useState<AssistantResponse | null>(null)
  const [text, setText] = useState('')
  const [secret, setSecret] = useState<string | null>(null)
  const scrollRef = useRef<ScrollView>(null)
  // Voice typing: the spoken words appear in the box, to be read and fixed before sending.
  const voice = useVoiceInput((t) => setText(t.slice(0, 300)))

  const lastBotIndex = bubbles.map((b) => b.from).lastIndexOf('bot')

  const push = (items: Bubble[]) => setBubbles((b) => [...b, ...items])

  // The role being acted as, always the latest: a reply that comes back after the person switched role is dropped.
  const actingRole = useSelector((s: RootState) => s.auth.selectedRole) ?? ''
  const hatNow = useRef(actingRole)
  hatNow.current = actingRole

  const send = async (req: AssistantRequest, shown?: string) => {
    const hatAtSend = hatNow.current
    if (shown) push([{ from: 'me', text: shown }])
    try {
      const r = await sendMessage(req).unwrap()
      if (hatNow.current !== hatAtSend) return
      push((r.messages ?? []).map((m) => ({ from: 'bot' as const, text: m })))
      if (r.summary?.length) push([{ from: 'bot', text: r.summary.join('\n') }])
      if (r.ask) push([{ from: 'bot', text: r.ask.prompt }])
      if (r.secret) setSecret(r.secret)
      setState(r)
    } catch (e: any) {
      if (hatNow.current !== hatAtSend) return
      push([{ from: 'bot', text: errorText(e) }])
    } finally {
      // a lesson step may be waiting for this reply
      emitTutorRefresh()
    }
  }

  // Each hat has its own conversation: the opening line is asked once for the role being acted as, and
  // switching role clears the old hat's talk and starts a fresh one.
  const startedFor = useRef<string | null>(null)
  useEffect(() => {
    if (startedFor.current === actingRole) return
    if (startedFor.current !== null) { setBubbles([]); setState(null); setSecret(null); setText('') }
    startedFor.current = actingRole
    send({ flow: '', fields: {} })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actingRole])

  // A finished action or look-up is over: the next thing typed starts something new (it must not be
  // sent as another answer to the one that just finished - found on the emulator).
  const flow = state?.done ? '' : state?.flow ?? ''
  const fields = state?.done ? {} : state?.fields ?? {}
  const ask = state?.ask
  const typing = !!ask && ask.kind !== 'choice' && ask.kind !== 'yesno'
  const idle = !ask && !state?.needs_confirm

  const choose = (o: AssistantOption) => {
    setSecret(null)
    if (o.flow) send({ flow: o.flow, fields: o.fields ?? {} }, o.label)
    else if (ask) send({ flow, fields, choice: o.value }, o.label)
    else send({ flow: '', fields: {}, answer: o.label }, o.label)
  }

  const submit = () => {
    const t = text.trim()
    if (!t || busy) return
    Keyboard.dismiss()
    setText('')
    setSecret(null)
    send({ flow, fields, answer: t }, t)
  }

  const confirm = () => send({ flow, fields, confirm: true }, 'Yes, do it')
  const cancel = () => {
    setSecret(null)
    push([{ from: 'me', text: 'No, cancel' }])
    send({ flow: '', fields: {} })
  }

  // Tap a chip to change just that answer; tap a helper to ask Why, go back or start again.
  const tapUnderstood = (o: AssistantOption) => {
    setSecret(null)
    send({ flow, fields, choice: o.value }, `Change: ${o.label}`)
  }
  const tapExtra = (o: AssistantOption) => {
    setSecret(null)
    send({ flow, fields, answer: o.value }, o.label)
  }

  const hint =
    state?.needs_confirm ? 'Change something? e.g. make it 20'
    : idle ? 'Tell me what to do, e.g. create an operation'
    : ask?.kind === 'person' ? 'Type a name'
    : ask?.kind === 'date' ? 'Type a date, e.g. 2026-10-20'
    : ask?.kind === 'time' ? 'Type a time, e.g. 8:30 am'
    : 'Type your answer'

  const chip = (o: AssistantOption) => (
    <TouchableOpacity key={o.value + o.label} style={styles.chip} onPress={() => choose(o)} disabled={busy} accessibilityRole="button" accessibilityLabel={o.label}>
      <Text style={styles.chipText}>{o.label}</Text>
    </TouchableOpacity>
  )

  return (
    // Not scrollable as a whole: the conversation scrolls inside, and the text box stays pinned to
    // the bottom of the screen (found on the emulator: it used to sit at the very end of the page).
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="KSF Assistant" subtitle="I ask before I act" icon="construct" showBackButton />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        >
          {bubbles.map((b, i) => {
            const card = (
            <View key={i} style={{ gap: 8 }}>
              {b.text ? (
                <View style={[styles.bubble, b.from === 'me' ? styles.mine : styles.theirs]}>
                  <Text style={[styles.bubbleText, b.from === 'me' && { color: theme.colors.white }]}>{b.text}</Text>
                </View>
              ) : null}
              {b.charts?.map((c) => <ChartView key={c.id} chart={c} compact />)}
            </View>
            )
            return i === lastBotIndex ? <TourTarget key={i} id="assistant.reply">{card}</TourTarget> : card
          })}
          {busy ? <ActivityIndicator color={theme.colors.primary} style={{ alignSelf: 'flex-start' }} /> : null}

          {secret ? (
            <View style={styles.secretBox}>
              <Text style={styles.secretTitle}>TEMPORARY PASSWORD</Text>
              <Text selectable style={styles.secretValue}>{secret}</Text>
              <Text style={styles.secretNote}>Write it down now. I will not show it again, and the person must change it the first time they sign in.</Text>
            </View>
          ) : null}

          {!busy && state?.needs_confirm ? (
            <View style={styles.confirmRow}>
              <TourTarget id="assistant.yes_button" style={{ flex: 1 }}>
              <TouchableOpacity style={[styles.confirmBtn, { flex: 0, alignSelf: 'stretch', backgroundColor: theme.colors.primary }]} onPress={confirm} accessibilityRole="button" accessibilityLabel="Yes, do it">
                <Ionicons name="checkmark" size={20} color={theme.colors.white} />
                <Text style={styles.confirmText}>Yes, do it</Text>
              </TouchableOpacity>
              </TourTarget>
              <TouchableOpacity style={[styles.confirmBtn, styles.cancelBtn]} onPress={cancel} accessibilityRole="button" accessibilityLabel="No, cancel">
                <Text style={[styles.confirmText, { color: theme.colors.text }]}>No, cancel</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {!busy && (ask || state?.needs_confirm) && state?.understood?.length ? (
            <View style={{ gap: 6 }}>
              <Text style={styles.understoodTitle}>I understood (tap one to change it):</Text>
              <View style={styles.chips}>
                {state.understood.map((o) => (
                  <TouchableOpacity key={o.value} style={styles.understoodChip} onPress={() => tapUnderstood(o)} accessibilityRole="button" accessibilityLabel={`Change ${o.label}`}>
                    <Text style={styles.understoodText}>{o.label}  ✎</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ) : null}
          {!busy && (ask || state?.needs_confirm) && state?.extras?.length ? (
            <View style={styles.chips}>
              {state.extras.map((o) => (
                <TouchableOpacity key={o.value} style={styles.extraChip} onPress={() => tapExtra(o)} accessibilityRole="button" accessibilityLabel={o.label}>
                  <Text style={styles.extraText}>{o.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
          {!busy && ask?.options?.length ? <View style={styles.chips}>{ask.options.map(chip)}</View> : null}
          {!busy && !ask && !state?.needs_confirm && state?.menu?.length ? <View style={styles.chips}>{state.menu.map(chip)}</View> : null}
        </ScrollView>

        {voice.error ? <Text style={styles.voiceError}>{voice.error}</Text> : null}
        {typing || idle || state?.needs_confirm ? (
          <View style={styles.inputRow}>
            <TourTarget id="assistant.input" style={{ flex: 1 }}>
            <TextInput
              style={[styles.input, { flex: 0, alignSelf: 'stretch' }]}
              value={text}
              onChangeText={setText}
              placeholder={voice.listening ? 'Listening… speak now' : hint}
              placeholderTextColor={theme.colors.textSecondary}
              returnKeyType="send"
              onSubmitEditing={submit}
              maxLength={300}
              accessibilityLabel="Your answer"
            />
            </TourTarget>
            {ask?.optional ? (
              <TouchableOpacity style={styles.skipBtn} onPress={() => send({ flow, fields, choice: '-' }, 'Skip')} disabled={busy} accessibilityRole="button" accessibilityLabel="Skip">
                <Text style={styles.skipText}>Skip</Text>
              </TouchableOpacity>
            ) : null}
            {voice.supported ? (
              <TourTarget id="assistant.mic">
              <TouchableOpacity
                style={[styles.micBtn, voice.listening && styles.micBtnOn]}
                onPress={voice.toggle}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={voice.listening ? 'Stop voice typing' : 'Speak instead of typing'}
              >
                <Ionicons name={voice.listening ? 'stop' : 'mic'} size={22} color={voice.listening ? theme.colors.white : theme.colors.primary} />
              </TouchableOpacity>
              </TourTarget>
            ) : null}
            <TouchableOpacity style={styles.sendBtn} onPress={submit} disabled={busy} accessibilityRole="button" accessibilityLabel="Send">
              <Ionicons name="send" size={20} color={theme.colors.white} />
            </TouchableOpacity>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </ScreenContainer>
  )
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    scroll: { padding: 16, paddingBottom: 24, gap: 10 },
    bubble: { maxWidth: '88%', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
    theirs: { alignSelf: 'flex-start', backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border },
    mine: { alignSelf: 'flex-end', backgroundColor: theme.colors.primary },
    bubbleText: { fontSize: 15, lineHeight: 21, color: theme.colors.text },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20, borderWidth: 1.5, borderColor: theme.colors.primary, backgroundColor: theme.colors.card },
    chipText: { color: theme.colors.primary, fontWeight: '700', fontSize: 14 },
    confirmRow: { flexDirection: 'row', gap: 10 },
    confirmBtn: { flex: 1, height: 50, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
    cancelBtn: { borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.card },
    confirmText: { color: theme.colors.white, fontWeight: '800', fontSize: 16 },
    secretBox: { backgroundColor: theme.colors.card, borderRadius: 14, padding: 14, borderWidth: 2, borderColor: theme.colors.warning, gap: 4 },
    secretTitle: { fontSize: 12, fontWeight: '800', letterSpacing: 0.5, color: theme.colors.text },
    secretValue: { fontSize: 22, fontWeight: '800', color: theme.colors.text, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
    secretNote: { fontSize: 13, color: theme.colors.textSecondary },
    inputRow: { flexDirection: 'row', gap: 8, alignItems: 'center', padding: 12, borderTopWidth: 1, borderTopColor: theme.colors.border, backgroundColor: theme.colors.card },
    input: { flex: 1, height: 48, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.background, color: theme.colors.text, paddingHorizontal: 14, fontSize: 15 },
    skipBtn: { height: 48, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center' },
    skipText: { color: theme.colors.text, fontWeight: '700' },
    understoodTitle: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary },
    understoodChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card },
    understoodText: { fontSize: 13, fontWeight: '600', color: theme.colors.text },
    extraChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border },
    extraText: { fontSize: 13, fontWeight: '600', color: theme.colors.textSecondary },
    micBtn: { width: 48, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: theme.colors.primary, backgroundColor: theme.colors.card },
    micBtnOn: { backgroundColor: theme.colors.error ?? '#DC2626', borderColor: theme.colors.error ?? '#DC2626' },
    voiceError: { paddingHorizontal: 16, paddingTop: 8, color: theme.colors.warning, fontSize: 13 },
    sendBtn: { width: 48, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.primary },
  })

export default AssistantScreen
