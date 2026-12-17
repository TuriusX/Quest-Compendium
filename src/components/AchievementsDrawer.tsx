import React, { useState } from 'react';
import confetti from 'canvas-confetti';
import { 
  Trophy, 
  Award, 
  CheckCircle2, 
  Lock, 
  Search, 
  Sparkles, 
  X,
  Filter,
  Flame,
  Newspaper,
  Calendar,
  Pin,
  PlayCircle,
  MessageCircleQuestion,
  MapPin,
} from './icons';
import { PixelMedal, PixelTrophy, useLofi } from './pixelArt';
import type { Achievement, SteamGameData } from '../types';
import { playFanfareSound, playBlipSound } from '../utils/audio';
import { useLocale, useT } from '../i18n';
import { openGuideArea, tipMatches, useAchievementGuide } from '../utils/achievementGuide';
import { type AchHelp, type AchVideo, helpKey, fetchAchievementVideo, videoUrl, PIN_MAX } from '../utils/achievementHelp';

interface AchievementsDrawerProps {
  width: number;
  isDragging: boolean;
  isOpen: boolean;
  onClose: () => void;
  gameData: SteamGameData | null;
  soundEnabled: boolean;
  /** Looked-up help for games without an achievement guide (utils/achievementHelp.ts), and Steam's public list. */
  help?: AchHelp;
  /** Followed achievements (up to 3), and following or not. */
  pins?: string[];
  onTogglePin?: (name: string) => boolean;
  /** "Ask about this": the question goes to Ask (with the screen when a game is running). */
  onAsk?: (name: string) => void;
  getToken?: () => Promise<string | null>;
  /** An achievement to open (from the quest log). */
  focus?: string | null;
}

type ShownTip = { how?: string; missable?: boolean; area?: string; areaName?: string; place?: string; looked?: boolean };

