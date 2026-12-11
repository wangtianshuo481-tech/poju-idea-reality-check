// Shared records of the unified workspace (2026-11-12): what each module stores in u_records and what other modules may
// read. One kind per entity; `parentId` / `caseId` columns hold the relations named here. A record that crosses modules
// (route → action plan, skill version → install) is referenced by id and frozen copy, never by re-typed text.
// Pure: types and small helpers only.
import type {Guidance} from './skill-schema';
import type {Constraint,Needs,CheckStatus,ConstraintCheck,Counts,RunState,Stage,BranchState,Priorities} from './explore-logic';
import type {ReminderRule} from './reminder-rules';

export const KIND={
 growthProject:'growth_project',growthMethod:'growth_method',growthMethodVersion:'growth_method_version',growthAction:'growth_action',growthReview:'growth_review',growthHandoff:'growth_handoff',
 marketInterest:'market_interest',marketEvent:'market_event',
 experienceCase:'experience_case',experienceEvent:'experience_event',
 opsReview:'operations_review',serviceIssue:'service_issue',
 case:'case',fact:'profile_fact',snapshot:'profile_snapshot',consent:'consent',material:'material',chunk:'material_chunk',upload:'upload_token',download:'download_token',
 evidence:'evidence',claim:'claim',run:'exploration_run',branch:'branch',candidate:'candidate_plan',check:'constraint_check',pkg:'decision_package',exportDoc:'export_doc',receipt:'exploration_receipt',grant:'skill_share_grant',trial:'guidance_trial',planChange:'plan_change',materialImpact:'material_impact',
 plan:'guidance_plan',step:'guidance_step',attempt:'attempt',feedback:'feedback',
 tutorQuestion:'guidance_tutor_question',
 skillDeliveryTrial:'skill_delivery_trial',skillDeliveryFeedback:'skill_delivery_feedback',
 workspaceExplorationOrigin:'workspace_exploration_origin',workspaceExplorationAdoption:'workspace_exploration_adoption',
 workspaceContext:'workspace_context',workspaceContextDecision:'workspace_context_decision',workspaceTaskManagement:'workspace_task_management',
 studentProfile:'student_admissions_profile',workspaceMessage:'student_workspace_message',workspaceArtifact:'student_workspace_artifact',workspaceArtifactRevision:'student_workspace_artifact_revision',workspaceEvidenceCheck:'workspace_evidence_check',
 shelfItem:'library_saved_item',shelfCollection:'library_collection',
 learningPath:'learning_path',
 skill:'skill',skillVersion:'skill_version',skillTest:'skill_test_run',install:'skill_install',
 reminder:'reminder',notice:'notice',
 facultyShortlist:'faculty_shortlist',
 /** 续五: one version a learner chose to send to the teacher who shared the practice (read by that teacher only) */handin:'teacher_handin',
 teacherReview:'teacher_review',
 /** v3 Q05: where a learner last was in a lesson's material (one per plan) */position:'learn_position',
 self:'self',
 selfTalk:'self_talk',roundtable:'self_roundtable',
} as const;

// ——— 分身指导 (2026-11-12 续九) ——————————————————————————————————————————————————
/** What a 分身 is for; `custom` takes the person's own label. */
export const SELF_ROLES=['study','writing','career','habit','reading','custom'] as const;
/** A 分身: one helper for one part of the person's learning or work. Its materials are the ones consented to its own
 *  matter (`caseId`); its plans are the guidance plans of that matter; `activePlanId` (or else the latest active plan)
 *  gives today's step; its daily reminder is a reminder whose parent is the 分身. */
export type SelfData={name:string;role:typeof SELF_ROLES[number];roleLabel:string;purpose:string;caseId:string;activePlanId:string|null;
 hue:number;state:'active'|'paused'|'archived';origin:{kind:'new'}|{kind:'legacy';id:string;name:string}};

// ——— shared ———————————————————————————————————————————————————————
export type SourceRef={type:'user'|'material'|'web'|'ai'|'none';materialId?:string;quote?:string;location?:string;evidenceId?:string};
export type CaseData={title:string;goal:string;status:'active'|'paused'|'done'|'archived';createdFrom?:{kind:string;id:string}|null};
export type FactKind='fact'|'preference'|'constraint'|'inference'|'unknown'|'self_judgment';
export type FactData={text:string;kind:FactKind;source:SourceRef;confirmedAt:string|null;sensitive:boolean;
 /** global: reusable across matters when chosen; case: only the matter in caseIds. */scope:'global'|'case';caseIds:string[];constraint?:Constraint|null};
