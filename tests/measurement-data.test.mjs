import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Box3,Vector3} from 'three';
import {boxCorners,lengthValue,measurementSpace,measurementTag} from '../measurement-data.mjs';

test('print and CAD preserve original Z-up labels across export and GLB reimport',()=>{
  for(const [format,isMetric] of [['stl',false],['step',true],['brep',false]]){
    const space=measurementSpace(format,new Group());
    assert.equal(space.metric,isMetric);assert.deepEqual(space.axes,['x','z','y']);
    const scene=new Group(),model=new Group();
    model.userData.wupaiMeasurement=measurementTag(space);scene.add(model);
    assert.deepEqual(measurementSpace('glb',scene),space);
  }
  assert.equal(lengthValue(.01,measurementSpace('step',new Group()),'', 'mm'),10);
  assert.equal(lengthValue(.01,measurementSpace('brep',new Group()),'', 'mm'),10);
});
test('unknown-unit native engineering geometry never silently acquires glTF metres',()=>{
  const scene=new Group();scene.userData.unitNote='unit unknown';scene.userData.wupaiSourceUp='Z';
  const space=measurementSpace('glb',scene);assert.equal(space.metric,false);assert.deepEqual(space.axes,['x','z','y']);
  assert.equal(lengthValue(10,space,'','mm'),10);
  assert.equal(lengthValue(10,space,'mm','cm'),1);
  const [p,...others]=boxCorners(new Box3(new Vector3(-2,-3,-4),new Vector3(2,3,4)));
  assert.deepEqual(p.toArray(),[-2,-3,-4]);assert.deepEqual(others.at(-1).toArray(),[2,3,4]);
});
