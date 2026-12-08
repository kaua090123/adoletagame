import * as THREE from 'three';
import { GAME_CONFIG } from '../config';
import { createWorldBoxGeometry, type ProceduralTextureSet } from '../engine/TextureFactory';
import {
  BIOME_SHOWCASE_ANCHORS,
  type PostVictoryFrameState,
} from '../cutscene/PostVictoryCutscene';
import { clampNumber, lerpNumber } from '../math';

const SOUL_TRAIL_LENGTH = 16;
const BIOME_PARTICLE_COUNT = 90;

interface SoulVisualRig {
  group: THREE.Group;
  core: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  halo: THREE.Mesh;
  haloMat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  light: THREE.PointLight;
  trailPoints: THREE.Points;
  trailPositions: Float32Array;
  history: Array<{ x: number; y: number; z: number }>;
}

interface BiomeParticleRig {
  points: THREE.Points;
  positions: Float32Array;
  seeds: Float32Array;
  mode: 'rise' | 'snow' | 'spore' | 'abyss';
}

export class BiomeShowcaseVistas {
  readonly group = new THREE.Group();
  readonly soulsGroup = new THREE.Group();

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly soulRigs: SoulVisualRig[] = [];
  private readonly biomeParticles: BiomeParticleRig[] = [];

  // Biome-specific animated veiled elements (never full boss models)
  private readonly volcanicRoot = new THREE.Group();
  private readonly volcanicChains: THREE.Mesh[] = [];
  private volcanicMagmaMat!: THREE.MeshStandardMaterial;
  private volcanicEyeMat!: THREE.MeshBasicMaterial;
  private readonly volcanicSilhouette = new THREE.Group();

  private readonly frozenRoot = new THREE.Group();
  private frozenIceEyeMat!: THREE.MeshBasicMaterial;
  private frozenGateGlowMat!: THREE.MeshBasicMaterial;
  private readonly frozenSilhouette = new THREE.Group();

  private readonly swampRoot = new THREE.Group();
  private swampSporePoolMat!: THREE.MeshStandardMaterial;
  private readonly swampTendrils: THREE.Mesh[] = [];
  private readonly swampSilhouette = new THREE.Group();

  private readonly abyssRoot = new THREE.Group();
  private abyssVortexMat!: THREE.MeshBasicMaterial;
  private abyssEyeMat!: THREE.MeshBasicMaterial;
  private readonly abyssSilhouette = new THREE.Group();
  private abyssVortexRing!: THREE.Mesh;
  private readonly abyssOrbitShards: THREE.Mesh[] = [];

  private readonly silenceDustPoints: THREE.Points;
  private readonly silenceDustPositions: Float32Array;
  private readonly silenceDustMat: THREE.PointsMaterial;
  private readonly silenceDustSeeds: Float32Array;

