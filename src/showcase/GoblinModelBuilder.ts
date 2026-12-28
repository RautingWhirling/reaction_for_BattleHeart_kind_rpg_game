import * as THREE from 'three';

export type GoblinVariantId =
  | 'goblin_thug'
  | 'goblin_archer'
  | 'goblin_shaman'
  | 'goblin_brute';

export type GoblinAnimState = 'idle' | 'move' | 'attack' | 'cast' | 'hit' | 'death';

export interface CustomGoblinRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  handL: THREE.Group;
  handR: THREE.Group;
  shamanOrb?: THREE.Mesh;
  materials: Array<{
    mat: THREE.MeshStandardMaterial;
    baseEmissive: number;
    baseEmissiveIntensity: number;
  }>;
  weapons: THREE.Object3D[];
  updateAnimation: (
    dt: number,
    state: GoblinAnimState,
    stateProgress: number,
    elapsed: number
  ) => void;
}

/**
 * Dedicated Custom Articulated 3D Goblin Sculpt (Zero Human-Model Reuse!):
 * Authentic Battleheart Legacy Goblin silhouettes:
 * - Compact hunched body, oversized expressive goblin skull, long swept-back pointed ears,
 *   hooked nose, sharp tusks, glowing amber eyes, distinct tribal armor/masks & weapons
 * - Smooth procedural skeletal animation (Idle / Run / Attack / Cast / Hit / Death) with ZERO rolling bugs!
 */
