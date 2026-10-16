import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Text, View } from 'react-native'
import { useSelector } from 'react-redux'
import { RootState } from '../../state/store'
import { useAppTheme } from '../../theme/useAppTheme'
import { SecPage, Btn, Field, Banner } from '../secretariat/components/ui'
import { financeApi, FinanceGateError, FinGateReason, FinSeat, onFinanceGate } from './financeApi'

// The door to Finance (the protected Finance seat). Before Finance opens, the phone asks the server if this phone may use it.
// If not, a plain full screen is shown instead: choose a seat code, register a new phone, or update the app.
// A Finance call that is refused later for the same reasons opens the same screen. The seat code is typed here, sent once,
// and wiped from the screen at once. It is never kept and never logged.

const UPDATE_APP_TEXT = 'Update your app to use Finance.'
const NEW_PHONE_TEXT = 'This is not your registered Finance phone. Enter your seat code to use this phone.'
const MIN_CODE = 6
const MAX_CODE = 12

const errSentence = (e: unknown): string => (e instanceof Error && e.message) ? e.message : 'That did not work. Please try again.'

// Remembers, for this app session only, which person was already let in, so moving between Finance screens is not slowed down.
let okForUser: string | undefined

const GateScreen: React.FC<{ reason: FinGateReason | ''; seat: FinSeat | null; onDone: () => void; onRetry: () => void }> = ({ reason, seat, onDone, onRetry }) => {
  const theme = useAppTheme()
  const [code, setCode] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const running = useRef(false)
  const text = { color: theme.colors.text, fontSize: 15, lineHeight: 22 }

  const send = async (fn: (value: string) => Promise<unknown>) => {
    if (running.current) return
    const value = code
    if (value.length < MIN_CODE || value.length > MAX_CODE) { setError(`Your seat code must be ${MIN_CODE} to ${MAX_CODE} letters or numbers.`); return }
    if (reason === 'needs_seat_code' && value !== confirm) { setError('The two codes are not the same. Please type them again.'); return }
    running.current = true; setBusy(true); setError('')
    try {
      await fn(value)
      setCode(''); setConfirm('')
      onDone()
    } catch (e) {
      setCode(''); setConfirm('')
      setError(errSentence(e))
    } finally {
      running.current = false; setBusy(false)
    }
  }

  const locked = !!seat?.ready.locked

  if (reason === 'update_app') {
    return (
      <SecPage title="Finance" icon="wallet">
        <Banner tone="warn" text={UPDATE_APP_TEXT} />
      </SecPage>
    )
  }

  if (reason === 'needs_seat_code') {
    return (
      <SecPage title="Choose your seat code" icon="key">
        <Text style={text}>{seat?.seat_code_prompt || 'Choose your seat code. You will need it to approve seat changes and to use Finance on a new phone. Nobody else can see it.'}</Text>
        <Field label={`Seat code (${MIN_CODE} to ${MAX_CODE} characters)`} value={code} onChangeText={setCode} secureTextEntry autoCapitalize="none" autoCorrect={false} maxLength={MAX_CODE} />
        <Field label="Type it again" value={confirm} onChangeText={setConfirm} secureTextEntry autoCapitalize="none" autoCorrect={false} maxLength={MAX_CODE} />
        <Banner tone="bad" text={error} />
        <Btn label="Save my seat code" busy={busy} onPress={() => send((v) => financeApi.setSeatCode(v))} />
      </SecPage>
    )
  }

  if (reason === 'wrong_device') {
    return (
      <SecPage title="New phone" icon="phone-portrait">
        <Text style={text}>{NEW_PHONE_TEXT}</Text>
        {locked ? <Banner tone="warn" text={`Too many wrong tries. This seat is locked for ${seat?.ready.locked_minutes ?? 15} minutes.`} /> : null}
        <Field label="Seat code" value={code} onChangeText={setCode} secureTextEntry autoCapitalize="none" autoCorrect={false} maxLength={MAX_CODE} />
        <Banner tone="bad" text={error} />
        <Btn label="Use this phone" busy={busy} onPress={() => send((v) => financeApi.registerDevice(v))} />
      </SecPage>
    )
  }

  return (
    <SecPage title="Finance" icon="wallet">
      <Banner tone="warn" text={seat?.ready.message || 'Finance cannot open on this phone right now.'} />
      <Btn label="Try again" tone="plain" onPress={onRetry} />
    </SecPage>
  )
}

/** Wrap what Finance shows with this. It shows the children only when this phone may use Finance. */
export const FinanceGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const theme = useAppTheme()
  const userId = useSelector((s: RootState) => String(s.auth.user?.id ?? ''))
  const [state, setState] = useState<'checking' | 'ok' | 'gate' | 'error'>(okForUser && okForUser === userId ? 'ok' : 'checking')
  const [seat, setSeat] = useState<FinSeat | null>(null)
  const [reason, setReason] = useState<FinGateReason | ''>('')
  const [loadError, setLoadError] = useState('')
  const seq = useRef(0)

  const check = useCallback(() => {
    const mine = ++seq.current
    setState((prev) => (prev === 'ok' ? prev : 'checking'))
    financeApi.seat()
      .then((s) => {
        if (mine !== seq.current) return
        setSeat(s)
        if (s.ready.ready) { okForUser = userId; setState('ok'); return }
        okForUser = undefined
        setReason(s.ready.reason || '')
        setState('gate')
      })
      .catch((e) => {
        if (mine !== seq.current) return
        if (e instanceof FinanceGateError) { okForUser = undefined; setReason(e.reason); setState('gate'); return }
        setLoadError(errSentence(e)); setState('error')
      })
  }, [userId])

  useEffect(() => { if (state === 'checking') check() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // A later Finance call that the server refuses for the seat rules shows this same screen.
  useEffect(() => onFinanceGate((r) => {
    okForUser = undefined
    setReason(r)
    setState('gate')
    check()
  }), [check])

  if (state === 'ok') return <>{children}</>
  if (state === 'checking') {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.background }}><ActivityIndicator color={theme.colors.primary} /></View>
  }
  if (state === 'error') {
    return (
      <SecPage title="Finance" icon="wallet">
        <Banner tone="bad" text={loadError} />
        <Btn label="Try again" onPress={() => { setState('checking'); check() }} />
      </SecPage>
    )
  }
  return <GateScreen reason={reason} seat={seat} onRetry={() => { setState('checking'); check() }} onDone={() => { setState('checking'); check() }} />
}

export default FinanceGate
