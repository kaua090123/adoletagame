import * as THREE from 'three';
import { GAME_CONFIG, type WorldObstacle } from '../config';
import { forgottenPathCenterX, pointHitsObstacle, terrainHeightAt } from '../math';
import { createWorldBoxGeometry, type ProceduralTextureSet } from '../engine/TextureFactory';
import {
  getFlameSpriteTexture,
  getWorldPropSpriteTexture,
  orientBillboardY,
  syncSpriteShadowMaterial,
} from '../engine/PixelSpriteFactory';
import { CinzavaleCityBuilder } from './CinzavaleCityBuilder';
import { CinzavaleNpcSystem } from './CinzavaleNpcSystem';
import { ForgottenPathAndClearing } from './ForgottenPathAndClearing';

interface TorchInstance {
  light: THREE.PointLight;
  flameMesh: THREE.Mesh;
  baseIntensity: number;
  phase: number;
}

interface ForestTreeInstance {
  kind: 'forest' | 'dead';
  index: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
  tiltX: number;
  tiltZ: number;
  scale: number;
  phase: number;
}

interface BarricadeTree {
  group: THREE.Group;
  startX: number;
  startY: number;
  startZ: number;
  endX: number;
  endY: number;
  endZ: number;
  startRotY: number;
  endRotX: number;
  endRotY: number;
  endRotZ: number;
  delay: number;
}

const ASH_PARTICLE_COUNT = 220;

export class DarkFantasyWorld {
  readonly group = new THREE.Group();
  readonly obstacles: WorldObstacle[] = [];
  readonly barricadeObstacles: WorldObstacle[] = [];
  private secretWallObstacle: WorldObstacle | null = null;
  private secretCryptOpened = false;
  private secretCryptOpenAnim = 0;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly torches: TorchInstance[] = [];
  private readonly forestTrees: ForestTreeInstance[] = [];
  private readonly barricadeTrees: BarricadeTree[] = [];
  private barricadesActive = false;

  private forestTrunkInstanced: THREE.InstancedMesh | null = null;
  private forestLimbAInstanced: THREE.InstancedMesh | null = null;
  private forestLimbBInstanced: THREE.InstancedMesh | null = null;
  private forestCanopyAInstanced: THREE.InstancedMesh | null = null;
  private forestCanopyBInstanced: THREE.InstancedMesh | null = null;
  private forestVineInstanced: THREE.InstancedMesh | null = null;
  private deadTrunkInstanced: THREE.InstancedMesh | null = null;
  private deadBranchAInstanced: THREE.InstancedMesh | null = null;
  private deadBranchBInstanced: THREE.InstancedMesh | null = null;
  private shrubInstanced: THREE.InstancedMesh | null = null;

