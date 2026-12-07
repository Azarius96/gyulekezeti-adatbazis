/** A temető rész saját rajzai: fejkép (dombok, fenyők, kopjafák, sírkövek) és a kopjafa jel. */

export function Kopjafa({ className, x, y, meret }: { className?: string; x?: number; y?: number; meret?: number }) {
  return (
    <svg className={className} x={x} y={y} width={meret ? meret * 0.4 : undefined} height={meret} viewBox="0 0 24 60" fill="currentColor" aria-hidden="true">
      <circle cx="12" cy="4" r="3.4" />
      <path d="M12 7 18 13 12 19 6 13Z" />
      <rect x="9" y="18" width="6" height="4" />
      <ellipse cx="12" cy="27" rx="7" ry="5.5" />
      <rect x="8" y="32" width="8" height="3" />
      <path d="M7 35h10l-2.5 5 2.5 5H7l2.5-5Z" />
      <rect x="9" y="45" width="6" height="15" />
    </svg>
  );
}

function Fenyo({ x, y, h }: { x: number; y: number; h: number }) {
  const sz = h * 0.22;
  return <path d={`M${x} ${y - h} C${x + sz} ${y - h * 0.6} ${x + sz} ${y - h * 0.1} ${x} ${y} C${x - sz} ${y - h * 0.1} ${x - sz} ${y - h * 0.6} ${x} ${y - h}Z`} />;
}

function Sirko({ x, y, sz, m }: { x: number; y: number; sz: number; m: number }) {
  return <path d={`M${x} ${y}V${y - m + sz / 2}a${sz / 2} ${sz / 2} 0 0 1 ${sz} 0V${y}Z`} />;
}

export function TemetoFejkep() {
  return (
    <header className="temeto-fejkep">
      <svg viewBox="0 0 1200 220" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <circle cx="1040" cy="52" r="24" fill="#e8e2c8" opacity="0.8" />
        <path d="M0 150 C180 95 330 150 520 118 C720 84 880 140 1200 96 V220 H0Z" fill="#1f3a2e" />
        <path d="M0 178 C240 140 420 190 660 162 C860 138 1040 182 1200 152 V220 H0Z" fill="#18301f" />
        <g fill="#0f241a">
          <Fenyo x={640} y={182} h={118} />
          <Fenyo x={674} y={184} h={86} />
          <Fenyo x={1118} y={176} h={132} />
          <Fenyo x={1156} y={180} h={96} />
          <Fenyo x={850} y={170} h={70} />
        </g>
        <g fill="#8d9b8a">
          <Sirko x={730} y={196} sz={30} m={42} />
          <Sirko x={782} y={192} sz={24} m={34} />
          <Sirko x={902} y={190} sz={34} m={48} />
          <Sirko x={990} y={196} sz={26} m={38} />
          <Sirko x={1062} y={192} sz={22} m={30} />
        </g>
        <g color="#c7b48f">
          <Kopjafa x={830} y={126} meret={70} />
          <Kopjafa x={952} y={136} meret={60} />
          <Kopjafa x={1030} y={146} meret={48} />
        </g>
        <path d="M0 200 C300 184 560 212 820 196 C980 188 1100 204 1200 194 V220 H0Z" fill="#0d1a13" />
      </svg>
      <div className="temeto-fejkep-szoveg">
        <h1>Temető</h1>
        <p>„Én vagyok a feltámadás és az élet.” (Jn 11,25)</p>
      </div>
    </header>
  );
}
