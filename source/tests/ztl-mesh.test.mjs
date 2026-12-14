import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeZtlMesh} from '../ztl-mesh.mjs';

import {ztlFixture as fixture} from './fixtures/ztl-fixture.mjs';

test('reads genuine indexed mesh fields and rotates the ZBrush frame into Y-up',()=>{
 const {parts}=decodeZtlMesh(fixture());assert.equal(parts.length,1);assert.equal(parts[0].name,'Triangle');
 assert.deepEqual([...parts[0].indices],[0,1,2]);assert.deepEqual([...parts[0].positions].map(x=>x||0),[0,0,0,1,0,0,0,-2,1]);
});
test('declines incomplete topology, invalid indices, broken records and other document types',()=>{
 for(const source of [fixture({badIndex:true}),fixture({pointCount:17}),fixture().subarray(0,-10),Buffer.alloc(92)]){
   assert.throws(()=>decodeZtlMesh(source));
 }
});

test('uses the active subtool and eye flags without adding hidden or deformer geometry',()=>{
 const options={secondary:true,folder:'参考'};
 assert.deepEqual(decodeZtlMesh(fixture(options)).parts.map(p=>p.name),['Triangle']);
 assert.deepEqual(decodeZtlMesh(fixture({...options,secondaryVisible:true})).parts.map(p=>p.name),['Triangle','Second']);
});
