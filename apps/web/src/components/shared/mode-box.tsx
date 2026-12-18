import { loadApi } from "@/lib/server-api";
import type { HealthDto } from "@/lib/dto";

/** Always visible: tells the user what the data is and what the tool does not do. */
export async function ModeBox() {
  const h = await loadApi<HealthDto>("/health");
  if (!h.ok) return <div className="sunken" style={{ padding: 14, fontSize: 13 }} role="alert"><div className="eyebrow">API unavailable</div><p className="muted" style={{ marginTop: 6 }}>{h.message}</p></div>;
  const f = h.data;
  return (
    <div className="sunken" style={{ padding: 14, fontSize: 13 }} role="note">
      <div className="eyebrow">{f.mode === "demo" ? "Demo mode" : "PostgreSQL mode"}</div>
      <p style={{ marginTop: 6 }} className="muted">
        {f.mode === "demo" ? "Data lives in memory and resets when the server restarts. Static analysis only: no SQL is executed." : "Data is stored in the application database. Analysis is static; rehearsals " + (f.flags.rehearsalsEnabled ? "are enabled." : "are disabled.")}
      </p>
    </div>
  );
}
