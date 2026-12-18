"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export function NavLink({ href, icon, children, match }: { href: string; icon: ReactNode; children: ReactNode; match?: string }) {
  const path = usePathname();
  const active = path === href || path.startsWith((match ?? href) + "/");
  return (
    <Link href={href} className="nav-item" aria-current={active ? "page" : undefined}>
      <span className="badge">{icon}</span>
      {children}
    </Link>
  );
}
