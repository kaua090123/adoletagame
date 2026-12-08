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

export interface ZoneAtmosphereProfile {
  darkness: number; // 0 (Cinzavale) -> 1 (Clearing / Deep Path)
  fogDensityScale: number;
  ambientScale: number;
  fogTintHex: number;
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
  const span = edge1 - edge0;
  if (Math.abs(span) < 1e-6) return x >= edge1 ? 1 : 0;
  const t = clampNumber((x - edge0) / span, 0, 1);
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
 * Centerline of the winding "Caminho dos que Não Retornaram" between z = -10 and z = -108.
 */
export function forgottenPathCenterX(z: number): number {
  if (z >= -10) return Math.sin(z * 0.04) * 1.4;
  if (z <= -108) return 0;
  const t = clampNumber((-z - 10) / 98, 0, 1);
  const env = Math.sin(t * Math.PI);
  return Math.sin(z * 0.062) * 7.2 * env;
}

/**
 * Continuous heightfield for Cinzavale, Moat, Caminho dos que Não Retornaram,
 * Vorgrath's far clearing at (0, -134), and Santuário at (0, -182).
 */
export function terrainHeightAt(x: number, z: number): number {
  // 1. Massive Cinzavale plateau around (0, 100) keeping 56m+ interior flat for walkable streets & interiors
  const distFromCityX = Math.abs(x - GAME_CONFIG.city.x);
  const distFromCityZ = Math.abs(z - GAME_CONFIG.city.z);
  const boxDistCity = Math.max(distFromCityX - 58, distFromCityZ - 58, 0);
  const cityFlatBlend = clampNumber(boxDistCity / 12, 0, 1);

  // 2. Northern Moat recessed trench at z = 38 across the city front (so water visibly flows under the drawbridge)
  const moatZDist = Math.abs(z - GAME_CONFIG.moat.z);
  const moatXBlend = 1 - smoothstep(GAME_CONFIG.moat.halfWidth - 4, GAME_CONFIG.moat.halfWidth + 4, Math.abs(x));
  const moatZBlend = 1 - smoothstep(GAME_CONFIG.moat.halfDepth - 1.4, GAME_CONFIG.moat.halfDepth + 1.5, moatZDist);
  const moatRecess = moatXBlend * moatZBlend * 1.85;

  // 3. Vorgrath clearing plateau around (0, -134)
  const distFromClearing = Math.hypot(x - GAME_CONFIG.boss.arenaX, z - GAME_CONFIG.boss.arenaZ);
  const clearingFlatBlend = clampNumber((distFromClearing - 23.0) / 8.0, 0, 1);

  // 4. Outskirts road (z = 32..-10) & winding Caminho dos que Não Retornaram (z = -10..-108)
  const roadCenterX = forgottenPathCenterX(z);
  const distFromRoadCenter = Math.abs(x - roadCenterX);
  const isGorge = z <= -10 && z >= -108;
  const roadHalfWidth = isGorge ? 5.2 : 4.2;
  const roadBlend = clampNumber((distFromRoadCenter - roadHalfWidth) / 5.5, 0, 1);

  // Natural ridge crest near z = -22..-42 & gorge flanks hiding Vorgrath's clearing from Cinzavale
  const gorgeWallEnv =
    z < -12 && z > -108
      ? Math.sin(clampNumber((-z - 12) / 96, 0, 1) * Math.PI)
      : 0;
  const gorgeFlankBanks = gorgeWallEnv * smoothstep(6.2, 19.5, distFromRoadCenter) * 4.4;

  // Horizon crest ridge around z = -34 so the far clearing is screened from the city gatehouse
  const sightScreenRidge =
    Math.exp(-Math.pow((z + 34) / 14, 2)) * (0.95 + roadBlend * 1.45);

  // Gradual ascent toward the northern mountains and clearing
  const northSlope = clampNumber((-z - 14) / 130, 0, 1) * 2.2;

  // Undulating dark fantasy moorland hills outside flat city, road & clearing
  const hills =
    (Math.sin(x * 0.065) * Math.cos(z * 0.062) * 1.45 +
      Math.sin(x * 0.16 + 1.1) * Math.sin(z * 0.14 - 0.5) * 0.55) *
    cityFlatBlend *
    clearingFlatBlend *
    (0.18 + 0.82 * roadBlend);

  // Outer perimeter natural mountain rim beyond worldRadius - 14
  const radialDist = Math.hypot(x, z);
  const rimStart = GAME_CONFIG.worldRadius - 14;
  const rimT = clampNumber((radialDist - rimStart) / 18, 0, 1);
  const rimHeight = rimT * rimT * 11.5;

  // Sanctum dais plateau near (0, -182)
  const distToSanctum = Math.hypot(x - GAME_CONFIG.landmark.x, z - GAME_CONFIG.landmark.z);
  const daisPlateau = (1 - clampNumber((distToSanctum - 11.5) / 6.5, 0, 1)) * 0.95;

  return Math.max(
    -2.2,
    northSlope + hills + gorgeFlankBanks + sightScreenRidge + rimHeight + daisPlateau - moatRecess,
  );
}

/**
 * Effective walkable floor height accounting for the raised wooden Drawbridge deck over the recessed moat.
 */
export function surfaceHeightAt(x: number, z: number, drawbridgeLowered = true): number {
  const baseH = terrainHeightAt(x, z);
  if (
    drawbridgeLowered &&
    Math.abs(x) <= GAME_CONFIG.moat.bridgeHalfWidth + 0.15 &&
    Math.abs(z - GAME_CONFIG.moat.z) <= GAME_CONFIG.moat.halfDepth + 0.9
  ) {
    return Math.max(baseH, 0.22);
  }
  return baseH;
}

/**
 * Progressive atmospheric profile along the northward journey:
 * Cinzavale (calm amber/slate) -> Caminho dos que Não Retornaram (oppressive shadow & mist) -> Clearing (heavy dread).
 */
export function evaluateZoneAtmosphere(z: number): ZoneAtmosphereProfile {
  const pathProgress = smoothstep(8, -112, z);
  const clearingBoost = smoothstep(-106, -128, z) * 0.18;
  const darkness = clampNumber(pathProgress * 0.82 + clearingBoost, 0, 1);

  return {
    darkness,
    fogDensityScale: lerpNumber(0.88, 1.88, darkness),
    ambientScale: lerpNumber(1.06, 0.48, darkness),
    fogTintHex: darkness > 0.55 ? 0x0e121b : 0x181d2b,
  };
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
        const minDist = actorRadius + obs.radius;
        const dx = px - obs.x;
        if (dx > minDist || dx < -minDist) continue;
        const dz = pz - obs.z;
        if (dz > minDist || dz < -minDist) continue;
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
        const marginX = obs.halfWidth + actorRadius;
        if (px > obs.x + marginX || px < obs.x - marginX) continue;
        const marginZ = obs.halfDepth + actorRadius;
        if (pz > obs.z + marginZ || pz < obs.z - marginZ) continue;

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

/**
 * Computes the character facing yaw corresponding to the camera's forward look direction on XZ.
 */
export function computeCameraAimYaw(cameraYaw: number): number {
  return normalizeAngle(Math.atan2(-Math.sin(cameraYaw), -Math.cos(cameraYaw)));
}

export function pointHitsObstacle(
  x: number,
  z: number,
  actorRadius: number,
  obstacles: readonly WorldObstacle[],
  worldRadius = GAME_CONFIG.worldRadius,
): boolean {
  const maxR = Math.max(1, worldRadius - actorRadius);
  if (x * x + z * z > maxR * maxR) return true;

  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (obs.kind === 'circle') {
      const minDist = actorRadius + obs.radius;
      const dx = x - obs.x;
      if (dx > minDist || dx < -minDist) continue;
      const dz = z - obs.z;
      if (dz > minDist || dz < -minDist) continue;
      if (dx * dx + dz * dz < minDist * minDist) return true;
    } else {
      const marginX = obs.halfWidth + actorRadius;
      if (x > obs.x + marginX || x < obs.x - marginX) continue;
      const marginZ = obs.halfDepth + actorRadius;
      if (z > obs.z + marginZ || z < obs.z - marginZ) continue;
      const cx = clampNumber(x, obs.x - obs.halfWidth, obs.x + obs.halfWidth);
      const cz = clampNumber(z, obs.z - obs.halfDepth, obs.z + obs.halfDepth);
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz < actorRadius * actorRadius) return true;
    }
  }
  return false;
}

