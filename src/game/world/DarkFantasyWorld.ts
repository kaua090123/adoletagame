import * as THREE from 'three';
import { GAME_CONFIG, type WorldObstacle } from '../config';
import { terrainHeightAt } from '../math';
import type { ProceduralTextureSet } from '../engine/TextureFactory';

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
  private eclipseHaloMesh!: THREE.Mesh;

  constructor(textures: ProceduralTextureSet) {
    this.group.name = 'DarkFantasyWorld';

    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.stoneAlbedo,
      bumpMap: textures.stoneBump,
      bumpScale: 0.04,
      roughness: 0.86,
      metalness: 0.08,
    });

    const darkSlateMat = new THREE.MeshStandardMaterial({
      color: 0x2c303a,
      bumpMap: textures.stoneBump,
      bumpScale: 0.03,
      roughness: 0.78,
      metalness: 0.14,
    });

    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x24262b,
      bumpMap: textures.ironBump,
      bumpScale: 0.02,
      roughness: 0.42,
      metalness: 0.82,
    });

    const deadWoodMat = new THREE.MeshStandardMaterial({
      color: 0x2a2320,
      bumpMap: textures.earthBump,
      bumpScale: 0.03,
      roughness: 0.94,
      metalness: 0.02,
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
    });

    const mossCanopyMat = new THREE.MeshStandardMaterial({
      color: 0x20241d,
      roughness: 0.95,
      metalness: 0.02,
    });

    this.materials.push(stoneMat, darkSlateMat, ironMat, deadWoodMat, emberMat, eclipseRingMat, forestBarkMat, mossCanopyMat);

    this.buildSkyDome();
    this.buildTerrain(textures);
    this.buildStoneCauseway(stoneMat);
    this.buildSpawnPlaza(stoneMat, darkSlateMat, ironMat, emberMat);
    this.buildRuinsAndArches(stoneMat, darkSlateMat, ironMat, emberMat);
    this.buildForestClearing(textures, forestBarkMat, mossCanopyMat);
    this.buildBarricadeTrees(forestBarkMat, mossCanopyMat);
    this.buildSanctumLandmark(stoneMat, darkSlateMat, ironMat, emberMat, eclipseRingMat);
    this.buildDeadTrees(deadWoodMat);
    this.buildPerimeterRocks(darkSlateMat);
    this.buildAshParticles(textures);
  }

  getActiveObstacles(): readonly WorldObstacle[] {
    if (!this.barricadesActive) return this.obstacles;
    return [...this.obstacles, ...this.barricadeObstacles];
  }

  getBarricadeImpactPoints(): ReadonlyArray<{ x: number; y: number; z: number }> {
    return this.barricadeTrees.map((bt) => ({
      x: bt.endX,
      y: bt.endY + 0.35,
      z: bt.endZ,
    }));
  }

  private buildSkyDome(): void {
    const skyGeo = new THREE.SphereGeometry(165, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(GAME_CONFIG.atmosphere.skyTopHex) },
        uHorizonColor: { value: new THREE.Color(GAME_CONFIG.atmosphere.skyHorizonHex) },
        uSunDir: { value: new THREE.Vector3(0.0, 0.36, -0.93).normalize() },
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
        varying vec3 vWorldDir;

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y * 1.4 + 0.08, 0.0, 1.0);
          vec3 sky = mix(uHorizonColor, uTopColor, pow(h, 0.65));

          // Eclipsed black sun with smoldering corona over the northern sanctum ridge
          float sunDot = dot(dir, uSunDir);
          float corona = smoothstep(0.985, 0.9965, sunDot) * 0.72;
          float outerGlow = pow(max(sunDot, 0.0), 28.0) * 0.24;
          float blackCore = smoothstep(0.9968, 0.998, sunDot);

          vec3 coronaColor = vec3(0.86, 0.52, 0.24);
          sky += coronaColor * (corona + outerGlow);
          sky = mix(sky, vec3(0.02, 0.02, 0.03), blackCore);

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });

    this.geometries.push(skyGeo);
    this.materials.push(skyMat);
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    skyDome.name = 'EclipseSkyDome';
    this.group.add(skyDome);
  }

  private buildTerrain(textures: ProceduralTextureSet): void {
    const size = 148;
    const segs = 68;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const posAttr = geo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);
    const cEarth = new THREE.Color(0x4b4f58);
    const cRoad = new THREE.Color(0x6e6a64);
    const cRidge = new THREE.Color(0x2d313b);
    const tmp = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      const y = terrainHeightAt(x, z);
      posAttr.setY(i, y);

      const roadDist = Math.abs(x - Math.sin(z * 0.08) * 1.4);
      const onRoad = z < 14 && z > -35 ? Math.max(0, 1 - roadDist / 4.2) : 0;
      const ridgeBlend = Math.min(1, Math.max(0, (y - 2.0) / 5.5));

      tmp.copy(cEarth).lerp(cRoad, onRoad * 0.65).lerp(cRidge, ridgeBlend * 0.75);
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
    });

    this.geometries.push(geo);
    this.materials.push(terrainMat);

    const terrain = new THREE.Mesh(geo, terrainMat);
    terrain.name = 'AshenTerrain';
    terrain.receiveShadow = true;
    this.group.add(terrain);
  }

  private buildStoneCauseway(stoneMat: THREE.Material): void {
    const slabGeo = new THREE.BoxGeometry(1.75, 0.12, 1.35);
    this.geometries.push(slabGeo);

    const pavers: Array<{ x: number; z: number; rotY: number; scaleX: number; scaleZ: number }> = [];
    for (let z = 13.5; z >= -12.5; z -= 1.55) {
      const centerX = Math.sin(z * 0.08) * 1.4;
      for (const offset of [-0.95, 0.95]) {
        const px = centerX + offset + ((Math.sin(z * 2.1 + offset) * 0.14));
        const pz = z + Math.cos(z * 1.7 + offset) * 0.1;
        pavers.push({
          x: px,
          z: pz,
          rotY: Math.sin(z * 0.4 + offset) * 0.12,
          scaleX: 0.9 + Math.abs(Math.sin(z * 3.1)) * 0.25,
          scaleZ: 0.92 + Math.abs(Math.cos(z * 2.3)) * 0.18,
        });
      }
    }

    const instanced = new THREE.InstancedMesh(slabGeo, stoneMat, pavers.length);
    instanced.receiveShadow = true;
    instanced.castShadow = false;

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    pavers.forEach((p, idx) => {
      const groundY = terrainHeightAt(p.x, p.z);
      dummy.position.set(p.x, groundY + 0.025, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.set(p.scaleX, 1, p.scaleZ);
      dummy.updateMatrix();
      instanced.setMatrixAt(idx, dummy.matrix);

      const v = 0.85 + ((idx * 37) % 100) / 500;
      tint.setRGB(v, v, v * 1.03);
      instanced.setColorAt(idx, tint);
    });

    instanced.instanceMatrix.needsUpdate = true;
    if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
    instanced.computeBoundingSphere();
    this.group.add(instanced);
  }

  private buildSpawnPlaza(
    stoneMat: THREE.Material,
    darkSlateMat: THREE.Material,
    ironMat: THREE.Material,
    emberMat: THREE.Material,
  ): void {
    const cx = GAME_CONFIG.player.spawnX;
    const cz = GAME_CONFIG.player.spawnZ + 1.5;
    const baseY = terrainHeightAt(cx, cz);

    // Circular flagstone dais (offset +0.025 above terrain so no Z-fighting)
    const daisGeo = new THREE.CylinderGeometry(5.8, 6.2, 0.14, 24);
    const ringGeo = new THREE.TorusGeometry(5.7, 0.18, 8, 32);
    this.geometries.push(daisGeo, ringGeo);

    const dais = new THREE.Mesh(daisGeo, darkSlateMat);
    dais.position.set(cx, baseY + 0.025, cz);
    dais.receiveShadow = true;

    const ring = new THREE.Mesh(ringGeo, stoneMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(cx, baseY + 0.1, cz);
    ring.receiveShadow = true;
    ring.castShadow = true;

    this.group.add(dais, ring);

    // Curved bastion ruin parapet segments framing the southern/side edges (leaving north road open!)
    const blockGeo = new THREE.BoxGeometry(2.2, 1.35, 0.72);
    const capGeo = new THREE.BoxGeometry(2.34, 0.2, 0.86);
    this.geometries.push(blockGeo, capGeo);

    // Angles around +Z (0 rad) put walls along the southern rim behind spawn, leaving north (-Z) open
    const angles = [-0.88, -0.34, 0.34, 0.88];
    for (let i = 0; i < angles.length; i++) {
      const a = angles[i];
      const wx = cx + Math.sin(a) * 6.35;
      const wz = cz + Math.cos(a) * 6.35;
      const wy = terrainHeightAt(wx, wz);

      const wallGroup = new THREE.Group();
      wallGroup.position.set(wx, wy, wz);
      wallGroup.rotation.y = a;

      const block = new THREE.Mesh(blockGeo, stoneMat);
      block.position.y = 0.67;
      block.castShadow = true;
      block.receiveShadow = true;

      const cap = new THREE.Mesh(capGeo, darkSlateMat);
      cap.position.y = 1.42;
      cap.castShadow = true;

      wallGroup.add(block, cap);
      this.group.add(wallGroup);

      this.obstacles.push({
        kind: 'circle',
        id: `plaza-wall-${i}`,
        x: wx,
        z: wz,
        radius: 1.15,
      });
    }

    // Twin iron braziers flanking the plaza exit northwards
    this.addBrazier(-4.1, 6.6, ironMat, emberMat, true, 0);
    this.addBrazier(4.1, 6.6, ironMat, emberMat, true, 1.7);
  }

  private addBrazier(
    x: number,
    z: number,
    ironMat: THREE.Material,
    emberMat: THREE.Material,
    withLight: boolean,
    phase: number,
  ): void {
    const y = terrainHeightAt(x, z);
    const brazierGroup = new THREE.Group();
    brazierGroup.position.set(x, y, z);

    const baseGeo = new THREE.CylinderGeometry(0.28, 0.42, 0.35, 8);
    const stemGeo = new THREE.CylinderGeometry(0.11, 0.16, 0.72, 8);
    const bowlGeo = new THREE.CylinderGeometry(0.46, 0.2, 0.34, 10);
    const flameGeo = new THREE.DodecahedronGeometry(0.24, 0);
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

    const flame = new THREE.Mesh(flameGeo, emberMat);
    flame.position.y = 1.38;
    flame.scale.set(1, 1.35, 1);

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

  private buildRuinsAndArches(
    stoneMat: THREE.Material,
    darkSlateMat: THREE.Material,
    ironMat: THREE.Material,
    emberMat: THREE.Material,
  ): void {
    // Broken stone archway spanning the road at z = -8 leading into the dark forest clearing
    this.createRuinedArchway(0, -8, 0.08, stoneMat, darkSlateMat);

    // Flank ruined walls & pillars kept outside the 15.5m forest clearing arena
    this.createRuinWallSegment(-8.5, 2.0, 0.35, 4.4, 2.8, 0.9, stoneMat, darkSlateMat, 'west-bastion-wall');
    this.createRuinWallSegment(9.2, -1.5, -0.28, 4.8, 3.1, 0.95, stoneMat, darkSlateMat, 'east-bastion-wall');
    this.createRuinWallSegment(-16.2, -13.5, 0.24, 5.0, 3.4, 1.0, stoneMat, darkSlateMat, 'west-clearing-wall');
    this.createRuinWallSegment(16.4, -14.2, -0.25, 4.8, 3.0, 1.0, stoneMat, darkSlateMat, 'east-clearing-wall');

    // Broken fluted pillars flanking the causeway entrance and north sanctum approach
    const pillarCoords: Array<[number, number, number]> = [
      [-5.2, -2.5, 3.2],
      [5.4, -3.5, 2.5],
      [-5.6, -11.0, 3.5],
      [5.5, -11.2, 2.9],
      [-6.4, -44.2, 3.8],
      [6.4, -44.6, 3.2],
    ];
    for (const [px, pz, height] of pillarCoords) {
      this.createBrokenPillar(px, pz, height, stoneMat, darkSlateMat);
    }

    // Twin braziers marking the entrance threshold into the Forest Clearing
    this.addBrazier(-4.2, -11.8, ironMat, emberMat, true, 3.1);
    this.addBrazier(4.2, -11.8, ironMat, emberMat, true, 4.6);
  }

  private createRuinedArchway(
    cx: number,
    cz: number,
    rotY: number,
    stoneMat: THREE.Material,
    darkSlateMat: THREE.Material,
  ): void {
    const archGroup = new THREE.Group();
    const baseY = terrainHeightAt(cx, cz);
    archGroup.position.set(cx, baseY, cz);
    archGroup.rotation.y = rotY;

    const pierWidth = 1.25;
    const pierDepth = 1.35;
    const pierHeight = 4.6;
    const halfSpan = 3.3;

    const pierGeo = new THREE.BoxGeometry(pierWidth, pierHeight, pierDepth);
    const plinthGeo = new THREE.BoxGeometry(pierWidth + 0.35, 0.45, pierDepth + 0.35);
    const lintelLeftGeo = new THREE.BoxGeometry(2.9, 0.72, pierDepth + 0.15);
    const lintelRightGeo = new THREE.BoxGeometry(2.1, 0.65, pierDepth + 0.15);
    this.geometries.push(pierGeo, plinthGeo, lintelLeftGeo, lintelRightGeo);

    for (const side of [-1, 1]) {
      const px = side * halfSpan;
      const plinth = new THREE.Mesh(plinthGeo, darkSlateMat);
      plinth.position.set(px, 0.22, 0);
      plinth.castShadow = true;
      plinth.receiveShadow = true;

      const pier = new THREE.Mesh(pierGeo, stoneMat);
      pier.position.set(px, pierHeight * 0.5 + 0.3, 0);
      pier.castShadow = true;
      pier.receiveShadow = true;

      archGroup.add(plinth, pier);

      // Register world-space circular obstacle for each pier
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      const worldX = cx + px * cosR;
      const worldZ = cz - px * sinR;
      this.obstacles.push({
        kind: 'circle',
        id: `arch-pier-${side > 0 ? 'r' : 'l'}`,
        x: worldX,
        z: worldZ,
        radius: 0.85,
      });
    }

    // Fractured overhead lintel blocks (broken in center so sky peeks through)
    const leftBeam = new THREE.Mesh(lintelLeftGeo, stoneMat);
    leftBeam.position.set(-2.15, pierHeight + 0.45, 0);
    leftBeam.rotation.z = -0.09;
    leftBeam.castShadow = true;

    const rightBeam = new THREE.Mesh(lintelRightGeo, darkSlateMat);
    rightBeam.position.set(2.55, pierHeight + 0.38, 0);
    rightBeam.rotation.z = 0.12;
    rightBeam.castShadow = true;

    archGroup.add(leftBeam, rightBeam);
    this.group.add(archGroup);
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

    const mainGeo = new THREE.BoxGeometry(width, height, depth);
    const footingGeo = new THREE.BoxGeometry(width + 0.25, 0.38, depth + 0.3);
    const buttressGeo = new THREE.BoxGeometry(0.58, height * 0.82, depth + 0.48);
    this.geometries.push(mainGeo, footingGeo, buttressGeo);

    const footing = new THREE.Mesh(footingGeo, darkSlateMat);
    footing.position.y = 0.16;
    footing.receiveShadow = true;

    const main = new THREE.Mesh(mainGeo, stoneMat);
    main.position.y = height * 0.5 + 0.15;
    main.castShadow = true;
    main.receiveShadow = true;

    const buttressL = new THREE.Mesh(buttressGeo, darkSlateMat);
    buttressL.position.set(-width * 0.34, height * 0.41, 0);
    buttressL.castShadow = true;

    const buttressR = new THREE.Mesh(buttressGeo, darkSlateMat);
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

  private createBrokenPillar(
    x: number,
    z: number,
    height: number,
    stoneMat: THREE.Material,
    darkSlateMat: THREE.Material,
  ): void {
    const y = terrainHeightAt(x, z);
    const pGroup = new THREE.Group();
    pGroup.position.set(x, y, z);

    const plinthGeo = new THREE.BoxGeometry(1.15, 0.35, 1.15);
    const shaftGeo = new THREE.CylinderGeometry(0.36, 0.42, height, 10);
    const capGeo = new THREE.ConeGeometry(0.45, 0.4, 7);
    this.geometries.push(plinthGeo, shaftGeo, capGeo);

    const plinth = new THREE.Mesh(plinthGeo, darkSlateMat);
    plinth.position.y = 0.15;
    plinth.receiveShadow = true;

    const shaft = new THREE.Mesh(shaftGeo, stoneMat);
    shaft.position.y = height * 0.5 + 0.25;
    shaft.castShadow = true;
    shaft.receiveShadow = true;

    const brokenTop = new THREE.Mesh(capGeo, darkSlateMat);
    brokenTop.position.y = height + 0.32;
    brokenTop.rotation.set(0.25, 0.7, 0.18);
    brokenTop.castShadow = true;

    pGroup.add(plinth, shaft, brokenTop);
    this.group.add(pGroup);

    this.obstacles.push({
      kind: 'circle',
      id: `pillar-${x.toFixed(1)}-${z.toFixed(1)}`,
      x,
      z,
      radius: 0.65,
    });
  }

  /**
   * Builds the tall gothic cathedral ruin silhouette landmark visible from spawn ("Santuário do Eclipse").
   */
  private buildSanctumLandmark(
    stoneMat: THREE.Material,
    darkSlateMat: THREE.Material,
    ironMat: THREE.Material,
    emberMat: THREE.Material,
    eclipseRingMat: THREE.Material,
  ): void {
    const lx = GAME_CONFIG.landmark.x;
    const lz = GAME_CONFIG.landmark.z;
    const baseY = terrainHeightAt(lx, lz);

    const sanctum = new THREE.Group();
    sanctum.name = 'SanctumOfTheEclipse';
    sanctum.position.set(lx, baseY, lz);

    // Stepped stone foundation platform
    const step1Geo = new THREE.BoxGeometry(12.5, 0.45, 9.5);
    const step2Geo = new THREE.BoxGeometry(10.5, 0.45, 7.6);
    this.geometries.push(step1Geo, step2Geo);

    const step1 = new THREE.Mesh(step1Geo, darkSlateMat);
    step1.position.y = 0.18;
    step1.receiveShadow = true;

    const step2 = new THREE.Mesh(step2Geo, stoneMat);
    step2.position.y = 0.6;
    step2.receiveShadow = true;
    sanctum.add(step1, step2);

    // Twin towering gothic buttress spires flanking the sanctuary altar
    const towerGeo = new THREE.BoxGeometry(2.1, 9.6, 2.1);
    const spireRoofGeo = new THREE.ConeGeometry(1.55, 4.4, 4);
    this.geometries.push(towerGeo, spireRoofGeo);

    for (const side of [-1, 1]) {
      const tx = side * 3.9;
      const tower = new THREE.Mesh(towerGeo, stoneMat);
      tower.position.set(tx, 5.4, 0);
      tower.castShadow = true;
      tower.receiveShadow = true;

      const spire = new THREE.Mesh(spireRoofGeo, darkSlateMat);
      spire.position.set(tx, 12.3, 0);
      spire.rotation.y = Math.PI / 4;
      spire.castShadow = true;

      sanctum.add(tower, spire);
      this.obstacles.push({
        kind: 'box',
        id: `sanctum-tower-${side > 0 ? 'r' : 'l'}`,
        x: lx + tx,
        z: lz,
        halfWidth: 1.15,
        halfDepth: 1.15,
      });
    }

    // Back apse wall & central broken gable
    const apseGeo = new THREE.BoxGeometry(6.4, 7.2, 1.3);
    const gableGeo = new THREE.ConeGeometry(3.8, 4.6, 4);
    this.geometries.push(apseGeo, gableGeo);

    const apse = new THREE.Mesh(apseGeo, darkSlateMat);
    apse.position.set(0, 4.2, -2.5);
    apse.castShadow = true;
    apse.receiveShadow = true;

    const gable = new THREE.Mesh(gableGeo, stoneMat);
    gable.position.set(0, 10.0, -2.5);
    gable.rotation.y = Math.PI / 4;
    gable.castShadow = true;
    sanctum.add(apse, gable);

    this.obstacles.push({
      kind: 'box',
      id: 'sanctum-apse-wall',
      x: lx,
      z: lz - 2.5,
      halfWidth: 3.3,
      halfDepth: 0.85,
    });

    // Central Eclipse Sigil Ring suspended above the altar
    const haloGeo = new THREE.TorusGeometry(1.65, 0.14, 12, 36);
    const innerRingGeo = new THREE.TorusGeometry(1.12, 0.06, 8, 28);
    const altarBaseGeo = new THREE.CylinderGeometry(0.95, 1.25, 1.1, 8);
    const altarCoreGeo = new THREE.OctahedronGeometry(0.38, 0);
    this.geometries.push(haloGeo, innerRingGeo, altarBaseGeo, altarCoreGeo);

    this.eclipseHaloMesh = new THREE.Mesh(haloGeo, eclipseRingMat);
    this.eclipseHaloMesh.position.set(0, 6.4, -1.1);

    const innerRing = new THREE.Mesh(innerRingGeo, ironMat);
    innerRing.position.set(0, 6.4, -1.1);

    const altarBase = new THREE.Mesh(altarBaseGeo, darkSlateMat);
    altarBase.position.set(0, 1.35, 0.4);
    altarBase.castShadow = true;

    const altarCore = new THREE.Mesh(altarCoreGeo, emberMat);
    altarCore.position.set(0, 2.25, 0.4);

    sanctum.add(this.eclipseHaloMesh, innerRing, altarBase, altarCore);

    this.obstacles.push({
      kind: 'circle',
      id: 'sanctum-altar',
      x: lx,
      z: lz + 0.4,
      radius: 1.25,
    });

    this.group.add(sanctum);
  }

  private buildForestClearing(
    textures: ProceduralTextureSet,
    forestBarkMat: THREE.Material,
    mossCanopyMat: THREE.Material,
  ): void {
    const ax = GAME_CONFIG.boss.arenaX;
    const az = GAME_CONFIG.boss.arenaZ;
    const baseY = terrainHeightAt(ax, az);

    // Subtle organic forest earth patch defining the clearing floor
    const floorGeo = new THREE.CircleGeometry(14.0, 32);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x3b352d,
      map: textures.earthAlbedo,
      bumpMap: textures.earthBump,
      bumpScale: 0.05,
      roughness: 0.96,
      metalness: 0.02,
      transparent: true,
      opacity: 0.7,
    });
    this.geometries.push(floorGeo);
    this.materials.push(floorMat);

    const clearingFloor = new THREE.Mesh(floorGeo, floorMat);
    clearingFloor.rotation.x = -Math.PI / 2;
    clearingFloor.position.set(ax, baseY + 0.015, az);
    clearingFloor.receiveShadow = true;
    this.group.add(clearingFloor);

    // Multi-layered ancient forest:
    // Ring 1 (clearing border 16.4-19.5m) + Ring 2 (dense outer woods 22.5-42m)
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

    // Ring 1: 24 clearing border trees (varied tilt, height, and root-vines; south & north corridors clear)
    const ring1Count = 24;
    for (let i = 0; i < ring1Count; i++) {
      const a = (i / ring1Count) * Math.PI * 2;
      const dist = 16.5 + (i % 3) * 1.6;
      const tx = ax + Math.cos(a) * dist;
      const tz = az + Math.sin(a) * dist;

      if (Math.abs(tx) < 5.6 && (tz > -15 || tz < -38)) {
        continue;
      }

      const ty = terrainHeightAt(tx, tz);
      const scale = 0.92 + ((i * 29) % 12) * 0.048;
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

    // Ring 2 & 3: Dense dark forest canopy framing the entire clearing and road flanks
    const outerCount = 58;
    for (let i = 0; i < outerCount; i++) {
      const a = (i / outerCount) * Math.PI * 2 + 0.07;
      const dist = 22.8 + ((i * 37) % 19) * 1.05;
      const tx = ax + Math.cos(a) * dist;
      const tz = az + Math.sin(a) * dist;

      if (Math.abs(tx) < 7.2 && (tz > -14 || tz < -43)) continue;
      if (Math.hypot(tx - GAME_CONFIG.landmark.x, tz - GAME_CONFIG.landmark.z) < 11.5) continue;
      if (Math.hypot(tx - GAME_CONFIG.player.spawnX, tz - GAME_CONFIG.player.spawnZ) < 12.0) continue;
      if (Math.hypot(tx, tz) > GAME_CONFIG.worldRadius - 4.5) continue;

      const ty = terrainHeightAt(tx, tz);
      const scale = 0.82 + ((i * 43) % 14) * 0.05;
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
      this.updateTreeMatrices(0, 0);
      this.forestTrunkInstanced.computeBoundingSphere();
      this.forestLimbAInstanced.computeBoundingSphere();
      this.forestLimbBInstanced.computeBoundingSphere();
      this.forestCanopyAInstanced.computeBoundingSphere();
      this.forestCanopyBInstanced.computeBoundingSphere();
      this.forestVineInstanced.computeBoundingSphere();
    }

    // Undergrowth shrubs & ferns tucked along the forest border
    const shrubCount = 54;
    this.shrubInstanced = new THREE.InstancedMesh(shrubGeo, mossCanopyMat, shrubCount);
    this.shrubInstanced.receiveShadow = true;
    this.shrubInstanced.castShadow = true;
    const sDummy = new THREE.Object3D();
    const sColor = new THREE.Color();
    for (let i = 0; i < shrubCount; i++) {
      const a = (i / shrubCount) * Math.PI * 2 + 0.11;
      const dist = 15.2 + (i % 5) * 2.1;
      const sx = ax + Math.cos(a) * dist;
      const sz = az + Math.sin(a) * dist;
      if (Math.abs(sx) < 4.8 && (sz > -14 || sz < -38)) {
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
      // South clearing entrance closure (blocking exit behind player at z ~ -10.5)
      { id: 'barricade-s1', sx: -5.9, sz: -10.8, ex: -2.9, ez: -10.4, endRotY: 0.25, endRotZ: -Math.PI * 0.49, halfWidth: 2.35, halfDepth: 0.95, scale: 1.0, delay: 0.0 },
      { id: 'barricade-s2', sx: 5.9, sz: -10.6, ex: 2.8, ez: -10.3, endRotY: -0.22, endRotZ: Math.PI * 0.49, halfWidth: 2.35, halfDepth: 0.95, scale: 1.05, delay: 0.06 },
      { id: 'barricade-s3', sx: -6.4, sz: -11.6, ex: 0.0, ez: -10.9, endRotY: 0.08, endRotZ: -Math.PI * 0.48, halfWidth: 2.45, halfDepth: 0.95, scale: 0.96, delay: 0.14 },
      { id: 'barricade-s4', sx: 7.4, sz: -12.8, ex: 5.6, ez: -11.5, endRotY: -0.52, endRotZ: Math.PI * 0.47, halfWidth: 2.0, halfDepth: 1.35, scale: 1.08, delay: 0.18 },
      // North sanctum exit closure (blocking z ~ -39.0)
      { id: 'barricade-n1', sx: -5.8, sz: -39.1, ex: -2.7, ez: -39.0, endRotY: -0.18, endRotZ: -Math.PI * 0.49, halfWidth: 2.35, halfDepth: 0.95, scale: 1.02, delay: 0.05 },
      { id: 'barricade-n2', sx: 5.9, sz: -39.0, ex: 2.7, ez: -38.9, endRotY: 0.2, endRotZ: Math.PI * 0.49, halfWidth: 2.35, halfDepth: 0.95, scale: 1.0, delay: 0.12 },
      { id: 'barricade-n3', sx: 6.4, sz: -37.8, ex: 0.1, ez: -39.4, endRotY: -0.1, endRotZ: Math.PI * 0.48, halfWidth: 2.45, halfDepth: 0.95, scale: 1.06, delay: 0.2 },
      { id: 'barricade-n4', sx: -7.5, sz: -37.6, ex: -5.8, ez: -38.4, endRotY: 0.48, endRotZ: -Math.PI * 0.48, halfWidth: 2.0, halfDepth: 1.35, scale: 0.95, delay: 0.24 },
      // West & East clearing flanks (reinforcing natural perimeter barrier)
      { id: 'barricade-w1', sx: -16.8, sz: -20.5, ex: -14.8, ez: -21.0, endRotY: 1.35, endRotZ: -Math.PI * 0.49, halfWidth: 1.05, halfDepth: 2.35, scale: 1.04, delay: 0.1 },
      { id: 'barricade-w2', sx: -16.6, sz: -30.2, ex: -14.6, ez: -29.6, endRotY: 1.72, endRotZ: -Math.PI * 0.48, halfWidth: 1.05, halfDepth: 2.35, scale: 0.98, delay: 0.22 },
      { id: 'barricade-e1', sx: 16.8, sz: -20.8, ex: 14.8, ez: -21.2, endRotY: -1.42, endRotZ: Math.PI * 0.49, halfWidth: 1.05, halfDepth: 2.35, scale: 1.05, delay: 0.08 },
      { id: 'barricade-e2', sx: 16.6, sz: -30.5, ex: 14.7, ez: -29.8, endRotY: -1.68, endRotZ: Math.PI * 0.48, halfWidth: 1.05, halfDepth: 2.35, scale: 1.0, delay: 0.2 },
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
  }

  private buildDeadTrees(deadWoodMat: THREE.Material): void {
    const treePlacements: Array<[number, number, number, number]> = [
      [-12.5, 11.5, 1.1, 0.3],
      [13.5, 9.0, 1.0, 2.1],
      [-16.0, -5.0, 1.25, 1.2],
      [15.5, -7.5, 1.15, 4.0],
      [-18.5, -26.0, 1.35, 0.8],
      [18.8, -26.5, 1.25, 2.9],
      [-21.0, 4.0, 1.35, 5.1],
      [22.0, -14.0, 1.25, 1.9],
      [-11.0, 22.0, 1.1, 3.6],
      [12.5, 21.0, 1.2, 0.5],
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
    this.updateTreeMatrices(0, 0);
  }

  private updateTreeMatrices(elapsedTime: number, vegetationReaction: number): void {
    const swayAmp = 0.012 + vegetationReaction * 0.095;
    const swayFreq = 1.6 + vegetationReaction * 8.5;

    for (let i = 0; i < this.forestTrees.length; i++) {
      const t = this.forestTrees[i];
      const rotZ = t.tiltZ + Math.sin(elapsedTime * swayFreq + t.phase) * swayAmp;
      const rotX = t.tiltX + Math.cos(elapsedTime * (swayFreq * 0.8) + t.phase) * (swayAmp * 0.6);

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

    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const dist = GAME_CONFIG.worldRadius - 1.5 + Math.sin(i * 3.7) * 2.2;
      const x = Math.cos(a) * dist;
      const z = Math.sin(a) * dist;
      const scale = 2.4 + Math.abs(Math.sin(i * 1.9)) * 2.6;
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
      [-6.8, 12.0, 0.95],
      [7.4, 10.5, 1.1],
      [-13.0, -9.0, 1.35],
      [12.8, -10.0, 1.2],
      [-16.2, -28.0, 1.3],
      [16.2, -28.5, 1.25],
      [0.0, 19.5, 1.4],
      [-7.2, 18.2, 1.1],
      [7.8, 17.8, 1.15],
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

  private buildAshParticles(textures: ProceduralTextureSet): void {
    const geo = new THREE.BufferGeometry();
    this.ashPositions = new Float32Array(ASH_PARTICLE_COUNT * 3);
    this.ashSeeds = new Float32Array(ASH_PARTICLE_COUNT);

    for (let i = 0; i < ASH_PARTICLE_COUNT; i++) {
      this.ashPositions[i * 3] = (Math.random() - 0.5) * 48;
      this.ashPositions[i * 3 + 1] = 0.5 + Math.random() * 12;
      this.ashPositions[i * 3 + 2] = (Math.random() - 0.5) * 60 - 8;
      this.ashSeeds[i] = Math.random() * Math.PI * 2;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(this.ashPositions, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.16,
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
    this.group.add(this.ashPoints);
  }

  update(dt: number, elapsedTime: number, vegetationReaction = 0): void {
    // Flicker brazier lights organically without allocating objects
    for (let i = 0; i < this.torches.length; i++) {
      const t = this.torches[i];
      const wave =
        Math.sin(elapsedTime * 7.3 + t.phase) * 0.12 +
        Math.sin(elapsedTime * 13.7 + t.phase * 1.7) * 0.08;
      t.light.intensity = t.baseIntensity * (1 + wave);
      const scale = 1 + wave * 0.45;
      t.flameMesh.scale.set(scale, 1.35 + wave * 0.5, scale);
    }

    // Sway surrounding forest trees gently in breeze, and violently during Vorgrath's Cena 5 roar
    this.updateTreeMatrices(elapsedTime, vegetationReaction);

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

      if (y > 13.5) {
        y = 0.4;
        x = (Math.sin(seed * 19.3 + elapsedTime) * 0.5) * 44;
      }
      this.ashPositions[idx] = x;
      this.ashPositions[idx + 1] = y;
      this.ashPositions[idx + 2] = z;
    }
    posAttr.needsUpdate = true;
  }

  dispose(): void {
    for (const geo of this.geometries) {
      geo.dispose();
    }
    for (const mat of this.materials) {
      mat.dispose();
    }
  }
}
