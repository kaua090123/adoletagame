import * as THREE from 'three';

export interface PixelWorldTextures {
  cobbleAlbedo: THREE.CanvasTexture;
  timberAlbedo: THREE.CanvasTexture;
  plasterAlbedo: THREE.CanvasTexture;
  roofSlateAlbedo: THREE.CanvasTexture;
  roofClayAlbedo: THREE.CanvasTexture;
  foliageAlbedo: THREE.CanvasTexture;
  waterAlbedo: THREE.CanvasTexture;
  clothCrimsonAlbedo: THREE.CanvasTexture;
  clothBlueAlbedo: THREE.CanvasTexture;
  clothGreenAlbedo: THREE.CanvasTexture;
  clothGoldAlbedo: THREE.CanvasTexture;
  clothTatteredAlbedo: THREE.CanvasTexture;
  rustIronAlbedo: THREE.CanvasTexture;
  runeStoneAlbedo: THREE.CanvasTexture;
  mossAlbedo: THREE.CanvasTexture;
}

export interface ProceduralTextureSet {
  stoneAlbedo: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  earthAlbedo: THREE.CanvasTexture;
  earthBump: THREE.CanvasTexture;
  ironBump: THREE.CanvasTexture;
  barkAlbedo: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  particleSoft: THREE.CanvasTexture;
  pixelWorld?: PixelWorldTextures;
  dispose: () => void;
}

const TEX_SIZE = 64;

function createPrng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makePixelCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = TEX_SIZE;
  canvas.height = TEX_SIZE;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

function configurePixelTexture(
  tex: THREE.CanvasTexture,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
): THREE.CanvasTexture {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = 1;
  tex.needsUpdate = true;
  return tex;
}

function setPx(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  const ix = ((Math.floor(x) % TEX_SIZE) + TEX_SIZE) % TEX_SIZE;
  const iy = ((Math.floor(y) % TEX_SIZE) + TEX_SIZE) % TEX_SIZE;
  ctx.fillStyle = color;
  ctx.fillRect(ix, iy, 1, 1);
}

function buildWovenClothTexture(
  baseRgb: [number, number, number],
  trimHex: string,
  rand: () => number,
  tattered = false,
): THREE.CanvasTexture {
  const { canvas, ctx } = makePixelCanvas();
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const weave = (x + y) % 2 === 0 ? 5 : -5;
      const fold = x % 12 === 0 ? -11 : x % 12 === 4 ? 7 : 0;
      const speck = tattered && rand() < 0.14 ? -14 : rand() < 0.12 ? 6 : 0;
      const r = Math.max(8, Math.min(245, baseRgb[0] + weave + fold + speck));
      const g = Math.max(8, Math.min(245, baseRgb[1] + weave + fold + speck));
      const b = Math.max(8, Math.min(245, baseRgb[2] + weave + fold + speck));
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  if (!tattered) {
    for (let x = 0; x < TEX_SIZE; x++) {
      setPx(ctx, x, 3, trimHex);
      setPx(ctx, x, 4, trimHex);
      setPx(ctx, x, TEX_SIZE - 5, trimHex);
      setPx(ctx, x, TEX_SIZE - 4, trimHex);
      if (x % 4 === 0) {
        setPx(ctx, x, 6, trimHex);
        setPx(ctx, x, TEX_SIZE - 7, trimHex);
      }
    }
  }
  return configurePixelTexture(new THREE.CanvasTexture(canvas), true, 1, 1);
}

/**
 * Generates seamless 64x64 pixel-art world textures
 * with strict NearestFilter sampling and zero mipmap blurring.
 */
