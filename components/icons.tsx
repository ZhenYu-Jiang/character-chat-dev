"use client";

// Role avatar: colored circle with initial letter
export function RoleAvatar({ color, name, size = 32 }: { color: string; name: string; size?: number }) {
  const letter = (name[0] || "?").toUpperCase();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <rect width="32" height="32" rx="16" fill={color} fillOpacity="0.15" />
      <rect x="1" y="1" width="30" height="30" rx="15" stroke={color} strokeWidth="1.5" />
      <text
        x="16"
        y="16"
        textAnchor="middle"
        dominantBaseline="central"
        fill={color}
        fontSize="14"
        fontWeight="600"
        fontFamily="system-ui"
      >
        {letter}
      </text>
    </svg>
  );
}

// World cover icon
export function WorldCoverIcon({ iconId, size = 28, color = "#6b7280" }: { iconId: string; size?: number; color?: string }) {
  const p = { width: size, height: size, viewBox: "0 0 24 24", fill: "none" as const, stroke: color, strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

  switch (iconId) {
    case "globe":
      return <svg {...p}><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>;
    case "castle":
      return <svg {...p}><path d="M3 21V7l4-4 4 4V21"/><path d="M13 21V9l4-4 4 4v12"/><path d="M7 11h2"/><path d="M7 15h2"/><path d="M15 13h2"/><path d="M15 17h2"/><path d="M3 21h18"/></svg>;
    case "rocket":
      return <svg {...p}><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/></svg>;
    case "flower":
      return <svg {...p}><path d="M12 7.5a4.5 4.5 0 1 1 4.5 4.5M12 7.5A4.5 4.5 0 1 0 7.5 12M12 7.5V9m-4.5 3a4.5 4.5 0 1 0 4.5 4.5M7.5 12H9m7.5 0a4.5 4.5 0 1 1-4.5 4.5m4.5-4.5H15m-3 4.5V15"/><circle cx="12" cy="12" r="3"/></svg>;
    case "sword":
      return <svg {...p}><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="m16 8 5 5"/><path d="m15.5 12.5 2 2"/></svg>;
    case "crystal":
      return <svg {...p}><path d="M6 3h12l4 6-10 13L2 9Z"/><path d="M11 3 8 9l4 13 4-13-3-6"/><path d="M2 9h20"/></svg>;
    case "wave":
      return <svg {...p}><path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/></svg>;
    case "mountain":
      return <svg {...p}><path d="m8 3 4 8 5-5 5 15H2L8 3z"/></svg>;
    case "moon":
      return <svg {...p}><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>;
    case "mask":
      return <svg {...p}><path d="M2 10s2-4 5-4 5 4 5 4-2 4-5 4-5-4-5-4Z"/><path d="M22 10s-2-4-5-4-5 4-5 4 2 4 5 4 5-4 5-4Z"/><circle cx="7" cy="10" r="1"/><circle cx="17" cy="10" r="1"/><path d="M12 14v4"/></svg>;
    case "book":
      return <svg {...p}><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>;
    case "palette":
      return <svg {...p}><circle cx="13.5" cy="6.5" r=".5" fill={color}/><circle cx="17.5" cy="10.5" r=".5" fill={color}/><circle cx="8.5" cy="7.5" r=".5" fill={color}/><circle cx="6.5" cy="12.5" r=".5" fill={color}/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.555C21.965 6.012 17.461 2 12 2z"/></svg>;
    case "robot":
      return <svg {...p}><rect width="18" height="10" x="3" y="11" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><line x1="8" x2="8" y1="15" y2="15"/><line x1="16" x2="16" y1="15" y2="15"/></svg>;
    default:
      return <svg {...p}><circle cx="12" cy="12" r="10"/></svg>;
  }
}

// Generic user avatar fallback
export function UserAvatarSvg({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <rect width="32" height="32" rx="16" fill="#3b82f6" fillOpacity="0.15" />
      <rect x="1" y="1" width="30" height="30" rx="15" stroke="#3b82f6" strokeWidth="1.5" />
      <path d="M16 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" fill="#3b82f6" fillOpacity="0.3" stroke="#3b82f6" strokeWidth="1.5" />
      <path d="M10 25c0-3.3 2.7-6 6-6s6 2.7 6 6" fill="#3b82f6" fillOpacity="0.3" stroke="#3b82f6" strokeWidth="1.5" />
    </svg>
  );
}
