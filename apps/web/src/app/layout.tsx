import type { Metadata } from "next";
import { cookies } from "next/headers";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Migration Rehearsal Studio", template: "%s · Migration Rehearsal Studio" },
  description: "Analyse, visualise and validate PostgreSQL schema migrations before they reach production. Static analysis; no SQL is executed in demo mode.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The theme lives in a cookie (set by the toggle) so the server can render the right palette with no inline script.
  const theme = (await cookies()).get("theme")?.value;
  return (
    <html lang="en" data-theme={theme === "dark" || theme === "light" ? theme : undefined} className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <a href="#main" className="skip-link">Skip to content</a>
        {children}
      </body>
    </html>
  );
}
