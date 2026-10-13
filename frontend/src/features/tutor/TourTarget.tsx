import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import { NavigationContext } from '@react-navigation/native'
import type { GestureResponderEvent, StyleProp, ViewStyle } from 'react-native'
import { notifyTargetTap, register, unregister } from './targetRegistry'
import type { Inset } from './targetRegistry'

// Marks a REAL element of a screen so the tutor can find it, highlight it and notice a real tap on it.
// It adds a plain View around the child (nothing else changes: no style unless one is passed in, and
// the touch listeners below only listen, they never take the touch away from the real button).

const ModalContext = createContext(false)

// Wrap the content of a pop-up (Modal) with this so targets inside it are found by the tutor copy
// that is drawn inside that pop-up. It draws nothing itself.
export const TourModalScope: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <ModalContext.Provider value>{children}</ModalContext.Provider>
)

type Props = {
  id: string
  children: React.ReactNode
  style?: StyleProp<ViewStyle>
  // margins that sit inside this wrapper (a card with its own margin) are left out of the highlight
  inset?: Inset
}

// A finger that moved further than this between touching and lifting was a swipe or scroll, not a tap.
const TAP_SLOP = 24

export const TourTarget: React.FC<Props> = ({ id, children, style, inset }) => {
  const ref = useRef<View>(null)
  const inModal = useContext(ModalContext)
  const start = useRef<{ x: number; y: number } | null>(null)

  // A screen that was left stays mounted behind the new one; its elements must not be found.
  const navigation = useContext(NavigationContext)
  const [focused, setFocused] = useState(() => (navigation ? navigation.isFocused() : true))
  useEffect(() => {
    if (!navigation) return
    setFocused(navigation.isFocused())
    const a = navigation.addListener('focus', () => setFocused(true))
    const b = navigation.addListener('blur', () => setFocused(false))
    return () => {
      a()
      b()
    }
  }, [navigation])

  useEffect(() => {
    if (!focused) return
    const token = register(id, ref, inModal, inset)
    return () => unregister(id, token)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, inModal, focused, inset?.top, inset?.right, inset?.bottom, inset?.left])

  const onTouchStart = useCallback((e: GestureResponderEvent) => {
    start.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }
  }, [])

  const onTouchEnd = useCallback(
    (e: GestureResponderEvent) => {
      const s = start.current
      start.current = null
      if (!s) return
      const dx = e.nativeEvent.pageX - s.x
      const dy = e.nativeEvent.pageY - s.y
      if (Math.sqrt(dx * dx + dy * dy) <= TAP_SLOP) notifyTargetTap(id)
    },
    [id],
  )

  return (
    <View ref={ref} collapsable={false} style={style} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      {children}
    </View>
  )
}

export default TourTarget
