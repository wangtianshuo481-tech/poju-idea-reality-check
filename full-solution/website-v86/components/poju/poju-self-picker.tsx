'use client';
// Which self a platform method is added to. Adding a method needs a self on the server (it is enabled in that self's
// chat as well), so the page shows the choice instead of quietly using the first self.
// Interface language: t() as the 破局AI shell registers it (registerPageI18n in poju-api); this file has no imports
// besides React so tests can render it on its own, and then shows the Chinese source.
import type {StudioWorld} from '../../lib/studio-types';
import type {PageI18n} from './poju-api';

const t=(src:string,vars?:Record<string,string>)=>(globalThis as {__pojuI18n?:PageI18n}).__pojuI18n?.t(src,vars)??(vars?src.replace(/\{(\w+)\}/g,(w,n:string)=>vars[n]??w):src);

/** The self a method would be added to: the one picked, else the one linked to the task, else the only/first one. */
export function installSelf(world:Pick<StudioWorld,'selves'>,picked?:string|null,linked?:string|null){
 const selves=world.selves??[];return selves.find(s=>s.id===picked)??selves.find(s=>s.id===linked)??selves[0]??null;
}

export function SelfPicker({world,value,onChange,disabled}:{world:Pick<StudioWorld,'selves'>;value:string|null;onChange:(id:string)=>void;disabled?:boolean}){
 const selves=world.selves??[];if(!selves.length)return null;
 const self=selves.find(s=>s.id===value)??selves[0];
 return <p className="pj-muted pj-self-picker">{selves.length>1?<label>{t('加入到')} <select aria-label={t('加入到哪个分身')} value={self.id} disabled={disabled} onChange={e=>onChange(e.target.value)}>{selves.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>:t('加入到“{name}”',{name:self.name})}{t('。加入后，这个方法也会在该分身的聊天里启用。')}</p>;
}
