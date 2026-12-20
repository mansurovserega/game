import { memo, useEffect, useRef } from "react";

// Orthographic projection of the circular rim and its supports, in table coordinates.
export const TableSurface = memo(function TableSurface({
  skin,
}: {
  skin: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!.getContext("2d")!;
    c.setTransform(2, 0, 0, 2, 500, 480);
    c.clearRect(-250, -240, 500, 480);
    const tilt = 0.76;
    const disc = (
      radius: number,
      y: number,
      fill: string | CanvasGradient,
      stroke?: string | CanvasGradient,
      width = 1,
    ) => {
      c.beginPath();
      c.ellipse(0, y, radius, radius * tilt, 0, 0, Math.PI * 2);
      c.fillStyle = fill;
      c.fill();
      if (stroke) {
        c.strokeStyle = stroke;
        c.lineWidth = width;
        c.stroke();
      }
    };
    const gleam = (x: number, y: number, r: number, color: string) => {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, color);
      g.addColorStop(1, "transparent");
      c.fillStyle = g;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    };
    let seed = 859;
    const random = () =>
      (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const shine = c.createLinearGradient(-245, 0, 245, 0);
    [
      "#411850",
      "#f196ff",
      "#55226b",
      "#ffbe98",
      "#380f54",
      "#be68f8",
      "#fff4e8",
      "#974cf3",
      "#361344",
      "#ffb383",
      "#4b1963",
      "#ffc1fc",
      "#561867",
    ].forEach((color, i) => shine.addColorStop(i / 12, color));
    for (const x of [-191, -112, 112, 191]) {
      const y = Math.sqrt(230 ** 2 - x * x) * tilt;
      gleam(x, y + 56, 41, "#bc35ffb0");
      for (const side of [-1, 1]) {
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + side * 21, y);
        c.lineTo(x, y + 68);
        c.closePath();
        c.fillStyle = side === 1 ? "#7624bc" : "#e687ff";
        c.fill();
        c.strokeStyle = "#fcc2ff";
        c.stroke();
      }
    }

    // Project the visible faces of a bevelled cylinder. Specular streaks follow each face normal.
    const project = (a: number, r: number, h: number) =>
      [
        r * Math.sin(a),
        r * Math.cos(a) * tilt - h * Math.sqrt(1 - tilt * tilt),
      ] as const;
    const bevel = [
      [240, -33],
      [246, -26],
      [246, -18],
      [244, -16],
      [245, -7],
      [244, 0],
    ];
    for (let j = 1; j < bevel.length; j++) {
      const [radius, height] = bevel[j],
        [prev, base] = bevel[j - 1];
      for (let k = -90; k < 90; k++) {
        const a = (k * Math.PI) / 180,
          b = ((k + 1.3) * Math.PI) / 180;
        c.beginPath();
        c.moveTo(...project(a, prev, base));
        c.lineTo(...project(b, prev, base));
        c.lineTo(...project(b, radius, height));
        c.lineTo(...project(a, radius, height));
        c.closePath();
        const highlight = Math.pow(Math.max(0, Math.cos(a * 11 + 0.35)), 12);
        c.fillStyle =
          j === 1 || j === 3
            ? shine
            : "hsl(" +
              (270 + highlight * 34) +
              " 74% " +
              ((j === 2 ? 23 : 34) + highlight * 37) +
              "%)";
        c.fill();
      }
    }
    for (const y of [18, 5]) disc(244, y, "transparent", shine, 1.5);
    const tile = c.createRadialGradient(0, -9, 5, 0, 0, 245);
    ["#471685", "#2c0d54", "#180b35", "#46136a", "#7021a5"].forEach(
      (color, i) => tile.addColorStop(i / 4, color),
    );
    disc(244, 0, tile, "#ffc8ff", 1.6);
    c.save();
    c.clip();
    c.globalCompositeOperation = "screen";
    // Seeded clouds and dust remain fixed between turns.
    for (let i = 0; i < 350; i++) {
      const x = random() * 500 - 250,
        y = Math.sin(x / 82) * -72 + random() * 108 - 53;
      gleam(x, y, random() * 45 + 5, i % 3 ? "#9c26ef25" : "#fc46d11f");
    }
    for (let i = 0; i < 1650; i++) {
      const x = random() * 500 - 250,
        y = random() * 390 - 195;
      c.fillStyle = "rgba(255,226,255," + random() * 0.75 + ")";
      c.fillRect(x, y, random() * 1.4 + 0.25, 1.35);
    }
    for (const radius of [99, 105, 222, 236, 241])
      disc(
        radius,
        0,
        "transparent",
        radius === 236 ? "#ffba91" : "#e190fa99",
        radius === 241 ? 3 : 0.85,
      );
    for (let i = 0; i < 24; i++) {
      const a = (Math.PI * i) / 12,
        x = Math.cos(a),
        y = Math.sin(a) * tilt;
      c.beginPath();
      c.moveTo(x * 105, y * 105);
      c.lineTo(x * 222, y * 222);
      c.strokeStyle = "#cc8bfa17";
      c.stroke();
      const r = i % 6 ? 236 : 105;
      gleam(x * r, y * r, 20, i % 3 ? "#ec55ffb0" : "#ff9849");
      c.fillStyle = "#fffbe3";
      c.fillRect(x * r - 5, y * r - 0.6, 10, 1.2);
      c.fillRect(x * r - 0.6, y * r - 5, 1.2, 10);
    }
    c.restore();
  }, []);
  return (
    <canvas
      ref={ref}
      width={1000}
      height={960}
      aria-hidden
      style={{
        filter: "hue-rotate(" + [0, 75, 125, 195, 260, 320][skin] + "deg)",
      }}
    />
  );
});
export function CrystalBottle() {
  return (
    <svg viewBox="0 0 70 176" aria-hidden>
      <defs>
        <linearGradient id="amethyst">
          <stop stopColor="#ffcaff" />
          <stop offset=".09" stopColor="#5821ba" />
          <stop offset=".24" stopColor="#b252fe" />
          <stop offset=".5" stopColor="#2a086c" />
          <stop offset=".77" stopColor="#751be0" />
          <stop offset=".94" stopColor="#eeafff" />
          <stop offset="1" stopColor="#5a108a" />
        </linearGradient>
        <radialGradient id="bloom">
          <stop stopColor="#fff" />
          <stop offset=".18" stopColor="#ffb2f9" />
          <stop offset=".46" stopColor="#de49ff" stopOpacity=".85" />
          <stop offset="1" stopColor="#8332ec" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="cap">
          <stop stopColor="#b04251" />
          <stop offset=".4" stopColor="#ffe298" />
          <stop offset="1" stopColor="#8a3518" />
        </linearGradient>
      </defs>
      <rect x="24" y="1" width="22" height="12" rx="4" fill="url(#cap)" />
      <path
        d="M24 10H46L48 56C48 75 66 73 66 93V158Q66 172 55 172H15Q4 172 4 158V93C4 73 22 75 22 56Z"
        fill="url(#amethyst)"
        stroke="#ffdeff"
        strokeWidth="2"
      />
      <rect
        x="20"
        y="8"
        width="30"
        height="11"
        rx="4"
        fill="url(#amethyst)"
        stroke="#f5bcff"
        strokeWidth="2"
      />
      <path
        d="M28 25L26 60M20 80Q11 84 11 96V149M57 104V132"
        fill="none"
        stroke="white"
        opacity=".78"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <ellipse cx="35" cy="120" rx="31" ry="47" fill="url(#bloom)" />
      {Array.from({ length: 43 }, (_, i) => (
        <circle
          key={i}
          cx={12 + ((i * 17) % 46)}
          cy={90 + ((i * 23) % 71)}
          r={i % 4 === 0 ? 1.4 : 0.7}
          fill="#ffedff"
        />
      ))}
      <path
        d="M35 95L39 113L51 120L39 124L35 142L31 124L19 120L31 114Z"
        fill="white"
      />
      <ellipse
        cx="35"
        cy="164"
        rx="28"
        ry="6"
        fill="#4a128d"
        stroke="#ffb8ff"
        strokeWidth="2"
      />
    </svg>
  );
}
