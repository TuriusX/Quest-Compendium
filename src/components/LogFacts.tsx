import { MapPin } from 'lucide-react';
import { PickSymbol } from './PickSymbol';
import React, { useEffect, useRef, useState } from 'react';
import { ItemCard, ItemImage, type CardItem } from './ItemCard';
import { ChevronDown, ChevronRight, Pin, Trophy, X } from './icons';
import { itemMark, partitionPicks, pickText, useLogMarks } from '../logMarks';
import { getApiBaseUrl } from '../utils/api';
import './LogPicks.css';
import { useLocale, useT } from '../i18n';
import { achKey } from '../utils/achievementGuide';
import type { Achievement } from '../types';

/**
 * The quest log's database sections (owner, Nov 15 2026; roadmap item 30, step 2), under Now, Next and the warning,
 * which they never replace: "Worth getting here" (the area's best gear and spells, best first, missables badged, then
 * its quests and people) and "Achievements here" (the Steam achievements still missing in this area, those a coming
 * point of no return ends first, and progress for the game). Every section folds and remembers it; long lists offer
 * "Show all"; empty sections don't show; facts not yet confirmed say so. No tick boxes (owner, Nov 20 2026, idea #6): an
 * item is removed (its ✕, or right-click, Remove) and stays off for this playthrough; it's kept where ticks were, so
 * items ticked before stay off too.
 */
export type AreaFacts = {
  slug: string;
  worth?: {
    gear: CardItem[];
    quests: { id: string; name: string; giver?: string; reward?: string; confirmed?: boolean }[];
    people: { id: string; name: string; why?: string; where?: string; confirmed?: boolean }[];
    todo: { id: string; name: string; why?: string; confirmed?: boolean }[];
  };
  achievements?: { name: string; how?: string; missable?: boolean; lost?: string; if?: string; rarity?: string }[];
};

const RARITY: [RegExp, string][] = [[/legendary|artifact|mythic|unique|exotic/i, '#f59e0b'], [/very\s*rare|epic/i, '#a855f7'], [/\brare\b/i, '#3b82f6'], [/uncommon/i, '#22c55e'], [/\bcommon\b/i, '#9ca3af']];
/** A rarity as one short word for the quest log's rows: the last part of "Story Item / Unique", "Level 1 / Common". */
export const shortRarity = (r: string) => (r.split('/').pop() || r).trim();
/** A rarity's loot color ("Very Rare" purple, "Rare" blue...), or the default for a spell level and the like. */
export const rarityColor = (r: string, fallback = '#c4b0ff') => RARITY.find(([re]) => re.test(r))?.[1] || fallback;

const OPEN_KEY = 'qc_log_open';
const readOpen = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem(OPEN_KEY) || '{}') || {}; } catch { return {}; } };
const SHOW = 10;

