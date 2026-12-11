'use client';

import {useEffect, useRef, useState} from 'react';
import type {ReactNode} from 'react';
import type {OriginProfile, SelfWorkspace, StudioWorld} from '../lib/studio-types';
import type {Self} from '../lib/world-types';

export type ProfileAccessChanges = Partial<SelfWorkspace> & {
  boundaryReview?: {baseBoundaries: string[]; keep: string[]};
};
type Baseline = {workspaceVersion: number; selfVersion: number};
interface Props {
  world: StudioWorld;
  workspace: SelfWorkspace | null;
  save: (changes: ProfileAccessChanges, baseline?: Baseline) => Promise<unknown>;
  notify: (message: string) => void;
  onBoundaryHelp?: () => void;
  refresh?: () => Promise<StudioWorld>;
}
type Review = {
  scopeKey: string;
  action: 'link' | 'unlink' | 'review';
  from: OriginProfile | null;
  to: OriginProfile | null;
  baseline: Baseline;
  originalBoundaries: string[];
  legacy: boolean;
  profileContextVersion: number;
};
type BoundarySelf = Self & {boundaryContractVersion?: 1; legacyBoundaries?: string[]};
const sameValue = (a: unknown, b: unknown): boolean => {const normalize = (value: unknown): unknown => Array.isArray(value) ? value.map(normalize) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).sort(([left],[right]) => left.localeCompare(right)).map(([key, item]) => [key, normalize(item)])) : value;return JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));};
const copyProfile = (profile: OriginProfile | null): OriginProfile | null => profile ? JSON.parse(JSON.stringify(profile)) : null;
const fields: Array<[keyof OriginProfile, string]> = [
  ['roles', '身份'], ['stage', '目前阶段'], ['region', '地区'], ['interests', '关心的方向'],
  ['strengths', '已有条件与资源'], ['constraints', '这份资料中的保留条件'], ['about', '本人补充原文'],
];

