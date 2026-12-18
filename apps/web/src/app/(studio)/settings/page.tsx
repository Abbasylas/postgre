import type { Metadata } from "next";
import { ErrorNotice } from "@/components/shared/ui";
import { AccountSecurity } from "@/components/auth/account-security";
import type { HealthDto, MeDto } from "@/lib/dto";
import { loadApi } from "@/lib/server-api";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function Settings() {
  const h = await loadApi<HealthDto>("/health", { soft: true });
  if (!h.ok) return <ErrorNotice title="The API is not reachable" message={h.message} code={h.code} />;
  const d = h.data;
  const me = await loadApi<MeDto>("/me", { soft: true });
  const account = me.ok && me.data.authEnabled ? me.data.user : null;
  const rows: [string, string][] = [
    ["Mode", d.mode], ["Database", d.database], ["Database rehearsals", d.flags.rehearsalsEnabled ? "enabled" : "disabled"],
    ["Schema introspection", d.flags.introspectionEnabled ? "enabled" : "disabled"], ["Authentication", d.flags.authEnabled ? "enabled" : "disabled (single demo actor)"],
    ["Max SQL size", `${d.limits.maxSqlBytes.toLocaleString()} bytes`], ["Max statements", String(d.limits.maxStatements)],
  ];
  return (
    <div style={{ display: "grid", gap: 24, maxWidth: 720 }}>
      <header><h1 className="h2">Settings</h1><p className="muted">Server configuration is read-only: it comes from environment variables, never from the browser.</p></header>
      <section className="card" aria-labelledby="rt"><h2 id="rt" className="h3" style={{ fontSize: 17 }}>Runtime</h2>
        <dl style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "8px 24px", marginTop: 10 }}>{rows.map(([k, v]) => <div key={k} style={{ display: "contents" }}><dt className="muted">{k}</dt><dd className="mono">{v}</dd></div>)}</dl>
        {d.demoNotice && <p className="hint" style={{ marginTop: 12 }}>{d.demoNotice}</p>}
      </section>
      {account && <AccountSecurity email={account.email} twoFactorEnabled={account.twoFactorEnabled} hasPassword={account.hasPassword} providers={account.providers} googleEnabled={me.ok && me.data.googleEnabled} />}
    </div>
  );
}
