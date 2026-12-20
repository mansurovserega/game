export function Glass({
  angle,
  skin,
  spin,
}: {
  angle: number;
  skin: number;
  spin: boolean;
}) {
  return (
    <svg
      className="glass"
      viewBox="0 0 80 200"
      style={{
        transform: "rotate(" + angle + "deg)",
        transition: spin
          ? "transform " + 6 + "s cubic-bezier(.18,.64,.21,1)"
          : "none",
        filter:
          "hue-rotate(" +
          [0, 160, 245, 95, 32, 210][skin] +
          "deg) drop-shadow(0 0 10px #57fff95c)",
      }}
      aria-label="Бутылочка"
    >
      <defs>
        <linearGradient id="jade">
          <stop stopColor="#07576b" />
          <stop offset=".14" stopColor="#55fadc" />
          <stop offset=".26" stopColor="#178783" />
          <stop offset=".68" stopColor="#062e4b" />
          <stop offset=".92" stopColor="#0ba69f" />
          <stop offset="1" stopColor="#97fff0" />
        </linearGradient>
      </defs>
      <path
        d="M30 10H50L52 64Q53 76 64 84Q73 92 73 108V181Q73 193 61 193H19Q7 193 7 181V108Q7 92 16 84Q27 76 28 64Z"
        fill="url(#jade)"
        stroke="#79fbe0"
        strokeWidth="2"
      />
      <rect x="26" y="5" width="28" height="15" rx="4" fill="#ffc16e" />
      <path
        d="M27 24H53M26 64H54M8 110H72M8 167H72"
        stroke="#ffe6ad"
        strokeWidth="4"
      />
      <rect x="8" y="112" width="64" height="53" fill="#122342" />
      <path
        d="M40 118L45 134L60 139L45 144L40 159L35 144L20 139L35 134Z"
        fill="#ffde97"
      />
      <path
        d="M33 30L32 64M16 103L16 178"
        stroke="white"
        opacity=".45"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </svg>
  );
}
export function Connections({
  split = 5,
  rows,
  votes,
}: {
  split?: number;
  rows: number[];
  votes: Record<number, number[]>;
}) {
  return (
    <svg
      className="ar-lines"
      viewBox="0 0 500 120"
      preserveAspectRatio="none"
      aria-label="Результаты симпатий"
    >
      <defs>
        {["#a397ff", "#ff69b1"].map((color, k) => (
          <marker
            key={k}
            id={"tip" + k}
            markerUnits="userSpaceOnUse"
            markerWidth="14"
            markerHeight="12"
            refX="11"
            refY="6"
            orient="auto-start-reverse"
          >
            <path fill={color} d="M0 0L13 6L0 12L3 6Z" />
          </marker>
        ))}
      </defs>
      {[false, true].map((layer) =>
        rows.slice(0, split).map((w, i) =>
          rows.slice(split).map((m, j) => {
            const down = votes[w]?.includes(m),
              up = votes[m]?.includes(w),
              both = Boolean(up && down);
            if (!(up || down) || both !== layer) return null;
            const x = ((i + 0.5) * 500) / split,
              y = ((j + 0.5) * 500) / (rows.length - split);
            return (
              <g key={i + "-" + j} className={both ? "ar-both" : ""}>
                <line
                  x1={down ? x : y}
                  x2={down ? y : x}
                  y1={down ? 5 : 115}
                  y2={down ? 115 : 5}
                  stroke={both ? "#ff69b1" : "#a397ff"}
                  strokeWidth={both ? 4 : 2}
                  markerEnd={both ? "url(#tip1)" : "url(#tip0)"}
                  markerStart={both ? "url(#tip1)" : undefined}
                />
                {both && (
                  <text
                    x={x * 0.62 + y * 0.38}
                    y="53"
                    textAnchor="middle"
                    fill="#ff83bf"
                    stroke="#481338"
                    strokeWidth="1"
                    fontSize="26"
                  >
                    ♥
                  </text>
                )}
              </g>
            );
          }),
        ),
      )}
    </svg>
  );
}