/**
 * Steers a 2D circle smoothly around obstacles toward (targetX, targetZ).
 */
export function steerAroundObstacles(
  fromX: number,
  fromZ: number,
  targetX: number,
  targetZ: number,
  stepDist: number,
  actorRadius: number,
  obstacles: readonly WorldObstacle[],
  worldRadius = GAME_CONFIG.worldRadius,
  preferredSign: 1 | -1 = 1,
): { x: number; z: number; dirX: number; dirZ: number; moved: number; chosenSign: 1 | -1 } {
  const dx = targetX - fromX;
  const dz = targetZ - fromZ;
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-5 || stepDist <= 1e-6) {
    return {
      x: fromX,
      z: fromZ,
      dirX: dist > 1e-5 ? dx / dist : 0,
      dirZ: dist > 1e-5 ? dz / dist : 1,
      moved: 0,
      chosenSign: preferredSign,
    };
  }

  const baseAngle = Math.atan2(dx, dz);
  const s = preferredSign;
  const candidateOffsets = [
    0,
    0.35 * s,
    -0.35 * s,
    0.72 * s,
    -0.72 * s,
    1.15 * s,
    -1.15 * s,
    1.55 * s,
    -1.55 * s,
    2.05 * s,
    -2.05 * s,
  ];
  const probeDist = Math.min(dist, Math.max(stepDist * 2.5, 0.85));

  let bestScore = -Infinity;
  let bestPos = { x: fromX, z: fromZ };
  let bestDirX = dx / dist;
  let bestDirZ = dz / dist;
  let bestSign: 1 | -1 = preferredSign;

  for (let i = 0; i < candidateOffsets.length; i++) {
    const off = candidateOffsets[i];
    const ang = baseAngle + off;
    const candDirX = Math.sin(ang);
    const candDirZ = Math.cos(ang);

    const lookX = fromX + candDirX * probeDist;
    const lookZ = fromZ + candDirZ * probeDist;
    const lookBlocked = pointHitsObstacle(lookX, lookZ, actorRadius * 0.96, obstacles, worldRadius);

    const rawStepX = fromX + candDirX * stepDist;
    const rawStepZ = fromZ + candDirZ * stepDist;
    const resolved = resolveCircleObstacles(
      rawStepX,
      rawStepZ,
      actorRadius,
      obstacles,
      worldRadius,
    );
    const actualMove = Math.hypot(resolved.x - fromX, resolved.z - fromZ);
    const progress =
      (dist - Math.hypot(targetX - resolved.x, targetZ - resolved.z)) / Math.max(1e-4, stepDist);
    const deflection = Math.hypot(resolved.x - rawStepX, resolved.z - rawStepZ);

    const score =
      (lookBlocked ? -1.4 : 0.8) +
      progress * 1.4 +
      (actualMove / Math.max(1e-4, stepDist)) * 0.65 -
      deflection * 2.0 -
      Math.abs(off) * 0.14;

    if (score > bestScore) {
      bestScore = score;
      bestPos = resolved;
      bestDirX = candDirX;
      bestDirZ = candDirZ;
      if (Math.abs(off) > 0.05) {
        bestSign = off > 0 ? 1 : -1;
      }
    }
  }

  return {
    x: bestPos.x,
    z: bestPos.z,
    dirX: bestDirX,
    dirZ: bestDirZ,
    moved: Math.hypot(bestPos.x - fromX, bestPos.z - fromZ),
    chosenSign: bestSign,
  };
}
