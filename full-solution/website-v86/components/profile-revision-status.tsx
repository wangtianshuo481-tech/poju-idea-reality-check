'use client';
import type {OriginProfile,SelfWorkspace,StudioWorld} from '../lib/studio-types';

export function profileDistribution(world:StudioWorld,profile:Pick<OriginProfile,'id'|'version'>){
 return (world.workspaces??[]).filter(workspace=>workspace.profileId===profile.id).flatMap(workspace=>{
  const actor=world.selves.find(value=>value.id===workspace.selfId);
  return actor?[{selfId:actor.id,name:actor.name,authorizedVersion:workspace.profileVersion,currentVersion:profile.version,outdated:workspace.profileVersion!==profile.version}]:[];
 });
}

/** The master and each explicitly authorized copy have separate versions. */
export function ProfileRevisionNotice({world,workspace,onReview}:{world:StudioWorld;workspace:SelfWorkspace;onReview:()=>void}){
 const original=(world.profiles??[]).find(profile=>profile.id===workspace.profileId);
 if(!original||workspace.profileVersion===null||original.version<=workspace.profileVersion)return null;
 return <aside className="st-info" aria-label="个人资料有新版">
  <strong>本分身使用资料第{workspace.profileVersion}版；原资料已有第{original.version}版。</strong>
  <p>原件已保存，尚未更新这个分身。核对差异并确认后才使用新版，聊天和旧稿保留。</p>
  <button type="button" className="studio-text-btn" onClick={onReview}>核对资料更新</button>
 </aside>;
}

export function ProfileDistributionStatus({world,profile,onReviewSelf}:{world:StudioWorld;profile:Pick<OriginProfile,'id'|'version'>;onReviewSelf?:(id:string)=>void}){
 const bindings=profileDistribution(world,profile);
 if(!bindings.length)return <p className="st-subtle">这份原资料尚未交给任何分身。</p>;
 return <section aria-label="各分身获准的资料版本">
  <p>原资料第{profile.version}版已保存。各分身继续使用本人此前确认的版本：</p>
  <ul>{bindings.map(binding=><li key={binding.selfId}>
   {binding.name}：第{binding.authorizedVersion}版 · {binding.outdated?'尚未更新':'已使用此版'}
   {binding.outdated&&onReviewSelf&&<button type="button" className="studio-text-btn" onClick={()=>onReviewSelf(binding.selfId)}>核对这个分身</button>}
  </li>)}</ul>
  <small>更新原资料不会自动扩大共享范围，也不代表AI已经读取。</small>
 </section>;
}
