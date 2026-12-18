import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { Logo } from "@/components/shared/icons";
import type { MeDto } from "@/lib/dto";
import { loadApi } from "@/lib/server-api";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in · Migration Rehearsal Studio" };

export default async function LoginPage() {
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
        {me.ok ? <AuthForm signupEnabled={me.data.signupEnabled} /> : <p className="err" role="alert">{me.message}</p>}
      </main>
    </div>
  );
}
