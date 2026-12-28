import * as THREE from 'three';

export interface CityArchPalette {
  stoneBuilding: THREE.Material;
  stoneDark: THREE.Material;
  stoneLight: THREE.Material;
  plasterWarm: THREE.Material;
  plasterCream: THREE.Material;
  plasterSage: THREE.Material;
  timberDark: THREE.Material;
  timberWarm: THREE.Material;
  roofSlate: THREE.Material;
  roofRoyal: THREE.Material;
  roofDarkGothic: THREE.Material;
  roofWood: THREE.Material;
  roofTerracotta: THREE.Material;
  roofConeRoyal: THREE.Material;
  roofConeSlate: THREE.Material;
  goldTrim: THREE.Material;
  copperTrim: THREE.Material;
  ironDark: THREE.Material;
  windowGlow: THREE.Material;
  stainedGlass: THREE.Material;
  crimson: THREE.Material;
  royalBlue: THREE.Material;
  emeraldCloth: THREE.Material;
  amberCloth: THREE.Material;
  purpleCloth: THREE.Material;
}

export interface CityArchBuilderContext {
  group: THREE.Group;
  mat: CityArchPalette;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  getHeightAt: (x: number, z: number) => number;
  addRotatedBoxCollider: (cx: number, cz: number, width: number, depth: number, yaw: number) => void;
  addBoxCollider: (cx: number, cz: number, hx: number, hz: number) => void;
  createGableRoofGeo: (width: number, roofHeight: number, length: number) => THREE.ExtrudeGeometry;
  windmillBlades: THREE.Object3D[];
}

/**
 * 8 Genuinely Diverse Non-Enterable Medieval / Whiterun Background Architectural Factories:
 * Designed to line BOTH sides of circular streets with rich skyline variety (zero copy-paste monotony!).
 */
