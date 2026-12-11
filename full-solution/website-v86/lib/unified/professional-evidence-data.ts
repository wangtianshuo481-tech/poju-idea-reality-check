// Targeted official review, 2026-11-19. Short literal anchors; conditions remain separate attributed summaries.
import type {EvidenceDocument,EvidenceFact} from './professional-evidence';
export const PROFESSIONAL_DOCUMENTS:EvidenceDocument[]=[
 {
  "id": "niigata-master-2027-guidelines",
  "schoolCode": "F115110105046",
  "school": "新潟大学",
  "title": "令和９年度（2027年度） 新潟大学大学院総合学術研究科 修士課程 学生募集要項",
  "url": "https://www.ias.niigata-u.ac.jp/wp-content/uploads/2026/05/%E3%80%90final%E3%80%91R92027sougoukenbousyuuyoukou1%E3%80%812ki.pdf",
  "format": "pdf",
  "role": "main",
  "checkedOn": "2026-11-19",
  "scope": {
   "schoolCode": "F115110105046",
   "school": "新潟大学",
   "unit": "総合学術研究科",
   "programme": null,
   "degree": "master",
   "intake": "2027-04",
   "selection": "共通日程：一般選抜・社会人特別選抜・外国人留学生特別選抜",
   "round": "第２期募集"
  },
  "coverage": "存在流程图页面文本提取几乎只有页眉；未读取流程图全部内容，不填OCR成功。",
  "notes": [
   "官方2027链接+PDF封面2027一致；标题metadata残留旧值，不能仅据metadata判断旧年度。"
  ],
  "state": "active"
 },
 {
  "id": "niigata-doctor-2027-guidelines",
  "schoolCode": "F115110105046",
  "school": "新潟大学",
  "title": "令和９年度（2027年度） 新潟大学大学院自然科学研究科 博士後期（博士）課程 学生募集要項",
  "url": "https://www.gs.niigata-u.ac.jp/~gsweb/admission/2026/bosyuuyoukou202704.pdf",
  "format": "pdf",
  "role": "main",
  "checkedOn": "2026-11-19",
  "scope": {
   "schoolCode": "F115110105046",
   "school": "新潟大学",
   "unit": "自然科学研究科",
   "programme": null,
   "degree": "doctor",
   "intake": "2027-04",
   "selection": "共通日程：一般選抜・社会人特別選抜・外国人留学生特別選抜",
   "round": "第２次募集"
  },
  "coverage": "流程图部分文本缺失；未据缺失文本宣称流程已完整读懂。",
  "notes": [
   "官方2027链接+已截图封面2027一致；metadata为旧模板残留。"
  ],
  "state": "active"
 },
 {
  "id": "niigata-master-round2-supplement",
  "schoolCode": "F115110105046",
  "school": "新潟大学",
  "title": "自然科学専攻 第２期募集の補充公告",
  "url": "https://www.ias.niigata-u.ac.jp/n_admissions/3111/",
  "format": "html",
  "role": "supplement",
  "checkedOn": "2026-11-19",
  "scope": {
   "schoolCode": "F115110105046",
   "school": "新潟大学",
   "unit": "総合学術研究科",
   "programme": null,
   "degree": "master",
   "intake": "2027-04",
   "selection": "共通日程：一般選抜・社会人特別選抜・外国人留学生特別選抜",
   "round": "第２期募集"
  },
  "coverage": "相关HTML段落，未核查全部网站",
  "notes": [],
  "state": "active"
 },
 {
  "id": "hokudai-ist-master-2027-round2-guidelines",
  "schoolCode": "F101110100010",
  "school": "北海道大学",
  "title": "令和９年度 北海道大学大学院情報科学院 修士課程４月入学者（第２次）学生募集要項",
  "url": "https://www.ist.hokudai.ac.jp/examinfo/files/R09_Apr_master_Adm_2nd_Jp.pdf",
  "format": "pdf",
  "role": "main",
  "checkedOn": "2026-11-19",
  "scope": {
   "schoolCode": "F101110100010",
   "school": "北海道大学",
   "unit": "情報科学院",
   "programme": null,
   "degree": "master",
   "intake": "2027-04",
   "selection": "一般選抜",
   "round": "第２次"
  },
  "coverage": "只读相关章节，未逐页完整审阅；无整份扫描判定证据。",
  "notes": [],
  "state": "active"
 },
 {
  "id": "hokudai-ist-exam-index",
  "schoolCode": "F101110100010",
  "school": "北海道大学",
  "title": "情報科学院 入試情報",
  "url": "https://www.ist.hokudai.ac.jp/examinfo/index.html",
  "format": "html",
  "role": "directory",
  "checkedOn": "2026-11-19",
  "scope": {
   "schoolCode": "F101110100010",
   "school": "北海道大学",
   "unit": "情報科学院",
   "programme": null,
   "degree": "master",
   "intake": "2027-04",
   "selection": "一般選抜",
   "round": "第２次"
  },
  "coverage": "当前网页同时列募集结束参考文件、2027第二次、研究生及未来试科变更，必须按学位/入学年月/轮次筛选。",
  "notes": [],
  "state": "active"
 }
];
export const PROFESSIONAL_FACTS:EvidenceFact[]=[
 {
  "id": "niigata-master-unit-2027",
  "documentId": "niigata-master-2027-guidelines",
  "kind": "scope",
  "label": "scope",
  "value": "2027年度硕士学生募集要项的正式研究科名称为総合学術研究科。",
  "quote": "令和９年度（2027年度）\n新潟大学大学院総合学術研究科\n修士課程",
  "quoteFragments": [
   {
    "quote": "令和９年度（2027年度）\n新潟大学大学院総合学術研究科\n修士課程",
    "physicalPage": 1,
    "location": "封面首三行"
   }
  ],
  "page": 1,
  "location": "封面首三行",
  "scope": {
   "schoolCode": "F115110105046",
   "school": "新潟大学",
   "unit": "総合学術研究科",
   "programme": null,
   "degree": "master",
   "intake": "2027-04",
   "selection": "共通日程：一般選抜・社会人特別選抜・外国人留学生特別選抜",
   "round": "第２期募集"
  },
  "startsAt": null,
  "endsAt": null,
  "deadlineMode": "unspecified",
  "conditions": "同一事务窗口名称仍可能出现自然科学研究科学务係；事务窗口名称不等于授予硕士招生研究科名称。",
  "relatedIds": [],
  "relation": null
 },
 {
  "id": "niigata-master-prescreen-round2",
  "documentId": "niigata-master-2027-guidelines",
  "kind": "eligibility_review",
  "label": "eligibility-screening",
  "value": "适用事前资格审查者的第二期材料截止为2026-11-13，须必着、仅邮寄；是否适用另按个人资格路径核定。",
  "quote": "【第２期募集】 令和８年11月13日（金）【必着】※郵送のみ",
  "quoteFragments": [
   {
    "quote": "【第２期募集】 令和８年11月13日（金）【必着】※郵送のみ",
    "physicalPage": 38,
    "location": "Ⅸ 事前資格審査→(1)事前資格審査書類提出期限"
   }
  ],
  "page": 38,
  "location": "Ⅸ 事前資格審査→(1)事前資格審査書類提出期限",
  "scope": {
   "schoolCode": "F115110105046",
   "school": "新潟大学",
   "unit": "総合学術研究科",
   "programme": null,
   "degree": "master",
   "intake": "2027-04",
   "selection": "共通日程：一般選抜・社会人特別選抜・外国人留学生特別選抜",
   "round": "第２期募集"
  },
  "startsAt": null,
  "endsAt": "2026-11-13",
  "deadlineMode": "arrival",
  "conditions": "不是所有申请人无条件都需预审。按选拔类别、学历路径和资格条款判断；外国人特别选拔相关条款见物理第19—20页，A/B/C分类见物理第38—40页。；适用性未知时保留待核，不按国籍直接确认，也不据逾期自动断言个人无资格。",
  "relatedIds": [],
  "relation": null
 },
 {
  "id": "niigata-master-web-round2",
  "documentId": "niigata-master-2027-guidelines",
  "kind": "online",
  "label": "web-registration",
  "value": "硕士第二期WEB注册期间为2026-12-14 09:00至2027-01-05 17:00。",
  "quote": "ＷＥＢ登録期間 令和８年12月14日（月）９時～令和９年１月５日（火）17時",
  "quoteFragments": [
   {
    "quote": "ＷＥＢ登録期間 令和８年12月14日（月）９時～令和９年１月５日（火）17時",
    "physicalPage": 2,
    "location": "選抜日程→第2期募集→WEB登録期間行"
   }
  ],
  "page": 2,
  "location": "選抜日程→第2期募集→WEB登録期間行",
  "scope": {
   "schoolCode": "F115110105046",
   "school": "新潟大学",
   "unit": "総合学術研究科",
   "programme": null,
   "degree": "master",
   "intake": "2027-04",
   "selection": "共通日程：一般選抜・社会人特別選抜・外国人留学生特別選抜",
   "round": "第２期募集"
  },
  "startsAt": "2026-12-14T09:00:00+09:00",
  "endsAt": "2027-01-05T17:00:00+09:00",
  "deadlineMode": "online",
  "conditions": "日本机构当地时间；纸件到达日期另见postal事实。",
  "relatedIds": [],
  "relation": null
 },
 {
  "id": "niigata-master-post-round2",
  "documentId": "niigata-master-2027-guidelines",
  "kind": "post_arrival",
  "label": "postal-submission",
  "value": "硕士第二期纸质出愿为2026-12-22至2027-01-05期间必着，仅邮寄，邮寄方式为书留速达。",
  "quote": "【第２期募集】令和８年12月22日（火）～令和９年１月５日（火）【必着】※郵送のみ",
  "quoteFragments": [
   {
    "quote": "【第２期募集】令和８年12月22日（火）～令和９年１月５日（火）【必着】※郵送のみ",
    "physicalPage": 30,
    "location": "Ⅷ 出願手続→(3)出願期間"
   }
  ],
  "page": 30,
  "location": "Ⅷ 出願手続→(3)出願期間",
  "scope": {
   "schoolCode": "F115110105046",
   "school": "新潟大学",
   "unit": "総合学術研究科",
   "programme": null,
   "degree": "master",
   "intake": "2027-04",
   "selection": "共通日程：一般選抜・社会人特別選抜・外国人留学生特別選抜",
   "round": "第２期募集"
  },
  "startsAt": "2026-12-22",
  "endsAt": "2027-01-05",
  "deadlineMode": "arrival",
  "conditions": "只为邮寄日期保存day精度，不从WEB截止时间擅自补造纸件17:00截止。；页面印刷页码与物理页码可能相差1页；本记录以物理页码为准。",
  "relatedIds": [],
  "relation": null
 },
 {
  "id": "niigata-master-round2-all-programmes-notice",
  "documentId": "niigata-master-round2-supplement",
  "kind": "scope",
  "label": "recruitment-supplement",
  "value": "2026-10-30补充公告确认自然科学専攻第二期所有学位プログラム受理出愿；不代表个人资格或导师接收。",
  "quote": "自然科学専攻の第２期募集について、すべてのプログラムで出願の受付を行います。",
  "quoteFragments": [
   {
    "quote": "自然科学専攻の第２期募集について、すべてのプログラムで出願の受付を行います。",
    "physicalPage": null,
    "location": "HTML正文首段；标题为2027修士第2期自然科学専攻出願受入れ"
   }
  ],
  "page": null,
  "location": "HTML正文首段；标题为2027修士第2期自然科学専攻出願受入れ",
  "scope": {
   "schoolCode": "F115110105046",
   "school": "新潟大学",
   "unit": "総合学術研究科",
   "programme": null,
   "degree": "master",
   "intake": "2027-04",
   "selection": "共通日程：一般選抜・社会人特別選抜・外国人留学生特別選抜",
   "round": "第２期募集"
  },
  "startsAt": null,
  "endsAt": null,
  "deadlineMode": "unspecified",
  "conditions": "补充公告应与基础要项共同读取，不能被基础PDF发布时间覆盖。",
  "relatedIds": [
   "niigata-master-unit-2027"
  ],
  "relation": "supplements"
 },
 {
  "id": "niigata-doctor-unit-2027",
  "documentId": "niigata-doctor-2027-guidelines",
  "kind": "scope",
  "label": "scope",
  "value": "2027年度博士后期学生募集要项的正式研究科名称为自然科学研究科。",
  "quote": "自然科学研究科",
  "quoteFragments": [
   {
    "quote": "自然科学研究科",
    "physicalPage": 1,
    "location": "封面首三行"
   }
  ],
  "page": 1,
  "location": "封面首三行",
  "scope": {
   "schoolCode": "F115110105046",
   "school": "新潟大学",
   "unit": "自然科学研究科",
   "programme": null,
   "degree": "doctor",
   "intake": "2027-04",
   "selection": "共通日程：一般選抜・社会人特別選抜・外国人留学生特別選抜",
   "round": "第２次募集"
  },
  "startsAt": null,
  "endsAt": null,
  "deadlineMode": "unspecified",
  "conditions": "本文件是外部入学学生募集要项；本校硕士进学者另有进学者选考要项，不能混用。",
  "relatedIds": [],
  "relation": null
 },
 {
  "id": "niigata-doctor-prescreen-round2",
  "documentId": "niigata-doctor-2027-guidelines",
  "kind": "eligibility_review",
  "label": "eligibility-screening",
  "value": "博士第二次募集，资格(2)(3)(6)(7)(8)路径者须办理资格审查，材料须2026-11-13必着、仅邮寄。",
  "quote": "11 月 13 日（金）【必着】※郵送のみ",
  "quoteFragments": [
   {
    "quote": "11 月 13 日（金）【必着】※郵送のみ",
    "physicalPage": 5,
    "location": "Ⅰ→出願資格注记→事前資格審査申請期限"
   }
  ],
  "page": 5,
  "location": "Ⅰ→出願資格注记→事前資格審査申請期限",
  "scope": {
   "schoolCode": "F115110105046",
   "school": "新潟大学",
   "unit": "自然科学研究科",
   "programme": null,
   "degree": "doctor",
   "intake": "2027-04",
   "selection": "共通日程：一般選抜・社会人特別選抜・外国人留学生特別選抜",
   "round": "第２次募集"
  },
  "startsAt": null,
  "endsAt": "2026-11-13",
  "deadlineMode": "arrival",
  "conditions": "资格(2)(3)(6)(7)(8)需審査的条款见物理第5页；须取得个人实际资格路径，不能按外籍统一套用。",
  "relatedIds": [],
  "relation": null
 },
 {
  "id": "niigata-doctor-web-round2",
  "documentId": "niigata-doctor-2027-guidelines",
  "kind": "online",
  "label": "web-registration",
  "value": "博士第二次WEB注册及检定料期间为2026-12-04 09:00至12-15 17:00。",
  "quote": "12 月４日（金）9 時～12 月 15 日（火）17 時",
  "quoteFragments": [
   {
    "quote": "12 月４日（金）9 時～12 月 15 日（火）17 時",
    "physicalPage": 10,
    "location": "Ⅰ→3出願手続→(3)出願期間→第2次募集备注"
   }
  ],
  "page": 10,
  "location": "Ⅰ→3出願手続→(3)出願期間→第2次募集备注",
  "scope": {
   "schoolCode": "F115110105046",
   "school": "新潟大学",
   "unit": "自然科学研究科",
   "programme": null,
   "degree": "doctor",
   "intake": "2027-04",
   "selection": "共通日程：一般選抜・社会人特別選抜・外国人留学生特別選抜",
   "round": "第２次募集"
  },
  "startsAt": "2026-12-04T09:00:00+09:00",
  "endsAt": "2026-12-15T17:00:00+09:00",
  "deadlineMode": "online",
  "conditions": "",
  "relatedIds": [],
  "relation": null
 },
 {
  "id": "niigata-doctor-post-round2",
  "documentId": "niigata-doctor-2027-guidelines",
  "kind": "post_arrival",
  "label": "postal-submission",
  "value": "博士第二次纸质出愿为2026-12-11至12-15期间必着、仅邮寄，邮寄方式为书留速达。",
  "quote": "12 月 11 日（金）～12 月 15 日（火）【必着】※郵送のみ",
  "quoteFragments": [
   {
    "quote": "12 月 11 日（金）～12 月 15 日（火）【必着】※郵送のみ",
    "physicalPage": 10,
    "location": "Ⅰ→3出願手続→(3)出願期間"
   }
  ],
  "page": 10,
  "location": "Ⅰ→3出願手続→(3)出願期間",
  "scope": {
   "schoolCode": "F115110105046",
   "school": "新潟大学",
   "unit": "自然科学研究科",
   "programme": null,
   "degree": "doctor",
   "intake": "2027-04",
   "selection": "共通日程：一般選抜・社会人特別選抜・外国人留学生特別選抜",
   "round": "第２次募集"
  },
  "startsAt": "2026-12-11",
  "endsAt": "2026-12-15",
  "deadlineMode": "arrival",
  "conditions": "出愿和合格后的入学手续是两个阶段。；本要项只要求提前联系指导予定教员或课程负责人，不能自动改写成所有人均需取得形式化内诺书。",
  "relatedIds": [],
  "relation": null
 },
 {
  "id": "hokudai-ist-master-consent-foreign-education",
  "documentId": "hokudai-ist-exam-index",
  "kind": "supervisor",
  "label": "supervisor-consent",
  "value": "外国学校教育课程毕业或预毕业者，网页要求通过pre-admission系统取得指导教员承诺及认证码；本轮内诺期限为2026-11-27。",
  "quote": "受入内諾取得期間：令和8年11月27日まで",
  "quoteFragments": [
   {
    "quote": "受入内諾取得期間：令和8年11月27日まで",
    "physicalPage": null,
    "location": "HTML→令和8年11月掲載→修士課程→预审说明，日期行"
   }
  ],
  "page": null,
  "location": "HTML→令和8年11月掲載→修士課程→预审说明，日期行",
  "scope": {
   "schoolCode": "F101110100010",
   "school": "北海道大学",
   "unit": "情報科学院",
   "programme": null,
   "degree": "master",
   "intake": "2027-04",
   "selection": "一般選抜",
   "round": "第２次"
  },
  "startsAt": null,
  "endsAt": "2026-11-27",
  "deadlineMode": "unspecified",
  "conditions": "此条件按教育经历，不是按国籍。；pre-admission所上传材料仅为获取内诺，HTML明确不视为正式出愿材料；取得内诺不等于申请完成。",
  "relatedIds": [],
  "relation": null
 },
 {
  "id": "hokudai-ist-master-prescreen-round2",
  "documentId": "hokudai-ist-master-2027-round2-guidelines",
  "kind": "eligibility_review",
  "label": "eligibility-screening",
  "value": "北大IST一般选拔硕士第二次，外国学校教育课程出身者属于资格预审对象，预审材料须2026-11-27至12-03期间必着。",
  "quote": "令和８年１１月２７日（金）から １２月３日（木）まで【必着】",
  "quoteFragments": [
   {
    "quote": "令和８年１１月２７日（金）から １２月３日（木）まで【必着】",
    "physicalPage": 4,
    "location": "4．出願資格予備審査申請期間等首行"
   }
  ],
  "page": 4,
  "location": "4．出願資格予備審査申請期間等首行",
  "scope": {
   "schoolCode": "F101110100010",
   "school": "北海道大学",
   "unit": "情報科学院",
   "programme": null,
   "degree": "master",
   "intake": "2027-04",
   "selection": "一般選抜",
   "round": "第２次"
  },
  "startsAt": "2026-11-27",
  "endsAt": "2026-12-03",
  "deadlineMode": "arrival",
  "conditions": "预审提交的文件通常作为正式出愿文件的一部分，无特别指示不必重复提交全部纸件；但语言成绩仍需指定期内提交，缴费依个别指示。；此处与pre-admission材料不算正式材料并不矛盾：是两个不同阶段／不同系统的文件。",
  "relatedIds": [],
  "relation": null
 },
 {
  "id": "hokudai-ist-master-application-completion-round2",
  "documentId": "hokudai-ist-master-2027-round2-guidelines",
  "kind": "application",
  "label": "application-completion",
  "value": "一般选拔常规申请须在指定期间完成注册、缴费与纸件提交；注册/缴费2027-01-04 10:00至01-08 17:00，纸件01-06至01-08必着。",
  "quote": "《インターネット事前登録・検定料オンライン納入期間》\n令和９年１月 ４日（月）午前 10 時から １月 ８日（金）午後５時まで",
  "quoteFragments": [
   {
    "quote": "《インターネット事前登録・検定料オンライン納入期間》\n令和９年１月 ４日（月）午前 10 時から １月 ８日（金）午後５時まで",
    "physicalPage": 4,
    "location": "5．出願方法→互联网注册与缴费期间"
   }
  ],
  "page": 4,
  "location": "5．出願方法→互联网注册与缴费期间",
  "scope": {
   "schoolCode": "F101110100010",
   "school": "北海道大学",
   "unit": "情報科学院",
   "programme": null,
   "degree": "master",
   "intake": "2027-04",
   "selection": "一般選抜",
   "round": "第２次"
  },
  "startsAt": "2027-01-04T10:00:00+09:00",
  "endsAt": "2027-01-08T17:00:00+09:00",
  "deadlineMode": "unspecified",
  "conditions": "预审者另走前一事实记录的材料复用/个别缴费路径，不能要求不必要的全套重寄。；只完成WEB注册不能标正式出愿完成。；纸件截止只保留本PDF日期精度；HTML另标17时，如需自动使用该时间须另绑定HTML对应完整日期引文。",
  "relatedIds": [],
  "relation": null
 }
];
