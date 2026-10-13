import React, { useState } from 'react'
import { View, Text, Image, Modal, TouchableOpacity } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import * as ImagePicker from 'expo-image-picker'
import { Btn, useSecStyles } from './ui'

// Photos of letters. The phone's own picker is asked for a smaller picture (quality 0.5) so it stays well under the
// server's 8 MB limit. Every message here is in plain words: the person never sees a technical error.

export type PickedPhoto = { uri: string; dataUrl: string }

const MAX_BYTES = 7.5 * 1024 * 1024

/** Opens the camera or the library. Returns null when the person backs out; throws a plain sentence when it cannot be used. */
export const pickLetterPhoto = async (source: 'camera' | 'library'): Promise<PickedPhoto | null> => {
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync()
    if (perm.status !== 'granted') throw new Error('The camera is switched off for this app. Please allow it in the phone settings, or choose a picture from the library instead.')
  }
  const options = { mediaTypes: ['images'] as ImagePicker.MediaType[], quality: 0.5, base64: true }
  const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options)
  if (result.canceled || !result.assets?.[0]) return null
  const a = result.assets[0]
  if (!a.base64) throw new Error('That picture could not be read. Please try again.')
  if (a.base64.length * 0.75 > MAX_BYTES) throw new Error('That photo is too large. Please take it again from a little further away, or choose a smaller picture.')
  return { uri: a.uri, dataUrl: `data:image/jpeg;base64,${a.base64}` }
}

const msgOf = (e: unknown): string => (e instanceof Error && e.message ? e.message : 'That photo did not work. Please try again.')

/** Take a photo / choose from the library, with a small preview and "Remove this photo". Used when logging a letter. */
export const LetterPhotoPicker: React.FC<{ value: PickedPhoto | null; onChange: (p: PickedPhoto | null) => void }> = ({ value, onChange }) => {
  const { s } = useSecStyles()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pick = async (source: 'camera' | 'library') => {
    if (busy) return
    setBusy(true); setError(null)
    try { const p = await pickLetterPhoto(source); if (p) onChange(p) } catch (e) { setError(msgOf(e)) } finally { setBusy(false) }
  }
  return (
    <View style={{ gap: 8 }}>
      <Text style={s.label}>Photo of the letter (optional)</Text>
      {value ? (
        <>
          <Image source={{ uri: value.uri }} style={{ width: '100%', height: 180, borderRadius: 10 }} resizeMode="contain" accessibilityLabel="The photo you chose" />
          <Btn label="Remove this photo" tone="plain" small onPress={() => { onChange(null); setError(null) }} />
        </>
      ) : (
        <View style={s.row}>
          <Btn label="Take a photo" tone="plain" small flex busy={busy} onPress={() => pick('camera')} />
          <Btn label="Choose from the library" tone="plain" small flex busy={busy} onPress={() => pick('library')} />
        </View>
      )}
      {error ? <Text style={s.error}>{error}</Text> : null}
    </View>
  )
}

/** Full-screen view of a photo. */
export const PhotoViewer: React.FC<{ url: string; onClose: () => void }> = ({ url, onClose }) => (
  <Modal visible transparent animationType="fade" onRequestClose={onClose}>
    <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center' }}>
      <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close the photo"
        style={{ position: 'absolute', top: 40, right: 16, zIndex: 2, width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.9)', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="close" size={26} color="#111827" />
      </TouchableOpacity>
      <Image source={{ uri: url }} style={{ width: '100%', height: '85%' }} resizeMode="contain" accessibilityLabel="Photo of the letter" />
    </View>
  </Modal>
)

/** A small picture that opens full screen when tapped. */
export const PhotoThumb: React.FC<{ url: string }> = ({ url }) => {
  const [open, setOpen] = useState(false)
  const [broken, setBroken] = useState(false)
  const { s } = useSecStyles()
  if (broken) return <Text style={s.meta}>The photo could not be shown.</Text>
  return (
    <>
      <TouchableOpacity onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="Open the photo of the letter" style={{ width: 56, height: 56, borderRadius: 8, overflow: 'hidden', backgroundColor: '#E5E7EB' }}>
        <Image source={{ uri: url }} style={{ width: 56, height: 56 }} resizeMode="cover" onError={() => setBroken(true)} />
      </TouchableOpacity>
      {open && <PhotoViewer url={url} onClose={() => setOpen(false)} />}
    </>
  )
}

/** The quiet "Add a photo" (or "Change the photo") button for a letter that is already in the book. */
export const AddPhotoPanel: React.FC<{ has: boolean; busy: boolean; onSend: (dataUrl: string) => Promise<void> }> = ({ has, busy, onSend }) => {
  const { s } = useSecStyles()
  const [open, setOpen] = useState(false)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const go = async (source: 'camera' | 'library') => {
    if (working || busy) return
    setWorking(true); setError(null)
    try {
      const p = await pickLetterPhoto(source)
      if (p) { await onSend(p.dataUrl); setOpen(false) }
    } catch (e: any) { setError(e?.data?.message || msgOf(e)) } finally { setWorking(false) }
  }
  if (!open) return <Btn label={has ? 'Change the photo' : 'Add a photo'} tone="plain" small onPress={() => { setOpen(true); setError(null) }} />
  return (
    <View style={{ gap: 8 }}>
      <View style={s.row}>
        <Btn label="Take a photo" tone="plain" small flex busy={working || busy} onPress={() => go('camera')} />
        <Btn label="Choose from the library" tone="plain" small flex busy={working || busy} onPress={() => go('library')} />
      </View>
      {working ? <Text style={s.hint}>Saving the photo, please wait...</Text> : null}
      {error ? <Text style={s.error}>{error}</Text> : null}
      <Btn label="Not now" tone="plain" small disabled={working} onPress={() => setOpen(false)} />
    </View>
  )
}