  constructor(textures: ProceduralTextureSet) {
    this.group.name = 'BiomeShowcaseVistas';
    this.group.visible = false;
    this.soulsGroup.name = 'BossSoulOrbs';
    this.group.add(this.soulsGroup);

    this.buildSoulRigs(textures);
    this.buildVolcanicVista(textures);
    this.buildFrozenVista(textures);
    this.buildSwampVista(textures);
    this.buildAbyssVista(textures);

    // Silence after battle luminous wisps rising from Vorgrath's clearing body
    const wispCount = 54;
    this.silenceDustPositions = new Float32Array(wispCount * 3);
    this.silenceDustSeeds = new Float32Array(wispCount);
    for (let i = 0; i < wispCount; i++) {
      const a = (i / wispCount) * Math.PI * 2;
      const r = 1.2 + (i % 5) * 1.1;
      this.silenceDustPositions[i * 3] = GAME_CONFIG.boss.arenaX + Math.cos(a) * r;
      this.silenceDustPositions[i * 3 + 1] = 0.2 + (i % 7) * 0.65;
      this.silenceDustPositions[i * 3 + 2] = GAME_CONFIG.boss.arenaZ + Math.sin(a) * r;
      this.silenceDustSeeds[i] = i * 0.73;
    }
    const wispGeo = new THREE.BufferGeometry();
    wispGeo.setAttribute('position', new THREE.BufferAttribute(this.silenceDustPositions, 3));
    this.silenceDustMat = new THREE.PointsMaterial({
      size: 0.28,
      map: textures.particleSoft,
      color: 0xffe4a8,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.geometries.push(wispGeo);
    this.materials.push(this.silenceDustMat);
    this.silenceDustPoints = new THREE.Points(wispGeo, this.silenceDustMat);
    this.silenceDustPoints.frustumCulled = false;
    this.silenceDustPoints.visible = false;

    this.group.add(
      this.volcanicRoot,
      this.frozenRoot,
      this.swampRoot,
      this.abyssRoot,
      this.silenceDustPoints,
    );
  }

  private buildSoulRigs(textures: ProceduralTextureSet): void {
    const coreGeo = new THREE.IcosahedronGeometry(0.42, 1);
    const haloGeo = new THREE.SphereGeometry(0.95, 16, 12);
    const ringGeo = new THREE.TorusGeometry(0.76, 0.04, 8, 28);
    this.geometries.push(coreGeo, haloGeo, ringGeo);

    for (let i = 0; i < BIOME_SHOWCASE_ANCHORS.length; i++) {
      const anchor = BIOME_SHOWCASE_ANCHORS[i];
      const soulGroup = new THREE.Group();
      soulGroup.visible = false;

      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
      });
      const haloMat = new THREE.MeshBasicMaterial({
        color: anchor.soulColorHex,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ringMat = new THREE.MeshBasicMaterial({
        color: anchor.soulColorHex,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.materials.push(coreMat, haloMat, ringMat);

      const core = new THREE.Mesh(coreGeo, coreMat);
      const halo = new THREE.Mesh(haloGeo, haloMat);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      const light = new THREE.PointLight(anchor.soulColorHex, 3.2, 22, 1.5);
      soulGroup.add(core, halo, ring, light);
      this.soulsGroup.add(soulGroup);

      // Trail points in world space
      const trailPositions = new Float32Array(SOUL_TRAIL_LENGTH * 3);
      const trailGeo = new THREE.BufferGeometry();
      trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
      const trailMat = new THREE.PointsMaterial({
        size: 0.52,
        map: textures.particleSoft,
        color: anchor.soulColorHex,
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.geometries.push(trailGeo);
      this.materials.push(trailMat);
      const trailPoints = new THREE.Points(trailGeo, trailMat);
      trailPoints.frustumCulled = false;
      trailPoints.visible = false;
      this.soulsGroup.add(trailPoints);

      const history: Array<{ x: number; y: number; z: number }> = [];
      for (let h = 0; h < SOUL_TRAIL_LENGTH; h++) {
        history.push({ x: 0, y: 0, z: 0 });
      }

      this.soulRigs.push({
        group: soulGroup,
        core,
        coreMat,
        halo,
        haloMat,
        ring,
        ringMat,
        light,
        trailPoints,
        trailPositions,
        history,
      });
    }
  }

  private buildVolcanicVista(textures: ProceduralTextureSet): void {
    const a = BIOME_SHOWCASE_ANCHORS[0].position;
    this.volcanicRoot.position.set(a.x, a.y, a.z);

    const obsidianMat = new THREE.MeshStandardMaterial({
      color: 0x3b3136,
      map: textures.stoneAlbedo,
      bumpMap: textures.stoneBump,
      bumpScale: 0.08,
      roughness: 0.85,
      metalness: 0.22,
      flatShading: true,
    });
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x625a58,
      map: textures.pixelWorld?.rustIronAlbedo ?? null,
      bumpMap: textures.ironBump,
      bumpScale: 0.04,
      roughness: 0.42,
      metalness: 0.8,
    });
    this.volcanicMagmaMat = new THREE.MeshStandardMaterial({
      color: 0x3b0c04,
      emissive: 0xff5a18,
      emissiveIntensity: 1.6,
      roughness: 0.4,
    });
    this.volcanicEyeMat = new THREE.MeshBasicMaterial({
      color: 0xff6224,
      transparent: true,
      opacity: 0,
    });
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x050304,
      transparent: true,
      opacity: 0.88,
    });
    this.materials.push(obsidianMat, ironMat, this.volcanicMagmaMat, this.volcanicEyeMat, shadowMat);

    // Terrain plate & magma fissures
    const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    const baseGeo = new THREE.CylinderGeometry(24, 27, 1.2, 20);
    const cragGeo = new THREE.ConeGeometry(2.6, 8.5, 5);
    const fissureGeo = new THREE.PlaneGeometry(1.1, 14);
    const pillarGeo = createWorldBoxGeometry(unitBoxGeo, 2.4, 11.5, 2.4, obsidianMat, 2.8);
    const archGeo = createWorldBoxGeometry(unitBoxGeo, 10.8, 2.2, 2.6, obsidianMat, 2.8);
    const barGeo = new THREE.CylinderGeometry(0.14, 0.14, 9.2, 6);
    const chainGeo = new THREE.CylinderGeometry(0.09, 0.09, 6.2, 6);
    const silTorsoGeo = new THREE.CylinderGeometry(1.7, 2.3, 6.4, 7);
    const silHornGeo = new THREE.ConeGeometry(0.45, 2.4, 5);
    const eyeGeo = new THREE.SphereGeometry(0.22, 8, 6);
    this.geometries.push(
      unitBoxGeo,
      baseGeo,
      cragGeo,
      fissureGeo,
      pillarGeo,
      archGeo,
      barGeo,
      chainGeo,
      silTorsoGeo,
      silHornGeo,
      eyeGeo,
    );

    const floor = new THREE.Mesh(baseGeo, obsidianMat);
    floor.position.y = -0.6;
    this.volcanicRoot.add(floor);

    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(fissureGeo, this.volcanicMagmaMat);
      f.rotation.x = -Math.PI * 0.5;
      f.rotation.z = -0.5 + i * 0.36;
      f.position.set((i - 1.5) * 3.8, 0.03, 5.5);
      this.volcanicRoot.add(f);
    }

    for (let i = 0; i < 10; i++) {
      const angle = (i / 10) * Math.PI * 1.35 - Math.PI * 0.675;
      const dist = 14 + (i % 3) * 3.5;
      const crag = new THREE.Mesh(cragGeo, obsidianMat);
      crag.position.set(Math.sin(angle) * dist, 3.6, -Math.cos(angle) * dist * 0.65 - 2);
      crag.scale.set(1 + (i % 2) * 0.45, 0.8 + (i % 3) * 0.45, 1);
      crag.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.14;
      this.volcanicRoot.add(crag);
    }

    // Massive obsidian gate with heavy iron bars
    const pL = new THREE.Mesh(pillarGeo, obsidianMat);
    pL.scale.set(2.4, 11.5, 2.4);
    pL.position.set(-4.3, 5.7, -2);
    const pR = new THREE.Mesh(pillarGeo, obsidianMat);
    pR.scale.set(2.4, 11.5, 2.4);
    pR.position.set(4.3, 5.7, -2);
    const lintel = new THREE.Mesh(archGeo, obsidianMat);
    lintel.scale.set(10.8, 2.2, 2.6);
    lintel.position.set(0, 11.4, -2);
    this.volcanicRoot.add(pL, pR, lintel);

    for (let b = -3; b <= 3; b++) {
      const bar = new THREE.Mesh(barGeo, ironMat);
      bar.position.set(b * 0.92, 4.6, -1.7);
      this.volcanicRoot.add(bar);
    }

    for (let c = 0; c < 4; c++) {
      const chain = new THREE.Mesh(chainGeo, ironMat);
      chain.position.set((c - 1.5) * 2.2, 5.2, -1.1);
      chain.rotation.z = (c % 2 === 0 ? 1 : -1) * 0.34;
      this.volcanicRoot.add(chain);
      this.volcanicChains.push(chain);
    }

    // Veiled colossal silhouette behind gate bars & smoke
    this.volcanicSilhouette.position.set(0, 4.1, -5.2);
    const silBody = new THREE.Mesh(silTorsoGeo, shadowMat);
    const silHornL = new THREE.Mesh(silHornGeo, shadowMat);
    silHornL.position.set(-1.1, 3.8, 0);
    silHornL.rotation.z = 0.42;
    const silHornR = new THREE.Mesh(silHornGeo, shadowMat);
    silHornR.position.set(1.1, 3.8, 0);
    silHornR.rotation.z = -0.42;
    const eyeL = new THREE.Mesh(eyeGeo, this.volcanicEyeMat);
    eyeL.position.set(-0.55, 2.3, 1.55);
    const eyeR = new THREE.Mesh(eyeGeo, this.volcanicEyeMat);
    eyeR.position.set(0.55, 2.3, 1.55);
    this.volcanicSilhouette.add(silBody, silHornL, silHornR, eyeL, eyeR);
    this.volcanicRoot.add(this.volcanicSilhouette);

    const vLight = new THREE.PointLight(0xff5e24, 3.5, 42, 1.4);
    vLight.position.set(0, 4.5, 3);
    this.volcanicRoot.add(vLight);

    this.addBiomeParticles(this.volcanicRoot, textures, 0xff7838, 'rise');
  }

  private buildFrozenVista(textures: ProceduralTextureSet): void {
    const a = BIOME_SHOWCASE_ANCHORS[1].position;
    this.frozenRoot.position.set(a.x, a.y, a.z);

    const frostStoneMat = new THREE.MeshStandardMaterial({
      color: 0x6b84a3,
      map: textures.stoneAlbedo,
      bumpMap: textures.stoneBump,
      bumpScale: 0.05,
      roughness: 0.62,
      metalness: 0.18,
      flatShading: true,
    });
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0x7fd4f5,
      emissive: 0x1a5373,
      emissiveIntensity: 0.45,
      roughness: 0.18,
      metalness: 0.25,
      transparent: true,
      opacity: 0.86,
      flatShading: true,
    });
    this.frozenGateGlowMat = new THREE.MeshBasicMaterial({
      color: 0x74eaff,
      transparent: true,
      opacity: 0.28,
    });
    this.frozenIceEyeMat = new THREE.MeshBasicMaterial({
      color: 0xaef6ff,
      transparent: true,
      opacity: 0,
    });
    const mistVeilMat = new THREE.MeshBasicMaterial({
      color: 0x62809b,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    const silMat = new THREE.MeshBasicMaterial({
      color: 0x070d16,
      transparent: true,
      opacity: 0.72,
    });
    this.materials.push(
      frostStoneMat,
      iceMat,
      this.frozenGateGlowMat,
      this.frozenIceEyeMat,
      mistVeilMat,
      silMat,
    );

    const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    const floorGeo = new THREE.CylinderGeometry(24, 27, 1.2, 20);
    const spireGeo = new THREE.ConeGeometry(1.8, 12.5, 5);
    const archPillarGeo = createWorldBoxGeometry(unitBoxGeo, 2.2, 12.2, 2.2, frostStoneMat, 2.8);
    const archTopGeo = new THREE.ConeGeometry(5.6, 4.4, 4);
    const veilGeo = new THREE.PlaneGeometry(16, 10);
    const silBodyGeo = new THREE.ConeGeometry(2.6, 8.8, 6);
    const eyeGeo = new THREE.SphereGeometry(0.2, 8, 6);
    this.geometries.push(
      unitBoxGeo,
      floorGeo,
      spireGeo,
      archPillarGeo,
      archTopGeo,
      veilGeo,
      silBodyGeo,
      eyeGeo,
    );

    const floor = new THREE.Mesh(floorGeo, frostStoneMat);
    floor.position.y = -0.6;
    this.frozenRoot.add(floor);

    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 1.4 - Math.PI * 0.7;
      const r = 11.5 + (i % 3) * 3.8;
      const spire = new THREE.Mesh(spireGeo, iceMat);
      spire.position.set(Math.sin(ang) * r, 5.4, -Math.cos(ang) * r * 0.65 - 1);
      spire.scale.set(0.8 + (i % 2) * 0.45, 0.75 + (i % 3) * 0.35, 0.8);
      spire.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.16;
      this.frozenRoot.add(spire);
    }

    const pL = new THREE.Mesh(archPillarGeo, frostStoneMat);
    pL.scale.set(2.2, 12.2, 2.2);
    pL.position.set(-4.1, 6.0, -2);
    const pR = new THREE.Mesh(archPillarGeo, frostStoneMat);
    pR.scale.set(2.2, 12.2, 2.2);
    pR.position.set(4.1, 6.0, -2);
    const crest = new THREE.Mesh(archTopGeo, iceMat);
    crest.position.set(0, 13.4, -2);
    crest.rotation.y = Math.PI * 0.25;
    this.frozenRoot.add(pL, pR, crest);

    const frostGateAura = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 9.6), this.frozenGateGlowMat);
    this.geometries.push(frostGateAura.geometry);
    frostGateAura.position.set(0, 5.0, -2.1);
    this.frozenRoot.add(frostGateAura);

    // Blizzard veil obscuring most of the towering frost figure
    const veil = new THREE.Mesh(veilGeo, mistVeilMat);
    veil.position.set(0, 5.2, -3.2);
    this.frozenRoot.add(veil);

    this.frozenSilhouette.position.set(0, 4.4, -5.6);
    const silCloak = new THREE.Mesh(silBodyGeo, silMat);
    const eyeL = new THREE.Mesh(eyeGeo, this.frozenIceEyeMat);
    eyeL.position.set(-0.48, 2.1, 1.1);
    const eyeR = new THREE.Mesh(eyeGeo, this.frozenIceEyeMat);
    eyeR.position.set(0.48, 2.1, 1.1);
    this.frozenSilhouette.add(silCloak, eyeL, eyeR);
    this.frozenRoot.add(this.frozenSilhouette);

    const fLight = new THREE.PointLight(0x69dcff, 3.2, 42, 1.4);
    fLight.position.set(0, 7, 4);
    this.frozenRoot.add(fLight);

    this.addBiomeParticles(this.frozenRoot, textures, 0xd8f4ff, 'snow');
  }

  private buildSwampVista(textures: ProceduralTextureSet): void {
    const a = BIOME_SHOWCASE_ANCHORS[2].position;
    this.swampRoot.position.set(a.x, a.y, a.z);

    const mudMat = new THREE.MeshStandardMaterial({
      color: 0x161d14,
      bumpMap: textures.earthBump,
      bumpScale: 0.08,
      roughness: 0.9,
      metalness: 0.05,
    });
    const deadMangroveMat = new THREE.MeshStandardMaterial({
      color: 0x22261a,
      bumpMap: textures.barkBump,
      bumpScale: 0.1,
      roughness: 0.95,
    });
    this.swampSporePoolMat = new THREE.MeshStandardMaterial({
      color: 0x1c3d18,
      emissive: 0x4ca832,
      emissiveIntensity: 0.9,
      roughness: 0.2,
      metalness: 0.15,
    });
    const silMat = new THREE.MeshBasicMaterial({
      color: 0x050805,
      transparent: true,
      opacity: 0.85,
    });
    this.materials.push(mudMat, deadMangroveMat, this.swampSporePoolMat, silMat);

    const floorGeo = new THREE.CylinderGeometry(24, 26, 1.2, 20);
    const poolGeo = new THREE.CircleGeometry(7.2, 18);
    const pillarGeo = new THREE.BoxGeometry(2.1, 9.5, 2.1);
    const lintelGeo = new THREE.BoxGeometry(9.6, 1.9, 2.3);
    const mangroveGeo = new THREE.CylinderGeometry(0.32, 0.78, 9.2, 6);
    const tendrilGeo = new THREE.ConeGeometry(0.42, 5.4, 6);
    const silGeo = new THREE.CylinderGeometry(1.4, 2.1, 5.8, 7);
    this.geometries.push(
      floorGeo,
      poolGeo,
      pillarGeo,
      lintelGeo,
      mangroveGeo,
      tendrilGeo,
      silGeo,
    );

    const floor = new THREE.Mesh(floorGeo, mudMat);
    floor.position.y = -0.6;
    this.swampRoot.add(floor);

    const mirePool = new THREE.Mesh(poolGeo, this.swampSporePoolMat);
    mirePool.rotation.x = -Math.PI * 0.5;
    mirePool.position.set(0, 0.04, 3.2);
    this.swampRoot.add(mirePool);

    // Sunken tilted temple gate
    const pL = new THREE.Mesh(pillarGeo, deadMangroveMat);
    pL.position.set(-3.7, 4.1, -2);
    pL.rotation.z = 0.08;
    const pR = new THREE.Mesh(pillarGeo, deadMangroveMat);
    pR.position.set(3.7, 3.8, -2);
    pR.rotation.z = -0.09;
    const top = new THREE.Mesh(lintelGeo, deadMangroveMat);
    top.position.set(0, 8.6, -2);
    top.rotation.z = -0.04;
    this.swampRoot.add(pL, pR, top);

    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 1.4 - Math.PI * 0.7;
      const dist = 10.5 + (i % 3) * 3.4;
      const tree = new THREE.Mesh(mangroveGeo, deadMangroveMat);
      tree.position.set(Math.sin(ang) * dist, 4.1, -Math.cos(ang) * dist * 0.6);
      tree.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.22;
      tree.rotation.x = 0.14;
      this.swampRoot.add(tree);
    }

    // Coiled root-tendrils + shrouded figure shifting behind murky gate
    for (let t = 0; t < 4; t++) {
      const tendril = new THREE.Mesh(tendrilGeo, deadMangroveMat);
      tendril.position.set((t - 1.5) * 1.9, 1.4, -0.4 - (t % 2) * 1.6);
      tendril.rotation.z = (t % 2 === 0 ? 1 : -1) * 0.25;
      this.swampRoot.add(tendril);
      this.swampTendrils.push(tendril);
    }

    this.swampSilhouette.position.set(0, 2.8, -5.2);
    const silBody = new THREE.Mesh(silGeo, silMat);
    this.swampSilhouette.add(silBody);
    this.swampRoot.add(this.swampSilhouette);

    const sLight = new THREE.PointLight(0x7be05a, 2.8, 38, 1.5);
    sLight.position.set(0, 4.2, 4);
    this.swampRoot.add(sLight);

    this.addBiomeParticles(this.swampRoot, textures, 0x8ef56c, 'spore');
  }

  private buildAbyssVista(textures: ProceduralTextureSet): void {
    const a = BIOME_SHOWCASE_ANCHORS[3].position;
    this.abyssRoot.position.set(a.x, a.y, a.z);

    const abyssStoneMat = new THREE.MeshStandardMaterial({
      color: 0x352f47,
      map: textures.stoneAlbedo,
      bumpMap: textures.stoneBump,
      bumpScale: 0.06,
      roughness: 0.8,
      metalness: 0.25,
      flatShading: true,
    });
    this.abyssVortexMat = new THREE.MeshBasicMaterial({
      color: 0xb66eff,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.abyssEyeMat = new THREE.MeshBasicMaterial({
      color: 0xf4c87a,
      transparent: true,
      opacity: 0,
    });
    const silMat = new THREE.MeshBasicMaterial({
      color: 0x030205,
      transparent: true,
      opacity: 0.94,
    });
    this.materials.push(abyssStoneMat, this.abyssVortexMat, this.abyssEyeMat, silMat);

    const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    const floorGeo = new THREE.CylinderGeometry(20, 12, 1.6, 16);
    const monolithGeo = createWorldBoxGeometry(unitBoxGeo, 1.9, 15.5, 1.9, abyssStoneMat, 2.8);
    const gateArchGeo = new THREE.TorusGeometry(5.6, 0.85, 8, 28, Math.PI);
    const vortexGeo = new THREE.TorusGeometry(3.8, 0.16, 8, 32);
    const silColossusGeo = new THREE.CylinderGeometry(2.1, 3.0, 10.5, 8);
    const crownHornGeo = new THREE.ConeGeometry(0.45, 3.2, 5);
    const eyeGeo = new THREE.BoxGeometry(0.65, 0.14, 0.18);
    this.geometries.push(
      unitBoxGeo,
      floorGeo,
      monolithGeo,
      gateArchGeo,
      vortexGeo,
      silColossusGeo,
      crownHornGeo,
      eyeGeo,
    );

    const floor = new THREE.Mesh(floorGeo, abyssStoneMat);
    floor.position.y = -0.8;
    this.abyssRoot.add(floor);

    for (let i = 0; i < 6; i++) {
      const side = i < 3 ? -1 : 1;
      const idx = i % 3;
      const mono = new THREE.Mesh(monolithGeo, abyssStoneMat);
      mono.scale.set(1.9, 15.5, 1.9);
      mono.position.set(side * (7.5 + idx * 3.8), 6.8, -idx * 3.5 + 2.5);
      mono.rotation.z = side * -0.09;
      this.abyssRoot.add(mono);
    }

    const gateL = new THREE.Mesh(monolithGeo, abyssStoneMat);
    gateL.scale.set(1.9, 15.5, 1.9);
    gateL.position.set(-5.6, 6.2, -3.0);
    const gateR = new THREE.Mesh(monolithGeo, abyssStoneMat);
    gateR.scale.set(1.9, 15.5, 1.9);
    gateR.position.set(5.6, 6.2, -3.0);
    const gateArc = new THREE.Mesh(gateArchGeo, abyssStoneMat);
    gateArc.position.set(0, 10.2, -3.0);
    this.abyssRoot.add(gateL, gateR, gateArc);

    this.abyssVortexRing = new THREE.Mesh(vortexGeo, this.abyssVortexMat);
    this.abyssVortexRing.position.set(0, 6.4, -3.1);
    this.abyssRoot.add(this.abyssVortexRing);

    // Towering veiled silhouette revealed ONLY briefly during the climax flash
    this.abyssSilhouette.position.set(0, 5.4, -6.2);
    const silColossus = new THREE.Mesh(silColossusGeo, silMat);
    const hornL = new THREE.Mesh(crownHornGeo, silMat);
    hornL.position.set(-1.35, 5.8, 0);
    hornL.rotation.z = 0.25;
    const hornR = new THREE.Mesh(crownHornGeo, silMat);
    hornR.position.set(1.35, 5.8, 0);
    hornR.rotation.z = -0.25;
    const eyeL = new THREE.Mesh(eyeGeo, this.abyssEyeMat);
    eyeL.position.set(-0.68, 3.6, 1.9);
    const eyeR = new THREE.Mesh(eyeGeo, this.abyssEyeMat);
    eyeR.position.set(0.68, 3.6, 1.9);
    this.abyssSilhouette.add(silColossus, hornL, hornR, eyeL, eyeR);
    this.abyssRoot.add(this.abyssSilhouette);

    const aLight = new THREE.PointLight(0xb266ff, 3.6, 48, 1.3);
    aLight.position.set(0, 7.5, 2.5);
    this.abyssRoot.add(aLight);

    const shardGeo = new THREE.OctahedronGeometry(0.46, 0);
    this.geometries.push(shardGeo);
    for (let s = 0; s < 5; s++) {
      const shard = new THREE.Mesh(shardGeo, abyssStoneMat);
      shard.position.set(Math.cos(s * 1.25) * 4.8, 6.4 + Math.sin(s * 1.7) * 1.4, -3.1);
      this.abyssRoot.add(shard);
      this.abyssOrbitShards.push(shard);
    }

    this.addBiomeParticles(this.abyssRoot, textures, 0xd49eff, 'abyss');
  }

  private addBiomeParticles(
    parent: THREE.Group,
    textures: ProceduralTextureSet,
    colorHex: number,
    mode: BiomeParticleRig['mode'],
  ): void {
    const positions = new Float32Array(BIOME_PARTICLE_COUNT * 3);
    const seeds = new Float32Array(BIOME_PARTICLE_COUNT);
    for (let i = 0; i < BIOME_PARTICLE_COUNT; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 28;
      positions[i * 3 + 1] = Math.random() * 14;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 22;
      seeds[i] = Math.random() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      size: mode === 'snow' ? 0.24 : 0.28,
      map: textures.particleSoft,
      color: colorHex,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.geometries.push(geo);
    this.materials.push(mat);

    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    parent.add(points);
    this.biomeParticles.push({ points, positions, seeds, mode });
  }

  sync(frame: PostVictoryFrameState, elapsedTime: number, dt: number): void {
    const shouldShow = frame.isPlaying && !frame.isEndingScreen && frame.blackoutOpacity < 0.98;
    this.group.visible = shouldShow;
    if (!shouldShow) return;

    // 1. Update 4 luminous Boss Soul orbs + trails
    for (let i = 0; i < this.soulRigs.length; i++) {
      const rig = this.soulRigs[i];
      const soul = frame.souls[i];
      if (!soul || !soul.visible) {
        rig.group.visible = false;
        rig.trailPoints.visible = false;
        rig.light.intensity = 0;
        continue;
      }

      if (!rig.group.visible) {
        // Seed trail history to initial position so there are no long lines from (0,0,0)
        for (let h = 0; h < SOUL_TRAIL_LENGTH; h++) {
          rig.history[h].x = soul.position.x;
          rig.history[h].y = soul.position.y;
          rig.history[h].z = soul.position.z;
        }
      }

      rig.group.visible = true;
      rig.trailPoints.visible = true;
      rig.group.position.set(soul.position.x, soul.position.y, soul.position.z);
      rig.group.scale.setScalar(soul.scale);
      rig.core.rotation.y = elapsedTime * 2.4 + i;
      rig.ring.rotation.x = elapsedTime * 1.9 + i * 0.7;
      rig.ring.rotation.y = elapsedTime * 1.5;
      rig.halo.scale.setScalar(1 + Math.sin(elapsedTime * 7 + i) * 0.14);
      rig.light.intensity = 3.2 * soul.intensity;

      // Shift trail positions back in-place
      for (let h = SOUL_TRAIL_LENGTH - 1; h > 0; h--) {
        rig.history[h].x = rig.history[h - 1].x;
        rig.history[h].y = rig.history[h - 1].y;
        rig.history[h].z = rig.history[h - 1].z;
      }
      rig.history[0].x = soul.position.x;
      rig.history[0].y = soul.position.y;
      rig.history[0].z = soul.position.z;

      for (let h = 0; h < SOUL_TRAIL_LENGTH; h++) {
        rig.trailPositions[h * 3] = rig.history[h].x;
        rig.trailPositions[h * 3 + 1] = rig.history[h].y;
        rig.trailPositions[h * 3 + 2] = rig.history[h].z;
      }
      (rig.trailPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    // 2. Toggle biome visibility so only relevant vistas render
    const activeBiome = frame.biomeAtmosphere.biomeId;
    this.volcanicRoot.visible = activeBiome === 'volcanic';
    this.frozenRoot.visible = activeBiome === 'frozen';
    this.swampRoot.visible = activeBiome === 'swamp';
    this.abyssRoot.visible = activeBiome === 'abyss';

    const pulse = frame.biomeAtmosphere.reactionPulse;

    if (this.volcanicRoot.visible) {
      this.volcanicMagmaMat.emissiveIntensity = 1.4 + pulse * 2.6;
      this.volcanicEyeMat.opacity = clampNumber((pulse - 0.2) * 1.25, 0, 0.95);
      for (let c = 0; c < this.volcanicChains.length; c++) {
        const rattle = Math.sin(elapsedTime * 34 + c * 1.7) * 0.14 * pulse;
        this.volcanicChains[c].rotation.z = (c % 2 === 0 ? 1 : -1) * 0.34 + rattle;
      }
      this.volcanicSilhouette.position.y = 4.1 + Math.sin(elapsedTime * 1.8) * 0.18 * pulse;
    }

    if (this.frozenRoot.visible) {
      this.frozenGateGlowMat.opacity = 0.25 + pulse * 0.45;
      this.frozenIceEyeMat.opacity = clampNumber((pulse - 0.25) * 1.35, 0, 0.92);
      this.frozenSilhouette.position.y = 4.4 + pulse * 0.45;
    }

    if (this.swampRoot.visible) {
      this.swampSporePoolMat.emissiveIntensity = 0.8 + pulse * 2.0;
      for (let t = 0; t < this.swampTendrils.length; t++) {
        this.swampTendrils[t].position.y = 1.1 + pulse * 1.8 + Math.sin(elapsedTime * 3 + t) * 0.25;
        this.swampTendrils[t].rotation.x = Math.sin(elapsedTime * 2.4 + t) * 0.2 * pulse;
      }
      this.swampSilhouette.position.y = 2.4 + pulse * 1.2;
    }

    if (this.abyssRoot.visible) {
      const flash = frame.biomeAtmosphere.abyssClimaxFlash;
      this.abyssVortexRing.rotation.z = elapsedTime * (1.2 + pulse * 3.5);
      this.abyssVortexMat.opacity = 0.4 + pulse * 0.42 + flash * 0.4;
      // Veiled entity is only briefly glimpsed during the final climax flash!
      this.abyssEyeMat.opacity = clampNumber(flash * 1.15, 0, 0.95);
      this.abyssSilhouette.position.y = lerpNumber(4.4, 5.8, flash);
      this.abyssSilhouette.scale.setScalar(1 + flash * 0.08);
      for (let s = 0; s < this.abyssOrbitShards.length; s++) {
        const ang = elapsedTime * (0.9 + pulse * 1.4) + s * ((Math.PI * 2) / this.abyssOrbitShards.length);
        const sh = this.abyssOrbitShards[s];
        sh.position.set(Math.cos(ang) * 4.9, 6.4 + Math.sin(ang) * 2.1, -3.0);
        sh.rotation.y = elapsedTime * 1.8 + s;
      }
    }

    // 2b. Rising moonlight wisps from Vorgrath's body during post-battle silence & crack awakening
    const silenceAlpha = frame.silenceWispIntensity;
    this.silenceDustPoints.visible = silenceAlpha > 0.02;
    if (this.silenceDustPoints.visible) {
      this.silenceDustMat.opacity = clampNumber(silenceAlpha * 0.85, 0, 0.9);
      const count = this.silenceDustSeeds.length;
      for (let i = 0; i < count; i++) {
        const idx = i * 3;
        const seed = this.silenceDustSeeds[i];
        this.silenceDustPositions[idx] += Math.sin(elapsedTime * 1.3 + seed) * dt * 0.4;
        this.silenceDustPositions[idx + 1] += dt * (0.65 + (i % 4) * 0.22);
        if (this.silenceDustPositions[idx + 1] > 6.5) {
          this.silenceDustPositions[idx + 1] = 0.25;
        }
      }
      (this.silenceDustPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    // 3. Animate elemental biome particle systems in-place
    for (let b = 0; b < this.biomeParticles.length; b++) {
      const bp = this.biomeParticles[b];
      if (!bp.points.parent?.visible) continue;
      for (let i = 0; i < BIOME_PARTICLE_COUNT; i++) {
        const idx = i * 3;
        const seed = bp.seeds[i];
        if (bp.mode === 'snow') {
          bp.positions[idx] += Math.sin(elapsedTime * 1.5 + seed) * dt * 2.4;
          bp.positions[idx + 1] -= dt * (2.6 + (i % 4) * 0.5);
          if (bp.positions[idx + 1] < 0) bp.positions[idx + 1] = 14;
        } else {
          bp.positions[idx] += Math.sin(elapsedTime * 1.1 + seed) * dt * 0.7;
          bp.positions[idx + 1] += dt * (1.2 + (i % 5) * 0.35 + pulse * 1.4);
          if (bp.positions[idx + 1] > 14.5) bp.positions[idx + 1] = 0.3;
        }
      }
      (bp.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