export function buildCustomGoblinRig(variant: GoblinVariantId): CustomGoblinRig {
  const root = new THREE.Group();
  const materials: CustomGoblinRig['materials'] = [];
  const weapons: THREE.Object3D[] = [];

  const trackStd = (opts: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial(opts);
    materials.push({
      mat: m,
      baseEmissive: m.emissive.getHex(),
      baseEmissiveIntensity: m.emissiveIntensity,
    });
    return m;
  };

  const isBrute = variant === 'goblin_brute';
  const isShaman = variant === 'goblin_shaman';
  const isArcher = variant === 'goblin_archer';

  // Variant-specific rich goblin skin & clothing palettes
  const skinHex = isBrute ? 0x4d7c3f : isShaman ? 0x4f9447 : isArcher ? 0x5c9b49 : 0x64a84c;
  const skinDarkHex = isBrute ? 0x36592c : 0x3f7334;
  const clothHex = isShaman ? 0x2d4a3e : isArcher ? 0x4b5563 : isBrute ? 0x5c2620 : 0x453226;

  const skinMat = trackStd({ color: skinHex, roughness: 0.72, metalness: 0.04 });
  const skinDarkMat = trackStd({ color: skinDarkHex, roughness: 0.78 });
  const leatherMat = trackStd({ color: clothHex, roughness: 0.84 });
  const beltMat = trackStd({ color: 0x3a2518, roughness: 0.8 });
  const ironMat = trackStd({ color: 0x64748b, roughness: 0.42, metalness: 0.72 });
  const boneMat = trackStd({ color: 0xe7e0cf, roughness: 0.68 });
  const goldMat = trackStd({ color: 0xd97706, roughness: 0.4, metalness: 0.55 });
  const woodMat = trackStd({ color: 0x6b4226, roughness: 0.82 });
  const eyeMat = trackStd({
    color: 0xfef08a,
    emissive: isShaman ? 0x4ade80 : 0xf59e0b,
    emissiveIntensity: 1.35,
    roughness: 0.2,
  });

  const scale = isBrute ? 1.32 : isShaman ? 1.02 : 0.94;
  root.scale.setScalar(scale);

  // =========================================================================
  // 1. Articulated Legs (Short bowed goblin legs anchored at hip height y = 0.46)
  // =========================================================================
  const makeLeg = (side: -1 | 1): THREE.Group => {
    const hip = new THREE.Group();
    hip.position.set(side * (isBrute ? 0.21 : 0.16), 0.48, 0);

    const thigh = new THREE.Mesh(
      new THREE.CylinderGeometry(isBrute ? 0.12 : 0.085, isBrute ? 0.1 : 0.072, 0.28, 8),
      leatherMat
    );
    thigh.position.set(0, -0.14, 0.02);
    thigh.castShadow = true;

    const shin = new THREE.Mesh(
      new THREE.CylinderGeometry(isBrute ? 0.095 : 0.068, isBrute ? 0.08 : 0.06, 0.22, 8),
      skinMat
    );
    shin.position.set(0, -0.34, -0.02);
    shin.castShadow = true;

    // Wide clawed goblin foot / boot
    const foot = new THREE.Mesh(
      new THREE.BoxGeometry(isBrute ? 0.2 : 0.14, 0.1, isBrute ? 0.3 : 0.24),
      beltMat
    );
    foot.position.set(0, -0.43, 0.05);
    foot.castShadow = true;

    hip.add(thigh, shin, foot);
    return hip;
  };

  const legL = makeLeg(-1);
  const legR = makeLeg(1);
  root.add(legL, legR);

  // =========================================================================
  // 2. Hunched Goblin Torso + Tribal Vest / Belt / Loincloth / Pauldron
  // =========================================================================
  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, 0.48, 0);
  root.add(bodyGroup);

  const pelvis = new THREE.Mesh(
    new THREE.CylinderGeometry(isBrute ? 0.28 : 0.21, isBrute ? 0.3 : 0.23, 0.22, 10),
    leatherMat
  );
  pelvis.position.y = 0.08;
  pelvis.castShadow = true;
  bodyGroup.add(pelvis);

  // Ragged leather loincloth flap front & back
  const flapGeo = new THREE.BoxGeometry(isBrute ? 0.26 : 0.2, 0.26, 0.05);
  const frontFlap = new THREE.Mesh(flapGeo, beltMat);
  frontFlap.position.set(0, -0.05, isBrute ? 0.27 : 0.21);
  const backFlap = new THREE.Mesh(flapGeo, beltMat);
  backFlap.position.set(0, -0.05, -(isBrute ? 0.27 : 0.21));
  bodyGroup.add(frontFlap, backFlap);

  // Muscular hunched upper chest (Brute is broad & barrel-chested; Thug/Archer/Shaman lean & hunched)
  const chest = new THREE.Mesh(
    new THREE.CylinderGeometry(isBrute ? 0.38 : 0.24, isBrute ? 0.27 : 0.19, isBrute ? 0.56 : 0.44, 10),
    isBrute ? skinMat : leatherMat
  );
  chest.position.set(0, isBrute ? 0.4 : 0.34, 0.05);
  chest.rotation.x = 0.18; // Permanent sculpted hunch (NOT added every frame!)
  chest.castShadow = true;
  bodyGroup.add(chest);

  // Leather cross-strap & studded belt
  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(isBrute ? 0.3 : 0.225, isBrute ? 0.3 : 0.225, 0.1, 10),
    beltMat
  );
  belt.position.set(0, 0.16, 0.02);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.08), goldMat);
  buckle.position.set(0, 0.16, isBrute ? 0.3 : 0.23);
  bodyGroup.add(belt, buckle);

  // Variant torso accessories
  if (isBrute) {
    // Spiked Iron War-Pauldron on Left Shoulder + diagonal chest leather harness!
    const pauldron = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62),
      ironMat
    );
    pauldron.position.set(-0.36, 0.64, 0.06);
    pauldron.rotation.z = 0.45;
    pauldron.castShadow = true;
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.18, 6), boneMat);
      sp.position.set(-0.44 + i * 0.06, 0.78 + (i === 1 ? 0.05 : 0), 0.04 + (i - 1) * 0.08);
      sp.rotation.z = 0.45;
      bodyGroup.add(sp);
    }
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.66, 0.52), beltMat);
    strap.position.set(0, 0.42, 0.05);
    strap.rotation.z = 0.52;
    bodyGroup.add(pauldron, strap);
  } else if (isShaman) {
    // Bone bead necklace & tattered dark-emerald shaman cloak!
    for (let i = 0; i < 6; i++) {
      const a = -0.9 + (i / 5) * 1.8;
      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 6), boneMat);
      bead.position.set(Math.sin(a) * 0.22, 0.5, 0.14 + Math.cos(a) * 0.12);
      bodyGroup.add(bead);
    }
    const cloak = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.08), leatherMat);
    cloak.position.set(0, 0.24, -0.2);
    cloak.rotation.x = 0.22;
    cloak.castShadow = true;
    bodyGroup.add(cloak);
  } else if (isArcher) {
    // Wooden arrow quiver with feathered arrows strapped diagonally across back!
    const quiver = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.065, 0.44, 8), beltMat);
    quiver.position.set(-0.1, 0.4, -0.22);
    quiver.rotation.z = 0.35;
    quiver.rotation.x = -0.15;
    for (let i = -1; i <= 1; i++) {
      const fletch = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.1, 5), boneMat);
      fletch.position.set(-0.18 + i * 0.04, 0.62, -0.24);
      bodyGroup.add(fletch);
    }
    bodyGroup.add(quiver);
  } else {
    // Goblin Thug: ragged crimson neckerchief scarf!
    const scarfMat = trackStd({ color: 0xb91c1c, roughness: 0.82 });
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.055, 6, 12), scarfMat);
    scarf.rotation.x = Math.PI / 2 + 0.2;
    scarf.position.set(0, 0.55, 0.08);
    bodyGroup.add(scarf);
  }

  // =========================================================================
  // 3. Expressive Sculpted Goblin Head (Pointed Long Ears, Hooked Nose, Tusks, Glowing Eyes!)
  // =========================================================================
  const headGroup = new THREE.Group();
  headGroup.position.set(0, isBrute ? 0.7 : 0.58, 0.14);
  bodyGroup.add(headGroup);

  // Cranium + jutting goblin jaw
  const cranium = new THREE.Mesh(
    new THREE.SphereGeometry(isBrute ? 0.26 : 0.23, 14, 12),
    skinMat
  );
  cranium.scale.set(1.06, 0.92, 1.04);
  cranium.position.y = 0.18;
  cranium.castShadow = true;
  headGroup.add(cranium);

  const jaw = new THREE.Mesh(
    new THREE.BoxGeometry(isBrute ? 0.34 : 0.26, 0.14, 0.24),
    skinDarkMat
  );
  jaw.position.set(0, 0.05, 0.1);
  headGroup.add(jaw);

  // Prominent hooked goblin nose!
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.22, 6), skinDarkMat);
  nose.rotation.x = Math.PI * 0.56;
  nose.position.set(0, 0.16, 0.28);
  headGroup.add(nose);

  // Fierce brow ridge & glowing slanted goblin eyes
  const brow = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.065, 0.12), skinDarkMat);
  brow.position.set(0, 0.25, 0.21);
  headGroup.add(brow);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), eyeMat);
    eye.scale.set(1.25, 0.78, 0.8);
    eye.position.set(side * 0.095, 0.2, 0.22);
    headGroup.add(eye);

    // Iconic LONG swept-back pointed Goblin Ears!
    const ear = new THREE.Mesh(
      new THREE.ConeGeometry(0.078, isBrute ? 0.4 : 0.48, 6),
      skinMat
    );
    ear.position.set(side * 0.34, 0.22, -0.04);
    ear.rotation.z = -side * 1.32;
    ear.rotation.y = side * 0.38;
    ear.castShadow = true;
    headGroup.add(ear);

    // Pointed lower fangs/tusks jutting upward!
    const tusk = new THREE.Mesh(
      new THREE.ConeGeometry(isBrute ? 0.036 : 0.022, isBrute ? 0.14 : 0.08, 5),
      boneMat
    );
    tusk.position.set(side * (isBrute ? 0.11 : 0.075), 0.09, 0.22);
    tusk.rotation.x = 0.2;
    headGroup.add(tusk);
  }

  // Distinct Headgear per Goblin Class
  if (isShaman) {
    // Carved tribal skull crest & colorful shaman feathers!
    const mask = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.12), boneMat);
    mask.position.set(0, 0.26, 0.22);
    const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.26, 6), boneMat);
    hornL.position.set(-0.18, 0.42, 0.14);
    hornL.rotation.z = 0.45;
    const hornR = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.26, 6), boneMat);
    hornR.position.set(0.18, 0.42, 0.14);
    hornR.rotation.z = -0.45;
    const featherMat = trackStd({ color: 0x10b981, emissive: 0x059669, emissiveIntensity: 0.35 });
    for (let i = -1; i <= 1; i++) {
      const feather = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.3, 5), featherMat);
      feather.position.set(i * 0.09, 0.48, -0.02);
      feather.rotation.z = -i * 0.35;
      feather.rotation.x = -0.25;
      headGroup.add(feather);
    }
    headGroup.add(mask, hornL, hornR);
  } else if (isBrute) {
    // Iron banded war-helm with twin curved bull horns!
    const helm = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52),
      ironMat
    );
    helm.position.y = 0.2;
    for (const side of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.28, 6), boneMat);
      h.position.set(side * 0.26, 0.34, 0.04);
      h.rotation.z = -side * 0.72;
      headGroup.add(h);
    }
    headGroup.add(helm);
  } else if (isArcher) {
    // Scout leather cap + brass goggles pushed onto forehead!
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.245, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
      leatherMat
    );
    cap.position.y = 0.2;
    for (const side of [-1, 1]) {
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 10), goldMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(side * 0.085, 0.3, 0.21);
      headGroup.add(lens);
    }
    headGroup.add(cap);
  } else {
    // Goblin Thug: spiky dark mohawk tuft!
    const hairMat = trackStd({ color: 0x1e293b, roughness: 0.9 });
    for (let i = 0; i < 3; i++) {
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 5), hairMat);
      tuft.position.set(0, 0.42 - i * 0.03, 0.06 - i * 0.11);
      tuft.rotation.x = -0.35 - i * 0.25;
      headGroup.add(tuft);
    }
  }

  // =========================================================================
  // 4. Long Lanky Articulated Arms + Class-Specific Sculpted Weapons!
  // =========================================================================
  const makeArm = (side: -1 | 1): { arm: THREE.Group; hand: THREE.Group } => {
    const shoulder = new THREE.Group();
    shoulder.position.set(
      side * (isBrute ? 0.42 : 0.27),
      isBrute ? 0.58 : 0.48,
      0.06
    );

    const upper = new THREE.Mesh(
      new THREE.CylinderGeometry(isBrute ? 0.115 : 0.068, isBrute ? 0.095 : 0.058, 0.28, 8),
      skinMat
    );
    upper.position.y = -0.14;
    upper.castShadow = true;

    const wristBand = new THREE.Mesh(
      new THREE.CylinderGeometry(isBrute ? 0.105 : 0.068, isBrute ? 0.105 : 0.068, 0.09, 8),
      isBrute ? ironMat : beltMat
    );
    wristBand.position.y = -0.34;

    const forearm = new THREE.Mesh(
      new THREE.CylinderGeometry(isBrute ? 0.098 : 0.06, isBrute ? 0.082 : 0.05, 0.24, 8),
      skinDarkMat
    );
    forearm.position.set(0, -0.36, 0.04);
    forearm.rotation.x = -0.35;
    forearm.castShadow = true;

    const hand = new THREE.Group();
    hand.position.set(0, -0.47, 0.1);
    const fist = new THREE.Mesh(new THREE.SphereGeometry(isBrute ? 0.095 : 0.065, 8, 6), skinMat);
    hand.add(fist);

    shoulder.add(upper, wristBand, forearm, hand);
    return { arm: shoulder, hand };
  };

  const leftA = makeArm(-1);
  const rightA = makeArm(1);
  bodyGroup.add(leftA.arm, rightA.arm);

  let shamanOrb: THREE.Mesh | undefined;

  if (variant === 'goblin_thug') {
    // Dual jagged curved Goblin Daggers!
    const buildGoblinDagger = () => {
      const g = new THREE.Group();
      const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 6), woodMat);
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.05), ironMat);
      guard.position.y = 0.08;
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.46, 4), ironMat);
      blade.scale.set(0.35, 1, 1.3);
      blade.position.set(0, 0.31, 0.03);
      blade.rotation.x = 0.12;
      g.add(hilt, guard, blade);
      g.rotation.x = Math.PI * 0.45;
      return g;
    };
    const dR = buildGoblinDagger();
    const dL = buildGoblinDagger();
    rightA.hand.add(dR);
    leftA.hand.add(dL);
    weapons.push(dR, dL);
  } else if (variant === 'goblin_archer') {
    // Curved Goblin Shortbow in left hand + drawn arrow!
    const bow = new THREE.Group();
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.032, 7, 16, Math.PI * 0.92), woodMat);
    arc.rotation.z = -Math.PI * 0.46;
    arc.position.z = 0.18;
    const str = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, 0.88, 5),
      new THREE.MeshBasicMaterial({ color: 0xe2e8f0 })
    );
    str.position.set(0, 0, 0.06);
    bow.add(arc, str);
    bow.rotation.y = Math.PI * 0.5;
    leftA.hand.add(bow);
    weapons.push(bow);
  } else if (variant === 'goblin_shaman') {
    // Gnarled Emerald Totem Staff with floating green soul-gem!
    const staff = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.044, 1.48, 8), woodMat);
    pole.position.y = 0.46;
    const crossBone = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.07, 0.07), boneMat);
    crossBone.position.y = 1.08;
    const orbMat = trackStd({
      color: 0x4ade80,
      emissive: 0x22c55e,
      emissiveIntensity: 1.6,
      roughness: 0.18,
    });
    shamanOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.15, 0), orbMat);
    shamanOrb.position.y = 1.28;
    staff.add(pole, crossBone, shamanOrb);
    staff.rotation.x = 0.25;
    rightA.hand.add(staff);
    weapons.push(staff);
  } else if (variant === 'goblin_brute') {
    // Colossal Notched Iron War Cleaver-Axe!
    const axe = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.052, 1.45, 8), woodMat);
    shaft.position.y = 0.52;
    const blade1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.46), ironMat);
    blade1.position.set(0, 1.08, 0.18);
    const blade2 = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 4), ironMat);
    blade2.rotation.x = -Math.PI / 2;
    blade2.position.set(0, 1.08, -0.16);
    axe.add(shaft, blade1, blade2);
    axe.rotation.x = Math.PI * 0.38;
    rightA.hand.add(axe);
    weapons.push(axe);
  }

  // =========================================================================
  // 5. Idempotent Smooth Procedural Skeletal Animator (ZERO Cumulative Drift!)
  // =========================================================================
  const updateAnimation = (
    dt: number,
    state: GoblinAnimState,
    stateProgress: number,
    elapsed: number
  ) => {
    if (shamanOrb) {
      shamanOrb.rotation.y += dt * 2.8;
      shamanOrb.scale.setScalar(state === 'cast' ? 1.35 + Math.sin(elapsed * 16) * 0.2 : 1.0);
    }

    // Reset all animated bone angles cleanly every frame (NEVER accumulate +=!)
    bodyGroup.position.set(0, 0.48, 0);
    bodyGroup.rotation.set(0, 0, 0);
    headGroup.rotation.set(0, 0, 0);
    legL.rotation.set(0, 0, 0);
    legR.rotation.set(0, 0, 0);
    leftA.arm.rotation.set(0, 0, 0);
    rightA.arm.rotation.set(0, 0, 0);

    if (state === 'death') {
      const p = Math.min(1, stateProgress);
      root.rotation.x = -p * (Math.PI * 0.48);
      bodyGroup.position.y = 0.48 - p * 0.22;
      leftA.arm.rotation.z = -p * 0.9;
      rightA.arm.rotation.z = p * 0.9;
      return;
    }

    root.rotation.x = 0;

    if (state === 'hit') {
      const p = Math.sin(Math.min(1, stateProgress) * Math.PI);
      bodyGroup.rotation.x = -p * 0.35;
      headGroup.rotation.x = -p * 0.25;
      leftA.arm.rotation.x = -p * 0.6;
      rightA.arm.rotation.x = -p * 0.6;
      return;
    }

    if (state === 'cast') {
      // Dramatic Shaman / Brute channel stance with lifted arms & pulsing glow!
      const pulse = Math.sin(elapsed * 10);
      bodyGroup.position.y = 0.48 + Math.abs(pulse) * 0.04;
      bodyGroup.rotation.x = -0.1;
      headGroup.rotation.x = -0.18;
      rightA.arm.rotation.x = -2.35 + pulse * 0.14;
      rightA.arm.rotation.z = 0.25;
      leftA.arm.rotation.x = -1.9 - pulse * 0.14;
      leftA.arm.rotation.z = -0.25;
      return;
    }

    if (state === 'attack') {
      const p = Math.min(1, stateProgress);
      if (isArcher) {
        // Aim & release bow
        const draw = p < 0.55 ? p / 0.55 : 1 - (p - 0.55) / 0.45;
        bodyGroup.rotation.y = 0.45;
        leftA.arm.rotation.x = -1.45;
        leftA.arm.rotation.y = 0.3;
        rightA.arm.rotation.x = -1.45;
        rightA.arm.rotation.z = -0.4 * draw;
      } else {
        // Crisp overhead windup -> fierce downward cleave/slash!
        const swing = p < 0.35 ? -(p / 0.35) * 1.9 : -1.9 + ((p - 0.35) / 0.65) * 3.1;
        bodyGroup.rotation.x = p < 0.35 ? -0.15 : 0.25;
        bodyGroup.rotation.y = (0.5 - p) * 0.7;
        rightA.arm.rotation.x = swing;
        leftA.arm.rotation.x = variant === 'goblin_thug' ? -swing * 0.7 : -0.45;
      }
      return;
    }

    if (state === 'move') {
      const freq = isBrute ? 8.5 : 13.0;
      const stride = Math.sin(elapsed * freq);
      const bounce = Math.abs(Math.cos(elapsed * freq));
      bodyGroup.position.y = 0.48 + bounce * 0.075;
      bodyGroup.rotation.x = 0.22; // Agile forward run lean
      bodyGroup.rotation.z = stride * 0.09;
      headGroup.rotation.x = -0.14;
      legL.rotation.x = stride * 0.85;
      legR.rotation.x = -stride * 0.85;
      leftA.arm.rotation.x = -stride * 0.7 - 0.2;
      rightA.arm.rotation.x = stride * 0.7 - 0.25;
      return;
    }

    // Idle breathing + alert goblin look-around!
    const breath = Math.sin(elapsed * 3.2);
    bodyGroup.position.y = 0.48 + breath * 0.025;
    bodyGroup.rotation.x = 0.05 + breath * 0.03;
    headGroup.rotation.y = Math.sin(elapsed * 1.4) * 0.16;
    leftA.arm.rotation.x = -0.25 + breath * 0.08;
    rightA.arm.rotation.x = -0.35 - breath * 0.08;
    leftA.arm.rotation.z = -0.14;
    rightA.arm.rotation.z = 0.14;
  };

  return {
    root,
    bodyGroup,
    headGroup,
    armL: leftA.arm,
    armR: rightA.arm,
    legL,
    legR,
    handL: leftA.hand,
    handR: rightA.hand,
    shamanOrb,
    materials,
    weapons,
    updateAnimation,
  };
}
