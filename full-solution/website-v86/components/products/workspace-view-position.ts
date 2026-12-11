/** Ephemeral view coordinates only; drafts and authority stay with their existing task stores. */
export type WorkspaceViewPosition={top:number;left:number;focusId:string|null;selection?:{start:number;end:number;direction:'forward'|'backward'|'none';top:number;left:number}};
const coordinate=(value:number)=>Number.isFinite(value)?Math.max(0,Math.trunc(value)):0;
export function captureWorkspacePosition(main:HTMLElement|null):WorkspaceViewPosition|null{
 if(!main)return null;
 const active=main.ownerDocument.activeElement as HTMLElement|null;
 const focusId=active&&main.contains(active)&&/^[A-Za-z][\w:.-]{0,127}$/.test(active.id)?active.id:null;
 const result:WorkspaceViewPosition={top:coordinate(main.scrollTop),left:coordinate(main.scrollLeft),focusId};
 if(focusId&&active&&(active.tagName==='TEXTAREA'||active.tagName==='INPUT')){
  const field=active as HTMLTextAreaElement;
  try{if(field.selectionStart!==null&&field.selectionEnd!==null)result.selection={start:coordinate(field.selectionStart),end:coordinate(field.selectionEnd),direction:field.selectionDirection??'none',top:coordinate(field.scrollTop),left:coordinate(field.scrollLeft)};}catch{/* Some input types do not expose a text selection. */}
 }
 return result;
}

/** Wait for the returned task's actual DOM, but never override new keyboard/pointer interaction. */
export function restoreWorkspacePosition(main:HTMLElement|null,saved:WorkspaceViewPosition|null):()=>void{
 if(!main)return()=>{};
 const doc=main.ownerDocument;
 const visibleChild=(element:Element|null):element is HTMLElement=>!!element&&element!==main&&main.contains(element)&&!!element.getClientRects().length;
 let yieldFocus=visibleChild(doc.activeElement),ownedFocus:HTMLElement|null=null;
 if(!yieldFocus)main.focus({preventScroll:true});
 if(!saved){main.scrollTo({top:0,left:0,behavior:'instant'});return()=>{};}
 let stopped=false,observer:MutationObserver|undefined,timer:ReturnType<typeof setTimeout>|undefined;
 const stop=()=>{if(stopped)return;stopped=true;observer?.disconnect();clearTimeout(timer);for(const event of ['keydown','pointerdown','wheel'])doc.removeEventListener(event,stop,true);};
 const attempt=()=>{
  if(stopped)return;
  if(!main.isConnected){stop();return;}
  // A task child may restore its own editor after its data arrives. Let that newer
  // focus/selection win instead of racing it with the shell's outer view cache.
  if(visibleChild(doc.activeElement)&&doc.activeElement!==ownedFocus)yieldFocus=true;
  main.scrollTo({top:saved.top,left:saved.left,behavior:'instant'});
  const target=saved.focusId?doc.getElementById(saved.focusId):null;
  if(saved.focusId&&!yieldFocus){
   if(!target||!main.contains(target)||!target.getClientRects().length||target.closest('[hidden],[inert]')||('disabled'in target&&target.disabled))return;
   target.focus({preventScroll:true});
   ownedFocus=target;
   if(saved.selection&&(target.tagName==='TEXTAREA'||target.tagName==='INPUT')){
    const field=target as HTMLTextAreaElement,selection=saved.selection;
    try{field.setSelectionRange(Math.min(selection.start,field.value.length),Math.min(selection.end,field.value.length),selection.direction);field.scrollTop=selection.top;field.scrollLeft=selection.left;}catch{/* Non-text inputs keep focus without a selection. */}
   }
   if(saved.top===0||main.scrollHeight>=saved.top+main.clientHeight)stop();
  }else if(saved.top===0||main.scrollHeight>=saved.top+main.clientHeight)stop();
 };
 attempt();
 if(!stopped){
  for(const event of ['keydown','pointerdown','wheel'])doc.addEventListener(event,stop,{capture:true,passive:true});
  if(typeof MutationObserver!=='undefined'){observer=new MutationObserver(attempt);observer.observe(main,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','inert','class','style']});}
  timer=setTimeout(stop,5000);
 }
 return stop;
}
