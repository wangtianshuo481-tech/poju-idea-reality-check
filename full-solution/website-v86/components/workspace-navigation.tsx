'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BookOpen, ChevronDown, ChevronRight, CircleHelp, Compass, Download, FileCheck2, History, House, Leaf, Library, MessageCircle, MoreHorizontal, PanelLeftClose, PanelLeftOpen, PenLine, Plus, Search, Settings2, ShoppingBag, Store, Target, Trash2, UserRound, WandSparkles, X } from 'lucide-react';
import type { Self } from '../lib/world-types';
import './workspace-navigation.css';

export type NavigationDestination = 'search' | 'profiles' | 'situation' | 'background' | 'materials' | 'skills' | 'history' | 'memory' | 'results' | 'help' | 'backup' | 'appearance' | 'trash' | 'capabilities' | 'creator' | 'market' | 'purchases' | 'sales' | 'creations' | 'usage';
export interface WorkspaceNavigationProps {
    ownerKey: string;
    generation: number;
    selves: Self[];
    selectedId: string | null;
    active: NavigationDestination | null;
    mode: 'user' | 'creator';
    collapsed: boolean;
    mobileOpen: boolean;
    trashCount: number;
    onNavigate: (destination: NavigationDestination) => void;
    onHome: () => void;
    onCreateSelf: () => void;
    onChooseSelf: (id: string) => void;
    onToggle: () => void;
    onCloseMobile: () => void;
    onModeChange: (mode: 'user' | 'creator') => void;
    onSearch: () => void;
    renderPortrait: (self: Self) => ReactNode;
}

type Group = 'selves' | 'current' | 'discover' | 'creator' | 'utility';
type OpenGroups = Record<Group, boolean>;
// Keep the v1 preference shape so existing owner/generation metadata stays readable.
const defaultGroups = (): OpenGroups => ({ selves: true, current: true, discover: false, creator: false, utility: false });
const groupNames: Group[] = ['selves', 'current', 'discover', 'creator', 'utility'];
const currentDestinations: NavigationDestination[] = ['situation', 'background', 'materials', 'skills', 'history', 'memory', 'results', 'appearance'];
const moreDestinations: NavigationDestination[] = ['background', 'history', 'memory', 'appearance'];
export const navigationPreferenceKey = (ownerKey: string, generation: number) => `studio:navigation:appgprj_6ae6151636a48191ab10f6bab3298873:${encodeURIComponent(ownerKey)}:${generation}`;

export function parseNavigationPreferences(raw: string | null): { open: OpenGroups; showAll: boolean } | null {
    if (!raw || raw.length > 1500) return null;
    try {
        const value = JSON.parse(raw);
        if (!value || value.version !== 1 || Object.keys(value).some(k => !['version', 'open', 'showAll'].includes(k)) || typeof value.showAll !== 'boolean' || !value.open || Object.keys(value.open).length !== groupNames.length || groupNames.some(k => typeof value.open[k] !== 'boolean')) return null;
        return { open: Object.fromEntries(groupNames.map(k => [k, value.open[k]])) as OpenGroups, showAll: value.showAll };
    } catch { return null; }
}

export function navigationSelfSummary(selves: Self[], selectedId: string | null, showAll: boolean) {
    if (showAll || selves.length <= 4) return selves;
    const first = selves.slice(0, 4), current = selves.find(s => s.id === selectedId);
    return current && !first.some(s => s.id === current.id) ? [...first.slice(0, 3), current] : first;
}

/** Navigation is a view over existing authorized data. It never fetches, saves
 * business data, changes account roles, or starts a model/tool invocation. */
