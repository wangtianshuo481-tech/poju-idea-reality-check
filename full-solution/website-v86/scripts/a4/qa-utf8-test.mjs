import assert from 'node:assert/strict';
import {readQAJson} from '../qa-request-body.mjs';
import {createIslandHost} from '../island-test-host.mjs';

// The synthetic preview proxy is allowed to receive arbitrary UTF-8 chunks.
// Deliberately split every three-byte Chinese character and four-byte emoji;
// the actual product route is then exercised with the reconstructed payload.
const source='合成😀'+ '字'.repeat(3996),items=[1,2,3].map(n=>({clientItemId:`qa-item-${n}`,title:`合成材料${n}`,text:source}));
const raw=Buffer.from(JSON.stringify({generation:1,operationId:'qa-long-material-operation',selfId:'self-will-be-replaced',items}));
const chunks=[];for(let i=0;i<raw.length;i+=2)chunks.push(raw.subarray(i,i+2));
const incorrect=JSON.parse(chunks.map(chunk=>chunk.toString()).join(''));
assert.notEqual(incorrect.items[0].text,source,'old proxy corrupted a split UTF-8 character');
const decoded=await readQAJson(chunks);assert.deepEqual(decoded.items,items);assert.equal(decoded.items[0].text.length,4000);
const h=await createIslandHost({owner:'a4-qa-decoding-synthetic'});
try{const self=(await h.call('POST','/selves',{generation:1,operationId:'qa-decoding-create-self',idea:'仅供合成验收'})).self;decoded.selfId=self.id;const response=await h.http('POST','/materials/batch',decoded),result=await response.json();assert.equal(response.status,200,JSON.stringify(result));assert.deepEqual(result.materials.map(m=>m.text),items.map(m=>m.text));console.log(JSON.stringify({passed:true,checks:5,scope:'Preview proxy UTF-8 chunking and actual isolated HTTP material batch',productionWrites:0,realProviderCalls:0}));}finally{h.cleanup();}
