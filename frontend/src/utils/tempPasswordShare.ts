// The message an Admin sends a person with their temporary password (from the Share button:
// WhatsApp, SMS, email or any app they choose). It contains the password and how to use
// it, and nothing else about anyone.

export interface TempPasswordInfo {
  firstName?: string;
  userName?: string;
  password: string;
}

export function tempPasswordMessage({ firstName, userName, password }: TempPasswordInfo): string {
  const name = (firstName || '').trim();
  const user = (userName || '').trim();
  return (
    `Hello${name ? ` ${name}` : ''}, your temporary KSF Security password is: ${password}\n` +
    `Sign in with your username${user ? ` (${user})` : ''}, then choose your own password.`
  );
}