  private readonly _treeObj = new THREE.Object3D();
  private readonly _partMatrix = new THREE.Matrix4();
  private readonly _limbBOffset = new THREE.Matrix4().compose(
    new THREE.Vector3(0, 0.6, 0),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 2.2, 0)),
    new THREE.Vector3(0.85, 0.85, 0.85),
  );
  private readonly _canopyAOffset = new THREE.Matrix4().compose(
    new THREE.Vector3(0.3, 7.6, 0.1),
    new THREE.Quaternion(),
    new THREE.Vector3(1.35, 0.72, 1.25),
  );
  private readonly _canopyBOffset = new THREE.Matrix4().compose(
    new THREE.Vector3(-1.1, 6.5, -0.6),
    new THREE.Quaternion(),
    new THREE.Vector3(0.95, 0.58, 0.9),
  );

  private ashPoints!: THREE.Points;
  private ashPositions!: Float32Array;
  private ashSeeds!: Float32Array;
  private skyMat: THREE.ShaderMaterial | null = null;
  private eclipseHaloMesh!: THREE.Mesh;
  private sanctumVorgrathSigilMat: THREE.MeshStandardMaterial | null = null;
  private sanctumCoreMat: THREE.MeshStandardMaterial | null = null;
  private sanctumGateSealMat: THREE.MeshBasicMaterial | null = null;
  private sanctumVorgrathCrestRing: THREE.Mesh | null = null;
  private pantheonVeilAura2: THREE.Mesh | null = null;
  private pantheonVeilAura3: THREE.Mesh | null = null;

  // Post-victory & City hub animated elements
  private purifiedSaplingGroup: THREE.Group | null = null;
  private horizonFissureGroup: THREE.Group | null = null;
  private horizonFissureMat: THREE.MeshBasicMaterial | null = null;
  private secretDoorMeshGroup: THREE.Group | null = null;
  private secretDoorBaseY = 0;

  readonly cityBuilder: CinzavaleCityBuilder;
  readonly cityNpcs: CinzavaleNpcSystem;
  readonly forgottenPath: ForgottenPathAndClearing;
  private cityBellManualTimer = 0;

  private readonly camoTrees: Array<{
    group: THREE.Group;
    baseY: number;
    phase: number;
    tiltDirX: number;
    tiltDirZ: number;
  }> = [];
  private readonly mistPlanes: Array<{
    mesh: THREE.Mesh;
    baseX: number;
    baseZ: number;
    phase: number;
  }> = [];
  private groundCrackGroup: THREE.Group | null = null;
  private groundCrackMat: THREE.MeshStandardMaterial | null = null;
  private currentCrackIntensity = 0;

  private brazierFlameMat: THREE.MeshBasicMaterial | null = null;
  private brazierFlameFrame: 0 | 1 = 0;
  private readonly propBillboards: THREE.Mesh[] = [];
  private readonly animatedPropSprites: Array<{
    mesh: THREE.Mesh;
    kind: 'grass' | 'raven';
    offset: number;
  }> = [];
  private grassPropMat0: THREE.MeshStandardMaterial | null = null;
  private grassPropMat1: THREE.MeshStandardMaterial | null = null;
  private ravenPropMat0: THREE.MeshStandardMaterial | null = null;
  private ravenPropMat1: THREE.MeshStandardMaterial | null = null;
  private lastPropAnimFrame = -1;

  constructor(textures: ProceduralTextureSet) {
    this.group.name = 'DarkFantasyWorld';

    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.stoneAlbedo,
      bumpMap: textures.stoneBump,
      bumpScale: 0.04,
      roughness: 0.86,
      metalness: 0.08,
      flatShading: true,
    });

    const darkSlateMat = new THREE.MeshStandardMaterial({
      color: 0x7b8294,
      map: textures.stoneAlbedo,
      bumpMap: textures.stoneBump,
      bumpScale: 0.03,
      roughness: 0.78,
      metalness: 0.14,
      flatShading: true,
    });

    const ironMat = new THREE.MeshStandardMaterial({
      color: textures.pixelWorld ? 0xa38e82 : 0x24262b,
      map: textures.pixelWorld?.rustIronAlbedo ?? null,
      bumpMap: textures.ironBump,
      bumpScale: 0.03,
      roughness: 0.56,
      metalness: 0.62,
      flatShading: true,
    });

    const deadWoodMat = new THREE.MeshStandardMaterial({
      color: 0x6b5a50,
      map: textures.barkAlbedo,
      bumpMap: textures.earthBump,
      bumpScale: 0.03,
      roughness: 0.94,
      metalness: 0.02,
      flatShading: true,
    });

    const emberMat = new THREE.MeshStandardMaterial({
      color: 0xff9e44,
      emissive: 0xff6a1a,
      emissiveIntensity: 2.4,
      roughness: 0.3,
      metalness: 0.0,
    });

    const eclipseRingMat = new THREE.MeshStandardMaterial({
      color: 0xd9a86c,
      emissive: 0xc27834,
      emissiveIntensity: 1.5,
      roughness: 0.3,
      metalness: 0.5,
    });

    const forestBarkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.barkAlbedo,
      bumpMap: textures.barkBump,
      bumpScale: 0.06,
      roughness: 0.92,
      metalness: 0.03,
      flatShading: true,
    });

    const foliageTex = textures.pixelWorld?.foliageAlbedo ?? null;
    const mossCanopyMat = new THREE.MeshStandardMaterial({
      color: foliageTex ? 0xc8d9bd : 0x20241d,
      map: foliageTex,
      roughness: 0.95,
      metalness: 0.02,
      flatShading: true,
    });

    this.materials.push(stoneMat, darkSlateMat, ironMat, deadWoodMat, emberMat, eclipseRingMat, forestBarkMat, mossCanopyMat);

    this.buildSkyDome();
    this.buildTerrain(textures);

    this.cityBuilder = new CinzavaleCityBuilder(forestBarkMat, textures);
    this.cityNpcs = new CinzavaleNpcSystem();
    this.forgottenPath = new ForgottenPathAndClearing(forestBarkMat, textures);
    this.group.add(this.cityBuilder.group, this.cityNpcs.group, this.forgottenPath.group);
    this.obstacles.push(...this.cityBuilder.obstacles, ...this.forgottenPath.obstacles);

    // Gatehouse exterior braziers framing the drawbridge threshold without obstructing passage
    this.addBrazier(-3.8, 44.8, ironMat, emberMat, true, 0.4);
    this.addBrazier(3.8, 44.8, ironMat, emberMat, true, 2.2);

    this.buildHiddenCryptStructure(stoneMat, darkSlateMat, ironMat);
    this.buildForestClearing(textures, forestBarkMat, mossCanopyMat);
    this.buildClearingCamouflageAndAtmosphere(textures, forestBarkMat, mossCanopyMat, deadWoodMat);
    this.buildBarricadeTrees(forestBarkMat, mossCanopyMat);
    this.buildSanctumLandmark(stoneMat, darkSlateMat, ironMat, emberMat, eclipseRingMat, forestBarkMat);
    this.buildPantheonRidgeMonoliths(stoneMat, darkSlateMat);
    this.buildHorizonFissure();
    this.buildDeadTrees(deadWoodMat);
    this.buildPerimeterRocks(darkSlateMat);
    this.buildWorldPropBillboards();
    this.buildAshParticles(textures);
  }

  getActiveObstacles(drawbridgeLowered = true): readonly WorldObstacle[] {
    const extras: WorldObstacle[] = [];
    if (this.barricadesActive) {
      extras.push(...this.barricadeObstacles);
    }
    if (!this.secretCryptOpened && this.secretWallObstacle) {
      extras.push(this.secretWallObstacle);
    }
    const bridgeObs = this.cityBuilder.getDynamicDrawbridgeObstacle(drawbridgeLowered);
    if (bridgeObs) {
      extras.push(bridgeObs);
    }
    if (extras.length === 0) return this.obstacles;
    return [...this.obstacles, ...extras];
  }

  setSecretCryptOpened(opened: boolean): void {
    this.secretCryptOpened = opened;
  }

  isSecretCryptOpened(): boolean {
    return this.secretCryptOpened;
  }

  ringCityBell(duration = 4.2): void {
    this.cityBellManualTimer = Math.max(this.cityBellManualTimer, duration);
  }

  getBarricadeImpactPoints(): ReadonlyArray<{ x: number; y: number; z: number }> {
    return this.barricadeTrees.map((bt) => ({
      x: bt.endX,
      y: bt.endY + 0.35,
      z: bt.endZ,
    }));
  }

  private buildSkyDome(): void {
    const skyGeo = new THREE.SphereGeometry(440, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(GAME_CONFIG.atmosphere.skyTopHex) },
        uHorizonColor: { value: new THREE.Color(GAME_CONFIG.atmosphere.skyHorizonHex) },
        uSunDir: { value: new THREE.Vector3(0.0, 0.36, -0.93).normalize() },
        uEclipseAmount: { value: 0.0 },
        uHorizonFissure: { value: 0.0 },
        uTime: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform float uEclipseAmount;
        uniform float uHorizonFissure;
        uniform float uTime;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        void main() {
          vec3 rawDir = normalize(vWorldDir);
          // Quantize spherical UV onto a crisp pixel-art grid
          float az = atan(rawDir.z, rawDir.x); // -PI..PI
          float el = asin(clamp(rawDir.y, -1.0, 1.0)); // -PI/2..PI/2
          vec2 gridRes = vec2(192.0, 96.0);
          vec2 uv = vec2((az / 6.2831853) + 0.5, (el / 3.1415926) + 0.5);
          vec2 pxCell = floor(uv * gridRes);
          vec2 qUv = (pxCell + 0.5) / gridRes;
          float qAz = (qUv.x - 0.5) * 6.2831853;
          float qEl = (qUv.y - 0.5) * 3.1415926;
          vec3 dir = normalize(vec3(cos(qEl) * cos(qAz), sin(qEl), cos(qEl) * sin(qAz)));

          // 2x2 Bayer dither matrix
          vec2 bCell = mod(pxCell, 2.0);
          float bayer = (bCell.x < 0.5 && bCell.y < 0.5) ? 0.125
                      : (bCell.x > 0.5 && bCell.y > 0.5) ? 0.375
                      : (bCell.x > 0.5) ? 0.625 : 0.875;

          float h = clamp(dir.y * 1.45 + 0.08, 0.0, 1.0);
          float bandVal = pow(h, 0.68) * 6.0;
          float qBand = clamp((floor(bandVal) + step(bayer, fract(bandVal))) / 6.0, 0.0, 1.0);

          vec3 top = mix(uTopColor, vec3(0.025, 0.015, 0.045), uEclipseAmount * 0.72);
          vec3 horiz = mix(uHorizonColor, vec3(0.18, 0.06, 0.09), uEclipseAmount * 0.65);
          vec3 sky = mix(horiz, top, qBand);

          // Pixel-art drifting dark clouds in the mid sky band
          float cloudDrift = floor(uTime * 0.45);
          vec2 cCoord = vec2(pxCell.x + cloudDrift, pxCell.y);
          float n1 = hash21(floor(cCoord * vec2(0.16, 0.35)));
          float n2 = hash21(floor(cCoord * vec2(0.32, 0.7)));
          float cloudMask = step(0.58, n1 * 0.65 + n2 * 0.35) * smoothstep(0.04, 0.14, dir.y) * smoothstep(0.52, 0.22, dir.y);
          vec3 cloudCol = mix(vec3(0.11, 0.13, 0.19), vec3(0.07, 0.04, 0.08), uEclipseAmount);
          sky = mix(sky, cloudCol, cloudMask * 0.52);

          // Sparse twinkling pixel stars above horizon
          float starSeed = hash21(pxCell);
          if (dir.y > 0.16 && starSeed > 0.991) {
            float twinkle = 0.5 + 0.5 * step(0.45, fract(starSeed * 19.7 + floor(uTime * 1.5) * 0.37));
            sky += vec3(0.75, 0.82, 0.98) * twinkle * 0.55;
          }

          // Pixel-art Eclipsed Sun & stepped ember corona
          float sunDot = dot(dir, uSunDir);
          float coronaInner = step(0.9925 - uEclipseAmount * 0.003, sunDot);
          float coronaMid = step(0.9875 - uEclipseAmount * 0.005, sunDot);
          float coronaOuter = step(0.981 - uEclipseAmount * 0.007, sunDot) * step(bayer, 0.55);
          float blackCore = step(0.9964 - uEclipseAmount * 0.0018, sunDot);

          vec3 coronaColor = mix(vec3(0.88, 0.52, 0.22), vec3(0.98, 0.28, 0.16), uEclipseAmount);
          sky += coronaColor * (coronaInner * 0.75 + coronaMid * 0.38 + coronaOuter * 0.2);
          sky = mix(sky, vec3(0.012, 0.01, 0.022), blackCore);

          // Post-victory horizon fissure glow over the far north ridge
          if (uHorizonFissure > 0.01) {
            float northColumn = step(0.35, exp(-abs(dir.x) * 24.0) * smoothstep(-0.08, 0.38, dir.y) * smoothstep(-0.3, -0.85, dir.z) + bayer * 0.18);
            sky += vec3(0.95, 0.66, 0.28) * northColumn * uHorizonFissure * 0.48;
          }

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });

    this.skyMat = skyMat;
    this.geometries.push(skyGeo);
    this.materials.push(skyMat);
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    skyDome.name = 'EclipseSkyDome';
    this.group.add(skyDome);
  }

  private buildTerrain(textures: ProceduralTextureSet): void {
    const size = 510;
    const segs = 150;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const posAttr = geo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);
    const cEarth = new THREE.Color(0x7d966c);
    const cRoad = new THREE.Color(0x807668);
    const cRidge = new THREE.Color(0x475049);
    const tmp = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      const y = terrainHeightAt(x, z);
      posAttr.setY(i, y);

      const roadDist = Math.abs(x - forgottenPathCenterX(z));
      const onRoad = z < 44 && z > -182 ? Math.max(0, 1 - roadDist / 5.0) : 0;
      const ridgeBlend = Math.min(1, Math.max(0, (y - 2.0) / 5.5));

      tmp.copy(cEarth).lerp(cRoad, onRoad * 0.72).lerp(cRidge, ridgeBlend * 0.7);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.earthAlbedo,
      bumpMap: textures.earthBump,
      bumpScale: 0.08,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.04,
      flatShading: true,
    });

    this.geometries.push(geo);
    this.materials.push(terrainMat);

    const terrain = new THREE.Mesh(geo, terrainMat);
    terrain.name = 'AshenTerrain';
    terrain.receiveShadow = true;
    this.group.add(terrain);
  }



  private addBrazier(
    x: number,
    z: number,
    ironMat: THREE.Material,
    _emberMat: THREE.Material,
    withLight: boolean,
    phase: number,
  ): void {
    const y = terrainHeightAt(x, z);
    const brazierGroup = new THREE.Group();
    brazierGroup.position.set(x, y, z);

    if (!this.brazierFlameMat) {
      this.brazierFlameMat = new THREE.MeshBasicMaterial({
        map: getFlameSpriteTexture('amber', 0),
        transparent: true,
        alphaTest: 0.35,
        side: THREE.DoubleSide,
      });
      this.materials.push(this.brazierFlameMat);
    }

    const baseGeo = new THREE.CylinderGeometry(0.28, 0.42, 0.35, 8);
    const stemGeo = new THREE.CylinderGeometry(0.11, 0.16, 0.72, 8);
    const bowlGeo = new THREE.CylinderGeometry(0.46, 0.2, 0.34, 10);
    const flameGeo = new THREE.PlaneGeometry(0.95, 0.95);
    this.geometries.push(baseGeo, stemGeo, bowlGeo, flameGeo);

    const base = new THREE.Mesh(baseGeo, ironMat);
    base.position.y = 0.175;
    base.castShadow = true;

    const stem = new THREE.Mesh(stemGeo, ironMat);
    stem.position.y = 0.68;
    stem.castShadow = true;

    const bowl = new THREE.Mesh(bowlGeo, ironMat);
    bowl.position.y = 1.15;
    bowl.castShadow = true;

    const flame = new THREE.Mesh(flameGeo, this.brazierFlameMat);
    flame.position.y = 1.56;

    brazierGroup.add(base, stem, bowl, flame);

    if (withLight) {
      const light = new THREE.PointLight(0xff8c3a, 7.5, 15, 1.7);
      light.position.set(0, 1.72, 0);
      brazierGroup.add(light);
      this.torches.push({
        light,
        flameMesh: flame,
        baseIntensity: 7.5,
        phase,
      });
    }

    this.group.add(brazierGroup);
    this.obstacles.push({
      kind: 'circle',
      id: `brazier-${x.toFixed(1)}-${z.toFixed(1)}`,
      x,
      z,
      radius: 0.56,
    });
  }

  /**
   * Builds the East Ruin Crypt enclosure & movable sealed stone door at (19.0, -124.0).
   * The door has a real WorldObstacle collider until the 2-brazier environmental puzzle opens it.
   */
  private buildHiddenCryptStructure(
    stoneMat: THREE.Material,
    darkSlateMat: THREE.Material,
    ironMat: THREE.Material,
  ): void {
    // Crypt enclosure walls framing a reachable chamber around (22.0, -124.0)
    this.createRuinWallSegment(22.0, -127.0, 0, 5.4, 3.0, 0.9, stoneMat, darkSlateMat, 'crypt-north-wall');
    this.createRuinWallSegment(24.6, -124.0, Math.PI * 0.5, 6.2, 3.0, 0.9, stoneMat, darkSlateMat, 'crypt-east-wall');

    const doorX = 19.0;
    const doorZ = -124.0;
    const doorY = terrainHeightAt(doorX, doorZ);
    this.secretDoorBaseY = doorY;

    const slabGeo = new THREE.BoxGeometry(0.95, 3.1, 2.8);
    const frameGeo = new THREE.BoxGeometry(1.15, 3.4, 0.65);
    const sealBandGeo = new THREE.BoxGeometry(1.02, 0.18, 2.4);
    this.geometries.push(slabGeo, frameGeo, sealBandGeo);

    const runeBandMat = new THREE.MeshStandardMaterial({
      color: 0xd99b42,
      emissive: 0xb85a1c,
      emissiveIntensity: 1.25,
      roughness: 0.35,
    });
    this.materials.push(runeBandMat);

    const frameL = new THREE.Mesh(frameGeo, darkSlateMat);
    frameL.position.set(doorX, doorY + 1.65, doorZ - 1.55);
    frameL.castShadow = true;
    const frameR = new THREE.Mesh(frameGeo, darkSlateMat);
    frameR.position.set(doorX, doorY + 1.65, doorZ + 1.55);
    frameR.castShadow = true;
    this.group.add(frameL, frameR);

    this.obstacles.push(
      { kind: 'circle', id: 'crypt-frame-l', x: doorX, z: doorZ - 1.55, radius: 0.62 },
      { kind: 'circle', id: 'crypt-frame-r', x: doorX, z: doorZ + 1.55, radius: 0.62 },
    );

    const doorGroup = new THREE.Group();
    doorGroup.position.set(doorX, doorY, doorZ);
    const slab = new THREE.Mesh(slabGeo, stoneMat);
    slab.position.y = 1.52;
    slab.castShadow = true;
    slab.receiveShadow = true;
    const sealBand = new THREE.Mesh(sealBandGeo, runeBandMat);
    sealBand.position.y = 1.6;
    const ironBar = new THREE.Mesh(sealBandGeo, ironMat);
    ironBar.position.y = 0.9;
    doorGroup.add(slab, sealBand, ironBar);
    this.group.add(doorGroup);
    this.secretDoorMeshGroup = doorGroup;

    this.secretWallObstacle = {
      kind: 'box',
      id: 'secret-hidden-wall',
      x: doorX,
      z: doorZ,
      halfWidth: 0.72,
      halfDepth: 1.48,
    };
  }

  private createRuinWallSegment(
    x: number,
    z: number,
    rotY: number,
    width: number,
    height: number,
    depth: number,
    stoneMat: THREE.Material,
    darkSlateMat: THREE.Material,
    id: string,
  ): void {
    const y = terrainHeightAt(x, z);
    const wallGroup = new THREE.Group();
    wallGroup.position.set(x, y, z);
    wallGroup.rotation.y = rotY;

    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const mainGeo = createWorldBoxGeometry(unitBox, width, height, depth, stoneMat, 2.6);
    const footingGeo = createWorldBoxGeometry(unitBox, width + 0.25, 0.38, depth + 0.3, darkSlateMat, 2.6);
    const buttressGeo = createWorldBoxGeometry(unitBox, 0.58, height * 0.82, depth + 0.48, darkSlateMat, 2.6);
    this.geometries.push(unitBox, mainGeo, footingGeo, buttressGeo);

    const footing = new THREE.Mesh(footingGeo, darkSlateMat);
    footing.scale.set(width + 0.25, 0.38, depth + 0.3);
    footing.position.y = 0.16;
    footing.receiveShadow = true;

    const main = new THREE.Mesh(mainGeo, stoneMat);
    main.scale.set(width, height, depth);
    main.position.y = height * 0.5 + 0.15;
    main.castShadow = true;
    main.receiveShadow = true;

    const buttressL = new THREE.Mesh(buttressGeo, darkSlateMat);
    buttressL.scale.set(0.58, height * 0.82, depth + 0.48);
    buttressL.position.set(-width * 0.34, height * 0.41, 0);
    buttressL.castShadow = true;

    const buttressR = new THREE.Mesh(buttressGeo, darkSlateMat);
    buttressR.scale.set(0.58, height * 0.82, depth + 0.48);
    buttressR.position.set(width * 0.34, height * 0.41, 0);
    buttressR.castShadow = true;

    wallGroup.add(footing, main, buttressL, buttressR);
    this.group.add(wallGroup);

    // Axis-aligned bounding footprint approximation for solid collision
    const absCos = Math.abs(Math.cos(rotY));
    const absSin = Math.abs(Math.sin(rotY));
    this.obstacles.push({
      kind: 'box',
      id,
      x,
      z,
      halfWidth: (width * absCos + depth * absSin) * 0.5,
      halfDepth: (width * absSin + depth * absCos) * 0.5,
    });
  }



  /**
   * Builds the monumental end-of-map gothic sanctuary ("Santuário dos Sem-Deus") at (0, -54):
   * - Stepped broken staircase, fallen fluted columns, two shattered guardian statues
   * - Encroaching twisted roots piercing stone masonry & battle scars
   * - Sealed Abyssal Gate with rune barrier blocking unfinished outer regions
   * - 3 Pantheon Crest Steles (Vorgrath + 2 undefined Pantheon entity reliefs)
   */
  private buildSanctumLandmark(
    stoneMat: THREE.Material,
    darkSlateMat: THREE.Material,
    ironMat: THREE.Material,
    emberMat: THREE.Material,
    eclipseRingMat: THREE.Material,
    forestBarkMat: THREE.Material,
  ): void {
    const lx = GAME_CONFIG.landmark.x;
    const lz = GAME_CONFIG.landmark.z;
    const baseY = terrainHeightAt(lx, lz);

    const sanctum = new THREE.Group();
    sanctum.name = 'SanctuaryOfTheGodless';
    sanctum.position.set(lx, baseY, lz);

    // 1. Monumental Stepped Stone Platform + Southern Approach Staircase
    const sanctumUnitBox = new THREE.BoxGeometry(1, 1, 1);
    const step1Geo = createWorldBoxGeometry(sanctumUnitBox, 14.5, 0.48, 11.2, darkSlateMat, 2.6);
    const step2Geo = createWorldBoxGeometry(sanctumUnitBox, 11.8, 0.48, 8.6, stoneMat, 2.6);
    const stairGeo = createWorldBoxGeometry(sanctumUnitBox, 7.2, 0.24, 1.35, stoneMat, 2.6);
    this.geometries.push(sanctumUnitBox, step1Geo, step2Geo, stairGeo);

    const step1 = new THREE.Mesh(step1Geo, darkSlateMat);
    step1.scale.set(14.5, 0.48, 11.2);
    step1.position.y = 0.2;
    step1.receiveShadow = true;

    const step2 = new THREE.Mesh(step2Geo, stoneMat);
    step2.scale.set(11.8, 0.48, 8.6);
    step2.position.y = 0.62;
    step2.receiveShadow = true;
    sanctum.add(step1, step2);

    for (let st = 0; st < 4; st++) {
      const stair = new THREE.Mesh(stairGeo, st % 2 === 0 ? stoneMat : darkSlateMat);
      stair.scale.set(7.2, 0.24, 1.35);
      stair.position.set((st === 2 ? -0.18 : 0), 0.1 + st * 0.17, 6.8 - st * 0.92);
      stair.rotation.z = st === 1 ? -0.015 : st === 3 ? 0.012 : 0;
      stair.castShadow = true;
      stair.receiveShadow = true;
      sanctum.add(stair);
    }

    // 2. Twin Towering Gothic Buttress Spires + Broken Approach Columns
    const towerGeo = createWorldBoxGeometry(sanctumUnitBox, 2.2, 10.2, 2.2, stoneMat, 2.6);
    const spireRoofGeo = new THREE.ConeGeometry(1.65, 4.8, 4);
    const columnGeo = new THREE.CylinderGeometry(0.42, 0.48, 4.4, 10);
    const drumGeo = new THREE.CylinderGeometry(0.44, 0.45, 1.3, 10);
    this.geometries.push(towerGeo, spireRoofGeo, columnGeo, drumGeo);

    for (const side of [-1, 1]) {
      const tx = side * 4.15;
      const tower = new THREE.Mesh(towerGeo, stoneMat);
      tower.scale.set(2.2, 10.2, 2.2);
      tower.position.set(tx, 5.6, 0.2);
      tower.castShadow = true;
      tower.receiveShadow = true;

      const spire = new THREE.Mesh(spireRoofGeo, darkSlateMat);
      spire.position.set(tx, 12.9, 0.2);
      spire.rotation.y = Math.PI / 4;
      spire.castShadow = true;

      // Cracked approach columns + fallen stone drums on stairs
      const col = new THREE.Mesh(columnGeo, stoneMat);
      col.position.set(side * 4.7, 2.6, 5.4);
      col.rotation.z = side * 0.04;
      col.castShadow = true;
      col.receiveShadow = true;

      const fallenDrum = new THREE.Mesh(drumGeo, darkSlateMat);
      fallenDrum.position.set(side * 3.1, 0.42, 7.6);
      fallenDrum.rotation.set(Math.PI * 0.48, side * 0.65, 0.18);
      fallenDrum.castShadow = true;

      sanctum.add(tower, spire, col, fallenDrum);
      this.obstacles.push({
        kind: 'box',
        id: `sanctum-tower-${side > 0 ? 'r' : 'l'}`,
        x: lx + tx,
        z: lz + 0.2,
        halfWidth: 1.2,
        halfDepth: 1.2,
      });
      this.obstacles.push({
        kind: 'circle',
        id: `sanctum-col-${side > 0 ? 'r' : 'l'}`,
        x: lx + side * 4.7,
        z: lz + 5.4,
        radius: 0.72,
      });
    }

    // 3. Two Shattered Guardian Statues flanking the Sanctum Terrace
    const plinthGeo = createWorldBoxGeometry(sanctumUnitBox, 1.45, 0.9, 1.45, darkSlateMat, 2.4);
    const statueTorsoGeo = new THREE.CylinderGeometry(0.44, 0.56, 1.75, 7);
    const shieldGeo = new THREE.BoxGeometry(0.76, 1.18, 0.18);
    this.geometries.push(plinthGeo, statueTorsoGeo, shieldGeo);

    for (const side of [-1, 1]) {
      const sx = side * 6.45;
      const sz = 3.85;
      const plinth = new THREE.Mesh(plinthGeo, darkSlateMat);
      plinth.scale.set(1.45, 0.9, 1.45);
      plinth.position.set(sx, 0.52, sz);
      plinth.castShadow = true;
      plinth.receiveShadow = true;

      const torso = new THREE.Mesh(statueTorsoGeo, stoneMat);
      torso.position.set(sx, 1.75, sz);
      torso.rotation.set(0.14, -side * 0.45, side * 0.22);
      torso.castShadow = true;

      const brokenShield = new THREE.Mesh(shieldGeo, darkSlateMat);
      brokenShield.position.set(sx - side * 0.35, 1.5, sz + 0.4);
      brokenShield.rotation.set(-0.2, -side * 0.4, side * 0.3);
      brokenShield.castShadow = true;

      sanctum.add(plinth, torso, brokenShield);
      this.obstacles.push({
        kind: 'circle',
        id: `sanctum-statue-${side > 0 ? 'r' : 'l'}`,
        x: lx + sx,
        z: lz + sz,
        radius: 0.95,
      });
    }

    // 4. Back Apse Archway + Sealed Abyssal Gate + Battle-Scarred Gable
    const apsePillarGeo = createWorldBoxGeometry(sanctumUnitBox, 1.45, 7.6, 1.45, darkSlateMat, 2.6);
    const lintelGeo = createWorldBoxGeometry(sanctumUnitBox, 6.8, 1.3, 1.55, stoneMat, 2.6);
    const gableGeo = new THREE.ConeGeometry(4.1, 4.9, 4);
    const gateSealGeo = new THREE.PlaneGeometry(4.5, 5.9);
    const ironBarGeo = new THREE.CylinderGeometry(0.06, 0.06, 5.9, 6);
    this.geometries.push(apsePillarGeo, lintelGeo, gableGeo, gateSealGeo, ironBarGeo);

    for (const side of [-1, 1]) {
      const ap = new THREE.Mesh(apsePillarGeo, darkSlateMat);
      ap.scale.set(1.45, 7.6, 1.45);
      ap.position.set(side * 2.65, 4.35, -2.55);
      ap.castShadow = true;
      ap.receiveShadow = true;
      sanctum.add(ap);
    }

    const lintel = new THREE.Mesh(lintelGeo, stoneMat);
    lintel.scale.set(6.8, 1.3, 1.55);
    lintel.position.set(0, 8.2, -2.55);
    lintel.castShadow = true;

    const gable = new THREE.Mesh(gableGeo, stoneMat);
    gable.position.set(0, 10.6, -2.55);
    gable.rotation.y = Math.PI / 4;
    gable.castShadow = true;
    sanctum.add(lintel, gable);

    this.sanctumGateSealMat = new THREE.MeshBasicMaterial({
      color: 0x6b2016,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.materials.push(this.sanctumGateSealMat);

    const gateBarrier = new THREE.Mesh(gateSealGeo, this.sanctumGateSealMat);
    gateBarrier.position.set(0, 3.85, -2.55);
    sanctum.add(gateBarrier);

    for (let b = -2; b <= 2; b++) {
      const bar = new THREE.Mesh(ironBarGeo, ironMat);
      bar.position.set(b * 0.85, 3.85, -2.42);
      bar.castShadow = true;
      sanctum.add(bar);
    }

    this.obstacles.push({
      kind: 'box',
      id: 'sanctum-sealed-gate',
      x: lx,
      z: lz - 2.55,
      halfWidth: 3.5,
      halfDepth: 0.9,
    });

    // 5. Encroaching Twisted Dead Roots piercing the Sanctuary masonry
    for (let r = 0; r < 5; r++) {
      const side = r % 2 === 0 ? -1 : 1;
      const rCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * (4.8 + r * 0.6), 0.1, -3.4 + r * 1.4),
        new THREE.Vector3(side * (3.6 + (r % 2) * 0.5), 1.8 + r * 0.35, -1.6 + r * 0.8),
        new THREE.Vector3(side * 2.4, 3.4 + r * 0.4, -2.3),
      ]);
      const rGeo = new THREE.TubeGeometry(rCurve, 10, 0.18 - r * 0.015, 6, false);
      this.geometries.push(rGeo);
      const rMesh = new THREE.Mesh(rGeo, forestBarkMat);
      rMesh.castShadow = true;
      sanctum.add(rMesh);
    }

    // 6. Central Pantheon Altar & Three Crest Steles (Vorgrath + 2 Undefined Thrones)
    const haloGeo = new THREE.TorusGeometry(1.72, 0.14, 12, 36);
    const innerRingGeo = new THREE.TorusGeometry(1.16, 0.06, 8, 28);
    const altarBaseGeo = new THREE.CylinderGeometry(1.0, 1.32, 1.15, 8);
    const altarCoreGeo = new THREE.OctahedronGeometry(0.4, 0);
    const steleGeo = new THREE.BoxGeometry(1.15, 2.55, 0.46);
    const sigilDiscGeo = new THREE.TorusGeometry(0.32, 0.06, 8, 20);
    this.geometries.push(haloGeo, innerRingGeo, altarBaseGeo, altarCoreGeo, steleGeo, sigilDiscGeo);

    this.eclipseHaloMesh = new THREE.Mesh(haloGeo, eclipseRingMat);
    this.eclipseHaloMesh.position.set(0, 6.9, -1.1);

    const innerRing = new THREE.Mesh(innerRingGeo, ironMat);
    innerRing.position.set(0, 6.9, -1.1);

    this.sanctumCoreMat = (emberMat as THREE.MeshStandardMaterial).clone();
    this.materials.push(this.sanctumCoreMat);

    const altarBase = new THREE.Mesh(altarBaseGeo, darkSlateMat);
    altarBase.position.set(0, 1.42, 0.55);
    altarBase.castShadow = true;

    const altarCore = new THREE.Mesh(altarCoreGeo, this.sanctumCoreMat);
    altarCore.position.set(0, 2.38, 0.55);

    sanctum.add(this.eclipseHaloMesh, innerRing, altarBase, altarCore);

    this.sanctumVorgrathSigilMat = new THREE.MeshStandardMaterial({
      color: 0x3b2a26,
      emissive: 0x8f2214,
      emissiveIntensity: 0.45,
      roughness: 0.35,
      metalness: 0.5,
    });
    const dormantCrestMat = new THREE.MeshStandardMaterial({
      color: 0x2a2d36,
      emissive: 0x202530,
      emissiveIntensity: 0.15,
      roughness: 0.72,
      metalness: 0.25,
    });
    this.materials.push(this.sanctumVorgrathSigilMat, dormantCrestMat);

    const stelePositions: Array<[number, number, number, boolean]> = [
      [-2.15, -0.75, 0.28, true],  // Vorgrath Crest Stele
      [0.0, -1.25, 0, false],      // Undefined Pantheon Entity II
      [2.15, -0.75, -0.28, false], // Undefined Pantheon Entity III
    ];
    for (const [sx, sz, rotY, isVorgrath] of stelePositions) {
      const stele = new THREE.Mesh(steleGeo, darkSlateMat);
      stele.position.set(sx, 2.05, sz);
      stele.rotation.y = rotY;
      stele.castShadow = true;

      const sigilRing = new THREE.Mesh(
        sigilDiscGeo,
        isVorgrath ? this.sanctumVorgrathSigilMat : dormantCrestMat,
      );
      sigilRing.position.set(sx, 2.48, sz + 0.25);
      sigilRing.rotation.y = rotY;
      if (isVorgrath) {
        this.sanctumVorgrathCrestRing = sigilRing;
      }
      sanctum.add(stele, sigilRing);
    }

    this.obstacles.push({
      kind: 'circle',
      id: 'sanctum-altar',
      x: lx,
      z: lz + 0.55,
      radius: 1.35,
    });

    this.group.add(sanctum);
  }

  /**
   * Builds a distant golden-amber vertical fissure in the northern sky beyond the Sanctum
   * that tears open once Vorgrath falls.
   */
  private buildHorizonFissure(): void {
    const g = new THREE.Group();
    const x = 0;
    const z = -212;
    const y = terrainHeightAt(x, z);
    g.position.set(x, y, z);

    this.horizonFissureMat = new THREE.MeshBasicMaterial({
      color: 0xffb85c,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const fissureGeo = new THREE.PlaneGeometry(3.2, 42);
    const haloGeo = new THREE.RingGeometry(1.8, 3.6, 24);
    this.geometries.push(fissureGeo, haloGeo);
    this.materials.push(this.horizonFissureMat);

    const beamA = new THREE.Mesh(fissureGeo, this.horizonFissureMat);
    beamA.position.y = 21;
    const beamB = new THREE.Mesh(fissureGeo, this.horizonFissureMat);
    beamB.position.y = 21;
    beamB.rotation.y = Math.PI * 0.35;
    const halo = new THREE.Mesh(haloGeo, this.horizonFissureMat);
    halo.position.y = 14;
    g.add(beamA, beamB, halo);
    g.visible = false;
    this.horizonFissureGroup = g;
    this.group.add(g);
  }

  /**
   * Builds two distant veiled Pantheon monolith thrones perched on the northern ridge beyond
   * the Sanctum (used strictly as unawakened, undefined Pantheon slots during the post-victory vision).
   */
  private buildPantheonRidgeMonoliths(stoneMat: THREE.Material, darkSlateMat: THREE.Material): void {
    const throneBaseGeo = new THREE.BoxGeometry(3.8, 2.2, 3.4);
    const monolithTorsoGeo = new THREE.CylinderGeometry(1.15, 1.65, 5.4, 7);
    const hoodGeo = new THREE.ConeGeometry(1.45, 2.6, 6);
    const auraGeo = new THREE.RingGeometry(2.1, 2.55, 28);
    this.geometries.push(throneBaseGeo, monolithTorsoGeo, hoodGeo, auraGeo);

    const veilAuraMat = new THREE.MeshBasicMaterial({
      color: 0x4b5c78,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.materials.push(veilAuraMat);

    const placements: Array<{ x: number; z: number; rotY: number; slot: 2 | 3 }> = [
      { x: -12.5, z: -198.0, rotY: 0.34, slot: 2 },
      { x: 12.5, z: -198.0, rotY: -0.34, slot: 3 },
    ];

    for (const pl of placements) {
      const y = terrainHeightAt(pl.x, pl.z);
      const g = new THREE.Group();
      g.name = `PantheonVeiledMonolith${pl.slot}`;
      g.position.set(pl.x, y, pl.z);
      g.rotation.y = pl.rotY;

      const plinth = new THREE.Mesh(throneBaseGeo, darkSlateMat);
      plinth.position.y = 1.05;
      plinth.castShadow = true;

      const body = new THREE.Mesh(monolithTorsoGeo, stoneMat);
      body.position.y = 4.65;
      body.castShadow = true;

      const cowl = new THREE.Mesh(hoodGeo, darkSlateMat);
      cowl.position.set(0, 8.2, 0.25);
      cowl.rotation.x = 0.22;
      cowl.castShadow = true;

      const aura = new THREE.Mesh(auraGeo, veilAuraMat);
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = 2.22;

      if (pl.slot === 2) {
        this.pantheonVeilAura2 = aura;
      } else {
        this.pantheonVeilAura3 = aura;
      }

      g.add(plinth, body, cowl, aura);
      this.group.add(g);
    }
  }

  updateSanctumState(vorgrathDefeated: boolean, elapsedTime: number): void {
    const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 2.8);
    if (this.sanctumVorgrathSigilMat) {
      if (vorgrathDefeated) {
        this.sanctumVorgrathSigilMat.color.setHex(0xffe19c);
        this.sanctumVorgrathSigilMat.emissive.setHex(0xe88a2e);
        this.sanctumVorgrathSigilMat.emissiveIntensity = 2.1 + pulse * 0.7;
      } else {
        this.sanctumVorgrathSigilMat.color.setHex(0x3b2a26);
        this.sanctumVorgrathSigilMat.emissive.setHex(0x7d1c12);
        this.sanctumVorgrathSigilMat.emissiveIntensity = 0.4 + pulse * 0.2;
      }
    }
    if (this.sanctumVorgrathCrestRing) {
      this.sanctumVorgrathCrestRing.rotation.z = vorgrathDefeated ? elapsedTime * 0.55 : 0;
    }
    if (this.sanctumCoreMat) {
      this.sanctumCoreMat.emissive.setHex(vorgrathDefeated ? 0xffae42 : 0xd94826);
      this.sanctumCoreMat.emissiveIntensity = (vorgrathDefeated ? 3.0 : 1.7) + pulse * 0.55;
    }
    if (this.sanctumGateSealMat) {
      this.sanctumGateSealMat.color.setHex(vorgrathDefeated ? 0xc27b2b : 0x6b2016);
      this.sanctumGateSealMat.opacity = vorgrathDefeated ? 0.28 + pulse * 0.14 : 0.42 + pulse * 0.1;
    }
    if (this.pantheonVeilAura2) {
      this.pantheonVeilAura2.rotation.z = elapsedTime * 0.22;
    }
    if (this.pantheonVeilAura3) {
      this.pantheonVeilAura3.rotation.z = -elapsedTime * 0.22;
    }
  }

  getSanctumInteractionInfo(
    playerX: number,
    playerZ: number,
    vorgrathDefeated: boolean,
  ): {
    inRange: boolean;
    promptText: string;
    title: string;
    statusLabel: string;
    body: string;
  } {
    const dist = Math.hypot(playerX - GAME_CONFIG.landmark.x, playerZ - (GAME_CONFIG.landmark.z + 1.4));
    const inRange = dist <= 5.4;
    if (vorgrathDefeated) {
      return {
        inRange,
        promptText: '[E] Examinar Santuário dos Sem-Deus',
        title: GAME_CONFIG.landmark.name,
        statusLabel: 'SELO I DESPERTADO — VORGRATH CAÍDO',
        body:
          'O brasão de Vorgrath, O Deus Enraizado, arde em brasa dourada sobre a estela esquerda. As duas estelas restantes do Panteão ainda aguardam entidades não definidas, e o Portão Abissal além do altar permanece selado até que os próximos domínios sejam forjados.',
      };
    }
    return {
      inRange,
      promptText: '[E] Examinar Selo do Santuário',
      title: GAME_CONFIG.landmark.name,
      statusLabel: 'PORTÃO ABISSAL SELADO',
      body:
        'As três estelas do Panteão jazem frias diante do Portão Abissal selado. Apenas quando o primeiro Guardião da Floresta Sombria tombar na clareira ao sul seu brasão responderá ao chamado do Eclipse.',
    };
  }

  getCityInteractionInfo(
    playerX: number,
    playerZ: number,
    vorgrathDefeated: boolean,
    eclipseTotal: boolean,
  ): {
    kind: 'fountain' | 'bell' | null;
    promptText: string;
    title: string;
    statusLabel: string;
    body: string;
  } | null {
    const distFountain = Math.hypot(playerX - GAME_CONFIG.city.x, playerZ - GAME_CONFIG.city.z);
    if (distFountain <= 5.8) {
      return {
        kind: 'fountain',
        promptText: '[E] Examinar Fonte das Cinzas',
        title: 'Fonte das Cinzas — Cinzavale',
        statusLabel: eclipseTotal
          ? 'ÁGUAS TURVAS SOB O ECLIPSE'
          : vorgrathDefeated
            ? 'ÁGUAS PURIFICADAS PELA QUEDA DE VORGRATH'
            : 'MARCO CENTRAL DA CIDADE',
        body: eclipseTotal
          ? 'As águas da fonte espelham a coroa rubra do Eclipse. Os antigos cidadãos diziam que apenas neste instante a runa do oeste pode ser decifrada.'
          : vorgrathDefeated
            ? 'Um brilho dourado sobe das profundezas da fonte desde que Vorgrath tombou. A cidade sente que o peso sobre a floresta mudou — mas algo maior se move ao norte.'
            : 'Construída sobre nascentes antigas de Cinzavale. Suas águas frias mantêm as últimas brasas de esperança dos vigias.',
      };
    }

    const distBell = Math.hypot(playerX - 13.5, playerZ - 89.0);
    if (distBell <= 4.4) {
      return {
        kind: 'bell',
        promptText: '[E] Tocar Sino do Altar',
        title: 'Altar do Sino de Cinzavale',
        statusLabel: vorgrathDefeated ? 'SINO DO DESPERTAR' : 'VIGÍLIA DA MURALHA',
        body: vorgrathDefeated
          ? 'O badalar ecoa por todo o vale até a clareira ao norte, anunciando que um deus caiu — e que os outros guardiões despertaram.'
          : 'O grande sino de bronze que outrora soava quando o Eclipse cobria o céu ou quando um campeão partia rumo ao norte.',
      };
    }

    return null;
  }

  private buildForestClearing(
    textures: ProceduralTextureSet,
    forestBarkMat: THREE.Material,
    mossCanopyMat: THREE.Material,
  ): void {
    const ax = GAME_CONFIG.boss.arenaX;
    const az = GAME_CONFIG.boss.arenaZ;
    const baseY = terrainHeightAt(ax, az);

    // Subtle organic forest earth patch defining the 22.5m clearing floor at (0, -134)
    const floorGeo = new THREE.CircleGeometry(22.5, 36);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x3b352d,
      map: textures.earthAlbedo,
      bumpMap: textures.earthBump,
      bumpScale: 0.05,
      roughness: 0.96,
      metalness: 0.02,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.geometries.push(floorGeo);
    this.materials.push(floorMat);

    const clearingFloor = new THREE.Mesh(floorGeo, floorMat);
    clearingFloor.rotation.x = -Math.PI / 2;
    clearingFloor.position.set(ax, baseY + 0.04, az);
    clearingFloor.receiveShadow = true;
    this.group.add(clearingFloor);

    // Multi-layered ancient forest:
    // Ring 1 (clearing border 24.5-27.7m) + Ring 2 (dense outer woods 30.5-52m)
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.22, 2.2, -0.14),
      new THREE.Vector3(-0.18, 4.8, 0.2),
      new THREE.Vector3(0.16, 7.6, -0.1),
    ]);
    const limbCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 4.4, 0),
      new THREE.Vector3(1.4, 5.8, 0.5),
      new THREE.Vector3(2.4, 6.7, 0.8),
    ]);
    const forestTrunkGeo = new THREE.TubeGeometry(trunkCurve, 12, 0.42, 7, false);
    const forestLimbGeo = new THREE.TubeGeometry(limbCurve, 8, 0.14, 6, false);
    const vineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.85, 6.2, 0.55),
      new THREE.Vector3(1.92, 4.4, 0.62),
      new THREE.Vector3(1.78, 2.5, 0.5),
    ]);
    const forestVineGeo = new THREE.TubeGeometry(vineCurve, 7, 0.045, 4, false);
    const canopyGeo = new THREE.DodecahedronGeometry(1.75, 0);
    const shrubGeo = new THREE.DodecahedronGeometry(0.68, 0);
    this.geometries.push(forestTrunkGeo, forestLimbGeo, forestVineGeo, canopyGeo, shrubGeo);

    const placedForest: Array<{
      tx: number;
      ty: number;
      tz: number;
      rotY: number;
      tiltX: number;
      tiltZ: number;
      scale: number;
      phase: number;
    }> = [];

    // Ring 1: 30 clearing border trees framing the 22.5m arena (south & north corridors clear)
    const ring1Count = 30;
    for (let i = 0; i < ring1Count; i++) {
      const a = (i / ring1Count) * Math.PI * 2;
      const dist = 24.5 + (i % 3) * 1.6;
      const tx = ax + Math.cos(a) * dist;
      const tz = az + Math.sin(a) * dist;

      if (Math.abs(tx - forgottenPathCenterX(tz)) < 5.6 && tz > az + 14) {
        continue;
      }
      if (Math.abs(tx) < 6.0 && tz < az - 18) {
        continue;
      }

      const ty = terrainHeightAt(tx, tz);
      const scale = 0.96 + ((i * 29) % 12) * 0.05;
      placedForest.push({
        tx,
        ty: ty - 0.15,
        tz,
        rotY: a * 1.7 + (i % 4) * 0.45,
        tiltX: Math.sin(i * 2.1) * 0.075,
        tiltZ: Math.cos(i * 1.7) * 0.085,
        scale,
        phase: i * 0.85,
      });

      this.obstacles.push({
        kind: 'circle',
        id: `forest-tree-${i}`,
        x: tx,
        z: tz,
        radius: 0.78 * scale,
      });
    }

    // Ring 2 & 3: Dense dark forest canopy framing the far northern woods & path approach
    const outerCount = 68;
    for (let i = 0; i < outerCount; i++) {
      const a = (i / outerCount) * Math.PI * 2 + 0.07;
      const dist = 30.5 + ((i * 37) % 19) * 1.15;
      const tx = ax + Math.cos(a) * dist;
      const tz = az + Math.sin(a) * dist;

      if (Math.abs(tx - forgottenPathCenterX(tz)) < 7.2 && tz > az + 16) continue;
      if (Math.abs(tx) < 7.4 && tz < az - 18) continue;
      if (Math.hypot(tx - GAME_CONFIG.landmark.x, tz - GAME_CONFIG.landmark.z) < 12.0) continue;
      if (Math.hypot(tx - GAME_CONFIG.player.spawnX, tz - GAME_CONFIG.player.spawnZ) < 12.0) continue;
      if (Math.hypot(tx - GAME_CONFIG.city.x, tz - GAME_CONFIG.city.z) < 68.0) continue;
      if (Math.hypot(tx - 22.0, tz - (-124.0)) < 6.0) continue;
      if (Math.hypot(tx, tz) > GAME_CONFIG.worldRadius - 4.5) continue;

      const ty = terrainHeightAt(tx, tz);
      const scale = 0.86 + ((i * 43) % 14) * 0.05;
      placedForest.push({
        tx,
        ty: ty - 0.18,
        tz,
        rotY: (i * 2.13) % (Math.PI * 2),
        tiltX: Math.cos(i * 1.3) * 0.065,
        tiltZ: Math.sin(i * 2.4) * 0.075,
        scale,
        phase: i * 1.13,
      });

      this.obstacles.push({
        kind: 'circle',
        id: `forest-outer-${i}`,
        x: tx,
        z: tz,
        radius: 0.75 * scale,
      });
    }

    if (placedForest.length > 0) {
      this.forestTrunkInstanced = new THREE.InstancedMesh(forestTrunkGeo, forestBarkMat, placedForest.length);
      this.forestLimbAInstanced = new THREE.InstancedMesh(forestLimbGeo, forestBarkMat, placedForest.length);
      this.forestLimbBInstanced = new THREE.InstancedMesh(forestLimbGeo, forestBarkMat, placedForest.length);
      this.forestCanopyAInstanced = new THREE.InstancedMesh(canopyGeo, mossCanopyMat, placedForest.length);
      this.forestCanopyBInstanced = new THREE.InstancedMesh(canopyGeo, mossCanopyMat, placedForest.length);
      this.forestVineInstanced = new THREE.InstancedMesh(forestVineGeo, forestBarkMat, placedForest.length);

      this.forestTrunkInstanced.castShadow = true;
      this.forestTrunkInstanced.receiveShadow = true;
      this.forestLimbAInstanced.castShadow = true;
      this.forestLimbBInstanced.castShadow = true;
      this.forestCanopyAInstanced.castShadow = true;
      this.forestCanopyBInstanced.castShadow = true;

      const color = new THREE.Color();
      for (let i = 0; i < placedForest.length; i++) {
        const t = placedForest[i];
        this.forestTrees.push({
          kind: 'forest',
          index: i,
          x: t.tx,
          y: t.ty,
          z: t.tz,
          rotY: t.rotY,
          tiltX: t.tiltX,
          tiltZ: t.tiltZ,
          scale: t.scale,
          phase: t.phase,
        });
        const shade = 0.76 + ((i * 31) % 100) / 360;
        color.setRGB(shade, shade * 1.03, shade * 0.96);
        this.forestCanopyAInstanced.setColorAt(i, color);
        this.forestCanopyBInstanced.setColorAt(i, color);
      }
      if (this.forestCanopyAInstanced.instanceColor) this.forestCanopyAInstanced.instanceColor.needsUpdate = true;
      if (this.forestCanopyBInstanced.instanceColor) this.forestCanopyBInstanced.instanceColor.needsUpdate = true;

      this.group.add(
        this.forestTrunkInstanced,
        this.forestLimbAInstanced,
        this.forestLimbBInstanced,
        this.forestCanopyAInstanced,
        this.forestCanopyBInstanced,
        this.forestVineInstanced,
      );
      this.updateTreeMatrices(0, 0, 0);
      this.forestTrunkInstanced.computeBoundingSphere();
      this.forestLimbAInstanced.computeBoundingSphere();
      this.forestLimbBInstanced.computeBoundingSphere();
      this.forestCanopyAInstanced.computeBoundingSphere();
      this.forestCanopyBInstanced.computeBoundingSphere();
      this.forestVineInstanced.computeBoundingSphere();
    }

    // Undergrowth shrubs & ferns tucked along the 22.5m clearing border
    const shrubCount = 60;
    this.shrubInstanced = new THREE.InstancedMesh(shrubGeo, mossCanopyMat, shrubCount);
    this.shrubInstanced.receiveShadow = true;
    this.shrubInstanced.castShadow = true;
    const sDummy = new THREE.Object3D();
    const sColor = new THREE.Color();
    for (let i = 0; i < shrubCount; i++) {
      const a = (i / shrubCount) * Math.PI * 2 + 0.11;
      const dist = 22.8 + (i % 5) * 2.2;
      const sx = ax + Math.cos(a) * dist;
      const sz = az + Math.sin(a) * dist;
      const blocksSouth = Math.abs(sx - forgottenPathCenterX(sz)) < 5.2 && sz > az + 14;
      const blocksNorth = Math.abs(sx) < 5.4 && sz < az - 18;
      if (blocksSouth || blocksNorth) {
        sDummy.scale.setScalar(0);
        sDummy.position.set(0, -30, 0);
      } else {
        const sy = terrainHeightAt(sx, sz);
        const sc = 0.7 + (i % 4) * 0.24;
        sDummy.position.set(sx, sy + 0.25, sz);
        sDummy.rotation.set((i % 3) * 0.15, a * 2.1, 0);
        sDummy.scale.set(sc * 1.25, sc * 0.72, sc * 1.15);
      }
      sDummy.updateMatrix();
      this.shrubInstanced.setMatrixAt(i, sDummy.matrix);
      const tone = 0.8 + ((i * 23) % 100) / 340;
      sColor.setRGB(tone * 0.9, tone * 1.05, tone * 0.82);
      this.shrubInstanced.setColorAt(i, sColor);
    }
    this.shrubInstanced.instanceMatrix.needsUpdate = true;
    if (this.shrubInstanced.instanceColor) this.shrubInstanced.instanceColor.needsUpdate = true;
    this.shrubInstanced.computeBoundingSphere();
    this.group.add(this.shrubInstanced);
  }

  /**
   * Builds 12 articulated perimeter trees encircling the clearing (south, north, west, east).
   * During Stage C ('arena_closure'), Vorgrath's slam uproots and topples them in varied directions
   * to physically seal the battleground until Vorgrath falls.
   */
  private buildBarricadeTrees(
    forestBarkMat: THREE.Material,
    mossCanopyMat: THREE.Material,
  ): void {
    const trunkGeo = new THREE.CylinderGeometry(0.32, 0.5, 6.4, 8);
    const rootBallGeo = new THREE.DodecahedronGeometry(0.74, 0);
    const branchGeo = new THREE.CylinderGeometry(0.11, 0.18, 2.3, 6);
    const canopyGeo = new THREE.DodecahedronGeometry(1.38, 0);
    this.geometries.push(trunkGeo, rootBallGeo, branchGeo, canopyGeo);

    const specs: Array<{
      id: string;
      sx: number;
      sz: number;
      ex: number;
      ez: number;
      endRotY: number;
      endRotZ: number;
      halfWidth: number;
      halfDepth: number;
      scale: number;
      delay: number;
    }> = [
      // South clearing entrance closure (blocking exit behind player at z ~ -113)
      { id: 'barricade-s1', sx: -6.2, sz: -113.5, ex: -2.9, ez: -113.0, endRotY: 0.25, endRotZ: -Math.PI * 0.49, halfWidth: 2.45, halfDepth: 0.95, scale: 1.05, delay: 0.0 },
      { id: 'barricade-s2', sx: 6.2, sz: -113.3, ex: 2.8, ez: -112.9, endRotY: -0.22, endRotZ: Math.PI * 0.49, halfWidth: 2.45, halfDepth: 0.95, scale: 1.08, delay: 0.06 },
      { id: 'barricade-s3', sx: -6.8, sz: -114.6, ex: 0.0, ez: -113.6, endRotY: 0.08, endRotZ: -Math.PI * 0.48, halfWidth: 2.55, halfDepth: 0.95, scale: 1.02, delay: 0.14 },
      { id: 'barricade-s4', sx: 7.8, sz: -115.8, ex: 5.8, ez: -114.2, endRotY: -0.52, endRotZ: Math.PI * 0.47, halfWidth: 2.1, halfDepth: 1.35, scale: 1.1, delay: 0.18 },
      // North sanctum exit closure (blocking z ~ -154.5)
      { id: 'barricade-n1', sx: -6.2, sz: -154.6, ex: -2.7, ez: -154.5, endRotY: -0.18, endRotZ: -Math.PI * 0.49, halfWidth: 2.45, halfDepth: 0.95, scale: 1.04, delay: 0.05 },
      { id: 'barricade-n2', sx: 6.2, sz: -154.5, ex: 2.7, ez: -154.4, endRotY: 0.2, endRotZ: Math.PI * 0.49, halfWidth: 2.45, halfDepth: 0.95, scale: 1.02, delay: 0.12 },
      { id: 'barricade-n3', sx: 6.8, sz: -153.2, ex: 0.1, ez: -155.0, endRotY: -0.1, endRotZ: Math.PI * 0.48, halfWidth: 2.55, halfDepth: 0.95, scale: 1.08, delay: 0.2 },
      { id: 'barricade-n4', sx: -7.8, sz: -153.0, ex: -5.8, ez: -153.8, endRotY: 0.48, endRotZ: -Math.PI * 0.48, halfWidth: 2.1, halfDepth: 1.35, scale: 0.98, delay: 0.24 },
      // West & East clearing flanks (reinforcing 22.5m perimeter barrier)
      { id: 'barricade-w1', sx: -22.2, sz: -126.5, ex: -20.2, ez: -127.0, endRotY: 1.35, endRotZ: -Math.PI * 0.49, halfWidth: 1.15, halfDepth: 2.45, scale: 1.06, delay: 0.1 },
      { id: 'barricade-w2', sx: -22.0, sz: -140.5, ex: -20.0, ez: -140.0, endRotY: 1.72, endRotZ: -Math.PI * 0.48, halfWidth: 1.15, halfDepth: 2.45, scale: 1.02, delay: 0.22 },
      { id: 'barricade-e1', sx: 22.2, sz: -126.8, ex: 20.2, ez: -127.2, endRotY: -1.42, endRotZ: Math.PI * 0.49, halfWidth: 1.15, halfDepth: 2.45, scale: 1.06, delay: 0.08 },
      { id: 'barricade-e2', sx: 22.0, sz: -140.8, ex: 20.0, ez: -140.2, endRotY: -1.68, endRotZ: Math.PI * 0.48, halfWidth: 1.15, halfDepth: 2.45, scale: 1.02, delay: 0.2 },
    ];

    for (const sp of specs) {
      const sy = terrainHeightAt(sp.sx, sp.sz);
      const ey = terrainHeightAt(sp.ex, sp.ez);
      const g = new THREE.Group();
      g.position.set(sp.sx, sy, sp.sz);
      g.scale.setScalar(sp.scale);

      const trunk = new THREE.Mesh(trunkGeo, forestBarkMat);
      trunk.position.y = 3.0;
      trunk.castShadow = true;
      trunk.receiveShadow = true;

      const rootBall = new THREE.Mesh(rootBallGeo, forestBarkMat);
      rootBall.position.y = 0.22;
      rootBall.scale.set(1.2, 0.78, 1.2);
      rootBall.castShadow = true;

      const branchA = new THREE.Mesh(branchGeo, forestBarkMat);
      branchA.position.set(0.65, 4.1, 0.15);
      branchA.rotation.z = -0.65;
      branchA.castShadow = true;

      const branchB = new THREE.Mesh(branchGeo, forestBarkMat);
      branchB.position.set(-0.55, 3.3, -0.2);
      branchB.rotation.z = 0.72;
      branchB.rotation.x = 0.28;
      branchB.castShadow = true;

      const canopy = new THREE.Mesh(canopyGeo, mossCanopyMat);
      canopy.position.set(0.15, 5.7, 0);
      canopy.scale.set(1.25, 0.85, 1.15);
      canopy.castShadow = true;

      g.add(trunk, rootBall, branchA, branchB, canopy);
      this.group.add(g);

      this.barricadeTrees.push({
        group: g,
        startX: sp.sx,
        startY: sy,
        startZ: sp.sz,
        endX: sp.ex,
        endY: ey,
        endZ: sp.ez,
        startRotY: sp.sx * 0.4,
        endRotX: 0.08,
        endRotY: sp.endRotY,
        endRotZ: sp.endRotZ,
        delay: sp.delay,
      });

      this.barricadeObstacles.push({
        kind: 'box',
        id: sp.id,
        x: sp.ex,
        z: sp.ez,
        halfWidth: sp.halfWidth,
        halfDepth: sp.halfDepth,
      });
    }
  }

  updateBarricades(fallProgress: number, landed: boolean, bossDefeated: boolean): void {
    this.barricadesActive = landed && !bossDefeated;
    const rawP = bossDefeated ? 0 : fallProgress;

    for (let i = 0; i < this.barricadeTrees.length; i++) {
      const bt = this.barricadeTrees[i];
      const localP = Math.max(0, Math.min(1, (rawP - bt.delay) / Math.max(0.25, 1 - bt.delay)));
      const smooth = localP * localP * (3 - 2 * localP);
      const arc = Math.sin(smooth * Math.PI) * 3.8;

      const px = bt.startX + (bt.endX - bt.startX) * smooth;
      const py = bt.startY + (bt.endY + (localP > 0.7 ? 0.45 : 0) - bt.startY) * smooth + arc;
      const pz = bt.startZ + (bt.endZ - bt.startZ) * smooth;

      bt.group.position.set(px, py, pz);
      bt.group.rotation.set(
        bt.endRotX * smooth,
        bt.startRotY + (bt.endRotY - bt.startRotY) * smooth,
        bt.endRotZ * smooth,
      );
      bt.group.visible = !bossDefeated || localP === 0;
    }

    // Camouflaged clearing trees recede outward into the undergrowth once Vorgrath awakens
    const retreatP = bossDefeated ? 0 : Math.max(0, Math.min(1, fallProgress * 1.15));
    const retreatSmooth = retreatP * retreatP * (3 - 2 * retreatP);
    for (let i = 0; i < this.camoTrees.length; i++) {
      const ct = this.camoTrees[i];
      ct.group.visible = !bossDefeated && retreatSmooth < 0.98;
      ct.group.position.y = ct.baseY - retreatSmooth * 4.4;
      ct.group.rotation.x = ct.tiltDirX * retreatSmooth * 0.9;
      ct.group.rotation.z = ct.tiltDirZ * retreatSmooth * 0.9;
    }
  }

  private buildClearingCamouflageAndAtmosphere(
    textures: ProceduralTextureSet,
    forestBarkMat: THREE.Material,
    mossCanopyMat: THREE.Material,
    deadWoodMat: THREE.Material,
  ): void {
    const ax = GAME_CONFIG.boss.arenaX;
    const az = GAME_CONFIG.boss.arenaZ;

    // 1. Camouflaged ordinary small trees (same bark & canopy aesthetic as Vorgrath's sapling)
    const camoTrunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.04, 1.0, -0.02),
      new THREE.Vector3(-0.04, 2.0, 0.03),
      new THREE.Vector3(0.02, 2.85, 0),
    ]);
    const camoTrunkGeo = new THREE.TubeGeometry(camoTrunkCurve, 10, 0.145, 7, false);
    const camoBranchGeo = new THREE.CylinderGeometry(0.035, 0.06, 0.92, 6);
    const camoCrownGeo = new THREE.DodecahedronGeometry(0.68, 0);
    this.geometries.push(camoTrunkGeo, camoBranchGeo, camoCrownGeo);

    const camoPlacements: Array<[number, number, number, number]> = [
      [-10.2, -121.0, 0.96, 0.4],
      [10.6, -122.0, 1.05, 1.9],
      [-13.5, -133.5, 0.92, 2.7],
      [13.2, -135.5, 1.08, 4.1],
      [-9.2, -145.5, 1.0, 5.2],
      [9.8, -144.8, 0.94, 1.1],
    ];

    for (const [cx, cz, scale, rotY] of camoPlacements) {
      const cy = terrainHeightAt(cx, cz) - 0.06;
      const g = new THREE.Group();
      g.position.set(cx, cy, cz);
      g.rotation.y = rotY;
      g.scale.setScalar(scale);

      const trunk = new THREE.Mesh(camoTrunkGeo, forestBarkMat);
      trunk.castShadow = true;
      trunk.receiveShadow = true;

      const b1 = new THREE.Mesh(camoBranchGeo, forestBarkMat);
      b1.position.set(0.32, 2.08, 0.1);
      b1.rotation.z = -0.68;
      b1.castShadow = true;

      const b2 = new THREE.Mesh(camoBranchGeo, forestBarkMat);
      b2.position.set(-0.28, 1.82, -0.14);
      b2.rotation.z = 0.72;
      b2.castShadow = true;

      const crownA = new THREE.Mesh(camoCrownGeo, mossCanopyMat);
      crownA.position.set(0.04, 2.95, 0);
      crownA.scale.set(1.22, 0.9, 1.14);
      crownA.castShadow = true;

      const crownB = new THREE.Mesh(camoCrownGeo, mossCanopyMat);
      crownB.position.set(-0.42, 2.38, -0.2);
      crownB.scale.set(0.84, 0.68, 0.84);
      crownB.castShadow = true;

      g.add(trunk, b1, b2, crownA, crownB);
      this.group.add(g);

      const dirX = cx - ax;
      const dirZ = cz - az;
      const len = Math.max(1, Math.hypot(dirX, dirZ));
      this.camoTrees.push({
        group: g,
        baseY: cy,
        phase: cx * 0.7 + cz * 0.4,
        tiltDirX: dirZ / len,
        tiltDirZ: -dirX / len,
      });
    }

    // 2. Exposed gnarled surface roots framing the 22.5m clearing perimeter
    const borderRootCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.32, 0),
      new THREE.Vector3(0.42, 0.18, 1.45),
      new THREE.Vector3(-0.22, 0.05, 3.1),
      new THREE.Vector3(0.18, -0.12, 4.4),
    ]);
    const borderRootGeo = new THREE.TubeGeometry(borderRootCurve, 12, 0.17, 6, false);
    this.geometries.push(borderRootGeo);

    const borderRootCount = 24;
    const borderRoots = new THREE.InstancedMesh(borderRootGeo, deadWoodMat, borderRootCount);
    borderRoots.castShadow = true;
    borderRoots.receiveShadow = true;
    const rDummy = new THREE.Object3D();
    for (let i = 0; i < borderRootCount; i++) {
      const a = (i / borderRootCount) * Math.PI * 2 + 0.18;
      const dist = 21.8 + (i % 3) * 0.9;
      const rx = ax + Math.cos(a) * dist;
      const rz = az + Math.sin(a) * dist;
      const ry = terrainHeightAt(rx, rz);
      rDummy.position.set(rx, ry - 0.04, rz);
      rDummy.rotation.set(0, Math.atan2(ax - rx, az - rz), 0);
      const sc = 0.75 + (i % 4) * 0.16;
      rDummy.scale.set(sc, sc * 0.85, sc);
      rDummy.updateMatrix();
      borderRoots.setMatrixAt(i, rDummy.matrix);
    }
    borderRoots.instanceMatrix.needsUpdate = true;
    borderRoots.computeBoundingSphere();
    this.group.add(borderRoots);

    // 3. Low-lying clearing mist planes (subtle atmospheric readability)
    const mistGeo = new THREE.PlaneGeometry(14.0, 14.0);
    mistGeo.rotateX(-Math.PI / 2);
    const mistMat = new THREE.MeshBasicMaterial({
      map: textures.particleSoft,
      color: 0x4b5c78,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
    });
    this.geometries.push(mistGeo);
    this.materials.push(mistMat);

    const mistSpots: Array<[number, number, number]> = [
      [ax - 7.4, az + 6.5, 0.0],
      [ax + 7.8, az + 5.8, 1.4],
      [ax - 6.2, az - 7.2, 2.8],
      [ax + 6.8, az - 6.8, 4.1],
      [ax, az - 1.2, 5.3],
    ];
    for (const [mx, mz, phase] of mistSpots) {
      const my = terrainHeightAt(mx, mz) + 0.14;
      const m = new THREE.Mesh(mistGeo, mistMat);
      m.position.set(mx, my, mz);
      this.group.add(m);
      this.mistPlanes.push({ mesh: m, baseX: mx, baseZ: mz, phase });
    }

    // 4. Radiating ground crack decals at the clearing center (hidden until ground rupture)
    this.groundCrackGroup = new THREE.Group();
    this.groundCrackGroup.position.set(ax, terrainHeightAt(ax, az) + 0.055, az);
    this.groundCrackGroup.visible = false;

    const crackGeo = new THREE.BoxGeometry(0.18, 0.04, 7.6);
    this.groundCrackMat = new THREE.MeshStandardMaterial({
      color: 0x160c0a,
      emissive: 0x8f2214,
      emissiveIntensity: 0.45,
      roughness: 0.9,
      metalness: 0.05,
      transparent: true,
      opacity: 0.85,
    });
    this.geometries.push(crackGeo);
    this.materials.push(this.groundCrackMat);

    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2 + (i % 2) * 0.14;
      const crack = new THREE.Mesh(crackGeo, this.groundCrackMat);
      crack.rotation.y = angle;
      crack.position.set(Math.sin(angle) * 3.8, 0, Math.cos(angle) * 3.8);
      crack.scale.set(1.0 + (i % 3) * 0.35, 1, 0.72 + (i % 3) * 0.25);
      this.groundCrackGroup.add(crack);
    }
    this.group.add(this.groundCrackGroup);

    // 5. Post-victory Golden Sapling Bloom at the edge of Vorgrath's clearing
    const saplingG = new THREE.Group();
    const sx = -4.6;
    const sz = az - 4.0;
    saplingG.position.set(sx, terrainHeightAt(sx, sz), sz);
    const sTrunkGeo = new THREE.CylinderGeometry(0.08, 0.16, 1.85, 7);
    const sLeafGeo = new THREE.DodecahedronGeometry(0.45, 0);
    const goldLeafMat = new THREE.MeshStandardMaterial({
      color: 0xffd07a,
      emissive: 0xd9872b,
      emissiveIntensity: 0.95,
      roughness: 0.45,
    });
    this.geometries.push(sTrunkGeo, sLeafGeo);
    this.materials.push(goldLeafMat);
    const sTrunk = new THREE.Mesh(sTrunkGeo, forestBarkMat);
    sTrunk.position.y = 0.9;
    const sLeafA = new THREE.Mesh(sLeafGeo, goldLeafMat);
    sLeafA.position.set(0, 2.0, 0);
    sLeafA.scale.set(1.3, 0.95, 1.3);
    const sLeafB = new THREE.Mesh(sLeafGeo, goldLeafMat);
    sLeafB.position.set(0.32, 1.68, 0.18);
    sLeafB.scale.set(0.85, 0.72, 0.85);
    saplingG.add(sTrunk, sLeafA, sLeafB);
    saplingG.visible = false;
    this.purifiedSaplingGroup = saplingG;
    this.group.add(saplingG);
  }

  updateGroundCracks(intensity: number, pulse = 0): void {
    this.currentCrackIntensity = Math.max(0, Math.min(1, intensity));
    if (!this.groundCrackGroup || !this.groundCrackMat) return;
    this.groundCrackGroup.visible = this.currentCrackIntensity > 0.02;
    if (!this.groundCrackGroup.visible) return;
    this.groundCrackMat.opacity = 0.25 + this.currentCrackIntensity * 0.65;
    this.groundCrackMat.emissiveIntensity = 0.2 + this.currentCrackIntensity * 0.55 + pulse * 0.45;
  }

  private buildDeadTrees(deadWoodMat: THREE.Material): void {
    const treePlacements: Array<[number, number, number, number]> = [
      [-18.5, 24.0, 1.15, 0.3],
      [18.5, 22.0, 1.1, 2.1],
      [-24.0, -4.0, 1.25, 1.2],
      [23.5, -8.5, 1.2, 4.0],
      [-28.5, -36.0, 1.35, 0.8],
      [27.5, -40.5, 1.25, 2.9],
      [-24.0, -68.0, 1.35, 5.1],
      [25.0, -76.0, 1.25, 1.9],
      [-26.5, -98.0, 1.2, 3.6],
      [26.5, -96.5, 1.25, 0.5],
      [-34.0, 12.0, 1.3, 2.4],
      [34.0, 10.0, 1.3, 4.7],
    ];

    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.18, 1.4, -0.1),
      new THREE.Vector3(-0.14, 2.9, 0.16),
      new THREE.Vector3(0.24, 4.3, -0.08),
    ]);
    const branchACurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.08, 2.5, 0.08),
      new THREE.Vector3(-0.95, 3.4, 0.42),
      new THREE.Vector3(-1.55, 4.0, 0.7),
    ]);
    const branchBCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.1, 3.2, -0.04),
      new THREE.Vector3(1.05, 4.1, -0.35),
      new THREE.Vector3(1.6, 4.7, -0.5),
    ]);

    const trunkGeo = new THREE.TubeGeometry(trunkCurve, 12, 0.24, 7, false);
    const branchAGeo = new THREE.TubeGeometry(branchACurve, 8, 0.09, 6, false);
    const branchBGeo = new THREE.TubeGeometry(branchBCurve, 8, 0.08, 6, false);
    this.geometries.push(trunkGeo, branchAGeo, branchBGeo);

    this.deadTrunkInstanced = new THREE.InstancedMesh(trunkGeo, deadWoodMat, treePlacements.length);
    this.deadBranchAInstanced = new THREE.InstancedMesh(branchAGeo, deadWoodMat, treePlacements.length);
    this.deadBranchBInstanced = new THREE.InstancedMesh(branchBGeo, deadWoodMat, treePlacements.length);

    this.deadTrunkInstanced.castShadow = true;
    this.deadTrunkInstanced.receiveShadow = true;
    this.deadBranchAInstanced.castShadow = true;
    this.deadBranchBInstanced.castShadow = true;

    for (let i = 0; i < treePlacements.length; i++) {
      const [tx, tz, scale, rotY] = treePlacements[i];
      const ty = terrainHeightAt(tx, tz);

      this.forestTrees.push({
        kind: 'dead',
        index: i,
        x: tx,
        y: ty - 0.1,
        z: tz,
        rotY,
        tiltX: 0,
        tiltZ: 0,
        scale,
        phase: i * 1.1 + 4,
      });

      this.obstacles.push({
        kind: 'circle',
        id: `dead-tree-${i}`,
        x: tx,
        z: tz,
        radius: 0.45 * scale,
      });
    }

    this.group.add(this.deadTrunkInstanced, this.deadBranchAInstanced, this.deadBranchBInstanced);
    this.updateTreeMatrices(0, 0, 0);
  }

  private updateTreeMatrices(
    elapsedTime: number,
    vegetationReaction: number,
    forestBowProgress = 0,
  ): void {
    const swayAmp = 0.012 + vegetationReaction * 0.095;
    const swayFreq = 1.6 + vegetationReaction * 8.5;
    const ax = GAME_CONFIG.boss.arenaX;
    const az = GAME_CONFIG.boss.arenaZ;

    for (let i = 0; i < this.forestTrees.length; i++) {
      const t = this.forestTrees[i];
      let rotZ = t.tiltZ + Math.sin(elapsedTime * swayFreq + t.phase) * swayAmp;
      let rotX = t.tiltX + Math.cos(elapsedTime * (swayFreq * 0.8) + t.phase) * (swayAmp * 0.6);

      if (t.kind === 'forest' && forestBowProgress > 0.005) {
        const dx = ax - t.x;
        const dz = az - t.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 1 && dist < 32) {
          const asym = 0.78 + 0.32 * Math.sin(t.phase * 1.9);
          const bowAngle = forestBowProgress * 0.24 * asym;
          rotZ += -(dx / dist) * bowAngle;
          rotX += (dz / dist) * bowAngle;
        }
      }

      this._treeObj.position.set(t.x, t.y, t.z);
      this._treeObj.rotation.set(rotX, t.rotY, rotZ);
      this._treeObj.scale.setScalar(t.scale);
      this._treeObj.updateMatrix();

      if (t.kind === 'forest') {
        if (this.forestTrunkInstanced) {
          this.forestTrunkInstanced.setMatrixAt(t.index, this._treeObj.matrix);
        }
        if (this.forestLimbAInstanced) {
          this.forestLimbAInstanced.setMatrixAt(t.index, this._treeObj.matrix);
        }
        if (this.forestLimbBInstanced) {
          this._partMatrix.multiplyMatrices(this._treeObj.matrix, this._limbBOffset);
          this.forestLimbBInstanced.setMatrixAt(t.index, this._partMatrix);
        }
        if (this.forestCanopyAInstanced) {
          this._partMatrix.multiplyMatrices(this._treeObj.matrix, this._canopyAOffset);
          this.forestCanopyAInstanced.setMatrixAt(t.index, this._partMatrix);
        }
        if (this.forestCanopyBInstanced) {
          this._partMatrix.multiplyMatrices(this._treeObj.matrix, this._canopyBOffset);
          this.forestCanopyBInstanced.setMatrixAt(t.index, this._partMatrix);
        }
        if (this.forestVineInstanced) {
          this.forestVineInstanced.setMatrixAt(t.index, this._treeObj.matrix);
        }
      } else {
        if (this.deadTrunkInstanced) {
          this.deadTrunkInstanced.setMatrixAt(t.index, this._treeObj.matrix);
        }
        if (this.deadBranchAInstanced) {
          this.deadBranchAInstanced.setMatrixAt(t.index, this._treeObj.matrix);
        }
        if (this.deadBranchBInstanced) {
          this.deadBranchBInstanced.setMatrixAt(t.index, this._treeObj.matrix);
        }
      }
    }

    if (this.forestTrunkInstanced) this.forestTrunkInstanced.instanceMatrix.needsUpdate = true;
    if (this.forestLimbAInstanced) this.forestLimbAInstanced.instanceMatrix.needsUpdate = true;
    if (this.forestLimbBInstanced) this.forestLimbBInstanced.instanceMatrix.needsUpdate = true;
    if (this.forestCanopyAInstanced) this.forestCanopyAInstanced.instanceMatrix.needsUpdate = true;
    if (this.forestCanopyBInstanced) this.forestCanopyBInstanced.instanceMatrix.needsUpdate = true;
    if (this.forestVineInstanced) this.forestVineInstanced.instanceMatrix.needsUpdate = true;
    if (this.deadTrunkInstanced) this.deadTrunkInstanced.instanceMatrix.needsUpdate = true;
    if (this.deadBranchAInstanced) this.deadBranchAInstanced.instanceMatrix.needsUpdate = true;
    if (this.deadBranchBInstanced) this.deadBranchBInstanced.instanceMatrix.needsUpdate = true;
  }

  private buildPerimeterRocks(darkSlateMat: THREE.Material): void {
    // Jagged craggy basalt rock geometry (never smooth blobby spheres)
    const rockGeo = new THREE.DodecahedronGeometry(1.0, 0);
    const pos = rockGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const jag = 0.8 + 0.35 * Math.abs(Math.sin(vx * 3.1 + vz * 2.7 + vy * 1.9));
      const taper = vy > 0 ? 0.82 : 1.12;
      pos.setXYZ(i, vx * jag * taper, vy * (vy > 0 ? 1.25 : 0.85), vz * jag * taper);
    }
    rockGeo.computeVertexNormals();
    const rockMat = (darkSlateMat as THREE.MeshStandardMaterial).clone();
    rockMat.flatShading = true;
    this.geometries.push(rockGeo);
    this.materials.push(rockMat);

    // 48 perimeter crags + 16 scattered moorland boulders
    const rockSpecs: Array<{ x: number; z: number; sx: number; sy: number; sz: number; rotY: number; collidable: boolean }> = [];

    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      const dist = GAME_CONFIG.worldRadius - 1.5 + Math.sin(i * 3.7) * 2.2;
      const x = Math.cos(a) * dist;
      const z = Math.sin(a) * dist;
      const scale = 2.8 + Math.abs(Math.sin(i * 1.9)) * 3.1;
      rockSpecs.push({
        x,
        z,
        sx: scale * 1.1,
        sy: scale * (1.1 + Math.abs(Math.cos(i * 2.3)) * 0.9),
        sz: scale * 1.05,
        rotY: i * 0.9,
        collidable: false, // Outer worldRadius already bounds the player cleanly
      });
    }

    const innerBoulders: Array<[number, number, number]> = [
      [-13.5, 24.0, 1.15],
      [14.2, 22.5, 1.2],
      [-16.0, -10.0, 1.35],
      [15.2, -12.5, 1.2],
      [-18.5, -44.0, 1.3],
      [18.2, -48.5, 1.25],
      [-16.2, -82.0, 1.2],
      [16.4, -84.0, 1.2],
      [-10.2, 16.5, 1.05],
      [10.8, 16.2, 1.1],
    ];

    for (const [bx, bz, s] of innerBoulders) {
      rockSpecs.push({
        x: bx,
        z: bz,
        sx: s * 1.15,
        sy: s * 0.78,
        sz: s * 1.0,
        rotY: bx * 0.7,
        collidable: true,
      });
      this.obstacles.push({
        kind: 'circle',
        id: `boulder-${bx.toFixed(1)}-${bz.toFixed(1)}`,
        x: bx,
        z: bz,
        radius: s * 0.95,
      });
    }

    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockSpecs.length);
    rocks.castShadow = true;
    rocks.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    rockSpecs.forEach((spec, idx) => {
      const y = terrainHeightAt(spec.x, spec.z);
      dummy.position.set(spec.x, y + spec.sy * 0.25, spec.z);
      dummy.rotation.set(0.1 * (idx % 3), spec.rotY, 0.08 * ((idx + 1) % 3));
      dummy.scale.set(spec.sx, spec.sy, spec.sz);
      dummy.updateMatrix();
      rocks.setMatrixAt(idx, dummy.matrix);

      const tint = 0.75 + ((idx * 53) % 100) / 320;
      color.setRGB(tint, tint * 1.02, tint * 1.08);
      rocks.setColorAt(idx, color);
    });

    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    rocks.computeBoundingSphere();
    this.group.add(rocks);
  }

  private buildWorldPropBillboards(): void {
    const grassGeo = new THREE.PlaneGeometry(0.95, 0.95);
    const flowerGeo = new THREE.PlaneGeometry(0.9, 0.9);
    const rockGeo = new THREE.PlaneGeometry(1.38, 1.38);
    const graveGeo = new THREE.PlaneGeometry(1.18, 1.18);
    const skullGeo = new THREE.PlaneGeometry(0.95, 0.95);
    const fungiGeo = new THREE.PlaneGeometry(0.82, 0.82);
    const ravenGeo = new THREE.PlaneGeometry(0.82, 0.82);
    this.geometries.push(grassGeo, flowerGeo, rockGeo, graveGeo, skullGeo, fungiGeo, ravenGeo);

    const grassTex0 = getWorldPropSpriteTexture('grass', 0);
    const grassTex1 = getWorldPropSpriteTexture('grass', 1);
    const flowerTex = getWorldPropSpriteTexture('wildflower', 0);
    const rockTex = getWorldPropSpriteTexture('rock_cluster', 0);
    const graveTex = getWorldPropSpriteTexture('gravestone', 0);
    const skullTex = getWorldPropSpriteTexture('skull_pile', 0);
    const fungiTex = getWorldPropSpriteTexture('fungi', 0);
    const ravenTex0 = getWorldPropSpriteTexture('raven', 0);
    const ravenTex1 = getWorldPropSpriteTexture('raven', 1);

    const makePropMat = (tex: THREE.Texture, emissive = 0x000000, emissiveIntensity = 0) =>
      new THREE.MeshStandardMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.5,
        side: THREE.DoubleSide,
        roughness: 0.92,
        metalness: 0.04,
        emissive,
        emissiveIntensity,
      });

    this.grassPropMat0 = makePropMat(grassTex0);
    this.grassPropMat1 = makePropMat(grassTex1);
    const flowerMat = makePropMat(flowerTex);
    const rockPropMat = makePropMat(rockTex);
    const graveMat = makePropMat(graveTex);
    const skullMat = makePropMat(skullTex);
    const fungiMat = makePropMat(fungiTex, 0x3b2a14, 0.45);
    this.ravenPropMat0 = makePropMat(ravenTex0);
    this.ravenPropMat1 = makePropMat(ravenTex1);
    this.materials.push(
      this.grassPropMat0,
      this.grassPropMat1,
      flowerMat,
      rockPropMat,
      graveMat,
      skullMat,
      fungiMat,
      this.ravenPropMat0,
      this.ravenPropMat1,
    );

    const placeProp = (
      geo: THREE.BufferGeometry,
      mat: THREE.MeshStandardMaterial,
      x: number,
      z: number,
      halfH: number,
      scale = 1,
      castShadow = false,
      yOffset = 0,
    ): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      const y = terrainHeightAt(x, z) + halfH * scale + yOffset;
      m.position.set(x, y, z);
      m.scale.setScalar(scale);
      if (castShadow && mat.map) {
        m.castShadow = true;
        syncSpriteShadowMaterial(m, mat.map);
        if (m.customDepthMaterial) this.materials.push(m.customDepthMaterial);
      }
      this.group.add(m);
      this.propBillboards.push(m);
      return m;
    };

    const isOnCityCobble = (x: number, z: number): boolean => {
      if (Math.abs(x) < 4.2 && z > 42 && z < 160) return true; // Main N-S Avenue
      if (Math.abs(z - 98) < 3.6 && Math.abs(x) < 46) return true; // Main W-E Boulevard
      if (Math.abs(z - 66) < 3.3 && Math.abs(x) < 44) return true; // North Cross Street
      if (Math.abs(z - 124) < 3.3 && Math.abs(x) < 45) return true; // South Cross Street
      if (Math.abs(x) < 11.5 && Math.abs(z - 100) < 11.5) return true; // Plaza Courtyard
      if (Math.abs(x - 26.5) < 4.4 && Math.abs(z - 66) < 4.4) return true; // Training Ring
      if (Math.abs(z - GAME_CONFIG.moat.z) < GAME_CONFIG.moat.halfDepth + 1.4) return true; // Moat
      return false;
    };

    const isInsideEnterableInterior = (x: number, z: number): boolean => {
      for (const b of this.cityBuilder.buildings) {
        if (b.enterable && Math.hypot(x - b.x, z - b.z) < 7.2) return true;
      }
      return false;
    };

    // 1. Dense 64px grass tufts & wildflowers inside Cinzavale's grassy yards & meadows
    let grassIdx = 0;
    for (let gx = -52; gx <= 52; gx += 4.2) {
      for (let gz = 50; gz <= 155; gz += 4.2) {
        const jx = gx + Math.sin(gx * 1.3 + gz * 0.7) * 1.4;
        const jz = gz + Math.cos(gx * 0.9 - gz * 1.1) * 1.4;
        if (isOnCityCobble(jx, jz)) continue;
        if (isInsideEnterableInterior(jx, jz)) continue;
        if (pointHitsObstacle(jx, jz, 0.85, this.obstacles)) continue;
        if (Math.hypot(jx - GAME_CONFIG.player.spawnX, jz - GAME_CONFIG.player.spawnZ) < 4.2) continue;

        const hash = Math.abs(Math.sin(jx * 12.9898 + jz * 78.233) * 43758.5453) % 1;
        if (hash < 0.22) continue; // natural organic gaps
        if (hash > 0.86) {
          placeProp(flowerGeo, flowerMat, jx, jz, 0.42, 0.92 + (grassIdx % 3) * 0.12);
        } else {
          const mat = grassIdx % 2 === 0 ? this.grassPropMat0 : this.grassPropMat1;
          const m = placeProp(grassGeo, mat, jx, jz, 0.43, 0.95 + (grassIdx % 4) * 0.12);
          this.animatedPropSprites.push({ mesh: m, kind: 'grass', offset: grassIdx % 2 });
        }
        grassIdx++;
      }
    }

    // 2. Grass tufts & wildflowers along moorland, Forgotten Path shoulders, and clearing rim
    for (let z = 32; z >= -104; z -= 3.6) {
      const cx = forgottenPathCenterX(z);
      for (const side of [-1, 1]) {
        const jitter = Math.sin(z * 1.7 + side * 2.1) * 1.8;
        const gx = cx + side * (4.0 + Math.abs(jitter));
        const gz = z + Math.cos(z * 0.9) * 1.2;
        if (Math.hypot(gx - GAME_CONFIG.city.x, gz - GAME_CONFIG.city.z) < 46) continue;
        if (pointHitsObstacle(gx, gz, 0.7, this.obstacles)) continue;
        const mat = grassIdx % 2 === 0 ? this.grassPropMat0 : this.grassPropMat1;
        const m = placeProp(grassGeo, mat, gx, gz, 0.43, 0.95 + (grassIdx % 3) * 0.14);
        this.animatedPropSprites.push({ mesh: m, kind: 'grass', offset: grassIdx % 2 });
        if (grassIdx % 5 === 0) {
          placeProp(flowerGeo, flowerMat, gx + side * 1.3, gz + 0.6, 0.42, 0.92);
        }
        grassIdx++;
      }
    }

    const ax = GAME_CONFIG.boss.arenaX;
    const az = GAME_CONFIG.boss.arenaZ;
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2 + 0.13;
      const dist = 21.8 + (i % 3) * 1.1;
      const gx = ax + Math.cos(a) * dist;
      const gz = az + Math.sin(a) * dist;
      if (Math.abs(gx - forgottenPathCenterX(gz)) < 4.5 && gz > az + 12) continue;
      if (Math.abs(gx) < 5.0 && gz < az - 16) continue;
      const mat = grassIdx % 2 === 0 ? this.grassPropMat0 : this.grassPropMat1;
      const m = placeProp(grassGeo, mat, gx, gz, 0.43, 0.95 + (i % 3) * 0.12);
      this.animatedPropSprites.push({ mesh: m, kind: 'grass', offset: grassIdx % 2 });
      grassIdx++;
    }

    // 3. 64px Pixel-Art Stone Clusters along Forgotten Path, village borders & hills
    const rockClusterSpots: Array<[number, number, number]> = [
      [-11.5, 29.0, 1.05],
      [12.2, 26.5, 0.95],
      [-7.2, 12.0, 0.92],
      [8.0, 6.0, 1.0],
      [-12.5, -18.0, 1.1],
      [11.8, -28.0, 1.05],
      [-14.2, -52.0, 1.12],
      [13.4, -64.0, 1.0],
      [-11.0, -88.0, 1.08],
      [12.6, -96.0, 1.02],
      [-19.5, -124.0, 0.96],
      [19.2, -138.0, 1.05],
      [-48.0, 50.0, 1.0],
      [48.5, 50.0, 1.0],
      [-49.5, 152.0, 0.95],
      [49.5, 152.0, 0.95],
    ];
    for (const [rx, rz, sc] of rockClusterSpots) {
      if (!pointHitsObstacle(rx, rz, 0.6, this.obstacles)) {
        placeProp(rockGeo, rockPropMat, rx, rz, 0.52, sc, true);
      }
    }

    // 4. Gravestones & Skull Piles accenting the Forgotten Path & Ruin outskirts
    const graveSpots: Array<[number, number, number]> = [
      [-6.8, -14.0, 1.05],
      [7.4, -22.0, 1.0],
      [-7.8, -54.0, 1.1],
      [6.9, -68.0, 1.0],
      [-8.4, -96.0, 1.08],
      [15.4, -138.0, 1.02],
      [-17.4, -144.0, 1.05],
    ];
    for (const [gx, gz, sc] of graveSpots) {
      placeProp(graveGeo, graveMat, gx, gz, 0.56, sc, true);
    }

    const skullSpots: Array<[number, number, number]> = [
      [-5.4, 24.0, 1.0],
      [6.2, 16.0, 0.95],
      [8.4, -102.0, 1.05],
      [-15.2, -124.0, 1.0],
      [14.8, -120.5, 0.92],
      [-5.6, -158.0, 1.0],
    ];
    for (const [sx, sz, sc] of skullSpots) {
      placeProp(skullGeo, skullMat, sx, sz, 0.46, sc, true);
    }

    // 5. Faint bioluminescent Forest Fungi near damp roots & outer ruins
    const fungiSpots: Array<[number, number, number]> = [
      [-16.5, -131.0, 1.0],
      [-14.0, -146.0, 0.95],
      [14.6, -145.0, 1.05],
      [16.8, -129.0, 0.95],
      [-12.5, -108.0, 0.92],
      [13.2, -109.0, 0.98],
    ];
    for (const [fx, fz, sc] of fungiSpots) {
      placeProp(fungiGeo, fungiMat, fx, fz, 0.4, sc, false);
    }

    // 6. Perched Ravens watching from gravestones, boulders, and the crypt wall
    const ravenSpots: Array<[number, number, number]> = [
      [-6.8, -14.0, 1.05],
      [6.9, -68.0, 1.0],
      [-10.2, 16.5, 1.15],
      [10.8, 16.2, 1.2],
      [22.0, -127.0, 3.05],
    ];
    ravenSpots.forEach(([rx, rz, yOff], idx) => {
      const mat = idx % 2 === 0 ? this.ravenPropMat0! : this.ravenPropMat1!;
      const m = placeProp(ravenGeo, mat, rx, rz, 0.36, 0.92, false, yOff);
      this.animatedPropSprites.push({ mesh: m, kind: 'raven', offset: idx % 2 });
    });
  }

  private buildAshParticles(textures: ProceduralTextureSet): void {
    const geo = new THREE.BufferGeometry();
    this.ashPositions = new Float32Array(ASH_PARTICLE_COUNT * 3);
    this.ashSeeds = new Float32Array(ASH_PARTICLE_COUNT);

    for (let i = 0; i < ASH_PARTICLE_COUNT; i++) {
      this.ashPositions[i * 3] = (Math.random() - 0.5) * 140;
      this.ashPositions[i * 3 + 1] = 0.5 + Math.random() * 14;
      this.ashPositions[i * 3 + 2] = -160 + Math.random() * 305;
      this.ashSeeds[i] = Math.random() * Math.PI * 2;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(this.ashPositions, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.18,
      map: textures.particleSoft,
      color: 0xd9a87c,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.geometries.push(geo);
    this.materials.push(mat);
    this.ashPoints = new THREE.Points(geo, mat);
    this.ashPoints.name = 'DriftingEmbers';
    this.ashPoints.frustumCulled = false;
    this.group.add(this.ashPoints);
  }

  update(
    dt: number,
    elapsedTime: number,
    vegetationReaction = 0,
    forestBowProgress = 0,
    drawbridgeLowered = true,
    eclipseIntensity = 0,
  ): void {
    // Flicker brazier lights organically without allocating objects
    for (let i = 0; i < this.torches.length; i++) {
      const t = this.torches[i];
      const wave =
        Math.sin(elapsedTime * 7.3 + t.phase) * 0.12 +
        Math.sin(elapsedTime * 13.7 + t.phase * 1.7) * 0.08;
      t.light.intensity = t.baseIntensity * (1 + wave);
      const scale = 1 + wave * 0.35;
      t.flameMesh.scale.set(scale, 1.0 + wave * 0.35, 1);
    }

    // Animate Cinzavale structures, moat, drawbridge, and Forgotten Path runes
    this.cityBuilder.update(dt, elapsedTime, drawbridgeLowered, eclipseIntensity);
    this.forgottenPath.update(elapsedTime);

    // Sway surrounding forest trees & bow clearing perimeter inward during Phase 2 awakening
    this.updateTreeMatrices(elapsedTime, vegetationReaction, forestBowProgress);

    const camoAmp = 0.014 + vegetationReaction * 0.085;
    for (let i = 0; i < this.camoTrees.length; i++) {
      const ct = this.camoTrees[i];
      if (!ct.group.visible) continue;
      if (ct.group.position.y >= ct.baseY - 0.12) {
        ct.group.rotation.z = Math.sin(elapsedTime * 1.8 + ct.phase) * camoAmp;
      }
    }

    for (let i = 0; i < this.mistPlanes.length; i++) {
      const mp = this.mistPlanes[i];
      mp.mesh.position.x = mp.baseX + Math.sin(elapsedTime * 0.18 + mp.phase) * 0.85;
      mp.mesh.position.z = mp.baseZ + Math.cos(elapsedTime * 0.14 + mp.phase) * 0.65;
    }

    if (this.eclipseHaloMesh) {
      this.eclipseHaloMesh.rotation.z = elapsedTime * 0.12;
    }

    // Drift ash/ember particles upward & sideways in-place (zero GC)
    const posAttr = this.ashPoints.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < ASH_PARTICLE_COUNT; i++) {
      const idx = i * 3;
      const seed = this.ashSeeds[i];
      let x = this.ashPositions[idx] + Math.sin(elapsedTime * 0.6 + seed) * dt * 0.35;
      let y = this.ashPositions[idx + 1] + dt * (0.45 + (i % 5) * 0.08);
      const z = this.ashPositions[idx + 2] + Math.cos(elapsedTime * 0.5 + seed) * dt * 0.25;

      if (y > 14.5) {
        y = 0.4;
        x = Math.sin(seed * 19.3 + elapsedTime) * 65;
      }
      this.ashPositions[idx] = x;
      this.ashPositions[idx + 1] = y;
      this.ashPositions[idx + 2] = z;
    }
    posAttr.needsUpdate = true;
  }

  updateWorldProgression(
    dt: number,
    elapsedTime: number,
    vorgrathDefeated: boolean,
    eclipseIntensity: number,
    cityReactionActive = false,
    playerX = 0,
    playerZ = 100,
  ): void {
    this.updateSanctumState(vorgrathDefeated, elapsedTime);

    if (this.skyMat) {
      this.skyMat.uniforms.uEclipseAmount.value = eclipseIntensity;
      this.skyMat.uniforms.uHorizonFissure.value = vorgrathDefeated ? 1.0 : 0.0;
      this.skyMat.uniforms.uTime.value = elapsedTime;
    }

    if (this.horizonFissureGroup && this.horizonFissureMat) {
      this.horizonFissureGroup.visible = vorgrathDefeated;
      if (vorgrathDefeated) {
        this.horizonFissureMat.opacity = 0.24 + Math.sin(elapsedTime * 2.4) * 0.08;
      }
    }

    if (this.purifiedSaplingGroup) {
      this.purifiedSaplingGroup.visible = vorgrathDefeated;
      if (vorgrathDefeated) {
        this.purifiedSaplingGroup.rotation.y = Math.sin(elapsedTime * 0.8) * 0.05;
      }
    }

    if (this.groundCrackMat && vorgrathDefeated) {
      this.groundCrackMat.emissive.setHex(0xd99b42);
      if (this.groundCrackGroup) {
        this.groundCrackGroup.visible = true;
        this.groundCrackMat.opacity = 0.58;
        this.groundCrackMat.emissiveIntensity = 0.65 + Math.sin(elapsedTime * 2.1) * 0.18;
      }
    } else if (this.groundCrackMat && !vorgrathDefeated) {
      this.groundCrackMat.emissive.setHex(0x8f2214);
    }

    // Animate hidden crypt stone door sliding down permanently when opened
    if (this.secretDoorMeshGroup) {
      const target = this.secretCryptOpened ? 1 : 0;
      this.secretCryptOpenAnim += (target - this.secretCryptOpenAnim) * Math.min(1, dt * 4.5);
      this.secretDoorMeshGroup.position.y = this.secretDoorBaseY - this.secretCryptOpenAnim * 3.35;
      this.secretDoorMeshGroup.visible = this.secretCryptOpenAnim < 0.98;
    }

    if (this.cityBellManualTimer > 0) {
      this.cityBellManualTimer = Math.max(0, this.cityBellManualTimer - dt);
    }

    const watchNorth = cityReactionActive || vorgrathDefeated || eclipseIntensity > 0.55;
    this.cityNpcs.update(dt, elapsedTime, playerX, playerZ, watchNorth);
  }

  updateBillboards(cameraPos: THREE.Vector3, elapsedTime = 0): void {
    if (this.brazierFlameMat) {
      const flameFrame: 0 | 1 = Math.floor(elapsedTime * 8) % 2 === 0 ? 0 : 1;
      if (flameFrame !== this.brazierFlameFrame) {
        this.brazierFlameFrame = flameFrame;
        this.brazierFlameMat.map = getFlameSpriteTexture('amber', flameFrame);
        this.brazierFlameMat.needsUpdate = true;
      }
    }
    for (let i = 0; i < this.torches.length; i++) {
      orientBillboardY(this.torches[i].flameMesh, cameraPos);
    }

    const animStep = Math.floor(elapsedTime * 2.2);
    if (animStep !== this.lastPropAnimFrame && this.grassPropMat0 && this.grassPropMat1 && this.ravenPropMat0 && this.ravenPropMat1) {
      this.lastPropAnimFrame = animStep;
      for (let i = 0; i < this.animatedPropSprites.length; i++) {
        const entry = this.animatedPropSprites[i];
        const useAlt = (animStep + entry.offset) % 2 === 1;
        if (entry.kind === 'grass') {
          entry.mesh.material = useAlt ? this.grassPropMat1 : this.grassPropMat0;
        } else {
          entry.mesh.material = useAlt ? this.ravenPropMat1 : this.ravenPropMat0;
        }
      }
    }

    for (let i = 0; i < this.propBillboards.length; i++) {
      orientBillboardY(this.propBillboards[i], cameraPos);
    }
  }

  dispose(): void {
    for (const geo of this.geometries) {
      geo.dispose();
    }
    for (const mat of this.materials) {
      mat.dispose();
    }
    const disposeChildResources = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
          mesh.geometry.dispose();
        }
        const m = mesh.material;
        if (Array.isArray(m)) {
          for (const mat of m) mat.dispose();
        } else if (m && typeof m.dispose === 'function') {
          m.dispose();
        }
      });
    };
    disposeChildResources(this.cityBuilder.group);
    disposeChildResources(this.cityNpcs.group);
    disposeChildResources(this.forgottenPath.group);
  }
}
