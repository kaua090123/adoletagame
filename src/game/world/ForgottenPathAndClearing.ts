import * as THREE from 'three';
import { GAME_CONFIG, type WorldObstacle } from '../config';
import { forgottenPathCenterX, terrainHeightAt } from '../math';
import { createWorldBoxGeometry, type ProceduralTextureSet } from '../engine/TextureFactory';

export interface PathLoreNoteTarget {
  id: string;
  kind: 'lore_note';
  label: string;
  x: number;
  z: number;
  radius: number;
  noteTitle: string;
  noteBody: string;
}

export class ForgottenPathAndClearing {
  readonly group = new THREE.Group();
  readonly obstacles: WorldObstacle[] = [];
  readonly interactables: PathLoreNoteTarget[] = [];

  private readonly unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly unitCylGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
  private readonly stoneMat: THREE.MeshStandardMaterial;
  private readonly darkStoneMat: THREE.MeshStandardMaterial;
  private readonly runeStoneMat: THREE.MeshStandardMaterial;
  private readonly charredWoodMat: THREE.MeshStandardMaterial;
  private readonly clothTatteredMat: THREE.MeshStandardMaterial;
  private readonly rustIronMat: THREE.MeshStandardMaterial;
  private readonly runeGlowMat = new THREE.MeshStandardMaterial({
    color: 0x6ea8c9,
    emissive: 0x3f7fa6,
    emissiveIntensity: 1.45,
    roughness: 0.35,
  });

  private readonly runeMeshes: THREE.Mesh[] = [];

