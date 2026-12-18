"use client";
import QRCode from "qrcode";
import { useState } from "react";
import { authPost } from "@/lib/auth-client";
import { GoogleButton } from "./google-button";

const PHRASE = "delete my account";

/** Two-step verification (authenticator app + backup codes) and permanent account deletion. */
export function AccountSecurity({ email, twoFactorEnabled, hasPassword, providers, googleEnabled }: { email: string | null; twoFactorEnabled: boolean; hasPassword: boolean; providers: string[]; googleEnabled: boolean }) {
  const hasGoogle = providers.includes("google");
  return (
    <>
      {(googleEnabled || hasGoogle) && (
        <section className="card" aria-labelledby="sec-link" style={{ display: "grid", gap: 14 }}>
          <h2 id="sec-link" className="h3" style={{ fontSize: 17 }}>Sign-in methods</h2>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 6 }}>
            <li>Email and password: <strong>{hasPassword ? "set" : "not set"}</strong></li>
            <li>Google: <strong>{hasGoogle ? "connected" : "not connected"}</strong></li>
          </ul>
          {!hasGoogle && googleEnabled && (
            <>
              <p className="muted">Connect the Google account that uses {email ? <strong>{email}</strong> : "the same email"}, so either method signs you in to this account.</p>
              <div style={{ maxWidth: 280 }}><GoogleButton mode="link" label="Connect Google" /></div>
            </>
          )}
          {hasGoogle && <UnlinkGoogle canUnlink={hasPassword} />}
        </section>
      )}
      {hasPassword && (
        <section className="card" aria-labelledby="sec-2fa" style={{ display: "grid", gap: 14 }}>
          <h2 id="sec-2fa" className="h3" style={{ fontSize: 17 }}>Two-step verification</h2>
          <TwoFactor enabled={twoFactorEnabled} />
          <p className="faint" style={{ fontSize: 13 }}>Applies to email and password sign-in. Signing in with Google uses your Google account&apos;s own verification.</p>
        </section>
      )}
      <section className="card" aria-labelledby="sec-del" style={{ display: "grid", gap: 14 }}>
        <h2 id="sec-del" className="h3" style={{ fontSize: 17 }}>Delete account</h2>
        <DeleteAccount email={email} hasPassword={hasPassword} />
      </section>
    </>
  );
}

function reload() {
  // The session changes when 2FA is switched on or off, so reload everything rather than patch the router cache.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full navigation on purpose
  window.location.assign("/settings");
}

type Step = { kind: "idle" } | { kind: "password"; action: "enable" | "disable" } | { kind: "scan"; uri: string; qr: string; secret: string; codes: string[] } | { kind: "codes"; codes: string[] };