export const AchievementsDrawer: React.FC<AchievementsDrawerProps> = ({
  width,
  isDragging,
  isOpen,
  onClose,
  gameData,
  soundEnabled,
  help,
  pins = [],
  onTogglePin,
  onAsk,
  getToken,
  focus,
}) => {
  const t = useT();
  const lofi = useLofi();
  const [activeView, setActiveView] = useState<'medals' | 'roadmap' | 'patches'>('medals');
  const [filter, setFilter] = useState<'all' | 'locked' | 'unlocked' | 'rare' | 'missable'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [openTip, setOpenTip] = useState<string | null>(null);
  // "Watch how" per achievement: loading, a video, or why there's none.
  const [videos, setVideos] = useState<Record<string, AchVideo | 'loading' | 'none' | 'limited' | 'busy' | 'signin'>>({});
  const [pinFull, setPinFull] = useState<string | null>(null);
  // How to get each achievement, which can be missed, and where (from the achievement guide, when the game has one;
  // else looked up for the game, achievementHelp.ts).
  const locale = useLocale();
  const guide = useAchievementGuide(gameData?.name, gameData?.appId, locale);
  const tipFor = (name: string): ShownTip | undefined => {
    const g = guide?.list.find((x) => tipMatches(x, name));
    if (g) return g;
    const h = help?.tips[helpKey(name)];
    return h ? { how: h.how, missable: h.missable, place: h.place, looked: true } : undefined;
  };
  const hasMissables = !!guide?.list.some((x) => x.missable) || Object.values(help?.tips || {}).some((x) => x.missable);
  const lookingUp = !guide && !!help && (help.filling || help.status === 'running');
  const isPinned = (name: string) => pins.some((p) => helpKey(p) === helpKey(name));

  // From the quest log: that achievement opens (all of them shown, so it's in the list).
  React.useEffect(() => {
    if (!focus || !isOpen) return;
    setActiveView('medals');
    setFilter('all');
    setSearchQuery('');
    const hit = (gameData?.achievements?.length ? gameData.achievements : []).find((a) => helpKey(a.name) === helpKey(focus));
    setOpenTip(hit?.apiname || `pub:${helpKey(focus)}`);
    setTimeout(() => document.querySelector('[data-qc-ach-open="1"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 120);
  }, [focus, isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const watch = async (name: string) => {
    if (!gameData?.appId) return;
    const k = helpKey(name);
    const cur = videos[k];
    if (cur && cur !== 'busy' && cur !== 'loading' && typeof cur === 'object') return openVideo(cur);
    if (cur === 'loading') return;
    setVideos((v) => ({ ...v, [k]: 'loading' }));
    const token = getToken ? await getToken().catch(() => null) : null;
    const r = await fetchAchievementVideo(gameData.appId, gameData.name, name, token);
    setVideos((v) => ({ ...v, [k]: r.video || (r.status as any) }));
    if (r.video) openVideo(r.video);
  };
  const openVideo = (v: AchVideo) => {
    const url = videoUrl(v);
    const api = (window as any).electronAPI;
    if (api?.openExternal) api.openExternal(url);
    else window.open(url, '_blank', 'noopener');
  };

  // The player's own list (a linked public Steam profile), else Steam's public list: every achievement, none ticked.
  const ownList = gameData?.achievements || [];
  const publicOnly = !ownList.length && !!help?.list.length;
  const achievements: Achievement[] = ownList.length ? ownList : (help?.list || []).map((a) => ({
    apiname: `pub:${helpKey(a.name)}`, name: a.name, description: a.desc || '', icon: a.icon, unlocked: false, rarity: a.rarity,
    tier: a.rarity != null && a.rarity < 10 ? 'gold' : a.rarity != null && a.rarity <= 30 ? 'silver' : 'bronze',
  }));
  const patchNotes = gameData?.patchNotes || [];
  const totalCount = achievements.length;
  const unlockedCount = achievements.filter(a => a.unlocked).length;
  const percent = totalCount > 0 ? Math.round((unlockedCount / totalCount) * 100) : 0;
  const isPlatinum = totalCount > 0 && unlockedCount === totalCount;

  // Medal Tallies
  const goldCount = achievements.filter(a => a.unlocked && a.tier === 'gold').length;
  const silverCount = achievements.filter(a => a.unlocked && a.tier === 'silver').length;
  const bronzeCount = achievements.filter(a => a.unlocked && a.tier === 'bronze').length;

  // Filtered achievements
  const filtered = achievements.filter(a => {
    const isRare = (a.rarity || 0) < 10;
    const matchesFilter = 
      filter === 'all' ? true :
      filter === 'unlocked' ? a.unlocked :
      filter === 'locked' ? !a.unlocked :
      filter === 'missable' ? !!tipFor(a.name)?.missable && !a.unlocked :
      isRare;

    const matchesSearch = 
      a.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.description.toLowerCase().includes(searchQuery.toLowerCase());

    return matchesFilter && matchesSearch;
  });

  const getMedalSvg = (tier: 'gold' | 'silver' | 'bronze') => {
    if (lofi) return <PixelMedal tier={tier} size={20} />;
    const colors = {
      gold: '#ffd700',
      silver: '#d1d5db',
      bronze: '#d97706'
    };
    const color = colors[tier];
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" className="drop-shadow-md">
        <path d="M7 2h10l-5 8z" fill="#334155" stroke="#000" strokeWidth="1"/>
        <path d="M9 2h6l-3 4.8z" fill="#3b82f6"/>
        <circle cx="12" cy="15" r="8" fill={color} stroke="#000" strokeWidth="1"/>
        <circle cx="12" cy="15" r="6" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="1"/>
        <path d="M12 10.5l1.2 3h3.3l-2.7 2 1 3-2.8-2-2.8 2 1-3-2.7-2h3.3z" fill="rgba(255,255,255,0.95)"/>
      </svg>
    );
  };

  return (
    <aside
      className={`h-full z-20 flex-shrink-0 relative ${!isDragging ? 'transition-all duration-500 ease-[cubic-bezier(0.25,1,0.5,1)]' : ''} ${
        !isOpen ? 'border-none' : ''
      }`}
      style={{ perspective: '2000px', width: isOpen ? `${width}px` : '0px' }}
    >
      <div 
        className="h-full bg-[#0a0b10]/95 backdrop-blur-2xl border-l border-white/[0.08] flex flex-col overflow-hidden"
        style={{
          width: `${width}px`,
          transformOrigin: 'right center',
          transform: isOpen ? 'rotateY(0deg)' : 'rotateY(90deg)',
          opacity: isOpen ? 1 : 0,
          transition: isDragging ? 'none' : 'transform 0.5s cubic-bezier(0.25, 1, 0.5, 1), opacity 0.4s ease',
          pointerEvents: isOpen ? 'auto' : 'none',
        }}
      >
      {/* Header */}
      <div className="p-3.5 border-b border-white/[0.08] flex items-center justify-between flex-shrink-0 bg-black/30">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center">
            <Trophy className="w-4 h-4 text-amber-400" />
          </div>
          <div className="flex flex-col">
            <span className="font-fantasy font-bold text-sm text-white leading-tight">
              {t('common.achievements')}
            </span>
            <span className="text-[10px] text-zinc-400 font-mono uppercase truncate">
              {gameData?.name
                ? (totalCount || patchNotes.length ? t('ach.fromSteam', { game: gameData.name }) : gameData.name)
                : t('header.noGame')}
            </span>
          </div>
        </div>

        <button
          onClick={onClose}
          aria-label={t('ach.close')}
          title={t('common.close')}
          className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Sub Tabs: Medals vs Patch Notes */}
      <div className="px-3 pt-2.5 flex gap-1.5 border-b border-white/[0.08] bg-black/20 flex-shrink-0">
        <button
          onClick={() => setActiveView('medals')}
          className={`flex-1 py-1.5 px-2 rounded-t-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeView === 'medals'
              ? 'bg-white/[0.08] text-white border-t border-x border-white/10'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Trophy className="w-3.5 h-3.5 text-amber-400" />
          <span>{t('ach.tabAch', { n: totalCount })}</span>
        </button>
        {guide?.roadmap && (
          <button
            onClick={() => setActiveView('roadmap')}
            className={`flex-1 py-1.5 px-2 rounded-t-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeView === 'roadmap' ? 'bg-white/[0.08] text-white border-t border-x border-white/10' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Flame className="w-3.5 h-3.5 text-[var(--accent-color)]" />
            <span>{t('ach.roadmap')}</span>
          </button>
        )}
        <button
          onClick={() => setActiveView('patches')}
          className={`flex-1 py-1.5 px-2 rounded-t-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            activeView === 'patches'
              ? 'bg-white/[0.08] text-white border-t border-x border-white/10'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Newspaper className="w-3.5 h-3.5 text-blue-400" />
          <span>{t('ach.tabPatch', { n: patchNotes.length })}</span>
        </button>
      </div>

      {activeView === 'medals' ? (
        <>
          {/* Progress & Medal Tallies Card (not for Steam's public list: nothing in it is the player's) */}
          {ownList.length > 0 && <div className="px-4 py-3 bg-[#1e2029] border-b border-white/[0.08] space-y-2 flex-shrink-0 relative overflow-hidden">
            {isPlatinum ? (
              <div className="flex flex-col gap-1.5 z-10 relative">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {lofi ? <PixelTrophy size={28} /> : <Award className="w-[20px] h-[20px] text-sky-400 drop-shadow-[0_0_8px_rgba(56,189,248,0.5)] flex-shrink-0" />}
                    <span className="text-white font-black text-[11px] tracking-wide uppercase drop-shadow-md">
                      {t('ach.allUnlocked', { n: totalCount })}
                    </span>
                  </div>
                  <span className="text-white font-black text-[11px] tracking-wide drop-shadow-md">(100%)</span>
                </div>
                {/* 100% Progress Bar line */}
                <div className="w-full h-[3px] rounded-full bg-cyan-900/30 overflow-hidden shadow-inner mt-1 qc-seg qc-seg-gold">
                  <div className="h-full bg-cyan-400 rounded-full shadow-[0_0_8px_rgba(34,211,238,0.6)]" style={{ width: '100%' }} />
                </div>
                
                {/* Optional glow effect behind */}
                <div className="absolute top-0 left-0 w-full h-full bg-cyan-500/10 pointer-events-none -z-10 blur-xl"></div>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between text-[11px] tracking-wide">
                  <span className="text-zinc-400 font-bold uppercase">
                    {t('ach.completion')} <strong className="text-white font-mono">{unlockedCount}/{totalCount}</strong>
                  </span>
                  <span className="font-mono text-sm font-bold text-[var(--accent-color)]">
                    {percent}%
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="w-full h-[4px] rounded-full bg-white/10 overflow-hidden shadow-inner qc-seg">
                  <div
                    className="h-full rounded-full bg-[var(--accent-color)] transition-all duration-500 shadow-[0_0_8px_var(--accent-glow)]"
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </>
            )}

            {/* Medal Badges */}
            <div className="flex items-center justify-around pt-2 border-t border-white/[0.06] text-xs">
              <div className="flex items-center gap-1.5" title={t('ach.goldTitle')}>
                {getMedalSvg('gold')}
                <span className="font-mono text-xs font-bold text-amber-400">{t('ach.gold', { n: goldCount })}</span>
              </div>
              <div className="flex items-center gap-1.5" title={t('ach.silverTitle')}>
                {getMedalSvg('silver')}
                <span className="font-mono text-xs font-bold text-zinc-300">{t('ach.silver', { n: silverCount })}</span>
              </div>
              <div className="flex items-center gap-1.5" title={t('ach.bronzeTitle')}>
                {getMedalSvg('bronze')}
                <span className="font-mono text-xs font-bold text-amber-600">{t('ach.bronze', { n: bronzeCount })}</span>
              </div>
            </div>
          </div>}

          {/* Filter Tabs & Search */}
          <div className="p-3 space-y-2 border-b border-white/[0.08] bg-black/20 flex-shrink-0">
            <div className="flex gap-1">
              {(['all', 'unlocked', 'locked', 'rare', ...(hasMissables ? (['missable'] as const) : [])] as const).map((mode) => (
                <button
                  key={mode}
                  onClick={() => {
                    playBlipSound(soundEnabled);
                    setFilter(mode);
                  }}
                  className={`flex-1 py-1 rounded-lg text-[11px] font-semibold capitalize transition-all cursor-pointer ${
                    filter === mode
                      ? 'bg-[var(--accent-color)] text-black shadow-sm font-bold'
                      : 'bg-white/[0.04] hover:bg-white/[0.08] text-zinc-400 hover:text-white'
                  }`}
                >
                  {t(`ach.filter.${mode}`)}
                </button>
              ))}
            </div>

            {/* Search input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={t('ach.search')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-black/60 border border-white/10 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-[var(--accent-color)] font-sans"
              />
            </div>
          </div>

          {/* Achievement Cards List */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {publicOnly && <div className="px-1 text-[10.5px] leading-snug text-zinc-500">{t('ach.publicList')}</div>}
            {lookingUp && (
              <div className="px-1 flex items-center gap-2 text-[10.5px] text-zinc-400">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-color)] animate-pulse" aria-hidden="true" />
                {t('ach.lookingUpAll')}
              </div>
            )}
            {filtered.length === 0 ? (
              <div className="text-center py-12 text-zinc-500 text-xs">
                {t(totalCount ? 'ach.empty' : 'ach.unavailable')}
              </div>
            ) : (
              filtered.map((ach) => {
                const isRare = (ach.rarity || 0) < 10;
                const tip = tipFor(ach.name);
                const open = openTip === ach.apiname;

                const pinned = isPinned(ach.name);
                const vid = videos[helpKey(ach.name)];
                return (
                  <div
                    key={ach.apiname}
                    data-qc-ach-open={open ? '1' : undefined}
                    onClick={() => setOpenTip(open ? null : ach.apiname)}
                    className={`group cursor-pointer rounded-xl border p-3 flex items-start gap-3 transition-all ${
                      ach.unlocked
                        ? isRare 
                          ? 'rare-achievement-glow text-white shadow-lg'
                          : 'bg-white/[0.02] border-white/[0.06] text-zinc-200'
                        : 'bg-black/40 border-white/[0.06] text-zinc-500 hover:border-white/20'
                    }`}
                  >
                    {/* Checkbox / Medal Icon */}
                    <div className="mt-0.5 flex-shrink-0">
                      {ach.unlocked ? (
                        <div className="relative">
                          {getMedalSvg(ach.tier)}
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 absolute -bottom-1 -right-1 bg-black rounded-full" />
                        </div>
                      ) : (
                        <div className="w-6 h-6 rounded-lg bg-white/[0.04] border border-white/10 flex items-center justify-center group-hover:border-white/30 transition-colors">
                          <Lock className="w-3.5 h-3.5 text-zinc-600 group-hover:text-zinc-400" />
                        </div>
                      )}
                    </div>

                    {/* Achievement Details */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <span className={`font-semibold text-xs leading-tight ${ach.unlocked || publicOnly ? 'text-white font-bold' : 'text-zinc-400'}`}>
                          {pinned && <Pin className="inline w-3 h-3 mr-1 -mt-0.5 text-[var(--accent-color)]" aria-label={t('ach.following')} />}
                          {ach.name}
                        </span>

                        {ach.rarity !== undefined && (
                          <span className={`text-[10px] font-mono px-1.5 py-0.2 rounded font-bold flex-shrink-0 ${
                            isRare 
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' 
                              : 'bg-white/5 text-zinc-400'
                          }`}>
                            {ach.rarity}%
                          </span>
                        )}
                      </div>

                      <p className="text-[11px] text-zinc-400 leading-relaxed line-clamp-2">
                        {ach.description}
                      </p>
                      {tip?.missable && !ach.unlocked && (
                        <span className="inline-block mt-1 text-[9.5px] font-bold uppercase tracking-wide text-amber-300 bg-amber-500/15 border border-amber-500/30 rounded px-1.5 py-0.5">
                          {t('ach.missable')}
                        </span>
                      )}
                      {!open && (tip?.how || !ach.unlocked) && <div className="mt-1 text-[10px] text-[var(--accent-color)]">{t('ach.howTo')} ▸</div>}
                      {open && (
                        <div onClick={(e) => e.stopPropagation()} className="mt-1.5 p-2 rounded-lg bg-white/[0.04] border border-white/10 text-[11px] leading-relaxed text-zinc-200 cursor-default">
                          {tip?.how ? (
                            <>
                              {tip.how}
                              {tip.area ? (
                                <button
                                  type="button"
                                  onClick={() => openGuideArea(tip.area!)}
                                  className="block mt-1.5 text-[10.5px] font-semibold text-[var(--accent-color)] hover:brightness-125 cursor-pointer"
                                >
                                  {t('ach.inGuide', { area: tip.areaName || tip.area })} →
                                </button>
                              ) : tip.place ? (
                                <div className="mt-1.5 flex items-center gap-1 text-[10.5px] text-zinc-300">
                                  <MapPin className="w-3 h-3 text-[var(--accent-color)] flex-shrink-0" />
                                  {t('ach.where', { place: tip.place })}
                                </div>
                              ) : null}
                              {tip.looked && <div className="mt-1 text-[9.5px] text-zinc-500">{t('ach.notChecked')}</div>}
                            </>
                          ) : lookingUp || (!guide && help?.status === 'missing') ? (
                            <div className="flex items-center gap-2 text-zinc-400">
                              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-color)] animate-pulse" aria-hidden="true" />
                              {t('ach.lookingUp')}
                            </div>
                          ) : (
                            <div className="text-zinc-400">{help?.status === 'limited' ? t('ach.limited') : t('ach.noTip')}</div>
                          )}
                          {/* What to do with it: ask (Ask sees the screen), a video, follow it in the quest log. */}
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {onAsk && (
                              <button type="button" onClick={() => onAsk(ach.name)} className="qc-ach-act">
                                <MessageCircleQuestion className="w-3 h-3" />{t('ach.ask')}
                              </button>
                            )}
                            {gameData?.appId && (
                              <button type="button" onClick={() => void watch(ach.name)} disabled={vid === 'loading'} className="qc-ach-act">
                                <PlayCircle className="w-3 h-3" />{vid === 'loading' ? t('ach.findingVideo') : t('ach.watch')}
                              </button>
                            )}
                            {onTogglePin && !ach.unlocked && (
                              <button
                                type="button"
                                aria-pressed={pinned}
                                onClick={() => {
                                  const ok = onTogglePin(ach.name);
                                  setPinFull(ok ? null : ach.apiname);
                                }}
                                className={`qc-ach-act ${pinned ? 'qc-ach-act-on' : ''}`}
                              >
                                <Pin className="w-3 h-3" />{pinned ? t('ach.following') : t('ach.follow')}
                              </button>
                            )}
                          </div>
                          {pinFull === ach.apiname && <div className="mt-1 text-[10px] text-amber-300/90">{t('ach.pinFull', { n: PIN_MAX })}</div>}
                          {vid && typeof vid === 'object' && (
                            <button type="button" onClick={() => openVideo(vid)} className="mt-2 flex w-full items-center gap-2 rounded-lg border border-white/10 bg-black/30 p-1.5 text-left hover:border-white/25 cursor-pointer">
                              {vid.thumb && <img src={vid.thumb} alt="" className="w-16 h-9 rounded object-cover flex-shrink-0" />}
                              <span className="min-w-0">
                                <span className="block text-[10.5px] font-semibold text-white line-clamp-2">{vid.title}</span>
                                <span className="block text-[9.5px] text-zinc-400 truncate">{vid.channel} · YouTube</span>
                              </span>
                            </button>
                          )}
                          {(vid === 'none' || vid === 'limited' || vid === 'busy' || vid === 'signin') && (
                            <div className="mt-1 text-[10px] text-zinc-500">{t(vid === 'none' ? 'ach.noVideo' : vid === 'signin' ? 'ach.videoSignIn' : 'ach.videoLater')}</div>
                          )}
                        </div>
                      )}

                      {ach.unlocked && ach.unlockDate && (
                        <div className="mt-1 text-[9.5px] font-mono text-zinc-400 flex items-center gap-1">
                          <Sparkles className="w-2.5 h-2.5 text-amber-400" />
                          <span>{t('ach.unlockedOn', { date: ach.unlockDate })}</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      ) : activeView === 'roadmap' && guide?.roadmap ? (
        /* Roadmap to 100% (from the achievement guide) */
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {[
              [t('ach.rmTime'), guide.roadmap.time],
              [t('ach.rmDifficulty'), guide.roadmap.difficulty],
              [t('ach.rmPlaythroughs'), guide.roadmap.playthroughs],
              [t('ach.rmMissables'), guide.roadmap.missables],
            ]
              .filter(([, v]) => v)
              .map(([label, v]) => (
                <div key={label} className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10">
                  <div className="text-sm font-bold text-white leading-tight">{v}</div>
                  <div className="text-[10px] text-zinc-500 mt-0.5">{label}</div>
                </div>
              ))}
          </div>
          {!!guide.roadmap.noReturn?.length && (
            <div className="p-2.5 rounded-xl border border-amber-500/30 bg-amber-500/[0.07] space-y-1.5">
              <div className="text-xs font-bold text-amber-200">⚠ {t('ach.rmNoReturn')}</div>
              {guide.roadmap.noReturn.map((n, i) => (
                <div key={i} className="text-[11px] leading-snug text-zinc-200">
                  <span className="font-semibold text-white">{n.point}</span>: {n.lost}
                </div>
              ))}
            </div>
          )}
          {!!guide.roadmap.steps?.length && (
            <div>
              <div className="text-xs font-bold text-white mb-1.5">{t('ach.rmSteps')}</div>
              <ol className="space-y-1.5">
                {guide.roadmap.steps.map((s, i) => (
                  <li key={i} className="flex gap-2 text-[11px] leading-snug text-zinc-300">
                    <span className="flex-shrink-0 w-5 h-5 rounded-md bg-[var(--accent-dim)] border border-[var(--accent-border)] text-[10px] font-bold text-white flex items-center justify-center">{i + 1}</span>
                    <span>{s}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      ) : (
        /* Patch Notes & Updates View */
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/20 text-xs text-blue-200">
            <span className="font-semibold block mb-1">{t('ach.steamUpdates')}</span>
            <span>{t('ach.steamUpdatesBody', { game: gameData?.name || t('ach.thisGame') })}</span>
          </div>

          {patchNotes.map((note, idx) => (
            <div key={idx} className="p-3 rounded-xl bg-black/40 border border-white/[0.08] text-xs text-zinc-300 space-y-1">
              <div className="flex items-center gap-1.5 text-[var(--accent-color)] font-mono text-[11px] font-bold">
                <Calendar className="w-3.5 h-3.5" />
                <span>Update #{patchNotes.length - idx}</span>
              </div>
              <p className="leading-relaxed font-sans text-zinc-300">{note}</p>
            </div>
          ))}
        </div>
      )}
      </div>
    </aside>
  );
};