  constructor(private readonly barkMat: THREE.Material, textures?: ProceduralTextureSet) {
    const px = textures?.pixelWorld;
    this.stoneMat = new THREE.MeshStandardMaterial({
      color: textures ? 0xb4bcc8 : 0x2f343f,
      map: textures?.stoneAlbedo ?? null,
      bumpMap: textures?.stoneBump ?? null,
      bumpScale: 0.04,
      roughness: 0.94,
      metalness: 0.08,
      flatShading: true,
    });
    this.darkStoneMat = new THREE.MeshStandardMaterial({
      color: textures ? 0x7c8396 : 0x1d2029,
      map: textures?.stoneAlbedo ?? null,
      bumpMap: textures?.stoneBump ?? null,
      bumpScale: 0.04,
      roughness: 0.96,
      metalness: 0.1,
      flatShading: true,
    });
    this.runeStoneMat = new THREE.MeshStandardMaterial({
      color: px ? 0xaebad0 : 0x242836,
      map: px?.runeStoneAlbedo ?? textures?.stoneAlbedo ?? null,
      bumpMap: textures?.stoneBump ?? null,
      bumpScale: 0.05,
      roughness: 0.9,
      metalness: 0.12,
      flatShading: true,
    });
    this.charredWoodMat = new THREE.MeshStandardMaterial({
      color: textures ? 0x826f60 : 0x261d17,
      map: textures?.barkAlbedo ?? null,
      roughness: 0.92,
      flatShading: true,
    });
    this.clothTatteredMat = new THREE.MeshStandardMaterial({
      color: px ? 0xc2b8ae : 0x3b3532,
      map: px?.clothTatteredAlbedo ?? null,
      roughness: 0.95,
      flatShading: true,
    });
    this.rustIronMat = new THREE.MeshStandardMaterial({
      color: px ? 0xa38e82 : 0x423531,
      map: px?.rustIronAlbedo ?? null,
      bumpMap: textures?.ironBump ?? null,
      bumpScale: 0.03,
      roughness: 0.72,
      metalness: 0.45,
      flatShading: true,
    });
    this.buildWindingRoadAndRuins();
    this.buildExpeditionCampsAndWrecks();
    this.buildClearingRitualPerimeter();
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
    rotY = 0,
    rotZ = 0,
  ): THREE.Mesh {
    const geo = createWorldBoxGeometry(this.unitBoxGeo, w, h, d, mat, 2.4);
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    m.rotation.set(0, rotY, rotZ);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  private buildWindingRoadAndRuins(): void {
    // 1. Outskirts flagstones connecting drawbridge (z=33) to Caminho start (z=-10)
    for (let z = 31; z >= -10; z -= 3.2) {
      const cx = forgottenPathCenterX(z);
      const y = terrainHeightAt(cx, z);
      this.addBox(this.group, 4.6, 0.14, 2.2, cx, y + 0.04, z, this.stoneMat, Math.sin(z) * 0.06);
    }

    // 2. Winding "Caminho dos que Não Retornaram" trail flagstones + broken archways (z=-12..-106)
    for (let z = -12; z >= -106; z -= 3.5) {
      const cx = forgottenPathCenterX(z);
      const y = terrainHeightAt(cx, z);
      this.addBox(
        this.group,
        3.8 - ((-z - 12) / 96) * 0.9,
        0.13,
        1.9,
        cx + Math.cos(z * 0.3) * 0.28,
        y + 0.03,
        z,
        this.darkStoneMat,
        Math.sin(z * 0.5) * 0.18,
      );
    }

    // 3. Root-Choked Ruined Archways along the gorge
    for (const archZ of [-22, -52, -84]) {
      const ax = forgottenPathCenterX(archZ);
      const ay = terrainHeightAt(ax, archZ);
      const leftX = ax - 4.4;
      const rightX = ax + 4.4;
      this.addBox(this.group, 1.5, 5.2, 1.5, leftX, terrainHeightAt(leftX, archZ) + 2.4, archZ, this.stoneMat);
      this.addBox(this.group, 1.5, 5.2, 1.5, rightX, terrainHeightAt(rightX, archZ) + 2.4, archZ, this.stoneMat);
      this.addBox(this.group, 10.2, 1.1, 1.4, ax, ay + 5.1, archZ, this.darkStoneMat, 0, archZ === -52 ? 0.08 : -0.05);
      // Twisted creeping roots hugging pillars
      this.addBox(this.group, 0.5, 4.4, 0.5, leftX + 0.6, ay + 2.0, archZ + 0.4, this.barkMat, 0.2, 0.18);
      this.addBox(this.group, 0.5, 4.0, 0.5, rightX - 0.6, ay + 1.8, archZ - 0.4, this.barkMat, -0.2, -0.15);
      this.obstacles.push({ kind: 'box', id: `path-arch-l-${archZ}`, x: leftX, z: archZ, halfWidth: 0.85, halfDepth: 0.85 });
      this.obstacles.push({ kind: 'box', id: `path-arch-r-${archZ}`, x: rightX, z: archZ, halfWidth: 0.85, halfDepth: 0.85 });
    }

    // 4. 3 Glowing Rune Monoliths flanking the trail
    for (const [idx, rz, side] of [
      [1, -34, -1],
      [2, -68, 1],
      [3, -98, -1],
    ] as const) {
      const rx = forgottenPathCenterX(rz) + side * 4.8;
      const ry = terrainHeightAt(rx, rz);
      const mono = new THREE.Group();
      mono.position.set(rx, ry, rz);
      this.addBox(mono, 1.25, 4.2, 0.9, 0, 2.0, 0, this.runeStoneMat, side * 0.2, side * 0.06);
      const rune = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.8, 0.96), this.runeGlowMat);
      rune.position.y = 2.2;
      mono.add(rune);
      this.runeMeshes.push(rune);
      this.group.add(mono);
      this.obstacles.push({ kind: 'box', id: `path-rune-mono-${idx}`, x: rx, z: rz, halfWidth: 0.72, halfDepth: 0.65 });
    }

    // 5. Claw-scarred gnarled trunks & half-buried stone statues framing the dread corridor
    for (let i = 0; i < 16; i++) {
      const z = -16 - i * 5.8;
      const side = i % 2 === 0 ? -1 : 1;
      const tx = forgottenPathCenterX(z) + side * (6.8 + (i % 3) * 1.4);
      const ty = terrainHeightAt(tx, z);

      const trunk = new THREE.Mesh(this.unitCylGeo, this.barkMat);
      trunk.scale.set(0.55, 5.2 + (i % 4) * 1.1, 0.55);
      trunk.position.set(tx, ty + 2.4, z);
      trunk.rotation.z = -side * 0.14;
      trunk.castShadow = true;
      this.group.add(trunk);
      this.obstacles.push({ kind: 'circle', id: `path-scar-trunk-${i}`, x: tx, z, radius: 0.68 });
    }

