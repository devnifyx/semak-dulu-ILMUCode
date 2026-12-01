// Decorative drawings for the welcome and checking screens. Hidden from screen readers: the text
// beside them carries the meaning. Plain chat bubbles, not any app's logo.

export function HeroIllustration() {
  return (
    <svg aria-hidden="true" viewBox="0 0 300 220" style={{ width: "100%", maxWidth: 300, height: "auto" }}>
      <defs>
        <linearGradient id="hero-phone" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3b93e3" />
          <stop offset="1" stopColor="#0b5c9e" />
        </linearGradient>
        <linearGradient id="hero-bubble" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6db3ef" />
          <stop offset="1" stopColor="#2f80d0" />
        </linearGradient>
        <linearGradient id="hero-alert" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#e5574a" />
          <stop offset="1" stopColor="#b42318" />
        </linearGradient>
      </defs>
      <circle cx="150" cy="112" r="96" fill="#e2effb" />
      <circle cx="150" cy="112" r="70" fill="#d5e8f8" opacity="0.6" />
      <g transform="rotate(-10 160 115)">
        <rect x="112" y="18" width="104" height="190" rx="22" fill="url(#hero-phone)" />
        <rect x="120" y="30" width="88" height="166" rx="14" fill="#f4f9ff" />
        <rect x="148" y="36" width="32" height="6" rx="3" fill="#c9dcef" />
        <rect x="132" y="150" width="64" height="8" rx="4" fill="#dbe8f5" />
        <rect x="132" y="166" width="44" height="8" rx="4" fill="#dbe8f5" />
      </g>
      <g>
        <path d="M58 64h104a14 14 0 0 1 14 14v34a14 14 0 0 1-14 14H86l-16 14v-14H58a14 14 0 0 1-14-14V78a14 14 0 0 1 14-14Z" fill="url(#hero-bubble)" />
        <rect x="62" y="82" width="86" height="8" rx="4" fill="#fff" opacity="0.95" />
        <rect x="62" y="98" width="64" height="8" rx="4" fill="#fff" opacity="0.8" />
      </g>
      <g>
        <path d="M188 52h52a12 12 0 0 1 12 12v22a12 12 0 0 1-12 12h-8v12l-12-12h-32a12 12 0 0 1-12-12V64a12 12 0 0 1 12-12Z" fill="#fff" stroke="#cfe0f2" strokeWidth="2" />
        <rect x="190" y="66" width="48" height="7" rx="3.5" fill="#b9d3ec" />
        <rect x="190" y="80" width="32" height="7" rx="3.5" fill="#d3e3f3" />
      </g>
      <circle cx="206" cy="150" r="27" fill="url(#hero-alert)" />
      <circle cx="206" cy="150" r="27" fill="none" stroke="#fff" strokeWidth="4" />
      <rect x="202.5" y="134" width="7" height="20" rx="3.5" fill="#fff" />
      <circle cx="206" cy="162" r="4" fill="#fff" />
      <circle cx="46" cy="160" r="4" fill="#9cc6ec" />
      <circle cx="262" cy="128" r="3" fill="#9cc6ec" />
      <circle cx="252" cy="36" r="5" fill="#cfe3f5" />
      <circle cx="70" cy="40" r="3" fill="#cfe3f5" />
    </svg>
  );
}

// A shield with a magnifier inside a slowly turning dotted ring (the ring stops under reduced motion).
export function CheckingShield({ ringClassName }: { ringClassName?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 200 200" width="150" height="150">
      <defs>
        <linearGradient id="check-shield" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3b93e3" />
          <stop offset="1" stopColor="#0369a1" />
        </linearGradient>
      </defs>
      <circle cx="100" cy="100" r="92" fill="none" stroke="#bcd8f1" strokeWidth="2" strokeDasharray="2 10" strokeLinecap="round" className={ringClassName} />
      <circle cx="100" cy="100" r="74" fill="#e4f0fb" />
      <path d="M100 42 152 60v40c0 32-22 52-52 62-30-10-52-30-52-62V60Z" fill="url(#check-shield)" />
      <path d="M100 52 143 67v33c0 26-18 43-43 52" fill="none" stroke="#fff" strokeOpacity="0.25" strokeWidth="4" />
      <circle cx="96" cy="96" r="18" fill="none" stroke="#fff" strokeWidth="8" />
      <path d="m109 109 14 14" stroke="#fff" strokeWidth="8" strokeLinecap="round" />
    </svg>
  );
}