import { focusItem } from '../focusItem';
export function LogFacts(p: {
  focusStep?: string;
  scope?: string; play?: string;
  facts: AreaFacts;
  game: string;
  /** The guide's key, for the item cards' "Not right". */
  gameKey: string;
  done: Set<string>;
  /** Remove an item (g:<area>:<id>): off the list for this playthrough, with Undo in the log. */
  onRemove: (id: string, text: string) => void;
  steam?: { list?: Achievement[]; unlocked?: number; total?: number } | null;
  /** The area's list is being found right now (worthOnDemand.ts): one quiet line in its place. */
  finding?: boolean;
  /** Achievements the player follows (utils/achievementHelp.ts), with whether they're done in this area. */
  following?: { name: string; how?: string; place?: string; here?: boolean }[];
  /** Open an achievement's help in the achievements panel. */
  onOpenAchievement?: (name: string) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState<Record<string, boolean>>(readOpen);
  const [all, setAll] = useState<Record<string, boolean>>({});
  // The item card: hover shows it after a moment, click keeps it open (Esc or a click elsewhere closes it).
  const [card, setCard] = useState<{ item: CardItem; rect: DOMRect; kept: boolean; doc: Document } | null>(null);
  // Right-click on an item: Remove.
  const [menu, setMenu] = useState<{ x: number; y: number; id: string; text: string } | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearHover = () => { if (hoverTimer.current) clearTimeout(hoverTimer.current); hoverTimer.current = null; };
  // The card opens beside the quest log (its whole column), level with the item, never over the list itself.
  const anchorOf = (el: HTMLElement) => { const r = el.getBoundingClientRect(); const col = (el.closest('[data-qc-log-worth]') as HTMLElement | null)?.getBoundingClientRect(); return col ? new DOMRect(col.left, r.top, col.width + 14, r.height) : r; };
  const showSoon = (item: CardItem, el: HTMLElement) => {
    clearHover();
    // No room beside the list on phones or in a narrow pop-out. Leave the actions
    // available and wait for an explicit tap rather than covering them on hover.
    const view = el.ownerDocument.defaultView;
    const r = anchorOf(el);
    if (!view || !view.matchMedia('(hover: hover)').matches || Math.max(r.left, view.innerWidth - r.right) < 318) return;
    hoverTimer.current = setTimeout(() => setCard(c => c?.kept ? c : {
      item, rect: anchorOf(el), kept: false, doc: el.ownerDocument,
    }), 350);
  };
  const hideSoon = () => { clearHover(); hoverTimer.current = setTimeout(() => setCard((c) => (c?.kept ? c : null)), 200); };
  useEffect(() => {
    if (!card?.kept) return;
    const away = (e: MouseEvent) => { const el = e.target as HTMLElement; if (!el.closest?.('[data-qc-item-card]') && !el.closest?.('[data-qc-item-name]')) setCard(null); };
    // The log's own window (docked: the panel; popped out: its window).
    const w = card.doc.defaultView || window;
    w.addEventListener('mousedown', away);
    return () => w.removeEventListener('mousedown', away);
  }, [card?.kept, card?.doc]);
  useEffect(() => () => clearHover(), []);
  const isOpen = (id: string) => open[id] !== false;
  const toggle = (id: string) => setOpen((o) => { const n = { ...o, [id]: !isOpen(id) }; try { localStorage.setItem(OPEN_KEY, JSON.stringify(n)); } catch { /* remembered for this session only */ } return n; });
  // Missable: a yellow square bullet, not the word (owner, Nov 21 2026: the word took up space). Named for screen readers.
  const missDot = (cls = '') => (
    <span data-qc-missable="" title={t('logfacts.missable')} className={`flex-shrink-0 inline-block w-1.5 h-1.5 rounded-[1px] bg-amber-400 ${cls}`}><span className="sr-only">{t('logfacts.missable')}</span></span>
  );
  const head = (id: string, title: string, count: React.ReactNode, icon?: React.ReactNode) => (
    <button type="button" onClick={() => toggle(id)} aria-expanded={isOpen(id)} data-qc-log-section={id}
      className="w-full flex items-center gap-2 mb-1.5 qc-label text-zinc-400 hover:text-white outline-none focus-visible:ring-2 focus-visible:ring-white rounded">
      {isOpen(id) ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
      {icon}{title}
      <span className="ml-auto normal-case tracking-normal font-sans font-semibold text-[11px] text-zinc-500">{count}</span>
    </button>
  );
  const more = (id: string, n: number) => n > SHOW ? (
    <button type="button" onClick={() => setAll((a) => ({ ...a, [id]: !a[id] }))} className="self-start mt-1 text-[12px] font-semibold text-[var(--accent-color)] hover:underline outline-none focus-visible:underline">
      {all[id] ? t('logfacts.showLess') : t('logfacts.showAll', { n })}
    </button>
  ) : null;

  // ---- Worth getting here ----
  const w = p.facts.worth;
  const gear = w?.gear || [];
  const { marks, mark } = useLogMarks(p.scope || p.gameKey, p.gameKey, p.facts.slug, p.play);
  const words = pickText(useLocale());
  const [unavailable, setUnavailable] = useState<Set<string>>(new Set());
  const noPic = (id: string) => setUnavailable(s => new Set(s).add(id));
  // A player can open details before the icon lookup finishes.
  const liveItem=card && gear.find(g=>g.id===card.item.id);
  const groups = partitionPicks(gear, p.done, marks);
  const { featured, elsewhere, hidden, found } = groups;
  const count = featured.length + groups.more.length;
  const extras = (w?.quests.length || 0) + (w?.people.length || 0) + (w?.todo.length || 0);
  const flip = (id: string) => setAll(a => ({ ...a, [id]: !a[id] }));
  const row = (entry: CardItem) => {
    const g = entry.card?.pic && unavailable.has(entry.card.pic) ? { ...entry, card: { ...entry.card, pic: undefined } } : entry;
    const pinned = itemMark(g, marks) === 'pin';
    const change = (action?: 'pin' | 'found' | 'hide') => {
      clearHover();
      setCard(null);
      mark(g.id, action, g.aliases);
    };
    return (
      <div key={g.id} data-qc-worth-item={g.id} data-pinned={pinned} className="qc-pick"
        onContextMenu={e => { e.preventDefault(); if(g.temporary) return; setMenu({ x: e.clientX, y: e.clientY, id: 'g:' + p.facts.slug + ':' + g.id, text: g.name }); }}>
        <button type="button" className="qc-pick-main" data-qc-item-name={g.id}
          onMouseEnter={e => showSoon(g, e.currentTarget)} onMouseLeave={hideSoon}
          onFocus={e => { if (e.currentTarget.matches(':focus-visible')) showSoon(g,e.currentTarget); }} onBlur={hideSoon}
          aria-expanded={card?.item.id === g.id}
          onClick={e => {
            clearHover();
            const rect = anchorOf(e.currentTarget);
            const doc = e.currentTarget.ownerDocument;
            setCard(c => c?.kept && c.item.id === g.id ? null : { item: g, rect, kept: true, doc });
          }}>
          <span className="qc-pick-art" aria-hidden="true">
            {g.card?.pic ? <ItemImage key={g.card.pic} src={getApiBaseUrl() + g.card.pic} onFail={() => noPic(g.card!.pic!)} /> : <PickSymbol name={g.name} />}
          </span>
          <span className="qc-pick-copy">
            <strong>{(g.missable || g.lost) && missDot('mr-1.5 align-middle')}{g.name}</strong>
            {(g.rarity || g.slot) && <small style={{ color: rarityColor(g.rarity || '') }}>{[g.rarity && shortRarity(g.rarity),g.slot].filter(Boolean).join(' · ')}</small>}
          </span>
          <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
          {(g.effect || g.why) && <span className="qc-pick-effect">{g.effect || g.why}</span>}
          {(g.where || (!g.why && g.how)) && <span className="qc-pick-place"><MapPin size={13} aria-hidden="true" /><span>{g.where || g.how}</span></span>}
          {(g.lost || g.lockout) && <span className="qc-pick-warning">{g.lockout || t('logfacts.goneAt', { when: g.lost })}</span>}
        </button>
        {!g.temporary && <div className="qc-pick-actions" role="group" aria-label={g.name}>
          <button type="button" aria-pressed={pinned} onClick={() => change(pinned ? undefined : 'pin')}>
            <Pin className="w-3 h-3" />{pinned ? words.unpin : words.pin}
          </button>
          <button type="button" onClick={() => change('found')}>{words.collect}</button>
          <button type="button" onClick={() => change('hide')}>{words.hide}</button>
        </div>}
      </div>
    );
  };
  const shelf = (id: 'elsewhere' | 'found' | 'hidden', list: CardItem[]) => list.length > 0 && (
    <div className="qc-pick-shelf">
      <button type="button" onClick={() => flip(id)} aria-expanded={!!all[id]}>
        {all[id] ? '▾' : '▸'} {words[id]} · {list.length}
      </button>
      {all[id] && list.map(g => id === 'elsewhere' ? row(g) : (
        <div key={g.id}><span>{g.name}</span><button type="button" onClick={() => mark(g.id, undefined, g.aliases)}>{words.restore}</button></div>
      ))}
    </div>
  );
  const worth = w && (count || elsewhere.length || found.length || hidden.length || extras) ? (
    <div data-qc-log-worth="" className="mb-3">
      {head('worth', t('logfacts.worth'), count || '')}
      {isOpen('worth') && (
        <div className="flex flex-col gap-1.5">
          {featured.map(row)}
          {all.worth && groups.more.map(row)}
          {groups.more.length > 0 && <button type="button" className="qc-pick-more" onClick={() => flip('worth')} aria-expanded={!!all.worth}>
            {all.worth ? t('logfacts.showLess') : t('logfacts.showAll', { n: count })}
          </button>}
          {shelf('elsewhere', elsewhere)}
          {shelf('found', found)}
          {shelf('hidden', hidden)}
          {extras > 0 && (
            <>
              <button type="button" onClick={() => setAll((a) => ({ ...a, people: !a.people }))} aria-expanded={!!all.people}
                className="self-start mt-0.5 text-[12px] font-semibold text-[var(--accent-color)] hover:underline outline-none focus-visible:underline">
                {[w.quests.length ? t('logfacts.quests', { n: w.quests.length }) : '', w.people.length ? t('logfacts.people', { n: w.people.length }) : '', w.todo.length ? t('logfacts.todo', { n: w.todo.length }) : ''].filter(Boolean).join(' · ')}
              </button>
              {all.people && (
                <ul className="flex flex-col gap-1 text-[12.5px] leading-snug">
                  {w.quests.map((q) => <li key={q.id}><span className="font-semibold text-white">{q.name}</span><span className="text-zinc-400">{[q.giver && ` · ${t('logfacts.from', { who: q.giver })}`, q.reward && ` · ${t('logfacts.reward', { what: q.reward })}`].filter(Boolean).join('')}</span></li>)}
                  {w.people.map((x) => <li key={x.id}><span className="font-semibold text-white">{x.name}</span>{x.where && <span className="text-zinc-300"> · {x.where}</span>}{x.why && <span className="text-zinc-400"> · {x.why}</span>}</li>)}
                  {w.todo.map((x) => <li key={x.id}><span className="font-semibold text-white">{x.name}</span>{x.why && <span className="text-zinc-400"> · {x.why}</span>}</li>)}
                </ul>
              )}
            </>
          )}
        </div>
      )}
    </div>
  ) : null;

  // ---- Achievements here ----
  const list = p.steam?.list || [];
  const unlocked = new Set(list.filter((a) => a.unlocked).map((a) => achKey(a.name)));
  const known = list.length > 0;
  // Followed achievements (up to 3, utils/achievementHelp.ts) come first, wherever they're done; not again below.
  const following = (p.following || []).filter((f) => !unlocked.has(achKey(f.name)));
  const followed = new Set(following.map((f) => achKey(f.name)));
  const here = (p.facts.achievements || [])
    .filter((a) => !unlocked.has(achKey(a.name)) && !followed.has(achKey(a.name)))
    .sort((x, y) => Number(!!y.lost) - Number(!!x.lost) || Number(!!y.missable) - Number(!!x.missable));
  const total = p.steam?.total || list.length;
  const got = p.steam?.unlocked ?? list.filter((a) => a.unlocked).length;
  // A name opens the achievement's help (how, where, Ask, a video) in the achievements panel.
  const achName = (name: string) => p.onOpenAchievement ? (
    <button type="button" onClick={() => p.onOpenAchievement!(name)} className="font-semibold text-white text-left hover:text-[var(--accent-color)] underline-offset-2 hover:underline cursor-pointer">{name}</button>
  ) : <span className="font-semibold text-white">{name}</span>;
  const ach = (p.facts.achievements || []).length || following.length ? (
    <div data-qc-log-ach="">
      {head('ach', t('logfacts.ach'), known ? t('logfacts.fromSteam') : '', <Trophy className="w-3 h-3 text-amber-300/80" />)}
      {isOpen('ach') && (
        <div className="flex flex-col gap-1.5">
          {following.map((f) => (
            <div key={`f:${f.name}`} data-qc-log-following="" className="text-[13px] leading-snug rounded-md border border-[var(--accent-border)] bg-[var(--accent-dim)] px-2 py-1.5">
              <div className="flex items-baseline gap-1.5">
                <Pin className="w-3 h-3 flex-shrink-0 self-center text-[var(--accent-color)]" aria-label={t('logfacts.following')} />
                {achName(f.name)}
                <span className={`ml-auto flex-shrink-0 text-[10.5px] ${f.here ? 'text-emerald-300' : 'text-zinc-400'}`}>{f.here ? t('logfacts.here') : f.place || t('logfacts.notHere')}</span>
              </div>
              {f.how && <div className="text-[12px] text-zinc-300">{f.how}</div>}
            </div>
          ))}
          {here.length === 0 && !following.length && known && <div className="text-[12px] text-emerald-300/90">{t('logfacts.allHere')}</div>}
          {(all.ach ? here : here.slice(0, SHOW)).map((a) => (
            <div key={a.name} className="text-[13px] leading-snug">
              {(a.missable || a.lost) && missDot('mr-1.5 align-middle')}
              {achName(a.name)}
              {a.rarity && <span className="ml-1.5 text-[11px] text-emerald-300/80">{t('logfacts.players', { n: a.rarity })}</span>}
              {a.lost && <div className="text-[11.5px] text-amber-300/90">{t('logfacts.goneAt', { when: a.lost })}</div>}
              {!a.lost && a.if && <div className="text-[11.5px] text-amber-300/90">{t('logfacts.lostIf', { what: a.if.replace(/^(lost\s+)?if\s+/i, '') })}</div>}
              {a.how && <div className="text-[12px] text-zinc-400">{a.how}</div>}
            </div>
          ))}
          {more('ach', here.length)}
          {!known && <div className="text-[11.5px] text-zinc-500">{t('logfacts.steamNote')}</div>}
          {known && total > 0 && (
            <div className="mt-1">
              <div className="flex text-[11px] text-zinc-500"><span>{p.game}</span><span className="ml-auto font-mono">{t('logfacts.progress', { n: got, total, pct: Math.round((got / total) * 100) })}</span></div>
              <div className="mt-1 h-1.5 rounded-full bg-white/10 overflow-hidden"><div className="h-full bg-[var(--accent-color)]" style={{ width: `${Math.round((got / total) * 100)}%` }} /></div>
            </div>
          )}
        </div>
      )}
    </div>
  ) : null;

  // Being found (owner, Nov 15 2026): the section's heading and one quiet line, until the list is in.
  const finding = !worth && p.finding ? (
    <div data-qc-log-finding="">
      {head('worth', t('logfacts.worth'), '')}
      <div className="flex items-center gap-2 text-[12.5px] text-zinc-400">
        <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-color)] animate-pulse" aria-hidden="true" />
        {t('logfacts.finding')}
      </div>
    </div>
  ) : null;
  const match = p.focusStep ? focusItem(p.focusStep,[...featured,...groups.more]) : undefined;
  if (p.focusStep && !match) return null;
  if (!worth && !ach && !finding) return null;
  return (
    <>
      {match ? <div className="qc-spotlight" data-qc-log-worth="">{row(match)}</div> : <>{finding}{worth}{ach}</>}
      {menu && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setMenu(null)} onContextMenu={(e) => { e.preventDefault(); setMenu(null); }} aria-hidden="true" />
          <div role="menu" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setMenu(null); } }}
            style={{ left: Math.min(menu.x, window.innerWidth - 180), top: Math.min(menu.y, window.innerHeight - 50) }}
            className="fixed z-50 w-44 py-1 rounded-lg bg-[#161620] border border-white/15 shadow-2xl">
            <button type="button" role="menuitem" autoFocus onClick={() => { p.onRemove(menu.id, menu.text); setMenu(null); }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-[12.5px] text-zinc-200 hover:bg-white/[0.07] focus:bg-white/[0.07] outline-none cursor-pointer">
              <X className="w-3.5 h-3.5 text-zinc-400" />{t('tracker.logRemove')}
            </button>
          </div>
        </>
      )}
      {card && liveItem && (
        <ItemCard key={liveItem.id+':'+(liveItem.card?.pic||'')} onWrong={() => {if(liveItem.card?.pic)noPic(liveItem.card.pic)}} item={liveItem} anchor={card.rect} doc={card.doc} gameKey={p.gameKey} color={liveItem.rarity ? rarityColor(liveItem.rarity, '#ffffff') : '#ffffff'}
          onClose={() => setCard(null)} onEnter={clearHover} onLeave={() => { if (!card.kept) hideSoon(); }} />
      )}
    </>
  );
}