function TwoFactor({ enabled }: { enabled: boolean }) {
  const [step, setStep] = useState<Step>({ kind: "idle" });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submitPassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step.kind !== "password") return;
    const password = String(new FormData(e.currentTarget).get("password") ?? "");
    setPending(true);
    setError(null);
    if (step.action === "disable") {
      const r = await authPost("/two-factor/disable", { password });
      setPending(false);
      if (r.ok) reload();
      else setError(r.message);
      return;
    }
    const r = await authPost<{ totpURI: string; backupCodes: string[] }>("/two-factor/enable", { password });
    if (!r.ok) {
      setPending(false);
      setError(r.message);
      return;
    }
    const qr = await QRCode.toDataURL(r.data.totpURI, { margin: 1, width: 192 });
    const secret = new URL(r.data.totpURI).searchParams.get("secret") ?? "";
    setPending(false);
    setStep({ kind: "scan", uri: r.data.totpURI, qr, secret, codes: r.data.backupCodes });
  }

  async function submitCode(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step.kind !== "scan") return;
    setPending(true);
    setError(null);
    const r = await authPost("/two-factor/verify-totp", { code: String(new FormData(e.currentTarget).get("code") ?? "").replace(/\s/g, "") });
    setPending(false);
    if (r.ok) setStep({ kind: "codes", codes: step.codes });
    else setError(r.message);
  }

  if (step.kind === "codes") {
    return (
      <div style={{ display: "grid", gap: 12 }}>
        <p role="status"><strong>Two-step verification is on.</strong> Save these backup codes somewhere safe. Each works once if you lose your authenticator, and they are not shown again.</p>
        <ul className="mono sunken" aria-label="Backup codes" style={{ listStyle: "none", margin: 0, padding: 14, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(140px,100%),1fr))", gap: 6 }}>{step.codes.map((c) => <li key={c}>{c}</li>)}</ul>
        <div><button type="button" className="pbtn noarrow" onClick={reload}>I have saved them</button></div>
      </div>
    );
  }
  if (step.kind === "scan") {
    return (
      <form onSubmit={submitCode} style={{ display: "grid", gap: 14 }} aria-label="Confirm authenticator">
        <p>Scan this with an authenticator app (1Password, Authy, Google Authenticator…), then enter the 6-digit code it shows.</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- a data: URL generated in the browser; next/image cannot optimise it */}
        <img src={step.qr} alt="QR code for your authenticator app" width={192} height={192} style={{ background: "#fff", padding: 8, borderRadius: 12 }} />
        <p className="hint">Cannot scan? Enter this key manually: <span className="mono" style={{ overflowWrap: "anywhere" }}>{step.secret}</span></p>
        <div className="field"><label htmlFor="tf-code">6-digit code</label><input id="tf-code" name="code" className="input mono" required autoFocus autoComplete="one-time-code" inputMode="numeric" pattern="[0-9 ]{6,7}" maxLength={7} /></div>
        {error && <p className="err" role="alert">{error}</p>}
        <div style={{ display: "flex", gap: 10 }}>
          <button type="submit" className="pbtn noarrow" disabled={pending}>{pending ? "Checking…" : "Turn on"}</button>
          <button type="button" className="sbtn" onClick={() => { setStep({ kind: "idle" }); setError(null); }}>Cancel</button>
        </div>
      </form>
    );
  }
  if (step.kind === "password") {
    return (
      <form onSubmit={submitPassword} style={{ display: "grid", gap: 14 }} aria-label={step.action === "enable" ? "Set up two-step verification" : "Turn off two-step verification"}>
        <div className="field"><label htmlFor="tf-pw">Confirm your password</label><input id="tf-pw" name="password" type="password" className="input" required autoFocus autoComplete="current-password" maxLength={128} /></div>
        {error && <p className="err" role="alert">{error}</p>}
        <div style={{ display: "flex", gap: 10 }}>
          <button type="submit" className={step.action === "disable" ? "sbtn danger" : "pbtn noarrow"} disabled={pending}>{pending ? "Please wait…" : step.action === "enable" ? "Continue" : "Turn off"}</button>
          <button type="button" className="sbtn" onClick={() => { setStep({ kind: "idle" }); setError(null); }}>Cancel</button>
        </div>
      </form>
    );
  }
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <p className="muted">{enabled ? "On. Signing in asks for a code from your authenticator app." : "Off. Add a second step so a stolen password is not enough to open your projects."}</p>
      <div><button type="button" className={enabled ? "sbtn danger" : "pbtn noarrow"} onClick={() => setStep({ kind: "password", action: enabled ? "disable" : "enable" })}>{enabled ? "Turn off" : "Set up"}</button></div>
    </div>
  );
}

function UnlinkGoogle({ canUnlink }: { canUnlink: boolean }) {
  const [error, setError] = useState<string | null>(null);
  if (!canUnlink) return <p className="muted">Google is your only sign-in method, so it cannot be disconnected.</p>;
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div>
        <button type="button" className="sbtn" onClick={async () => {
          const r = await authPost("/unlink-account", { providerId: "google" });
          if (r.ok) reload();
          else setError(r.message);
        }}>Disconnect Google</button>
      </div>
      {error && <p className="err" role="alert">{error}</p>}
    </div>
  );
}

function DeleteAccount({ email, hasPassword }: { email: string | null; hasPassword: boolean }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/me", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...(hasPassword ? { password: f.get("password") } : {}), confirm: f.get("confirm") }) });
      if (res.ok) {
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- the session is gone; full navigation
        window.location.assign("/login");
        return;
      }
      const j = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      setError(j?.error?.message ?? "The account could not be deleted.");
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  if (!open) {
    return (
      <div style={{ display: "grid", gap: 12 }}>
        <p className="muted">Permanently deletes {email ? <strong>{email}</strong> : "your account"} together with every project, schema, migration, analysis and rehearsal result you own. This cannot be undone.</p>
        <div><button type="button" className="sbtn danger" onClick={() => setOpen(true)}>Delete my account…</button></div>
      </div>
    );
  }
  return (
    <form onSubmit={submit} style={{ display: "grid", gap: 14 }} aria-label="Delete account">
      <p className="muted">This permanently deletes your account and all of your data.</p>
      {hasPassword ? (
        <div className="field"><label htmlFor="del-pw">Password</label><input id="del-pw" name="password" type="password" className="input" required autoComplete="current-password" maxLength={128} /></div>
      ) : (
        <p className="muted">You sign in with Google, so there is no password. If you signed in more than 5 minutes ago you will be asked to sign in again first.</p>
      )}
      <div className="field"><label htmlFor="del-confirm">Type <span className="mono">{PHRASE}</span> to confirm</label><input id="del-confirm" name="confirm" className="input mono" required autoComplete="off" pattern={PHRASE} title={`Type exactly: ${PHRASE}`} /></div>
      {error && <p className="err" role="alert">{error}</p>}
      <div style={{ display: "flex", gap: 10 }}>
        <button type="submit" className="sbtn danger" disabled={pending}>{pending ? "Deleting…" : "Delete everything"}</button>
        <button type="button" className="sbtn" onClick={() => { setOpen(false); setError(null); }}>Cancel</button>
      </div>
    </form>
  );
}
