import type { ReactNode } from 'react';
import type { UniverseId } from '@/lib/universe';

/**
 * Illustrations ORIGINALES d'ambiance, une par univers (vectorielles, dessinées pour EL ZOBIUM : aucune capture, aucun visuel
 * ni élément graphique officiel de ROB RUN). Compositions en calques (fond, milieu, premier plan) teintées par la couleur
 * d'univers (`currentColor` = `--u`). Décoratives (aria-hidden), sans image à charger : quelques centaines d'octets de
 * vecteurs, donc aucun coût réseau ni décalage de mise en page.
 */
export type SceneId = UniverseId | 'ops';

/**
 * Pseudo-aléatoire déterministe (le rendu serveur et client doit rester identique).
 * `Math.sin` n'est pas identique à la dernière décimale entre Node et le navigateur (écart ~1e-9 mesuré :
 * erreur d'hydratation sur les attributs SVG) : le résultat est donc arrondi à 1e-5, bien au-delà de cet écart.
 */
function rnd(seed: number): number {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return Math.round((x - Math.floor(x)) * 1e5) / 1e5;
}

function Defs({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="currentColor" stopOpacity="0" />
        <stop offset="1" stopColor="currentColor" stopOpacity="0.28" />
      </linearGradient>
      <radialGradient id={`${id}-glow`} cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stopColor="currentColor" stopOpacity="0.55" />
        <stop offset="1" stopColor="currentColor" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${id}-fade`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="currentColor" stopOpacity="0.5" />
        <stop offset="1" stopColor="currentColor" stopOpacity="0.04" />
      </linearGradient>
    </defs>
  );
}

/** Rangée d'immeubles avec fenêtres allumées. */
function Skyline({
  seed,
  base,
  count,
  minH,
  maxH,
  opacity,
  windows,
}: {
  seed: number;
  base: number;
  count: number;
  minH: number;
  maxH: number;
  opacity: number;
  windows?: number;
}) {
  const w = 640 / count;
  const items: ReactNode[] = [];
  for (let i = 0; i < count; i++) {
    const h = minH + rnd(seed + i) * (maxH - minH);
    const bw = w * (0.7 + rnd(seed + i + 40) * 0.5);
    const x = i * w + (w - bw) / 2;
    items.push(<rect key={`b${i}`} x={x} y={base - h} width={bw} height={h} fill="currentColor" fillOpacity={opacity} />);
    if (rnd(seed + i + 80) > 0.65)
      items.push(
        <rect key={`a${i}`} x={x + bw / 2 - 1} y={base - h - 14} width="2" height="14" fill="currentColor" fillOpacity={opacity + 0.1} />,
      );
    if (windows) {
      for (let r = 0; r < h / 12 - 1; r++)
        for (let c = 0; c < Math.floor(bw / 9); c++)
          if (rnd(seed + i * 31 + r * 7 + c * 3) > 0.74)
            items.push(
              <rect
                key={`w${i}-${r}-${c}`}
                x={x + 4 + c * 9}
                y={base - h + 8 + r * 12}
                width="4"
                height="5"
                fill="currentColor"
                fillOpacity={windows}
              />,
            );
    }
  }
  return <g>{items}</g>;
}

function Scene_home() {
  return (
    <>
      <Defs id="home" />
      <rect width="640" height="300" fill="url(#home-sky)" />
      <circle cx="470" cy="84" r="86" fill="url(#home-glow)" />
      <circle cx="470" cy="84" r="22" fill="currentColor" fillOpacity="0.85" />
      <Skyline seed={3} base={250} count={16} minH={50} maxH={140} opacity={0.14} />
      <Skyline seed={11} base={268} count={11} minH={70} maxH={170} opacity={0.26} windows={0.45} />
      <Skyline seed={23} base={300} count={7} minH={80} maxH={150} opacity={0.5} windows={0.8} />
      <path d="M0 296H640" stroke="currentColor" strokeOpacity="0.5" />
    </>
  );
}

function Scene_wiki() {
  return (
    <>
      <Defs id="wiki" />
      <rect width="640" height="300" fill="url(#wiki-sky)" />
      {[
        { d: 'M0 210 90 150 170 190 270 110 370 175 470 120 560 170 640 130V300H0Z', o: 0.16 },
        { d: 'M0 250 110 190 200 230 310 160 420 225 520 170 640 215V300H0Z', o: 0.3 },
        { d: 'M0 285 130 235 240 270 360 215 480 265 600 235 640 250V300H0Z', o: 0.55 },
      ].map((m) => (
        <path key={m.d} d={m.d} fill="currentColor" fillOpacity={m.o} />
      ))}
      {[0, 1, 2, 3].map((i) => (
        <path
          key={i}
          d={`M${40 + i * 18} ${268 - i * 12} C 220 ${180 - i * 10}, 360 ${250 - i * 12}, 620 ${150 - i * 8}`}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.35 - i * 0.05}
        />
      ))}
      <path
        d="M120 262 C 220 214, 300 250, 372 196 S 470 150, 520 128"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeDasharray="2 7"
        strokeLinecap="round"
      />
      <circle cx="520" cy="128" r="30" fill="url(#wiki-glow)" />
      <path d="M520 142c-9-12-14-19-14-26a14 14 0 0 1 28 0c0 7-5 14-14 26Z" fill="currentColor" />
      <circle cx="520" cy="116" r="5" fill="#0b0a0d" />
      <g transform="translate(90 70)" fill="none" stroke="currentColor" strokeOpacity="0.6">
        <circle r="26" />
        <path d="M0-26V26M-26 0H26" strokeOpacity="0.4" />
        <path d="M0-20 6 0 0 20-6 0Z" fill="currentColor" fillOpacity="0.7" stroke="none" />
      </g>
    </>
  );
}

function Scene_academy() {
  return (
    <>
      <Defs id="academy" />
      <rect width="640" height="300" fill="url(#academy-sky)" />
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <path key={i} d={`M440 40 ${180 + i * 60} 300`} stroke="currentColor" strokeOpacity="0.07" strokeWidth="14" />
      ))}
      <circle cx="440" cy="44" r="70" fill="url(#academy-glow)" />
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i}>
          <rect x={90 + i * 86} y={240 - i * 36} width="86" height={60 + i * 36} fill="currentColor" fillOpacity={0.16 + i * 0.1} />
          <rect x={90 + i * 86} y={240 - i * 36} width="86" height="3" fill="currentColor" fillOpacity="0.9" />
          {Array.from({ length: i + 1 }, (_, k) => (
            <path
              key={k}
              d={`M${118 + i * 86 - 0} ${262 - i * 36 + k * 11} l15 -7 l15 7`}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeOpacity="0.8"
              strokeLinecap="round"
            />
          ))}
        </g>
      ))}
      <path d="M436 60V28" stroke="currentColor" strokeWidth="2.5" />
      <path d="M436 28h36l-9 9 9 9h-36Z" fill="currentColor" />
    </>
  );
}

function Scene_strategy() {
  const rooms = ['M120 70h150v90H120Z', 'M270 70h120v90H270Z', 'M390 70h130v140H390Z', 'M120 160h110v80H120Z', 'M230 160h160v80H230Z'];
  return (
    <>
      <Defs id="strategy" />
      <rect width="640" height="300" fill="url(#strategy-sky)" opacity="0.6" />
      {Array.from({ length: 17 }, (_, i) => (
        <path key={`v${i}`} d={`M${i * 40} 0V300`} stroke="currentColor" strokeOpacity="0.07" />
      ))}
      {Array.from({ length: 8 }, (_, i) => (
        <path key={`h${i}`} d={`M0 ${i * 40}H640`} stroke="currentColor" strokeOpacity="0.07" />
      ))}
      {rooms.map((d, i) => (
        <path
          key={d}
          d={d}
          fill="currentColor"
          fillOpacity={0.05 + (i % 3) * 0.05}
          stroke="currentColor"
          strokeOpacity="0.7"
          strokeWidth="2"
        />
      ))}
      <path d="M170 160v-6M310 160v-6M390 120h-6M230 200h-6" stroke="#0b0a0d" strokeWidth="6" />
      <path
        d="M96 252 H176 V196 H350 V112 H440 V92"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeDasharray="3 8"
        strokeLinecap="round"
      />
      <path d="m440 86 6 9h-12Z" fill="currentColor" />
      {[
        [96, 252],
        [350, 196],
      ].map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r="11" fill="#0b0a0d" stroke="currentColor" strokeWidth="2" />
          <circle cx={x} cy={y} r="4" fill="currentColor" />
        </g>
      ))}
      <g transform="translate(470 120)" fill="none" stroke="currentColor" strokeWidth="1.5">
        <circle r="30" strokeOpacity="0.8" />
        <circle r="12" strokeOpacity="0.9" />
        <path d="M-42 0H-18M18 0H42M0-42V-18M0 18V42" />
      </g>
    </>
  );
}

function Scene_live() {
  return (
    <>
      <Defs id="live" />
      <rect width="640" height="300" fill="url(#live-sky)" opacity="0.7" />
      <g transform="translate(420 170)">
        {[40, 80, 120, 160].map((r, i) => (
          <circle key={r} r={r} fill="none" stroke="currentColor" strokeOpacity={0.5 - i * 0.1} />
        ))}
        <path d="M0 0 0-160A160 160 0 0 1 113-113Z" fill="url(#live-glow)" opacity="0.9" />
        <path d="M0 0 113-113" stroke="currentColor" strokeWidth="2" />
        {[
          [60, -70],
          [-90, -40],
          [95, 30],
          [-40, 80],
          [120, -60],
        ].map(([x, y], i) => (
          <g key={i}>
            <circle cx={x} cy={y} r="14" fill="url(#live-glow)" />
            <circle cx={x} cy={y} r="3.5" fill="currentColor" />
          </g>
        ))}
      </g>
      <Skyline seed={7} base={300} count={20} minH={20} maxH={70} opacity={0.3} windows={0.5} />
      <path d="M0 232H150l16-34 22 66 20-52 14 20H330" fill="none" stroke="currentColor" strokeWidth="2" strokeOpacity="0.8" />
    </>
  );
}

function Scene_ops() {
  return (
    <>
      <Defs id="ops" />
      <rect width="640" height="300" fill="url(#ops-sky)" />
      <Skyline seed={5} base={170} count={22} minH={30} maxH={110} opacity={0.18} windows={0.4} />
      <path d="M0 300 300 150H340L640 300Z" fill="currentColor" fillOpacity="0.14" />
      {[0, 1, 2, 3, 4].map((i) => (
        <path
          key={i}
          d={`M320 ${156 + i * 34 + i * i * 3}v${6 + i * 6}`}
          stroke="currentColor"
          strokeWidth={1 + i}
          strokeOpacity={0.4 + i * 0.1}
          strokeLinecap="round"
        />
      ))}
      <path d="M296 150 40 300M344 150 600 300" stroke="currentColor" strokeOpacity="0.5" />
      <g transform="translate(352 232)">
        <path
          d="M0 40c0-14 6-22 18-28 10-8 22-10 40-10s30 2 40 10c12 6 18 14 18 28v8H0Z"
          fill="#0b0a0d"
          stroke="currentColor"
          strokeWidth="2"
        />
        <circle cx="16" cy="38" r="12" fill="url(#ops-glow)" />
        <circle cx="100" cy="38" r="12" fill="url(#ops-glow)" />
        <circle cx="16" cy="38" r="4" fill="currentColor" />
        <circle cx="100" cy="38" r="4" fill="currentColor" />
      </g>
      <circle cx="130" cy="60" r="34" fill="url(#ops-glow)" opacity="0.7" />
    </>
  );
}

function Scene_intel() {
  const nodes: [number, number][] = [
    [300, 150],
    [210, 90],
    [420, 70],
    [470, 190],
    [360, 250],
    [180, 210],
    [540, 120],
    [120, 120],
  ];
  const edges: [number, number][] = [
    [0, 1],
    [0, 2],
    [0, 3],
    [0, 4],
    [0, 5],
    [2, 6],
    [1, 7],
    [3, 6],
    [5, 7],
  ];
  return (
    <>
      <Defs id="intel" />
      <circle cx="300" cy="150" r="140" fill="url(#intel-glow)" opacity="0.6" />
      {edges.map(([a, b]) => (
        <path
          key={`${a}${b}`}
          d={`M${nodes[a]![0]} ${nodes[a]![1]}L${nodes[b]![0]} ${nodes[b]![1]}`}
          stroke="currentColor"
          strokeOpacity="0.45"
        />
      ))}
      {nodes.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={i === 0 ? 18 : 8} fill="#0b0a0d" stroke="currentColor" strokeWidth="2" />
          <circle cx={x} cy={y} r={i === 0 ? 7 : 3} fill="currentColor" />
        </g>
      ))}
    </>
  );
}

function Scene_clan() {
  const pts = [210, 190, 200, 160, 170, 120, 140, 90, 100, 60];
  const path = pts.map((y, i) => `${i === 0 ? 'M' : 'L'}${40 + i * 62} ${y + 40}`).join('');
  return (
    <>
      <Defs id="clan" />
      <path d={`${path}L598 300H40Z`} fill="url(#clan-fade)" />
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
      {pts.map((y, i) => (
        <rect key={i} x={30 + i * 62} y={y + 80} width="20" height={300 - y - 80} fill="currentColor" fillOpacity={0.18 + i * 0.03} />
      ))}
      <circle cx="598" cy="100" r="6" fill="currentColor" />
      <circle cx="598" cy="100" r="22" fill="url(#clan-glow)" />
    </>
  );
}

function Scene_admin() {
  return (
    <>
      <Defs id="admin" />
      <rect
        x="360"
        y="70"
        width="190"
        height="130"
        rx="10"
        fill="currentColor"
        fillOpacity="0.1"
        stroke="currentColor"
        strokeOpacity="0.6"
      />
      <path d="M384 108H526M384 134H480M384 160H506" stroke="currentColor" strokeOpacity="0.7" strokeWidth="2" strokeLinecap="round" />
      <circle cx="520" cy="134" r="9" fill="currentColor" />
    </>
  );
}

function Scene_progress() {
  // Marches de progression montant vers un trophée : motif original, sans image du jeu.
  const steps = [0, 1, 2, 3, 4, 5];
  return (
    <>
      <Defs id="progress" />
      {steps.map((i) => (
        <rect
          key={i}
          x={250 + i * 56}
          y={250 - i * 28}
          width="50"
          height={50 + i * 28}
          rx="4"
          fill="currentColor"
          fillOpacity={0.1 + i * 0.05}
          stroke="currentColor"
          strokeOpacity="0.35"
        />
      ))}
      <path
        d="M262 232L318 204L374 176L430 148L486 120L542 92"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray="2 9"
      />
      <g transform="translate(560 40)" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round">
        <path d="M-18 0h36v18a18 18 0 01-36 0z" fill="currentColor" fillOpacity="0.18" />
        <path d="M-18 6h-10a10 10 0 0010 14M18 6h10a10 10 0 01-10 14M0 36v10M-12 46h24" />
      </g>
      <circle cx="560" cy="58" r="30" fill="url(#progress-glow)" />
    </>
  );
}

function Scene_command() {
  // Table tactique : quadrillage, trois repères reliés par une route en pointillés et une cible : motif original.
  const lines = [0, 1, 2, 3, 4, 5, 6, 7];
  return (
    <>
      <Defs id="command" />
      {lines.map((i) => (
        <g key={i} stroke="currentColor" strokeOpacity="0.1">
          <path d={`M${260 + i * 50} 20V280`} />
          <path d={`M240 ${30 + i * 32}H640`} />
        </g>
      ))}
      <path
        d="M300 220C360 220 380 150 440 150S520 100 580 80"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray="2 9"
      />
      {[
        [300, 220],
        [440, 150],
      ].map(([x, y]) => (
        <g key={x} transform={`translate(${x} ${y})`} fill="none" stroke="currentColor" strokeWidth="2.5">
          <rect x="-11" y="-11" width="22" height="22" rx="4" fill="currentColor" fillOpacity="0.2" />
        </g>
      ))}
      <g transform="translate(580 80)" fill="none" stroke="currentColor" strokeWidth="2.5">
        <circle r="16" fill="currentColor" fillOpacity="0.14" />
        <circle r="6" />
        <path d="M-26 0H-10M10 0H26M0 -26V-10M0 10V26" strokeLinecap="round" />
      </g>
      <circle cx="580" cy="80" r="40" fill="url(#command-glow)" />
    </>
  );
}

const SCENES: Record<SceneId, () => ReactNode> = {
  home: Scene_home,
  wiki: Scene_wiki,
  academy: Scene_academy,
  strategy: Scene_strategy,
  live: Scene_live,
  ops: Scene_ops,
  intel: Scene_intel,
  clan: Scene_clan,
  admin: Scene_admin,
  progress: Scene_progress,
  command: Scene_command,
  discord: Scene_admin,
};

/** Contenu SVG (viewBox 640×300) de l'illustration d'un univers. */
export function SceneArt({ id }: { id: SceneId }) {
  const S = SCENES[id];
  return <S />;
}

/** Bandeau d'illustration autonome (pour une page qui n'a pas d'en-tête immersif). Masqué sur téléphone : il ne doit jamais repousser le contenu. */
export function SceneBand({ id, label }: { id: SceneId; label: string }) {
  return (
    <figure
      className="scene-band relative hidden h-28 overflow-hidden rounded-2xl border border-white/5 lg:block"
      style={{ color: 'var(--u)' }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 640 300" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" focusable="false">
        <SceneArt id={id} />
      </svg>
      <figcaption className="absolute bottom-2 right-3 text-[10px] text-dim">{label}</figcaption>
    </figure>
  );
}

export const SCENE_NOTE = 'Illustration originale EL ZOBIUM, pas une image du jeu';