    for (const [idx, sz, side] of [
      [1, -28, 1],
      [2, -60, -1],
      [3, -90, 1],
    ] as const) {
      const sx = forgottenPathCenterX(sz) + side * 4.3;
      const sy = terrainHeightAt(sx, sz);
      const st = new THREE.Group();
      st.position.set(sx, sy, sz);
      st.rotation.set(0.32, side * 0.5, side * 0.25);
      this.addBox(st, 1.1, 2.1, 0.85, 0, 0.65, 0, this.stoneMat);
      this.addBox(st, 0.65, 0.65, 0.65, 0, 1.95, 0, this.stoneMat);
      this.group.add(st);
      this.obstacles.push({ kind: 'circle', id: `path-buried-statue-${idx}`, x: sx, z: sz, radius: 0.85 });
    }
  }

  private buildExpeditionCampsAndWrecks(): void {
    // 3 Abandoned Expedition Camps with dead campfires, tattered tents & readable Lore Notes
    const camps: {
      id: string;
      z: number;
      side: number;
      title: string;
      body: string;
    }[] = [
      {
        id: 'path-camp-1',
        z: -18,
        side: -1,
        title: 'DIÁRIO DA PRIMEIRA EXPEDIÇÃO',
        body: '“Dia 2: A Ponte Levadiça ficou para trás e o nevoeiro aqui parece ter peso próprio. Os cavalos recusaram avançar depois do arco partido.”',
      },
      {
        id: 'path-camp-2',
        z: -56,
        side: 1,
        title: 'ORDEM DO CAPITÃO DESAPARECIDO',
        body: '“Dia 4: Os galhos não balançam com o vento — eles nos observam. Se encontrarem a clareira ao norte, mantenham o escudo erguido diante da grande árvore.”',
      },
      {
        id: 'path-camp-3',
        z: -94,
        side: -1,
        title: 'ÚLTIMO BILHETE ENSANGRUENTADO',
        body: '“Ela não é feita de madeira. As pedras ao redor da árvore respiram quando alguém pisa no círculo. Não há volta pelo mesmo caminho.”',
      },
    ];

    for (const c of camps) {
      const cx = forgottenPathCenterX(c.z) + c.side * 4.4;
      const cy = terrainHeightAt(cx, c.z);
      const cg = new THREE.Group();
      cg.position.set(cx, cy, c.z);

      // Dead campfire (charred logs + grey ash ring, no bright fire)
      this.addBox(cg, 1.1, 0.14, 1.1, 0, 0.06, 0, this.darkStoneMat);
      this.addBox(cg, 0.85, 0.14, 0.16, 0, 0.16, 0, this.charredWoodMat, 0.5);
      this.addBox(cg, 0.85, 0.14, 0.16, 0, 0.16, 0, this.charredWoodMat, -0.6);

      // Collapsed tattered tent
      this.addBox(cg, 2.2, 1.1, 1.8, c.side * 1.4, 0.45, -0.8, this.clothTatteredMat, 0.2, c.side * 0.35);
      this.group.add(cg);

      this.obstacles.push({ kind: 'circle', id: `${c.id}-tent`, x: cx + c.side * 1.4, z: c.z - 0.8, radius: 1.0 });
      this.interactables.push({
        id: c.id,
        kind: 'lore_note',
        label: '[E] Examinar Acampamento Abandonado',
        x: cx,
        z: c.z,
        radius: 2.9,
        noteTitle: c.title,
        noteBody: c.body,
      });
    }

    // 2 Wrecked Wagons + Planted Broken Swords/Shields along path
    for (const [idx, wz, side] of [
      [1, -40, 1],
      [2, -78, -1],
    ] as const) {
      const wx = forgottenPathCenterX(wz) + side * 4.2;
      const wy = terrainHeightAt(wx, wz);
      const wg = new THREE.Group();
      wg.position.set(wx, wy, wz);
      wg.rotation.set(0.18, side * 0.42, -side * 0.24);
      this.addBox(wg, 2.9, 0.85, 1.6, 0, 0.55, 0, this.charredWoodMat);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.18, 10), this.charredWoodMat);
      wheel.rotation.z = Math.PI * 0.5;
      wheel.position.set(1.2, 0.2, 0.9);
      wg.add(wheel);
      this.group.add(wg);
      this.obstacles.push({ kind: 'box', id: `path-wreck-wagon-${idx}`, x: wx, z: wz, halfWidth: 1.5, halfDepth: 1.0 });
    }

    // Planted broken swords & shields of fallen warriors
    for (let i = 0; i < 8; i++) {
      const z = -20 - i * 10.2;
      const sx = forgottenPathCenterX(z) + (i % 2 === 0 ? -2.9 : 2.9);
      const sy = terrainHeightAt(sx, z);
      const blade = new THREE.Mesh(
        createWorldBoxGeometry(this.unitBoxGeo, 0.08, 1.25, 0.16, this.rustIronMat, 1.0),
        this.rustIronMat,
      );
      blade.scale.set(0.08, 1.25, 0.16);
      blade.position.set(sx, sy + 0.5, z);
      blade.rotation.set(0.22, i * 0.7, -0.18);
      blade.castShadow = true;
      this.group.add(blade);
      if (i % 2 === 1) {
        const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 8), this.rustIronMat);
        shield.position.set(sx + 0.45, sy + 0.15, z + 0.2);
        shield.rotation.set(0.95, 0.3, 0.2);
        this.group.add(shield);
      }
    }
  }

  private buildClearingRitualPerimeter(): void {
    const ax = GAME_CONFIG.boss.arenaX;
    const az = GAME_CONFIG.boss.arenaZ;
    const ay = terrainHeightAt(ax, az);

    // Inner ritual stone ring around disguised colossal tree (radius 7.6m — flat steppable stones)
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const rx = ax + Math.cos(ang) * 7.6;
      const rz = az + Math.sin(ang) * 7.6;
      this.addBox(this.group, 1.4, 0.16, 0.95, rx, ay + 0.05, rz, this.darkStoneMat, -ang);
    }

    // Perimeter Monoliths & Heavy Boulders framing the 22.5m clearing
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2 + 0.28;
      // Leave clean entrance gap on south & north corridors
      if (Math.abs(Math.sin(ang)) > 0.88 && Math.abs(Math.cos(ang)) < 0.32) continue;
      const bx = ax + Math.cos(ang) * 21.8;
      const bz = az + Math.sin(ang) * 21.8;
      const by = terrainHeightAt(bx, bz);
      if (i % 2 === 0) {
        this.addBox(this.group, 1.5, 4.6, 1.2, bx, by + 2.1, bz, this.darkStoneMat, -ang, 0.05);
      } else {
        const boulder = new THREE.Mesh(new THREE.DodecahedronGeometry(1.45, 0), this.stoneMat);
        boulder.position.set(bx, by + 0.85, bz);
        boulder.scale.set(1.2, 0.9, 1.0);
        boulder.castShadow = true;
        this.group.add(boulder);
      }
      this.obstacles.push({ kind: 'circle', id: `clearing-rim-stone-${i}`, x: bx, z: bz, radius: 1.35 });
    }

    // Two dead campfires near South entrance of clearing
    for (const cx of [-7.5, 7.5]) {
      const cz = az + 17.5;
      const cy = terrainHeightAt(cx, cz);
      this.addBox(this.group, 1.15, 0.14, 1.15, cx, cy + 0.05, cz, this.darkStoneMat);
      this.addBox(this.group, 0.85, 0.15, 0.16, cx, cy + 0.15, cz, this.charredWoodMat, 0.7);
    }
  }

  update(elapsedTime: number): void {
    const pulse = 1.05 + Math.sin(elapsedTime * 2.1) * 0.38;
    this.runeGlowMat.emissiveIntensity = pulse;
  }
}
