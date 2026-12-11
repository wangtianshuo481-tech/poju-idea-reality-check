// Complete official Hokkaido graduate-school directory reviewed 2026-11-18.
// 21 university groups expand into 23 admissions routes because law and economics have separate professional schools.
// Chinese labels are product translations. This catalogue records official starting points, never future intake requirements.
import type {GuideLang} from './guide-methods';

export const HOKKAIDO_APPLICATION_CATALOG = {
 "checkedOn": "2026-11-18",
 "officialGroupCount": 21,
 "pathCount": 23,
 "catalogSource": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/",
 "admissionsSource": "https://futuregrad.oia.hokudai.ac.jp/admissions/admissions-info/",
 "englishSource": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/?lang=en",
 "notes": [
  "Chinese labels are product translations, not claimed official Chinese institutional names.",
  "Law and economics groups each split academic and professional admissions routes; hence 21 official groups / 23 selectable paths.",
  "Health Sciences requires degree-specific admission URL; accounting is professional only, official entrance page states April-only current general intake, not a future-year guarantee.",
  "All degreeScope values verified against each official school introduction's degree table. School-level degree availability does not imply every subdivision offers both degrees.",
  "Medicine: 医学専攻 is doctoral, 医科学専攻 grants master's; Life Science: 臨床薬学専攻 is doctoral, 生命科学専攻 and ソフトマター専攻 offer master/doctor."
 ],
 "programs": [
  {
   "id": "humanities",
   "groupId": "humanities",
   "labels": {
    "zh": "文学院（人文与人类科学）",
    "ja": "文学院",
    "en": "Humanities and Human Sciences"
   },
   "officialJapaneseName": "文学院",
   "admissionsUrl": "https://www.let.hokudai.ac.jp/admission/application-graduate",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-let/",
   "degreeScope": [
    "master",
    "doctor"
   ],
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-let/"
  },
  {
   "id": "education",
   "groupId": "education",
   "labels": {
    "zh": "教育学院",
    "ja": "教育学院",
    "en": "Education"
   },
   "officialJapaneseName": "教育学院",
   "admissionsUrl": "https://www.edu.hokudai.ac.jp/examination/entry/",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-edu/",
   "degreeScope": [
    "master",
    "doctor"
   ],
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-edu/"
  },
  {
   "id": "media-tourism",
   "groupId": "media-tourism",
   "labels": {
    "zh": "国际传媒与观光学院",
    "ja": "国際広報メディア・観光学院",
    "en": "International Media, Communication, and Tourism Studies"
   },
   "officialJapaneseName": "国際広報メディア・観光学院",
   "admissionsUrl": "https://www.imc.hokudai.ac.jp/admissions/graduate_students/",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-imc/",
   "degreeScope": [
    "master",
    "doctor"
   ],
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-imc/"
  },
  {
   "id": "law",
   "groupId": "law",
   "labels": {
    "zh": "法学研究科（研究型）",
    "ja": "法学研究科（法学政治学専攻）",
    "en": "Law (research programmes)"
   },
   "officialJapaneseName": "法学研究科（法学政治学専攻）",
   "admissionsUrl": "https://www.juris.hokudai.ac.jp/nyushi/n_gs.html",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-juris/",
   "degreeScope": [
    "master",
    "doctor"
   ],
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-juris/"
  },
  {
   "id": "law-school",
   "groupId": "law",
   "labels": {
    "zh": "法科大学院（专业职）",
    "ja": "法科大学院（法律実務専攻）",
    "en": "Law School (professional programme)"
   },
   "officialJapaneseName": "法科大学院（法律実務専攻）",
   "admissionsUrl": "https://www.juris.hokudai.ac.jp/ls/examinee/entry-2-2/application-2.html",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-juris/",
   "degreeScope": [
    "professional"
   ],
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-juris/"
  },
  {
   "id": "economics",
   "groupId": "economics",
   "labels": {
    "zh": "经济学院",
    "ja": "経済学院",
    "en": "Economics and Business"
   },
   "officialJapaneseName": "経済学院",
   "admissionsUrl": "https://www.econ.hokudai.ac.jp/e_exam/daigakuin/",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-econ/",
   "degreeScope": [
    "master",
    "doctor"
   ],
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-econ/"
  },
  {
   "id": "accounting",
   "groupId": "economics",
   "labels": {
    "zh": "会计专业大学院",
    "ja": "会計専門職大学院",
    "en": "Accounting School"
   },
   "officialJapaneseName": "会計専門職大学院",
   "admissionsUrl": "https://www.haccs.hokudai.ac.jp/entrance-exam",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-econ/",
   "degreeScope": [
    "professional"
   ],
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-econ/"
  },
  {
   "id": "public-policy",
   "groupId": "public-policy",
   "labels": {
    "zh": "公共政策大学院",
    "ja": "公共政策学教育部（公共政策大学院）",
    "en": "Public Policy"
   },
   "officialJapaneseName": "公共政策学教育部（公共政策大学院）",
   "admissionsUrl": "https://www.hops.hokudai.ac.jp/admission/schedule/",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-hops/",
   "degreeScope": [
    "professional"
   ],
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-hops/"
  },
  {
   "id": "science",
   "groupId": "science",
   "labels": {
    "zh": "理学院",
    "ja": "理学院",
    "en": "Science"
   },
   "officialJapaneseName": "理学院",
   "admissionsUrl": "https://www2.sci.hokudai.ac.jp/gs/admission-guideline",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-sci/",
   "degreeScope": [
    "master",
    "doctor"
   ],
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-sci/"
  },
  {
   "id": "engineering",
   "groupId": "engineering",
   "labels": {
    "zh": "工学院",
    "ja": "工学院",
    "en": "Engineering"
   },
   "officialJapaneseName": "工学院",
   "admissionsUrl": "https://www.eng.hokudai.ac.jp/graduate/examinfo/",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-eng/",
   "degreeScope": [
    "master",
    "doctor"
   ],
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-eng/"
  },
  {
   "id": "information",
   "groupId": "information",
   "labels": {
    "zh": "信息科学院",
    "ja": "情報科学院",
    "en": "Information Science and Technology"
   },
   "officialJapaneseName": "情報科学院",
   "admissionsUrl": "https://www.ist.hokudai.ac.jp/examinfo/",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-ist/",
   "degreeScope": [
    "master",
    "doctor"
   ],
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-ist/"
  },
  {
   "id": "agriculture",
   "groupId": "agriculture",
   "labels": {
    "zh": "农学院",
    "ja": "農学院",
    "en": "Agriculture"
   },
   "officialJapaneseName": "農学院",
   "admissionsUrl": "https://www.agr.hokudai.ac.jp/g/exam",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-agr/",
   "degreeScope": [
    "master",
    "doctor"
   ],
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-agr/"
  },
  {
   "id": "veterinary",
   "groupId": "veterinary",
   "labels": {
    "zh": "兽医学院",
    "ja": "獣医学院",
    "en": "Veterinary Medicine"
   },
   "officialJapaneseName": "獣医学院",
   "admissionsUrl": "https://www.vetmed.hokudai.ac.jp/veterinarymedicine/admission/",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-vetmed/",
   "degreeScope": [
    "doctor"
   ],
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-vetmed/"
  },
  {
   "id": "fisheries",
   "groupId": "fisheries",
   "labels": {
    "zh": "水产科学院",
    "ja": "水産科学院",
    "en": "Fisheries Sciences"
   },
   "officialJapaneseName": "水産科学院",
   "admissionsUrl": "https://www2.fish.hokudai.ac.jp/admission/mcdc.html",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-fish/",
   "degreeScope": [
    "master",
    "doctor"
   ],
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-fish/"
  },
  {
   "id": "global-food",
   "groupId": "global-food",
   "labels": {
    "zh": "国际食资源学院",
    "ja": "国際食資源学院",
    "en": "Global Food Resources"
   },
   "officialJapaneseName": "国際食資源学院",
   "admissionsUrl": "https://www.gfr.hokudai.ac.jp/ja/prospective-students/admission-information/",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-gfr/",
   "degreeScope": [
    "master",
    "doctor"
   ],
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-gfr/"
  },
  {
   "id": "environmental",
   "groupId": "environmental",
   "labels": {
    "zh": "环境科学院",
    "ja": "環境科学院",
    "en": "Environmental Science"
   },
   "officialJapaneseName": "環境科学院",
   "admissionsUrl": "https://www.ees.hokudai.ac.jp/?page_id=2707",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-ees/",
   "degreeScope": [
    "master",
    "doctor"
   ],
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-ees/"
  },
  {
   "id": "life-science",
   "groupId": "life-science",
   "labels": {
    "zh": "生命科学院",
    "ja": "生命科学院",
    "en": "Life Science"
   },
   "officialJapaneseName": "生命科学院",
   "admissionsUrl": "https://www.lfsci.hokudai.ac.jp/info/c/nyushi",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-lfsci/",
   "degreeScope": [
    "master",
    "doctor"
   ],
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-lfsci/"
  },
  {
   "id": "chemistry",
   "groupId": "chemistry",
   "labels": {
    "zh": "综合化学院",
    "ja": "総合化学院",
    "en": "Chemical Sciences and Engineering"
   },
   "officialJapaneseName": "総合化学院",
   "admissionsUrl": "https://www.cse.hokudai.ac.jp/admission/",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-cse/",
   "degreeScope": [
    "master",
    "doctor"
   ],
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-cse/"
  },
  {
   "id": "biomedical",
   "groupId": "biomedical",
   "labels": {
    "zh": "医理工学院",
    "ja": "医理工学院",
    "en": "Biomedical Science and Engineering"
   },
   "officialJapaneseName": "医理工学院",
   "admissionsUrl": "https://www.med.hokudai.ac.jp/bme/admissions/index.html",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-med-bme/",
   "degreeScope": [
    "master",
    "doctor"
   ],
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-med-bme/"
  },
  {
   "id": "medicine",
   "groupId": "medicine",
   "labels": {
    "zh": "医学院",
    "ja": "医学院",
    "en": "Medicine"
   },
   "officialJapaneseName": "医学院",
   "admissionsUrl": "https://www.med.hokudai.ac.jp/graduate/admissions/index.html",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-med/",
   "degreeScope": [
    "master",
    "doctor"
   ],
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-med/"
  },
  {
   "id": "dental",
   "groupId": "dental",
   "labels": {
    "zh": "牙科学院",
    "ja": "歯学院",
    "en": "Dental Medicine"
   },
   "officialJapaneseName": "歯学院",
   "admissionsUrl": "https://www.den.hokudai.ac.jp/admission/graduate",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-den/",
   "degreeScope": [
    "doctor"
   ],
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-den/"
  },
  {
   "id": "health-sciences",
   "groupId": "health-sciences",
   "labels": {
    "zh": "保健科学院",
    "ja": "保健科学院",
    "en": "Health Sciences"
   },
   "officialJapaneseName": "保健科学院",
   "admissionsUrl": "https://www.hs.hokudai.ac.jp/admission/master-application-guideline",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-hs/",
   "degreeScope": [
    "master",
    "doctor"
   ],
   "doctoralAdmissionsUrl": "https://www.hs.hokudai.ac.jp/admission/doctoral-application-guideline",
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-hs/"
  },
  {
   "id": "infectious-diseases",
   "groupId": "infectious-diseases",
   "labels": {
    "zh": "国际感染症学院",
    "ja": "国際感染症学院",
    "en": "Infectious Diseases"
   },
   "officialJapaneseName": "国際感染症学院",
   "admissionsUrl": "https://www.infectdis.hokudai.ac.jp/admission/",
   "sourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-infectdis/",
   "degreeScope": [
    "doctor"
   ],
   "degreeScopeSourceUrl": "https://futuregrad.oia.hokudai.ac.jp/graduate-schools/gs-infectdis/"
  }
 ]
} as const;

