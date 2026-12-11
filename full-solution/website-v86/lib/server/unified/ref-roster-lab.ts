import type {LabWithSkill} from '../../unified/ref-skills';
import type {RosterEntry,RosterScope} from '../../unified/ref-coverage';

export function labFromRoster(scope:RosterScope,entry:RosterEntry&{refId:string}):LabWithSkill{
 const {source,schoolCode,schoolName}=scope;
 const unit=entry.unit??scope.unit;
 const url=entry.url??source.url;
 const sources=entry.url&&entry.url!==source.url?
  [{role:'directory',title:source.title,url:source.url},{role:'research',title:entry.name,url:entry.url}]:
  [{role:'directory',title:source.title,url:source.url}];
 const evidence='official-directory';
 return {id:entry.refId,name:entry.name,university:schoolName,schoolCode,field:unit,path:scope.unit,cardKind:'lab',evidence,
  scope:scope.unit,url,admissionsUrl:null,directoryUrl:source.url,checkedOn:source.checkedOn,
  skill:{id:entry.refId,title:entry.name,version:source.checkedOn,checkedOn:source.checkedOn,evidence,
   when:'通过校方研究室名单，准备一份有出处的研究方向核对表或联系草稿。',
   confirmed:['已在校方名单找到研究室名称及所列院系。'],
   steps:['打开校方名单，核对研究室名称、所属院系和资料日期。','另查研究室原文，记录一条与自己目标有关的研究线索及出处。','按目标年度确认招生资格、期限、事前联系和导师接收，再整理申请核对表或日文邮件草稿。'],
   standard:['成果列明官方出处和个人研究关联。将尚未找到证据的条件保留为待核。'],sources,sha256:''}};
}
