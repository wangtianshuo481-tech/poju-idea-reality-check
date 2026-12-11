import type {CapabilityDependency} from './capability-types';
export const MARKET_CATEGORIES=['language','admissions','research','lab','writing','work','other'] as const;
export type MarketCategory=typeof MARKET_CATEGORIES[number];
export interface MarketDraft {
 packageId:string;releaseId:string;methodIds:string[];
 name:string;creatorName:string;creatorBio:string;tagline:string;audience:string;category:MarketCategory;
 coverTone:string;example:string;inputs:string;instructions:string;
 amount:number;currency:'jpy';charge:'free'|'one_time';
 trial:{enabled:boolean;days:number;requests:number};
 terms:{durationDays:number|null;updates:'pinned_version';allowDownload:boolean;allowModify:boolean;allowRedistribute:boolean;afterSale:string};
}
export interface MarketMethodSummary {id:string;name:string;description:string;inputs:string;output:string;limits:string;dependencies:CapabilityDependency[];}
export interface MarketProduct {
 id:string;version:number;status:'draft'|'listed'|'stopped';draft:MarketDraft;offerId?:string;offerNumber:number;
 // Private saved-draft preview never carries a purchasable immutable offer ID.
 draftPreview?:boolean;
 // Seller-only: limits written in sub-methods left out of this listing (buyers will not see them).
 excludedLimits?:{methodId:string;name:string;limits:string}[];
 // Seller-only view of the immutable offer, separate from the editable draft.
 publishedOffer?:{id:string;number:number;listing:MarketDraft};
 methods:MarketMethodSummary[];sourceSummary:{title:string;kind:string;readStatus:string}[];
 createdAt:string;updatedAt:string;
 viewer?:{isSeller:boolean;entitlement:MarketEntitlement|null;order:MarketOrder|null};
}
export interface MarketOrder {
 id:string;buyerOwner:string;sellerOwner:string;productId:string;offerId:string;productName:string;
 amount:number;currency:'jpy';mode:'free'|'paid_test';
 status:'pending'|'paid'|'failed'|'cancelled'|'expired'|'refunded';fulfillment:'pending'|'delivered'|'failed';
 orderHash:string;paymentSessionId?:string;checkoutURL?:string;paymentIntentId?:string;
 createdAt:string;updatedAt:string;expiresAt:string;version:number;error?:string;
}
export interface MarketEntitlement {
 id:string;buyerOwner:string;productId:string;offerId:string;productName:string;creatorName:string;
 orderId?:string;mode:'free'|'trial'|'paid_test';status:'active'|'revoked';expiresAt?:string;
 requestLimit?:number;requestsUsed:number;version:number;createdAt:string;updatedAt:string;
 packageId:string;releaseId:string;methodIds:string[];
 // Read-only summary of this right's immutable offer, never payment authority.
 offerSummary?:{number:number;amount:number;terms:MarketDraft['terms'];methodNames:string[]};
}
export interface MarketCapabilities {
 payment:{available:boolean;mode:'stripe_test_only'|'unavailable';reason:string};
 settlement:{available:false;reason:string};feeRate:null;catalogAudience:'authenticated_site_visitors';
 readiness?:MarketReadiness;
}
export interface MarketReadiness {
 status:'blocked';livePayments:false;automaticFulfillment:false;creatorSettlement:false;
 checks:{id:string;status:'ready'|'missing'|'blocked';label:string;nextStep:string}[];
}
export interface MarketCatalog extends MarketCapabilities {products:MarketProduct[];categories:MarketCategory[];}
export interface MarketMine extends MarketCapabilities {orders:MarketOrder[];entitlements:MarketEntitlement[];}
// Owner-only immutable delivery summary. No original method steps, reference
// bodies, creator identity keys, payment credentials or buyer conversations.
export interface MarketReceipt {
 scope:{ownerKey:string;generation:number;entitlementId:string};
 entitlement:MarketEntitlement;
 offer:{id:string;number:number;contentHash:string;listing:MarketDraft;license:string;methods:MarketMethodSummary[];createdAt:string};
 currentListing:{status:'draft'|'listed'|'stopped';offerId:string|null;offerNumber:number|null};
 delivery:{packageReady:boolean;invocationAvailable:boolean;downloadAvailable:boolean;requiresExplicitConnection:true};
}
export interface MarketSeller extends MarketCapabilities {
 products:MarketProduct[];orders:MarketOrder[];
 earnings:{currency:'jpy';actualGross:number;actualRefunds:number;testGross:number;testRefunds:number;platformFees:null;settleable:null;paidOut:null};
 packages:{id:string;name:string;version:number;releases:{id:string;number:number;hash:string;visibility:string;name?:string;creatorName?:string;audience?:string;description?:string;methods:MarketMethodSummary[]}[]}[];
}
