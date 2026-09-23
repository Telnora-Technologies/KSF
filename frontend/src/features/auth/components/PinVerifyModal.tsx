import React from 'react';
import { Modal } from 'react-native';
import PinEntryPanel from './PinEntryPanel';

// Asks for the CURRENT PIN before something sensitive (switching the PIN off). The
// caller only carries on in `onVerified`; Cancel backs out. Three wrong PINs sign the
// person out, as everywhere else the pad is used.
export default function PinVerifyModal({
  visible,
  onVerified,
  onCancel,
}: {
  visible: boolean;
  onVerified: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCancel}>
      <PinEntryPanel onUnlocked={onVerified} onCancel={onCancel} />
    </Modal>
  );
}
