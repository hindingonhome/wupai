import {LoadingManager} from 'three';
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';

// Codec URLs belong to the application, even when a model supplies a ZIP resource resolver.
const codecManager = new LoadingManager();
codecManager.setURLModifier(path => globalThis.MUSEUM_ASSETS?.[path] || path);
const draco = new DRACOLoader(codecManager).setDecoderPath('./assets/decoders/').setWorkerLimit(2);

export async function parseGltfScene(data, path = '', manager) {
  const loader = new GLTFLoader(manager).setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);
  const {scene, parser} = await loader.parseAsync(data, path);
  for (const [material, reference] of parser.associations) {
    if (material.isMaterial && parser.json.materials?.[reference.materials]?.pbrMetallicRoughness?.baseColorFactor) {
      material.userData.authoredBaseColor = true;
    }
  }
  return scene;
}