export function WorkspaceNavigation(props: WorkspaceNavigationProps) {
    const { ownerKey, generation, selves, selectedId, active, mode, collapsed, mobileOpen, trashCount, renderPortrait } = props;
    const [open, setOpen] = useState<OpenGroups>(defaultGroups), [showAll, setShowAll] = useState(false), [more, setMore] = useState(false);
    const aside = useRef<HTMLElement>(null), live = useRef(props), scope = navigationPreferenceKey(ownerKey, generation), scopeRef = useRef(scope);
    live.current = props; scopeRef.current = scope;
    const actor = selves.find(s => s.id === selectedId) ?? null;
    const rail = collapsed && !mobileOpen;
    useEffect(() => {
        setOpen(defaultGroups()); setShowAll(false); setMore(false);
        try {
            const saved = parseNavigationPreferences(localStorage.getItem(scope));
            if (saved) { setOpen(saved.open); setShowAll(saved.showAll); }
        } catch { /* A preference failure must not prevent navigation. */ }
    }, [scope]);
    useEffect(() => {
        if (!mobileOpen) return;
        const prior = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        aside.current?.querySelector<HTMLButtonElement>('button')?.focus();
        const keydown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); live.current.onCloseMobile(); return; }
            if (event.key !== 'Tab' || !aside.current) return;
            const controls = [...aside.current.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], summary, [tabindex="0"]')].filter(el => el.getClientRects().length > 0);
            const first = controls[0], last = controls[controls.length - 1];
            if (first && event.shiftKey && (document.activeElement === first || !aside.current.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
            else if (last && !event.shiftKey && (document.activeElement === last || !aside.current.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
        };
        document.addEventListener('keydown', keydown);
        return () => { document.removeEventListener('keydown', keydown); if (prior?.isConnected) prior.focus(); };
    }, [mobileOpen, scope]);
    const remember = (next: OpenGroups, all: boolean) => {
        if (scopeRef.current !== scope) return;
        try { localStorage.setItem(scope, JSON.stringify({ version: 1, open: next, showAll: all })); } catch { /* Metadata-only preference; no private text and no save claim. */ }
    };
    const toggle = (group: Group) => { if (scopeRef.current !== scope) return; const next = { ...open, [group]: !open[group] }; setOpen(next); remember(next, showAll); };
    const isOpen = (group: Group, current: boolean) => open[group] || current;
    const go = (destination: NavigationDestination) => props.onNavigate(destination);
    const item = (destination: NavigationDestination, label: string, aria: string, icon: ReactNode, disabled = false) => <button key={destination} type="button" className="wn-item" title={actor && currentDestinations.includes(destination) ? actor.name + ' · ' + label : label} aria-label={aria} aria-pressed={active === destination} aria-current={active === destination ? 'page' : undefined} disabled={disabled} onClick={() => go(destination)}>{icon}<span className="shell-nav-label">{label}</span></button>;
    const heading = (group: Group, label: string, expanded: boolean, ariaLabel: string, icon: ReactNode) => <button className="wn-item wn-disclosure" type="button" aria-label={`${expanded ? '收起' : '展开'}${ariaLabel}`} aria-expanded={expanded} aria-controls={`wn-${group}`} title={label} onClick={() => toggle(group)}>{icon}<span className="shell-nav-label">{label}</span>{expanded ? <ChevronDown className="wn-tail" size={14} /> : <ChevronRight className="wn-tail" size={14} />}</button>;
    const discoverActive = ['market', 'capabilities', 'purchases'].includes(active!);
    const creatorActive = ['creator', 'sales'].includes(active!);
    const utilityActive = ['profiles', 'trash', 'backup', 'help', 'usage'].includes(active!);
    const selvesOpen = rail || isOpen('selves', false), discoverOpen = isOpen('discover', discoverActive), creatorOpen = isOpen('creator', creatorActive), utilityOpen = isOpen('utility', utilityActive);
    const moreOpen = more || moreDestinations.includes(active!);

    return <aside ref={aside} id="workspace-navigation" className={`shell-sidebar workspace-navigation ${rail ? 'wn-rail' : ''}`} aria-label="可收缩的左侧导航">
        <div className="shell-sidebar-head wn-head"><button type="button" className="shell-brand" title="我的分身主页" aria-label="返回分身架构" onClick={props.onHome}><span><Leaf size={23} /></span><strong className="shell-nav-label">另一种可能</strong></button><button type="button" className="shell-desktop-collapse shell-icon" aria-label={collapsed ? '展开导航' : '收起导航'} aria-expanded={!collapsed} aria-controls="workspace-navigation" onClick={props.onToggle}>{collapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}</button><button type="button" className="shell-mobile-close shell-icon" aria-label="关闭导航" onClick={props.onCloseMobile}><X size={20} /></button></div>
        <div className="wn-shortcuts"><button type="button" className="shell-create" aria-label="建立一个分身" title="建立一个分身" onClick={props.onCreateSelf}><Plus size={19} /><span className="shell-nav-label">新建分身</span></button><button type="button" className="wn-search" aria-label="搜索我的内容" aria-pressed={active === 'search'} aria-current={active === 'search' ? 'page' : undefined} title="搜索已保存的内容（Ctrl 或 Command + K）" onClick={props.onSearch}><Search size={17} /><span className="shell-nav-label">搜索</span></button></div>
        <div className="wn-scroll">
            <section className="wn-section wn-selves" aria-label="我的分身导航">
                <div className="wn-library-heading"><button type="button" className="wn-item wn-home" aria-label="分身架构" aria-pressed={active === null} aria-current={active === null ? 'page' : undefined} title="我的分身" onClick={props.onHome}><House size={18} /><span className="shell-nav-label">我的分身</span></button><button type="button" className="wn-list-toggle" aria-label={`${selvesOpen ? '收起' : '展开'}我的分身`} title={selvesOpen ? '收起分身列表' : '展开分身列表'} aria-expanded={selvesOpen} aria-controls="wn-selves" onClick={() => toggle('selves')}>{selvesOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button></div>
                {selvesOpen && <div id="wn-selves"><div className="shell-self-nav wn-self-list" aria-label="选择要交流的分身">{navigationSelfSummary(selves, selectedId, showAll).map(s => <button key={s.id} type="button" data-self-id={s.id} data-self-select={true} aria-label={`选择分身${s.name}`} title={s.name} aria-pressed={s.id === selectedId} onClick={() => props.onChooseSelf(s.id)}><span className="shell-mini-self" style={{ background: s.color + '18' }}>{renderPortrait(s)}</span><span className="wn-self-copy shell-nav-label">{s.name}</span>{s.id === selectedId && <i className="wn-self-current" aria-hidden="true" />}</button>)}</div>{!selves.length && <p className="wn-empty shell-nav-label">还没有分身</p>}{selves.length > 4 && <button type="button" className="wn-show-all" title={showAll ? '收起分身列表' : `显示全部${selves.length}个分身`} aria-label={showAll ? '收起分身列表' : `显示全部${selves.length}个分身`} aria-expanded={showAll} onClick={() => { if (scopeRef.current !== scope) return; setShowAll(!showAll); remember(open, !showAll); }}><MoreHorizontal size={17} /><span className="shell-nav-label">{showAll ? '收起' : `全部 ${selves.length} 个`}</span></button>}</div>}
            </section>
            <section className="wn-section wn-context" aria-label="当前分身的工作区">
                {actor ? <nav className="wn-nav" aria-label="当前分身功能">{item('situation', '聊天', '与分身聊天', <MessageCircle size={18} />)}{item('materials', '资料', '材料库', <BookOpen size={18} />)}{item('skills', '技能', '技能库', <WandSparkles size={18} />)}{item('results', '成果', '聊天成果', <FileCheck2 size={18} />)}<button type="button" className="wn-item wn-more" title="更多分身功能" aria-label="更多分身功能" aria-expanded={moreOpen} aria-controls="wn-more" onClick={() => { if (scopeRef.current === scope) setMore(!more); }}><MoreHorizontal size={18} /><span className="shell-nav-label">更多</span>{moreOpen ? <ChevronDown className="wn-tail" size={14} /> : <ChevronRight className="wn-tail" size={14} />}</button>{moreOpen && <div id="wn-more" className="wn-subnav">{item('background', '背景与方向', '想做的事与突破点', <Target size={17} />)}{item('history', '历史记录', '对话记录', <History size={17} />)}{item('memory', '我的理解', '留下的理解', <Library size={17} />)}{item('appearance', '分身设置', '编辑分身', <Settings2 size={17} />)}</div>}</nav> : <p className="wn-empty shell-nav-label">先选择或建立一个分身。</p>}
            </section>
            <nav className="wn-nav wn-global" aria-label="发现与创作">
                {heading('discover', '发现能力', discoverOpen, '发现与能力', <Compass size={18} />)}
                {discoverOpen && <div id="wn-discover" className="wn-subnav" aria-label="发现与能力入口">{item('market', '能力广场', '分身广场', <Compass size={17} />)}{item('capabilities', '已添加能力', '能力包', <Library size={17} />)}{item('purchases', '订单与试用', '我的已购与试用', <ShoppingBag size={17} />)}</div>}
                {item('creations', '我的创作', '我的创作', <PenLine size={18} />)}
            </nav>
            {mode === 'creator' && <section className="wn-section wn-creator" aria-label="创作者工作区">
                {heading('creator', '制作与销售', creatorOpen, '创作者工作区', <Store size={18} />)}
                {creatorOpen && <nav id="wn-creator" className="wn-subnav" aria-label="制作与销售入口">{item('creator', '制作能力包', '创作者工作室', <WandSparkles size={17} />)}{item('sales', '上架与销售', '创作者销售管理', <Store size={17} />)}</nav>}
            </section>}
        </div>
        <footer className="wn-footer">
            {heading('utility', '账户与帮助', utilityOpen, '数据与帮助', <UserRound size={18} />)}
            {utilityOpen && <nav id="wn-utility" className="wn-nav wn-account-menu" aria-label="记录与设置">{item('profiles', '个人资料', '我的资料', <UserRound size={17} />)}{item('usage', 'AI用量与预算', 'AI用量与预算', <Settings2 size={17} />)}{item('backup', '备份与恢复', '私密备份与恢复', <Download size={17} />)}{item('trash', `回收站${trashCount ? '（' + trashCount + '）' : ''}`, '分身回收站', <Trash2 size={17} />)}{item('help', '帮助', '说明与帮助', <CircleHelp size={17} />)}</nav>}
            <div className="cp-mode-controls wn-modes" aria-label="账户使用模式"><button type="button" title="用户模式：使用自己的分身" aria-label="用户模式" aria-pressed={mode === 'user'} onClick={() => props.onModeChange('user')}><UserRound size={15} /><span className="shell-nav-label">用户</span></button><button type="button" title="创作者模式：制作与销售自己的能力" aria-label="创作者模式" aria-pressed={mode === 'creator'} onClick={() => props.onModeChange('creator')}><PenLine size={15} /><span className="shell-nav-label">创作者</span></button></div>
        </footer>
    </aside>;
}
