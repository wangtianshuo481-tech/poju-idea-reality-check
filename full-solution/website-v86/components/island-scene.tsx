'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import type { Beat, Motion, Place, Self, Spot } from '../lib/world-types';
import './island-scene.css';

export type WorldObject = 'talk' | 'settings' | 'materials' | 'memories' | 'history' | 'explore' | 'branch' | 'duet' | 'move';
export interface IslandSceneProps {
  selves: Self[];
  selectedId: string | null;
  /** Only a server-accepted execution step; never an uncommitted model proposal. */
  activeBeat?: Beat | null;
  onSelect: (id: string) => void;
  onObject: (id: string, object: WorldObject, spot?: Spot) => void;
  onCreate?: (place: Place) => void;
  motionEnabled: boolean;
  timeOfDay: 'day' | 'sunset' | 'night';
  /** The full application owns its own header, action dock and animation explanation. */
  embedded?: boolean;
}

const ZONES: Record<Place, { x: number; y: number; title: string; subtitle: string }> = {
  atelier: { x: 330, y: 365, title: '窗边小屋', subtitle: '把一点时间留给喜欢的事' },
  garden: { x: 740, y: 565, title: '林间空地', subtitle: '慢一点，也可以有新的发现' },
  city: { x: 1110, y: 325, title: '城市天台', subtitle: '在熟悉的日常里，换个角度' },
};
const OFFSETS: Record<Spot, { x: number; y: number }> = {
  door: { x: -6, y: 94 }, desk: { x: -65, y: 5 }, books: { x: 59, y: -17 },
  window: { x: -14, y: -65 }, seat: { x: 54, y: 65 }, tree: { x: 120, y: 68 },
};
export const ACTION_LABELS: Record<Motion, string> = { walk: '走一走', sit: '坐一会儿', read: '看看书', write: '写点东西', look: '看看周围', rest: '歇一会儿' };
export const SPOT_LABELS: Record<Spot, string> = { door: '门边', desk: '书桌旁', books: '书架旁', window: '窗边', seat: '座位上', tree: '树旁' };

/** Coordinates describe the world renderer, not inferred real-life whereabouts. */
export function actorPosition(self: Pick<Self, 'place' | 'position'>, siblingIndex = 0) {
  const z = ZONES[self.place] || ZONES.atelier;
  const original = OFFSETS[self.position] || OFFSETS.door;
  // The clearing has no wall: stand in front of its notebook/photo, not on them.
  const s = self.place === 'garden' && self.position === 'door' ? { x: -6, y: 132 }
    : self.place === 'garden' && self.position === 'tree' ? { x: 150, y: 68 }
    : self.place === 'city' && self.position === 'door' ? { x: -6, y: 139 } : original;
  return { x: z.x + s.x + Math.min(siblingIndex, 7) * 27, y: z.y + s.y + Math.min(siblingIndex, 7) * 13 };
}
export function safeActorColor(color: string) { return /^#[0-9a-f]{6}$/i.test(color) ? color : '#DF735C'; }
/** Small body targets, plus a 44px+ name target in front of the room, never over its objects. */
export function actorPointerGeometry(self: Self, siblingIndex = 0) {
  const p = actorPosition(self, siblingIndex);
  const base = { atelier: { x: 330, y: 537 }, garden: { x: 740, y: 705 }, city: { x: 1110, y: 548 } }[self.place];
  const name = { x: base.x + Math.min(siblingIndex, 7) * 27, y: base.y + Math.min(siblingIndex, 7) * 13, width: Math.min(210, Math.max(96, self.name.length * 14 + 34)), height: 64 };
  return { head: { cx: p.x, cy: p.y - 82, r: 16 }, body: { x: p.x - 12, y: p.y - 63, width: 24, height: 39 }, name };
}

/** Layout sizes match the SVG aspect ratio and preserve minimum pointer target scale. */
export function sceneViewportSize(width: number, height: number) {
  const worldWidth = Math.max(1000, Math.min(Math.max(0, width), Math.max(0, height) * 1.6));
  return { width: worldWidth, height: worldWidth / 1.6 };
}
export function sceneFocusScroll(viewWidth: number, viewHeight: number, worldWidth: number, worldHeight: number, point: { x: number; y: number }, origin = { x: Math.max(0, (viewWidth - worldWidth) / 2), y: Math.max(0, (viewHeight - worldHeight) / 2) }) {
  const targetX = origin.x + point.x / 1440 * worldWidth;
  const targetY = origin.y + (point.y - 45) / 900 * worldHeight;
  return {
    left: Math.max(0, Math.min(Math.max(0, worldWidth + origin.x - viewWidth), targetX - viewWidth / 2)),
    top: Math.max(0, Math.min(Math.max(0, worldHeight + origin.y - viewHeight), targetY - viewHeight * .53)),
  };
}
export function representativeSelf(selves: Self[], selectedId: string | null, place: Place) {
  const selected = selves.find(self => self.id === selectedId && self.place === place);
  return selected || selves.find(self => self.place === place);
}
const DECORATION_LABELS = { plants: '一盆绿植', books: '一摞书', paintings: '一幅小画', plain: '先留白' };
const DECORATION_ANCHORS: Record<Place, { x: number; y: number }> = {
  atelier: { x: 463, y: 421 }, garden: { x: 628, y: 657 }, city: { x: 1233, y: 463 },
};
function Decoration({ self, selected }: { self: Self; selected: boolean }) {
  const raw = self.decoration ?? 'plants';
  const kind = Object.prototype.hasOwnProperty.call(DECORATION_LABELS, raw) ? raw as keyof typeof DECORATION_LABELS : 'plain';
  const label = Object.prototype.hasOwnProperty.call(DECORATION_LABELS, raw) ? DECORATION_LABELS[kind] : '布置暂不可显示';
  const p = DECORATION_ANCHORS[self.place];
  return <g className={`island-decoration decoration-${kind}${selected ? ' decoration-selected' : ''}`} transform={`translate(${p.x} ${p.y})`} role="img" aria-label={`${self.name}的当前布置：${label}`} data-decoration={raw} data-decoration-owner={self.id}>
    <title>{`${self.name}的当前布置：${label}`}</title>
    <path className="decoration-mat" d="m-46 0 51-16 45 26-51 17Z" fill="#E8D5B0" stroke="#C5AE88" strokeWidth="1.5"/>
    <path d="m-46 0 45 27v5L-46 5Zm45 27 51-17v5L-1 32Z" fill="#CDB48E"/>
    {kind === 'plants' && <g data-decoration-prop="plant"><Pot x={1} y={2} scale={1.5} color="#DA9876"/><Pot x={-24} y={3} scale={.72} color="#DDB77A"/><path d="m19 11 14-5 7 4-14 5Z" fill="#95AA7C"/></g>}
    {kind === 'books' && <g data-decoration-prop="book-stack">
      <path d="m-26-1 36-12 28 15-36 13Z" fill="#B97B69"/><path d="m-26-1 28 16v9l-28-16Z" fill="#A96E5E"/><path d="m2 15 36-13v9L2 24Z" fill="#F8EDCF"/><path d="m6 17 26-9M6 20l26-9" stroke="#D8C8A5" strokeWidth="1"/>
      <path d="m-21-14 33-10 25 14L4 1Z" fill="#7B9E9C"/><path d="m-21-14 25 15v9l-25-15Z" fill="#597E82"/><path d="M4 1 37-10v9L4 10Z" fill="#F6EBD0"/>
      <path d="m-27-27 33-11 25 14L-2-12Z" fill="#DAB56D"/><path d="m-27-27 25 15v8l-25-15Z" fill="#B99958"/><path d="m-2-12 33-12v8L-2-4Z" fill="#FFF5D9"/><path d="m5-9 6-2v16l-3-2-3 4Z" fill="#C87968"/>
    </g>}
    {kind === 'paintings' && <g data-decoration-prop="small-painting">
      <path d="M-20-19-31 16M10-30l17 46M-1-29v56" stroke="#A0805C" strokeWidth="4" strokeLinecap="round"/>
      <path d="m-29-56 54-17v59l-54 18Z" fill="#D6AD77" stroke="#B28D61" strokeWidth="2"/>
      <path d="m-24-51 44-14v49l-44 15Z" fill="#F8EAD0"/><path d="m-19-46 34-11v34L-19-12Z" fill="#A6CDD0"/>
      <path d="m-19-12 11-20 10 5 13-22v26Z" fill="#7EA58C"/><path d="m-19-12 11-10 10 2 13-16v13Z" fill="#9EB28C"/><circle cx="5" cy="-44" r="5" fill="#F2D28D"/>
      <path d="m-33 5 59-20" stroke="#A7835E" strokeWidth="5" strokeLinecap="round"/>
    </g>}
    {kind === 'plain' && <path data-decoration-prop="clear-space" d="m-30 2 34-11 29 17-34 12Z" fill="none" stroke="#B7AE94" strokeWidth="1.5" strokeDasharray="4 4" opacity=".7"/>}
    <text className="decoration-label" x="2" y="48" textAnchor="middle">{label}</text>
  </g>;
}


function Hotspot({ label, children, onActivate, className = '', x = 0, y = 0, hitbox = true }: {
  label: string; children: ReactNode; onActivate: () => void; className?: string; x?: number; y?: number; hitbox?: boolean;
}) {
  function key(event: KeyboardEvent<SVGGElement>) { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onActivate(); } }
  return <g className={`island-object ${className}`} transform={`translate(${x} ${y})`} role="button" tabIndex={0} aria-label={label} onClick={(event) => { event.stopPropagation(); onActivate(); }} onKeyDown={key}>
    <title>{label}</title>{hitbox && <rect className="object-hitbox" x="-35" y="-40" width="70" height="80" fill="transparent"/>}{children}
  </g>;
}

