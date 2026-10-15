// Unlock with the device's own method (fingerprint, face or PIN, through the browser's built-in "WebAuthn"
// prompt). Check-in no longer uses this (2026-10-15: check-in is location-only); it is now used only to
// confirm received equipment. The browser never shares the fingerprint itself; it only says "the person unlocked".

const CRED_KEY = 'ksf_checkin_credential';

const toB64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// Asks the person to unlock with the device's own method. Throws a plain-language Error when they cannot or do not.
export async function confirmItIsYou(userId: string | number, name: string): Promise<'biometric'> {
  const cred = (navigator as any).credentials;
  const pk = (window as any).PublicKeyCredential;
  const ok = pk && cred && (await pk.isUserVerifyingPlatformAuthenticatorAvailable?.().catch(() => false));
  if (!ok) {
    throw new Error('This device has no fingerprint, face or PIN unlock that the browser can use. Set one up in your computer settings, or check in from your phone.');
  }
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  try {
    let stored: string | null = null;
    try { stored = localStorage.getItem(`${CRED_KEY}_${userId}`); } catch { /* none saved */ }
    if (stored) {
      await cred.get({
        publicKey: {
          challenge,
          allowCredentials: [{ type: 'public-key', id: fromB64(stored) }],
          userVerification: 'required',
          timeout: 60000,
        },
      });
    } else {
      const created = await cred.create({
        publicKey: {
          challenge,
          rp: { name: 'KSF' },
          user: { id: new TextEncoder().encode(`ksf-${userId}`), name: name || `user-${userId}`, displayName: name || `user-${userId}` },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
          authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
          timeout: 60000,
        },
      });
      try { localStorage.setItem(`${CRED_KEY}_${userId}`, toB64(created.rawId)); } catch { /* will ask to create again next time */ }
    }
  } catch {
    throw new Error('We could not confirm it is you, so nothing was recorded. Try again. If it keeps failing, ask your Admin.');
  }
  return 'biometric';
}
