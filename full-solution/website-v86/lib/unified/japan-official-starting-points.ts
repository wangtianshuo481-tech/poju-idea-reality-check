// Curated official starting points, reviewed 2026-11-18. These are links, not admissions requirements.
// Kept separately from the learner's immutable Skill revision; no reference record or original text is rewritten.
import type {GuideLang} from './guide-methods';

const HOKKAIDO='F101110100010';
const points=[
 {url:'https://futuregrad.oia.hokudai.ac.jp/admissions/admissions-info/',
  title:{zh:'北海道大学：各研究科官方招生目录',ja:'北海道大学：各大学院の入試情報',en:'Hokkaido University: graduate admissions directory'},
  scope:{zh:'全校研究科入口；需进一步选择研究科和目标年度的募集要项。',ja:'各大学院への入口。志望する大学院と対象年度の募集要項を選びます。',en:'University-wide directory. Select the graduate school and guidelines for the intended intake.'}},
 {url:'https://www2.sci.hokudai.ac.jp/gs/admission-guideline',
  title:{zh:'北海道大学理学院：募集要项',ja:'北海道大学理学院：募集要項',en:'Hokkaido University Graduate School of Science: admission guidelines'},
  scope:{zh:'理学院；包括物性物理学等方向。目标年度、课程和申请方式仍需核实。',ja:'理学院（物性物理学など）。対象年度・課程・選抜区分は別途確認が必要です。',en:'Graduate School of Science, including condensed matter physics. Intake, course and admission category remain to be verified.'}},
 {url:'https://www.eng.hokudai.ac.jp/graduate/examinfo/',
  title:{zh:'北海道大学工学院：招生信息',ja:'北海道大学工学院：入試情報',en:'Hokkaido University Graduate School of Engineering: admissions'},
  scope:{zh:'工学院；包括材料科学、应用物理等方向。目标年度、课程和申请方式仍需核实。',ja:'工学院（材料科学・応用物理学など）。対象年度・課程・選抜区分は別途確認が必要です。',en:'Graduate School of Engineering, including materials science and applied physics. Intake, course and admission category remain to be verified.'}},
 {url:'https://www.cse.hokudai.ac.jp/admission/',
  title:{zh:'北海道大学综合化学院：招生信息',ja:'北海道大学総合化学院：入試情報',en:'Hokkaido University Graduate School of Chemical Sciences and Engineering: admissions'},
  scope:{zh:'综合化学院；不等于全校招生要求。目标年度、课程和申请方式仍需核实。',ja:'総合化学院。全学共通の募集条件ではありません。対象年度・課程・選抜区分は別途確認が必要です。',en:'Graduate School of Chemical Sciences and Engineering, not university-wide requirements. Intake, course and admission category remain to be verified.'}},
] as const;

export function japanOfficialStartingPoints(schoolCode:string|null|undefined,lang:GuideLang){
 return schoolCode===HOKKAIDO?points.map(p=>({url:p.url,title:p.title[lang],scope:p.scope[lang],role:'admissions' as const,checkedOn:'2026-11-18'})):[];
}
export function japanOfficialSourceScope(url:string,lang:GuideLang):string|null{
 if(/^https?:\/\/www\.ist\.hokudai\.ac\.jp\/examinfo(?:\/|$)/i.test(url))return {
  zh:'仅信息科学院的招生入口，不适用于全校所有专业。',
  ja:'情報科学院の入試情報です。他の大学院に共通する募集条件ではありません。',
  en:'Admissions for the Graduate School of Information Science and Technology only, not every graduate school.',
 }[lang];
 return points.find(p=>p.url===url)?.scope[lang]??null;
}
