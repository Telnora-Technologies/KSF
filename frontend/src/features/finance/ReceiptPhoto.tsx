import React, { useState } from 'react'
import { View, Text, Image, TouchableOpacity } from 'react-native'
import { pickLetterPhoto, PhotoViewer, type PickedPhoto } from '../secretariat/components/PhotoParts'
import { Btn, Err, errText, useFin } from './ui'

// Receipt photos. The picture comes from the phone's camera or library (already made smaller by the picker, quality 0.5,
// so it stays under the server's 8 MB limit) and is sent as a data URL. Every message is plain words.

/** In the payment form: take / choose, preview, remove. */
export const ReceiptPhotoPicker: React.FC<{ value: PickedPhoto | null; onChange: (p: PickedPhoto | null) => void }> = ({ value, onChange }) => {
  const { s } = useFin()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pick = async (source: 'camera' | 'library') => {
    if (busy) return
    setBusy(true); setError(null)
    try { const p = await pickLetterPhoto(source); if (p) onChange(p) } catch (e) { setError(errText(e, 'That photo did not work. Please try again.')) } finally { setBusy(false) }
  }
  return (
    <View style={{ gap: 8 }}>
      <Text style={s.label}>Photo of the receipt (you can add it later)</Text>
      {value ? (
        <>
          <Image source={{ uri: value.uri }} style={{ width: '100%', height: 180, borderRadius: 10 }} resizeMode="contain" accessibilityLabel="The receipt photo you chose" />
          <Btn label="Remove this photo" tone="plain" small onPress={() => { onChange(null); setError(null) }} />
        </>
      ) : (
        <View style={s.row}>
          <Btn label="Take a photo" tone="plain" small flex busy={busy} onPress={() => pick('camera')} />
          <Btn label="Choose from the library" tone="plain" small flex busy={busy} onPress={() => pick('library')} />
        </View>
      )}
      <Err text={error} />
    </View>
  )
}

/** "Add receipt" / "Change receipt" for a payment already recorded: the photo is sent at once. */
export const AddReceiptPanel: React.FC<{ has?: boolean; onSend: (dataUrl: string) => Promise<void> }> = ({ has, onSend }) => {
  const { s } = useFin()
  const [open, setOpen] = useState(false)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const go = async (source: 'camera' | 'library') => {
    if (working) return
    setWorking(true); setError(null)
    try {
      const p = await pickLetterPhoto(source)
      if (p) { await onSend(p.dataUrl); setOpen(false) }
    } catch (e) { setError(errText(e, 'The photo could not be saved.')) } finally { setWorking(false) }
  }
  if (!open) return <Btn label={has ? 'Change receipt' : 'Add receipt'} tone="plain" small onPress={() => { setOpen(true); setError(null) }} />
  return (
    <View style={{ gap: 8 }}>
      <View style={s.row}>
        <Btn label="Take a photo" tone="plain" small flex busy={working} onPress={() => go('camera')} />
        <Btn label="Choose from the library" tone="plain" small flex busy={working} onPress={() => go('library')} />
      </View>
      {working ? <Text style={s.hint}>Saving the photo, please wait...</Text> : null}
      <Err text={error} />
      <Btn label="Not now" tone="plain" small disabled={working} onPress={() => setOpen(false)} />
    </View>
  )
}

/** "See receipt photo" opens the receipt full screen. */
export const SeeReceipt: React.FC<{ url?: string }> = ({ url }) => {
  const { theme } = useFin()
  const [open, setOpen] = useState(false)
  if (!url) return null
  return (
    <>
      <TouchableOpacity onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="See receipt photo" style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text style={{ color: theme.colors.primary, fontWeight: '800', fontSize: 13 }}>See receipt photo</Text>
      </TouchableOpacity>
      {open && <PhotoViewer url={url} onClose={() => setOpen(false)} />}
    </>
  )
}