function Pine({ x, y, scale = 1, tone = '#568971' }: { x: number; y: number; scale?: number; tone?: string }) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`} className="island-tree" aria-hidden="true"><ellipse cy="18" rx="26" ry="12" fill="#4E796F" opacity=".12"/><path d="M-4-32h8v56h-8z" fill="#8D7560"/><path d="M0-117 33-61H20L43-23H25L46 9H-46L-25-23H-43L-20-61H-33Z" fill={tone}/><path d="M0-117V9H-46L-25-23H-43L-20-61H-33Z" fill="#fff" opacity=".1"/><path d="m-8-75 8-11M5-39l9 9M-19-10l8-11" stroke="#BED0A6" strokeWidth="3" opacity=".5" strokeLinecap="round"/></g>;
}
function BroadTree({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`} className="island-tree" aria-hidden="true"><ellipse cy="8" rx="40" ry="17" fill="#557F6C" opacity=".12"/><path d="M-6-50 1-84 8-50 6 13H-5Z" fill="#9C7C5A"/><path d="M2-38-23-58M4-43 25-70" fill="none" stroke="#9C7C5A" strokeWidth="7" strokeLinecap="round"/><circle cx="-25" cy="-79" r="32" fill="#8FB88A"/><circle cx="20" cy="-89" r="36" fill="#9EC794"/><circle cy="-116" r="32" fill="#B9CF8C"/><circle cx="-33" cy="-89" r="10" fill="#C4DCA4" opacity=".55"/><circle cx="17" cy="-114" r="8" fill="#D7DF9E" opacity=".6"/></g>;
}
function Pot({ x, y, color = '#E4A570', scale = 1 }: { x: number; y: number; color?: string; scale?: number }) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`} aria-hidden="true"><ellipse cy="9" rx="14" ry="5" fill="#82785E" opacity=".12"/><path d="M-13-4h26L9 12H-9Z" fill={color}/><ellipse cy="-4" rx="13" ry="5" fill="#BB895E"/><path d="M0-3v-27M0-10q-21-20-17-27Q0-35 0-15M0-14q18-25 22-19Q22-14 0-9" fill="#729B7B" stroke="#729B7B" strokeWidth="2" strokeLinecap="round"/></g>;
}
function Books({ x = 0, y = 0 }: { x?: number; y?: number }) {
  return <g transform={`translate(${x} ${y})`} aria-hidden="true"><path d="M-31-42 25-57 47-42-9-26Z" fill="#B58D68"/><path d="M-31-42v63L-9 34v-60Z" fill="#A47F5D"/><path d="M-9-26 47-42v63L-9 36Z" fill="#D7B18A"/><path d="m-9 1 56-16M-9 28 56-16" stroke="#9D7656" strokeWidth="3"/><path d="m-2-21 8-2v21l-8 2Z" fill="#E7A47E"/><path d="m8-24 7-2v21l-7 2Z" fill="#63968F"/><path d="m18-27 8-2v21l-8 2Z" fill="#E9D99B"/><path d="m30-31 7-2 5 19-7 2Z" fill="#9392B9"/><path d="m-2 6 8-2v18l-8 2Z" fill="#768EAC"/><path d="m9 3 8-2v18l-8 2Z" fill="#DFA280"/><path d="m21 0 8-2v18l-8 2Z" fill="#BBC997"/><path d="m33-3 7-2v18l-7 2Z" fill="#F1E2B0"/></g>;
}
function Desk({ x = 0, y = 0 }: { x?: number; y?: number }) {
  return <g transform={`translate(${x} ${y})`} aria-hidden="true"><path d="M-60-13 8-34 57-9-10 14Z" fill="#DBAC7D"/><path d="M-60-13v10l50 27V14Zm50 27v10L57 1V-9Z" fill="#B38A64"/><path d="M-48 7v35M-3 29v34M46 9v34" stroke="#957257" strokeWidth="8" strokeLinecap="round"/><path d="m-27-13 28-8 21 11-28 8Z" fill="#FFF9DF"/><path d="m-16-11 17-5M-11-8 11-3" stroke="#B7B5A3" strokeWidth="2" strokeLinecap="round"/><path d="m26-18 7 16" stroke="#D16F62" strokeWidth="3" strokeLinecap="round"/><ellipse cx="-36" cy="-12" rx="7" ry="4" fill="#C5DCD5"/><path d="M-43-12v-10h14v10q-7 8-14 0" fill="#F1EBDA"/><path d="M-29-20q9-1 5 7h-5" fill="none" stroke="#E6DEC8" strokeWidth="3"/></g>;
}
function Bench({ x = 0, y = 0 }: { x?: number; y?: number }) {
  return <g transform={`translate(${x} ${y})`} aria-hidden="true"><path d="m-39-15 54-16 25 13-54 17Z" fill="#E1B07B"/><path d="m-39-15 25 14v9l-25-14Z" fill="#B38861"/><path d="m-14-1 54-17v9L-14 8Z" fill="#C79A6C"/><path d="M-29 1v22M-5 13v24M31 3v21" stroke="#927F65" strokeWidth="6" strokeLinecap="round"/><path d="m-36-39 54-16v26l-54 17Z" fill="#D9A574"/><path d="m-30-42 43-13M-29-30 43-13" stroke="#EBD0A8" strokeWidth="3"/></g>;
}
function Photograph() {
  return <g aria-hidden="true"><path d="m-20-25 40-10v42l-40 10Z" fill="#F6EACF" stroke="#BFA580" strokeWidth="3"/><path d="m-14-19 28-7v24l-28 7Z" fill="#A5CAD0"/><path d="m-14 5 10-13L4-1l10-16V-2Z" fill="#6F9E87"/><circle cx="4" cy="-17" r="4" fill="#F1CF7D"/></g>;
}

function Avatar({ self, selected, currentAction }: { self: Self; selected: boolean; currentAction: Motion }) {
  const sitting = currentAction === 'sit' || currentAction === 'read' || currentAction === 'write' || currentAction === 'rest';
  const resting = currentAction === 'rest';
  const shirt = safeActorColor(self.color);
  return <g className={`island-avatar avatar-${currentAction}${selected ? ' is-selected' : ''}`} style={{ '--actor-color': shirt } as CSSProperties} aria-hidden="true">
    <ellipse className="avatar-shadow" cx="0" cy="2" rx="24" ry="9" fill="#446F64" opacity=".2"/>
    {selected && <ellipse className="avatar-selection" cx="0" cy="2" rx="31" ry="12" fill="none" stroke={shirt} strokeWidth="3" strokeDasharray="4 5"/>}
    <g className="avatar-body" transform={sitting ? 'translate(0 14)' : undefined}>
      <g className="avatar-leg avatar-leg-left"><path d={sitting ? 'M-8-21-16-5-3-1' : 'M-8-23-10-1'} fill="none" stroke="#526D85" strokeWidth="10" strokeLinecap="round"/><path d={sitting ? 'M-7-1H2' : 'M-11 0h-8'} fill="none" stroke="#F5EDDC" strokeWidth="7" strokeLinecap="round"/></g>
      <g className="avatar-leg avatar-leg-right"><path d={sitting ? 'M8-21 18-4 8 1' : 'M8-23 10-1'} fill="none" stroke="#607F93" strokeWidth="10" strokeLinecap="round"/><path d={sitting ? 'M8 1h10' : 'M10 0h9'} fill="none" stroke="#FFF7E3" strokeWidth="7" strokeLinecap="round"/></g>
      <path d="M-14-56Q0-63 14-56L18-24Q0-16-18-24Z" fill={shirt}/>
      <path d="M-4-56v30" stroke="#FFF" strokeWidth="2" opacity=".22"/><path d="M-7-32H7" stroke="#FFF" strokeWidth="2" opacity=".2"/>
      <g className="avatar-arm avatar-arm-left"><path d={sitting ? 'M-14-52-23-35-7-32' : 'M-15-51-21-30'} fill="none" stroke={shirt} strokeWidth="9" strokeLinecap="round"/><circle cx={sitting ? -6 : -21} cy={sitting ? -32 : -29} r="4.5" fill="#F5C3A0"/></g>
      <g className="avatar-arm avatar-arm-right"><path d={sitting ? 'M14-52 22-36 7-32' : 'M15-51 21-30'} fill="none" stroke={shirt} strokeWidth="9" strokeLinecap="round"/><circle cx={sitting ? 6 : 21} cy={sitting ? -32 : -29} r="4.5" fill="#FFD3AA"/></g>
      <path d="M-5-64v10q5 5 10 0v-10" fill="#EFB792"/>
      <g className="avatar-head" transform={resting ? 'rotate(-9 0 -76)' : undefined}>
        <ellipse cx="0" cy="-78" rx="19" ry="21" fill="#FFD2AB"/>
        {self.outfit?.includes('bob')?<path d="M-19-69q-9-33 13-35 28-6 29 31l-5 18-8-2 7-22q-13-1-19-12-5 12-13 12l2 23-8-1Z" fill="#4B444C"/>:self.outfit?.includes('wave')?<path d="M-19-78q-12-9-3-19 0-12 12-9 10-12 20-2 15-2 15 11 10 12-4 20l-7-14q-9 13-17 5l-9 11Z" fill="#685146"/>:<path d="M-18-74q-8-29 13-29 25-7 25 25L14-87q-6-1-9-9-9 11-22 12Z" fill="#4B4A4B"/>}
        <path d="M-15-88q11-4 15-13" fill="none" stroke="#64605C" strokeWidth="3" strokeLinecap="round"/>
        <ellipse cx="-7" cy="-77" rx="1.6" ry={resting ? .65 : 2} fill="#4A4F4C" className="avatar-eye"/>
        <ellipse cx="7" cy="-77" rx="1.6" ry={resting ? .65 : 2} fill="#4A4F4C" className="avatar-eye"/>
        <path d="M-3-67q3 3 7-1" stroke="#B77367" strokeWidth="1.8" fill="none" strokeLinecap="round"/>
        <ellipse cx="-12" cy="-70" rx="3" ry="1.7" fill="#E79C89" opacity=".5"/><ellipse cx="12" cy="-70" rx="3" ry="1.7" fill="#E79C89" opacity=".5"/>
      </g>
      {(currentAction === 'read' || currentAction === 'write') && <g className="avatar-book"><path d="m-20-39 20 4 20-6v20L0-15-20-20Z" fill="#FFF6D9" stroke="#C8AF7A" strokeWidth="2"/><path d="M0-35v20" stroke="#D5BD92" strokeWidth="2"/><path className="avatar-page" d="m1-34 13-7 2 18-15 7" fill="#FFFBE8" opacity=".9"/>{currentAction === 'write' && <path className="avatar-pencil" d="M14-38 4-23" stroke="#C76C59" strokeWidth="3" strokeLinecap="round"/>}</g>}
    </g>
  </g>;
}

export default function IslandScene({ selves, selectedId, activeBeat, onSelect, onObject, onCreate, motionEnabled, timeOfDay, embedded = true }: IslandSceneProps) {
  const uid = useId().replace(/:/g, '');
  const scrollRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<SVGSVGElement>(null);
  const selected = selves.find(s => s.id === selectedId);
  const positions = useRef(new Map(selves.map(s => [s.id, `${s.place}:${s.position}`])));
  const [movingIds, setMovingIds] = useState<Set<string>>(() => new Set());
  const positionKey = selves.map(s => `${s.id}:${s.place}:${s.position}`).join('|');
  const beatKey = activeBeat ? `${activeBeat.actorId}:${activeBeat.action}:${activeBeat.target}` : '';
  useEffect(() => {
    const moving = new Set<string>();
    for (const self of selves) {
      const now = `${self.place}:${self.position}`;
      if (positions.current.has(self.id) && positions.current.get(self.id) !== now) moving.add(self.id);
      positions.current.set(self.id, now);
    }
    if (activeBeat?.action === 'walk') moving.add(activeBeat.actorId);
    setMovingIds(motionEnabled ? moving : new Set());
    const timer = setTimeout(() => setMovingIds(new Set()), 2300);
    return () => clearTimeout(timer);
  }, [positionKey, beatKey, motionEnabled]);
  const places: Place[] = ['atelier', 'garden', 'city'];
  const zoneOwner = (place: Place) => representativeSelf(selves, selectedId, place);
  const activate = (place: Place, object: WorldObject, spot?: Spot) => {
    const owner = zoneOwner(place);
    if (!owner) { onCreate?.(place); return; }
    onSelect(owner.id); onObject(owner.id, object, spot);
  };
  useEffect(() => {
    const el = scrollRef.current, svg = worldRef.current;
    if (!el || !svg || !selected) return;
    const focus = (animate = false) => {
      const world = svg.getBoundingClientRect(), view = el.getBoundingClientRect();
      const origin = { x: world.left - view.left + el.scrollLeft, y: world.top - view.top + el.scrollTop };
      const next = sceneFocusScroll(el.clientWidth, el.clientHeight, world.width, world.height, actorPosition(selected), origin);
      el.scrollTo({ ...next, behavior: animate && motionEnabled ? 'smooth' : 'auto' });
    };
    focus(true);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => focus(false));
    observer?.observe(el);
    return () => observer?.disconnect();
  }, [selectedId, selected?.place, selected?.position, motionEnabled]);
  return <section className={`island-scene scene-${timeOfDay}${motionEnabled ? ' scene-motion' : ' scene-still'}${embedded ? ' scene-embedded' : ''}`} aria-label="生活小岛，点人物交谈，点物件探索">
    {!embedded && <div className="island-world-caption"><span className="island-daylight"><span aria-hidden="true">{timeOfDay === 'night' ? '☾' : timeOfDay === 'sunset' ? '◒' : '☀'}</span>{timeOfDay === 'night' ? '灯亮着的晚上' : timeOfDay === 'sunset' ? '慢下来的傍晚' : '有风的午后'}</span><span>这里的生活都是可改变的构想</span></div>}
    <div className="island-world-scroll" ref={scrollRef} tabIndex={0} aria-label="小岛画面，可横向移动视野">
      <svg ref={worldRef} viewBox="0 0 1440 900" className="island-world" role="group" aria-label="三个可进入的生活角落" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id={`${uid}-sea`} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#B9DDE5"/><stop offset="1" stopColor="#86BDC6"/></linearGradient>
          <linearGradient id={`${uid}-cliff`} x1="0" y1="0" x2="0" y2="1"><stop stopColor="#D8BB87"/><stop offset="1" stopColor="#B79B76"/></linearGradient>
          <linearGradient id={`${uid}-grass`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#CFDDAA"/><stop offset=".55" stopColor="#BDD19B"/><stop offset="1" stopColor="#A4C7A0"/></linearGradient>
          <filter id={`${uid}-shadow`} x="-30%" y="-30%" width="160%" height="180%"><feDropShadow dx="0" dy="12" stdDeviation="13" floodColor="#487D81" floodOpacity=".14"/></filter>
        </defs>
        <g className="island-ambient" aria-hidden="true">
          <ellipse cx="760" cy="667" rx="651" ry="172" fill="#5C9FAD" opacity=".14"/>
          <ellipse cx="747" cy="636" rx="666" ry="164" fill="none" stroke="#E8F6EF" strokeWidth="8" opacity=".56" className="sea-ring"/>
          <path d="M63 557q48-16 93 2M1137 748q72 16 132-6M54 663q45 14 89 1M1193 180q50-12 83 0M1017 806q38 10 78-3M209 172q29-8 51 2" fill="none" stroke="#ECF8F2" strokeWidth="4" strokeLinecap="round" opacity=".7" className="sea-glints"/>
          <path d="M1120 232q5-6 10 0 5-6 10 0M1165 215q4-5 8 0 4-5 8 0" fill="none" stroke="#658F94" strokeWidth="2.5" strokeLinecap="round" className="island-birds"/>
          <g transform="translate(1258 637)" className="island-boat"><ellipse cy="23" rx="49" ry="10" fill="#F6F2D8" opacity=".3"/><path d="m-35 4 70-8-10 23h-44Z" fill="#BC805D"/><path d="M0-61V3" stroke="#9B8066" strokeWidth="4"/><path d="M-3-58-3-4-31-3Z" fill="#F8EDD2"/><path d="M3-53 3-5 28-7Z" fill="#DB8770"/></g>
        </g>
        <g filter={`url(#${uid}-shadow)`} aria-hidden="true">
          <path d="M139 453Q138 332 320 260 449 191 618 248 702 164 894 202 1099 145 1256 291 1362 357 1306 476 1334 608 1164 662 1052 742 883 721 703 796 538 703 329 723 226 599 144 571 139 453Z" fill={`url(#${uid}-cliff)`} transform="translate(0 34)"/>
          <path d="M139 453Q138 332 320 260 449 191 618 248 702 164 894 202 1099 145 1256 291 1362 357 1306 476 1334 608 1164 662 1052 742 883 721 703 796 538 703 329 723 226 599 144 571 139 453Z" fill={`url(#${uid}-grass)`}/>
          <path d="M155 471q1 44 56 75M287 618q72 58 122 54M931 722q55 2 106-12M1254 586q36-22 45-48" fill="none" stroke="#E9D9AC" strokeWidth="7" strokeLinecap="round" opacity=".6"/>
          <path d="M329 475Q402 551 532 575T743 617Q870 614 956 521T1108 428" fill="none" stroke="#ADBA88" strokeWidth="70" strokeLinecap="round" opacity=".22"/>
          <path d="M329 467Q402 543 532 567T743 609Q870 606 956 513T1108 420" fill="none" stroke="#E6D6AD" strokeWidth="53" strokeLinecap="round"/>
          <path d="M329 465Q402 541 532 565T743 607Q870 604 956 511T1108 418" fill="none" stroke="#F2E7C8" strokeWidth="3" strokeLinecap="round" strokeDasharray="1 13" opacity=".5"/>
          <ellipse cx="1008" cy="632" rx="92" ry="34" fill="#91B9A1"/><ellipse cx="1008" cy="628" rx="81" ry="27" fill="#90C6CB"/><path d="M961 625q19-9 44-6M1029 637h28" stroke="#E7F3DC" strokeWidth="3" strokeLinecap="round"/>
          <g fill="#EAF0CA"><circle cx="518" cy="327" r="3"/><circle cx="530" cy="322" r="3"/><circle cx="505" cy="334" r="3"/><circle cx="853" cy="473" r="3"/><circle cx="861" cy="480" r="3"/><circle cx="1246" cy="468" r="3"/></g>
          <g fill="#D39F8E"><circle cx="493" cy="641" r="3"/><circle cx="505" cy="647" r="3"/><circle cx="931" cy="302" r="3"/><circle cx="944" cy="297" r="3"/></g>
          <g stroke="#80A583" strokeWidth="2" strokeLinecap="round"><path d="m549 349-2-7m2 7 6-6M885 647l-3-8m3 8 5-5M218 490l-3-7m3 7 5-5M1180 583l-3-8m3 8 5-6"/></g>
          <Pine x={562} y={289} scale={.9}/><Pine x={616} y={312} scale={1.13} tone="#6A977A"/><Pine x={524} y={283} scale={.58}/>
          <BroadTree x={893} y={302} scale={1.1}/><Pine x={966} y={276} scale={.68}/><Pine x={1230} y={520} scale={.82}/><Pine x={1271} y={473} scale={.6}/>
          <BroadTree x={216} y={406} scale={.72}/><BroadTree x={560} y={697} scale={.74}/>
        </g>

        {/* The atelier is a dollhouse with an open front: objects are the controls. */}
        <g className={`island-place${selected?.place === 'atelier' ? ' place-selected' : ''}`} data-place="atelier">
          <ellipse cx="336" cy="467" rx="164" ry="57" fill="#769681" opacity=".12" aria-hidden="true"/>
          <g aria-hidden="true"><path d="m203 338 155-50 130 72-157 52Z" fill="#F1D7A7"/><path d="m203 338 128 74v51l-128-73Z" fill="#D1AC83"/><path d="m331 412 157-52v51l-157 52Z" fill="#E4C292"/><path d="m220 330 135-44v-112l-135 44Z" fill="#FAEBCD"/><path d="m355 174 115 63v116l-115-67Z" fill="#E8CDB0"/><path d="m205 215 151-49 125 67-15 13-111-59-136 45Z" fill="#D47E67"/><path d="m205 215 14 17 136-45 111 59 15-13-125-67Z" fill="#E79B7E"/><path d="m215 216 139-45 114 61" fill="none" stroke="#F3B99B" strokeWidth="4"/><path d="M232 360v42M273 384v42M426 419v-40" stroke="#A57E5F" strokeWidth="6"/></g>
          <Hotspot label={zoneOwner('atelier') ? '窗边小屋的窗户：换个处境看看' : '进入窗边小屋，创建一种可能'} onActivate={() => activate('atelier', 'explore', 'window')} x={300} y={271} className="object-window">
            <path className="hotspot-halo" d="m-44-37 77-25v78l-77 25Z"/><path d="m-32-27 55-18v57l-55 18Z" fill="#9FC9CD" stroke="#EDE5D2" strokeWidth="5"/><path d="M-5-35v58m-26-26 54-18" stroke="#EDE5D2" strokeWidth="4"/><path d="m-35 33 62-20 9 5-63 21Z" fill="#D6B78C"/><circle cx="9" cy="-22" r="8" fill="#F7D588"/><text className="object-hint" x="0" y="59" textAnchor="middle">换个处境</text>
          </Hotspot>
          <Hotspot label={zoneOwner('atelier') ? '窗边小屋的书桌：修改这条生活的条件' : '在窗边小屋留下一个念头'} onActivate={() => activate('atelier', 'settings', 'desk')} className="object-desk" x={272} y={376}><path className="hotspot-halo" d="m-73-30 83-25 66 33-82 27Z"/><Desk/><text className="object-hint" x="-25" y="82" textAnchor="middle">生活怎么过</text></Hotspot>
          <Hotspot label={zoneOwner('atelier') ? '窗边小屋的书架：看有来源的材料' : '窗边小屋的书架，先创建一个自己'} onActivate={() => activate('atelier', 'materials', 'books')} className="object-books" x={405} y={332}><rect className="hotspot-halo" x="-42" y="-65" width="106" height="113" rx="15"/><Books/><text className="object-hint" x="35" y="67" textAnchor="middle">看看材料</text></Hotspot>
          <Hotspot label="窗边小屋的相册：重看留下的片段" onActivate={() => activate('atelier', 'history')} x={425} y={277}><rect className="hotspot-halo" x="-32" y="-45" width="65" height="75" rx="12"/><Photograph/><text className="object-hint" x="0" y="44" textAnchor="middle">来过的痕迹</text></Hotspot>
          <Hotspot label="窗边小屋的笔记：查看留下的理解" onActivate={() => activate('atelier', 'memories')} x={344} y={373}><ellipse className="hotspot-halo" cy="-7" rx="30" ry="30"/><path d="m-19-17 29-9 14 8-30 9Z" fill="#E58B72"/><path d="m-19-17v8l13 8v-8Z" fill="#BF6D60"/><path d="m-6-9 30-9v8L-6 0Z" fill="#FCF1CD"/><path d="M-14-12-2-5" stroke="#EABB91" strokeWidth="2"/><text className="object-hint" x="0" y="35" textAnchor="middle">留下的事</text></Hotspot>
          <Hotspot label="坐在小屋门前，暂时不聊天" onActivate={() => activate('atelier', 'move', 'seat')} x={387} y={449}><rect className="hotspot-halo" x="-49" y="-63" width="105" height="105" rx="20"/><Bench/></Hotspot>
          <Hotspot label="从小屋的小路出发：看看另一种可能" onActivate={() => activate('atelier', 'branch', 'door')} x={441} y={493}><ellipse className="hotspot-halo" cy="-5" rx="37" ry="35"/><path d="M-4-14v38" stroke="#967C60" strokeWidth="5"/><path d="M-24-27h43l13 10-13 10h-43Z" fill="#E7BF8B"/><path d="M-16-17h32m-7-5 7 5-7 5" stroke="#977754" strokeWidth="2.5" fill="none" strokeLinecap="round"/><text className="object-hint" x="0" y="45" textAnchor="middle">另一种可能</text></Hotspot>
          <Pot x={464} y={378} scale={1.05}/><Pot x={221} y={393} scale={.7}/>
        </g>

        {/* A reading clearing; no walls and no prescribed destination. */}
        <g className={`island-place${selected?.place === 'garden' ? ' place-selected' : ''}`} data-place="garden">
          <g aria-hidden="true"><path d="m625 557 119-39 123 68-120 41Z" fill="#D7C2A4"/><path d="m625 557 122 70v16l-122-69Z" fill="#B9A485"/><path d="m747 627 120-41v16l-120 41Z" fill="#C9B08B"/><path d="m641 557 105-34M666 572l105-35M691 587l105-35M716 602l105-35" stroke="#E8D8BC" strokeWidth="2"/><path d="m607 496 127-43 136 78-127 41Z" fill="#E9DAB8"/><path d="m607 496 7-7 128-42 136 78-8 6-136-78Z" fill="#F3E8CF"/><path d="M622 501v73M850 542v67M736 563v78" stroke="#C5A887" strokeWidth="5"/></g>
          <Hotspot label={zoneOwner('garden') ? '林间书桌：修改这条生活的条件' : '进入林间空地，创建一种可能'} onActivate={() => activate('garden', 'settings', 'desk')} className="object-desk" x={681} y={570}><path className="hotspot-halo" d="m-74-31 83-25 68 35-82 27Z"/><Desk/><text className="object-hint" x="-25" y="82" textAnchor="middle">生活怎么过</text></Hotspot>
          <Hotspot label="林间书架：挑一份有来源的材料" onActivate={() => activate('garden', 'materials', 'books')} className="object-books" x={800} y={526}><rect className="hotspot-halo" x="-42" y="-65" width="106" height="113" rx="15"/><Books/><text className="object-hint" x="35" y="67" textAnchor="middle">看看材料</text></Hotspot>
          <Hotspot label="林间笔记：查看留下的理解" onActivate={() => activate('garden', 'memories')} x={744} y={566}><ellipse className="hotspot-halo" rx="31" ry="27"/><path d="m-20-10 29-9 16 8-30 10Z" fill="#D0A868"/><path d="m-20-10v8l15 9V-1Z" fill="#AE854E"/><path d="m-5-1 30-10v8L-5 7Z" fill="#FFF5D5"/><text className="object-hint" x="0" y="43" textAnchor="middle">留下的事</text></Hotspot>
          <Hotspot label="林间座位：坐下来歇一会儿" onActivate={() => activate('garden', 'move', 'seat')} x={791} y={624}><rect className="hotspot-halo" x="-49" y="-63" width="105" height="105" rx="20"/><Bench/></Hotspot>
          <Hotspot label="林间的树：走近看看" onActivate={() => activate('garden', 'move', 'tree')} x={866} y={622}><ellipse className="hotspot-halo" cx="-3" cy="-24" rx="45" ry="67"/><BroadTree x={0} y={0} scale={.8}/><text className="object-hint" x="0" y="32" textAnchor="middle">走近看看</text></Hotspot>
          <Hotspot label="林间的小路：看看另一种可能" onActivate={() => activate('garden', 'branch', 'door')} x={716} y={487}><path className="hotspot-halo" d="M-34-24h68v51h-68Z"/><path d="M-4-10v36" stroke="#9B8062" strokeWidth="5"/><path d="M-24-22h45l13 10-13 10h-45Z" fill="#E6BB86"/><path d="M-16-12H17m-6-5 6 5-6 5" stroke="#9F7959" strokeWidth="2.5" fill="none" strokeLinecap="round"/><text className="object-hint" x="0" y="46" textAnchor="middle">另一种可能</text></Hotspot>
          <Hotspot label="林间相册：重看留下的片段" onActivate={() => activate('garden', 'history')} x={851} y={552}><rect className="hotspot-halo" x="-32" y="-45" width="65" height="75" rx="12"/><Photograph/></Hotspot>
          <Pot x={637} y={604} scale={.7}/>
        </g>

        {/* A rooftop is another ordinary life, not a success tier. */}
        <g className={`island-place${selected?.place === 'city' ? ' place-selected' : ''}`} data-place="city">
          <g aria-hidden="true"><path d="m985 351 143-47 143 81-143 48Z" fill="#E6D3B7"/><path d="m985 351 143 82v72l-143-82Z" fill="#D4B799"/><path d="m1128 433 143-48v72l-143 48Z" fill="#BCA994"/><path d="m997 348 131-43 130 74-131 43Z" fill="#F0E4CE"/><path d="m986 340 142-48 143 81v12l-143-81-143 47Z" fill="#EBD7BA"/><path d="m1128 292 143 81v13l-143-82Z" fill="#D6BEA2"/><path d="M985 341v17l143 82v-17Z" fill="#F6E8CD"/><path d="M1128 423v17l143-48v-17Z" fill="#E3CCAD"/><path d="m1004 341 124-40M1031 357l124-40M1059 374l124-40M1087 390l124-40M1115 407l124-40" stroke="#D5CAB6" strokeWidth="1.5"/><path d="m1032 320 63-21v-77l-63 21Z" fill="#E7CFB3"/><path d="m1095 222 76 43v77l-76-43Z" fill="#DBC2A7"/><path d="m1023 243 73-63 84 86-9 9-76-75-62 53Z" fill="#C98472"/><path d="m1023 243 73-63 0 20-63 53Z" fill="#E49B81"/></g>
          <Hotspot label={zoneOwner('city') ? '天台窗户：换个处境看看' : '进入城市天台，创建一种可能'} onActivate={() => activate('city', 'explore', 'window')} x={1062} y={279}><path className="hotspot-halo" d="m-32-24 57-19v59l-57 19Z"/><path d="m-22-17 37-12v40l-37 12Z" fill="#A3CBD0" stroke="#F6E9D0" strokeWidth="4"/><path d="M-3-23v40m-17-14 34-11" stroke="#F6E9D0" strokeWidth="3"/><text className="object-hint" x="0" y="49" textAnchor="middle">换个处境</text></Hotspot>
          <Hotspot label="天台工作桌：修改这条生活的条件" onActivate={() => activate('city', 'settings', 'desk')} className="object-desk" x={1050} y={354}><path className="hotspot-halo" d="m-74-31 83-25 68 35-82 27Z"/><Desk/><text className="object-hint" x="-25" y="82" textAnchor="middle">生活怎么过</text></Hotspot>
          <Hotspot label="天台书架：看看有来源的材料" onActivate={() => activate('city', 'materials', 'books')} className="object-books" x={1174} y={308}><rect className="hotspot-halo" x="-42" y="-65" width="106" height="113" rx="15"/><Books/><text className="object-hint" x="35" y="67" textAnchor="middle">看看材料</text></Hotspot>
          <Hotspot label="天台相册：重看留下的片段" onActivate={() => activate('city', 'history')} x={1142} y={272}><rect className="hotspot-halo" x="-32" y="-45" width="65" height="75" rx="12"/><Photograph/></Hotspot>
          <Hotspot label="天台笔记：查看留下的理解" onActivate={() => activate('city', 'memories')} x={1109} y={365}><ellipse className="hotspot-halo" rx="29" ry="28"/><path d="m-20-9 28-9 16 8-29 10Z" fill="#76969E"/><path d="m-20-9v8l15 9V0Z" fill="#557A85"/><path d="m-5 0 29-10v8L-5 8Z" fill="#FFF4D6"/><text className="object-hint" x="0" y="43" textAnchor="middle">留下的事</text></Hotspot>
          <Hotspot label="天台长椅：坐下来看看城市" onActivate={() => activate('city', 'move', 'seat')} x={1166} y={408}><rect className="hotspot-halo" x="-49" y="-63" width="105" height="105" rx="20"/><Bench/></Hotspot>
          <Hotspot label="天台绿植：走近看看" onActivate={() => activate('city', 'move', 'tree')} x={1234} y={395}><ellipse className="hotspot-halo" cy="-14" rx="31" ry="46"/><Pot x={0} y={0} scale={1.7}/></Hotspot>
          <Hotspot label="从天台的小路出发：看看另一种可能" onActivate={() => activate('city', 'branch', 'door')} x={1078} y={459}><ellipse className="hotspot-halo" cy="-4" rx="37" ry="35"/><path d="M-4-14v38" stroke="#967C60" strokeWidth="5"/><path d="M-24-27h43l13 10-13 10h-43Z" fill="#E7BF8B"/><path d="M-16-17h32m-7-5 7 5-7 5" stroke="#977754" strokeWidth="2.5" fill="none" strokeLinecap="round"/><text className="object-hint" x="0" y="45" textAnchor="middle">另一种可能</text></Hotspot>
          <Pot x={1001} y={386} scale={.85}/>
        </g>

        {/* Only the current representative's persisted choice decorates each shared place. */}
        {places.map(place => { const owner = zoneOwner(place); return owner ? <Decoration key={`decoration-${place}`} self={owner} selected={owner.id === selectedId}/> : null; })}

        {/* Empty places remain invitations, not fake AI inhabitants. */}
        {places.filter(place => !selves.some(s => s.place === place)).map(place => {
          const z = ZONES[place];
          return <Hotspot key={`empty-${place}`} label={`在${z.title}遇见一种可能的自己`} className="empty-place" x={z.x} y={z.y + 102} onActivate={() => onCreate?.(place)}>
            <rect x="-88" y="-17" width="176" height="38" rx="19" fill="#FFF9E6" stroke="#CAB99B" strokeWidth="1.5"/><text y="7" textAnchor="middle" fill="#6C715F" fontSize="14">＋ 在这里遇见一个自己</text>
          </Hotspot>;
        })}

        {/* Actor transforms always follow persisted positions; ambient breathing is cosmetic. */}
        {[...selves].sort((a, b) => actorPosition(a).y - actorPosition(b).y).map(self => {
          const peers = selves.filter(s => s.place === self.place && s.position === self.position);
          const p = actorPosition(self, peers.findIndex(s => s.id === self.id));
          const pointer = actorPointerGeometry(self, peers.findIndex(s => s.id === self.id));
          const nameX = pointer.name.x - p.x, nameY = pointer.name.y - p.y;
          const isActive = activeBeat?.actorId === self.id;
          const action = self.paused ? 'rest' : isActive ? activeBeat.action : self.activity;
          const presentation = movingIds.has(self.id) && !self.paused ? 'walk' : action === 'walk' ? 'look' : action;
          return <g key={self.id} className={`island-actor${self.id === selectedId ? ' actor-selected' : ''}${isActive ? ' actor-active' : ''}`} style={{ transform: `translate(${p.x}px, ${p.y}px)` }} data-self-id={self.id} data-position={self.position} data-activity={action}>
            <Hotspot label={`和${self.name}说说话，构想中的自己，目前在${SPOT_LABELS[self.position] || '这条生活里'}${ACTION_LABELS[action] || ''}`} onActivate={() => { onSelect(self.id); onObject(self.id, 'talk'); }} className="actor-target" hitbox={false}>
              <circle className="actor-body-hitbox" cx="0" cy="-82" r="16" fill="transparent"/><rect className="actor-body-hitbox" x="-12" y="-63" width="24" height="39" rx="12" fill="transparent"/><Avatar self={self} selected={self.id === selectedId} currentAction={presentation}/>
              <rect className="actor-name-hitbox" x={nameX - pointer.name.width / 2} y={nameY - pointer.name.height / 2} width={pointer.name.width} height={pointer.name.height} rx="20" fill="transparent"/>
              <rect className="actor-name-bg" x={nameX - pointer.name.width / 2} y={nameY - 14} width={pointer.name.width} height="28" rx="14" fill="#FFF9E8" stroke={self.id === selectedId ? safeActorColor(self.color) : '#D3C7AE'} strokeWidth={self.id === selectedId ? 2 : 1}/>
              <text x={nameX} y={nameY + 5} className="actor-name" textAnchor="middle">{self.name.length > 12 ? self.name.slice(0, 12) + '…' : self.name}</text>
              {self.paused && <g transform="translate(22 -105)"><circle r="12" fill="#F6EEDC"/><path d="M-3-4v8M3-4v8" stroke="#75857C" strokeWidth="2.5"/></g>}
              {isActive && <g className="actor-action-dot" transform="translate(-26 -100)"><circle r="10" fill="#FFF6D3"/><path d="m-3 0 2 3 5-6" stroke="#6C9680" strokeWidth="2" fill="none" strokeLinecap="round"/></g>}
            </Hotspot>
          </g>;
        })}

        <g className="island-wayfinding">
          {places.map(place => { const z = ZONES[place]; return <g key={place} transform={`translate(${z.x} ${place === 'garden' ? 734 : place === 'city' ? 598 : 588})`} aria-hidden="true"><text className="place-title" textAnchor="middle">{z.title}</text><text className="place-subtitle" y="23" textAnchor="middle">{z.subtitle}</text></g>; })}
        </g>
        {selves.length >= 2 && <Hotspot label="让两个可能的自己见面，选择一件事聊聊" x={547} y={535} className="meeting-spot" onActivate={() => { const owner = selected || selves[0]; onObject(owner.id, 'duet'); }}><ellipse className="hotspot-halo" cy="-5" rx="47" ry="38"/><path d="m-31 0 31-10 31 17-31 11Z" fill="#EFE7C8" stroke="#B9A27F" strokeWidth="2"/><path d="M-22 7v19M0 20v18M22 12v17" stroke="#B9A27F" strokeWidth="4"/><circle cx="-6" cy="1" r="5" fill="#D1A3A1"/><circle cx="10" cy="4" r="5" fill="#86A9A0"/><text className="object-hint" x="0" y="59" textAnchor="middle">一起聊一会儿</text></Hotspot>}
      </svg>
    </div>
    {!embedded && <div className="island-scene-key" aria-label="小岛操作提示"><span><i aria-hidden="true" className="key-person"/>点人物，说说话</span><span><i aria-hidden="true" className="key-book"/>点物件，看看里面</span><span className="scene-animation-disclosure">风、水和呼吸是场景动画；AI只在你发起时回应。</span></div>}
    {selected && !embedded && <div className="island-selected-status" role="status"><span className="selected-dot" style={{ background: safeActorColor(selected.color) }}/><strong>{selected.name}</strong><span>{selected.paused ? '先留在这里' : `${SPOT_LABELS[selected.position] || '小岛上'} · ${ACTION_LABELS[selected.activity] || '看看周围'}`}</span><button type="button" onClick={() => onObject(selected.id, 'talk')}>靠近说说话</button></div>}
  </section>;
}
