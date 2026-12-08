import * as THREE from 'three';
import { GAME_CONFIG, type WorldObstacle } from '../config';
import { clampNumber, dampNumber, terrainHeightAt } from '../math';
import type { MarketStallId } from '../economy/EconomyAndServicesSystem';
import { createWorldBoxGeometry, type ProceduralTextureSet } from '../engine/TextureFactory';

export interface CityInteractableTarget {
  id: string;
  kind:
    | 'forge'
    | 'market'
    | 'tavern'
    | 'notice_board'
    | 'instructor'
    | 'drawbridge_lever'
    | 'lore_note'
    | 'city_chest';
  label: string;
  x: number;
  z: number;
  radius: number;
  stallId?: MarketStallId;
  noteTitle?: string;
  noteBody?: string;
}

export interface TrainingDummyEntity {
  id: string;
  x: number;
  z: number;
  radius: number;
  pivot: THREE.Group;
  hitTilt: number;
  hitTimer: number;
}

export interface CityBuildingMeta {
  id: string;
  district: string;
  enterable: boolean;
  x: number;
  z: number;
}

type DoorSide = 'north' | 'south' | 'east' | 'west';

export class CinzavaleCityBuilder {
  readonly group = new THREE.Group();
  readonly obstacles: WorldObstacle[] = [];
  readonly buildings: CityBuildingMeta[] = [];
  readonly interactables: CityInteractableTarget[] = [];
  readonly trainingDummies: TrainingDummyEntity[] = [];

  private readonly unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly unitCylGeo = new THREE.CylinderGeometry(1, 1, 1, 10);
  private readonly unitConeGeo = new THREE.ConeGeometry(1, 1, 6);

  private readonly stoneWallMat: THREE.MeshStandardMaterial;
  private readonly darkStoneMat: THREE.MeshStandardMaterial;
  private readonly plasterMat: THREE.MeshStandardMaterial;
  private readonly plasterWarmMat: THREE.MeshStandardMaterial;
  private readonly timberMat: THREE.MeshStandardMaterial;
  private readonly roofSlateMat: THREE.MeshStandardMaterial;
  private readonly roofClayMat: THREE.MeshStandardMaterial;
  private readonly cobbleMat: THREE.MeshStandardMaterial;
  private readonly floorWoodMat: THREE.MeshStandardMaterial;
  private readonly ironMat: THREE.MeshStandardMaterial;
  private readonly amberGlowMat: THREE.MeshStandardMaterial;
  private readonly hearthEmberMat: THREE.MeshStandardMaterial;
  private readonly waterMoatMat: THREE.MeshStandardMaterial;
  private readonly clothCrimsonMat: THREE.MeshStandardMaterial;
  private readonly clothBlueMat: THREE.MeshStandardMaterial;
  private readonly clothGreenMat: THREE.MeshStandardMaterial;
  private readonly clothGoldMat: THREE.MeshStandardMaterial;
  private readonly foliageMat: THREE.MeshStandardMaterial;

  private readonly drawbridgePivot = new THREE.Group();
  private readonly drawbridgeChainL: THREE.Mesh;
  private readonly drawbridgeChainR: THREE.Mesh;
  private readonly waterRipples: THREE.Mesh[] = [];
  private readonly lanternLights: THREE.PointLight[] = [];
  private readonly chestLidPivot = new THREE.Group();

  private drawbridgeAngle = 0; // 0 = lowered, Math.PI * 0.44 = raised
  private readonly drawbridgeBlocker: WorldObstacle = {
    kind: 'box',
    id: 'cinzavale-drawbridge-raised-blocker',
    x: 0,
    z: GAME_CONFIG.moat.z,
    halfWidth: GAME_CONFIG.moat.bridgeHalfWidth + 2.5,
    halfDepth: GAME_CONFIG.moat.halfDepth - 0.3,
  };

