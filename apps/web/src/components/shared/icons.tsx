import type { ReactNode } from "react";

const P = ({ children, size = 18 }: { children: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export const Icon = {
  Arrow: () => <P><path d="M5 12h14M13 6l6 6-6 6" /></P>,
  Dashboard: () => <P><rect x="3" y="3" width="7" height="9" rx="2" /><rect x="14" y="3" width="7" height="5" rx="2" /><rect x="14" y="12" width="7" height="9" rx="2" /><rect x="3" y="16" width="7" height="5" rx="2" /></P>,
  Folder: () => <P><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></P>,
  Gear: () => <P><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" /></P>,
  Sun: () => <P><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" /></P>,
  Moon: () => <P><path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z" /></P>,
  Plus: () => <P><path d="M12 5v14M5 12h14" /></P>,
  Check: () => <P><path d="M5 12.5l4.5 4.5L19 7.5" /></P>,
  X: () => <P><path d="M6 6l12 12M18 6 6 18" /></P>,
  Play: () => <P><path d="M7 4l13 8-13 8z" /></P>,
  Download: () => <P><path d="M12 3v12M7 10l5 5 5-5M4 20h16" /></P>,
  Search: () => <P><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></P>,
  Lock: () => <P><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></P>,
  Warn: () => <P><path d="M12 3 2 20h20z" /><path d="M12 10v4M12 17.5v.01" /></P>,
  Menu: () => <P><path d="M4 7h16M4 12h16M4 17h16" /></P>,
};

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true">
      <rect x="2" y="2" width="11" height="11" rx="3.5" fill="currentColor" />
      <rect x="15" y="2" width="11" height="11" rx="3.5" fill="currentColor" />
      <rect x="2" y="15" width="11" height="11" rx="3.5" fill="currentColor" />
      <rect x="15.75" y="15.75" width="9.5" height="9.5" rx="2.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
