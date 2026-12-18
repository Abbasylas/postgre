"use client";
import { useState } from "react";

/**
 * Email + password against Better Auth (same-origin /api/auth/*; the session is an HttpOnly cookie the browser
 * never reads). Errors show Better Auth's own safe message ("Invalid email or password"), nothing else.
 */
export function AuthForm({ signupEnabled }: { signupEnabled: boolean }) {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    try {
      const res = await fetch(mode === "in" ? "/api/auth/sign-in/email" : "/api/auth/sign-up/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "in" ? { email: f.get("email"), password: f.get("password") } : { name: f.get("name"), email: f.get("email"), password: f.get("password") }),
      });
      if (res.ok) {
        // Full navigation so every server component re-reads the new session cookie.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full navigation on purpose: the session cookie changed, so the router cache must be dropped
        window.location.assign("/dashboard");
        return;
      }
      const body = (await res.json().catch(() => null)) as { message?: string; error?: { message?: string } } | null;
      setError(body?.message ?? body?.error?.message ?? (res.status === 429 ? "Too many attempts. Wait a minute and try again." : "That did not work. Check your details and try again."));
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ display: "grid", gap: 14 }} aria-label={mode === "in" ? "Sign in" : "Create account"}>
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
    </form>
  );
}
