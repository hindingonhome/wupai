import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Box3,Vector3} from 'three';
import {readExtraModel} from '../extra-model-readers.mjs';
import {readModelFile} from '../viewer.mjs';

test('FBX decoder honors source units and the displayed model recenters the same geometry',async()=>{
 const filename='world-units.fbx';
 const data=await readFile(new URL('fixtures/'+filename,import.meta.url));
 const scene=await readExtraModel(new File([data],filename));
 const mesh=scene.getObjectByName('BronzeBlock');
 assert.equal(mesh.material.name,'ArchiveCopper');
 assert.equal(mesh.geometry.attributes.uv.count,36);
 // Blender 5.1 authored this cube at (2,-3,1)m with scale (1,.5,.25)
 // and a 25-degree Z rotation. The exported FBX uses Y up and centimeters.
 const bounds=new Box3().setFromObject(scene);
 const expected=[.882383108,.75,2.124227762,3.117616892,1.25,3.875772238];
 [...bounds.min.toArray(),...bounds.max.toArray()].forEach((n,i)=>assert.ok(Math.abs(n-expected[i])<1e-5));
 const prepared=await readModelFile(new File([data],filename));
 const result=new Box3().setFromObject(prepared,true);
 const actualSource=new Box3().setFromObject(scene,true);
 assert.ok(result.getCenter(new Vector3()).length()<1e-5);
 assert.ok(result.getSize(new Vector3()).distanceTo(actualSource.getSize(new Vector3()))<1e-5);
 const finished=prepared.getObjectByName('BronzeBlock');
 assert.equal(finished.material.color.getHex(),mesh.material.color.getHex());
 assert.equal(finished.geometry.attributes.uv.count,36);
});
