// The password rule, the same one the server enforces (pkg/users/model CheckNewPassword):
// at least 8 characters, at most 72 bytes (the server locks passwords with bcrypt,
// which refuses more), not only spaces, not the same as the username. Checking
// here lets the person see the reason before anything is sent; the server still
// has the final say.

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_BYTES = 72;

// Size of the text in UTF-8 bytes (an emoji is 4, an accented letter 2).
function utf8Bytes(text: string): number {
  let bytes = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) as number;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

// Returns why the password is not acceptable, or null when it is fine.
export function passwordProblem(password: string, username?: string): string | null {
  if (password.trim() === '') return 'Password cannot be empty or only spaces.';
  if (Array.from(password).length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (utf8Bytes(password) > MAX_PASSWORD_BYTES) {
    return `Password is too long: use at most ${MAX_PASSWORD_BYTES} characters (symbols and emoji can count as more than one).`;
  }
  if (username && password.trim().toLowerCase() === username.trim().toLowerCase()) {
    return 'Password cannot be the same as the username.';
  }
  return null;
}
