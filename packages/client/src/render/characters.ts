import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

export const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

/** Pour la planche de postures. */
export async function loadCharacterForDev(url: string): Promise<() => THREE.Object3D> {
  const g = await gltf.loadAsync(url); return () => { const c = clone(g.scene); c.traverse((o) => { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; }); return c; };
}
