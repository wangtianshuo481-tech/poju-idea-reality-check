'use client';

import {useState} from 'react';
import type {ReactNode, KeyboardEvent} from 'react';
import {Check, Plus, X} from 'lucide-react';
import type {OriginProfile} from '../lib/studio-types';
import {ROLE_CHOICES, STAGE_CHOICES, INTEREST_CHOICES, RESOURCE_CHOICES, CONSTRAINT_CHOICES} from '../lib/studio-types';

/** The existing persisted fields, without adding a second profile contract. */
export type ProfileFormValue = Omit<OriginProfile, 'id' | 'version' | 'createdAt' | 'updatedAt'>;

interface ProfileChoicesProps {
  label: string;
  options: string[];
  value: string[];
  onChange: (value: string[]) => void;
  maxLength: number;
  placeholder: string;
}

/** Common choices are suggestions; saved custom entries remain selectable. */
export function ProfileChoices({label, options, value, onChange, maxLength, placeholder}: ProfileChoicesProps) {
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const all = [...new Set([...options, ...value])];
  const add = () => {
    const next = input.trim();
    if (!next) { setError('先写一项你自己的内容，再添加。'); return; }
    if (next.length > maxLength) { setError(`这一项最多${maxLength}字，请缩短后添加。`); return; }
    if (value.includes(next)) { setError('这一项已经选中，不用重复添加。'); return; }
    if (value.length >= 12) { setError('这一类最多保留12项。可以先移除一项，或写在下方自由补充中。'); return; }
    onChange([...value, next]);
    setInput('');
    setError('');
  };
  const toggle = (item: string) => {
    if (value.includes(item)) {
      onChange(value.filter(x => x !== item));
      setError('');
      return;
    }
    if (value.length >= 12) { setError('这一类最多保留12项。可以先移除一项，或写在下方自由补充中。'); return; }
    onChange([...value, item]);
    setError('');
  };
  const enter = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); add(); }
  };
  return <fieldset className="st-choices profile-custom-choices" data-unsaved={input?'true':undefined}>
    <legend>{label}（选填）</legend>
    <p className="st-subtle">下面只是常见选项，可以不选，也可以添加自己的内容。</p>
    <div>{all.map(item => {
      const selected = value.includes(item), custom = !options.includes(item);
      return <button type="button" key={item} aria-pressed={selected}
        aria-label={`${selected ? '移除' : '选择'}${label}：${item}`}
        title={custom ? '你添加的内容，可以点击移除' : undefined}
        onClick={() => toggle(item)}>
        {selected && <Check size={13}/>}<span>{item}</span>{custom && selected && <X size={12}/>}
      </button>;
    })}</div>
    <label className="st-field" style={{marginTop: 14, marginBottom: 8}}>
      <span>自己填写{label}</span>
      <input type="text" value={input} maxLength={maxLength} placeholder={placeholder}
        onChange={e => {setInput(e.target.value); setError('');}} onKeyDown={enter}/>
    </label>
    <div className="st-actions" style={{justifyContent: 'space-between', alignItems: 'center'}}>
      <button type="button" className="st-btn" onClick={add} disabled={!input.trim()}><Plus size={15}/>添加这一项</button>
      <small className="st-subtle">{input?'这项还未加入，请先点“添加这一项” · ':''}已选{value.length} / 12项</small>
    </div>
    {error && <p className="st-error" role="alert">{error}</p>}
  </fieldset>;
}

export function ProfileFields({value, onChange, documentsSection}: {
  value: ProfileFormValue;
  onChange: (value: ProfileFormValue) => void;
  documentsSection: ReactNode;
}) {
  const change = <K extends keyof ProfileFormValue>(key: K, next: ProfileFormValue[K]) => onChange({...value, [key]: next});
  const customStage = STAGE_CHOICES.includes(value.stage) ? '' : value.stage;
  return <div className="profile-freeform-fields">
    <p className="st-info">这些问题都可以跳过。常见选项不是全部，你可以只写自己的话，也能以后再补。</p>
    <label className="st-field"><span>这份资料叫什么</span>
      <input value={value.label} maxLength={50} placeholder="例如：我的资料、工作中的我" onChange={e => change('label', e.target.value)}/>
      <small>可以只用一份资料，也可以按不同身份分别保存。</small>
    </label>
    <label className="st-field"><span>自由补充：你想让分身了解什么（选填）</span>
      <textarea value={value.about} maxLength={1600} rows={5} onChange={e => change('about', e.target.value)}
        placeholder="可以写自己的经历、想做的事、正在考虑的方向，或暂时不想改变的条件。不用先把自己整理成完整的自我介绍。"/>
      <small>{value.about.length} / 1600字。这里只记录你明确填写的内容，不替你定义身份或作决定。</small>
    </label>
    <ProfileChoices label="身份" options={ROLE_CHOICES} value={value.roles} onChange={v => change('roles', v)} maxLength={50} placeholder="例如：博士在读、兼职设计师，或你自己的说法"/>
    <fieldset className="st-choices"><legend>现在想从哪里开始（选填）</legend>
      <p className="st-subtle">可选一个常见方向，也可以在下面自己写。再次点击已选项可以取消。</p>
      <div>{STAGE_CHOICES.map(stage => <button type="button" key={stage} aria-pressed={value.stage === stage} onClick={() => change('stage', value.stage === stage ? '' : stage)}>{value.stage === stage && <Check size={13}/>}<span>{stage}</span></button>)}</div>
      <label className="st-field" style={{marginTop: 14}}><span>自己填写现在的阶段或关注点</span>
        <input value={customStage} maxLength={70} placeholder="例如：想了解毕业后的选择，但还没有决定" onChange={e => change('stage', e.target.value)}/>
      </label>
    </fieldset>
    <ProfileChoices label="关心的方向" options={INTEREST_CHOICES} value={value.interests} onChange={v => change('interests', v)} maxLength={70} placeholder="例如：材料研究、游戏开发、升学或任何你关心的方向"/>
    <ProfileChoices label="已有经验和资源" options={RESOURCE_CHOICES} value={value.strengths} onChange={v => change('strengths', v)} maxLength={100} placeholder="例如：会日语、有实验经验、每周能抽出两小时"/>
    <ProfileChoices label="想保留的条件" options={CONSTRAINT_CHOICES} value={value.constraints} onChange={v => change('constraints', v)} maxLength={150} placeholder="例如：暂时不离职、不想搬家、现在只了解不决定"/>
    <label className="st-field"><span>所在地区（选填）</span>
      <input value={value.region} maxLength={80} placeholder="例如：日本，或暂不填写" onChange={e => change('region', e.target.value)}/>
    </label>
    <label className="st-field"><span>你喜欢怎样说话</span>
      <select value={value.communication} onChange={e => change('communication', e.target.value as ProfileFormValue['communication'])}>
        <option value="natural">自然一点，跟着话题走</option>
        <option value="concise">简短直接</option>
        <option value="gentle">慢一点，温和一些</option>
      </select>
    </label>
    {documentsSection}
  </div>;
}
