import * as THREE from 'three';
import { normalizeAngle } from '../math';

export type BillboardDirection = 'front' | 'front_side' | 'side' | 'back_side' | 'back';
export type SpriteViewElevation = 'level' | 'top';

export type WarriorSpritePose =
  | 'idle0'
  | 'idle1'
  | 'idle2'
  | 'walk0'
  | 'walk1'
  | 'walk2'
  | 'walk3'
  | 'jump'
  | 'dodge'
  | 'dodge0'
  | 'dodge1'
  | 'dodge2'
  | 'block'
  | 'attack1'
  | 'attack2'
  | 'heavy'
  | 'special'
  | 'hurt'
  | 'dead';

export type VorgrathSpritePose =
  | 'idle0'
  | 'idle1'
  | 'walk0'
  | 'walk1'
  | 'roar'
  | 'windup'
  | 'slam'
  | 'throw'
  | 'hurt'
  | 'dead';

export type SentinelSpritePose =
  | 'idle'
  | 'walk0'
  | 'walk1'
  | 'telegraph'
  | 'slam'
  | 'hurt'
  | 'dead';

export type SpecterSpriteState = 'idle' | 'chase' | 'windup' | 'strike' | 'cooldown';

const SPRITE_SIZE = 64;

const _spriteWorldPos = new THREE.Vector3();
const _tempQuat = new THREE.Quaternion();
const _tempEuler = new THREE.Euler();

/**
 * Computes 8-way facing direction ('front' | 'front_side' | 'side' | 'back_side' | 'back')
 * + horizontal mirror flag relative to camera.
 *
 * Coordinate convention: all side/diagonal sprites are authored facing screen RIGHT (+X).
 * When the entity faces right (+PI/2) relative to a camera looking down -Z (toCamYaw = 0),
 * rel = normalizeAngle(0 - PI/2) = -PI/2 < 0 -> flipX must be false.
 * When the entity faces left (-PI/2), rel = +PI/2 > 0 -> flipX must be true.
 */
export function resolveBillboardDirection(
  entityYaw: number,
  worldX: number,
  worldZ: number,
  camX: number,
  camZ: number,
): { dir: BillboardDirection; flipX: boolean } {
  const toCamYaw = Math.atan2(camX - worldX, camZ - worldZ);
  const rel = normalizeAngle(toCamYaw - entityYaw);
  const absRel = Math.abs(rel);
  if (absRel <= Math.PI * 0.16) {
    return { dir: 'front', flipX: false };
  }
  if (absRel <= Math.PI * 0.37) {
    return { dir: 'front_side', flipX: rel > 0 };
  }
  if (absRel <= Math.PI * 0.63) {
    return { dir: 'side', flipX: rel > 0 };
  }
  if (absRel <= Math.PI * 0.84) {
    return { dir: 'back_side', flipX: rel > 0 };
  }
  return { dir: 'back', flipX: false };
}

/**
 * Orients a 2D sprite plane around Y so it faces the camera horizontally
 * (with optional slight backward X tilt for top-down elevated camera angles).
 */
export function orientBillboardY(
  mesh: THREE.Object3D,
  cameraPos: THREE.Vector3,
  flipX = false,
  baseScaleX = 1,
  pitchTilt = 0,
): void {
  mesh.getWorldPosition(_spriteWorldPos);
  const yaw = Math.atan2(cameraPos.x - _spriteWorldPos.x, cameraPos.z - _spriteWorldPos.z);
  mesh.rotation.order = 'YXZ';
  if (mesh.parent) {
    const parentWorldQuat = mesh.parent.getWorldQuaternion(_tempQuat);
    const parentYawEuler = _tempEuler.setFromQuaternion(parentWorldQuat, 'YXZ');
    mesh.rotation.set(-pitchTilt, yaw - parentYawEuler.y, 0);
  } else {
    mesh.rotation.set(-pitchTilt, yaw, 0);
  }
  mesh.scale.x = (flipX ? -1 : 1) * baseScaleX;
}

/**
 * Keeps Three.js directional shadow map silhouettes aligned with pixel-art alpha cutouts
 * instead of casting solid rectangular plane shadows.
 */
export function syncSpriteShadowMaterial(mesh: THREE.Mesh, tex: THREE.Texture): void {
  const existing = mesh.customDepthMaterial as THREE.MeshDepthMaterial | undefined;
  if (!existing) {
    mesh.customDepthMaterial = new THREE.MeshDepthMaterial({
      depthPacking: THREE.RGBADepthPacking,
      map: tex,
      alphaTest: 0.5,
    });
    return;
  }
  if (existing.map !== tex) {
    existing.map = tex;
    existing.needsUpdate = true;
  }
}

// ---------------- 64x64 Pixel Grid Painter Helpers ----------------

class PixelGrid {
  readonly data: (string | null)[];

  constructor(readonly size = SPRITE_SIZE) {
    this.data = new Array<string | null>(size * size).fill(null);
  }

  px(x: number, y: number, color: string): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= this.size || iy < 0 || iy >= this.size) return;
    this.data[iy * this.size + ix] = color;
  }

  clearPx(x: number, y: number): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= this.size || iy < 0 || iy >= this.size) return;
    this.data[iy * this.size + ix] = null;
  }

  rect(x: number, y: number, w: number, h: number, color: string): void {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        this.px(x + dx, y + dy, color);
      }
    }
  }

  ditherRect(x: number, y: number, w: number, h: number, c1: string, c2: string): void {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        this.px(x + dx, y + dy, (dx + dy) % 2 === 0 ? c1 : c2);
      }
    }
  }

  line(x0: number, y0: number, x1: number, y1: number, color: string, thickness = 1): void {
    let ix0 = Math.round(x0);
    let iy0 = Math.round(y0);
    const ix1 = Math.round(x1);
    const iy1 = Math.round(y1);
    const dx = Math.abs(ix1 - ix0);
    const dy = -Math.abs(iy1 - iy0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx + dy;
    while (true) {
      if (thickness <= 1) {
        this.px(ix0, iy0, color);
      } else {
        this.rect(ix0 - Math.floor(thickness / 2), iy0 - Math.floor(thickness / 2), thickness, thickness, color);
      }
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        ix0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        iy0 += sy;
      }
    }
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, color: string): void {
    const minX = Math.floor(cx - rx);
    const maxX = Math.ceil(cx + rx);
    const minY = Math.floor(cy - ry);
    const maxY = Math.ceil(cy + ry);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const nx = (x - cx) / Math.max(0.5, rx);
        const ny = (y - cy) / Math.max(0.5, ry);
        if (nx * nx + ny * ny <= 1.0) {
          this.px(x, y, color);
        }
      }
    }
  }

  clearEllipse(cx: number, cy: number, rx: number, ry: number): void {
    const minX = Math.floor(cx - rx);
    const maxX = Math.ceil(cx + rx);
    const minY = Math.floor(cy - ry);
    const maxY = Math.ceil(cy + ry);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const nx = (x - cx) / Math.max(0.5, rx);
        const ny = (y - cy) / Math.max(0.5, ry);
        if (nx * nx + ny * ny <= 1.0) {
          this.clearPx(x, y);
        }
      }
    }
  }

  /** Helper that scales a 32x32 design command cleanly to 64x64 grid coordinates. */
  rect2(x: number, y: number, w: number, h: number, color: string): void {
    this.rect(x * 2, y * 2, w * 2, h * 2, color);
  }

  line2(x0: number, y0: number, x1: number, y1: number, color: string): void {
    this.line(x0 * 2, y0 * 2, x1 * 2, y1 * 2, color, 2);
  }

  ellipse2(cx: number, cy: number, rx: number, ry: number, color: string): void {
    this.ellipse(cx * 2, cy * 2, rx * 2, ry * 2, color);
  }

  clearEllipse2(cx: number, cy: number, rx: number, ry: number): void {
    this.clearEllipse(cx * 2, cy * 2, rx * 2, ry * 2);
  }

  px2(x: number, y: number, color: string): void {
    this.rect(x * 2, y * 2, 2, 2, color);
  }

  addOutline(outlineColor = '#0b0c12'): void {
    const copy = this.data.slice();
    const s = this.size;
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        if (copy[y * s + x] !== null) continue;
        const hasNeighbor =
          (x > 0 && copy[y * s + (x - 1)] !== null) ||
          (x < s - 1 && copy[y * s + (x + 1)] !== null) ||
          (y > 0 && copy[(y - 1) * s + x] !== null) ||
          (y < s - 1 && copy[(y + 1) * s + x] !== null);
        if (hasNeighbor) {
          this.data[y * s + x] = outlineColor;
        }
      }
    }
  }

  toTexture(): THREE.Texture {
    if (typeof document === 'undefined') {
      return createFallbackDataTexture();
    }
    const canvas = document.createElement('canvas');
    canvas.width = this.size;
    canvas.height = this.size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return createFallbackDataTexture();
    }
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, this.size, this.size);
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        const col = this.data[y * this.size + x];
        if (col) {
          ctx.fillStyle = col;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.anisotropy = 1;
    tex.needsUpdate = true;
    return tex;
  }
}

