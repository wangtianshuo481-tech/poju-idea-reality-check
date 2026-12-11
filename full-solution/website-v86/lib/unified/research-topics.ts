// Discovery aliases, not translations of a record or evidence of institutional capability.
// Optical vocabulary cross-checked against Hamamatsu's Japanese optical-sensors catalogue (2026-11-20).
const groups=[
 ['光传感器','光感测器','光感測器','光センサ','光センサー','光検出器','光检测器','photodetector','photodetectors','photosensor','optical sensor','optical sensors'],
 ['有机半导体','有機半導體','有機半導体','organic semiconductor','organic semiconductors'],
 ['有机晶体管','有機晶體管','有機トランジスタ','organic transistor','organic transistors'],
 ['太阳能电池','太陽能電池','太陽電池','solar cell','solar cells','photovoltaic'],
 ['等离子体激元','電漿子','プラズモン','plasmon','plasmonics'],
] as const;
const fold=(s:string)=>s.normalize('NFKC').toLocaleLowerCase().trim();
export function researchTopicQuery(input:string){
 let remainder=fold(input);const found:{input:string;forms:string[]}[]=[];
 for(const forms of groups){const matches=[...forms].sort((a,b)=>b.length-a.length).find(form=>{const at=remainder.indexOf(fold(form));if(at<0)return false;return !(/[a-z]/i.test(form[0])&&/[a-z0-9]/i.test(remainder[at-1]??''))&&!(/[a-z]/i.test(form.at(-1)??'')&&/[a-z0-9]/i.test(remainder[at+form.length]??''));});if(matches){found.push({input:matches,forms:[...new Set(forms.map(fold))]});remainder=remainder.replace(fold(matches),' ').trim();}}
 return{remainder,groups:found,mode:found.length?'direction_candidates':'name_or_keyword',expandedTerms:found.flatMap(g=>g.forms)};
}
