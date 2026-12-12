
const T=window.TEST;let step=0;const ans={};
const app=document.getElementById('app');
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function branch(){const v=ans[T.discriminator];return T.branches.find(b=>b.when&&b.when.equals===v)||T.defaultBranch}
function render(){
 if(step>=T.fields.length)return result();
 const f=T.fields[step];
 let h=`<div class="bar"><i style="width:${step/T.fields.length*100}%"></i></div><small>第 ${step+1} / ${T.fields.length} 题 · 都可以跳过，答案只留在你的手机里，不上传</small><h2>${esc(f.label)}</h2><p class="hint">${esc(f.hint||'')}</p>`;
 if(f.type==='select'){h+=f.options.map(o=>`<button class="opt${ans[f.key]===o.value?' sel':''}" data-v="${esc(o.value)}">${esc(o.label)}</button>`).join('')}
 else if(f.type==='number'){h+=`<input id="in" type="number" inputmode="decimal" value="${esc(ans[f.key]||'')}">`}
 else{h+=`<textarea id="in" placeholder="写一句就行，也可以空着">${esc(ans[f.key]||'')}</textarea>`}
 h+=`<div class="row">${step?'<button class="btn ghost" id="back">上一步</button>':''}<button class="btn" id="next">${step===T.fields.length-1?'看结果':'下一步'}</button></div>`;
 app.innerHTML=h;window.scrollTo(0,0);
 app.querySelectorAll('.opt').forEach(b=>b.onclick=()=>{ans[f.key]=b.dataset.v;step++;render()});
 const back=document.getElementById('back');if(back)back.onclick=()=>{save();step--;render()};
 document.getElementById('next').onclick=()=>{save();step++;render()};
 function save(){const i=document.getElementById('in');if(i)ans[f.key]=i.value.trim()}
}
function result(){
 const b=branch();
 const mine=T.fields.filter(f=>ans[f.key]).map(f=>{
   let v=ans[f.key];if(f.type==='select'){const o=f.options.find(o=>o.value===v);v=o?o.label:v}
   return `<p><b>${esc(f.label)}</b><br>${esc(v)}</p>`}).join('');
 app.innerHTML=`<div class="bar"><i style="width:100%"></i></div>
 <div class="res"><small>自测结果 · 按你自己的选择分流</small><h2>${esc(b.title)}</h2>
 <p>${esc(b.interpretation)}</p>
 <p class="k">下一步只做这一件</p><p>${esc(b.nextAction)}</p>
 <p class="k">要核实的证据</p><p>${esc(b.evidence)}</p>
 <p class="k">什么时候先停</p><p>${esc(b.stopWhen)}</p>
 <p class="k">做完回来问自己</p><p>${esc(T.reviewQuestion)}</p></div>
 ${mine?`<h2>你写下的</h2>${mine}`:''}
 <div class="note"><b>照实说：</b>这是自测，不查外部事实，结果只来自你自己的选择；这套测试未经真人效果验证。${T.limitations.map(esc).join(' ')}</div>
 <h2>想要有人替你去查真的？</h2>
 <p>破局免费诊断：把想法、文件或网站交过来，我们去查外部证据和反面证据，告诉你能不能干、卡在哪一环。免费第一轮，名额有限。</p>
 <div class="row"><a class="btn" href="https://tally.so/r/e5646Q">交免费诊断</a></div>
 <div class="row"><button class="btn ghost" style="flex:1" id="copy">复制结果（含本页链接）</button><button class="btn ghost" style="flex:1" id="again">重新测</button></div>
 <p><a href="../">← 全部 70 个测试</a></p>`;
 window.scrollTo(0,0);
 document.getElementById('again').onclick=()=>{step=0;render()};
 document.getElementById('copy').onclick=async e=>{
   const t=`我做了一个免费自测：【${T.title}】\n按我自己的选择，分流到：${b.title}\n${b.interpretation}\n下一步只做这一件：${b.nextAction}\n要核实：${b.evidence}\n什么时候先停：${b.stopWhen}\n${location.href}\n（AI 生成的自测，不查外部事实，未经真人效果验证；这不是对任何人的结论，复制内容不含我填写的文字）`;
   try{await navigator.clipboard.writeText(t);e.target.textContent='已复制 ✓'}catch(_){e.target.textContent='复制失败，长按文字复制'}};
}
render();
