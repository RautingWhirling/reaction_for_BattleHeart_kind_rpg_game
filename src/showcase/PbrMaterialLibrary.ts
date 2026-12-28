import * as THREE from 'three';

export interface PbrMaterialSpec {
  key: 'cobble' | 'stone_wall' | 'roof_slate' | 'roof_wood' | 'plaster' | 'timber' | 'grass' | 'rock';
  repeatX: number;
  repeatY: number;
  tint?: number;
  normalScale?: number;
  roughness?: number;
  metalness?: number;
}

/**
 * Shared CC0 1K PBR Texture & Material Manager (sourced from Poly Haven CC0):
 * Loads Albedo (Diffuse sRGB) + OpenGL Normal Map + Roughness Map once,
 * and produces crisp tiled MeshStandardMaterials with anisotropy for zero blurry stretching!
 */
export class PbrMaterialLibrary {
  private loader = new THREE.TextureLoader();
  private baseTextures = new Map<
    string,
    { diff: THREE.Texture; nor: THREE.Texture; rough: THREE.Texture }
  >();
  private createdMaterials: THREE.Material[] = [];

  private loadTexture(url: string, isColor: boolean): THREE.Texture {
    const tex = this.loader.load(url);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return tex;
  }

  private getBase(key: PbrMaterialSpec['key']) {
    let entry = this.baseTextures.get(key);
    if (!entry) {
      const base = `/assets/textures/${key}`;
      entry = {
        diff: this.loadTexture(`${base}_diff.jpg`, true),
        nor: this.loadTexture(`${base}_nor.jpg`, false),
        rough: this.loadTexture(`${base}_rough.jpg`, false),
      };
      this.baseTextures.set(key, entry);
    }
    return entry;
  }

  public createMaterial(spec: PbrMaterialSpec): THREE.MeshStandardMaterial {
    const base = this.getBase(spec.key);
    const cloneScaled = (tex: THREE.Texture, isColor: boolean) => {
      const c = tex.clone();
      c.wrapS = THREE.RepeatWrapping;
      c.wrapT = THREE.RepeatWrapping;
      c.repeat.set(spec.repeatX, spec.repeatY);
      c.anisotropy = 8;
      c.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      c.needsUpdate = true;
      return c;
    };

    const mat = new THREE.MeshStandardMaterial({
      color: spec.tint ?? 0xffffff,
      map: cloneScaled(base.diff, true),
      normalMap: cloneScaled(base.nor, false),
      normalScale: new THREE.Vector2(spec.normalScale ?? 1.0, spec.normalScale ?? 1.0),
      roughnessMap: cloneScaled(base.rough, false),
      roughness: spec.roughness ?? 0.92,
      metalness: spec.metalness ?? 0.04,
    });
    this.createdMaterials.push(mat);
    return mat;
  }

  public dispose(): void {
    for (const m of this.createdMaterials) m.dispose();
    this.createdMaterials = [];
    for (const entry of this.baseTextures.values()) {
      entry.diff.dispose();
      entry.nor.dispose();
      entry.rough.dispose();
    }
    this.baseTextures.clear();
  }
}
