// Which product a shared page is shown in (2026-11-13). No styles, no data: the shared pages under components/unified
// import this to leave out buttons that only make sense when the three products are combined (/all).
import {createContext,useContext} from 'react';

export type ProductId='poju'|'teach'|'selves';
// Names: the v3 functional names (Three_Product_Handoff_v3 START_HERE: 功能名称用于界面和文档; the old 破局AI / 教学制作台 /
// 分身指导 stay only as routes and in earlier records). Taglines are the owner's own one-sentence descriptions.
export const PRODUCTS:Record<ProductId,{name:string;mark:string;path:string;tagline:string}>={
 poju:{name:'破局 Agent',mark:'破',path:'/poju',tagline:'分析当前困境、比较可行选择，和 Agent 一起找到可以先试的破局方案。'},
 teach:{name:'复盘与 Skill 制作 Agent',mark:'教',path:'/teach',tagline:'复盘经历、导入资料，通过持续对话制作和改进适合自己的 Skill。'},
 selves:{name:'学习与实践 Agent',mark:'行',path:'/selves',tagline:'根据目标、时间和 Skill 安排学习与实践，再根据真实结果调整。'},
};

/** Which product owns a hash route of the shared pages. 'any' = account pages every product shows itself; 'all' = a page
 *  that only exists in the earlier combined workspace. */
export function ownerOf(hash:string):ProductId|'any'|'all'{
 const h=hash.replace(/^#/,'');
 // not a page route (an empty hash, or an in-page anchor such as #section): stays where it is
 if(h===''||h==='/'||!h.startsWith('/')||/^\/settings(\/|$|\?)/.test(h))return'any';
 if(/^\/(growth|explore|methods)(\/|$|\?)/.test(h))return'poju';
 // 续五: #/refs — the teacher browsing the shared 日本升学 Skills to draft a practice from
 if(/^\/(studio|trial|refs|review-demo)(\/|$|\?)/.test(h))return'teach';
 // 技能 (#/library) installs published skills for one's own 分身, so it belongs to 分身指导; 续五: 准备日本升学 (#/japan) and
 // 用我的材料开始 (#/own) are the student's too (before, /selves sent them to the combined workspace)
 if(/^\/(act|paths|selves|inbox|library|learn|shared|try|japan|own)(\/|$|\?)/.test(h))return'selves';
 return'all';
}
export const ProductCtx=createContext<ProductId|'all'>('all');
export const WorkspaceCtx=createContext(false);
export const useUnifiedWorkspace=()=>useContext(WorkspaceCtx);
/** 'all' inside the earlier combined workspace; otherwise the product the page is shown in. */
export const useProduct=()=>useContext(ProductCtx);
