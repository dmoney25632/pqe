/** Re-mounts on every navigation, giving each route a soft CSS fade-in (no JS needed, so it never blocks paint). */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="route-fade flex flex-1 flex-col">{children}</div>;
}
