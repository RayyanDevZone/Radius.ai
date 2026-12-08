// Creates the platform super admin's login (see src/lib/admin/super-admin.ts).
// Run once per database. Safe to re-run: an existing account is left alone.
//
//   SUPERADMIN_PASSWORD='…' npm run admin:create
//
// The email is the first entry of SUPERADMIN_EMAILS (in .env.local). The
// password is only read from the environment for this run; it is never
// written to a file. The account is created through the real Neon Auth API,
// so the password is hashed like every other user's. The account belongs to
// no business; signing in with it opens /admin.

const AUTH_URL = process.env.NEON_AUTH_BASE_URL?.replace(/\/$/, "");
const EMAIL = (process.env.SUPERADMIN_EMAILS ?? "").split(",")[0]?.trim().toLowerCase();
const PASSWORD = process.env.SUPERADMIN_PASSWORD ?? "";
const NAME = process.env.SUPERADMIN_NAME ?? "Super Admin";
// Localhost origins are trusted by Neon Auth by default.
const ORIGIN = process.env.SEED_ORIGIN ?? "http://localhost:3000";

if (!AUTH_URL) fail("NEON_AUTH_BASE_URL must be set (run with --env-file=.env.local).");
if (!EMAIL) fail("Set SUPERADMIN_EMAILS in .env.local first.");
if (PASSWORD.length < 8) fail("Pass the password as SUPERADMIN_PASSWORD (at least 8 characters).");

const res = await fetch(`${AUTH_URL}/sign-up/email`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Origin: ORIGIN },
  body: JSON.stringify({ name: NAME, email: EMAIL, password: PASSWORD }),
});
const json = await res.json().catch(() => null);

if (res.ok) {
  console.log(`✓ Super admin account created: ${EMAIL}`);
} else if (String(json?.code ?? "").startsWith("USER_ALREADY_EXISTS")) {
  console.log(`• ${EMAIL} already has an account. Nothing changed.`);
  console.log("  Make sure it is YOUR account: anyone signed in with this email can open /admin.");
} else {
  fail(`Sign-up failed: ${res.status} ${JSON.stringify(json)}`);
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