function createFallbackDataTexture(): THREE.DataTexture {
  const data = new Uint8Array([200, 200, 200, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

class PixelSpriteCache {
  private readonly cache = new Map<string, THREE.Texture>();

  getOrCreate(key: string, builder: () => PixelGrid, outlineColor = '#0b0c12'): THREE.Texture {
    const existing = this.cache.get(key);
    if (existing) return existing;
    const grid = builder();
    if (outlineColor) {
      grid.addOutline(outlineColor);
    }
    const tex = grid.toTexture();
    this.cache.set(key, tex);
    return tex;
  }
}

const spriteCache = new PixelSpriteCache();

// ---------------- 1. WARRIOR 64x64 SPRITES (8-WAY + TOP-DOWN + IDLE/DODGE/ATTACK FRAMES) ----------------

export function getWarriorSpriteTexture(
  dir: BillboardDirection,
  pose: WarriorSpritePose,
  weapon: 'sword' | 'hammer',
  elev: SpriteViewElevation = 'level',
): THREE.Texture {
  const normPose = pose === 'dodge' ? 'dodge1' : pose;
  const key = `warrior64:${elev}:${dir}:${normPose}:${weapon}`;
  return spriteCache.getOrCreate(key, () => {
    const g = new PixelGrid(64);

    const steelShadow = '#232833';
    const steelDk = '#323947';
    const steelMd = '#576378';
    const steelLt = '#8e9db5';
    const steelHi = '#c2cedf';
    const bronze = '#a8844c';
    const bronzeLt = '#e2be75';
    const leatherDk = '#2b1e16';
    const leather = '#453124';
    const cloakDk = '#141822';
    const cloakMd = '#232b3d';
    const cloakHi = '#323e56';
    const visor = '#ff8c42';
    const visorHi = '#ffe29a';
    const bladeDk = '#7d8a9c';
    const blade = '#d4deed';
    const bladeEdge = '#ffffff';
    const hammerStone = '#5e5a53';
    const hammerStoneLt = '#878278';
    const hammerRune = '#ff9c38';
    const slashGold = '#ffd78a';
    const slashWhite = '#fff7e0';
    const slashEmber = '#ff6b2b';

    const drawWeapon64 = (
      hx: number,
      hy: number,
      tx: number,
      ty: number,
      glowing = false,
    ) => {
      if (weapon === 'sword') {
        g.line(hx, hy, tx, ty, bladeDk, 3);
        g.line(hx, hy - 1, tx, ty - 1, blade, 2);
        g.line(hx + 1, hy - 1, tx, ty - 1, bladeEdge, 1);
        const cx = Math.round(hx + (tx - hx) * 0.14);
        const cy = Math.round(hy + (ty - hy) * 0.14);
        g.rect(cx - 2, cy - 2, 5, 5, bronze);
        g.px(cx, cy, bronzeLt);
        g.rect(hx - 2, hy - 1, 3, 3, leather);
      } else {
        g.line(hx, hy, tx, ty, leather, 3);
        g.line(hx, hy, tx, ty, '#664a35', 1);
        const mx = Math.round(tx - (tx - hx) * 0.12);
        const my = Math.round(ty - (ty - hy) * 0.12);
        g.rect(mx - 6, my - 5, 12, 10, hammerStone);
        g.rect(mx - 5, my - 4, 10, 4, hammerStoneLt);
        g.rect(mx - 3, my - 1, 6, 3, glowing ? '#ffd978' : hammerRune);
        g.px(mx, my, '#ffffff');
      }
    };

    const drawDodge64 = (stage: 'dodge0' | 'dodge1' | 'dodge2', isTop: boolean) => {
      const f = stage === 'dodge0' ? 0 : stage === 'dodge1' ? 1 : 2;
      if (f === 0) {
        // Dive into forward shoulder tuck + dust burst behind boots
        g.ellipse(34, 41, 14, 9, cloakDk);
        g.ellipse(32, 40, 11, 7, cloakMd);
        g.ellipse(41, 36, 8, 8, steelDk);
        g.ellipse(42, 35, 6, 5, steelMd);
        g.rect(42, 32, 6, 2, bronzeLt);
        g.rect(46, 36, 4, 2, visor);
        // Trailing legs & dust kick
        g.line(23, 45, 13, 49, leather, 4);
        g.rect(11, 47, 5, 5, steelDk);
        g.ellipse(11, 53, 5, 2, '#5a5047');
        g.px(8, 50, '#85786c');
        g.px(16, 52, '#85786c');
        if (!isTop) drawWeapon64(34, 42, 21, 34);
      } else if (f === 1) {
        // Full compact airborne tumble with swirling steel + cape halo
        g.ellipse(32, 37, 13, 13, cloakDk);
        g.ellipse(31, 35, 10, 10, cloakMd);
        g.ellipse(34, 36, 8, 8, steelDk);
        g.ellipse(33, 34, 6, 6, steelMd);
        g.rect(31, 29, 6, 3, steelLt);
        g.rect(35, 31, 4, 2, bronzeLt);
        // Kinetic roll arc
        g.line(18, 28, 28, 20, '#8596b3', 2);
        g.line(28, 20, 44, 24, '#cbd5e6', 2);
        g.line(44, 46, 26, 51, cloakHi, 2);
        g.ellipse(22, 53, 8, 2, '#594e45');
        g.px(16, 51, '#9c8c7e');
        g.px(44, 52, '#7d7065');
      } else {
        // Uncoil landing crouch ready to spring
        g.ellipse(26, 42, 13, 9, cloakDk);
        g.ellipse(28, 40, 10, 7, cloakMd);
        g.rect(24, 34, 15, 13, steelDk);
        g.rect(26, 35, 11, 8, steelMd);
        g.rect(37, 41, 8, 12, leather); // planted front boot
        g.rect(36, 49, 10, 5, steelDk);
        g.rect(22, 46, 10, 6, steelDk);
        // Helmet & visor snapping forward
        g.rect(30, 22, 12, 11, steelMd);
        g.rect(32, 22, 8, 3, steelLt);
        g.rect(34, 20, 5, 2, bronzeLt);
        g.rect(38, 27, 4, 2, visor);
        drawWeapon64(36, 39, 51, 35);
        g.line(13, 53, 32, 53, '#5e534a', 2);
      }
    };

    if (pose === 'dead') {
      g.ellipse(31, 51, 23, 6, cloakDk);
      g.rect(14, 47, 28, 7, steelDk);
      g.rect(19, 45, 16, 6, steelMd);
      g.rect(39, 43, 10, 9, steelMd);
      g.rect(41, 43, 6, 2, bronze);
      g.px(45, 47, '#8f2419');
      g.rect(8, 51, 10, 4, leather);
      drawWeapon64(24, 53, 47, 56);
      return g;
    }

    if (normPose === 'dodge0' || normPose === 'dodge1' || normPose === 'dodge2') {
      drawDodge64(normPose, elev === 'top');
      return g;
    }

    const isAttack =
      normPose === 'attack1' ||
      normPose === 'attack2' ||
      normPose === 'heavy' ||
      normPose === 'special';

    // ---------------- TOP-DOWN ELEVATION SPRITES ----------------
    if (elev === 'top') {
      const bob = normPose === 'idle1' ? 1 : normPose === 'idle2' ? -1 : 0;
      const step =
        normPose === 'walk0' ? 4 : normPose === 'walk1' ? 2 : normPose === 'walk2' ? -4 : normPose === 'walk3' ? -2 : 0;

      // Determine overhead forward angle in canvas coordinates:
      // front faces down (+Y), side faces right (+X), back faces up (-Y)
      const aimAngle =
        dir === 'front'
          ? Math.PI * 0.5
          : dir === 'front_side'
            ? Math.PI * 0.25
            : dir === 'side'
              ? 0
              : dir === 'back_side'
                ? -Math.PI * 0.25
                : -Math.PI * 0.5;
      const fx = Math.cos(aimAngle);
      const fy = Math.sin(aimAngle);
      const rx = -fy; // warrior's right side vector in canvas
      const ry = fx;

      const cx = 32;
      const cy = 33 + bob;

      // Flowing cape fanned behind shoulders
      g.ellipse(cx - fx * 11, cy - fy * 11, 13, 12, cloakDk);
      g.ellipse(cx - fx * 8, cy - fy * 8, 10, 9, cloakMd);
      g.ellipse(cx - fx * 5, cy - fy * 6, 6, 5, cloakHi);

      // Stepping boots peeking out from beneath torso
      g.ellipse(cx + fx * (4 + step) - rx * 6, cy + fy * (4 + step) - ry * 6, 4, 4, leather);
      g.ellipse(cx + fx * (4 - step) + rx * 6, cy + fy * (4 - step) + ry * 6, 4, 4, steelDk);

      // Broad armored shoulders & chestplate seen from above
      g.ellipse(cx, cy, 13, 10, steelDk);
      g.ellipse(cx + rx * 10, cy + ry * 10, 6, 5, steelMd);
      g.ellipse(cx - rx * 10, cy - ry * 10, 6, 5, steelMd);
      g.ellipse(cx + rx * 10 + fx * 1, cy + ry * 10 + fy * 1, 3, 3, steelLt);
      g.ellipse(cx - rx * 10 + fx * 1, cy - ry * 10 + fy * 1, 3, 3, steelLt);

      // Shield or Guard arm
      if (normPose === 'block') {
        g.ellipse(cx + fx * 12, cy + fy * 12, 9, 5, steelMd);
        g.ellipse(cx + fx * 12, cy + fy * 12, 6, 3, bronze);
      } else {
        g.ellipse(cx - rx * 12 + fx * 4, cy - ry * 12 + fy * 4, 4, 6, steelDk);
        g.ellipse(cx - rx * 13 + fx * 5, cy - ry * 13 + fy * 5, 2, 4, bronze);
      }

      // Helmet crown & golden crest seen from above
      g.ellipse(cx + fx * 2, cy + fy * 2, 8, 8, steelMd);
      g.ellipse(cx + fx * 2, cy + fy * 2, 6, 6, steelLt);
      g.line(cx - fx * 3, cy - fy * 3, cx + fx * 6, cy + fy * 6, bronze, 3);
      g.line(cx - fx * 1, cy - fy * 1, cx + fx * 5, cy + fy * 5, bronzeLt, 1);
      if (dir !== 'back' && dir !== 'back_side') {
        g.rect(Math.round(cx + fx * 7 - 2), Math.round(cy + fy * 7 - 1), 4, 2, visor);
      }

      // Weapon + dynamic overhead slash arcs
      if (isAttack) {
        const arcColor =
          normPose === 'special' ? slashEmber : normPose === 'heavy' ? '#ff8240' : slashGold;
        const reach = normPose === 'heavy' || normPose === 'special' ? 24 : 20;
        const sweepStart = aimAngle - (normPose === 'attack2' ? -1.1 : 1.15);
        const sweepEnd = aimAngle + (normPose === 'attack2' ? -1.1 : 1.15);
        // Weapon extended on finish side
        const wAngle = normPose === 'attack2' ? aimAngle - 0.55 : aimAngle + 0.55;
        drawWeapon64(
          cx + rx * 6 + fx * 4,
          cy + ry * 6 + fy * 4,
          cx + Math.cos(wAngle) * reach,
          cy + Math.sin(wAngle) * reach,
          normPose === 'heavy' || normPose === 'special',
        );
        // Sweeping pixel arc around player in top-down plane
        const steps = 14;
        for (let i = 0; i < steps; i++) {
          const t0 = sweepStart + (sweepEnd - sweepStart) * (i / steps);
          const t1 = sweepStart + (sweepEnd - sweepStart) * ((i + 1) / steps);
          const rArc = reach + 2;
          g.line(
            cx + Math.cos(t0) * rArc,
            cy + Math.sin(t0) * rArc,
            cx + Math.cos(t1) * rArc,
            cy + Math.sin(t1) * rArc,
            i > steps - 4 ? slashWhite : arcColor,
            i > steps - 5 ? 3 : 2,
          );
        }
      } else if (normPose === 'hurt') {
        g.line(cx + 8, cy - 12, cx + 18, cy - 20, '#ff6830', 2);
        g.px(cx + 15, cy - 17, '#fff2b8');
      } else {
        drawWeapon64(
          cx + rx * 10 + fx * 3,
          cy + ry * 10 + fy * 3,
          cx + rx * 12 + fx * 15,
          cy + ry * 12 + fy * 15,
        );
      }

      return g;
    }

    // ---------------- LEVEL CAMERA 64x64 SPRITES ----------------
    if (normPose === 'hurt') {
      const lean = dir === 'side' || dir === 'front_side' || dir === 'back_side' ? -4 : 0;
      g.rect(18 + lean, 28, 22, 23, cloakDk);
      g.rect(20 + lean, 30, 16, 18, cloakMd);
      g.rect(20 + lean, 44, 7, 13, leather);
      g.rect(32 + lean, 44, 7, 13, steelDk);
      g.rect(20 + lean, 27, 20, 18, steelDk);
      g.rect(22 + lean, 29, 16, 11, steelMd);
      g.rect(16 + lean, 28, 6, 8, steelMd);
      g.rect(40 + lean, 30, 6, 8, steelMd);
      g.rect(23 + lean, 11, 16, 14, steelMd);
      g.rect(25 + lean, 11, 12, 4, steelLt);
      g.rect(27 + lean, 18, 8, 2, '#ff4526');
      g.rect(12 + lean, 35, 8, 12, steelDk);
      g.line(42 + lean, 21, 53 + lean, 11, '#ff6830', 2);
      g.px2(23 + lean / 2, 8, '#fff0b3');
      g.px2(27 + lean / 2, 10, '#ff8e3b');
      return g;
    }

    const bob =
      normPose === 'idle1' ? 1 :
      normPose === 'idle2' ? 2 :
      normPose === 'walk1' || normPose === 'walk3' ? 1 :
      normPose === 'jump' ? -4 :
      normPose === 'heavy' || normPose === 'special' ? 2 : 0;

    const legSpread =
      normPose === 'walk0' ? 6 :
      normPose === 'walk1' ? 2 :
      normPose === 'walk2' ? -6 :
      normPose === 'walk3' ? -2 :
      normPose === 'attack1' || normPose === 'heavy' ? 4 :
      normPose === 'attack2' ? -4 : 0;

    const cloakSway =
      normPose === 'idle2' ? 2 :
      normPose === 'walk0' || normPose === 'walk2' || isAttack ? 4 : 0;

    // 1. SIDE & FRONT_SIDE / BACK_SIDE (All authored facing RIGHT +X so flipX = rel > 0 works identically!)
    if (dir === 'side' || dir === 'front_side' || dir === 'back_side') {
      const isDiagFront = dir === 'front_side';
      const isDiagBack = dir === 'back_side';
      const torsoW = dir === 'side' ? 14 : 18;
      const torsoX = dir === 'side' ? 25 : 23;

      // Flowing back cloak
      g.rect(13 - cloakSway, 26 + bob, 14 + cloakSway, 25, cloakDk);
      g.rect(15 - Math.floor(cloakSway / 2), 28 + bob, 10, 21, cloakMd);
      g.line(13 - cloakSway, 50 + bob, 24, 50 + bob, cloakHi, 1);

      // Legs & greaves (64px detail)
      g.rect(27 - legSpread, 43, 6, 13, leather);
      g.rect(26 - legSpread, 53, 8, 5, steelDk);
      g.rect(27 - legSpread, 48, 6, 4, steelMd);
      g.rect(33 + legSpread, 43, 6, 13, steelDk);
      g.rect(33 + legSpread, 53, 9, 5, leatherDk);
      g.rect(34 + legSpread, 48, 5, 4, steelLt);

      // Armored torso, breastplate ridge & belt
      g.rect(torsoX, 26 + bob, torsoW, 18, steelDk);
      g.rect(torsoX + 2, 28 + bob, torsoW - 4, 10, steelMd);
      g.rect(torsoX, 39 + bob, torsoW, 4, leather);
      g.rect(torsoX + torsoW - 4, 39 + bob, 3, 4, bronze);
      // Pauldron highlight
      g.rect(torsoX - 1, 25 + bob, 11, 7, steelLt);
      g.rect(torsoX + 1, 26 + bob, 6, 3, steelHi);

      // Helmet (profile or 3/4 angled)
      g.rect(25, 10 + bob, 15, 14, steelMd);
      g.rect(27, 10 + bob, 11, 4, steelLt);
      g.rect(29, 8 + bob, 7, 2, bronze);
      g.rect(27, 13 + bob, 4, 1, bronzeLt);
      if (!isDiagBack) {
        const vx = isDiagFront ? 33 : 35;
        g.rect(vx, 16 + bob, 5, 3, '#101218');
        g.rect(vx + 1, 17 + bob, 3, 1, visor);
        if (normPose === 'idle2') g.px(vx + 3, 17 + bob, visorHi);
      } else {
        // Back-diagonal shows neck guard & back crest
        g.rect(25, 17 + bob, 8, 7, steelDk);
        g.rect(26, 9 + bob, 3, 8, bronze);
      }

      // Shield on off-hand side
      if (normPose === 'block') {
        const sx = isDiagBack ? 32 : 38;
        g.rect(sx, 22 + bob, 8, 21, steelMd);
        g.rect(sx + 2, 24 + bob, 4, 17, bronze);
        g.rect(sx + 3, 29 + bob, 3, 6, bronzeLt);
      } else if (!isDiagBack) {
        const sx = isDiagFront ? 20 : 23;
        g.rect(sx, 30 + bob, 6, 13, steelDk);
        g.rect(sx + 1, 32 + bob, 4, 9, steelMd);
        g.px(sx + 3, 36 + bob, bronzeLt);
      }

      // Weapons & Attack poses
      if (isAttack) {
        if (normPose === 'attack1') {
          drawWeapon64(39, 32 + bob, 59, 43 + bob);
          g.line(41, 10, 58, 25, slashGold, 2);
          g.line(58, 25, 56, 47, slashWhite, 2);
          g.px2(29, 18, slashWhite);
        } else if (normPose === 'attack2') {
          drawWeapon64(39, 35 + bob, 58, 15 + bob);
          g.line(42, 48, 59, 31, slashGold, 2);
          g.line(59, 31, 53, 13, slashWhite, 2);
          g.px2(28, 9, slashWhite);
        } else {
          drawWeapon64(40, 29 + bob, 61, 35 + bob, true);
          const arcCol = normPose === 'special' ? slashEmber : '#ff8240';
          g.line(37, 8, 59, 23, arcCol, 3);
          g.line(59, 23, 57, 51, arcCol, 3);
          g.line(45, 56, 61, 54, slashGold, 2);
          g.px2(30, 16, slashWhite);
        }
      } else if (normPose === 'idle0' || normPose === 'idle1' || normPose === 'idle2') {
        const shift = normPose === 'idle1' ? 1 : normPose === 'idle2' ? -1 : 0;
        if (isDiagFront) {
          drawWeapon64(38, 36 + bob, 50, 21 + bob + shift);
        } else {
          // Rested over back/shoulder when relaxed idle
          drawWeapon64(27, 25 + bob, 16, 11 + bob + shift);
        }
      } else {
        const swing = normPose === 'walk0' ? -3 : normPose === 'walk2' ? 3 : 0;
        drawWeapon64(38, 35 + bob, 52 + swing, 19 + bob + swing);
      }
      return g;
    }

    // 2. BACK VIEW (64x64)
    if (dir === 'back') {
      const lStep = normPose === 'walk0' ? -4 : normPose === 'walk1' ? -2 : 0;
      const rStep = normPose === 'walk2' ? -4 : normPose === 'walk3' ? -2 : 0;
      g.rect(22, 43 + lStep, 8, 14, steelDk);
      g.rect(34, 43 + rStep, 8, 14, steelDk);
      g.rect(22, 53 + Math.min(0, lStep), 8, 5, leather);
      g.rect(34, 53 + Math.min(0, rStep), 8, 5, leather);

      g.rect(19 - cloakSway, 26 + bob, 26 + cloakSway * 2, 24, cloakDk);
      g.rect(22, 28 + bob, 20, 19, cloakMd);
      g.line(19 - cloakSway, 49 + bob, 44 + cloakSway, 49 + bob, cloakHi, 1);

      // Pauldrons + helm back
      g.rect(17, 24 + bob, 9, 8, steelMd);
      g.rect(38, 24 + bob, 9, 8, steelMd);
      g.rect(24, 10 + bob, 16, 14, steelDk);
      g.rect(26, 10 + bob, 12, 4, steelMd);
      g.rect(30, 8 + bob, 4, 10, bronze);

      if (weapon === 'sword') {
        g.line(20, 11 + bob, 41, 43 + bob, leather, 3);
        g.line(18, 9 + bob, 22, 13 + bob, bronze, 3);
        g.px2(8, 3 + bob / 2, blade);
      } else {
        g.line(22, 13 + bob, 40, 41 + bob, leather, 3);
        g.rect(17, 8 + bob, 10, 8, hammerStone);
        g.rect(19, 11 + bob, 6, 2, hammerRune);
      }

      if (isAttack) {
        const arcCol = normPose === 'special' ? slashEmber : normPose === 'heavy' ? '#ff8240' : slashGold;
        if (normPose === 'attack2') {
          g.line(16, 38, 8, 22, arcCol, 3);
          g.line(8, 22, 22, 12, arcCol, 3);
        } else {
          g.line(46, 16, 56, 32, arcCol, 3);
          g.line(56, 32, 44, 45, arcCol, 3);
        }
      }
      return g;
    }

    // 3. FRONT VIEW (64x64)
    g.rect(19 - Math.floor(cloakSway / 2), 27 + bob, 26 + cloakSway, 24, cloakDk);
    g.rect(21, 29 + bob, 22, 20, cloakMd);

    const lLegY = normPose === 'walk0' ? 40 : normPose === 'walk1' ? 42 : 44;
    const rLegY = normPose === 'walk2' ? 40 : normPose === 'walk3' ? 42 : 44;
    g.rect(22, lLegY, 8, 11, leather);
    g.rect(22, lLegY + 8, 8, 6, steelDk);
    g.rect(24, lLegY + 9, 4, 3, steelMd);
    g.rect(34, rLegY, 8, 11, leather);
    g.rect(34, rLegY + 8, 8, 6, steelDk);
    g.rect(36, rLegY + 9, 4, 3, steelMd);

    // Armored breastplate + bronze cross-trim + belt
    g.rect(22, 26 + bob, 20, 18, steelDk);
    g.rect(24, 28 + bob, 16, 12, steelMd);
    g.rect(28, 26 + bob, 8, 2, bronze);
    g.rect(22, 40 + bob, 20, 4, leather);
    g.rect(30, 40 + bob, 4, 4, bronzeLt);

    // Broad layered pauldrons
    g.rect(16, 24 + bob, 8, 8, steelMd);
    g.rect(17, 25 + bob, 5, 4, steelLt);
    g.rect(40, 24 + bob, 8, 8, steelMd);
    g.rect(42, 25 + bob, 5, 4, steelLt);

    // Visored knight helm
    g.rect(24, 10 + bob, 16, 14, steelMd);
    g.rect(26, 10 + bob, 12, 4, steelLt);
    g.rect(30, 8 + bob, 4, 6, bronzeLt);
    g.rect(26, 16 + bob, 12, 3, '#121318');
    g.rect(28, 17 + bob, 8, 1, visor);
    if (normPose === 'idle2') {
      g.px(31, 17 + bob, visorHi);
      g.px(33, 17 + bob, visorHi);
    }

    // Shield
    if (normPose === 'block') {
      g.rect(22, 24 + bob, 16, 20, steelMd);
      g.rect(24, 26 + bob, 12, 16, steelDk);
      g.rect(28, 24 + bob, 4, 20, bronze);
      g.rect(24, 30 + bob, 12, 4, bronzeLt);
    } else {
      const shBob = normPose === 'walk0' ? -2 : normPose === 'walk2' ? 2 : 0;
      g.rect(14, 28 + bob + shBob, 7, 16, steelMd);
      g.rect(15, 30 + bob + shBob, 5, 12, steelDk);
      g.rect(16, 28 + bob + shBob, 3, 2, bronze);
      g.rect(16, 34 + bob + shBob, 3, 3, bronzeLt);
    }

    if (isAttack) {
      if (normPose === 'attack1') {
        drawWeapon64(44, 32 + bob, 59, 44 + bob);
        g.line(20, 48, 42, 52, slashGold, 2);
        g.line(42, 52, 58, 34, slashWhite, 2);
        g.px2(28, 15, slashWhite);
      } else if (normPose === 'attack2') {
        drawWeapon64(21, 31 + bob, 6, 14 + bob);
        g.line(44, 44, 22, 50, slashGold, 2);
        g.line(22, 50, 6, 30, slashWhite, 2);
        g.px2(4, 12, slashWhite);
      } else {
        drawWeapon64(44, 30 + bob, 60, 16 + bob, true);
        const arcCol = normPose === 'special' ? slashEmber : '#ff8240';
        g.line(12, 46, 32, 56, arcCol, 3);
        g.line(32, 56, 57, 42, arcCol, 3);
        g.line(16, 52, 48, 52, slashGold, 2);
        g.px2(28, 13, slashWhite);
      }
    } else if (normPose === 'idle0' || normPose === 'idle1' || normPose === 'idle2') {
      const shift = normPose === 'idle1' ? 1 : normPose === 'idle2' ? -1 : 0;
      if (weapon === 'sword') {
        g.line(38, 12 + bob + shift, 45, 19 + bob + shift, bronze, 2);
        g.px2(18, 5 + bob / 2, blade);
      } else {
        g.rect(38, 8 + bob + shift, 8, 8, hammerStone);
        g.rect(40, 11 + bob + shift, 4, 2, hammerRune);
      }
    } else {
      const armShift = normPose === 'walk0' ? 2 : normPose === 'walk2' ? -2 : 0;
      drawWeapon64(44, 36 + bob + armShift, 53, 17 + bob + armShift);
    }

    return g;
  });
}

// ---------------- 2. CINZAVALE CITIZENS 64x64 SPRITES ----------------

export function getCitizenSpriteTexture(
  role: string,
  dir: BillboardDirection,
  frame: 0 | 1,
  seated = false,
): THREE.Texture {
  const mappedDir: 'front' | 'side' | 'back' =
    dir === 'front_side' || dir === 'back_side' ? 'side' : dir;
  const key = `cit64:${role}:${mappedDir}:${frame}:${seated ? 1 : 0}`;
  return spriteCache.getOrCreate(key, () => {
    const g = new PixelGrid(64);
    const skin = '#c29f82';
    const steel = '#6e7887';
    const steelDk = '#3d4450';
    const wood = '#5e3d28';

    const paletteMap: Record<
      string,
      {
        body: string;
        trim: string;
        hasSpear?: boolean;
        hasHammer?: boolean;
        hasHood?: boolean;
        hasApron?: boolean;
        hasPlume?: boolean;
        hasPack?: boolean;
      }
    > = {
      guard_gate: { body: '#473134', trim: '#8b9bb0', hasSpear: true },
      guard_patrol: { body: '#374454', trim: '#7e8da1', hasSpear: true },
      instructor: { body: '#752727', trim: '#cfa35e', hasSpear: true, hasPlume: true },
      blacksmith: { body: '#4a2b1d', trim: '#291b14', hasHammer: true, hasApron: true },
      merchant: { body: '#5f3f2a', trim: '#cfa251', hasHood: true, hasPack: true },
      innkeeper: { body: '#692a32', trim: '#dfd4be', hasApron: true },
      patron: { body: '#353d47', trim: '#5c6978' },
      citizen: { body: '#414b42', trim: '#695c48' },
      worker: { body: '#574a35', trim: '#806d4f', hasPack: true },
    };

    const pal = paletteMap[role] ?? paletteMap.citizen;
    const bob = seated ? 3 : frame === 1 ? 1 : 0;

    if (mappedDir === 'side') {
      if (seated) {
        g.rect2(13, 23, 6, 4, pal.body);
        g.rect2(15, 26, 4, 3, wood);
      } else {
        const stride = frame === 1 ? 2 : -1;
        g.rect2(14 - stride, 22, 3, 6, '#262322');
        g.rect2(14 - stride, 27, 4, 2, wood);
        g.rect2(15 + stride, 22, 3, 6, '#36312e');
        g.rect2(15 + stride, 27, 4, 2, wood);
      }
      if (pal.hasPack) {
        g.rect2(10, 14 + bob, 3, 8, '#543c26');
        g.rect2(10, 15 + bob, 2, 2, '#997a49');
      }
      g.rect2(13, 13 + bob, 6, 10, pal.body);
      g.rect2(14, 15 + bob, 5, 6, pal.trim);
      if (pal.hasApron) {
        g.rect2(16, 16 + bob, 3, 8, pal.trim);
      }
      g.rect2(16, 15 + bob, 3, 6, pal.body);
      g.px2(18, 21 + bob, skin);

      g.rect2(13, 6 + bob, 7, 7, skin);
      g.px2(18, 9 + bob, '#1a1a1f');
      if (role === 'blacksmith') {
        g.rect2(15, 10 + bob, 5, 3, '#3c291d');
      }
      if (pal.hasSpear) {
        g.rect2(12, 5 + bob, 8, 3, steel);
        g.rect2(14, 3 + bob, 5, 2, steelDk);
        if (pal.hasPlume) g.rect2(13, 1 + bob, 3, 2, '#cf4638');
        g.line2(21, 2, 21, 29, wood);
        g.rect2(20, 1, 3, 3, steel);
      } else if (pal.hasHood) {
        g.rect2(12, 4 + bob, 8, 4, pal.body);
        g.rect2(13, 3 + bob, 6, 2, pal.trim);
      } else if (pal.hasHammer) {
        const hy = frame === 1 ? 15 : 9;
        g.line2(18, 17 + bob, 24, hy + bob, wood);
        g.rect2(22, hy - 2 + bob, 4, 4, steel);
      } else if (role === 'innkeeper' || role === 'patron') {
        const lift = frame === 1 ? -2 : 0;
        g.rect2(19, 16 + bob + lift, 3, 3, '#8f6434');
        g.rect2(19, 15 + bob + lift, 2, 1, '#efe4cb');
      }
      return g;
    }

    if (seated) {
      g.rect2(12, 23, 8, 4, pal.body);
      g.rect2(12, 26, 3, 3, wood);
      g.rect2(17, 26, 3, 3, wood);
    } else {
      const lOff = frame === 1 ? -1 : 0;
      const rOff = frame === 1 ? 1 : 0;
      g.rect2(12, 22 + lOff, 3, 7, '#262322');
      g.rect2(17, 22 + rOff, 3, 7, '#262322');
      g.rect2(12, 28, 3, 2, wood);
      g.rect2(17, 28, 3, 2, wood);
    }

    g.rect2(11, 13 + bob, 10, 10, pal.body);
    g.rect2(12, 15 + bob, 8, 6, pal.trim);
    if (pal.hasApron) {
      g.rect2(13, 15 + bob, 6, 9, pal.trim);
    }

    g.rect2(9, 14 + bob, 2, 7, pal.body);
    g.rect2(21, 14 + bob, 2, 7, pal.body);
    g.px2(9, 20 + bob, skin);
    g.px2(21, 20 + bob, skin);

    if (mappedDir === 'back') {
      g.rect2(12, 6 + bob, 8, 7, pal.hasHood || pal.hasSpear ? steelDk : '#3b2b20');
      if (pal.hasPack) {
        g.rect2(12, 14 + bob, 8, 7, '#543c26');
        g.rect2(13, 15 + bob, 6, 2, '#997a49');
      }
    } else {
      g.rect2(12, 6 + bob, 8, 7, skin);
      g.px2(14, 9 + bob, '#1a1a1f');
      g.px2(17, 9 + bob, '#1a1a1f');
      if (role === 'blacksmith') {
        g.rect2(12, 10 + bob, 8, 3, '#3c291d');
      }
    }

    if (pal.hasSpear) {
      g.rect2(11, 5 + bob, 10, 3, steel);
      g.rect2(13, 3 + bob, 6, 2, steelDk);
      if (pal.hasPlume) {
        g.rect2(14, 1 + bob, 4, 2, '#cf4638');
      }
      g.line2(24, 2, 24, 29, wood);
      g.rect2(23, 1, 3, 3, steel);
    } else if (pal.hasHood) {
      g.rect2(11, 4 + bob, 10, 4, pal.body);
      g.rect2(12, 3 + bob, 8, 2, pal.trim);
    } else if (pal.hasHammer) {
      const hy = frame === 1 ? 15 : 8;
      g.line2(22, 17 + bob, 26, hy + bob, wood);
      g.rect2(24, hy - 2 + bob, 4, 4, steel);
      if (frame === 1) {
        g.px2(27, 18, '#ff9a38');
        g.px2(28, 16, '#ffe08a');
      }
    } else if (role === 'innkeeper' || role === 'patron') {
      const lift = frame === 1 ? -2 : 0;
      g.rect2(7, 17 + bob + lift, 3, 3, '#8f6434');
      g.rect2(7, 16 + bob + lift, 2, 1, '#efe4cb');
    } else if (role === 'worker') {
      g.rect2(12, 5 + bob, 8, 2, '#6e5238');
    }

    return g;
  });
}

// ---------------- 3. WANDERER NPC 64x64 SPRITE ----------------

export function getWandererSpriteTexture(dir: BillboardDirection, frame: 0 | 1): THREE.Texture {
  const mappedDir: 'front' | 'side' | 'back' =
    dir === 'front_side' || dir === 'back_side' ? 'side' : dir;
  const key = `wanderer64:${mappedDir}:${frame}`;
  return spriteCache.getOrCreate(key, () => {
    const g = new PixelGrid(64);
    const cloakDk = '#191f2b';
    const cloakMd = '#2a3345';
    const trim = '#c29552';
    const staff = '#705232';
    const lantern = '#ffd57a';
    const lanternCore = '#fff5cc';
    const bob = frame === 1 ? 1 : 0;

    if (mappedDir === 'side') {
      g.rect2(12, 14 + bob, 8, 15, cloakDk);
      g.rect2(13, 15 + bob, 6, 13, cloakMd);
      g.rect2(12, 27 + bob, 8, 2, trim);
      g.rect2(12, 5 + bob, 8, 9, cloakDk);
      g.rect2(13, 6 + bob, 6, 6, cloakMd);
      g.rect2(16, 9 + bob, 4, 4, '#0d0e14');
      g.px2(18, 10 + bob, '#ffd27d');
      const lx = frame === 1 ? 23 : 22;
      g.line2(20, 5 + bob, 20, 29, staff);
      g.rect2(19, 4 + bob, 3, 2, trim);
      g.line2(20, 6 + bob, lx, 9 + bob, trim);
      g.rect2(lx - 1, 9 + bob, 4, 5, lantern);
      g.rect2(lx, 10 + bob, 2, 3, lanternCore);
      return g;
    }

    g.rect2(10, 14 + bob, 12, 15, cloakDk);
    g.rect2(12, 15 + bob, 8, 13, cloakMd);
    g.rect2(11, 27 + bob, 10, 2, trim);

    g.rect2(11, 5 + bob, 10, 9, cloakDk);
    g.rect2(12, 6 + bob, 8, 6, cloakMd);
    if (mappedDir !== 'back') {
      g.rect2(13, 9 + bob, 6, 4, '#0d0e14');
      g.px2(14, 10 + bob, '#ffd27d');
      g.px2(17, 10 + bob, '#ffd27d');
    }

    const lx = frame === 1 ? 6 : 5;
    g.line2(8, 5 + bob, 8, 29, staff);
    g.rect2(7, 4 + bob, 3, 2, trim);
    g.line2(8, 6 + bob, lx, 9 + bob, trim);
    g.rect2(lx - 1, 9 + bob, 4, 5, lantern);
    g.rect2(lx, 10 + bob, 2, 3, lanternCore);

    return g;
  });
}

// ---------------- 4. STONE SENTINEL 64x64 SPRITES ----------------

export function getSentinelSpriteTexture(
  dir: BillboardDirection,
  pose: SentinelSpritePose,
): THREE.Texture {
  const mappedDir: 'front' | 'side' | 'back' =
    dir === 'front_side' || dir === 'back_side' ? 'side' : dir;
  const key = `sentinel64:${mappedDir}:${pose}`;
  return spriteCache.getOrCreate(key, () => {
    const g = new PixelGrid(64);
    const stoneDk = '#323640';
    const stoneMd = '#535966';
    const stoneLt = '#78808f';
    const moss = '#344f2e';
    const core =
      pose === 'telegraph' ? '#ffd066' : pose === 'hurt' ? '#ff4226' : '#ff7b29';
    const coreBright = '#fff0b3';

    if (pose === 'dead') {
      g.rect2(5, 23, 22, 6, stoneDk);
      g.rect2(8, 20, 16, 5, stoneMd);
      g.rect2(11, 18, 9, 4, stoneLt);
      g.rect2(6, 21, 5, 3, moss);
      g.px2(15, 22, '#5e2314');
      return g;
    }

    const bob =
      pose === 'walk1' ? 1 :
      pose === 'telegraph' ? -2 :
      pose === 'slam' ? 3 :
      pose === 'hurt' ? 1 : 0;

    if (mappedDir === 'side') {
      const stride = pose === 'walk0' ? 2 : pose === 'walk1' ? -2 : 0;
      g.rect2(13 - stride, 21, 4, 9, stoneDk);
      g.rect2(15 + stride, 21, 4, 9, stoneMd);
      g.rect2(10, 10 + bob, 11, 12, stoneMd);
      g.rect2(11, 11 + bob, 8, 9, stoneDk);
      g.rect2(10, 9 + bob, 6, 4, moss);
      g.rect2(18, 14 + bob, 3, 4, core);
      g.rect2(12, 4 + bob, 8, 6, stoneMd);
      g.rect2(14, 2 + bob, 3, 2, stoneDk);
      g.rect2(17, 6 + bob, 3, 1, core);

      if (pose === 'telegraph') {
        g.rect2(13, 1 + bob, 4, 10, stoneMd);
        g.rect2(12, 0, 6, 4, stoneLt);
      } else if (pose === 'slam') {
        g.rect2(16, 15 + bob, 5, 11, stoneMd);
        g.rect2(16, 24 + bob, 7, 4, stoneLt);
        g.line2(13, 29, 27, 29, core);
      } else if (pose === 'hurt') {
        g.rect2(11, 12 + bob, 4, 10, stoneMd);
        g.px2(22, 10, '#ff8e3b');
        g.px2(24, 12, '#fff0b3');
      } else {
        g.rect2(15, 12 + bob, 4, 12, stoneMd);
        g.rect2(15, 21 + bob, 5, 4, stoneLt);
      }
      return g;
    }

    const lShift = pose === 'walk0' ? -1 : 0;
    const rShift = pose === 'walk1' ? -1 : 0;
    const lean = pose === 'hurt' ? -1 : 0;
    g.rect2(9 + lean, 21 + lShift, 5, 9, stoneDk);
    g.rect2(10 + lean, 22 + lShift, 3, 6, stoneMd);
    g.rect2(18 + lean, 21 + rShift, 5, 9, stoneDk);
    g.rect2(19 + lean, 22 + rShift, 3, 6, stoneMd);

    g.rect2(8 + lean, 10 + bob, 16, 12, stoneMd);
    g.rect2(9 + lean, 11 + bob, 14, 9, stoneDk);
    g.rect2(10 + lean, 11 + bob, 12, 3, stoneLt);

    g.rect2(7 + lean, 9 + bob, 5, 4, moss);
    if (mappedDir === 'back') {
      g.rect2(15 + lean, 13 + bob, 5, 5, moss);
      g.line2(12 + lean, 13 + bob, 19 + lean, 19 + bob, '#22262e');
    } else {
      g.rect2(14 + lean, 14 + bob, 4, 4, core);
      g.rect2(15 + lean, 15 + bob, 2, 2, coreBright);
    }

    g.rect2(12 + lean, 4 + bob, 8, 6, stoneMd);
    g.rect2(14 + lean, 2 + bob, 4, 2, stoneDk);
    if (mappedDir !== 'back') {
      g.rect2(13 + lean, 6 + bob, 6, 1, core);
    }

    if (pose === 'telegraph') {
      g.rect2(4, 2 + bob, 4, 10, stoneMd);
      g.rect2(3, 1 + bob, 5, 4, stoneLt);
      g.rect2(24, 2 + bob, 4, 10, stoneMd);
      g.rect2(24, 1 + bob, 5, 4, stoneLt);
    } else if (pose === 'slam') {
      g.rect2(4, 16 + bob, 5, 11, stoneMd);
      g.rect2(3, 24 + bob, 6, 4, stoneLt);
      g.rect2(23, 16 + bob, 5, 11, stoneMd);
      g.rect2(23, 24 + bob, 6, 4, stoneLt);
      g.line2(4, 29, 28, 29, core);
    } else if (pose === 'hurt') {
      g.rect2(3, 12 + bob, 4, 11, stoneMd);
      g.rect2(25, 12 + bob, 4, 11, stoneMd);
      g.line2(21, 8, 26, 5, '#ff7730');
      g.px2(24, 9, '#fff0b3');
    } else {
      g.rect2(4, 11 + bob, 4, 12, stoneMd);
      g.rect2(3, 21 + bob, 5, 4, stoneLt);
      g.rect2(24, 11 + bob, 4, 12, stoneMd);
      g.rect2(24, 21 + bob, 5, 4, stoneLt);
    }

    return g;
  });
}

// ---------------- 5. ECLIPSE SPECTER 64x64 SPRITE ----------------

export function getSpecterSpriteTexture(
  dir: BillboardDirection,
  state: SpecterSpriteState,
  frame: 0 | 1,
): THREE.Texture {
  const mappedDir: 'front' | 'side' | 'back' =
    dir === 'front_side' || dir === 'back_side' ? 'side' : dir;
  const key = `specter64:${mappedDir}:${state}:${frame}`;
  return spriteCache.getOrCreate(key, () => {
    const g = new PixelGrid(64);
    const bodyDk = '#210b22';
    const bodyMd = '#4a1738';
    const shroud = '#301029';
    const ember = state === 'windup' || state === 'strike' ? '#ff6938' : '#e03628';
    const bright = state === 'windup' || state === 'strike' ? '#ffe08a' : '#ffb570';
    const bob = frame === 1 ? 1 : 0;

    const haloR = state === 'windup' ? 8 : 7;
    g.ellipse2(16, 8 + bob, haloR, haloR, ember);
    g.clearEllipse2(16, 8 + bob, haloR - 2.3, haloR - 2.3);

    if (mappedDir === 'side') {
      g.rect2(12, 11 + bob, 8, 14, bodyDk);
      g.rect2(13, 12 + bob, 6, 10, bodyMd);
      g.px2(11, 26 + bob, shroud);
      g.px2(15, 27 + bob, shroud);
      g.px2(19, 25 + bob, shroud);

      g.rect2(13, 6 + bob, 7, 6, bodyDk);
      g.px2(18, 9 + bob, bright);
      if (state === 'windup') {
        g.line2(18, 14 + bob, 23, 7 + bob, ember);
        g.px2(24, 6 + bob, bright);
      } else if (state === 'strike') {
        g.line2(18, 14 + bob, 28, 14 + bob, ember);
        g.line2(25, 10, 29, 17, bright);
      } else {
        g.line2(18, 15 + bob, 25, 16 + bob, ember);
      }
      return g;
    }

    g.rect2(11, 11 + bob, 10, 15, bodyDk);
    g.rect2(12, 12 + bob, 8, 11, bodyMd);
    g.px2(10, 26 + bob, shroud);
    g.px2(14, 27 + bob, shroud);
    g.px2(18, 27 + bob, shroud);
    g.px2(21, 25 + bob, shroud);

    g.rect2(13, 6 + bob, 6, 6, bodyDk);
    if (mappedDir !== 'back') {
      g.px2(14, 9 + bob, bright);
      g.px2(17, 9 + bob, bright);
    } else {
      g.line2(15, 13 + bob, 15, 21 + bob, shroud);
    }

    if (state === 'windup') {
      g.line2(11, 14 + bob, 6, 6 + bob, ember);
      g.line2(21, 14 + bob, 26, 6 + bob, ember);
      g.px2(5, 5 + bob, bright);
      g.px2(27, 5 + bob, bright);
    } else if (state === 'strike') {
      g.line2(11, 15 + bob, 4, 21 + bob, ember);
      g.line2(21, 15 + bob, 28, 21 + bob, ember);
      g.line2(5, 17, 13, 25, bright);
      g.line2(27, 17, 19, 25, bright);
    } else {
      const sway = frame === 1 ? -1 : 1;
      g.line2(11, 15 + bob, 6, 17 + bob + sway, ember);
      g.line2(21, 15 + bob, 26, 17 + bob - sway, ember);
    }

    return g;
  });
}

// ---------------- 6. VORGRATH SAPLING & COLOSSAL BOSS (ALL 64x64) ----------------

export function getSaplingSpriteTexture(mode: 'normal' | 'awakened', frame: 0 | 1): THREE.Texture {
  const key = `sapling64:${mode}:${frame}`;
  return spriteCache.getOrCreate(key, () => {
    const g = new PixelGrid(64);
    const barkDk = '#221712';
    const barkMd = '#3d2c21';
    const barkLt = '#5c4637';
    const leafDk = '#192616';
    const leafMd = '#2a4024';
    const leafLt = '#415c35';

    g.line2(9, 29, 14, 25, barkDk);
    g.line2(11, 29, 15, 26, barkMd);
    g.line2(23, 29, 18, 25, barkDk);
    g.line2(21, 29, 17, 26, barkMd);

    g.rect2(13, 14, 6, 13, barkDk);
    g.rect2(14, 14, 3, 12, barkMd);
    g.px2(15, 16, barkLt);
    g.px2(14, 21, barkLt);

    g.ellipse2(16, 10, 9, 6, leafDk);
    g.ellipse2(13, 9, 6, 4, leafMd);
    g.ellipse2(19, 11, 5, 4, leafMd);
    g.rect2(11, 6, 6, 2, leafLt);

    if (mode === 'awakened') {
      g.rect2(13, 16, 6, 6, '#120202');
      g.px2(14, 17, '#ff2614');
      g.px2(14, 18, '#ffb088');
      g.px2(17, 17, '#ff2614');
      g.px2(17, 18, '#ffb088');
      g.px2(14, 20, '#d9cbb8');
      g.px2(16, 21, '#d9cbb8');
      g.px2(17, 20, '#d9cbb8');

      const armLift = frame === 1 ? -2 : 0;
      g.line2(13, 18, 6, 16 + armLift, barkMd);
      g.line2(6, 16 + armLift, 3, 19 + armLift, barkDk);
      g.px2(2, 20 + armLift, '#8c1e16');
      g.line2(19, 18, 26, 16 - armLift, barkMd);
      g.line2(26, 16 - armLift, 29, 19 - armLift, barkDk);
      g.px2(30, 20 - armLift, '#8c1e16');
    }

    return g;
  });
}

export function getVorgrathBossSpriteTexture(
  dir: BillboardDirection,
  pose: VorgrathSpritePose,
  phase: 1 | 2 | 3 = 1,
): THREE.Texture {
  const mappedDir: 'front' | 'side' | 'back' =
    dir === 'front_side' ? 'front' : dir === 'back_side' ? 'back' : dir;
  const key = `vorgrath64:${mappedDir}:${pose}:p${phase}`;
  return spriteCache.getOrCreate(key, () => {
    const g = new PixelGrid(64);

    const charred = '#0f0a09';
    const barkDk = '#1d1411';
    const barkMd = '#3a2b23';
    const barkLt = '#5b473a';
    const barkHi = '#7a6150';
    const mossDk = '#1f3018';
    const mossMd = '#324d27';
    const bone = '#d6cab4';
    const boneDk = '#948673';
    const rustIron = '#6d7480';
    const rustSpot = '#7d3a20';
    const crimsonDk = '#7d0a06';
    const crimson = '#cf1b12';
    const ember = phase === 3 ? '#ff6a29' : '#ff3d1f';
    const emberBright = phase === 3 ? '#ffd98a' : '#ff9947';

    if (pose === 'dead') {
      g.ellipse(32, 53, 24, 6, charred);
      g.ellipse(30, 50, 20, 5, barkDk);
      g.ellipse(38, 48, 12, 4, barkMd);
      g.ditherRect(14, 49, 18, 4, barkMd, barkLt);
      g.rect(25, 49, 8, 4, crimsonDk);
      g.px(28, 50, '#9e2618');
      g.ellipse(12, 47, 5, 3, mossDk);
      g.ellipse(46, 49, 4, 2, mossMd);
      g.line(10, 49, 4, 42, charred);
      g.line(4, 42, 7, 39, barkMd);
      g.rect(42, 46, 4, 4, bone);
      g.px(43, 47, charred);
      return g;
    }

    const hunch =
      pose === 'slam' ? 5 :
      pose === 'roar' ? -2 :
      pose === 'hurt' ? 2 :
      pose === 'walk1' ? 1 : 0;

    if (mappedDir === 'back') {
      const lOff = pose === 'walk0' ? -2 : 0;
      const rOff = pose === 'walk1' ? -2 : 0;
      g.rect(18, 43 + lOff, 9, 17, barkDk);
      g.rect(20, 45 + lOff, 5, 14, barkMd);
      g.rect(14, 57 + lOff, 13, 4, charred);
      g.rect(36, 44 + rOff, 8, 16, barkDk);
      g.rect(38, 46 + rOff, 4, 13, barkMd);
      g.rect(35, 57 + rOff, 12, 4, charred);

      g.ellipse(31, 29 + hunch, 16, 15, barkDk);
      g.ellipse(37, 21 + hunch, 12, 10, barkMd);
      g.ditherRect(33, 14 + hunch, 9, 7, barkLt, barkMd);
      for (let sy = 16; sy < 44; sy += 5) {
        g.rect(29, sy + hunch, 4, 3, barkLt);
        g.px(30, sy + hunch, barkHi);
      }
      g.ellipse(20, 24 + hunch, 6, 5, mossDk);
      g.ellipse(19, 23 + hunch, 4, 3, mossMd);
      if (phase >= 2) {
        g.line(31, 18 + hunch, 28, 30 + hunch, crimson);
        g.line(28, 30 + hunch, 34, 42 + hunch, ember);
        g.line(39, 20 + hunch, 43, 34 + hunch, crimson);
        if (phase === 3) {
          g.px(30, 26 + hunch, emberBright);
          g.px(41, 27 + hunch, emberBright);
        }
      }

      g.rect(40, 22 + hunch, 4, 4, boneDk);
      g.px(41, 23 + hunch, charred);
      g.line(43, 19 + hunch, 49, 11 + hunch, rustIron);
      g.line(41, 13 + hunch, 48, 16 + hunch, rustSpot);

      g.line(25, 15 + hunch, 14, 4 + hunch, charred);
      g.line(14, 4 + hunch, 8, 1, barkMd);
      g.line(19, 10 + hunch, 11, 11 + hunch, barkLt);
      g.line(37, 13 + hunch, 46, 5 + hunch, charred);
      g.rect(14, 19 + hunch, 3, 9, barkMd);
      g.ellipse(15, 17 + hunch, 5, 4, mossMd);

      g.rect(11, 27 + hunch, 7, 18, barkDk);
      g.rect(9, 36 + hunch, 6, 10, barkMd);
      if (pose === 'windup') {
        g.rect(45, 5, 9, 22, barkMd);
        g.rect(43, 2, 12, 9, barkLt);
      } else {
        g.rect(45, 22 + hunch, 8, 28, barkDk);
        g.rect(47, 25 + hunch, 5, 24, barkMd);
        g.rect(43, 47 + hunch, 12, 11, charred);
      }
      return g;
    }

    if (mappedDir === 'side') {
      const lOff = pose === 'walk0' ? -3 : 1;
      const rOff = pose === 'walk1' ? -3 : 0;
      g.rect(24 + lOff, 43, 8, 17, barkDk);
      g.rect(22 + lOff, 57, 11, 4, charred);
      g.rect(31 + rOff, 44, 8, 16, barkMd);
      g.rect(30 + rOff, 57, 12, 4, charred);

      g.ellipse(27, 27 + hunch, 13, 14, barkDk);
      g.ellipse(21, 20 + hunch, 10, 9, barkMd);
      g.ellipse(20, 17 + hunch, 6, 4, mossDk);
      g.line(18, 17 + hunch, 12, 10 + hunch, rustIron);
      g.line(12, 13 + hunch, 16, 10 + hunch, rustSpot);

      g.rect(33, 17 + hunch, 12, 12, barkMd);
      g.rect(35, 18 + hunch, 8, 5, barkLt);
      g.rect(41, 20 + hunch, 3, 2, ember);
      g.px(42, 20 + hunch, emberBright);
      if (phase >= 2) {
        g.px(39, 17 + hunch, ember);
      }
      const jawDrop = pose === 'roar' || pose === 'slam' || pose === 'throw' ? 4 : 1;
      g.rect(36, 24 + hunch, 9, 3 + jawDrop, '#140202');
      g.px(38, 24 + hunch, bone);
      g.px(41, 24 + hunch, bone);
      g.px(44, 24 + hunch, bone);
      g.px(39, 26 + jawDrop + hunch, boneDk);
      g.px(43, 26 + jawDrop + hunch, boneDk);

      g.line(34, 17 + hunch, 24, 4 + hunch, charred);
      g.line(24, 4 + hunch, 16, 1, barkMd);
      g.line(29, 11 + hunch, 38, 6 + hunch, barkLt);
      g.rect(25, 14 + hunch, 3, 8, barkMd);
      g.ellipse(26, 12 + hunch, 4, 3, mossMd);

      g.rect(33, 30 + hunch, 6, 8, crimsonDk);
      g.rect(34, 31 + hunch, 3, 5, crimson);
      if (phase >= 2) {
        g.line(27, 25 + hunch, 35, 36 + hunch, ember);
      }

      if (pose === 'windup') {
        g.rect(34, 2, 9, 21, barkMd);
        g.rect(33, 0, 11, 8, barkLt);
      } else if (pose === 'slam') {
        g.rect(36, 25 + hunch, 10, 27, barkMd);
        g.rect(35, 48, 14, 11, barkLt);
        g.line(28, 60, 56, 60, emberBright);
      } else if (pose === 'throw') {
        g.rect(34, 11 + hunch, 9, 16, barkMd);
        g.ellipse(44, 9 + hunch, 7, 7, '#6b655c');
        g.line(41, 7 + hunch, 47, 11 + hunch, ember);
      } else {
        g.rect(32, 23 + hunch, 8, 27, barkDk);
        g.rect(34, 25 + hunch, 5, 24, barkMd);
        g.rect(32, 48 + hunch, 11, 10, charred);
        g.px(34, 58 + hunch, boneDk);
        g.px(38, 59 + hunch, boneDk);
        g.px(42, 58 + hunch, boneDk);
      }
      return g;
    }

    // FRONT VIEW (64x64 TERRIFYING HORROR BOSS)
    const lLegOff = pose === 'walk0' ? -2 : 0;
    const rLegOff = pose === 'walk1' ? -2 : 0;

    g.rect(17, 42 + lLegOff, 9, 18, barkDk);
    g.rect(19, 44 + lLegOff, 5, 15, barkMd);
    g.rect(13, 57 + lLegOff, 14, 4, charred);
    g.line(13, 59 + lLegOff, 9, 62, barkDk);
    g.rect(36, 43 + rLegOff, 8, 17, barkDk);
    g.rect(38, 45 + rLegOff, 4, 14, barkMd);
    g.rect(34, 57 + rLegOff, 13, 4, charred);
    g.line(46, 59 + rLegOff, 51, 62, barkDk);

    g.ellipse(30, 28 + hunch, 15, 15, barkDk);
    g.ellipse(39, 19 + hunch, 12, 10, barkMd);
    g.ditherRect(35, 13 + hunch, 11, 6, barkLt, barkMd);
    g.rect(38, 11 + hunch, 6, 3, barkHi);
    g.ellipse(19, 22 + hunch, 7, 6, mossDk);
    g.ellipse(18, 21 + hunch, 5, 4, mossMd);

    g.rect(42, 17 + hunch, 5, 5, bone);
    g.px(43, 19 + hunch, charred);
    g.px(45, 19 + hunch, charred);
    g.px(44, 21 + hunch, boneDk);
    g.rect(20, 32 + hunch, 4, 4, boneDk);
    g.px(21, 33 + hunch, charred);
    g.line(44, 13 + hunch, 51, 6 + hunch, rustIron);
    g.line(46, 7 + hunch, 51, 11 + hunch, rustSpot);

    g.ellipse(29, 31 + hunch, 7, 8, charred);
    g.rect(26, 27 + hunch, 6, 8, crimsonDk);
    g.rect(27, 28 + hunch, 4, 6, crimson);
    g.px(29, 30 + hunch, ember);
    g.px(29, 31 + hunch, emberBright);
    for (let r = 0; r < 3; r++) {
      const ry = 26 + r * 3 + hunch;
      g.line(22, ry, 26, ry + 1, barkLt);
      g.line(36, ry, 32, ry + 1, barkLt);
      g.px(23, ry, barkHi);
      g.px(35, ry, barkHi);
    }

    if (phase >= 2) {
      g.line(23, 37 + hunch, 20, 50 + lLegOff, crimson);
      g.line(35, 36 + hunch, 40, 49 + rLegOff, crimson);
      g.line(37, 17 + hunch, 43, 26 + hunch, ember);
      if (phase === 3) {
        g.px(21, 44 + lLegOff, emberBright);
        g.px(39, 43 + rLegOff, emberBright);
        g.px(40, 21 + hunch, emberBright);
        g.px(29, 39 + hunch, emberBright);
      }
    }

    g.rect(25, 16 + hunch, 14, 11, barkMd);
    g.rect(27, 17 + hunch, 10, 5, barkLt);
    g.rect(29, 17 + hunch, 6, 2, barkHi);
    g.rect(27, 19 + hunch, 3, 2, '#140202');
    g.rect(34, 19 + hunch, 4, 2, '#140202');
    g.px(28, 19 + hunch, ember);
    g.px(29, 20 + hunch, emberBright);
    g.rect(35, 19 + hunch, 2, 1, ember);
    g.px(36, 20 + hunch, emberBright);
    if (phase >= 2) {
      g.rect(31, 16 + hunch, 2, 2, ember);
      if (phase === 3) g.px(31, 16 + hunch, emberBright);
    }

    const wideOpen = pose === 'roar' || pose === 'slam' || pose === 'throw';
    if (wideOpen) {
      g.rect(27, 22 + hunch, 10, 6, '#140202');
      g.rect(29, 24 + hunch, 6, 3, crimsonDk);
      for (let tx = 27; tx <= 36; tx += 2) {
        g.px(tx, 22 + hunch, bone);
        g.px(tx + 1, 27 + hunch, boneDk);
      }
    } else {
      g.rect(27, 23 + hunch, 10, 3, '#140202');
      g.px(28, 23 + hunch, bone);
      g.px(31, 23 + hunch, bone);
      g.px(33, 23 + hunch, bone);
      g.px(35, 23 + hunch, bone);
      g.px(30, 25 + hunch, boneDk);
      g.px(34, 25 + hunch, boneDk);
    }

    g.line(26, 16 + hunch, 15, 4 + hunch, charred);
    g.line(25, 16 + hunch, 14, 5 + hunch, barkMd);
    g.line(15, 4 + hunch, 9, 1, barkMd);
    g.line(15, 4 + hunch, 17, 0, barkLt);
    g.line(20, 10 + hunch, 11, 11 + hunch, barkLt);
    g.line(37, 14 + hunch, 45, 5 + hunch, charred);
    g.line(45, 5 + hunch, 48, 7 + hunch, barkMd);
    if (phase === 3) {
      g.px(11, 2, ember);
      g.px(46, 5 + hunch, ember);
    }

    g.rect(13, 17 + hunch, 4, 10, barkMd);
    g.line(16, 23 + hunch, 22, 23 + hunch, barkDk);
    g.ellipse(14, 14 + hunch, 5, 4, mossDk);
    g.ellipse(13, 13 + hunch, 3, 2, mossMd);
    g.px(14, 20 + hunch, crimson);
    g.px(16, 20 + hunch, crimson);

    g.rect(11, 27 + hunch, 7, 16, barkDk);
    g.rect(12, 29 + hunch, 4, 13, barkMd);
    g.rect(9, 38 + hunch, 7, 8, charred);
    g.px(10, 46 + hunch, boneDk);
    g.px(13, 47 + hunch, boneDk);

    if (pose === 'windup') {
      g.rect(45, 4, 9, 21, barkMd);
      g.rect(47, 6, 5, 17, barkLt);
      g.rect(43, 1, 13, 9, barkLt);
      g.rect(44, 0, 10, 4, barkHi);
    } else if (pose === 'slam') {
      g.rect(44, 24 + hunch, 10, 27, barkMd);
      g.rect(46, 26 + hunch, 6, 22, barkLt);
      g.rect(41, 47, 16, 12, barkLt);
      g.rect(42, 57, 14, 4, charred);
      g.line(34, 61, 61, 61, emberBright);
      g.line(38, 59, 58, 59, ember);
    } else if (pose === 'throw') {
      g.rect(44, 13 + hunch, 9, 17, barkMd);
      g.ellipse(51, 10 + hunch, 8, 8, '#6e685e');
      g.ellipse(49, 8 + hunch, 5, 4, '#8c857a');
      g.line(47, 9 + hunch, 55, 13 + hunch, ember);
    } else if (pose === 'hurt') {
      g.rect(47, 21 + hunch, 8, 25, barkDk);
      g.rect(45, 44 + hunch, 11, 10, charred);
      g.line(38, 12, 46, 6, emberBright);
      g.px(43, 10, '#ffffff');
    } else {
      g.rect(45, 22 + hunch, 8, 27, barkDk);
      g.rect(47, 25 + hunch, 5, 23, barkMd);
      if (phase >= 2) {
        g.line(48, 29 + hunch, 50, 44 + hunch, crimson);
      }
      g.rect(43, 47 + hunch, 12, 11, charred);
      g.px(44, 58 + hunch, bone);
      g.px(48, 59 + hunch, bone);
      g.px(53, 58 + hunch, bone);
    }

    return g;
  });
}

// ---------------- 7. WORLD ORBS, ANIMATED FLAMES, BOSS ATTACKS & PROPS (ALL 64x64) ----------------

export function getOrbSpriteTexture(kind: 'nature_soul' | 'bloodstain' | 'echo'): THREE.Texture {
  const key = `orb64:${kind}`;
  return spriteCache.getOrCreate(key, () => {
    const g = new PixelGrid(64);
    const outer =
      kind === 'nature_soul' ? '#2da85c' :
      kind === 'bloodstain' ? '#d98a26' : '#4a80cf';
    const mid =
      kind === 'nature_soul' ? '#70f09c' :
      kind === 'bloodstain' ? '#ffd06b' : '#96c2ff';
    const core = '#ffffff';

    g.ellipse2(16, 16, 7, 9, outer);
    g.ellipse2(16, 15, 5, 6, mid);
    g.ellipse2(16, 14, 2, 3, core);
    g.px2(10, 8, mid);
    g.px2(22, 10, mid);
    g.px2(11, 24, mid);
    return g;
  });
}

export function getFlameSpriteTexture(
  kind: 'amber' | 'rune_blue' | 'crimson',
  frame: 0 | 1,
): THREE.Texture {
  const key = `flame64:${kind}:${frame}`;
  return spriteCache.getOrCreate(
    key,
    () => {
      const g = new PixelGrid(64);
      const outer =
        kind === 'rune_blue' ? '#276bd9' :
        kind === 'crimson' ? '#b81c14' : '#e05b1b';
      const mid =
        kind === 'rune_blue' ? '#6cc4ff' :
        kind === 'crimson' ? '#ff512b' : '#ffa133';
      const core =
        kind === 'rune_blue' ? '#e3f7ff' :
        kind === 'crimson' ? '#ffd07a' : '#fff2ad';

      const sway = frame === 1 ? 2 : -2;
      g.ellipse(32, 46, 14, 12, outer);
      g.ellipse(32 + sway, 34, 10, 14, outer);
      g.line(32 + sway, 22, 30 - sway, 7, outer, 3);
      g.line(23, 38, 19 + sway, 21, outer, 2);
      g.line(41, 36, 45 - sway, 23, outer, 2);

      g.ellipse(32, 45, 10, 9, mid);
      g.ellipse(32 + sway, 34, 6, 10, mid);
      g.line(32, 26, 32 + sway, 13, mid, 2);

      g.ellipse(32, 46, 5, 5, core);
      g.rect(30, 35, 4, 9, core);
      g.px2(11 - Math.sign(sway), 8, mid);
      g.px2(21 + Math.sign(sway), 6, core);
      g.px2(16 + Math.sign(sway) * 2, 3, core);
      return g;
    },
    '',
  );
}

export function getVorgrathHazardSpriteTexture(
  kind: 'thorn_bolt' | 'spore_aura' | 'root_spike' | 'earth_wave' | 'boulder_proj' | 'slam_ring',
  frame: 0 | 1,
): THREE.Texture {
  const key = `vhaz64:${kind}:${frame}`;
  return spriteCache.getOrCreate(
    key,
    () => {
      const g = new PixelGrid(64);
      if (kind === 'thorn_bolt') {
        const tip = frame === 1 ? '#ffd078' : '#ff6933';
        g.ellipse(32, 32, 9, 19, '#3d0907');
        g.line(32, 6, 32, 56, '#a81812', 4);
        g.line(30, 12, 30, 52, '#cf2919', 2);
        g.line(34, 12, 34, 52, '#cf2919', 2);
        g.line(22, 36, 30, 26, '#5c3c2e', 3);
        g.line(42, 36, 34, 26, '#5c3c2e', 3);
        g.line(24, 45, 30, 39, '#4a2f24', 2);
        g.line(40, 45, 34, 39, '#4a2f24', 2);
        g.rect(29, 9, 6, 8, tip);
        g.rect(31, 5, 2, 4, '#ffffff');
        return g;
      }

      if (kind === 'spore_aura') {
        const s = frame === 1 ? 2 : -2;
        g.ellipse(32, 36, 25, 19, '#3d0806');
        g.clearEllipse(32, 36, 17, 11);
        g.rect(11, 27 + s, 4, 4, '#c92316');
        g.rect(49, 23 - s, 4, 4, '#c92316');
        g.rect(18, 13 - s, 4, 4, '#ff6830');
        g.rect(43, 15 + s, 4, 4, '#ff6830');
        g.rect(31, 9 + s, 4, 4, '#ff9d47');
        g.rect(21, 52 - s, 4, 4, '#9c1910');
        g.rect(41, 50 + s, 4, 4, '#9c1910');
        return g;
      }

      if (kind === 'root_spike') {
        // Erupting 64x64 jagged blood-veined gnarled root thorns bursting from dark soil
        g.ellipse(32, 57, 22, 5, '#2b1b15');
        g.ellipse(32, 56, 16, 3, '#452b20');
        // Side spikes
        g.line(24, 57, 13, 25, '#261712', 6);
        g.line(24, 55, 14, 27, '#4d3226', 3);
        g.line(40, 57, 51, 22, '#261712', 6);
        g.line(40, 55, 50, 24, '#4d3226', 3);
        // Central massive root spear
        g.line(32, 58, 32, 7, '#1d120e', 10);
        g.line(31, 56, 32, 9, '#4f3528', 6);
        g.line(33, 52, 33, 14, '#704b39', 2);
        // Glowing crimson curse veins & thorns
        g.line(31, 48, 28, 22, '#c92618', 2);
        g.line(18, 38, 13, 25, '#e84a27', 2);
        g.line(46, 36, 51, 22, '#e84a27', 2);
        g.px(32, 8, '#ff9c47');
        g.px(13, 25, '#ff8038');
        g.px(51, 22, '#ff8038');
        return g;
      }

      if (kind === 'earth_wave') {
        // Surging 64x64 pixel-art root-and-earth wave crest
        const lift = frame === 1 ? -2 : 0;
        g.ellipse(32, 54, 28, 8, '#291c15');
        g.ellipse(32, 48 + lift, 24, 11, '#3d2a20');
        g.ellipse(32, 42 + lift, 19, 9, '#573d2e');
        for (let i = 0; i < 7; i++) {
          const sx = 10 + i * 7;
          const topY = 18 + (i % 3) * 6 + lift;
          g.line(sx, 50, sx + (i - 3), topY, '#261711', 5);
          g.line(sx, 48, sx + (i - 3), topY + 2, '#5e4030', 2);
          g.line(sx, 44, sx + (i - 3), topY + 6, '#d93822', 1);
          g.px(sx + (i - 3), topY, '#ff8f42');
        }
        g.ditherRect(14, 52, 36, 4, '#c9291a', '#75150d');
        return g;
      }

      if (kind === 'boulder_proj') {
        // 64x64 pixel-art cracked granite boulder wrapped in glowing red roots
        g.ellipse(32, 32, 24, 23, '#2d2f36');
        g.ellipse(31, 30, 21, 19, '#4c4f57');
        g.ellipse(27, 24, 15, 13, '#6b6f78');
        g.ellipse(23, 20, 8, 6, '#8f949e');
        // Deep pixel fissures
        g.line(20, 26, 35, 36, '#18191f', 3);
        g.line(35, 36, 47, 29, '#18191f', 2);
        g.line(32, 14, 35, 36, '#d93620', 2);
        g.line(35, 36, 26, 48, '#ff7733', 2);
        // Root tendril grips
        g.line(14, 40, 29, 32, '#3d281e', 3);
        g.line(29, 32, 46, 42, '#4f3325', 3);
        g.ellipse(18, 17, 5, 3, '#334f2c');
        return g;
      }

      // 'slam_ring': flat pixelated ground shockwave/telegraph ring
      g.ellipse(32, 32, 29, 29, '#e04224');
      g.clearEllipse(32, 32, 23, 23);
      g.ellipse(32, 32, 21, 21, '#ffa147');
      g.clearEllipse(32, 32, 18, 18);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        g.rect(Math.round(31 + Math.cos(a) * 26), Math.round(31 + Math.sin(a) * 26), 2, 2, '#fff0b3');
      }
      return g;
    },
    '',
  );
}

export function getWorldPropSpriteTexture(
  kind:
    | 'grass'
    | 'wildflower'
    | 'rock_cluster'
    | 'skull_pile'
    | 'gravestone'
    | 'raven'
    | 'fungi',
  frame: 0 | 1 = 0,
): THREE.Texture {
  const key = `prop64:${kind}:${frame}`;
  return spriteCache.getOrCreate(key, () => {
    const g = new PixelGrid(64);
    if (kind === 'grass' || kind === 'wildflower') {
      const dark = '#1d2b1a';
      const mid = '#304a29';
      const lt = '#4e733d';
      const tip = '#709954';
      const sway = frame === 1 ? 3 : 0;
      // Rich 64x64 multi-blade dark-fantasy meadow grass cluster
      g.line(16, 61, 9 + sway, 37, dark, 3);
      g.line(22, 61, 17 + sway, 26, mid, 3);
      g.line(28, 61, 26 + sway, 19, dark, 3);
      g.line(32, 61, 34 + sway, 22, lt, 3);
      g.line(38, 61, 44 + sway, 27, mid, 3);
      g.line(44, 61, 53 + sway, 35, dark, 3);
      g.line(25, 61, 22 + sway, 34, lt, 2);
      g.line(36, 61, 40 + sway, 36, lt, 2);

      g.rect(16 + sway, 24, 3, 3, tip);
      g.rect(25 + sway, 17, 3, 3, tip);
      g.rect(33 + sway, 20, 3, 3, tip);
      g.rect(43 + sway, 25, 3, 3, tip);

      if (kind === 'wildflower') {
        g.rect(20 + sway, 29, 4, 4, '#c7b887');
        g.px(21 + sway, 30, '#fff2c2');
        g.rect(41 + sway, 32, 4, 4, '#b88565');
        g.px(42 + sway, 33, '#ffd59c');
      }
      return g;
    }

    if (kind === 'rock_cluster') {
      // Crisp 64x64 faceted dark-fantasy boulders + mossy pebbles
      const stDk = '#252932';
      const stMd = '#434957';
      const stLt = '#687082';
      const stHi = '#8c95aa';
      const moss = '#2e4a27';
      // Main center-left stone
      g.ellipse(27, 47, 17, 13, stDk);
      g.ellipse(26, 44, 14, 10, stMd);
      g.ellipse(23, 39, 9, 5, stLt);
      g.rect(19, 36, 6, 3, stHi);
      // Secondary right stone
      g.ellipse(46, 51, 11, 8, stDk);
      g.ellipse(45, 49, 8, 6, stMd);
      g.rect(41, 45, 5, 3, stLt);
      // Front small pebbles
      g.ellipse(14, 56, 6, 4, stMd);
      g.ellipse(37, 57, 5, 3, stLt);
      // Cracks & moss patches
      g.line(22, 43, 30, 52, '#171a21', 2);
      g.ellipse(20, 52, 6, 3, moss);
      g.ellipse(45, 45, 4, 2, moss);
      return g;
    }

    if (kind === 'skull_pile') {
      const bone = '#c7bba6';
      const boneLt = '#e3d8c3';
      const boneDk = '#7d7263';
      const sock = '#141112';
      g.ellipse2(16, 27, 9, 3, '#26201c');
      g.rect2(9, 21, 7, 7, bone);
      g.rect2(10, 21, 5, 2, boneLt);
      g.px2(11, 24, sock);
      g.px2(14, 24, sock);
      g.rect2(11, 26, 3, 2, boneDk);
      g.rect2(17, 22, 6, 6, boneDk);
      g.rect2(18, 22, 4, 2, bone);
      g.px2(19, 25, sock);
      g.px2(21, 25, sock);
      g.line2(16, 10, 16, 23, '#6d7582');
      g.rect2(13, 13, 6, 1, '#85583a');
      g.px2(16, 11, '#9c4226');
      return g;
    }

    if (kind === 'gravestone') {
      const stDk = '#323640';
      const stMd = '#4e5463';
      const stLt = '#6c7487';
      const moss = '#2e4728';
      g.rect2(9, 27, 14, 3, stDk);
      g.rect2(11, 11, 10, 17, stMd);
      g.rect2(12, 9, 8, 3, stMd);
      g.rect2(13, 8, 6, 2, stLt);
      g.line2(16, 13, 16, 21, stDk);
      g.line2(13, 16, 19, 16, stDk);
      g.rect2(11, 22, 4, 4, moss);
      g.rect2(18, 12, 3, 2, moss);
      return g;
    }

    if (kind === 'fungi') {
      const capDk = '#5e4228';
      const capLt = '#b57b3d';
      const glow = '#ffd982';
      const stem = '#cfc4ad';
      g.rect2(10, 22, 3, 8, stem);
      g.ellipse2(11, 21, 5, 3, capDk);
      g.rect2(9, 19, 4, 2, capLt);
      g.px2(10, 19, glow);
      g.rect2(18, 24, 2, 6, stem);
      g.ellipse2(19, 23, 4, 2, capDk);
      g.px2(19, 22, glow);
      g.rect2(14, 26, 2, 4, stem);
      g.ellipse2(15, 25, 3, 2, capLt);
      g.px2(15, 24, glow);
      return g;
    }

    // Perched Raven 64x64
    const fDk = '#141720';
    const fMd = '#252b3b';
    const beak = '#787e8a';
    const tilt = frame === 1 ? 1 : 0;
    g.rect2(8, 26, 16, 3, '#382920');
    g.px2(14, 25, beak);
    g.px2(18, 25, beak);
    g.ellipse2(16, 20, 5, 5, fDk);
    g.ellipse2(14, 20, 3, 4, fMd);
    g.line2(12, 23, 9, 27, fDk);
    g.rect2(14, 12 + tilt, 5, 5, fDk);
    g.px2(17, 13 + tilt, '#d9d9e6');
    g.line2(19, 14 + tilt, 23, 15 + tilt, beak);
    if (frame === 1) {
      g.px2(12, 17, fMd);
    }
    return g;
  });
}