export type HokkaidoProgramId=typeof HOKKAIDO_APPLICATION_CATALOG.programs[number]['id'];
export const HOKKAIDO_SCHOOL_CODE='F101110100010';
export type HokkaidoCourse='master'|'doctor'|'professional';
export function applicationDegreeRoute(value:string|undefined):HokkaidoCourse|null{
 const v=String(value??'').normalize('NFKC');
 if(/専門職|专业学位|專業學位|professional/i.test(v))return'professional';
 if(/博士前期|修士|硕士|碩士|master/i.test(v))return'master';
 if(/博士後期|博士后期|博士|doctor|ph\.?d/i.test(v))return'doctor';
 return null;
}
export function hokkaidoProgramOption(id:string,lang:GuideLang,degree?:string){
 const p=HOKKAIDO_APPLICATION_CATALOG.programs.find(x=>x.id===id);if(!p)return null;
 const courses:readonly HokkaidoCourse[]|null=p.degreeScope;
 const courseText=!courses?{zh:'具体课程与选拔类别须按该学院正式说明确认。',ja:'課程・選抜区分は当該学院の正式案内で確認します。',en:'Check the school’s formal information for courses and admission categories.'}[lang]:courses.length===1&&courses[0]==='professional'?{zh:'专业学位课程；不等于普通修士课程。',ja:'専門職学位課程。通常の修士課程とは異なります。',en:'Professional degree programme, distinct from a regular master’s course.'}[lang]:courses.length===1&&courses[0]==='doctor'?{zh:'博士课程；请确认是否符合你的申请课程。',ja:'博士課程。志望する課程と合うか確認してください。',en:'Doctoral programme. Check that it matches your intended course.'}[lang]:{zh:'提供修士与博士课程入口；具体年度、课程及申请方式仍须确认。',ja:'修士・博士課程の入口。対象年度・課程・選抜区分は別途確認が必要です。',en:'Starting points for master’s and doctoral courses. Intake, course and selection category still require verification.'}[lang];
 const divisionNote=p.id==='medicine'?{zh:'医学专攻为博士课程；医科学专攻提供修士课程。',ja:'医学専攻は博士課程、医科学専攻は修士課程です。',en:'Medicine is doctoral; Medical Science provides a master’s course.'}[lang]:p.id==='life-science'?{zh:'临床药学专攻为博士课程；其他专攻的课程请分别确认。',ja:'臨床薬学専攻は博士課程です。他の専攻はそれぞれの課程を確認してください。',en:'Clinical Pharmacy is doctoral. Check the course offered by each other division.'}[lang]:'';
 const scope=courseText+(divisionNote?' '+divisionNote:'');
 const url=applicationDegreeRoute(degree)==='doctor'&&'doctoralAdmissionsUrl' in p?p.doctoralAdmissionsUrl:p.admissionsUrl;
 return{id:p.id,label:p.labels[lang],description:scope,scope,url,groupId:p.groupId,courseScope:courses,checkedOn:HOKKAIDO_APPLICATION_CATALOG.checkedOn,sourceUrl:p.sourceUrl,catalogSource:HOKKAIDO_APPLICATION_CATALOG.catalogSource};
}