export type ConsentData={objectKind:'material'|'profile_fact';objectId:string;caseId:string;purpose:string;grantedAt:string;revokedAt:string|null};
export type SnapshotData={caseId:string;purpose:string;facts:{id:string;text:string;kind:FactKind;confirmed:boolean}[];materials:{id:string;title:string;hash:string;chars:number}[];hash:string};
/** The three separate products (2026-11-13): 破局AI, 教学制作台, 分身指导. */
export const PRODUCT_KEYS=['poju','teach','selves'] as const;
export const MATERIAL_LICENSES=['own_work','licensed','permission_granted','public','unknown'] as const;
export type MaterialData={title:string;mime:string;size:number;hash:string|null;license:typeof MATERIAL_LICENSES[number];
 parse:{state:'awaiting_upload'|'uploaded'|'queued'|'parsing'|'parsed'|'failed';error:string|null;pages:number|null;chars:number|null;language:string|null;truncated:boolean};
 /** Where an imported material came from (2026-11-12, 续八): the link the author gave, the address it finally came
  *  from after redirects, when, and what the server said it was. Absent for uploaded files. */
 source?:{type:'url';url:string;finalUrl:string;fetchedAt:string;contentType:string}|null;
 /** 2026-11-16: a snapshot of a shared library record (`kind:id:rev`), so bringing the same card again reuses it. */
 refKey?:string|null;
 /** Subtitle files: number of cues and the length of the video they cover (seconds). */
 media?:{kind:'subtitles';cues:number;duration:number|null}|null;
 /** 2026-11-16: an image, scanned PDF, video or audio: what was read, what could not be, and the pictures taken from it. */
 mediaInfo?:import('./media-text').MediaInfo|null;
 /** 2026-11-16: where each page starts in the material's text (the page map the text was chunked with), so a quote's
  *  page is the page it is on, not the page its chunk starts on. */
 pageMap?:{page:number;start:number}[]|null;
 /** The separate product it was added in (2026-11-13): each product lists its own. Absent for materials added before. */
 origin?:typeof PRODUCT_KEYS[number]|null;
 text?:never};
export type ChunkData={materialId:string;index:number;start:number;end:number;page:number|null;text:string;signals:string[]};
export type EvidenceData={url:string|null;materialId:string|null;location:string|null;title:string;publisher:string|null;fetchedAt:string|null;publishedAt:string|null;
 excerpt:string|null;stance:'supports'|'contradicts'|'unknown';access:'ok'|'failed'|'not_fetched';accessDetail:string|null;checkedAgainstOriginal:boolean;reprintOf:string|null;credibility:string};
export type ClaimData={text:string;conditions:string;status:'unverified'|'supported'|'contradicted'|'unknown'|'verified';evidenceIds:string[];runId:string};

// ——— 探索方向 ———————————————————————————————————————————————————————
export type RunData={caseId:string;snapshotId:string;question:string;
 understanding:{decide:string;constraints:string[];compare:string[];missing:{text:string;critical:boolean;assumption:string|null}[]}|null;
 constraints:Constraint[];requested:number;scaleCap:number;budget:{money:number|null;currency:string;maxCalls:number;maxSearches:number;deadlineMinutes:number};
 state:RunState;stage:Stage|null;counts:Counts;cancelRequested:boolean;resumeSafe?:boolean;workspaceOrigin?:boolean;jobId:string|null;
 configVersion:string;revisionOf:string|null;version:number;gaps:string[];error:string|null;startedAt:string|null;endedAt:string|null;
 priorities:Priorities;lang:string};
export type BranchData={runId:string;parentId:string|null;index:number;title:string;hypothesis:string;mechanism:string;keyResources:string;tradeoff:string;premise:string;dimension:string;
 questions:string[];state:BranchState;duplicateOf:string|null;similarity:number|null;rejection:string|null;evidenceIds:string[];skillVersionId:string|null;callKey:string|null};
export type CandidateData={runId:string;branchIds:string[];title:string;summary:string;whyFits:string;premises:string[];needs:Needs;dependencies:string[];risks:string[];counterexamples:string[];
 unknowns:string[];failureConditions:string[];firstValidation:{action:string;artifact:string;doneWhen:string;cost:string};fallback:string;evidenceIds:string[];
 constraint:CheckStatus;checks:ConstraintCheck[];evidenceCoverage:number;recommended:boolean;dropped:{reason:string}|null};
export type PackageData={runId:string;caseId:string;version:number;frozenAt:string;question:string;snapshotHash:string;
 candidates:string[];dropped:{id:string;title:string;reason:string}[];unknowns:string[];sources:string[];firstAction:string|null;counts:Counts;gaps:string[];
 diffFrom:{packageId:string;summary:string[]}|null};