function Snapshot({profile, title, open = false}: {profile: OriginProfile | null; title: string; open?: boolean}) {
  return <details className="st-profile-snapshot" open={open}>
    <summary>{title}：{profile ? `${profile.label} · 第${profile.version}版` : '不使用个人资料'}</summary>
    {profile ? <>
      <p className="st-subtle">以下是这一版完整原文。原件更新不会自动替换分身已使用的版本；本次变更要确认保存后才生效。</p>
      <dl>{fields.map(([key, label]) => {
        const value = profile[key], text = Array.isArray(value) ? value.join('、') : typeof value === 'string' ? value : '';
        return <div key={key}><dt>{label}</dt><dd style={{whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'}}>{text || '未填写'}</dd></div>;
      })}<div><dt>交流偏好</dt><dd>{{natural: '自然交流', concise: '简洁一些', gentle: '温和一些'}[profile.communication]}</dd></div></dl>
      <h4>本人确认的文件文字 · {profile.documents.length}份</h4>
      {!profile.documents.length && <p>没有包含文件文字。</p>}
      {profile.documents.map(document => <details key={document.id}>
        <summary>{document.name} · {document.characters}字</summary>
        <p className="st-subtle">只包括本人预览确认的文字；不代表原始文件、扫描图片或未提供的全文。</p>
        <p style={{whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'}}>{document.text}</p>
      </details>)}
    </> : <p>此项表示不使用个人资料库。原件和各自记录仍保留；拟变更要确认保存后才生效。</p>}
  </details>;
}

/** A profile authorization is an explicit scoped edit, never a chat or search action. */
export function ProfileAccess(props: Props) {
  const scopeKey = `${props.world.ownerKey}:${props.world.generation}:${props.workspace?.selfId ?? 'none'}:${props.workspace?.id ?? 'none'}`;
  return <ScopedProfileAccess key={scopeKey} {...props} scopeKey={scopeKey}/>;
}
function ScopedProfileAccess({world, workspace, save, notify, onBoundaryHelp, refresh, scopeKey}: Props & {scopeKey: string}) {
  const profiles = world.profiles ?? [];
  const actor = world.selves.find(self => self.id === workspace?.selfId) as BoundarySelf | undefined;
  const life = useRef({alive: true, sequence: 0, locked: false});
  const [review, setReview] = useState<Review | null>(null);
  const [keep, setKeep] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const [checking, setChecking] = useState(false);
  const [folded, setFolded] = useState(false);
  const [recheckRequired, setRecheckRequired] = useState(false);
  const frozen = useRef<{review: Review; keep: string[]} | null>(null);
  useEffect(() => {
    const lease = life.current;lease.alive = true;
    return () => {lease.alive = false; lease.sequence++; lease.locked = false;};
  }, []);
  const ownReview = review?.scopeKey === scopeKey ? review : null;
  const legacy = Boolean(actor && actor.boundaryContractVersion !== 1 && actor.boundaries.length > 0);
  const currentProfile = workspace?.profileSnapshot ?? null;
  const currentMaster = profiles.find(profile => profile.id === workspace?.profileId);
  const begin = (to: OriginProfile | null, action: Review['action']) => {
    if (!workspace || !actor || life.current.locked || frozen.current || !life.current.alive) return;
    life.current.sequence++;
    setError(''); setKeep([]); setUncertain(false); setFolded(false); setRecheckRequired(false); frozen.current = null;
    setReview({scopeKey, action, from: copyProfile(currentProfile), to: copyProfile(to),
      baseline: {workspaceVersion: workspace.version, selfVersion: actor.version},
      originalBoundaries: [...actor.boundaries], legacy, profileContextVersion: workspace.profileContextVersion ?? 1});
  };
  const currentFromMatches = ownReview && workspace &&
    (ownReview.from?.id ?? null) === workspace.profileId &&
    (ownReview.from?.version ?? null) === workspace.profileVersion;
  const targetMatches = !ownReview?.to || ownReview.action === 'review' ||
    profiles.some(profile => profile.id === ownReview.to?.id && profile.version === ownReview.to?.version);
  const outdated = Boolean(ownReview && (!workspace || !actor ||
    workspace.version !== ownReview.baseline.workspaceVersion || actor.version !== ownReview.baseline.selfVersion ||
    !currentFromMatches || !targetMatches));
  const confirmReview = async () => {
    const selected = ownReview;
    if (!selected || life.current.locked || frozen.current || outdated || uncertain || recheckRequired || !life.current.alive) return;
    life.current.locked = true; setBusy(true); setError('');
    frozen.current = {review: selected, keep: [...keep]};
    const sequence = ++life.current.sequence;
    const valid = () => life.current.alive && life.current.sequence === sequence;
    const changes: ProfileAccessChanges = {profileId: selected.to?.id ?? null, profileVersion: selected.to?.version ?? null,
      ...(selected.legacy ? {boundaryReview: {baseBoundaries: [...selected.originalBoundaries], keep: [...keep]}} : {})};
    try {
      await save(changes, selected.baseline);
      if (!valid()) return;
      setReview(null); setKeep([]); frozen.current = null; setUncertain(false); setRecheckRequired(false);
      notify(selected.action === 'unlink' ? '已解除这份资料。后续回答不再使用它，原件和历史仍保留。' :
        selected.action === 'review' ? '已核对历史条件；只有本人明确保留的条件继续使用。' : '已把核对后的资料版本交给这个分身，其他分身不变。');
    } catch (cause) {
      if (valid()) {
        const status = Number((cause as {status?: number})?.status);
        const definitive = Number.isInteger(status) && status >= 400 && status < 500 && ![408, 425, 429].includes(status);
        if (definitive) {frozen.current = null; setUncertain(false); setRecheckRequired(status === 409);}
        else setUncertain(true);
        setError(`${definitive ? '本次未应用' : '保存结果尚不确定，可能已经保存'}：${cause instanceof Error ? cause.message : '请检查连接。'} ${definitive ? status === 409 ? '请先核对当前授权，再重新选择。' : '本次选择仍保留，可以修改后重新提交。' : '原选择已冻结，不会重发。请先只读核对当前授权；收起不是撤回。'}`);
      }
    } finally {if (valid()) {life.current.locked = false; setBusy(false);}}
  };


  const checkCurrent = async () => {
    const expected = frozen.current ?? (ownReview ? {review: ownReview, keep: [...keep]} : null);
    if (!expected || !refresh || life.current.locked || !life.current.alive) return;
    life.current.locked = true; setChecking(true); setError('正在只读核对当前授权，不会重新提交。');
    const sequence = ++life.current.sequence;
    const valid = () => life.current.alive && life.current.sequence === sequence;
    try {
      const fresh = await refresh();
      if (!valid()) return;
      const selection = expected.review;
      if (fresh.ownerKey !== world.ownerKey || fresh.generation !== world.generation) throw new Error('账号或资料代际已经改变，旧选择没有载入。');
      const current = (fresh.workspaces ?? []).find(item => item.id === workspace?.id && item.selfId === workspace?.selfId);
      const self = fresh.selves.find(item => item.id === workspace?.selfId) as BoundarySelf | undefined;
      const bindingChanged = (selection.from?.id ?? null) !== (selection.to?.id ?? null) || (selection.from?.version ?? null) !== (selection.to?.version ?? null);
      const expectedEpoch = selection.profileContextVersion + (bindingChanged || selection.legacy ? 1 : 0);
      const matched = Boolean(current && self && current.version >= selection.baseline.workspaceVersion + 1 && self.version >= selection.baseline.selfVersion + 1 &&
        current.profileId === (selection.to?.id ?? null) && current.profileVersion === (selection.to?.version ?? null) &&
        (current.profileContextVersion ?? 1) === expectedEpoch && sameValue(current.profileSnapshot, selection.to) &&
        (!selection.legacy || self.boundaryContractVersion === 1) && sameValue(self.boundaries, selection.legacy ? expected.keep : selection.originalBoundaries));
      if (matched) {
        setReview(null); setKeep([]); setUncertain(false); setRecheckRequired(false); frozen.current = null; setError('');
        notify('当前授权已核对，与这次选择一致。没有重新提交。');
      } else {
        setRecheckRequired(true);
        setError(uncertain ? '当前授权与冻结选择不一致，保存结果仍未知。原选择保留；可能存在尚未完成的请求，请勿当作未保存或自动重发。' : '当前授权与原选择不同，较新资料没有被覆盖。原选择保留，请取消后按当前版本重新核对。');
      }
    } catch (cause) {
      if (valid()) setError(`当前授权核对未完成：${cause instanceof Error ? cause.message : '请稍后再核对。'} 原选择保留，不会重新提交。`);
    } finally {if (valid()) {life.current.locked = false; setChecking(false);}}
  };

  if (!workspace || !actor) return <section className="st-form-section" aria-label="当前分身的资料授权">
    <h3>先保存原始资料，稍后再选择交给谁</h3><p>当前没有已启用资料库的分身。下方个人资料不会因此自动交给任何分身。</p>
  </section>;
  return <section className="st-form-section" aria-label="当前分身的资料授权" data-unsaved={ownReview ? 'true' : undefined}>
    <h3>给“{actor.name}”的个人资料</h3>
    <p>{currentProfile ? `正在使用“${currentProfile.label}”第${workspace.profileVersion}版。` : '目前没有关联个人资料。'}聊天、材料和你单独填写的方向各自保留。</p>
    {currentMaster && currentMaster.version !== workspace.profileVersion && <p className="st-info">原始资料已更新到第{currentMaster.version}版；这个分身仍使用你之前授权的第{workspace.profileVersion}版。</p>}
    <Snapshot profile={currentProfile} title="查看当前授权原文"/>
    {legacy ? <div className="st-warning">
      <strong>有一组历史生活条件，来源未记录</strong>
      <p>它们可能来自旧资料，也可能由本人另行填写。系统不会猜测来源，也不会把这组未核对条件用于后续回答。请明确选择哪些仍要单独保留。</p>
      <ButtonLike disabled={busy || Boolean(ownReview)} onClick={() => begin(currentProfile, 'review')}>核对历史条件</ButtonLike>
    </div> : <details className="st-profile-snapshot"><summary>本人单独保留的生活条件 · {actor.boundaries.length}条</summary>
      {actor.boundaries.length ? <ul>{actor.boundaries.map((condition, index) => <li key={index}>{condition}</li>)}</ul> : <p>没有单独保留的条件。</p>}
      {onBoundaryHelp && <ButtonLike disabled={busy} onClick={onBoundaryHelp}>编辑单独保留的条件</ButtonLike>}
    </details>}
    {!!actor.legacyBoundaries?.length && <details className="st-profile-snapshot"><summary>已停用的历史条件 · {actor.legacyBoundaries.length}条</summary><p>保留作历史核对，不继续供给。</p><ul>{actor.legacyBoundaries.map((condition, index) => <li key={index}>{condition}</li>)}</ul></details>}
    {!ownReview && <div className="st-actions">
      {profiles.map(profile => {
        const same = workspace.profileId === profile.id && workspace.profileVersion === profile.version;
        return <ButtonLike key={profile.id} disabled={busy || checking || same} onClick={() => begin(profile, 'link')}>
          {same ? `正在使用：${profile.label} · 第${profile.version}版` : workspace.profileId === profile.id ? `核对并更新到第${profile.version}版` : `选择“${profile.label}”`}
        </ButtonLike>;
      })}
      {currentProfile && <ButtonLike disabled={busy || checking} onClick={() => begin(null, 'unlink')}>解除这份资料</ButtonLike>}
    </div>}
    {ownReview && <section className="st-profile-review" aria-label="核对本次资料变更">
      <h4>{ownReview.action === 'unlink' ? '解除前，核对本条授权' : ownReview.action === 'review' ? '哪些历史条件还要保留？' : '核对要交给这个分身的版本'}</h4>
      {folded && <p>本次待核对的原资料、目标版本与条件选择仍保留在当前页面。</p>}
      {!folded && <><Snapshot profile={ownReview.from} title="原来"/>
      <Snapshot profile={ownReview.to} title="确认后" open/>
      {ownReview.legacy ? <fieldset><legend>本人明确要单独保留的历史条件（可一条不选）</legend>
        <p>没有选择的条件不再用于后续回答，原文仍保留。选择一条，表示本人现在明确授权它作为独立条件继续使用。</p>
        {!ownReview.originalBoundaries.length && <p>历史条件为空，可以直接确认。</p>}
        {ownReview.originalBoundaries.map((condition, index) => <label className="st-check" key={index}><input type="checkbox" checked={keep.includes(condition)} disabled={busy || checking || outdated || uncertain || recheckRequired} onChange={event => {if(life.current.locked || frozen.current || !life.current.alive)return;setKeep(event.target.checked ? [...keep, condition] : keep.filter(value => value !== condition));}}/><span>{condition}</span></label>)}
      </fieldset> : <div><h4>本人单独保留的条件不变</h4>{ownReview.originalBoundaries.length ? <ul>{ownReview.originalBoundaries.map((condition, index) => <li key={index}>{condition}</li>)}</ul> : <p>没有单独保留的条件。</p>}</div>}
      <p className="studio-reading-note">本次只影响“{actor.name}”。原资料及旧聊天保留作历史，后续回答不再使用旧资料及关联的旧理解；已独立授权的公开材料和本人填写的方向不自动删除。这里保存不会发送聊天或公开查找。</p>
      </>}
      {outdated && <p role="alert" className="st-error">{uncertain?'资料或分身已有新版本，原选择保持冻结。请先核对当前授权，不会覆盖较新修改。':'资料或分身已有新版本，本次选择仍保留。请取消后重新核对，避免覆盖较新修改。'}</p>}
      <div className="st-actions">
        {!uncertain && !recheckRequired && <ButtonLike disabled={busy || checking || outdated} primary onClick={() => void confirmReview()}>{busy ? '正在保存本条授权…' : error ? '重新提交本次选择' : ownReview.action === 'unlink' ? '确认解除这份资料' : '确认本次选择'}</ButtonLike>}
        {(uncertain || recheckRequired) && <ButtonLike disabled={busy || checking || !refresh} onClick={() => void checkCurrent()}>{checking ? '正在核对当前授权…' : '核对当前授权'}</ButtonLike>}
        {uncertain ? <ButtonLike disabled={busy || checking} onClick={() => {if(life.current.locked || !life.current.alive)return;setFolded(!folded);}}>{folded ? '展开本次待核对选择' : '收起，稍后核对'}</ButtonLike> : <ButtonLike disabled={busy || checking} onClick={() => {if(life.current.locked || frozen.current || !life.current.alive)return;life.current.sequence++; setReview(null); setKeep([]); frozen.current = null; setError(''); setRecheckRequired(false);}}>取消，保持原样</ButtonLike>}
      </div>
      {uncertain && !refresh && <p>当前不能直接核对，请刷新页面后查看服务器当前授权；本页不会重新提交。收起或离开不代表撤回。</p>}
    </section>}
    {error && <p role="alert" className="st-error">{error}</p>}
  </section>;
}
function ButtonLike({children, disabled, primary, onClick}: {children: ReactNode; disabled?: boolean; primary?: boolean; onClick: () => void}) {
  return <button type="button" disabled={disabled} className={`st-btn${primary ? ' primary' : ''}`} onClick={onClick}>{children}</button>;
}
