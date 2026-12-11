export type MarketOperationMarker={ownerKey:string;generation:number;operationId:string;requestHash:string;expiresAt:number};
type Storage=Pick<globalThis.Storage,'getItem'|'setItem'|'removeItem'>;
export const marketOperationKey=(ownerKey:string,generation:number)=>`studio:capability-pending:appgprj_6ae6151636a48191ab10f6bab3298873:${ownerKey}:${generation}:market`;
export function rememberMarketOperation(storage:Storage,scope:Omit<MarketOperationMarker,'expiresAt'>,now=Date.now()){
 const key=marketOperationKey(scope.ownerKey,scope.generation);let prior:MarketOperationMarker|null;
 try{prior=JSON.parse(storage.getItem(key)||'null');}catch{throw Error('设备中的交易操作编号无法核对，尚未发送。请保留输入后检查恢复状态。');}
 // Earlier recovery markers were already bound by the storage key and
 // generation, but did not duplicate ownerKey inside their metadata.
 if(prior&&prior.ownerKey===undefined)prior={...prior,ownerKey:scope.ownerKey};
 if(prior&&Number.isFinite(prior.expiresAt)&&prior.expiresAt<=now){storage.removeItem(key);prior=null;}
 if(prior&&(!/^[\w-]{8,100}$/.test(prior.operationId)||!/^[a-f0-9]{64}$/.test(prior.requestHash)||prior.ownerKey!==scope.ownerKey||prior.generation!==scope.generation||!Number.isFinite(prior.expiresAt)||prior.expiresAt>now+86410000))throw Error('设备有无法核对的交易标记，尚未发送新操作。');
 if(prior&&(prior.operationId!==scope.operationId||prior.requestHash!==scope.requestHash))throw Object.assign(Error('已有交易或下载准备尚未核对，请先核对原操作；没有发送新请求。'),{capabilityOperation:prior});
 const marker=prior??{...scope,expiresAt:now+86400000};
 try{storage.setItem(key,JSON.stringify(marker));if(storage.getItem(key)!==JSON.stringify(marker))throw Error();}catch{throw Error('当前设备无法保留交易操作编号，尚未发送请求。请恢复存储后再操作。');}
 return marker;
}
export function clearMarketOperation(storage:Storage,marker:MarketOperationMarker){
 const key=marketOperationKey(marker.ownerKey,marker.generation);try{const prior=JSON.parse(storage.getItem(key)||'null');if(prior?.operationId===marker.operationId&&prior.requestHash===marker.requestHash&&prior.ownerKey===marker.ownerKey&&prior.generation===marker.generation)storage.removeItem(key);}catch{/* Keep uncertain recovery state. */}
}
export async function boundedMarketOperation<T>(work:Promise<T>){let timer:ReturnType<typeof setTimeout>;try{return await Promise.race([work,new Promise<T>((_,reject)=>{timer=setTimeout(()=>reject(Error('等待已结束，原请求可能已保存。请核对原操作，不要新建订单或重复付款。')),15000);})]);}finally{clearTimeout(timer!);}}
