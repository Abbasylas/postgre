"use client";
import { useState } from "react";
import { authPost } from "@/lib/auth-client";
import { GoogleButton } from "./google-button";

/**
 * Email + password against Better Auth (same-origin /api/auth/*; the session is an HttpOnly cookie the browser
 * never reads). Errors show Better Auth's own safe message ("Invalid email or password"), nothing else.
 */
export function AuthForm({ signupEnabled, googleEnabled = false, notice }: { signupEnabled: boolean; googleEnabled?: boolean; notice?: string | null }) {
  const [mode, setMode] = useState<"in" | "up" | "2fa">("in");
  const [backup, setBackup] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(notice ?? null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    const r =
      mode === "2fa"
        ? await authPost(backup ? "/two-factor/verify-backup-code" : "/two-factor/verify-totp", { code: String(f.get("code") ?? "").replace(/\s/g, "") })
        : await authPost<{ twoFactorRedirect?: boolean }>(mode === "in" ? "/sign-in/email" : "/sign-up/email", mode === "in" ? { email: f.get("email"), password: f.get("password") } : { name: f.get("name"), email: f.get("email"), password: f.get("password") });
    setPending(false);
    if (!r.ok) {
      setError(r.message);
      return;
    }
    if (mode === "in" && (r.data as { twoFactorRedirect?: boolean }).twoFactorRedirect) {
      setMode("2fa"); // the password was right; a second factor is still needed before any session exists
      return;
    }
    // Full navigation so every server component re-reads the new session cookie.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- the session cookie changed, so the router cache must be dropped
    window.location.assign("/dashboard");
  }

  return (
    <form onSubmit={submit} style={{ display: "grid", gap: 14 }} aria-label={mode === "in" ? "Sign in" : mode === "up" ? "Create account" : "Two-step verification"}>
      {mode === "2fa" ? (
        <>
          <div className="field">
            <label htmlFor="au-code">{backup ? "Backup code" : "6-digit code from your authenticator app"}</label>
            <input id="au-code" name="code" className="input mono" required autoFocus autoComplete="one-time-code" inputMode={backup ? "text" : "numeric"} maxLength={backup ? 32 : 7} pattern={backup ? undefined : "[0-9 ]{6,7}"} />
          </div>
          {error && <p className="err" role="alert">{error}</p>}
          <button type="submit" className="pbtn noarrow" disabled={pending}>{pending ? "Checking…" : "Verify"}</button>
          <p className="muted" style={{ fontSize: 14, display: "flex", gap: 16, flexWrap: "wrap" }}>
            <button type="button" className="linkbtn" onClick={() => { setBackup(!backup); setError(null); }}>{backup ? "Use my authenticator app" : "Use a backup code"}</button>
            <button type="button" className="linkbtn" onClick={() => { setMode("in"); setBackup(false); setError(null); }}>Start over</button>
          </p>
        </>
      ) : (
      <>
      {googleEnabled && (
        <>
          <GoogleButton label={mode === "up" ? "Sign up with Google" : "Continue with Google"} />
          <div className="orrule" role="separator" aria-label="or"><span>or use email</span></div>
        </>
      )}
      {mode === "up" && <div className="field"><label htmlFor="au-name">Name</label><input id="au-name" name="name" className="input" required maxLength={80} autoComplete="name" /></div>}
      <div className="field"><label htmlFor="au-email">Email</label><input id="au-email" name="email" type="email" className="input" required maxLength={254} autoComplete="email" autoFocus /></div>
      <div className="field">
        <label htmlFor="au-pw">Password</label>
        <input id="au-pw" name="password" type="password" className="input" required minLength={mode === "up" ? 10 : 1} maxLength={128} autoComplete={mode === "in" ? "current-password" : "new-password"} aria-describedby={mode === "up" ? "au-pw-hint" : undefined} />
        {mode === "up" && <span id="au-pw-hint" className="faint" style={{ fontSize: 13 }}>At least 10 characters.</span>}
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      <button type="submit" className="pbtn noarrow" disabled={pending}>{pending ? "Please wait…" : mode === "in" ? "Sign in" : "Create account"}</button>
      {signupEnabled ? (
        <p className="muted" style={{ fontSize: 14 }}>
          {mode === "in" ? "New here? " : "Already have an account? "}
          <button type="button" className="linkbtn" onClick={() => { setMode(mode === "in" ? "up" : "in"); setError(null); }}>{mode === "in" ? "Create an account" : "Sign in"}</button>
        </p>
      ) : (
        <p className="muted" style={{ fontSize: 14 }}>Registration is closed on this server.</p>
      )}
      </>
      )}
    </form>
  );
}
