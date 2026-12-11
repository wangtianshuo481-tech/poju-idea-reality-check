'use client';

import {BookOpen,ChevronRight,Landmark} from 'lucide-react';
import {t} from '../poju/poju-i18n';
import {DemoBanner} from './u-kit';
import './u-library.css';

export function ResourceLibrary(){
 return <div className="pj-page us-page ul-library rl-hub">
  <DemoBanner/>
  <header className="us-top"><h1>{t('方法与资料')}</h1></header>
  <div className="rl-entries">
   <a href="#/library/methods"><BookOpen className="rl-entry-icon" size={22} aria-hidden="true"/><div><h2>{t('指导方法')}</h2><p>{t('按任务类型浏览指导步骤和完成标准。')}</p></div><ChevronRight size={18} aria-hidden="true"/></a>
   <a href="#/library/objects"><Landmark className="rl-entry-icon" size={22} aria-hidden="true"/><div><h2>{t('学校与导师')}</h2><p>{t('查找大学、研究室、导师及其官方资料。')}</p></div><ChevronRight size={18} aria-hidden="true"/></a>
  </div>
  <section className="rl-shelf"><h2>{t('学习与练习')}</h2>
   <nav aria-label={t('学习与练习')}><a href="#/library/saved">{t('我的收藏')}</a><a href="#/library/shared">{t('老师给你的练习')}</a><a href="#/library/versions">{t('已发布的方法')}</a><a href="#/library/installs">{t('我的安装')}</a><a href="#/library/free">{t('免费练习')}</a><a href="#/library/system">{t('系统方法')}</a></nav>
  </section>
 </div>;
}

export {WorkspaceMethodLibrary as GuidanceLibrary} from '../products/workspace-method-library';
