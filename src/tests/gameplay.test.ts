import { describe, expect, it } from 'vitest';
import { GAME_CONFIG, type WorldObstacle } from '../game/config';
import {
  clampCameraDistance,
  clampCameraPitch,
  clampSensitivity,
  computeCameraAimYaw,
  computeCameraPosition,
  computeCameraRelativeMoveDirection,
  dampAngle,
  dampNumber,
  normalizeAngle,
  pointHitsObstacle,
  resolveCircleObstacles,
  steerAroundObstacles,
  terrainHeightAt,
} from '../game/math';
import { InputState } from '../game/input/InputManager';

describe('ECLIPSE Stage 1 — Camera-relative movement & normalization', () => {
  it('returns zero vector when no movement key is pressed', () => {
    const dir = computeCameraRelativeMoveDirection({ forward: 0, right: 0 }, 0);
    expect(dir.x).toBe(0);
    expect(dir.z).toBe(0);
  });

  it('moves north (-Z) when pressing W with default cameraYaw = 0', () => {
    const dir = computeCameraRelativeMoveDirection({ forward: 1, right: 0 }, 0);
    expect(dir.x).toBeCloseTo(0, 6);
    expect(dir.z).toBeCloseTo(-1, 6);
  });

  it('moves east (+X) when pressing D with default cameraYaw = 0', () => {
    const dir = computeCameraRelativeMoveDirection({ forward: 0, right: 1 }, 0);
    expect(dir.x).toBeCloseTo(1, 6);
    expect(dir.z).toBeCloseTo(0, 6);
  });

  it('normalizes diagonal movement (W + D) to unit length 1.0', () => {
    const dir = computeCameraRelativeMoveDirection({ forward: 1, right: 1 }, 0.7);
    const length = Math.hypot(dir.x, dir.z);
    expect(length).toBeCloseTo(1, 6);
  });

  it('rotates W forward direction with camera yaw (90 deg left -> -X)', () => {
    const dir = computeCameraRelativeMoveDirection({ forward: 1, right: 0 }, Math.PI / 2);
    expect(dir.x).toBeCloseTo(-1, 5);
    expect(dir.z).toBeCloseTo(0, 5);
  });

  it('rotates W forward direction with camera yaw (180 deg -> +Z)', () => {
    const dir = computeCameraRelativeMoveDirection({ forward: 1, right: 0 }, Math.PI);
    expect(dir.x).toBeCloseTo(0, 5);
    expect(dir.z).toBeCloseTo(1, 5);
  });

  it('aligns character aim yaw strictly with camera forward look vector', () => {
    const samples = [0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.73, -2.1];
    for (const camYaw of samples) {
      const aimYaw = computeCameraAimYaw(camYaw);
      expect(Math.sin(aimYaw)).toBeCloseTo(-Math.sin(camYaw), 6);
      expect(Math.cos(aimYaw)).toBeCloseTo(-Math.cos(camYaw), 6);
    }
  });
});

describe('ECLIPSE Stage 1 — Camera clamping & terrain clearance', () => {
  it('clamps extreme vertical camera pitch angles', () => {
    expect(clampCameraPitch(-2)).toBe(GAME_CONFIG.camera.minPitch);
    expect(clampCameraPitch(5)).toBe(GAME_CONFIG.camera.maxPitch);
    expect(clampCameraPitch(0.5)).toBe(0.5);
  });

  it('clamps zoom distance between minDistance and maxDistance', () => {
    expect(clampCameraDistance(0.2)).toBe(GAME_CONFIG.camera.minDistance);
    expect(clampCameraDistance(100)).toBe(GAME_CONFIG.camera.maxDistance);
    expect(clampCameraDistance(6.5)).toBe(6.5);
  });

  it('clamps camera sensitivity within valid bounds', () => {
    expect(clampSensitivity(0.01)).toBe(GAME_CONFIG.camera.minSensitivity);
    expect(clampSensitivity(99)).toBe(GAME_CONFIG.camera.maxSensitivity);
    expect(clampSensitivity(1.25)).toBe(1.25);
  });

  it('prevents camera position from dipping beneath elevated terrain', () => {
    const pos = computeCameraPosition(
      { x: 0, y: 1.4, z: 10 },
      0,
      0.05,
      8,
      () => 5.0,
      0.65,
    );
    expect(pos.y).toBeGreaterThanOrEqual(5.65);
  });
});