export function createCityBuildingArchetypes(ctx: CityArchBuilderContext) {
  const { group, mat, trackGeo, getHeightAt, addRotatedBoxCollider, addBoxCollider, createGableRoofGeo, windmillBlades } = ctx;

  const addGlowingWindow = (
    parent: THREE.Object3D,
    wx: number,
    wy: number,
    wz: number,
    rotY = 0,
    w = 1.05,
    h = 1.2
  ) => {
    const wg = new THREE.Group();
    wg.position.set(wx, wy, wz);
    wg.rotation.y = rotY;
    const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.2, h + 0.2, 0.14)), mat.timberDark);
    const glass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, 0.18)), mat.windowGlow);
    const mullV = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, h, 0.22)), mat.timberDark);
    const mullH = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 0.08, 0.22)), mat.timberDark);
    const sill = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.36, 0.14, 0.3)), mat.stoneLight);
    sill.position.y = -(h * 0.5 + 0.08);
    wg.add(frame, glass, mullV, mullH, sill);
    parent.add(wg);
  };

  // =========================================================================
  // 1. Tall 3-Story European Crow-Step Gable Merchant Shop (欧式阶梯山墙商屋)
  // =========================================================================
  const buildSteppedGableTownhouse = (opts: {
    x: number;
    z: number;
    yaw: number;
    w?: number;
    d?: number;
    plasterMat?: THREE.Material;
    roofMat?: THREE.Material;
    awningMat?: THREE.Material;
  }) => {
    const w = opts.w ?? 6.4;
    const d = opts.d ?? 5.4;
    const h = 7.4;
    const y = getHeightAt(opts.x, opts.z);
    const grp = new THREE.Group();
    grp.position.set(opts.x, y, opts.z);
    grp.rotation.y = opts.yaw;

    const pMat = opts.plasterMat ?? mat.plasterCream;
    const rMat = opts.roofMat ?? mat.roofTerracotta;
    const aMat = opts.awningMat ?? mat.crimson;

    // Ground stone shopfront + upper plaster stories
    const ground = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.2, 2.7, d + 0.2)), mat.stoneBuilding);
    ground.position.y = 1.35;
    ground.castShadow = true;
    ground.receiveShadow = true;
    const upper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h - 2.7, d)), pMat);
    upper.position.y = 2.7 + (h - 2.7) * 0.5;
    upper.castShadow = true;
    upper.receiveShadow = true;
    grp.add(ground, upper);

    // Crow-step masonry front & rear gables (5 distinctive stepped tiers!)
    for (const sz of [-1, 1]) {
      for (let step = 0; step < 5; step++) {
        const sw = w * (1 - step * 0.17);
        const sh = 0.78;
        const block = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(sw, sh, 0.42)),
          step % 2 === 0 ? mat.stoneBuilding : mat.stoneLight
        );
        block.position.set(0, h + step * sh + sh * 0.45, sz * (d * 0.5 - 0.12));
        block.castShadow = true;
        grp.add(block);
      }
    }

    // Steep pitched roof tucked cleanly between front & rear stepped gables
    const roof = new THREE.Mesh(createGableRoofGeo(w - 0.2, 3.6, d - 0.35), rMat);
    roof.position.y = h;
    roof.castShadow = true;
    grp.add(roof);

    // Classic Northern-European attic hoist crane beam jutting from top gable!
    const hoistBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.18, 1.45)), mat.timberDark);
    hoistBeam.position.set(0, h + 2.85, d * 0.5 + 0.55);
    const hoistHook = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 6)), mat.ironDark);
    hoistHook.position.set(0, h + 2.45, d * 0.5 + 1.12);
    grp.add(hoistBeam, hoistHook);

    // Colorful sloped storefront fabric awning & hanging gilded shop sign (+Z street face)
    const awning = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.78, 0.16, 1.55)), aMat);
    awning.position.set(0, 2.72, d * 0.5 + 0.68);
    awning.rotation.x = 0.28;
    awning.castShadow = true;
    const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.35, 2.2, 0.24)), mat.timberDark);
    door.position.set(-w * 0.2, 1.1, d * 0.5 + 0.1);
    const shopWin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.75, 1.35, 0.22)), mat.windowGlow);
    shopWin.position.set(w * 0.2, 1.35, d * 0.5 + 0.1);
    const signBracket = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.1, 1.05)), mat.ironDark);
    signBracket.position.set(w * 0.38, 3.35, d * 0.5 + 0.48);
    const signBoard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.65, 0.72)), mat.goldTrim);
    signBoard.position.set(w * 0.38, 2.95, d * 0.5 + 0.72);
    grp.add(awning, door, shopWin, signBracket, signBoard);

    // Upper floor windows
    addGlowingWindow(grp, -w * 0.24, 4.35, d * 0.5 + 0.04, 0, 0.95, 1.15);
    addGlowingWindow(grp, w * 0.24, 4.35, d * 0.5 + 0.04, 0, 0.95, 1.15);
    addGlowingWindow(grp, 0, 6.2, d * 0.5 + 0.04, 0, 1.1, 1.05);

    group.add(grp);
    addRotatedBoxCollider(opts.x, opts.z, w + 0.4, d + 0.8, opts.yaw);
  };

  // =========================================================================
  // 2. L-Shaped Courtyard Manor (L 形转角庭院大宅)
  // =========================================================================
  const buildLShapedCourtyardManor = (opts: {
    x: number;
    z: number;
    yaw: number;
    roofMat?: THREE.Material;
    plasterMat?: THREE.Material;
    bannerMat?: THREE.Material;
  }) => {
    const y = getHeightAt(opts.x, opts.z);
    const grp = new THREE.Group();
    grp.position.set(opts.x, y, opts.z);
    grp.rotation.y = opts.yaw;

    const rMat = opts.roofMat ?? mat.roofSlate;
    const pMat = opts.plasterMat ?? mat.plasterWarm;

    // Main Rear Hall Wing (11.2m wide x 5.2m deep)
    const mainBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11.4, 1.1, 5.4)), mat.stoneDark);
    mainBase.position.set(0, 0.55, -1.6);
    const mainBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(11.0, 5.0, 5.0)), pMat);
    mainBody.position.set(0, 1.1 + 2.5, -1.6);
    mainBody.castShadow = true;
    mainBody.receiveShadow = true;
    const mainRoof = new THREE.Mesh(createGableRoofGeo(6.2, 3.2, 12.0), rMat);
    mainRoof.rotation.y = Math.PI / 2;
    mainRoof.position.set(0, 6.1, -1.6);
    mainRoof.castShadow = true;
    grp.add(mainBase, mainBody, mainRoof);

    // Perpendicular Projecting Wing on the West Side (+Z extension forming an L!)
    const wingBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.0, 1.0, 5.2)), mat.stoneDark);
    wingBase.position.set(-3.1, 0.5, 2.2);
    const wingBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.7, 4.4, 5.0)), pMat);
    wingBody.position.set(-3.1, 1.0 + 2.2, 2.2);
    wingBody.castShadow = true;
    wingBody.receiveShadow = true;
    const wingRoof = new THREE.Mesh(createGableRoofGeo(5.8, 3.0, 5.8), rMat);
    wingRoof.position.set(-3.1, 5.4, 2.1);
    wingRoof.castShadow = true;
    grp.add(wingBase, wingBody, wingRoof);

    // Timber cross-beams & tall stone chimney at the L-junction
    const chim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.3, 9.6, 1.3)), mat.stoneBuilding);
    chim.position.set(-0.7, 4.8, -0.6);
    chim.castShadow = true;
    grp.add(chim);

    // Cozy Front Street Courtyard Low Stone Wall + Timber Pergola Trellis on East nook!
    const wallFront = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.8, 1.15, 0.55)), mat.stoneBuilding);
    wallFront.position.set(2.4, 0.58, 4.2);
    const wallEast = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 1.15, 3.4)), mat.stoneBuilding);
    wallEast.position.set(5.2, 0.58, 2.5);
    const pergolaBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.6, 0.2, 0.22)), mat.timberDark);
    pergolaBeam.position.set(2.6, 3.25, 2.2);
    for (const px of [0.6, 4.6]) {
      const pPost = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 3.2, 0.22)), mat.timberDark);
      pPost.position.set(px, 1.6, 2.2);
      grp.add(pPost);
    }
    grp.add(wallFront, wallEast, pergolaBeam);

    // Warm mullioned windows & front wing door
    addGlowingWindow(grp, 2.4, 3.4, 0.94, 0, 1.15, 1.25);
    addGlowingWindow(grp, -3.1, 3.5, 4.74, 0, 1.15, 1.25);
    addGlowingWindow(grp, -0.72, 3.2, 2.6, Math.PI / 2, 1.05, 1.15);
    const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 2.3, 0.24)), mat.timberDark);
    door.position.set(2.4, 1.5, 0.92);
    grp.add(door);

    if (opts.bannerMat) {
      const ban = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.9, 2.2, 0.1)), opts.bannerMat);
      ban.position.set(-4.6, 4.1, 4.78);
      grp.add(ban);
    }

    group.add(grp);
    addRotatedBoxCollider(opts.x, opts.z, 11.4, 8.8, opts.yaw);
  };

  // =========================================================================
  // 3. Animated Spinning Nordic Windmill & Grain Shed (旋转风车磨坊)
  // =========================================================================
  const buildNordicWindmill = (opts: { x: number; z: number; yaw: number }) => {
    const y = getHeightAt(opts.x, opts.z);
    const grp = new THREE.Group();
    grp.position.set(opts.x, y, opts.z);
    grp.rotation.y = opts.yaw;

    // Tapered Stone Base + Whitewashed Plaster Mill Tower
    const stoneBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.45, 4.15, 3.4, 16)), mat.stoneBuilding);
    stoneBase.position.y = 1.7;
    stoneBase.castShadow = true;
    stoneBase.receiveShadow = true;

    const tower = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.55, 3.45, 7.6, 16)), mat.plasterWarm);
    tower.position.y = 3.4 + 3.8;
    tower.castShadow = true;

    // Encircling timber observation walkway halfway up the windmill
    const deck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.95, 3.65, 0.35, 16)), mat.timberWarm);
    deck.position.y = 3.5;
    const cap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(3.15, 3.8, 16)), mat.roofConeRoyal);
    cap.position.y = 12.8;
    cap.castShadow = true;
    const finial = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.32, 8, 8)), mat.goldTrim);
    finial.position.y = 14.85;
    grp.add(stoneBase, tower, deck, cap, finial);

    // Adjacent small wooden grain storage shed attached to the East flank
    const shed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 3.0, 4.2)), mat.timberWarm);
    shed.position.set(4.1, 1.5, -0.4);
    shed.castShadow = true;
    const shedRoof = new THREE.Mesh(createGableRoofGeo(4.8, 1.9, 4.4), mat.roofWood);
    shedRoof.rotation.y = Math.PI / 2;
    shedRoof.position.set(4.1, 3.0, -0.4);
    shedRoof.castShadow = true;
    grp.add(shed, shedRoof);

    // Glowing tower windows & arched mill door
    addGlowingWindow(grp, 0, 6.8, 2.95, 0, 0.9, 1.1);
    const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 2.3, 0.25)), mat.timberDark);
    door.position.set(0, 1.15, 3.85);
    grp.add(door);

    // Rotating 4-Blade Timber & Canvas Windmill Hub (+Z facing street!)
    const hub = new THREE.Group();
    hub.position.set(0, 10.6, 2.95);
    const axle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.34, 0.38, 1.1, 10)), mat.timberDark);
    axle.rotation.x = Math.PI / 2;
    hub.add(axle);

    for (let i = 0; i < 4; i++) {
      const bladeGrp = new THREE.Group();
      bladeGrp.rotation.z = (i * Math.PI) / 2;
      const spar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 5.4, 0.16)), mat.timberDark);
      spar.position.y = 2.7;
      const sail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.15, 4.2, 0.06)), mat.plasterCream);
      sail.position.set(0.62, 3.1, 0.08);
      sail.rotation.y = 0.16;
      sail.castShadow = true;
      bladeGrp.add(spar, sail);
      hub.add(bladeGrp);
    }
    grp.add(hub);
    windmillBlades.push(hub);

    group.add(grp);
    addRotatedBoxCollider(opts.x, opts.z, 9.6, 7.6, opts.yaw);
  };

  // =========================================================================
  // 4. Illuminated 4-Face Street Clock / Bell Tower (街角钟楼)
  // =========================================================================
  const buildStreetClockTower = (opts: { x: number; z: number; yaw: number }) => {
    const y = getHeightAt(opts.x, opts.z);
    const grp = new THREE.Group();
    grp.position.set(opts.x, y, opts.z);
    grp.rotation.y = opts.yaw;

    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 2.2, 4.4)), mat.stoneDark);
    base.position.y = 1.1;
    base.castShadow = true;
    const shaft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.6, 9.4, 3.6)), mat.stoneBuilding);
    shaft.position.y = 2.2 + 4.7;
    shaft.castShadow = true;
    const collar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 0.55, 4.2)), mat.stoneLight);
    collar.position.y = 11.7;
    grp.add(base, shaft, collar);

    // 4 Glowing Golden Clock Dials on all 4 sides!
    const dialPositions: Array<[number, number, number, number]> = [
      [0, 9.4, 1.84, 0],
      [0, 9.4, -1.84, Math.PI],
      [1.84, 9.4, 0, Math.PI / 2],
      [-1.84, 9.4, 0, -Math.PI / 2],
    ];
    for (const [dx, dy, dz, ry] of dialPositions) {
      const dg = new THREE.Group();
      dg.position.set(dx, dy, dz);
      dg.rotation.y = ry;
      const rim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.95, 0.12, 8, 20)), mat.goldTrim);
      const face = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.9, 18)), mat.windowGlow);
      const handH = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.55, 0.06)), mat.ironDark);
      handH.position.set(0, 0.2, 0.04);
      const handM = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.72, 0.06)), mat.ironDark);
      handM.rotation.z = -1.1;
      handM.position.set(0.22, 0.12, 0.05);
      dg.add(rim, face, handH, handM);
      grp.add(dg);
    }

    // Open Top Belfry Lantern + Brass Bell + Copper-Green Spire
    for (const sx of [-1.4, 1.4]) {
      for (const sz of [-1.4, 1.4]) {
        const p = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 2.6, 0.45)), mat.stoneLight);
        p.position.set(sx, 13.2, sz);
        grp.add(p);
      }
    }
    const bell = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.62, 1.0, 12)), mat.goldTrim);
    bell.position.y = 13.1;
    const spire = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(2.85, 5.2, 4)), mat.copperTrim);
    spire.rotation.y = Math.PI / 4;
    spire.position.y = 17.1;
    spire.castShadow = true;
    const fin = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.36, 0)), mat.goldTrim);
    fin.position.y = 19.95;
    grp.add(bell, spire, fin);

    group.add(grp);
    addBoxCollider(opts.x, opts.z, 2.35, 2.35);
  };

  // =========================================================================
  // 5. Broken-Slope Gambrel Woodcutter / Brewery Workshop (双坡孟莎顶工坊)
  // =========================================================================
  const buildGambrelWorkshop = (opts: {
    x: number;
    z: number;
    yaw: number;
    roofMat?: THREE.Material;
    plasterMat?: THREE.Material;
  }) => {
    const y = getHeightAt(opts.x, opts.z);
    const grp = new THREE.Group();
    grp.position.set(opts.x, y, opts.z);
    grp.rotation.y = opts.yaw;

    const w = 9.2;
    const d = 6.2;
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 3.6, d)), opts.plasterMat ?? mat.plasterSage);
    body.position.y = 1.8;
    body.castShadow = true;
    body.receiveShadow = true;
    grp.add(body);

    // Authentic 5-sided broken-slope Gambrel Barn Roof (ExtrudeGeometry!)
    const gShape = new THREE.Shape();
    const hw = (d + 1.2) * 0.5;
    gShape.moveTo(-hw, 0);
    gShape.lineTo(-hw * 0.72, 2.35);
    gShape.lineTo(0, 3.65);
    gShape.lineTo(hw * 0.72, 2.35);
    gShape.lineTo(hw, 0);
    gShape.closePath();
    const gRoofGeo = trackGeo(new THREE.ExtrudeGeometry(gShape, { depth: w + 1.1, bevelEnabled: false }));
    gRoofGeo.translate(0, 0, -(w + 1.1) * 0.5);
    const gRoof = new THREE.Mesh(gRoofGeo, opts.roofMat ?? mat.roofWood);
    gRoof.rotation.y = Math.PI / 2;
    gRoof.position.y = 3.6;
    gRoof.castShadow = true;
    grp.add(gRoof);

    // Side Open Timber Lean-To Shed sheltering stacked firewood logs!
    const leanRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 0.18, d * 0.85)), mat.roofSlate);
    leanRoof.position.set(w * 0.5 + 1.45, 2.65, 0);
    leanRoof.rotation.z = -0.32;
    leanRoof.castShadow = true;
    for (const sz of [-2.0, 2.0]) {
      const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 2.3, 0.22)), mat.timberDark);
      post.position.set(w * 0.5 + 2.75, 1.15, sz);
      grp.add(post);
    }
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3 - row; col++) {
        const log = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 3.2, 8)), mat.timberWarm);
        log.rotation.x = Math.PI / 2;
        log.position.set(w * 0.5 + 0.9 + col * 0.52 + row * 0.26, 0.28 + row * 0.42, 0);
        grp.add(log);
      }
    }
    grp.add(leanRoof);

    // Double carriage doors & side windows
    const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.5, 2.6, 0.24)), mat.timberDark);
    door.position.set(-1.2, 1.3, d * 0.5 + 0.08);
    addGlowingWindow(grp, 2.3, 2.0, d * 0.5 + 0.05, 0, 1.25, 1.15);
    grp.add(door);

    group.add(grp);
    addRotatedBoxCollider(opts.x, opts.z, w + 3.2, d + 0.6, opts.yaw);
  };

  // =========================================================================
  // 6. Octagonal Glowing Herb & Alchemy Conservatory (八角琉璃温室花房)
  // =========================================================================
  const buildOctagonalConservatory = (opts: { x: number; z: number; yaw: number; radius?: number }) => {
    const r = opts.radius ?? 3.15;
    const y = getHeightAt(opts.x, opts.z);
    const grp = new THREE.Group();
    grp.position.set(opts.x, y, opts.z);
    grp.rotation.y = opts.yaw;

    const stoneBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(r, r + 0.25, 1.25, 8)), mat.stoneBuilding);
    stoneBase.position.y = 0.625;
    stoneBase.castShadow = true;
    const glassCore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(r * 0.88, r * 0.88, 3.2, 8)), mat.stainedGlass);
    glassCore.position.y = 1.25 + 1.6;
    const dome = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(r + 0.35, 2.6, 8)), mat.copperTrim);
    dome.position.y = 4.45 + 1.3;
    dome.castShadow = true;
    const fin = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.35, 0)), mat.goldTrim);
    fin.position.y = 7.2;
    grp.add(stoneBase, glassCore, dome, fin);

    // 8 Dark-Iron Frame Pillars around the glass panes
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const pil = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 3.3, 0.22)), mat.ironDark);
      pil.position.set(Math.cos(a) * (r * 0.94), 2.85, Math.sin(a) * (r * 0.94));
      grp.add(pil);
    }

    group.add(grp);
    addBoxCollider(opts.x, opts.z, r + 0.15, r + 0.15);
  };

  // =========================================================================
  // 7. Covered 5-Arch Stone Street Arcade & Canopy Gallery (拱廊石砌街市画廊)
  // =========================================================================
  const buildStoneArcadeGallery = (opts: {
    x: number;
    z: number;
    yaw: number;
    length?: number;
    awningMat?: THREE.Material;
    roofMat?: THREE.Material;
  }) => {
    const len = opts.length ?? 11.4;
    const depth = 4.4;
    const y = getHeightAt(opts.x, opts.z);
    const grp = new THREE.Group();
    grp.position.set(opts.x, y, opts.z);
    grp.rotation.y = opts.yaw;

    // Back wall (tucked cleanly against the Wind cliff!) + raised stone gallery deck
    const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(len, 0.45, depth)), mat.stoneDark);
    deck.position.y = 0.225;
    const backWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(len, 4.1, 0.65)), mat.stoneBuilding);
    backWall.position.set(0, 2.25, -depth * 0.5 + 0.32);
    backWall.castShadow = true;
    grp.add(deck, backWall);

    // 5 Carved Stone Arches along the street-facing front (+Z)
    const bays = 4;
    const bayW = (len - 0.8) / bays;
    for (let i = 0; i <= bays; i++) {
      const px = -len * 0.5 + 0.4 + i * bayW;
      const col = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 3.8, 0.55)), mat.stoneLight);
      col.position.set(px, 2.15, depth * 0.5 - 0.3);
      col.castShadow = true;
      grp.add(col);
    }
    const lintel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(len + 0.2, 0.65, 0.72)), mat.stoneLight);
    lintel.position.set(0, 4.1, depth * 0.5 - 0.3);
    grp.add(lintel);

    // Glowing merchant display windows inside each arcade bay + sloped cloth awnings
    const aMat = opts.awningMat ?? mat.royalBlue;
    for (let i = 0; i < bays; i++) {
      const cx = -len * 0.5 + 0.4 + (i + 0.5) * bayW;
      const counter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(bayW * 0.72, 0.9, 1.0)), mat.timberWarm);
      counter.position.set(cx, 0.85, 0.2);
      const backWin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(bayW * 0.52, 1.25, 0.2)), mat.windowGlow);
      backWin.position.set(cx, 2.4, -depth * 0.5 + 0.7);
      const canopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(bayW * 0.82, 0.14, 1.35)), i % 2 === 0 ? aMat : mat.amberCloth);
      canopy.position.set(cx, 3.45, depth * 0.5 + 0.45);
      canopy.rotation.x = 0.25;
      grp.add(counter, backWin, canopy);
    }

    // Sloped tiled gallery roof crowning the arcade
    const roof = new THREE.Mesh(createGableRoofGeo(depth + 0.9, 1.95, len + 0.6), opts.roofMat ?? mat.roofTerracotta);
    roof.rotation.y = Math.PI / 2;
    roof.position.y = 4.35;
    roof.castShadow = true;
    grp.add(roof);

    group.add(grp);
    addRotatedBoxCollider(opts.x, opts.z, len + 0.3, depth + 0.6, opts.yaw);
  };

  // =========================================================================
  // 8. Asymmetric Split-Level Round-Turret Cottage (圆角塔楼错层石屋)
  // =========================================================================
  const buildTurretSplitCottage = (opts: {
    x: number;
    z: number;
    yaw: number;
    roofMat?: THREE.Material;
    plasterMat?: THREE.Material;
  }) => {
    const y = getHeightAt(opts.x, opts.z);
    const grp = new THREE.Group();
    grp.position.set(opts.x, y, opts.z);
    grp.rotation.y = opts.yaw;

    const rMat = opts.roofMat ?? mat.roofSlate;
    const pMat = opts.plasterMat ?? mat.plasterWarm;

    // Lower stone hall
    const lowerHall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.8, 3.8, 5.4)), mat.stoneBuilding);
    lowerHall.position.set(0.8, 1.9, 0);
    lowerHall.castShadow = true;
    lowerHall.receiveShadow = true;
    const lowerRoof = new THREE.Mesh(createGableRoofGeo(6.4, 2.8, 8.6), rMat);
    lowerRoof.rotation.y = Math.PI / 2;
    lowerRoof.position.set(0.8, 3.8, 0);
    lowerRoof.castShadow = true;
    grp.add(lowerHall, lowerRoof);

    // Tall Offset Second-Story Half-Timbered Gable Wing
    const tallWing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 6.2, 6.0)), pMat);
    tallWing.position.set(-2.3, 3.1, 0.3);
    tallWing.castShadow = true;
    const tallRoof = new THREE.Mesh(createGableRoofGeo(5.2, 3.1, 6.8), rMat);
    tallRoof.position.set(-2.3, 6.2, 0.3);
    tallRoof.castShadow = true;
    grp.add(tallWing, tallRoof);

    // Cylindrical Corner Spiral-Stair Stone Turret capped with Conical Slate Roof!
    const turret = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.55, 1.75, 8.4, 14)), mat.stoneLight);
    turret.position.set(0.35, 4.2, 2.5);
    turret.castShadow = true;
    const turretCap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(2.05, 3.6, 14)), mat.roofConeSlate);
    turretCap.position.set(0.35, 10.2, 2.5);
    turretCap.castShadow = true;
    const turretFin = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 8, 6)), mat.goldTrim);
    turretFin.position.set(0.35, 12.1, 2.5);
    grp.add(turret, turretCap, turretFin);

    addGlowingWindow(grp, -2.3, 4.6, 3.35, 0, 1.05, 1.25);
    addGlowingWindow(grp, 2.8, 2.1, 2.75, 0, 1.05, 1.1);
    const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.35, 2.25, 0.24)), mat.timberDark);
    door.position.set(-2.3, 1.15, 3.34);
    grp.add(door);

    group.add(grp);
    addRotatedBoxCollider(opts.x, opts.z, 9.6, 6.8, opts.yaw);
  };

  return {
    buildSteppedGableTownhouse,
    buildLShapedCourtyardManor,
    buildNordicWindmill,
    buildStreetClockTower,
    buildGambrelWorkshop,
    buildOctagonalConservatory,
    buildStoneArcadeGallery,
    buildTurretSplitCottage,
  };
}
