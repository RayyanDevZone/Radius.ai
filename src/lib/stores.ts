// Store input rules. Shared by the Add store form (client) and the server
// action. The server always re-validates.

export type StoreInput = { name: string; address: string; firmNumber: string | null };
export type StoreField = keyof StoreInput;

export const STORE_LIMITS = {
  name: { min: 2, max: 80 },
  address: { min: 5, max: 300 },
  firmNumber: { min: 3, max: 30 },
} as const;

/** Letters and digits, with optional "/", "-" or "." separators (GSTIN, shop licence, etc.). */
const FIRM_NUMBER_RE = /^[A-Z0-9](?:[A-Z0-9/.-]*[A-Z0-9])?$/;

const tidy = (v: unknown) => String(v ?? "").trim().replace(/\s+/g, " ");

export function normalizeStoreInput(raw: Partial<Record<StoreField, unknown>>): StoreInput {
  // Firm numbers are stored without spaces, upper-cased.
  const firmNumber = tidy(raw.firmNumber).replace(/\s+/g, "").toUpperCase();
  return { name: tidy(raw.name), address: tidy(raw.address), firmNumber: firmNumber || null };
}

const inRange = (s: string, { min, max }: { min: number; max: number }) => s.length >= min && s.length <= max;

/** Returns the first invalid field, or null when the input is valid. */
export function validateStoreInput(input: StoreInput): StoreField | null {
  if (!inRange(input.name, STORE_LIMITS.name)) return "name";
  if (!inRange(input.address, STORE_LIMITS.address)) return "address";
  if (input.firmNumber !== null && (!inRange(input.firmNumber, STORE_LIMITS.firmNumber) || !FIRM_NUMBER_RE.test(input.firmNumber))) {
    return "firmNumber";
  }
  return null;
}
