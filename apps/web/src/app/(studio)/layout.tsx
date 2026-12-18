import Link from "next/link";
import { Logo, Icon } from "@/components/shared/icons";
import { ModeBox } from "@/components/shared/mode-box";
import { NavLink } from "@/components/shared/nav-link";
import { ThemeToggle } from "@/components/shared/theme-toggle";

export default function StudioLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="studio-shell" data-density="studio">
      <style>{`
        .studio-shell{display:grid;grid-template-columns:256px minmax(0,1fr);min-height:100vh}
        .studio-side{background:var(--surface);border-right:1px solid var(--line);padding:20px 16px;display:flex;flex-direction:column;gap:20px;position:sticky;top:0;height:100vh}
        .studio-main{padding:20px clamp(16px,3vw,40px) 64px;max-width:1240px;width:100%;margin:0 auto}
        .studio-main>div>*,.studio-main>div>*>*{min-width:0}
        .studio-top{display:flex;justify-content:space-between;align-items:center;margin-bottom:28px}
        @media (max-width:900px){.studio-shell{grid-template-columns:minmax(0,1fr)}.studio-side{position:static;height:auto;flex-direction:row;flex-wrap:wrap;align-items:center;border-right:0;border-bottom:1px solid var(--line)}.studio-side .mode{display:none}}
        @media (max-width:700px){.studio-side nav{overflow-x:auto;flex-wrap:nowrap!important}}
      `}</style>
      <aside className="studio-side" aria-label="Primary">
        <Link href="/" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none", fontWeight: 700, letterSpacing: "-0.02em" }}>
          <Logo /> Rehearsal Studio
        </Link>
        <nav style={{ display: "flex", flexDirection: "column", gap: 4 }} aria-label="Sections">
          <NavLink href="/dashboard" icon={<Icon.Dashboard />}>Dashboard</NavLink>
          <NavLink href="/projects" icon={<Icon.Folder />}>Projects</NavLink>
          <NavLink href="/settings" icon={<Icon.Gear />}>Settings</NavLink>
        </nav>
        <div className="mode" style={{ marginTop: "auto" }}><ModeBox /></div>
      </aside>
      <div>
        <main id="main" className="studio-main">
          <div className="studio-top"><span className="eyebrow">Migration Rehearsal Studio</span><ThemeToggle /></div>
          {children}
        </main>
      </div>
    </div>
  );
}