// ——— 行动指导 ———————————————————————————————————————————————————————
export const STEP_STATES=['not_started','in_progress','awaiting_submission','awaiting_feedback','needs_revision','completed','blocked','paused'] as const;
export type StepState=typeof STEP_STATES[number];
export const BLOCK_TYPES=['information','capability','external_wait','resource_conflict','goal_change'] as const;
export type PlanData={caseId:string;title:string;goal:string;doneWhen:string;mode:'coach'|'draft';
 source:{kind:'candidate'|'direct'|'skill';candidateId:string|null;runId:string|null;packageId:string|null;snapshotId:string|null;carried:{constraints:string[];materialIds:string[];route:string|null}}|null;
 installIds:string[];primaryInstallId:string|null;state:'active'|'paused'|'completed'|'archived';currentStepId:string|null;skipped:{stepId:string;reason:string}[]};
export type StepData={planId:string;order:number;ref:{installId:string|null;skillVersionId:string|null;stepId:string|null};instruction:string;why:string;inputs:string[];
 artifact:{type:string;fields:string[]};rule:Guidance['steps'][number]['completion_rule']|null;doneWhen:string;failureHelp:string;state:StepState;
 completion:{by:'artifact_check'|'self_report'|'human_review';at:string}|null;block:{type:typeof BLOCK_TYPES[number];note:string;at:string}|null};
export type AttemptData={planId:string;stepId:string;n:number;fields:Record<string,string>;materialIds:string[];aiDrafted:boolean;rulesVersion:string|null;submittedAt:string};
export type TeacherReview={id:string;field:string|null;comment:string;returnedAt:string};
export type TeacherHandInReceipt={id:string;sentAt:string;teacherName:string|null;teachingVersion:string|null;teacherReview:TeacherReview|null};
export type FeedbackData={attemptId:string;stepId:string;by:'machine_rule'|'model_review'|'human';findings:{criterion:string;location:string|null;/** v3 Q05: a place inside the field (table rows) */at?:string|null;quote:string|null;problem:string;suggestion:string}[];
 result:'pass'|'needs_revision'|'needs_human'|'unscored';rubricLevels:Record<string,number>;rubricVersion:string|null;appeal:{text:string;at:string;state:'open'|'upheld'|'changed'}|null;
 /** 2026-11-16 (spec 03 §G02/§反馈): an AI review answers, passed or not, what this version already does and the one place
  *  that matters most for the next step — quoting the person's own words there (checked against the work). */
 achieved?:string|null;focus?:FeedbackFocus|null};
export type FeedbackFocus={/** the field */location:string;/** the person's own words, verbatim (null when the model's quote was not in the work) */quote:string|null;point:string;next:string};
export type ReminderData={planId:string|null;stepId:string|null;/** 2026-11-12 续九: the 分身 whose daily reminder this is (its today's step is looked up when it fires). */selfId?:string|null;title:string;channel:'in_app'|'email'|'push';timezone:string;rule:ReminderRule;quiet:{start:string;end:string}|null;
 until:string|null;maxCount:number|null;sent:number;state:'active'|'paused'|'ended'|'unsubscribed';nextRunAt:string|null;lastFiredAt:string|null;stopWhen:'step_completed'|'plan_completed'|'never'};
export type NoticeData={reminderId:string|null;title:string;body:string;link:string|null;firedAt:string;readAt:string|null};

// ——— 方法工作室 ———————————————————————————————————————————————————————
export type SkillData={deliveryContract?:'v1';slug:string;title:string;draft:Guidance;draftHash:string;draftVersion:number;
 provenance:Record<string,'author_material'|'ai_derived'|'author_confirmed'>;
 materialIds:string[];confirmedTests:string[];authorConfirmedAt:string|null;rightsConfirmedAt:string|null;
 visibility:'private'|'group'|'public_requested';group:string[];latestVersionId:string|null;state:'draft'|'published'|'withdrawn'|'disabled'};
export type SkillVersionData={qualityReport?:import('./skill-quality').SkillQualityReport;skillId:string;version:string;guidance:Guidance;contentHash:string;publishedAt:string;testRunIds:string[];
 state:'published'|'withdrawn'|'disabled';withdrawn:{reason:string;alternative:string|null;at:string}|null;disabled:{reason:string;at:string}|null;changelog:string;system:boolean};
export type SkillTestRunData={skillId:string;contentHash:string;results:{testId:string;category:string|null;inferred:boolean;verdict:'pass'|'fail'|'unchecked';reason:string;trace:{at:string;ok:boolean;detail:string}[];output:unknown}[];complete:boolean;at:string};
export type InstallData={skillId:string;skillVersionId:string;purpose:string;dataScope:'none'|'explicit_project_materials';planId:string|null;state:'active'|'paused'|'removed';grantedTools:string[];installedAt:string;
 history:{from:string;to:string;at:string}[]};

export const isTerminalRun=(s:RunState)=>['completed','completed_with_gaps','failed','cancelled'].includes(s);