describe('ECLIPSE Stage 1 — Collisions & terrain continuity', () => {
  const obstacles: WorldObstacle[] = [
    { kind: 'circle', id: 'pillar', x: 0, z: 0, radius: 1.0 },
    { kind: 'box', id: 'wall', x: 5, z: 0, halfWidth: 1.0, halfDepth: 2.0 },
  ];

  it('pushes actor outside solid circular obstacle', () => {
    const resolved = resolveCircleObstacles(0.5, 0, 0.45, obstacles, 50);
    const dist = Math.hypot(resolved.x, resolved.z);
    expect(dist).toBeGreaterThanOrEqual(1.449);
  });

  it('pushes actor outside solid AABB wall and supports sliding along Z', () => {
    const resolved = resolveCircleObstacles(4.2, 0.8, 0.45, obstacles, 50);
    expect(resolved.x).toBeLessThanOrEqual(5 - 1.0 - 0.45 + 1e-5);
    expect(resolved.z).toBeCloseTo(0.8, 4);
  });

  it('enforces outer world radius boundary', () => {
    const resolved = resolveCircleObstacles(90, 0, 0.45, [], 56);
    const dist = Math.hypot(resolved.x, resolved.z);
    expect(dist).toBeLessThanOrEqual(56 - 0.45 + 1e-5);
  });

  it('steers smoothly around blocking obstacles without clipping or teleporting', () => {
    let x = 0;
    let z = -3.2;
    let sign: 1 | -1 = 1;
    const blockingPillar: WorldObstacle[] = [{ kind: 'circle', id: 'p', x: 0, z: 0, radius: 1.0 }];
    for (let i = 0; i < 65; i++) {
      const step = steerAroundObstacles(x, z, 0, 3.2, 0.14, 0.45, blockingPillar, 50, sign);
      expect(step.moved).toBeLessThanOrEqual(0.141);
      expect(pointHitsObstacle(step.x, step.z, 0.44, blockingPillar, 50)).toBe(false);
      x = step.x;
      z = step.z;
      sign = step.chosenSign;
      if (Math.hypot(0 - x, 3.2 - z) < 0.25) break;
    }
    expect(Math.hypot(0 - x, 3.2 - z)).toBeLessThan(0.35);
  });

  it('keeps spawn plaza grounded and terrain finite everywhere', () => {
    const hSpawn = terrainHeightAt(GAME_CONFIG.player.spawnX, GAME_CONFIG.player.spawnZ);
    const hNearSpawn = terrainHeightAt(GAME_CONFIG.player.spawnX + 1.5, GAME_CONFIG.player.spawnZ - 1.5);
    expect(Number.isFinite(hSpawn)).toBe(true);
    expect(Math.abs(hSpawn - hNearSpawn)).toBeLessThan(0.25);
  });
});

describe('ECLIPSE Stage 1 — InputState focus loss & damping math', () => {
  it('clears all held keys and drag state on releaseAll (blur hygiene)', () => {
    const input = new InputState();
    input.setKey('KeyW', true);
    input.setKey('KeyD', true);
    input.setDragging(true);
    expect(input.getMoveAxes()).toEqual({ forward: 1, right: 1 });

    input.releaseAll();
    expect(input.getMoveAxes()).toEqual({ forward: 0, right: 0 });
    expect(input.isDragging).toBe(false);
  });

  it('normalizes and damps angles across the -PI/+PI wrap boundary', () => {
    expect(normalizeAngle(Math.PI * 1.5)).toBeCloseTo(-Math.PI / 2, 6);
    const damped = dampAngle(Math.PI - 0.1, -Math.PI + 0.1, 10, 0.016);
    expect(Math.abs(damped)).toBeGreaterThan(2.9);
    expect(dampNumber(0, 10, 10, 0.1)).toBeGreaterThan(5);
  });
});
