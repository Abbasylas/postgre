import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { Logo } from "@/components/shared/icons";
import type { MeDto } from "@/lib/dto";
import { loadApi } from "@/lib/server-api";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in · Migration Rehearsal Studio" };

/** Better Auth redirects back with ?error=<code>. Only known codes are shown, never the raw value. */
const OAUTH_ERRORS: Record<string, string> = {
  "account_not_linked": "An account with this email already exists. Sign in with your password, then connect Google in Settings.",
  "signup_disabled": "Registration is closed on this server.",
  "access_denied": "Google sign-in was cancelled.",
  "email_not_found": "Google did not share an email address, so we cannot sign you in.",
  "email_not_verified": "Your Google email address is not verified.",
};
const OAUTH_FALLBACK = "Google sign-in did not complete. Try again, or use your email and password.";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const notice = error ? (OAUTH_ERRORS[error.toLowerCase()] ?? OAUTH_FALLBACK) : null;
  const me = await loadApi<MeDto>("/me", { soft: true });
  // Demo mode has no accounts, and a signed-in visitor has nothing to do here.
  if (me.ok && (!me.data.authEnabled || me.data.user)) redirect("/dashboard");
  return (
    <div data-density="studio" style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
      <main id="main" className="card" style={{ width: "min(420px,100%)", display: "grid", gap: 20, padding: 28 }}>
        <Link href="/" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none", fontWeight: 700 }}><Logo /> Rehearsal Studio</Link>
        <div>
          <h1 className="h2">Sign in</h1>
          <p className="muted" style={{ marginTop: 6, fontSize: 14 }}>Your projects, schemas and migrations are private to your account.</p>
        </div>
        {me.ok ? <AuthForm signupEnabled={me.data.signupEnabled} googleEnabled={me.data.googleEnabled} notice={notice} /> : <p className="err" role="alert">{me.message}</p>}
      </main>
    </div>
  );
}