export function createProceduralTextureSet(_maxAnisotropy: number): ProceduralTextureSet {
  const rand = createPrng(40921);

  // 1. 64x64 Seamless Weathered Gothic Stone & Rock Masonry (albedo + bump)
  const { canvas: stoneCanvas, ctx: sCtx } = makePixelCanvas();
  const { canvas: stoneBumpCanvas, ctx: sbCtx } = makePixelCanvas();
  sCtx.fillStyle = '#15181f';
  sCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  sbCtx.fillStyle = '#1c1c1c';
  sbCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  const brickRows = 8;
  const rowH = TEX_SIZE / brickRows; // 8px high courses
  const brickCols = 4;
  const colW = TEX_SIZE / brickCols; // 16px wide stones

  for (let r = 0; r < brickRows; r++) {
    const shift = (r % 2) * 8;
    for (let c = 0; c < brickCols; c++) {
      const bx = c * colW + shift;
      const by = r * rowH;
      const base = 44 + Math.floor(rand() * 18);
      const blue = base + 8 + Math.floor(rand() * 7);

      for (let py = 1; py < rowH - 1; py++) {
        for (let px = 1; px < colW - 1; px++) {
          const x = bx + px;
          const y = by + py;
          let tone = base;
          let bump = 162;
          if (py === 1 || px === 1) {
            tone += 16;
            bump = 220;
          } else if (py === rowH - 2 || px === colW - 2) {
            tone -= 12;
            bump = 98;
          } else if (rand() < 0.16) {
            tone += rand() > 0.5 ? 7 : -8;
            bump += rand() > 0.5 ? 26 : -28;
          }
          setPx(sCtx, x, y, `rgb(${tone}, ${tone + 3}, ${blue + (tone - base)})`);
          setPx(sbCtx, x, y, `rgb(${bump}, ${bump}, ${bump})`);
        }
      }
      // Micro-fissure or lichen on select stones
      if (rand() < 0.45) {
        const fx = bx + 4 + Math.floor(rand() * 6);
        setPx(sCtx, fx, by + 3, '#222630');
        setPx(sCtx, fx + 1, by + 4, '#222630');
        setPx(sbCtx, fx, by + 3, '#525252');
      }
      if (rand() < 0.5) {
        setPx(sCtx, bx + 2, by + rowH - 2, '#2d452a');
        setPx(sCtx, bx + 3, by + rowH - 2, '#3d5e37');
        setPx(sCtx, bx + 4, by + rowH - 1, '#263a22');
      }
    }
  }

  const stoneAlbedo = configurePixelTexture(new THREE.CanvasTexture(stoneCanvas), true, 2, 2);
  const stoneBump = configurePixelTexture(new THREE.CanvasTexture(stoneBumpCanvas), false, 2, 2);

  // 2. 64x64 Seamless Lush Dark-Fantasy Meadow Earth, Grass & Pebble Tile
  const { canvas: earthCanvas, ctx: eCtx } = makePixelCanvas();
  const { canvas: earthBumpCanvas, ctx: ebCtx } = makePixelCanvas();

  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const wave = Math.sin((x / TEX_SIZE) * Math.PI * 4) * Math.cos((y / TEX_SIZE) * Math.PI * 4);
      const n = rand();
      let col = '#21331e';
      let bmp = 135;
      if (n < 0.16 || wave < -0.5) {
        col = '#1a2619';
        bmp = 95;
      } else if (n < 0.34) {
        col = '#2a261f';
        bmp = 115;
      } else if (n < 0.68 || wave > 0.3) {
        col = '#284023';
        bmp = 158;
      } else if (n < 0.88) {
        col = '#38542e';
        bmp = 180;
      } else {
        col = '#4a683a';
        bmp = 195;
      }
      eCtx.fillStyle = col;
      eCtx.fillRect(x, y, 1, 1);
      ebCtx.fillStyle = `rgb(${bmp}, ${bmp}, ${bmp})`;
      ebCtx.fillRect(x, y, 1, 1);
    }
  }
  // Crisp grass tuft clusters and scattered mossy pebbles
  for (let i = 0; i < 42; i++) {
    const px = Math.floor(rand() * TEX_SIZE);
    const py = Math.floor(rand() * TEX_SIZE);
    if (i % 5 === 0) {
      setPx(eCtx, px, py, '#4a4d54');
      setPx(eCtx, px + 1, py, '#373a40');
      setPx(eCtx, px, py + 1, '#292c32');
      setPx(ebCtx, px, py, '#d2d2d2');
    } else {
      setPx(eCtx, px, py, '#324d29');
      setPx(eCtx, px - 1, py - 1, '#4c6d3c');
      setPx(eCtx, px + 1, py - 1, '#587c45');
      if (i % 9 === 0) {
        setPx(eCtx, px, py - 2, '#9c9e78');
      }
    }
  }

  const earthAlbedo = configurePixelTexture(new THREE.CanvasTexture(earthCanvas), true, 128, 128);
  const earthBump = configurePixelTexture(new THREE.CanvasTexture(earthBumpCanvas), false, 128, 128);

  // 3. 64x64 Hammered Weathered Iron Bump & Albedo
  const { canvas: ironCanvas, ctx: iCtx } = makePixelCanvas();
  const { canvas: rustIronCanvas, ctx: riCtx } = makePixelCanvas();
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const band = y % 16 === 0 || x % 32 === 0;
      const v = band ? 60 : 108 + Math.floor(rand() * 72);
      iCtx.fillStyle = `rgb(${v}, ${v}, ${v})`;
      iCtx.fillRect(x, y, 1, 1);
      const baseFe = band ? 26 : 44 + Math.floor(rand() * 18);
      const isRust = rand() < 0.13;
      riCtx.fillStyle = isRust
        ? `rgb(${82 + Math.floor(rand() * 20)}, ${46 + Math.floor(rand() * 14)}, 34)`
        : `rgb(${baseFe}, ${baseFe + 4}, ${baseFe + 11})`;
      riCtx.fillRect(x, y, 1, 1);
    }
  }
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 2; c++) {
      const rx = c * 32 + 4;
      const ry = r * 16 + 4;
      setPx(iCtx, rx, ry, '#ededed');
      setPx(riCtx, rx, ry, '#737d8c');
      setPx(riCtx, rx + 24, ry, '#737d8c');
    }
  }
  const ironBump = configurePixelTexture(new THREE.CanvasTexture(ironCanvas), false, 2, 2);
  const rustIronAlbedo = configurePixelTexture(new THREE.CanvasTexture(rustIronCanvas), true, 2, 2);

  // 4. 64x64 Seamless Deep-Furrowed Ancient Charcoal Bark
  const { canvas: barkCanvas, ctx: bCtx } = makePixelCanvas();
  const { canvas: barkBumpCanvas, ctx: bbCtx } = makePixelCanvas();
  for (let x = 0; x < TEX_SIZE; x++) {
    const isRidge = x % 6 === 2 || x % 6 === 3;
    const isDeep = x % 6 === 0;
    for (let y = 0; y < TEX_SIZE; y++) {
      const wobble = (x + Math.floor(Math.sin(y * 0.28) * 1.5 + 8)) % 6;
      let col = '#2a211b';
      let bmp = 112;
      if (isDeep || wobble === 0) {
        col = '#110d0b';
        bmp = 28;
      } else if (isRidge && rand() > 0.2) {
        col = rand() > 0.7 ? '#4d3f34' : '#382c23';
        bmp = 200;
      }
      if (rand() < 0.065) {
        col = '#2d4725';
        bmp = 152;
      }
      bCtx.fillStyle = col;
      bCtx.fillRect(x, y, 1, 1);
      bbCtx.fillStyle = `rgb(${bmp}, ${bmp}, ${bmp})`;
      bbCtx.fillRect(x, y, 1, 1);
    }
  }
  const barkAlbedo = configurePixelTexture(new THREE.CanvasTexture(barkCanvas), true, 2, 3);
  const barkBump = configurePixelTexture(new THREE.CanvasTexture(barkBumpCanvas), false, 2, 3);

  // 5. 64x64 Pixel-Art Contact Shadow Disc
  const { canvas: shadowCanvas, ctx: shCtx } = makePixelCanvas();
  shCtx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const dx = (x - 31.5) / 28;
      const dy = (y - 31.5) / 28;
      const d = Math.hypot(dx, dy);
      if (d < 0.48) {
        shCtx.fillStyle = 'rgba(0, 0, 0, 0.78)';
        shCtx.fillRect(x, y, 1, 1);
      } else if (d < 0.78) {
        shCtx.fillStyle = 'rgba(0, 0, 0, 0.46)';
        shCtx.fillRect(x, y, 1, 1);
      } else if (d < 0.96 && (x + y) % 2 === 0) {
        shCtx.fillStyle = 'rgba(0, 0, 0, 0.24)';
        shCtx.fillRect(x, y, 1, 1);
      }
    }
  }
  const contactShadow = new THREE.CanvasTexture(shadowCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  contactShadow.magFilter = THREE.NearestFilter;
  contactShadow.minFilter = THREE.NearestFilter;
  contactShadow.generateMipmaps = false;
  contactShadow.needsUpdate = true;

  // 6. 64x64 Crisp Pixel Ember / Ash Particle Sprite
  const { canvas: partCanvas, ctx: pCtx } = makePixelCanvas();
  pCtx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
  pCtx.fillStyle = 'rgba(255, 175, 95, 0.35)';
  pCtx.fillRect(18, 18, 28, 28);
  pCtx.fillStyle = 'rgba(255, 205, 135, 0.65)';
  pCtx.fillRect(22, 22, 20, 20);
  pCtx.fillStyle = 'rgba(255, 235, 185, 0.9)';
  pCtx.fillRect(26, 26, 12, 12);
  pCtx.fillStyle = '#ffffff';
  pCtx.fillRect(29, 29, 6, 6);
  const particleSoft = new THREE.CanvasTexture(partCanvas);
  particleSoft.colorSpace = THREE.SRGBColorSpace;
  particleSoft.magFilter = THREE.NearestFilter;
  particleSoft.minFilter = THREE.NearestFilter;
  particleSoft.generateMipmaps = false;
  particleSoft.needsUpdate = true;

  // 7. Extra Seamless 64x64 Pixel World Material Textures
  const { canvas: cobbleCanvas, ctx: cCtx } = makePixelCanvas();
  cCtx.fillStyle = '#1b201e';
  cCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  for (let row = 0; row < 8; row++) {
    const sy = row * 8;
    const offset = (row % 2) * 4;
    for (let col = 0; col < 8; col++) {
      const sx = col * 8 + offset;
      const shade = 52 + Math.floor(rand() * 22);
      for (let py = 1; py < 7; py++) {
        for (let px = 1; px < 7; px++) {
          if ((px === 1 && py === 1) || (px === 6 && py === 6)) continue;
          const edge = py === 1 || px === 1 ? 12 : py === 6 || px === 6 ? -11 : 0;
          setPx(
            cCtx,
            sx + px,
            sy + py,
            `rgb(${shade + edge}, ${shade + 2 + edge}, ${shade + 8 + edge})`,
          );
        }
      }
      if (rand() < 0.24) {
        setPx(cCtx, sx + 2, sy + 7, '#2d4728');
        setPx(cCtx, sx + 3, sy + 7, '#3c5e34');
      }
    }
  }
  const cobbleAlbedo = configurePixelTexture(new THREE.CanvasTexture(cobbleCanvas), true, 4, 4);

  const { canvas: timberCanvas, ctx: tCtx } = makePixelCanvas();
  for (let y = 0; y < TEX_SIZE; y++) {
    const seam = y % 8 === 0;
    for (let x = 0; x < TEX_SIZE; x++) {
      if (seam) {
        tCtx.fillStyle = '#1a110a';
      } else {
        const knot = Math.hypot((x % 32) - 16, (y % 8) - 4) < 2.2;
        const grain = knot ? -12 : (x + y * 2) % 10 === 0 ? -7 : rand() > 0.8 ? 8 : 0;
        tCtx.fillStyle = `rgb(${72 + grain}, ${48 + grain}, ${31 + grain})`;
      }
      tCtx.fillRect(x, y, 1, 1);
    }
  }
  for (let y = 4; y < TEX_SIZE; y += 8) {
    setPx(tCtx, 4, y, '#292c34');
    setPx(tCtx, 36, y, '#292c34');
  }
  const timberAlbedo = configurePixelTexture(new THREE.CanvasTexture(timberCanvas), true, 2, 2);

  const { canvas: plasterCanvas, ctx: plCtx } = makePixelCanvas();
  plCtx.fillStyle = '#756a58';
  plCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const diag = Math.abs((x % 32) - (y % 32)) <= 1 || Math.abs((x % 32) + (y % 32) - 31) <= 1;
      if (x < 2 || x >= TEX_SIZE - 2 || y < 2 || y >= TEX_SIZE - 2 || y === 31 || y === 32) {
        plCtx.fillStyle = '#38261a';
        plCtx.fillRect(x, y, 1, 1);
      } else if (x === 31 || x === 32 || diag) {
        plCtx.fillStyle = '#473222';
        plCtx.fillRect(x, y, 1, 1);
      } else if (rand() < 0.22) {
        plCtx.fillStyle = rand() > 0.5 ? '#847866' : '#655a4a';
        plCtx.fillRect(x, y, 1, 1);
      }
    }
  }
  const plasterAlbedo = configurePixelTexture(new THREE.CanvasTexture(plasterCanvas), true, 2, 2);

  const { canvas: slateCanvas, ctx: slCtx } = makePixelCanvas();
  slCtx.fillStyle = '#191e28';
  slCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  for (let r = 0; r < 8; r++) {
    const sy = r * 8;
    const off = (r % 2) * 4;
    for (let c = 0; c < 8; c++) {
      const sx = c * 8 + off;
      const v = 38 + Math.floor(rand() * 15);
      for (let py = 1; py < 7; py++) {
        for (let px = 1; px < 7; px++) {
          const hl = py === 1 ? 11 : py === 6 ? -9 : 0;
          setPx(slCtx, sx + px, sy + py, `rgb(${v + hl}, ${v + 5 + hl}, ${v + 16 + hl})`);
        }
      }
    }
  }
  const roofSlateAlbedo = configurePixelTexture(new THREE.CanvasTexture(slateCanvas), true, 3, 2);

  const { canvas: clayCanvas, ctx: clCtx } = makePixelCanvas();
  clCtx.fillStyle = '#301b14';
  clCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  for (let r = 0; r < 8; r++) {
    const sy = r * 8;
    const off = (r % 2) * 4;
    for (let c = 0; c < 8; c++) {
      const sx = c * 8 + off;
      const v = 78 + Math.floor(rand() * 18);
      for (let py = 1; py < 7; py++) {
        for (let px = 1; px < 7; px++) {
          const hl = py === 1 ? 14 : py === 6 ? -12 : 0;
          setPx(
            clCtx,
            sx + px,
            sy + py,
            `rgb(${v + hl}, ${Math.floor(v * 0.56) + hl}, ${Math.floor(v * 0.42) + hl})`,
          );
        }
      }
    }
  }
  const roofClayAlbedo = configurePixelTexture(new THREE.CanvasTexture(clayCanvas), true, 3, 2);

  const { canvas: foliageCanvas, ctx: fCtx } = makePixelCanvas();
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const cluster = ((x >> 2) + (y >> 2)) % 3;
      const n = rand();
      if (n < 0.24) {
        fCtx.fillStyle = '#141d13';
      } else if (cluster === 0 || n < 0.65) {
        fCtx.fillStyle = '#22311d';
      } else {
        fCtx.fillStyle = '#324829';
      }
      fCtx.fillRect(x, y, 1, 1);
    }
  }
  const foliageAlbedo = configurePixelTexture(new THREE.CanvasTexture(foliageCanvas), true, 2, 2);

  const { canvas: waterCanvas, ctx: wCtx } = makePixelCanvas();
  wCtx.fillStyle = '#122430';
  wCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      if ((y % 10 === 2 && (x + y) % 10 < 5) || (y % 10 === 7 && x % 10 < 4)) {
        wCtx.fillStyle = '#2c5a75';
        wCtx.fillRect(x, y, 1, 1);
      } else if (rand() < 0.14) {
        wCtx.fillStyle = '#1a3547';
        wCtx.fillRect(x, y, 1, 1);
      }
    }
  }
  const waterAlbedo = configurePixelTexture(new THREE.CanvasTexture(waterCanvas), true, 18, 2);

  const clothCrimsonAlbedo = buildWovenClothTexture([122, 36, 36], '#d9ab5b', rand);
  const clothBlueAlbedo = buildWovenClothTexture([42, 72, 108], '#b8c4d9', rand);
  const clothGreenAlbedo = buildWovenClothTexture([42, 82, 54], '#c49b52', rand);
  const clothGoldAlbedo = buildWovenClothTexture([132, 96, 40], '#ebd398', rand);
  const clothTatteredAlbedo = buildWovenClothTexture([62, 56, 52], '#292420', rand, true);

  // 64x64 Carved rune stone
  const { canvas: runeCanvas, ctx: rCtx } = makePixelCanvas();
  rCtx.drawImage(stoneCanvas, 0, 0);
  for (let y = 12; y < 52; y++) {
    if (y % 6 !== 0) {
      setPx(rCtx, 31, y, '#589dc4');
      setPx(rCtx, 32, y, '#8ce0ff');
    }
  }
  for (let d = 0; d < 6; d++) {
    setPx(rCtx, 25 + d, 22 - d, '#589dc4');
    setPx(rCtx, 38 - d, 22 - d, '#589dc4');
    setPx(rCtx, 24 + d, 38 - d, '#7cc9f0');
    setPx(rCtx, 39 - d, 38 - d, '#7cc9f0');
  }
  const runeStoneAlbedo = configurePixelTexture(new THREE.CanvasTexture(runeCanvas), true, 1, 2);

  const { canvas: mossCanvas, ctx: mCtx } = makePixelCanvas();
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const n = rand();
      mCtx.fillStyle = n < 0.32 ? '#1b2d18' : n < 0.7 ? '#2c4725' : '#406335';
      mCtx.fillRect(x, y, 1, 1);
    }
  }
  const mossAlbedo = configurePixelTexture(new THREE.CanvasTexture(mossCanvas), true, 2, 2);

  return {
    stoneAlbedo,
    stoneBump,
    earthAlbedo,
    earthBump,
    ironBump,
    barkAlbedo,
    barkBump,
    contactShadow,
    particleSoft,
    pixelWorld: {
      cobbleAlbedo,
      timberAlbedo,
      plasterAlbedo,
      roofSlateAlbedo,
      roofClayAlbedo,
      foliageAlbedo,
      waterAlbedo,
      clothCrimsonAlbedo,
      clothBlueAlbedo,
      clothGreenAlbedo,
      clothGoldAlbedo,
      clothTatteredAlbedo,
      rustIronAlbedo,
      runeStoneAlbedo,
      mossAlbedo,
    },
    dispose: () => {
      stoneAlbedo.dispose();
      stoneBump.dispose();
      earthAlbedo.dispose();
      earthBump.dispose();
      ironBump.dispose();
      barkAlbedo.dispose();
      barkBump.dispose();
      contactShadow.dispose();
      particleSoft.dispose();
      cobbleAlbedo.dispose();
      timberAlbedo.dispose();
      plasterAlbedo.dispose();
      roofSlateAlbedo.dispose();
      roofClayAlbedo.dispose();
      foliageAlbedo.dispose();
      waterAlbedo.dispose();
      clothCrimsonAlbedo.dispose();
      clothBlueAlbedo.dispose();
      clothGreenAlbedo.dispose();
      clothGoldAlbedo.dispose();
      clothTatteredAlbedo.dispose();
      rustIronAlbedo.dispose();
      runeStoneAlbedo.dispose();
      mossAlbedo.dispose();
    },
  };
}

