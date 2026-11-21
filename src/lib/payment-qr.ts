// Payment QR rules. Shared by the Profile upload form (client) and the server
// action. The server always re-validates.
//
// The browser resizes the picked image (longest side PAYMENT_QR_MAX_SIDE px)
// and sends it as a data: URL, which is stored as-is in
// organization_profile.payment_qr. Keeps the request well under the 1MB
// Server Action body limit.

export const PAYMENT_QR_MAX_SIDE = 640;
/** Largest data: URL we accept, in characters (~450KB of image). */
export const PAYMENT_QR_MAX_LENGTH = 600_000;
/** Largest file the picker accepts before resizing. */
export const PAYMENT_QR_MAX_FILE_BYTES = 10 * 1024 * 1024;

const DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export function isValidPaymentQr(value: unknown): value is string {
  return typeof value === "string" && value.length <= PAYMENT_QR_MAX_LENGTH && DATA_URL.test(value);
}
