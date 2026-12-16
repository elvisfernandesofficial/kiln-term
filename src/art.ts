/**
 * Generated line art for terminal and workspace backgrounds (issue #22).
 * Every piece is drawn in code as thin SVG strokes in one colour (the theme's
 * accent), so it works on any theme and needs no image files.
 */

export interface ArtDef {
  id: string;
  name: string;
  group: "Patterns" | "Scenes";
  draw: (c: string) => string;
}

export const ART_W = 800;
export const ART_H = 500;
const W = ART_W;
const H = ART_H;

/** Small seeded generator so every piece always looks the same. */
function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}
const S = (c: string, w = 1.2) => `fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;

export const ART: ArtDef[] = [
  { id: "p-contours", name: "Contours", group: "Patterns", draw: (c: string): string => {let o='';for(let i=0;i<14;i++){const y=40+i*34;let d=`M0 ${y}`;for(let x=0;x<=W;x+=40)d+=` L${x} ${y+Math.sin(x/90+i*.5)*18+Math.cos(x/47+i)*8}`;o+=`<path d="${d}" ${S(c)}/>`}return o} },
  { id: "p-circuit", name: "Circuit", group: "Patterns", draw: (c: string): string => {const r=rng(7);let o='';for(let i=0;i<22;i++){let x=Math.floor(r()*20)*40,y=Math.floor(r()*12)*40,d=`M${x} ${y}`;for(let k=0;k<4;k++){if(r()<.5)x+=40*(r()<.5?-1:1);else y+=40*(r()<.5?-1:1);d+=` L${x} ${y}`}o+=`<path d="${d}" ${S(c)}/><circle cx="${x}" cy="${y}" r="4" ${S(c)}/>`}return o} },
  { id: "p-rings", name: "Rings", group: "Patterns", draw: (c: string): string => {let o='';for(let i=1;i<16;i++)o+=`<circle cx="620" cy="140" r="${i*30}" ${S(c)}/>`;return o} },
  { id: "p-flames", name: "Flames", group: "Patterns", draw: (c: string): string => {let o='';for(let i=0;i<9;i++){const x=60+i*90,h=80+(i*37%70);o+=`<path d="M${x} 500 C${x-30} ${500-h*.5} ${x+10} ${500-h*.7} ${x} ${500-h} C${x+40} ${500-h*.6} ${x+30} ${500-h*.3} ${x} 500Z" ${S(c)}/>`}return o} },
  { id: "p-isometric-cubes", name: "Isometric cubes", group: "Patterns", draw: (c: string): string => {let o='';for(let r=0;r<8;r++)for(let q=0;q<10;q++){const x=q*90+(r%2)*45,y=r*52,s=30;o+=`<path d="M${x} ${y-s} l${s*.87} ${s/2} v${s} l${-s*.87} ${s/2} l${-s*.87} ${-s/2} v${-s} z M${x} ${y} v${s} M${x} ${y} l${s*.87} ${-s/2} M${x} ${y} l${-s*.87} ${-s/2}" ${S(c)}/>`}return o} },
  { id: "p-waves", name: "Waves", group: "Patterns", draw: (c: string): string => {let o='';for(let i=0;i<12;i++){let d=`M0 ${50+i*38}`;for(let x=0;x<=W;x+=20)d+=` L${x} ${50+i*38+Math.sin(x/30+i)*10}`;o+=`<path d="${d}" ${S(c)}/>`}return o} },
  { id: "p-hexagons", name: "Hexagons", group: "Patterns", draw: (c: string): string => {let o='';const s=36;for(let r=0;r<10;r++)for(let q=0;q<12;q++){const x=q*s*1.73+(r%2)*s*.87,y=r*s*1.5;let d='';for(let k=0;k<6;k++){const a=Math.PI/3*k+Math.PI/6;d+=(k?'L':'M')+(x+s*Math.cos(a)).toFixed(1)+' '+(y+s*Math.sin(a)).toFixed(1)}o+=`<path d="${d}Z" ${S(c)}/>`}return o} },
  { id: "p-mountains", name: "Mountains", group: "Patterns", draw: (c: string): string => {let o='';const r=rng(3);for(let l=0;l<6;l++){let d=`M0 ${200+l*50}`,y=200+l*50;for(let x=0;x<=W;x+=50){y=200+l*50-r()*80;d+=` L${x} ${y}`}o+=`<path d="${d} L${W} ${H} L0 ${H}" ${S(c)}/>`}return o} },
  { id: "p-stars-constellation", name: "Stars/constellation", group: "Patterns", draw: (c: string): string => {const r=rng(11);const pts=[...Array(26)].map(()=>[r()*W,r()*H]);let o='';pts.forEach((p,i)=>{o+=`<circle cx="${p[0]}" cy="${p[1]}" r="3" ${S(c)}/>`;const q=pts[(i*7+3)%26];o+=`<path d="M${p[0]} ${p[1]}L${q[0]} ${q[1]}" ${S(c,.8)}/>`});return o} },
  { id: "p-dot-grid-crosses", name: "Dot grid + crosses", group: "Patterns", draw: (c: string): string => {let o='';for(let x=20;x<W;x+=40)for(let y=20;y<H;y+=40)o+=(x/40+y/40)%2?`<circle cx="${x}" cy="${y}" r="2" ${S(c)}/>`:`<path d="M${x-5} ${y}h10M${x} ${y-5}v10" ${S(c)}/>`;return o} },
  { id: "p-spiral", name: "Spiral", group: "Patterns", draw: (c: string): string => {let d='M600 250';for(let t=0;t<40;t+=.1){const r=t*7;d+=` L${600+r*Math.cos(t)} ${250+r*Math.sin(t)}`}return `<path d="${d}" ${S(c)}/>`} },
  { id: "p-radial-burst", name: "Radial burst", group: "Patterns", draw: (c: string): string => {let o='';for(let i=0;i<48;i++){const a=i*Math.PI/24;o+=`<path d="M650 120L${650+900*Math.cos(a)} ${120+900*Math.sin(a)}" ${S(c,.8)}/>`}for(let i=1;i<6;i++)o+=`<circle cx="650" cy="120" r="${i*50}" ${S(c,.8)}/>`;return o} },
  { id: "p-blueprint", name: "Blueprint", group: "Patterns", draw: (c: string): string => {let o='';for(let x=0;x<W;x+=50)o+=`<path d="M${x} 0V${H}" ${S(c,.6)}/>`;for(let y=0;y<H;y+=50)o+=`<path d="M0 ${y}H${W}" ${S(c,.6)}/>`;o+=`<circle cx="560" cy="300" r="90" ${S(c)}/><rect x="440" y="180" width="240" height="240" ${S(c)}/><path d="M440 180L680 420M680 180L440 420" ${S(c)}/>`;return o} },
  { id: "p-leaves-vines", name: "Leaves/vines", group: "Patterns", draw: (c: string): string => {let o='';for(let v=0;v<5;v++){const x0=80+v*170;let d=`M${x0} ${H}`;for(let y=H;y>0;y-=50){const x=x0+Math.sin(y/60+v)*30;d+=` L${x} ${y}`;o+=`<path d="M${x} ${y} q25 -20 40 0 q-15 22 -40 0z" ${S(c)}/>`}o+=`<path d="${d}" ${S(c)}/>`}return o} },
  { id: "p-pixel-steps", name: "Pixel steps", group: "Patterns", draw: (c: string): string => {let o='';for(let k=0;k<7;k++){let d=`M0 ${H-k*60}`;for(let x=0;x<W;x+=40)d+=` h40 v-20`;o+=`<path d="${d}" transform="translate(0,${-k*10})" ${S(c)}/>`}return o} },
  { id: "s-city-skyline", name: "City skyline", group: "Scenes", draw: (c: string): string => {const r=rng(5);let o='',x=0,d=`M0 ${H}`;while(x<W){const w=30+r()*40,h=100+r()*180;d+=` V${H-h} h${w}`;if(r()<.4)o+=`<path d="M${x+w/2} ${H-h}v-30" ${S(c)}/>`;for(let k=0;k<3;k++)for(let m=0;m<Math.floor(h/45);m++)if(r()<.5)o+=`<rect x="${x+6+k*(w-14)/3}" y="${H-h+12+m*40}" width="6" height="10" ${S(c,1)}/>`;x+=w;d+=` V${H}`}o+=`<path d="${d}" ${S(c)}/>`;return o} },
  { id: "s-sunset", name: "Sunset", group: "Scenes", draw: (c: string): string => {let o=`<path d="M200 330a200 200 0 0 1 400 0" ${S(c)}/>`;for(let i=0;i<6;i++){const y=335+i*22;o+=`<path d="M${150-i*10} ${y}H${650+i*10}" ${S(c,1+i*.3)}/>`}for(let i=0;i<14;i++){const a=Math.PI+i*Math.PI/13;o+=`<path d="M${400+215*Math.cos(a)} ${330+215*Math.sin(a)}L${400+290*Math.cos(a)} ${330+290*Math.sin(a)}" ${S(c)}/>`}return o} },
  { id: "s-mountain-lake", name: "Mountain lake", group: "Scenes", draw: (c: string): string => {let o=`<path d="M0 300L120 160L200 250L320 110L460 300L560 200L680 280L800 190" ${S(c)}/><path d="M320 110L290 160L320 150L345 175L370 150" ${S(c)}/>`;for(let i=0;i<7;i++)o+=`<path d="M${100+i*20} ${330+i*24}H${700-i*20}" ${S(c,1)}/>`;return o} },
  { id: "s-pine-forest", name: "Pine forest", group: "Scenes", draw: (c: string): string => {let o='';const r=rng(9);for(let i=0;i<18;i++){const x=r()*W,h=80+r()*120,y=H-r()*60;let d=`M${x} ${y-h}`;for(let k=1;k<=4;k++){const w=k*h/9;d+=` L${x-w} ${y-h+k*h/4.5} H${x-w/2} M${x} ${y-h}`}o+=`<path d="M${x} ${y-h} L${x-h/4} ${y} H${x+h/4} Z M${x} ${y}v14" ${S(c)}/>`}return o} },
  { id: "s-desert-dunes", name: "Desert dunes", group: "Scenes", draw: (c: string): string => {let o='';for(let l=0;l<7;l++){let d=`M0 ${240+l*40}`;for(let x=0;x<=W;x+=20)d+=` L${x} ${240+l*40-Math.abs(Math.sin(x/110+l))*45}`;o+=`<path d="${d}" ${S(c)}/>`}o+=`<circle cx="620" cy="100" r="40" ${S(c)}/>`;return o} },
  { id: "s-moon-stars", name: "Moon & stars", group: "Scenes", draw: (c: string): string => {const r=rng(2);let o=`<circle cx="620" cy="130" r="70" ${S(c)}/><path d="M650 90a55 55 0 1 0 0 80a42 42 0 1 1 0-80" ${S(c)}/>`;for(let i=0;i<28;i++){const x=r()*W,y=r()*H,s=3+r()*5;o+=`<path d="M${x-s} ${y}H${x+s}M${x} ${y-s}V${y+s}" ${S(c,1)}/>`}return o} },
  { id: "s-ocean-waves-hokusai", name: "Ocean waves (Hokusai)", group: "Scenes", draw: (c: string): string => {let o='';for(let l=0;l<5;l++)for(let x=-40;x<W;x+=80){const y=300+l*40;o+=`<path d="M${x} ${y}a40 40 0 0 1 80 0M${x+10} ${y}a30 30 0 0 1 60 0M${x+20} ${y}a20 20 0 0 1 40 0" ${S(c,1.1)}/>`}return o} },
  { id: "s-cityscape-at-night-neon", name: "Cityscape at night (neon)", group: "Scenes", draw: (c: string): string => {const r=rng(21);let o='';for(let i=0;i<14;i++){const x=i*58,h=90+r()*220,w=44;o+=`<rect x="${x}" y="${H-h}" width="${w}" height="${h}" ${S(c)}/>`;for(let y=H-h+14;y<H-14;y+=24)o+=`<path d="M${x+8} ${y}H${x+w-8}" ${S(c,.8)}/>`}o+=`<path d="M0 ${H-8}H${W}" ${S(c)}/>`;return o} },
  { id: "s-japanese-mountain-sun", name: "Japanese mountain & sun", group: "Scenes", draw: (c: string): string => {let o=`<circle cx="400" cy="170" r="90" ${S(c)}/><path d="M80 420L330 240L400 290L480 230L720 420" ${S(c)}/><path d="M330 240l-30 30 30-8 25 22 25-24" ${S(c)}/>`;for(let i=0;i<5;i++)o+=`<path d="M${60+i*30} ${440+i*10}H${740-i*30}" ${S(c,1)}/>`;return o} },
  { id: "s-cactus-desert", name: "Cactus desert", group: "Scenes", draw: (c: string): string => {let o='';[[160,300],[470,340],[640,280]].forEach(([x,y])=>{o+=`<path d="M${x} ${y+130}V${y}q0-12 12-12t12 12v130M${x} ${y+60}h-30q-14 0-14-14v-30M${x+24} ${y+80}h30q14 0 14-14v-40" ${S(c)}/>`});o+=`<path d="M0 ${H-30}Q200 ${H-60} 400 ${H-30}T800 ${H-30}" ${S(c)}/>`;return o} },
  { id: "s-cherry-blossom-branch", name: "Cherry blossom branch", group: "Scenes", draw: (c: string): string => {let o=`<path d="M800 40C650 80 600 150 480 180S300 260 220 330" ${S(c,2)}/>`;const r=rng(4);for(let i=0;i<22;i++){const t=r(),x=800-t*580,y=40+t*290+(r()-.5)*70;o+=`<g transform="translate(${x} ${y})">${[0,72,144,216,288].map(a=>`<ellipse cx="0" cy="-9" rx="5" ry="9" transform="rotate(${a})" ${S(c,1)}/>`).join('')}</g>`}return o} },
  { id: "s-space-planets", name: "Space & planets", group: "Scenes", draw: (c: string): string => {let o=`<circle cx="580" cy="190" r="90" ${S(c)}/><ellipse cx="580" cy="190" rx="150" ry="28" transform="rotate(-18 580 190)" ${S(c)}/><circle cx="170" cy="360" r="40" ${S(c)}/><path d="M140 350q30 14 60-4M138 372q32 12 64-2" ${S(c,1)}/>`;const r=rng(8);for(let i=0;i<18;i++)o+=`<circle cx="${r()*W}" cy="${r()*H}" r="2" ${S(c,1)}/>`;o+=`<circle cx="400" cy="90" r="400" ${S(c,.6)} stroke-dasharray="4 8"/>`;return o} },
  { id: "s-lighthouse", name: "Lighthouse", group: "Scenes", draw: (c: string): string => {return `<path d="M380 440L400 150H460L480 440Z M395 190H465M390 260H470M385 340H475M395 150V120H465V150M400 120l30-30 30 30M395 120H465M430 90v-20" ${S(c)}/><path d="M465 135L720 70M465 135L720 190" ${S(c,1)}/><path d="M0 440Q100 420 200 440T400 440M480 440Q580 420 680 440T800 440M0 470H800" ${S(c)}/>`} },
  { id: "s-mountains-layered", name: "Mountains (layered)", group: "Scenes", draw: (c: string): string => {let o='';const r=rng(3);for(let l=0;l<6;l++){let d=`M0 ${220+l*50}`;for(let x=0;x<=W;x+=50)d+=` L${x} ${220+l*50-r()*80}`;o+=`<path d="${d} L${W} ${H} L0 ${H}" ${S(c)}/>`}return o} },
  { id: "s-skyline-sun", name: "Skyline + sun", group: "Scenes", draw: (c: string): string => {const r=rng(14);let o=`<circle cx="560" cy="250" r="110" ${S(c)}/>`;for(let i=0;i<5;i++)o+=`<path d="M${460} ${330+i*12}H660" ${S(c,1)}/>`;let x=0,d=`M0 ${H}`;while(x<W){const w=28+r()*36,h=60+r()*150;d+=` V${H-h} h${w}`;x+=w}o+=`<path d="${d} V${H}Z" ${S(c)}/>`;return o} },
]

export const ART_IDS: ReadonlySet<string> = new Set(ART.map((a) => a.id));

/** Keep only a known art id; anything else (old or hand-edited data) becomes unset. */
export function sanitizeArt(raw: unknown): string | undefined {
  return typeof raw === "string" && ART_IDS.has(raw) ? raw : undefined;
}

/** Marker stored on a pane that opts out of its workspace's background. */
export const ART_NONE = "none";

/** Pane-level value: a known id, or "none" (explicitly no background). */
export function sanitizePaneArt(raw: unknown): string | undefined {
  return raw === ART_NONE ? ART_NONE : sanitizeArt(raw);
}

/** The background a pane shows: its own choice, else its workspace's. */
export function effectiveArt(paneArt: string | undefined, workspaceArt: string | undefined): string | undefined {
  if (paneArt === ART_NONE) return undefined;
  return paneArt ?? workspaceArt;
}

export const DEFAULT_ART_OPACITY = 0.25;
export const clampArtOpacity = (n: number): number => Math.min(0.6, Math.max(0.05, Math.round(n * 100) / 100));

/** CSS `url(...)` value for an art piece drawn in `color`. */
export function artCssUrl(id: string, color: string): string | undefined {
  const a = ART.find((x) => x.id === id);
  if (!a) return undefined;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice">${a.draw(color)}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
