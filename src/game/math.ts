import { GAME_CONFIG, type WorldObstacle } from './config';

export interface MoveInputAxes {
  forward: number; // +1 for W, -1 for S
  right: number; // +1 for D, -1 for A
}

export interface Vec2XZ {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function clampCameraPitch(
  pitch: number,
  minPitch = GAME_CONFIG.camera.minPitch,
  maxPitch = GAME_CONFIG.camera.maxPitch,
): number {
  return clampNumber(pitch, minPitch, maxPitch);
}

export function clampCameraDistance(
  distance: number,
  minDistance = GAME_CONFIG.camera.minDistance,
  maxDistance = GAME_CONFIG.camera.maxDistance,
): number {
  return clampNumber(distance, minDistance, maxDistance);
}

export function clampSensitivity(
  sensitivity: number,
  min = GAME_CONFIG.camera.minSensitivity,
  max = GAME_CONFIG.camera.maxSensitivity,
): number {
  return clampNumber(sensitivity, min, max);
}

export function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function dampNumber(
  current: number,
  target: number,
  lambda: number,
  dt: number,
): number {
  if (dt <= 0) return current;
  const factor = 1 - Math.exp(-lambda * dt);
  return current + (target - current) * factor;
}

export function dampAngle(
  current: number,
  target: number,
  lambda: number,
  dt: number,
): number {
  if (dt <= 0) return current;
  const diff = normalizeAngle(target - current);
  const factor = 1 - Math.exp(-lambda * dt);
  return normalizeAngle(current + diff * factor);
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clampNumber((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function lerpNumber(a: number, b: number, t: number): number {
  return a + (b - a) * clampNumber(t, 0, 1);
}

/**
 * Computes normalized XZ movement direction relative to camera horizontal yaw.
 */
export function computeCameraRelativeMoveDirection(
  axes: MoveInputAxes,
  cameraYaw: number,
): Vec2XZ {
  const rawForward = axes.forward;
  const rawRight = axes.right;
  const lenSq = rawForward * rawForward + rawRight * rawRight;
  if (lenSq < 1e-6) {
    return { x: 0, z: 0 };
  }

  const invLen = 1 / Math.sqrt(lenSq);
  const f = rawForward * invLen;
  const r = rawRight * invLen;

  const sinYaw = Math.sin(cameraYaw);
  const cosYaw = Math.cos(cameraYaw);

  const forwardX = -sinYaw;
  const forwardZ = -cosYaw;
  const rightX = cosYaw;
  const rightZ = -sinYaw;

  const worldX = forwardX * f + rightX * r;
  const worldZ = forwardZ * f + rightZ * r;
  const worldLen = Math.hypot(worldX, worldZ);

  if (worldLen < 1e-6) {
    return { x: 0, z: 0 };
  }

  return {
    x: worldX / worldLen,
    z: worldZ / worldLen,
  };
}

/**
 * Continuous heightfield for "A Marca da Cinza" and Vorgrath's forest clearing at (0, -26).
 */
export function terrainHeightAt(x: number, z: number): number {
  const distFromSpawn = Math.hypot(x - 0, z - 10);
  const plazaBlend = clampNumber((distFromSpawn - 5.5) / 5.5, 0, 1);

  // Forest clearing plateau around (0, -26) so Vorgrath emergence & combat arena stay clean and flat
  const distFromClearing = Math.hypot(x - GAME_CONFIG.boss.arenaX, z - GAME_CONFIG.boss.arenaZ);
  const clearingFlatBlend = clampNumber((distFromClearing - 11.5) / 5.0, 0, 1);

  // Stone road corridor from z = 14 to z = -15
  const roadHalfWidth = 3.6;
  const distFromRoadCenter = Math.abs(x - Math.sin(z * 0.08) * 1.4);
  const roadBlend = clampNumber((distFromRoadCenter - roadHalfWidth) / 4.0, 0, 1);

  // Gentle rise toward the northern ridge / forest clearing
  const northSlope = clampNumber((-z - 8) / 44, 0, 1) * 1.65;

  // Rolling dark fantasy moor undulations outside flat plazas & road
  const hills =
    (Math.sin(x * 0.095) * Math.cos(z * 0.09) * 1.1 +
      Math.sin(x * 0.21 + 1.1) * Math.sin(z * 0.17 - 0.5) * 0.42) *
    plazaBlend *
    clearingFlatBlend *
    (0.25 + 0.75 * roadBlend);

  // Outer perimeter natural ridge beyond worldRadius - 8
  const radialDist = Math.hypot(x, z);
  const rimStart = GAME_CONFIG.worldRadius - 8;
  const rimT = clampNumber((radialDist - rimStart) / 14, 0, 1);
  const rimHeight = rimT * rimT * 8.5;

  // Sanctum dais plateau near (0, -54)
  const distToSanctum = Math.hypot(x - GAME_CONFIG.landmark.x, z - GAME_CONFIG.landmark.z);
  const daisPlateau = (1 - clampNumber((distToSanctum - 7.5) / 5, 0, 1)) * 0.65;

  return northSlope + hills + rimHeight + daisPlateau;
}

/**
 * Resolves 2D collisions between a circular actor and static world obstacles + outer playable boundary.
 */
export function resolveCircleObstacles(
  x: number,
  z: number,
  actorRadius: number,
  obstacles: readonly WorldObstacle[],
  worldRadius = GAME_CONFIG.worldRadius,
): Vec2XZ {
  let px = x;
  let pz = z;

  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      if (obs.kind === 'circle') {
        const dx = px - obs.x;
        const dz = pz - obs.z;
        const minDist = actorRadius + obs.radius;
        const distSq = dx * dx + dz * dz;

        if (distSq < minDist * minDist) {
          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            const push = minDist - dist;
            px += (dx / dist) * push;
            pz += (dz / dist) * push;
          } else {
            px += minDist;
          }
        }
      } else {
        const closestX = clampNumber(px, obs.x - obs.halfWidth, obs.x + obs.halfWidth);
        const closestZ = clampNumber(pz, obs.z - obs.halfDepth, obs.z + obs.halfDepth);
        const dx = px - closestX;
        const dz = pz - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < actorRadius * actorRadius) {
          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            const push = actorRadius - dist;
            px += (dx / dist) * push;
            pz += (dz / dist) * push;
          } else {
            const overlapLeft = px - (obs.x - obs.halfWidth);
            const overlapRight = obs.x + obs.halfWidth - px;
            const overlapTop = pz - (obs.z - obs.halfDepth);
            const overlapBottom = obs.z + obs.halfDepth - pz;
            const minOverlap = Math.min(overlapLeft, overlapRight, overlapTop, overlapBottom);
            if (minOverlap === overlapLeft) px = obs.x - obs.halfWidth - actorRadius;
            else if (minOverlap === overlapRight) px = obs.x + obs.halfWidth + actorRadius;
            else if (minOverlap === overlapTop) pz = obs.z - obs.halfDepth - actorRadius;
            else pz = obs.z + obs.halfDepth + actorRadius;
          }
        }
      }
    }

    const maxAllowedRadius = Math.max(1, worldRadius - actorRadius);
    const rSq = px * px + pz * pz;
    if (rSq > maxAllowedRadius * maxAllowedRadius) {
      const r = Math.sqrt(rSq);
      px = (px / r) * maxAllowedRadius;
      pz = (pz / r) * maxAllowedRadius;
    }
  }

  return { x: px, z: pz };
}

/**
 * Computes spherical third-person orbit camera position and ensures it never dips below terrain.
 */
export function computeCameraPosition(
  target: Vec3,
  yaw: number,
  pitch: number,
  distance: number,
  heightAt: (x: number, z: number) => number = terrainHeightAt,
  minTerrainClearance = GAME_CONFIG.camera.minTerrainClearance,
): Vec3 {
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);

  const camX = target.x + Math.sin(yaw) * cosPitch * distance;
  const camZ = target.z + Math.cos(yaw) * cosPitch * distance;
  const desiredY = target.y + sinPitch * distance;

  const groundY = heightAt(camX, camZ);
  const camY = Math.max(desiredY, groundY + minTerrainClearance);

  return { x: camX, y: camY, z: camZ };
}
