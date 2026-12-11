'use client';

import {useId,useState,type Ref} from 'react';
import {Check,Search} from 'lucide-react';
import {LANGS,type Lang} from '../../lib/i18n/core';
import {keep} from './poju-i18n';

const searchText=(text:string)=>text.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const aliases:Partial<Record<Lang,string>>={zh:keep('中文 简体中文 普通话 mandarin'),'zh-Hant':keep('中文 繁体中文 繁體中文 traditional taiwan'),en:keep('英语 英語 英文 english eigo'),ja:keep('日语 日語 日本语 日本語 日文 japanese nihongo'),ko:keep('韩语 韓語 韩国语 韓国語 hangul'),my:keep('缅甸语 緬甸語 myanmar'),ar:keep('阿拉伯语 アラビア語'),hi:keep('印地语 ヒンディー語'),th:keep('泰语 泰語 タイ語'),ne:keep('尼泊尔语 ネパール語'),de:keep('德语 德語 ドイツ語'),fr:keep('法语 法語 フランス語'),es:keep('西班牙语 スペイン語'),pt:keep('葡萄牙语 ポルトガル語'),ru:keep('俄语 俄語 ロシア語'),uk:keep('乌克兰语 ウクライナ語'),vi:keep('越南语 ベトナム語'),id:keep('印尼语 インドネシア語'),tr:keep('土耳其语 トルコ語'),it:keep('意大利语 イタリア語'),nl:keep('荷兰语 オランダ語'),pl:keep('波兰语 ポーランド語'),ms:keep('马来语 マレー語'),fil:keep('菲律宾语 フィリピン語')};

export function LanguageChoices({searchLabel,noResults,onChoose,selected,pending,searchRef,className=''}:{
 searchLabel:string;noResults:string;onChoose:(lang:Lang)=>void;selected?:Lang;pending:Lang|null;
 searchRef?:Ref<HTMLInputElement>;className?:string;
}){
 const [query,setQuery]=useState('');
 const id=useId();
 const term=searchText(query);
 const options=LANGS.filter(language=>searchText([language.label,language.english,language.locale,language.id,aliases[language.id]].join(' ')).includes(term));
 return <div className={'pl-picker '+className} aria-busy={pending!==null}>
  <div className="pl-search">
   <label className="pl-sr" htmlFor={id}>{searchLabel}</label>
   <Search size={17} aria-hidden="true"/>
   <input id={id} ref={searchRef} value={query} onChange={event=>setQuery(event.target.value)} type="search" autoComplete="off"
    spellCheck={false} placeholder={searchLabel} dir="auto"/>
  </div>
  <div className="pl-choices">
   {options.map(language=><button type="button" key={language.id} aria-pressed={selected===undefined?undefined:selected===language.id}
    aria-disabled={pending!==null} data-loading={pending===language.id||undefined} lang={language.html} dir={language.dir}
    onClick={()=>{if(pending===null)onChoose(language.id);}}>
    <span>{language.label}</span>{language.english!==language.label?<small lang="en" dir="ltr">{language.english}</small>:null}
    {selected===language.id?<Check size={15} aria-hidden="true"/>:null}
   </button>)}
   {options.length?null:<p className="pl-no-results" role="status">{noResults}</p>}
  </div>
 </div>;
}
