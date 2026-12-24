interface GenieEmblemProps {
  className?: string;
}

/**
 * Bespoke Twiggy Genie brass-lamp emblem rendered as crisp inline SVG
 * so headers, hero panels, and chat avatars load with zero external requests or 404s.
 */
export function GenieEmblem({ className = "h-5 w-5" }: GenieEmblemProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="tg-lamp-gold" x1="12" y1="22" x2="52" y2="52" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFD27A" />
          <stop offset="0.5" stopColor="#FFB23F" />
          <stop offset="1" stopColor="#FF5A1F" />
        </linearGradient>
        <linearGradient id="tg-flame" x1="32" y1="6" x2="32" y2="28" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFF4E6" />
          <stop offset="0.45" stopColor="#FFB23F" />
          <stop offset="1" stopColor="#FF5A1F" />
        </linearGradient>
      </defs>
      {/* Rising genie wisp / spark */}
      <path
        d="M32 7C33.8 12.6 38.4 14.9 43 16C38.4 17.2 33.8 19.5 32 25C30.2 19.5 25.6 17.2 21 16C25.6 14.9 30.2 12.6 32 7Z"
        fill="url(#tg-flame)"
      />
      <circle cx="46" cy="11" r="2.2" fill="#FFB23F" />
      <circle cx="19" cy="12" r="1.6" fill="#FFF4E6" fillOpacity="0.85" />
      {/* Lamp lid */}
      <ellipse cx="30" cy="30" rx="6" ry="2.6" fill="#FFD27A" />
      <circle cx="30" cy="27" r="2.2" fill="#FFF4E6" />
      {/* Brass lamp body & spout */}
      <path
        d="M15 34C15 31.8 17 30 20 30H40C42 30 47.5 28.5 52 24.5C50.5 32 45.5 39 38.5 42.2C35.8 43.4 33 44 30 44C21.8 44 15 39.8 15 34Z"
        fill="url(#tg-lamp-gold)"
      />
      {/* Ornate curved handle */}
      <path
        d="M16 32C11 32 9 35.5 11.5 39C13.2 41.2 16 41 18.2 39.5"
        stroke="#FFB23F"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      {/* Pedestal base */}
      <path d="M25 44H35L38 49.5C38 50.6 37.1 51.5 36 51.5H24C22.9 51.5 22 50.6 22 49.5L25 44Z" fill="#FF5A1F" />
      <rect x="20" y="51" width="20" height="3.2" rx="1.6" fill="#FFD27A" />
    </svg>
  );
}
