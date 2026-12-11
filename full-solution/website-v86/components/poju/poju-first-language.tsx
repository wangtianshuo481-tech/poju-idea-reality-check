'use client';
import {PRODUCT_NAME} from '../../lib/product-brand';

/** Neutral loading state; language selection lives only inside the workspace menu. */
export function LanguagePending(){
 return <main className="pj-gate pl-pending" aria-busy="true"><span lang="en" className="pl-brand">{PRODUCT_NAME}</span></main>;
}