/**
 * Clones a BoxGeometry and scales each face's UVs proportionally to (w, h, d)
 * so 64x64 pixel-art textures maintain uniform world pixel density without stretching.
 */
export function createWorldBoxGeometry(
  baseBoxGeo: THREE.BoxGeometry,
  w: number,
  h: number,
  d: number,
  mat?: THREE.Material | THREE.Material[],
  metersPerTile = 2.6,
): THREE.BoxGeometry {
  const geo = baseBoxGeo.clone();
  const singleMat = Array.isArray(mat) ? mat[0] : mat;
  const map = (singleMat as THREE.MeshStandardMaterial | undefined)?.map;
  const rx = map?.repeat?.x || 1;
  const ry = map?.repeat?.y || 1;
  const uvAttr = geo.attributes.uv;
  if (!uvAttr || uvAttr.count < 24) return geo;

  // BoxGeometry face order: +X (d,h), -X (d,h), +Y (w,d), -Y (w,d), +Z (w,h), -Z (w,h)
  const faceDims: Array<[number, number]> = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];

  for (let f = 0; f < 6; f++) {
    const [uSpan, vSpan] = faceDims[f];
    const uScale = Math.max(0.15, uSpan / (metersPerTile * rx));
    const vScale = Math.max(0.15, vSpan / (metersPerTile * ry));
    const baseIdx = f * 4;
    for (let k = 0; k < 4; k++) {
      const idx = baseIdx + k;
      uvAttr.setXY(idx, uvAttr.getX(idx) * uScale, uvAttr.getY(idx) * vScale);
    }
  }
  uvAttr.needsUpdate = true;
  return geo;
}
