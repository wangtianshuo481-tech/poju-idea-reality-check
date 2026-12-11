import type {Ownership} from './ref-library';

export type RosterKind='lab'|'faculty';
export type RosterSource={title:string;url:string;checkedOn:string};
export type RosterEntry={name:string;refId:string|null;match:'new'|'existing'|'pending';role?:string;url?:string;unit?:string;romaji?:string};
export type RosterScope={id:string;schoolCode:string;schoolName:string;unit:string;kind:RosterKind;source:RosterSource;expected:number|null;entries:RosterEntry[]};

export type IdentitySource={id:string;title:string;url:string;asOf:string;scope:string};
export type IdentityRecord={code:string;officialName:string;sourceIds:string[];
 registration?:{since:string|null;ceasedOn:string|null;successorCode:string|null}};
export type IdentityAudit={
 officialTotal:{national:number;public:number;private:number;total:number;asOf:string;source:IdentitySource}|null;
 registry?:{source:IdentitySource;dataUrl:string;sha256:string;registered:number;ceased:number;unmatchedCodes:string[];
  history:{code:string;name:string;ceasedOn:string;successorCode:string|null;successorName:string|null}[]};
 sources:IdentitySource[];verified:IdentityRecord[];
};

export type SchoolCoverageView={
 code:string;name:string;prefecture:string;prefectureCode:string;ownership:Ownership;site:string|null;
 successor:{code:string;name:string}|null;hasSkill:boolean;labs:number;labDetails:number;directories:number;faculty:number;
 rosterScopes:number;checkedScopes:number;identity:IdentityRecord|null;
};
export type RosterScopeView=Omit<RosterScope,'entries'|'schoolCode'|'schoolName'>&{
 listed:number;available:number;missing:number|null;
 entries:(RosterEntry&{available:boolean})[];
};
export type CoverageRelease={id:string;state:'waiting'|'published'|'reverted';labs:number;faculty:number;checkedOn:string;supplements?:Omit<CoverageRelease,'supplements'>[]};
export type CoveragePage={
 canCurate?:boolean;
 rows:SchoolCoverageView[];total:number;limit:number;offset:number;release:CoverageRelease;
 totals:{schools:number;universitySkills:number;successors:number;schoolsWithLabs:number;schoolsWithFaculty:number;
  labs:number;labDetails:number;directories:number;faculty:number;scopedSchools:number;scopes:number;verifiedIdentities:number};
 identitySources:IdentitySource[];officialTotal:IdentityAudit['officialTotal'];
 registry:IdentityAudit['registry']|null;
};
export type CoverageDetail={school:SchoolCoverageView;scopes:RosterScopeView[];identitySources:IdentitySource[]};
