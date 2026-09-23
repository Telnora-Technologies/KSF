// The details recorded about an outside person on the workforce: name, age and phone
// number (their branch and department are picked separately). Same rules as the
// server (pkg/workforce/model/person.go), so the Admin sees the reason before anything
// is sent; the server still has the final say.

export const MIN_AGE = 1;
export const MAX_AGE = 120;

export interface PersonInput {
  name: string;
  age: string; // typed text
  phone: string;
}

// The number's digits with a single leading "+", spaces/dashes/brackets dropped.
export function normalizePhone(raw: string): string {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/[^0-9]/g, '');
  return (trimmed.startsWith('+') ? '+' : '') + digits;
}

// Returns why the details cannot be saved, or null when they are fine.
export function personProblem(input: PersonInput): string | null {
  const name = input.name.trim().replace(/\s+/g, ' ');
  if (!name) return 'Name is required.';
  const nameLength = Array.from(name).length;
  if (nameLength < 2 || nameLength > 120) return 'Name must be 2 to 120 characters.';

  const ageText = input.age.trim();
  if (!/^[0-9]+$/.test(ageText)) return `Age must be a number from ${MIN_AGE} to ${MAX_AGE}.`;
  const age = parseInt(ageText, 10);
  if (age < MIN_AGE || age > MAX_AGE) return `Age must be a number from ${MIN_AGE} to ${MAX_AGE}.`;

  const rawPhone = input.phone.trim();
  const digits = normalizePhone(rawPhone).replace('+', '');
  if (digits.length < 7 || digits.length > 15) return 'Phone number must have 7 to 15 digits.';
  if (!/^\+?[0-9 ().-]+$/.test(rawPhone)) return 'Phone number can only contain digits, spaces, dashes and a leading +.';
  return null;
}

// The values to send: name tidied, age as a number, phone normalised.
export function personPayload(input: PersonInput): { name: string; age: number; phone_number: string } {
  return {
    name: input.name.trim().replace(/\s+/g, ' '),
    age: parseInt(input.age.trim(), 10),
    phone_number: normalizePhone(input.phone),
  };
}
