"use client";
import { useState } from "react";

export function SignOutButton() {
  const [pending, setPending] = useState(false);
  async function out() {
    setPending(true);
    await fetch("/api/auth/sign-out", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => undefined);
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full navigation on purpose: the session cookie changed, so the router cache must be dropped
    window.location.assign("/login");
  }
  return <button type="button" className="sbtn" onClick={out} disabled={pending}>{pending ? "Signing out…" : "Sign out"}</button>;
}
