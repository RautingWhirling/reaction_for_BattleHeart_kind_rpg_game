import * as THREE from 'three';
import { type GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export interface LoadedAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

class AssetLoaderService {
  private loader = new GLTFLoader();
  private cache = new Map<string, Promise<LoadedAsset>>();

  public load(url: string): Promise<LoadedAsset> {
    let promise = this.cache.get(url);
    if (!promise) {
      promise = new Promise<LoadedAsset>((resolve, reject) => {
        this.loader.load(
          url,
          (gltf: GLTF) => {
            this.prepareMaterials(gltf.scene);
            resolve({ scene: gltf.scene, animations: gltf.animations });
          },
          undefined,
          (err) => reject(err)
        );
      });
      this.cache.set(url, promise);
    }
    return promise;
  }

  /**
   * Clones a static architectural/prop/weapon asset safely.
   */
  public async instantiateProp(url: string): Promise<THREE.Object3D> {
    const loaded = await this.load(url);
    const clone = loaded.scene.clone(true);
    this.enableShadows(clone, false);
    return clone;
  }

  /**
   * Clones a rigged SkinnedMesh character preserving all skeleton bindings & clips!
   */
  public async instantiateCharacter(url: string): Promise<{
    root: THREE.Object3D;
    animations: THREE.AnimationClip[];
  }> {
    const loaded = await this.load(url);
    const clone = SkeletonUtils.clone(loaded.scene);
    // Clone materials per character instance so hit-flash doesn't bleed across actors
    clone.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh && mesh.material) {
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => m.clone());
        } else {
          mesh.material = mesh.material.clone();
        }
      }
    });
    this.enableShadows(clone, true);
    return {
      root: clone,
      animations: loaded.animations,
    };
  }

  private prepareMaterials(root: THREE.Object3D): void {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
          const std = m as THREE.MeshStandardMaterial;
          // Stylized Battleheart matte-vibrant finish
          std.roughness = Math.min(0.88, Math.max(0.55, std.roughness));
          std.metalness = Math.min(0.28, std.metalness);
        }
      }
    });
  }

  private enableShadows(root: THREE.Object3D, isSkinned: boolean): void {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (isSkinned) {
          mesh.frustumCulled = false;
        }
      }
    });
  }
}

export const assetLoader = new AssetLoaderService();
