/** Inline SVG icons: render identically on iOS and Android (unicode ▶/★ turn into emoji on iOS). */
const P: Record<string, React.ReactNode> = {
  play: <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" fill="currentColor" />,
  pause: <g fill="currentColor"><rect x="6" y="5" width="4.5" height="14" rx="1.2" /><rect x="13.5" y="5" width="4.5" height="14" rx="1.2" /></g>,
  heart: <path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.9 3.6 4.5 7 4.5c2 0 3.4 1.1 5 3 1.6-1.9 3-3 5-3 3.4 0 5.6 3.4 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />,
  heartFill: <path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.9 3.6 4.5 7 4.5c2 0 3.4 1.1 5 3 1.6-1.9 3-3 5-3 3.4 0 5.6 3.4 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2Z" fill="currentColor" />,
  star: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />,
  starFill: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z" fill="currentColor" />,
  close: <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />,
  list: <path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />,
  swipe: <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><rect x="7" y="3" width="10" height="15" rx="2.5" transform="rotate(-10 12 10.5)" /><path d="M3 21h18" strokeLinecap="round" /></g>,
  plans: <path d="M4 5h3v3H4zM4 11h3v3H4zM4 17h3v3H4zM10 6.5h10M10 12.5h10M10 18.5h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />,
  group: <g fill="none" stroke="currentColor" strokeWidth="2"><circle cx="9" cy="8" r="3.2" /><circle cx="17" cy="9" r="2.5" /><path d="M3 19c.6-3.2 3-5 6-5s5.4 1.8 6 5M15 14.5c2.6-.3 5 1.2 5.6 4.5" strokeLinecap="round" /></g>,
  download: <path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19.5h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />,
  gear: <g fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="3.2" /><path d="M12 2.8v2.6M12 18.6v2.6M21.2 12h-2.6M5.4 12H2.8M18.5 5.5l-1.8 1.8M7.3 16.7l-1.8 1.8M18.5 18.5l-1.8-1.8M7.3 7.3 5.5 5.5" strokeLinecap="round" /></g>,
  sound: <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /></g>,
  mute: <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" /><path d="m16 9.5 5 5m0-5-5 5" /></g>,
  next: <g fill="currentColor"><path d="M5 6.2v11.6a1 1 0 0 0 1.5.86l9-5.8a1 1 0 0 0 0-1.72l-9-5.8A1 1 0 0 0 5 6.2Z" /><rect x="16.5" y="5" width="2.8" height="14" rx="1" /></g>,
  prev: <g fill="currentColor"><path d="M19 6.2v11.6a1 1 0 0 1-1.5.86l-9-5.8a1 1 0 0 1 0-1.72l9-5.8A1 1 0 0 1 19 6.2Z" /><rect x="4.7" y="5" width="2.8" height="14" rx="1" /></g>,
  playlist: <g fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 6h11M4 11h11M4 16h6" /><path d="M15 14.5v5l4.5-2.5-4.5-2.5Z" fill="currentColor" stroke="none" /></g>,
  spinner: <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="2.5" strokeDasharray="38 60" strokeLinecap="round"><animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="0.8s" repeatCount="indefinite" /></circle>,
};
export type IconName = keyof typeof P;
export function Icon({ name, size = 22, className = "" }: { name: string; size?: number; className?: string }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} className={`inline-block shrink-0 ${className}`} aria-hidden="true">{P[name]}</svg>;
}