  constructor(private readonly woodBarkMat: THREE.Material, textures?: ProceduralTextureSet) {
    const px = textures?.pixelWorld;
    this.stoneWallMat = new THREE.MeshStandardMaterial({
      color: textures ? 0xb8c0d0 : 0x3b404c,
      map: textures?.stoneAlbedo ?? null,
      bumpMap: textures?.stoneBump ?? null,
      bumpScale: 0.04,
      roughness: 0.9,
      metalness: 0.08,
      flatShading: true,
    });
    this.darkStoneMat = new THREE.MeshStandardMaterial({
      color: textures ? 0x80879a : 0x242833,
      map: textures?.stoneAlbedo ?? null,
      bumpMap: textures?.stoneBump ?? null,
      bumpScale: 0.04,
      roughness: 0.92,
      metalness: 0.1,
      flatShading: true,
    });
    this.plasterMat = new THREE.MeshStandardMaterial({
      color: px ? 0xcac0ae : 0x625a4e,
      map: px?.plasterAlbedo ?? null,
      roughness: 0.88,
      metalness: 0.04,
      flatShading: true,
    });
    this.plasterWarmMat = new THREE.MeshStandardMaterial({
      color: px ? 0xdecbb3 : 0x716453,
      map: px?.plasterAlbedo ?? null,
      roughness: 0.86,
      metalness: 0.04,
      flatShading: true,
    });
    this.timberMat = new THREE.MeshStandardMaterial({
      color: px ? 0xc29e7d : 0x3d2a1c,
      map: px?.timberAlbedo ?? textures?.barkAlbedo ?? null,
      roughness: 0.86,
      metalness: 0.04,
      flatShading: true,
    });
    this.roofSlateMat = new THREE.MeshStandardMaterial({
      color: px ? 0xaab6cc : 0x262c38,
      map: px?.roofSlateAlbedo ?? null,
      roughness: 0.84,
      metalness: 0.12,
      flatShading: true,
    });
    this.roofClayMat = new THREE.MeshStandardMaterial({
      color: px ? 0xcfa08c : 0x4c2d23,
      map: px?.roofClayAlbedo ?? null,
      roughness: 0.84,
      metalness: 0.06,
      flatShading: true,
    });
    this.cobbleMat = new THREE.MeshStandardMaterial({
      color: px ? 0xb4bcc8 : 0x30343e,
      map: px?.cobbleAlbedo ?? textures?.stoneAlbedo ?? null,
      bumpMap: textures?.stoneBump ?? null,
      bumpScale: 0.04,
      roughness: 0.94,
      metalness: 0.06,
      flatShading: true,
    });
    this.floorWoodMat = new THREE.MeshStandardMaterial({
      color: px ? 0xcca886 : 0x4a3423,
      map: px?.timberAlbedo ?? null,
      roughness: 0.86,
      metalness: 0.03,
      flatShading: true,
    });
    this.ironMat = new THREE.MeshStandardMaterial({
      color: px ? 0xaab4c4 : 0x2f343d,
      map: px?.rustIronAlbedo ?? null,
      bumpMap: textures?.ironBump ?? null,
      bumpScale: 0.025,
      roughness: 0.55,
      metalness: 0.65,
      flatShading: true,
    });
    this.amberGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffb35c,
      emissive: 0xe68a2e,
      emissiveIntensity: 1.5,
      roughness: 0.35,
    });
    this.hearthEmberMat = new THREE.MeshStandardMaterial({
      color: 0xff6a28,
      emissive: 0xe04819,
      emissiveIntensity: 1.85,
      roughness: 0.4,
    });
    this.waterMoatMat = new THREE.MeshStandardMaterial({
      color: px ? 0x8cc2e0 : 0x162936,
      map: px?.waterAlbedo ?? null,
      emissive: 0x07141d,
      emissiveIntensity: 0.45,
      roughness: 0.22,
      metalness: 0.3,
      transparent: true,
      opacity: 0.9,
      flatShading: true,
    });
    this.clothCrimsonMat = new THREE.MeshStandardMaterial({
      color: px ? 0xffffff : 0x6b2323,
      map: px?.clothCrimsonAlbedo ?? null,
      roughness: 0.88,
      flatShading: true,
    });
    this.clothBlueMat = new THREE.MeshStandardMaterial({
      color: px ? 0xffffff : 0x27405c,
      map: px?.clothBlueAlbedo ?? null,
      roughness: 0.88,
      flatShading: true,
    });
    this.clothGreenMat = new THREE.MeshStandardMaterial({
      color: px ? 0xffffff : 0x284b36,
      map: px?.clothGreenAlbedo ?? null,
      roughness: 0.88,
      flatShading: true,
    });
    this.clothGoldMat = new THREE.MeshStandardMaterial({
      color: px ? 0xffffff : 0x735624,
      map: px?.clothGoldAlbedo ?? null,
      roughness: 0.85,
      flatShading: true,
    });
    this.foliageMat = new THREE.MeshStandardMaterial({
      color: px ? 0xb5cca8 : 0x243b24,
      map: px?.foliageAlbedo ?? null,
      roughness: 0.94,
      flatShading: true,
    });

    this.cobbleMat.polygonOffset = true;
    this.cobbleMat.polygonOffsetFactor = -1;
    this.cobbleMat.polygonOffsetUnits = -1;

    const { chainL, chainR } = this.buildCity();
    this.drawbridgeChainL = chainL;
    this.drawbridgeChainR = chainR;
  }

  private addBox(
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    castShadow = true,
    receiveShadow = true,
  ): THREE.Mesh {
    const geo = createWorldBoxGeometry(this.unitBoxGeo, w, h, d, mat, 2.6);
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    m.castShadow = castShadow;
    m.receiveShadow = receiveShadow;
    parent.add(m);
    return m;
  }

  private buildCity(): { chainL: THREE.Mesh; chainR: THREE.Mesh } {
    const cx = GAME_CONFIG.city.x; // 0
    const cz = GAME_CONFIG.city.z; // 100
    const baseY = terrainHeightAt(cx, cz);

    // 1. Intentional sparse cobblestone roads & central courtyard over grassy terrain
    // Barracks & Warehouses Northern Cross Street (z = 66)
    this.addBox(this.group, 86, 0.06, 5.0, cx, baseY + 0.015, 66, this.cobbleMat, false, true);
    // Tavern & Council Southern Cross Street (z = 124)
    this.addBox(this.group, 88, 0.06, 5.0, cx, baseY + 0.015, 124, this.cobbleMat, false, true);
    // Main North-South Avenue (South Gate Z=158 to North Gatehouse Z=44)
    this.addBox(this.group, 6.8, 0.06, 114, cx, baseY + 0.025, cz + 1, this.cobbleMat, false, true);
    // Main West-East Boulevard (Forge to Market)
    this.addBox(this.group, 88, 0.06, 5.6, cx, baseY + 0.032, cz - 2, this.cobbleMat, false, true);
    // Compact Praça Central cobblestone courtyard around Fonte das Cinzas
    this.addBox(this.group, 18, 0.06, 18, cx, baseY + 0.04, cz, this.cobbleMat, false, true);
    this.addBox(this.group, 22, 0.06, 9, cx, baseY + 0.036, cz, this.cobbleMat, false, true);
    this.addBox(this.group, 9, 0.06, 22, cx, baseY + 0.036, cz, this.cobbleMat, false, true);

    // 2. Praça Central Landmark: Fonte das Cinzas, Statues, Bell Shrine & Notice Board
    this.buildCentralPlaza(cx, cz, baseY);

    // 3. Fortifications: Curtain Walls, 6 Watchtowers, Gatehouse, Water Moat & Rotating Drawbridge
    const { chainL, chainR } = this.buildWallsMoatAndDrawbridge(baseY);

    // 4. Distrito da Forja (West: Enterable Forja Real + 4 artisan workshops)
    this.buildForgeDistrict(baseY);

    // 5. Mercado e Comércio (East: 5 distinct interactive market stalls + guild hall)
    this.buildMarketDistrict(baseY);

    // 6. Taverna "O Corvo Cinzento" & Hospedaria Wing (South-West)
    this.buildTavernAndInn(baseY);

    // 7. Quartel & Pátio de Treinamento (North-East: Enterable Barracks + 3 Training Dummies + Instructor)
    this.buildBarracksAndTrainingYard(baseY);

    // 8. Armazéns e Abastecimento (North-West: Enterable Central Warehouse + 3 supply sheds + wagons)
    this.buildWarehouseDistrict(baseY);

    // 9. Santuário Antigo & Salão do Conselho & Villas (South / South-East)
    this.buildSanctuaryAndCouncil(baseY);

    // 10. Bairro Residencial Extenso (6 Enterable Furnished Cottages + varied outer houses + wells + secret alley chest)
    this.buildResidentialNeighborhood(baseY);

    // 11. Lanterns along avenues & districts
    this.buildCityLanterns(baseY);

    return { chainL, chainR };
  }

  private buildCentralPlaza(cx: number, cz: number, y: number): void {
    // Fonte das Cinzas at (0, 100) — grounded pedestal cradle so orb never floats
    const fGroup = new THREE.Group();
    fGroup.position.set(cx, y, cz);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.6, 0.65, 14), this.stoneWallMat);
    ring.position.y = 0.32;
    ring.castShadow = true;
    ring.receiveShadow = true;
    const basinWater = new THREE.Mesh(new THREE.CylinderGeometry(3.55, 3.55, 0.45, 14), this.waterMoatMat);
    basinWater.position.y = 0.36;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.05, 3.6, 8), this.darkStoneMat);
    spire.position.y = 1.9;
    spire.castShadow = true;
    const cradle = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.56, 0.35, 8), this.stoneWallMat);
    cradle.position.y = 3.65;
    cradle.castShadow = true;
    const topOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.52, 0), this.amberGlowMat);
    topOrb.position.y = 3.92;
    fGroup.add(ring, basinWater, spire, cradle, topOrb);
    this.group.add(fGroup);
    this.obstacles.push({ kind: 'circle', id: 'plaza-fountain', x: cx, z: cz, radius: 4.55 });
    this.buildings.push({ id: 'plaza-fountain', district: 'Praça Central', enterable: false, x: cx, z: cz });

    // Two Ash-Knight Guardian Statues flanking the plaza
    for (const sx of [-9.5, 9.5]) {
      const sGroup = new THREE.Group();
      sGroup.position.set(sx, y, cz + 1.5);
      this.addBox(sGroup, 2.0, 1.2, 2.0, 0, 0.6, 0, this.darkStoneMat);
      this.addBox(sGroup, 1.0, 2.2, 0.8, 0, 2.3, 0, this.stoneWallMat);
      this.addBox(sGroup, 0.65, 0.65, 0.65, 0, 3.7, 0, this.stoneWallMat);
      this.group.add(sGroup);
      this.obstacles.push({ kind: 'box', id: `plaza-statue-${sx}`, x: sx, z: cz + 1.5, halfWidth: 1.05, halfDepth: 1.05 });
    }

    // Notice Board ("Quadro de Avisos") at (-8.5, 91.5)
    const nbX = -8.5;
    const nbZ = 91.5;
    const nbGroup = new THREE.Group();
    nbGroup.position.set(nbX, y, nbZ);
    this.addBox(nbGroup, 0.24, 2.4, 0.24, -1.0, 1.2, 0, this.timberMat);
    this.addBox(nbGroup, 0.24, 2.4, 0.24, 1.0, 1.2, 0, this.timberMat);
    this.addBox(nbGroup, 2.2, 1.35, 0.14, 0, 1.65, 0, this.floorWoodMat);
    this.addBox(nbGroup, 2.5, 0.26, 0.65, 0, 2.48, 0, this.roofClayMat);
    this.addBox(nbGroup, 0.45, 0.55, 0.04, -0.55, 1.7, 0.09, this.plasterWarmMat, false);
    this.addBox(nbGroup, 0.48, 0.6, 0.04, 0.05, 1.65, 0.09, this.plasterMat, false);
    this.addBox(nbGroup, 0.42, 0.5, 0.04, 0.6, 1.72, 0.09, this.clothCrimsonMat, false);
    this.group.add(nbGroup);
    this.obstacles.push({ kind: 'box', id: 'plaza-notice-board', x: nbX, z: nbZ, halfWidth: 1.25, halfDepth: 0.4 });
    this.interactables.push({
      id: 'notice-board-main',
      kind: 'notice_board',
      label: '[E] Ler Quadro de Avisos de Cinzavale',
      x: nbX,
      z: nbZ + 1.0,
      radius: 2.8,
    });

    // Low grounded Memorial Bell Shrine at (+13.5, 89) replacing the giant central tower
    this.buildBellShrine('cinzavale-bell-shrine', 13.5, 89, y);
  }

  private buildBellShrine(id: string, x: number, z: number, y: number): void {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    // Stepped stone plinth
    this.addBox(g, 3.6, 0.4, 3.6, 0, 0.2, 0, this.darkStoneMat);
    this.addBox(g, 2.8, 0.35, 2.8, 0, 0.57, 0, this.stoneWallMat);
    // 4 Grounded timber posts & roof lintel
    for (const [px, pz] of [
      [-1.05, -1.05],
      [1.05, -1.05],
      [-1.05, 1.05],
      [1.05, 1.05],
    ]) {
      this.addBox(g, 0.22, 2.35, 0.22, px, 1.9, pz, this.timberMat);
    }
    this.addBox(g, 2.55, 0.24, 2.55, 0, 3.05, 0, this.timberMat);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.35, 1.35, 4), this.roofSlateMat);
    roof.rotation.y = Math.PI * 0.25;
    roof.position.y = 3.82;
    roof.castShadow = true;
    g.add(roof);
    // Iron suspension rod + Bronze Bell anchored cleanly to beam
    this.addBox(g, 0.1, 0.65, 0.1, 0, 2.65, 0, this.ironMat, false);
    const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.56, 0.85, 8), this.amberGlowMat);
    bell.position.y = 2.02;
    bell.castShadow = true;
    g.add(bell);
    this.group.add(g);
    this.obstacles.push({ kind: 'box', id, x, z, halfWidth: 1.85, halfDepth: 1.85 });
    this.buildings.push({ id, district: 'Praça Central', enterable: false, x, z });
  }

  private buildWallsMoatAndDrawbridge(baseY: number): { chainL: THREE.Mesh; chainR: THREE.Mesh } {
    const wallY = baseY;
    const moatZ = GAME_CONFIG.moat.z; // 38
    const wallNorthZ = 45.8;

    // --- Curtain Walls (North Wall leaving gate open at |x| <= 4.3, plus East/West/South Curtain Walls) ---
    // North West curtain (-56 to -4.6)
    this.buildWallSegment('wall-nw', -30.5, wallNorthZ, wallY, 51.4, 5.8, 2.6);
    // North East curtain (+4.6 to +56)
    this.buildWallSegment('wall-ne', 30.5, wallNorthZ, wallY, 51.4, 5.8, 2.6);
    // West Perimeter Wall (-57, Z=46..160)
    this.buildWallSegment('wall-west', -57.2, 103, wallY, 2.6, 5.4, 114);
    // East Perimeter Wall (+57, Z=46..160)
    this.buildWallSegment('wall-east', 57.2, 103, wallY, 2.6, 5.4, 114);
    // South Perimeter Wall (with closed ceremonial South Arch at x=0, z=160)
    this.buildWallSegment('wall-sw', -31.5, 160, wallY, 51.0, 5.4, 2.6);
    this.buildWallSegment('wall-se', 31.5, 160, wallY, 51.0, 5.4, 2.6);
    this.buildWallSegment('wall-south-gate', 0, 160, wallY, 12.0, 5.4, 2.6);

    // 6 Watchtowers (2 Gatehouse + 4 Corners)
    this.buildWatchtower('tower-gate-l', 'Portão Norte', -6.3, wallNorthZ, wallY, 4.4, 11.0, false);
    this.buildWatchtower('tower-gate-r', 'Portão Norte', 6.3, wallNorthZ, wallY, 4.4, 11.0, false);
    this.buildWatchtower('tower-corner-nw', 'Muralha', -56.5, wallNorthZ, wallY, 5.0, 11.8, false);
    this.buildWatchtower('tower-corner-ne', 'Muralha', 56.5, wallNorthZ, wallY, 5.0, 11.8, false);
    this.buildWatchtower('tower-corner-sw', 'Muralha', -56.5, 159.5, wallY, 5.0, 11.4, false);
    this.buildWatchtower('tower-corner-se', 'Muralha', 56.5, 159.5, wallY, 5.0, 11.4, false);

    // Gatehouse Arch Bridge Overhead & Portcullis Beam (high clearance y+4.8 so player walks cleanly below)
    this.addBox(this.group, 9.0, 2.0, 3.2, 0, wallY + 5.6, wallNorthZ, this.stoneWallMat);
    this.addBox(this.group, 9.4, 0.6, 3.5, 0, wallY + 6.9, wallNorthZ, this.darkStoneMat);

    // --- Wide Animated Water Moat (z = 38, halfDepth = 5.2, halfWidth = 72) ---
    const moatSurfaceY = wallY - 0.62;
    const moatMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(GAME_CONFIG.moat.halfWidth * 2, GAME_CONFIG.moat.halfDepth * 2, 16, 4),
      this.waterMoatMat,
    );
    moatMesh.rotation.x = -Math.PI * 0.5;
    moatMesh.position.set(0, moatSurfaceY, moatZ);
    moatMesh.receiveShadow = true;
    this.group.add(moatMesh);

    // Stone retaining walls along moat banks (visual)
    this.addBox(this.group, 67, 1.5, 0.9, -37.8, moatSurfaceY + 0.1, moatZ + 5.1, this.darkStoneMat, false, true);
    this.addBox(this.group, 67, 1.5, 0.9, 37.8, moatSurfaceY + 0.1, moatZ + 5.1, this.darkStoneMat, false, true);
    this.addBox(this.group, 67, 1.5, 0.9, -37.8, moatSurfaceY + 0.1, moatZ - 5.1, this.darkStoneMat, false, true);
    this.addBox(this.group, 67, 1.5, 0.9, 37.8, moatSurfaceY + 0.1, moatZ - 5.1, this.darkStoneMat, false, true);

    // Animated water surface highlight strips
    for (let i = 0; i < 6; i++) {
      const ripple = new THREE.Mesh(
        new THREE.PlaneGeometry(16, 0.45),
        new THREE.MeshBasicMaterial({
          color: 0x4f7894,
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      ripple.rotation.x = -Math.PI * 0.5;
      ripple.position.set(-48 + i * 19, moatSurfaceY + 0.04, moatZ + (i % 2 === 0 ? -1.4 : 1.4));
      this.group.add(ripple);
      this.waterRipples.push(ripple);
    }

    // Solid Moat Colliders on West & East sides of the Drawbridge opening (never walk through water!)
    this.obstacles.push({
      kind: 'box',
      id: 'moat-water-barrier-west',
      x: -38.4,
      z: moatZ,
      halfWidth: 34.0,
      halfDepth: GAME_CONFIG.moat.halfDepth - 0.1,
    });
    this.obstacles.push({
      kind: 'box',
      id: 'moat-water-barrier-east',
      x: 38.4,
      z: moatZ,
      halfWidth: 34.0,
      halfDepth: GAME_CONFIG.moat.halfDepth - 0.1,
    });

    // Approach stone ramp north of moat (z = 22..33)
    this.addBox(this.group, 8.6, 0.2, 12, 0, wallY + 0.04, 27.5, this.cobbleMat, false, true);

    // --- Full-Span Rotating Drawbridge (hinged at z = 43.3, spans z = 32.8..43.3) ---
    const hingeZ = 43.3;
    const bridgeLength = 10.6;
    this.drawbridgePivot.position.set(0, wallY + 0.18, hingeZ);
    // Heavy oak planks + iron crossbeams + side curbs
    this.addBox(this.drawbridgePivot, 7.6, 0.34, bridgeLength, 0, 0, -bridgeLength * 0.5, this.timberMat);
    for (let p = 0; p < 8; p++) {
      this.addBox(
        this.drawbridgePivot,
        7.4,
        0.08,
        0.95,
        0,
        0.19,
        -0.75 - p * 1.32,
        this.floorWoodMat,
        false,
        true,
      );
    }
    this.addBox(this.drawbridgePivot, 0.42, 0.52, bridgeLength, -3.7, 0.22, -bridgeLength * 0.5, this.ironMat);
    this.addBox(this.drawbridgePivot, 0.42, 0.52, bridgeLength, 3.7, 0.22, -bridgeLength * 0.5, this.ironMat);
    this.group.add(this.drawbridgePivot);

    // Synced lift chains extending from Gatehouse upper slots (z = 44.5, y + 6.0) down toward bridge tip
    const chainGeo = new THREE.CylinderGeometry(0.065, 0.065, 11.4, 6);
    const chainL = new THREE.Mesh(chainGeo, this.ironMat);
    chainL.position.set(-3.75, wallY + 3.2, 39.2);
    chainL.rotation.x = -0.68;
    const chainR = new THREE.Mesh(chainGeo, this.ironMat);
    chainR.position.set(3.75, wallY + 3.2, 39.2);
    chainR.rotation.x = -0.68;
    this.group.add(chainL, chainR);

    // Winch levers Inside & Outside Gatehouse
    for (const [id, lx, lz] of [
      ['lever-drawbridge-in', 4.6, 48.2] as const,
      ['lever-drawbridge-out', 4.6, 30.8] as const,
    ]) {
      const lGroup = new THREE.Group();
      lGroup.position.set(lx, wallY, lz);
      this.addBox(lGroup, 0.75, 0.9, 0.75, 0, 0.45, 0, this.darkStoneMat);
      this.addBox(lGroup, 0.14, 1.05, 0.14, 0, 1.25, 0, this.ironMat);
      this.addBox(lGroup, 0.45, 0.12, 0.12, 0.16, 1.72, 0, this.amberGlowMat);
      this.group.add(lGroup);
      this.obstacles.push({ kind: 'box', id, x: lx, z: lz, halfWidth: 0.45, halfDepth: 0.45 });
      this.interactables.push({
        id,
        kind: 'drawbridge_lever',
        label: '[E] Acionar Guincho da Ponte Levadiça',
        x: lx,
        z: lz,
        radius: 2.7,
      });
    }

    return { chainL, chainR };
  }

  private buildWallSegment(
    id: string,
    x: number,
    z: number,
    y: number,
    w: number,
    h: number,
    d: number,
  ): void {
    this.addBox(this.group, w, h, d, x, y + h * 0.5, z, this.stoneWallMat);
    // Battlements along top
    const isAlongX = w >= d;
    const span = isAlongX ? w : d;
    const step = 3.6;
    const count = Math.max(2, Math.floor(span / step));
    for (let i = 0; i < count; i++) {
      const offset = -span * 0.5 + 1.8 + i * step;
      if (isAlongX) {
        this.addBox(this.group, 1.6, 0.95, 0.55, x + offset, y + h + 0.45, z - d * 0.35, this.darkStoneMat);
      } else {
        this.addBox(this.group, 0.55, 0.95, 1.6, x - d * 0.35, y + h + 0.45, z + offset, this.darkStoneMat);
      }
    }
    this.obstacles.push({
      kind: 'box',
      id,
      x,
      z,
      halfWidth: w * 0.5,
      halfDepth: d * 0.5,
    });
  }

  private buildWatchtower(
    id: string,
    district: string,
    x: number,
    z: number,
    y: number,
    size: number,
    height: number,
    isBelltower: boolean,
  ): void {
    const tGroup = new THREE.Group();
    tGroup.position.set(x, y, z);
    this.addBox(tGroup, size, height, size, 0, height * 0.5, 0, this.stoneWallMat);
    this.addBox(tGroup, size + 0.7, 1.2, size + 0.7, 0, height + 0.3, 0, this.darkStoneMat);
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(size * 0.78, 3.6, 4),
      this.roofSlateMat,
    );
    roof.rotation.y = Math.PI * 0.25;
    roof.position.y = height + 2.38;
    roof.castShadow = true;
    tGroup.add(roof);

    if (isBelltower) {
      this.addBox(tGroup, 0.12, 0.75, 0.12, 0, height - 0.45, 0, this.ironMat, false);
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.85, 1.25, 8), this.amberGlowMat);
      bell.position.y = height - 1.2;
      tGroup.add(bell);
    }

    this.group.add(tGroup);
    this.obstacles.push({
      kind: 'box',
      id,
      x,
      z,
      halfWidth: size * 0.5 + 0.15,
      halfDepth: size * 0.5 + 0.15,
    });
    this.buildings.push({ id, district, enterable: false, x, z });
  }

  /**
   * Builds a true enterable building with 4 perimeter wall segments leaving a clear >= 2.8m wide doorway
   * on the specified facade, wooden/stone floor, pitched roof, interior props, and exact wall colliders.
   */
  private buildEnterableBuilding(opts: {
    id: string;
    district: string;
    x: number;
    z: number;
    y: number;
    w: number;
    d: number;
    h: number;
    doorSide: DoorSide;
    wallMat?: THREE.Material;
    roofMat?: THREE.Material;
    floorMat?: THREE.Material;
    trimMat?: THREE.Material;
    propsFn?: (interior: THREE.Group, y: number) => void;
  }): void {
    const {
      id,
      district,
      x,
      z,
      y,
      w,
      d,
      h,
      doorSide,
      wallMat = this.plasterMat,
      roofMat = this.roofSlateMat,
      floorMat = this.floorWoodMat,
      trimMat = this.timberMat,
      propsFn,
    } = opts;

    const wallThick = 0.52;
    const doorWidth = 2.95;
    const bGroup = new THREE.Group();
    bGroup.position.set(x, y, z);

    // Interior floor slab
    this.addBox(bGroup, w - 0.2, 0.14, d - 0.2, 0, 0.07, 0, floorMat, false, true);

    // Helper for wall + world collider
    const addWall = (segId: string, lw: number, ld: number, lx: number, lz: number, height = h) => {
      this.addBox(bGroup, lw, height, ld, lx, height * 0.5, lz, wallMat);
      // Timber top/base beam accents
      this.addBox(bGroup, lw + 0.06, 0.22, ld + 0.06, lx, height - 0.11, lz, trimMat, false);
      this.obstacles.push({
        kind: 'box',
        id: `${id}-${segId}`,
        x: x + lx,
        z: z + lz,
        halfWidth: lw * 0.5,
        halfDepth: ld * 0.5,
      });
    };

    const halfW = w * 0.5;
    const halfD = d * 0.5;
    const sideSegmentW = Math.max(0.8, (w - doorWidth) * 0.5);
    const sideSegmentD = Math.max(0.8, (d - doorWidth) * 0.5);

    // North wall (z - halfD)
    if (doorSide === 'north') {
      addWall('wn-l', sideSegmentW, wallThick, -halfW + sideSegmentW * 0.5, -halfD + wallThick * 0.5);
      addWall('wn-r', sideSegmentW, wallThick, halfW - sideSegmentW * 0.5, -halfD + wallThick * 0.5);
      // Lintel above doorway (clearance 3.1m)
      this.addBox(bGroup, doorWidth + 0.3, Math.max(0.7, h - 3.1), wallThick, 0, h - Math.max(0.35, (h - 3.1) * 0.5), -halfD + wallThick * 0.5, trimMat);
    } else {
      addWall('wn', w, wallThick, 0, -halfD + wallThick * 0.5);
    }

    // South wall (z + halfD)
    if (doorSide === 'south') {
      addWall('ws-l', sideSegmentW, wallThick, -halfW + sideSegmentW * 0.5, halfD - wallThick * 0.5);
      addWall('ws-r', sideSegmentW, wallThick, halfW - sideSegmentW * 0.5, halfD - wallThick * 0.5);
      this.addBox(bGroup, doorWidth + 0.3, Math.max(0.7, h - 3.1), wallThick, 0, h - Math.max(0.35, (h - 3.1) * 0.5), halfD - wallThick * 0.5, trimMat);
    } else {
      addWall('ws', w, wallThick, 0, halfD - wallThick * 0.5);
    }

    // West wall (x - halfW)
    if (doorSide === 'west') {
      addWall('ww-n', wallThick, sideSegmentD, -halfW + wallThick * 0.5, -halfD + sideSegmentD * 0.5);
      addWall('ww-s', wallThick, sideSegmentD, -halfW + wallThick * 0.5, halfD - sideSegmentD * 0.5);
      this.addBox(bGroup, wallThick, Math.max(0.7, h - 3.1), doorWidth + 0.3, -halfW + wallThick * 0.5, h - Math.max(0.35, (h - 3.1) * 0.5), 0, trimMat);
    } else {
      addWall('ww', wallThick, d - wallThick * 2, -halfW + wallThick * 0.5, 0);
    }

    // East wall (x + halfW)
    if (doorSide === 'east') {
      addWall('we-n', wallThick, sideSegmentD, halfW - wallThick * 0.5, -halfD + sideSegmentD * 0.5);
      addWall('we-s', wallThick, sideSegmentD, halfW - wallThick * 0.5, halfD - sideSegmentD * 0.5);
      this.addBox(bGroup, wallThick, Math.max(0.7, h - 3.1), doorWidth + 0.3, halfW - wallThick * 0.5, h - Math.max(0.35, (h - 3.1) * 0.5), 0, trimMat);
    } else {
      addWall('we', wallThick, d - wallThick * 2, halfW - wallThick * 0.5, 0);
    }

    // Pitched Roof overhang
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(Math.max(w, d) * 0.76, 2.8, 4),
      roofMat,
    );
    roof.rotation.y = Math.PI * 0.25;
    roof.position.y = h + 1.38;
    roof.castShadow = true;
    bGroup.add(roof);

    // Interior warm lantern suspended by iron rod from ceiling
    this.addBox(bGroup, 0.06, 0.92, 0.06, 0, h - 0.1, 0, this.ironMat, false);
    const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.42, 0.3), this.amberGlowMat);
    lantern.position.set(0, h - 0.58, 0);
    bGroup.add(lantern);

    if (propsFn) {
      propsFn(bGroup, y);
    }

    this.group.add(bGroup);
    this.buildings.push({ id, district, enterable: true, x, z });
  }

  private buildClosedHouse(
    id: string,
    district: string,
    x: number,
    z: number,
    y: number,
    w: number,
    d: number,
    h: number,
    wallMat: THREE.Material,
    roofMat: THREE.Material,
    hasChimney = true,
  ): void {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    // Stone plinth foundation
    this.addBox(g, w + 0.2, 0.36, d + 0.2, 0, 0.18, 0, this.darkStoneMat);
    this.addBox(g, w, h, d, 0, h * 0.5, 0, wallMat);
    this.addBox(g, w + 0.14, 0.22, d + 0.14, 0, h - 0.1, 0, this.timberMat, false);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.74, 2.35, 4), roofMat);
    roof.rotation.y = Math.PI * 0.25;
    roof.position.y = h + 1.12;
    roof.castShadow = true;
    g.add(roof);
    this.addBox(g, 0.75, 0.85, 0.12, 0, h * 0.54, d * 0.5 + 0.04, this.amberGlowMat, false);
    if (hasChimney) {
      this.addBox(g, 0.72, 2.2, 0.72, -w * 0.25, h + 1.05, -d * 0.2, this.darkStoneMat);
    }
    this.group.add(g);
    this.obstacles.push({
      kind: 'box',
      id,
      x,
      z,
      halfWidth: w * 0.5 + 0.1,
      halfDepth: d * 0.5 + 0.1,
    });
    this.buildings.push({ id, district, enterable: false, x, z });
  }

  /**
   * Model 2: Steep Gabled Half-Timbered House with true 2-slope roof, shutters & flower box.
   */
  private buildGabledTimberHouse(
    id: string,
    district: string,
    x: number,
    z: number,
    y: number,
    w: number,
    d: number,
    h: number,
    wallMat: THREE.Material,
    roofMat: THREE.Material,
    hasChimney = true,
  ): void {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    // Stone base + main timber-framed walls
    this.addBox(g, w + 0.26, 0.42, d + 0.26, 0, 0.21, 0, this.darkStoneMat);
    this.addBox(g, w, h, d, 0, h * 0.5, 0, wallMat);
    // Corner & mid timber posts
    for (const cx of [-w * 0.48, 0, w * 0.48]) {
      this.addBox(g, 0.2, h, 0.2, cx, h * 0.5, d * 0.5 + 0.02, this.timberMat, false);
      this.addBox(g, 0.2, h, 0.2, cx, h * 0.5, -d * 0.5 - 0.02, this.timberMat, false);
    }
    this.addBox(g, w + 0.18, 0.22, d + 0.18, 0, h - 0.1, 0, this.timberMat, false);

    // Gable peak triangular step walls front & back
    const roofH = 1.85;
    this.addBox(g, w * 0.72, roofH * 0.48, d - 0.1, 0, h + roofH * 0.22, 0, wallMat);
    this.addBox(g, w * 0.36, roofH * 0.42, d - 0.15, 0, h + roofH * 0.58, 0, wallMat);

    // Sloped pitched roof panels + ridge beam
    const slopeLen = Math.hypot(w * 0.58, roofH);
    const slopeAngle = Math.atan2(roofH, w * 0.54);
    for (const side of [-1, 1]) {
      const panelGeo = createWorldBoxGeometry(this.unitBoxGeo, slopeLen, 0.22, d + 0.85, roofMat, 2.2);
      const panel = new THREE.Mesh(panelGeo, roofMat);
      panel.scale.set(slopeLen, 0.22, d + 0.85);
      panel.position.set(side * (w * 0.28), h + roofH * 0.52, 0);
      panel.rotation.z = -side * slopeAngle;
      panel.castShadow = true;
      panel.receiveShadow = true;
      g.add(panel);
    }
    this.addBox(g, 0.26, 0.26, d + 0.95, 0, h + roofH + 0.05, 0, this.timberMat, false);

    // Front wooden door, warm shuttered windows & flower box
    this.addBox(g, 1.15, 2.05, 0.14, -w * 0.18, 1.02, d * 0.5 + 0.05, this.floorWoodMat);
    this.addBox(g, 0.85, 0.85, 0.12, w * 0.22, h * 0.55, d * 0.5 + 0.05, this.amberGlowMat, false);
    this.addBox(g, 1.08, 0.26, 0.34, w * 0.22, h * 0.55 - 0.56, d * 0.5 + 0.16, this.timberMat, false);
    this.addBox(g, 0.92, 0.18, 0.24, w * 0.22, h * 0.55 - 0.4, d * 0.5 + 0.16, this.foliageMat, false);
    this.addBox(g, 0.85, 0.85, 0.12, 0, h * 0.55, -d * 0.5 - 0.05, this.amberGlowMat, false);

    if (hasChimney) {
      this.addBox(g, 0.68, 2.4, 0.68, w * 0.28, h + 1.35, -d * 0.18, this.darkStoneMat);
    }
    this.group.add(g);
    this.obstacles.push({
      kind: 'box',
      id,
      x,
      z,
      halfWidth: w * 0.5 + 0.15,
      halfDepth: d * 0.5 + 0.15,
    });
    this.buildings.push({ id, district, enterable: false, x, z });
  }

  /**
   * Model 3: Stone Cottage with Grounded Front Timber Porch & Shuttered Windows.
   */
  private buildStoneCottageWithPorch(
    id: string,
    district: string,
    x: number,
    z: number,
    y: number,
    w: number,
    d: number,
    h: number,
    roofMat: THREE.Material,
  ): void {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    this.addBox(g, w + 0.24, 0.38, d + 0.24, 0, 0.19, 0, this.darkStoneMat);
    this.addBox(g, w, h, d, 0, h * 0.5, 0, this.stoneWallMat);
    this.addBox(g, w + 0.16, 0.22, d + 0.16, 0, h - 0.1, 0, this.timberMat, false);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.75, 2.25, 4), roofMat);
    roof.rotation.y = Math.PI * 0.25;
    roof.position.y = h + 1.05;
    roof.castShadow = true;
    g.add(roof);

    // Front Porch (south +Z side) with grounded stone stoop & twin oak posts
    const porchZ = d * 0.5 + 0.72;
    this.addBox(g, w * 0.62, 0.24, 1.45, 0, 0.12, porchZ, this.darkStoneMat, false, true);
    this.addBox(g, 0.18, 2.45, 0.18, -w * 0.24, 1.28, d * 0.5 + 1.25, this.timberMat);
    this.addBox(g, 0.18, 2.45, 0.18, w * 0.24, 1.28, d * 0.5 + 1.25, this.timberMat);
    this.addBox(g, w * 0.66, 0.22, 1.65, 0, 2.52, porchZ, roofMat);
    // Door + shuttered windows
    this.addBox(g, 1.1, 2.05, 0.12, 0, 1.05, d * 0.5 + 0.04, this.timberMat);
    this.addBox(g, 0.72, 0.78, 0.12, -w * 0.28, h * 0.56, d * 0.5 + 0.04, this.amberGlowMat, false);
    this.addBox(g, 0.72, 0.78, 0.12, w * 0.28, h * 0.56, d * 0.5 + 0.04, this.amberGlowMat, false);
    this.addBox(g, 0.72, 2.1, 0.72, -w * 0.24, h + 1.1, -d * 0.15, this.darkStoneMat);

    this.group.add(g);
    this.obstacles.push({
      kind: 'box',
      id,
      x,
      z: z + 0.35,
      halfWidth: w * 0.5 + 0.12,
      halfDepth: d * 0.5 + 0.55,
    });
    this.buildings.push({ id, district, enterable: false, x, z });
  }

  /**
   * Model 4: L-Shaped Merchant Townhouse with intersecting wing & courtyard crates.
   */
  private buildLShapedTownhouse(
    id: string,
    district: string,
    x: number,
    z: number,
    y: number,
    w: number,
    d: number,
    h: number,
    wallMat: THREE.Material,
    roofMat: THREE.Material,
  ): void {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    // Main wing
    this.addBox(g, w + 0.2, 0.36, d * 0.6 + 0.2, 0, 0.18, -d * 0.2, this.darkStoneMat);
    this.addBox(g, w, h, d * 0.6, 0, h * 0.5, -d * 0.2, wallMat);
    const mainRoof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d * 0.65) * 0.75, 2.3, 4), roofMat);
    mainRoof.rotation.y = Math.PI * 0.25;
    mainRoof.position.set(0, h + 1.08, -d * 0.2);
    mainRoof.castShadow = true;
    g.add(mainRoof);

    // Perpendicular side wing
    const wingW = w * 0.52;
    const wingD = d * 0.52;
    this.addBox(g, wingW + 0.16, 0.34, wingD + 0.16, -w * 0.24, 0.17, d * 0.24, this.darkStoneMat);
    this.addBox(g, wingW, h * 0.88, wingD, -w * 0.24, h * 0.44, d * 0.24, wallMat);
    const wingRoof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(wingW, wingD) * 0.74, 1.9, 4), roofMat);
    wingRoof.rotation.y = Math.PI * 0.25;
    wingRoof.position.set(-w * 0.24, h * 0.88 + 0.9, d * 0.24);
    wingRoof.castShadow = true;
    g.add(wingRoof);

    // Courtyard crate & lantern glow
    this.addBox(g, 0.85, 0.75, 0.85, w * 0.22, 0.38, d * 0.24, this.timberMat);
    this.addBox(g, 0.78, 0.82, 0.12, w * 0.18, h * 0.55, d * 0.1 + 0.04, this.amberGlowMat, false);
    this.addBox(g, 0.7, 2.1, 0.7, w * 0.26, h + 1.0, -d * 0.25, this.darkStoneMat);

    this.group.add(g);
    this.obstacles.push({
      kind: 'box',
      id,
      x,
      z,
      halfWidth: w * 0.5 + 0.12,
      halfDepth: d * 0.5 + 0.12,
    });
    this.buildings.push({ id, district, enterable: false, x, z });
  }

  private buildForgeDistrict(baseY: number): void {
    // Enterable Forja Real at (-32, 96) opening East (+X toward avenue)
    this.buildEnterableBuilding({
      id: 'forja-real',
      district: 'Distrito da Forja',
      x: -32,
      z: 96,
      y: baseY,
      w: 11.2,
      d: 10.6,
      h: 4.5,
      doorSide: 'east',
      wallMat: this.stoneWallMat,
      roofMat: this.roofClayMat,
       floorMat: this.cobbleMat,
      propsFn: (interior) => {
        // Glowing blast furnace against West wall
        this.addBox(interior, 2.2, 3.6, 2.8, -3.8, 1.8, 0, this.darkStoneMat);
        this.addBox(interior, 0.4, 1.0, 1.4, -2.6, 0.8, 0, this.hearthEmberMat);
        // Chimney stack above roof fused into blast furnace
        this.addBox(interior, 1.5, 4.2, 1.5, -3.8, 5.4, 0, this.darkStoneMat);
        // Heavy anvil near center-west
        this.addBox(interior, 1.1, 0.75, 0.65, -0.5, 0.38, -0.3, this.ironMat);
        // Quenching trough
        this.addBox(interior, 1.4, 0.65, 0.85, -1.6, 0.32, 2.6, this.timberMat);
        this.addBox(interior, 1.15, 0.12, 0.65, -1.6, 0.62, 2.6, this.waterMoatMat, false);
        // Weapon rack along North wall
        this.addBox(interior, 2.8, 1.8, 0.45, 0.8, 0.9, -4.1, this.timberMat);
        // Forge point light
        const forgeLight = new THREE.PointLight(0xff7728, 3.8, 16, 1.6);
        forgeLight.position.set(-2.2, 2.1, 0);
        interior.add(forgeLight);
      },
    });

    this.interactables.push({
      id: 'service-forge-real',
      kind: 'forge',
      label: '[E] Forja Real de Thorin (Melhorar Armas & Armadura)',
      x: -32.2,
      z: 96.0,
      radius: 4.4,
    });

    // 4 Varied Surrounding Artisan Workshops
    this.buildGabledTimberHouse('forge-workshop-1', 'Distrito da Forja', -25, 81, baseY, 6.8, 5.8, 3.8, this.plasterMat, this.roofClayMat);
    this.buildStoneCottageWithPorch('forge-workshop-2', 'Distrito da Forja', -45, 84, baseY, 7.2, 6.2, 4.0, this.roofSlateMat);
    this.buildLShapedTownhouse('forge-workshop-3', 'Distrito da Forja', -45, 108, baseY, 7.4, 6.8, 3.9, this.plasterWarmMat, this.roofClayMat);
    this.buildClosedHouse('forge-workshop-4', 'Distrito da Forja', -25, 111, baseY, 6.5, 5.5, 3.7, this.plasterMat, this.roofSlateMat);
  }

  private buildMarketDistrict(baseY: number): void {
    const stalls: {
      id: string;
      stall: MarketStallId;
      label: string;
      x: number;
      z: number;
      cloth: THREE.Material;
    }[] = [
      { id: 'stall-armeiro', stall: 'armeiro', label: '[E] Tenda do Armeiro', x: 26, z: 86, cloth: this.clothCrimsonMat },
      { id: 'stall-armaduras', stall: 'armaduras', label: '[E] Bancada de Armaduras', x: 26, z: 98, cloth: this.clothBlueMat },
      { id: 'stall-alquimista', stall: 'alquimista', label: '[E] Boticário & Alquimia', x: 26, z: 110, cloth: this.clothGreenMat },
      { id: 'stall-materiais', stall: 'materiais', label: '[E] Empório de Materiais', x: 42, z: 91, cloth: this.clothGoldMat },
      { id: 'stall-reliquias', stall: 'reliquias', label: '[E] Mercador de Relíquias', x: 42, z: 106, cloth: this.clothCrimsonMat },
    ];

    for (const s of stalls) {
      const st = new THREE.Group();
      st.position.set(s.x, baseY, s.z);
      // Four corner posts + counter + colored pitched awning + crates
      for (const [px, pz] of [
        [-2.1, -1.6],
        [2.1, -1.6],
        [-2.1, 1.6],
        [2.1, 1.6],
      ]) {
        this.addBox(st, 0.22, 2.75, 0.22, px, 1.38, pz, this.timberMat);
      }
      this.addBox(st, 4.4, 0.35, 3.4, 0, 2.85, 0, s.cloth);
      this.addBox(st, 3.6, 0.95, 0.85, 0, 0.48, 0.8, this.floorWoodMat);
      this.addBox(st, 0.9, 0.8, 0.9, -1.1, 0.4, -0.7, this.timberMat);
      this.addBox(st, 0.45, 0.55, 0.45, 1.1, 1.22, 0.8, this.amberGlowMat, false);
      this.group.add(st);
      this.obstacles.push({ kind: 'box', id: s.id, x: s.x, z: s.z, halfWidth: 2.3, halfDepth: 1.8 });
      this.buildings.push({ id: s.id, district: 'Mercado e Comércio', enterable: false, x: s.x, z: s.z });
      this.interactables.push({
        id: `market-${s.stall}`,
        kind: 'market',
        label: s.label,
        x: s.x,
        z: s.z + 2.4,
        radius: 3.1,
        stallId: s.stall,
      });
    }

    // Merchant Guild Hall & Storehouses behind market
    this.buildLShapedTownhouse('market-guild-hall', 'Mercado e Comércio', 44, 78, baseY, 8.2, 7.2, 4.2, this.plasterWarmMat, this.roofSlateMat);
    this.buildGabledTimberHouse('market-store-1', 'Mercado e Comércio', 30, 76, baseY, 6.2, 5.2, 3.6, this.plasterMat, this.roofClayMat);
  }

  private buildTavernAndInn(baseY: number): void {
    // Enterable Taverna "O Corvo Cinzento" at (-18, 134) opening North (-Z toward street)
    this.buildEnterableBuilding({
      id: 'taverna-corvo-cinzento',
      district: 'Taverna & Hospedaria',
      x: -18,
      z: 134,
      y: baseY,
      w: 11.4,
      d: 10.2,
      h: 4.5,
      doorSide: 'north',
      wallMat: this.plasterWarmMat,
      roofMat: this.roofClayMat,
      propsFn: (interior) => {
        // Bar counter
        this.addBox(interior, 4.8, 1.05, 0.9, -2.2, 0.52, 2.2, this.timberMat);
        // Barrels behind counter
        for (let b = 0; b < 3; b++) {
          const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.05, 8), this.timberMat);
          barrel.position.set(-3.6 + b * 1.2, 0.52, 3.9);
          barrel.castShadow = true;
          interior.add(barrel);
        }
        // Fireplace hearth on West wall
        this.addBox(interior, 1.3, 3.0, 2.4, -4.5, 1.5, -0.5, this.darkStoneMat);
        this.addBox(interior, 0.35, 0.85, 1.2, -3.85, 0.6, -0.5, this.hearthEmberMat);
        // 2 Dining tables
        this.addBox(interior, 1.8, 0.78, 1.1, 2.2, 0.39, -1.2, this.floorWoodMat);
        this.addBox(interior, 1.8, 0.78, 1.1, 2.2, 0.39, 1.8, this.floorWoodMat);
        const tavLight = new THREE.PointLight(0xffa14a, 3.4, 15, 1.5);
        tavLight.position.set(0, 2.6, 0.4);
        interior.add(tavLight);
      },
    });

    this.interactables.push({
      id: 'service-tavern-main',
      kind: 'tavern',
      label: '[E] Conversar na Taverna (Descansar, Rumores & Missões)',
      x: -18.5,
      z: 134.5,
      radius: 4.6,
    });

    // Adjacent Enterable Hospedaria Dormitory Wing at (-32, 134) opening North (-Z)
    this.buildEnterableBuilding({
      id: 'hospedaria-ala',
      district: 'Taverna & Hospedaria',
      x: -32,
      z: 134,
      y: baseY,
      w: 9.2,
      d: 9.6,
      h: 4.1,
      doorSide: 'north',
      wallMat: this.plasterMat,
      roofMat: this.roofSlateMat,
      propsFn: (interior) => {
        // 3 wooden beds
        this.addBox(interior, 1.3, 0.55, 2.3, -2.8, 0.28, -1.5, this.timberMat);
        this.addBox(interior, 1.1, 0.18, 2.0, -2.8, 0.62, -1.5, this.clothCrimsonMat);
        this.addBox(interior, 1.3, 0.55, 2.3, 2.8, 0.28, -1.5, this.timberMat);
        this.addBox(interior, 1.1, 0.18, 2.0, 2.8, 0.62, -1.5, this.clothBlueMat);
        this.addBox(interior, 2.2, 0.55, 1.3, 0, 0.28, 3.0, this.timberMat);
        this.addBox(interior, 0.9, 0.75, 0.8, 0, 0.38, 0.6, this.floorWoodMat);
      },
    });
    this.interactables.push({
      id: 'note-inn-guestbook',
      kind: 'lore_note',
      label: '[E] Ler Registro da Hospedaria',
      x: -32,
      z: 134.5,
      radius: 3.0,
      noteTitle: 'REGISTRO DO ÚLTIMO VIAJANTE',
      noteBody:
        '“Três batedores da Companhia da Cinza partiram pela Ponte Levadiça rumo ao Caminho dos que Não Retornaram. Só voltaram os corvos — e nenhum deles cantava.”',
    });
  }

  private buildBarracksAndTrainingYard(baseY: number): void {
    // Enterable Quartel da Guarda at (+43, 66) opening West (-X toward training yard)
    this.buildEnterableBuilding({
      id: 'quartel-cinzavale',
      district: 'Quartel e Treinamento',
      x: 43,
      z: 66,
      y: baseY,
      w: 10.6,
      d: 12.0,
      h: 4.6,
      doorSide: 'west',
      wallMat: this.stoneWallMat,
      roofMat: this.roofSlateMat,
      propsFn: (interior) => {
        this.addBox(interior, 1.4, 0.55, 2.4, 3.2, 0.28, -3.2, this.timberMat);
        this.addBox(interior, 1.4, 0.55, 2.4, 3.2, 0.28, 3.2, this.timberMat);
        this.addBox(interior, 2.4, 0.8, 1.2, 2.4, 0.4, 0, this.floorWoodMat);
        this.addBox(interior, 0.4, 1.8, 3.4, -3.8, 0.9, -3.5, this.ironMat);
      },
    });

    // Training Yard compact central flagstone ring (leaves surrounding yard grassy)
    this.addBox(this.group, 7.2, 0.08, 7.2, 26.5, baseY + 0.02, 66, this.cobbleMat, false, true);
    this.addBox(this.group, 2.8, 1.6, 0.6, 20, baseY + 0.8, 58, this.timberMat);
    this.obstacles.push({ kind: 'box', id: 'yard-rack-n', x: 20, z: 58, halfWidth: 1.5, halfDepth: 0.45 });

    // 3 Interactive Bonecos de Treino (Training Dummies)
    const dummyCoords: [string, number, number][] = [
      ['dummy-1', 25.5, 61.5],
      ['dummy-2', 29.8, 66.0],
      ['dummy-3', 25.5, 70.5],
    ];
    for (const [id, dx, dz] of dummyCoords) {
      const root = new THREE.Group();
      root.position.set(dx, baseY, dz);
      // Base post (static) + pivot upper body (wobbles when hit)
      const basePost = new THREE.Mesh(this.unitCylGeo, this.timberMat);
      basePost.scale.set(0.18, 0.75, 0.18);
      basePost.position.y = 0.37;
      root.add(basePost);

      const pivot = new THREE.Group();
      pivot.position.y = 0.68;
      this.addBox(pivot, 0.52, 0.85, 0.38, 0, 0.55, 0, this.clothGoldMat);
      this.addBox(pivot, 1.38, 0.16, 0.16, 0, 0.76, 0, this.timberMat);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), this.plasterWarmMat);
      head.position.y = 1.18;
      pivot.add(head);
      root.add(pivot);

      this.group.add(root);
      this.obstacles.push({ kind: 'circle', id, x: dx, z: dz, radius: 0.55 });
      this.trainingDummies.push({ id, x: dx, z: dz, radius: 0.9, pivot, hitTilt: 0, hitTimer: 0 });
    }

    // Combat Instructor Interaction Spot at (+18.5, 66)
    this.interactables.push({
      id: 'service-combat-instructor',
      kind: 'instructor',
      label: '[E] Falar com Capitão Vaelen (Treino de Combate)',
      x: 18.5,
      z: 66.0,
      radius: 3.1,
    });
  }

  private buildWarehouseDistrict(baseY: number): void {
    // Enterable Armazém Central at (-34, 62) opening South (+Z)
    this.buildEnterableBuilding({
      id: 'armazem-central',
      district: 'Armazéns e Abastecimento',
      x: -34,
      z: 62,
      y: baseY,
      w: 10.8,
      d: 9.8,
      h: 4.5,
      doorSide: 'south',
      wallMat: this.stoneWallMat,
      roofMat: this.roofSlateMat,
      propsFn: (interior) => {
        for (const [cx, cz, s] of [
          [-3.2, -2.5, 1.2],
          [-1.8, -2.6, 1.0],
          [3.0, -2.2, 1.3],
          [2.8, 1.6, 1.1],
        ]) {
          this.addBox(interior, s, s, s, cx, s * 0.5, cz, this.timberMat);
        }
        this.addBox(interior, 1.8, 0.85, 0.9, -2.8, 0.42, 1.8, this.floorWoodMat);
      },
    });
    this.interactables.push({
      id: 'note-warehouse-ledger',
      kind: 'lore_note',
      label: '[E] Ler Manifesto de Abastecimento',
      x: -34,
      z: 62.5,
      radius: 3.2,
      noteTitle: 'MANIFESTO DE PROVISÕES DO NORTE',
      noteBody:
        '“Todas as carroças enviadas além do desfiladeiro tombaram diante de raízes que surgiram da rocha viva. O comércio pelo norte permanece lacrado.”',
    });

    // Additional warehouses & parked supply wagons
    this.buildGabledTimberHouse('armazem-2', 'Armazéns e Abastecimento', -47, 62, baseY, 7.0, 8.2, 4.1, this.plasterMat, this.roofSlateMat, false);
    this.buildStoneCottageWithPorch('armazem-3', 'Armazéns e Abastecimento', -20, 60, baseY, 6.8, 6.0, 3.8, this.roofClayMat);
    this.buildClosedHouse('estabulo-norte', 'Armazéns e Abastecimento', -47, 73, baseY, 7.2, 6.0, 3.6, this.timberMat, this.roofClayMat, false);

    // Supply Wagon near (-19, 70)
    const wagon = new THREE.Group();
    wagon.position.set(-19, baseY, 70);
    this.addBox(wagon, 2.8, 0.85, 1.6, 0, 0.72, 0, this.floorWoodMat);
    this.addBox(wagon, 2.2, 0.75, 1.3, 0, 1.3, 0, this.clothGoldMat);
    this.group.add(wagon);
    this.obstacles.push({ kind: 'box', id: 'city-wagon-nw', x: -19, z: 70, halfWidth: 1.5, halfDepth: 0.95 });
  }

  private buildSanctuaryAndCouncil(baseY: number): void {
    // Enterable Santuário Antigo at (0, 146) opening North (-Z)
    this.buildEnterableBuilding({
      id: 'santuario-antigo-cidade',
      district: 'Santuário Antigo',
      x: 0,
      z: 146,
      y: baseY,
      w: 11.0,
      d: 10.6,
      h: 5.2,
      doorSide: 'north',
      wallMat: this.stoneWallMat,
      roofMat: this.roofSlateMat,
      floorMat: this.darkStoneMat,
      propsFn: (interior) => {
        this.addBox(interior, 3.2, 1.05, 1.3, 0, 0.52, 2.8, this.stoneWallMat);
        this.addBox(interior, 0.45, 0.75, 0.45, -1.0, 1.35, 2.8, this.amberGlowMat, false);
        this.addBox(interior, 0.45, 0.75, 0.45, 1.0, 1.35, 2.8, this.amberGlowMat, false);
        this.addBox(interior, 1.4, 2.4, 0.4, 0, 2.2, 4.2, this.darkStoneMat);
        const sancLight = new THREE.PointLight(0xd9a85c, 2.8, 14, 1.6);
        sancLight.position.set(0, 2.6, 1.5);
        interior.add(sancLight);
      },
    });
    this.interactables.push({
      id: 'note-sanctuary-altar',
      kind: 'lore_note',
      label: '[E] Ler Litania do Altar Antigo',
      x: 0,
      z: 147,
      radius: 3.4,
      noteTitle: 'LITANIA DO REINO SEM DEUS',
      noteBody:
        '“Quando os deuses tombaram, apenas Vorgrath fincou suas raízes tão fundo quanto o ódio dos homens. A maior árvore da clareira nunca foi uma árvore comum.”',
    });

    // Enterable Salão do Conselho at (+26, 136) opening North (-Z)
    this.buildEnterableBuilding({
      id: 'salao-conselho',
      district: 'Área Administrativa',
      x: 26,
      z: 136,
      y: baseY,
      w: 11.0,
      d: 10.2,
      h: 4.8,
      doorSide: 'north',
      wallMat: this.stoneWallMat,
      roofMat: this.roofClayMat,
      propsFn: (interior) => {
        this.addBox(interior, 4.6, 0.82, 1.8, 0, 0.41, 0.5, this.floorWoodMat);
        this.addBox(interior, 1.2, 2.6, 0.35, -4.1, 1.3, 2.5, this.clothCrimsonMat);
        this.addBox(interior, 1.2, 2.6, 0.35, 4.1, 1.3, 2.5, this.clothCrimsonMat);
      },
    });
    this.interactables.push({
      id: 'note-council-charter',
      kind: 'lore_note',
      label: '[E] Ler Ata do Conselho de Cinzavale',
      x: 26,
      z: 136.5,
      radius: 3.4,
      noteTitle: 'ATA DE EMERGÊNCIA DO CONSELHO',
      noteBody:
        '“Ordena-se manter os guinchos da Ponte Levadiça operacionais dia e noite. Se as raízes voltarem a marchar do norte, o fosso será nossa última muralha.”',
    });

    // 3 Noble Villas around Administrative Quarter
    this.buildLShapedTownhouse('villa-nobre-1', 'Área Administrativa', 44, 134, baseY, 8.4, 7.6, 4.6, this.plasterWarmMat, this.roofSlateMat);
    this.buildGabledTimberHouse('villa-nobre-2', 'Área Administrativa', 44, 149, baseY, 7.8, 6.8, 4.4, this.plasterMat, this.roofClayMat);
    this.buildStoneCottageWithPorch('villa-nobre-3', 'Santuário Antigo', 13, 150, baseY, 6.8, 5.8, 4.1, this.roofSlateMat);
  }

  private buildResidentialNeighborhood(baseY: number): void {
    // 6 True Enterable Furnished Cottages distributed across residential blocks
    const enterableCottages: { id: string; x: number; z: number; door: DoorSide; note?: [string, string] }[] = [
      { id: 'casa-ent-1', x: -45, z: 120, door: 'east', note: ['DIÁRIO DE UMA MORADORA', '“À noite, quando o vento sopra do norte, o chão vibra antes mesmo do sino soar. Meu irmão seguiu o Caminho e jamais voltou.”'] },
      { id: 'casa-ent-2', x: -45, z: 144, door: 'east' },
      { id: 'casa-ent-3', x: -12, z: 76, door: 'south', note: ['CARTA NÃO ENVIADA', '“Se eu não retornar da clareira, deixe minha lâmina na Forja de Thorin. Não confie no silêncio da floresta.”'] },
      { id: 'casa-ent-4', x: 14, z: 128, door: 'west' },
      { id: 'casa-ent-5', x: 45, z: 120, door: 'west' },
      { id: 'casa-ent-6', x: -24, z: 150, door: 'north' },
    ];

    for (const c of enterableCottages) {
      this.buildEnterableBuilding({
        id: c.id,
        district: 'Bairro Residencial',
        x: c.x,
        z: c.z,
        y: baseY,
        w: 7.4,
        d: 7.0,
        h: 3.8,
        doorSide: c.door,
        wallMat: this.plasterWarmMat,
        roofMat: this.roofClayMat,
        propsFn: (interior) => {
          this.addBox(interior, 1.2, 0.5, 2.0, -2.0, 0.25, -1.5, this.timberMat);
          this.addBox(interior, 1.0, 0.16, 1.8, -2.0, 0.56, -1.5, this.clothBlueMat);
          this.addBox(interior, 1.3, 0.72, 0.9, 1.6, 0.36, 1.2, this.floorWoodMat);
          this.addBox(interior, 0.9, 1.4, 0.7, 2.1, 0.7, -2.0, this.darkStoneMat);
          this.addBox(interior, 0.4, 0.45, 0.4, 2.1, 0.32, -1.65, this.hearthEmberMat);
        },
      });
      if (c.note) {
        this.interactables.push({
          id: `note-${c.id}`,
          kind: 'lore_note',
          label: '[E] Ler Pergaminho da Casa',
          x: c.x,
          z: c.z,
          radius: 2.8,
          noteTitle: c.note[0],
          noteBody: c.note[1],
        });
      }
    }

    // 16 Additional Varied Houses & Guild Cottages across Cinzavale
    const outerHouses: [string, number, number, number, number, number, boolean][] = [
      ['casa-res-1', -45, 132, 6.2, 5.4, 3.6, true],
      ['casa-res-2', -36, 150, 6.0, 5.6, 3.7, false],
      ['casa-res-3', -48, 152, 6.4, 5.6, 3.8, true],
      ['casa-res-4', -14, 150, 6.2, 5.4, 3.6, false],
      ['casa-res-5', -13, 62, 5.8, 5.2, 3.5, true],
      ['casa-res-6', 13, 56, 6.2, 5.2, 3.6, false],
      ['casa-res-7', 13, 76, 6.0, 5.2, 3.6, true],
      ['casa-res-8', 26, 54, 5.8, 4.8, 3.5, false],
      ['casa-res-9', 43, 54, 6.4, 5.0, 3.7, true],
      ['casa-res-10', -36, 118, 5.8, 5.0, 3.5, false],
      ['casa-res-11', -26, 118, 5.8, 4.8, 3.4, true],
      ['casa-res-12', 14, 114, 6.0, 5.2, 3.6, false],
      ['casa-res-13', 28, 120, 6.0, 5.0, 3.5, true],
      ['casa-res-14', 44, 114, 5.6, 5.0, 3.5, false],
      ['casa-res-15', 34, 150, 6.2, 5.4, 3.8, true],
      ['casa-res-16', 14, 140, 5.8, 5.0, 3.5, false],
    ];

    for (let idx = 0; idx < outerHouses.length; idx++) {
      const [id, hx, hz, hw, hd, hh, clay] = outerHouses[idx];
      const wall = clay ? this.plasterWarmMat : this.plasterMat;
      const roof = clay ? this.roofClayMat : this.roofSlateMat;
      const variant = idx % 4;
      if (variant === 0) {
        this.buildGabledTimberHouse(id, 'Bairro Residencial', hx, hz, baseY, hw, hd, hh, wall, roof);
      } else if (variant === 1) {
        this.buildStoneCottageWithPorch(id, 'Bairro Residencial', hx, hz, baseY, hw, hd, hh, roof);
      } else if (variant === 2) {
        this.buildLShapedTownhouse(id, 'Bairro Residencial', hx, hz, baseY, hw + 0.5, hd + 0.4, hh, wall, roof);
      } else {
        this.buildClosedHouse(id, 'Bairro Residencial', hx, hz, baseY, hw, hd, hh, wall, roof);
      }
    }

    // 2 Stone Wells + Garden Trees
    for (const [wid, wx, wz] of [
      ['well-west', -24, 124] as const,
      ['well-east', 31, 128] as const,
    ]) {
      const wGroup = new THREE.Group();
      wGroup.position.set(wx, baseY, wz);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.9, 10), this.stoneWallMat);
      base.position.y = 0.45;
      this.addBox(wGroup, 0.16, 1.9, 0.16, -0.95, 1.25, 0, this.timberMat);
      this.addBox(wGroup, 0.16, 1.9, 0.16, 0.95, 1.25, 0, this.timberMat);
      this.addBox(wGroup, 2.3, 0.45, 1.3, 0, 2.25, 0, this.roofClayMat);
      wGroup.add(base);
      this.group.add(wGroup);
      this.obstacles.push({ kind: 'circle', id: wid, x: wx, z: wz, radius: 1.2 });
    }

    // Hidden Alley Supply Chest at (-50.5, 133.5) behind western cottages
    const chestX = -50.5;
    const chestZ = 133.5;
    const chestGroup = new THREE.Group();
    chestGroup.position.set(chestX, baseY, chestZ);
    this.addBox(chestGroup, 1.25, 0.65, 0.85, 0, 0.32, 0, this.timberMat);
    this.chestLidPivot.position.set(0, 0.65, -0.4);
    this.addBox(this.chestLidPivot, 1.28, 0.25, 0.88, 0, 0.12, 0.4, this.ironMat);
    chestGroup.add(this.chestLidPivot);
    this.group.add(chestGroup);
    this.obstacles.push({ kind: 'box', id: 'city-alley-chest', x: chestX, z: chestZ, halfWidth: 0.7, halfDepth: 0.5 });
    this.interactables.push({
      id: 'city-alley-chest',
      kind: 'city_chest',
      label: '[E] Abrir Baú Escondido do Beco',
      x: chestX,
      z: chestZ,
      radius: 2.8,
    });

    // Cypress & courtyard garden trees around plazas & grassy yards
    const treePositions: [number, number][] = [
      [-15, 86],
      [-15, 114],
      [15, 108],
      [-10, 136],
      [10, 136],
      [-39, 98],
      [36, 78],
      [-28, 86],
      [-14, 105],
      [14, 72],
      [-36, 76],
      [35, 119],
    ];
    for (let i = 0; i < treePositions.length; i++) {
      const [tx, tz] = treePositions[i];
      const tg = new THREE.Group();
      tg.position.set(tx, baseY, tz);
      const trunk = new THREE.Mesh(this.unitCylGeo, this.woodBarkMat);
      trunk.scale.set(0.28, 2.2, 0.28);
      trunk.position.y = 1.1;
      const crown = new THREE.Mesh(this.unitConeGeo, this.foliageMat);
      crown.scale.set(1.4, 3.8, 1.4);
      crown.position.y = 3.5;
      crown.castShadow = true;
      tg.add(trunk, crown);
      this.group.add(tg);
      this.obstacles.push({ kind: 'circle', id: `city-tree-${i}`, x: tx, z: tz, radius: 0.55 });
    }
  }

  private buildCityLanterns(baseY: number): void {
    const spots: [number, number][] = [
      [-4.8, 52],
      [4.8, 52],
      [-5.6, 86],
      [5.6, 86],
      [-5.6, 114],
      [5.6, 114],
      [-20, 96],
      [20, 96],
      [-15, 126],
      [20, 126],
      [18, 66],
      [-24, 66],
    ];
    for (let i = 0; i < spots.length; i++) {
      const [lx, lz] = spots[i];
      const post = new THREE.Group();
      post.position.set(lx, baseY, lz);
      this.addBox(post, 0.2, 3.2, 0.2, 0, 1.6, 0, this.ironMat);
      this.addBox(post, 0.55, 0.14, 0.14, 0.2, 3.1, 0, this.ironMat, false);
      this.addBox(post, 0.06, 0.16, 0.06, 0.38, 3.04, 0, this.ironMat, false);
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.28), this.amberGlowMat);
      bulb.position.set(0.38, 2.86, 0);
      post.add(bulb);
      if (i % 3 === 0) {
        const light = new THREE.PointLight(0xffa44c, 2.4, 17, 1.6);
        light.position.set(0.38, 2.85, 0);
        post.add(light);
        this.lanternLights.push(light);
      }
      this.group.add(post);
      this.obstacles.push({ kind: 'circle', id: `city-lantern-${i}`, x: lx, z: lz, radius: 0.28 });
    }
  }

  getDynamicDrawbridgeObstacle(drawbridgeLowered: boolean): WorldObstacle | null {
    return drawbridgeLowered ? null : this.drawbridgeBlocker;
  }

  triggerDummyHit(dummyId: string, hitFromX: number, hitFromZ: number): void {
    const d = this.trainingDummies.find((x) => x.id === dummyId);
    if (!d) return;
    const dx = d.x - hitFromX;
    const dz = d.z - hitFromZ;
    const len = Math.max(0.01, Math.hypot(dx, dz));
    d.hitTilt = 0.48;
    d.hitTimer = 0.72;
    d.pivot.rotation.y = Math.atan2(dx / len, dz / len);
  }

  openAlleyChestVisual(): void {
    this.chestLidPivot.rotation.x = -1.15;
  }

  update(dt: number, elapsedTime: number, drawbridgeLowered: boolean, eclipseIntensity: number): void {
    const targetBridgeAngle = drawbridgeLowered ? 0 : Math.PI * 0.44;
    this.drawbridgeAngle = dampNumber(this.drawbridgeAngle, targetBridgeAngle, 6.2, dt);
    this.drawbridgePivot.rotation.x = this.drawbridgeAngle;

    // Sync iron chains cleanly with bridge raise angle
    const liftRatio = clampNumber(this.drawbridgeAngle / (Math.PI * 0.44), 0, 1);
    const chainRotX = -0.68 + liftRatio * 0.55;
    const chainScaleY = 1 - liftRatio * 0.32;
    this.drawbridgeChainL.rotation.x = chainRotX;
    this.drawbridgeChainR.rotation.x = chainRotX;
    this.drawbridgeChainL.scale.y = chainScaleY;
    this.drawbridgeChainR.scale.y = chainScaleY;

    // Animate water moat ripples
    for (let i = 0; i < this.waterRipples.length; i++) {
      const r = this.waterRipples[i];
      r.position.x = ((-48 + i * 19 + elapsedTime * 1.45 + 70) % 140) - 70;
    }

    // Spring-back wobble on training dummies
    for (let i = 0; i < this.trainingDummies.length; i++) {
      const d = this.trainingDummies[i];
      if (d.hitTimer > 0) {
        d.hitTimer = Math.max(0, d.hitTimer - dt);
        const phase = (1 - d.hitTimer / 0.72) * Math.PI * 3.5;
        d.pivot.rotation.x = Math.sin(phase) * d.hitTilt * (d.hitTimer / 0.72);
      } else {
        d.pivot.rotation.x = dampNumber(d.pivot.rotation.x, 0, 10, dt);
      }
    }

    // Warm lanterns glow slightly stronger during Eclipse darkness
    const intensityBoost = 2.4 + eclipseIntensity * 1.6;
    for (let i = 0; i < this.lanternLights.length; i++) {
      this.lanternLights[i].intensity = intensityBoost + Math.sin(elapsedTime * 4.5 + i) * 0.22;
    }
  }
}
