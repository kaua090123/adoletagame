import * as THREE from 'three';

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
  dispose: () => void;
}

function createPrng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function configureTexture(
  tex: THREE.CanvasTexture,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextureSet(maxAnisotropy: number): ProceduralTextureSet {
  const rand = createPrng(40921);

  // 1. Weathered gothic stone masonry (albedo + bump)
  const stoneCanvas = document.createElement('canvas');
  stoneCanvas.width = 512;
  stoneCanvas.height = 512;
  const sCtx = stoneCanvas.getContext('2d')!;

  const stoneBumpCanvas = document.createElement('canvas');
  stoneBumpCanvas.width = 512;
  stoneBumpCanvas.height = 512;
  const sbCtx = stoneBumpCanvas.getContext('2d')!;

  sCtx.fillStyle = '#252830';
  sCtx.fillRect(0, 0, 512, 512);
  sbCtx.fillStyle = '#262626';
  sbCtx.fillRect(0, 0, 512, 512);

  const rows = 8;
  const rowH = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 4;
    const colW = 512 / cols;
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * colW + offset;
      const by = r * rowH;
      const shade = 44 + Math.floor(rand() * 18);
      const cool = Math.floor(rand() * 5);

      sCtx.fillStyle = `rgb(${shade}, ${shade + 1}, ${shade + 4 + cool})`;
      sCtx.fillRect(bx + 3, by + 3, colW - 6, rowH - 6);

      const bumpShade = 135 + Math.floor(rand() * 65);
      sbCtx.fillStyle = `rgb(${bumpShade}, ${bumpShade}, ${bumpShade})`;
      sbCtx.fillRect(bx + 3, by + 3, colW - 6, rowH - 6);

      sCtx.strokeStyle = 'rgba(130, 134, 145, 0.12)';
      sCtx.lineWidth = 2;
      sCtx.strokeRect(bx + 4, by + 4, colW - 8, rowH - 8);
    }
  }

  for (let i = 0; i < 1600; i++) {
    const gx = rand() * 512;
    const gy = rand() * 512;
    const gSize = 1 + rand() * 3;
    const dark = rand() > 0.5;
    sCtx.fillStyle = dark ? 'rgba(10, 12, 16, 0.25)' : 'rgba(140, 148, 162, 0.1)';
    sCtx.fillRect(gx, gy, gSize, gSize);
    sbCtx.fillStyle = dark ? 'rgba(40, 40, 40, 0.35)' : 'rgba(220, 220, 220, 0.2)';
    sbCtx.fillRect(gx, gy, gSize, gSize);
  }

  const stoneAlbedo = configureTexture(new THREE.CanvasTexture(stoneCanvas), true, 2, 2, maxAnisotropy);
  const stoneBump = configureTexture(new THREE.CanvasTexture(stoneBumpCanvas), false, 2, 2, maxAnisotropy);

  // 2. Ashen moorland soil, moss & leaf litter grit (albedo + bump)
  const earthCanvas = document.createElement('canvas');
  earthCanvas.width = 512;
  earthCanvas.height = 512;
  const eCtx = earthCanvas.getContext('2d')!;

  const earthBumpCanvas = document.createElement('canvas');
  earthBumpCanvas.width = 512;
  earthBumpCanvas.height = 512;
  const ebCtx = earthBumpCanvas.getContext('2d')!;

  eCtx.fillStyle = '#1e2024';
  eCtx.fillRect(0, 0, 512, 512);
  ebCtx.fillStyle = '#707070';
  ebCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 3600; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const rad = 1.5 + rand() * 7.5;
    const pick = rand();
    if (pick < 0.42) {
      eCtx.fillStyle = 'rgba(24, 26, 30, 0.38)';
      ebCtx.fillStyle = 'rgba(60, 60, 60, 0.36)';
    } else if (pick < 0.72) {
      eCtx.fillStyle = 'rgba(48, 43, 38, 0.28)';
      ebCtx.fillStyle = 'rgba(165, 165, 165, 0.28)';
    } else if (pick < 0.92) {
      eCtx.fillStyle = 'rgba(34, 48, 34, 0.28)';
      ebCtx.fillStyle = 'rgba(130, 130, 130, 0.22)';
    } else {
      // Dry autumn leaf litter flecks
      eCtx.fillStyle = 'rgba(72, 49, 32, 0.26)';
      ebCtx.fillStyle = 'rgba(180, 180, 180, 0.24)';
    }
    eCtx.beginPath();
    eCtx.arc(x, y, rad, 0, Math.PI * 2);
    eCtx.fill();

    ebCtx.beginPath();
    ebCtx.arc(x, y, rad, 0, Math.PI * 2);
    ebCtx.fill();
  }

  const earthAlbedo = configureTexture(new THREE.CanvasTexture(earthCanvas), true, 18, 18, maxAnisotropy);
  const earthBump = configureTexture(new THREE.CanvasTexture(earthBumpCanvas), false, 18, 18, maxAnisotropy);

  // 3. Hammered weathered iron bump map
  const ironCanvas = document.createElement('canvas');
  ironCanvas.width = 256;
  ironCanvas.height = 256;
  const iCtx = ironCanvas.getContext('2d')!;
  iCtx.fillStyle = '#808080';
  iCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const w = 2 + rand() * 14;
    const h = 1 + rand() * 4;
    const v = 90 + Math.floor(rand() * 90);
    iCtx.fillStyle = `rgba(${v}, ${v}, ${v}, 0.25)`;
    iCtx.fillRect(x, y, w, h);
  }
  const ironBump = configureTexture(new THREE.CanvasTexture(ironCanvas), false, 2, 2, maxAnisotropy);

  // 4. Deep furrowed ancient charcoal bark with diagonal grain, sap stains, damp moss & pale lichen
  const barkCanvas = document.createElement('canvas');
  barkCanvas.width = 512;
  barkCanvas.height = 512;
  const bCtx = barkCanvas.getContext('2d')!;

  const barkBumpCanvas = document.createElement('canvas');
  barkBumpCanvas.width = 512;
  barkBumpCanvas.height = 512;
  const bbCtx = barkBumpCanvas.getContext('2d')!;

  bCtx.fillStyle = '#191411';
  bCtx.fillRect(0, 0, 512, 512);
  bbCtx.fillStyle = '#404040';
  bbCtx.fillRect(0, 0, 512, 512);

  // Vertical & twisted gnarled ridges and deep dark fissures
  for (let i = 0; i < 620; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const w = 2 + rand() * 9;
    const h = 28 + rand() * 165;
    const skew = (rand() - 0.5) * 14;
    const pick = rand();
    if (pick > 0.91) {
      // Damp moss blotch
      bCtx.fillStyle = 'rgba(38, 54, 28, 0.48)';
      bbCtx.fillStyle = 'rgba(145, 145, 145, 0.34)';
    } else if (pick > 0.84) {
      // Pale weathered lichen fleck
      bCtx.fillStyle = 'rgba(84, 88, 72, 0.30)';
      bbCtx.fillStyle = 'rgba(190, 190, 190, 0.34)';
    } else if (pick > 0.79) {
      // Dark glossy sap stain
      bCtx.fillStyle = 'rgba(18, 7, 6, 0.62)';
      bbCtx.fillStyle = 'rgba(105, 105, 105, 0.25)';
    } else if (pick > 0.34) {
      // Deep shadow bark fissure
      bCtx.fillStyle = 'rgba(9, 7, 6, 0.72)';
      bbCtx.fillStyle = 'rgba(14, 14, 14, 0.75)';
    } else {
      // Highlighted ash-grey weathered bark ridge
      bCtx.fillStyle = 'rgba(64, 53, 44, 0.52)';
      bbCtx.fillStyle = 'rgba(228, 228, 228, 0.62)';
    }
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + w, y);
    bCtx.lineTo(x + w + skew, y + h);
    bCtx.lineTo(x + skew, y + h);
    bCtx.closePath();
    bCtx.fill();

    bbCtx.beginPath();
    bbCtx.moveTo(x, y);
    bbCtx.lineTo(x + w, y);
    bbCtx.lineTo(x + w + skew, y + h);
    bbCtx.lineTo(x + skew, y + h);
    bbCtx.closePath();
    bbCtx.fill();
  }

  // Diagonal gnarl knots & jagged bark splits
  for (let i = 0; i < 150; i++) {
    const kx = rand() * 512;
    const ky = rand() * 512;
    const kr = 4 + rand() * 14;
    bCtx.strokeStyle = 'rgba(10, 7, 6, 0.62)';
    bCtx.lineWidth = 1.5 + rand() * 2.5;
    bCtx.beginPath();
    bCtx.ellipse(kx, ky, kr * 0.55, kr * 1.45, (rand() - 0.5) * 0.65, 0, Math.PI * 2);
    bCtx.stroke();

    bbCtx.strokeStyle = 'rgba(22, 22, 22, 0.65)';
    bbCtx.lineWidth = 2.2;
    bbCtx.beginPath();
    bbCtx.ellipse(kx, ky, kr * 0.55, kr * 1.45, 0, 0, Math.PI * 2);
    bbCtx.stroke();
  }

  const barkAlbedo = configureTexture(new THREE.CanvasTexture(barkCanvas), true, 2, 3, maxAnisotropy);
  const barkBump = configureTexture(new THREE.CanvasTexture(barkBumpCanvas), false, 2, 3, maxAnisotropy);

  // 5. Radial soft contact shadow disc
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const shCtx = shadowCanvas.getContext('2d')!;
  const grad = shCtx.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  shCtx.fillStyle = grad;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shadowCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  contactShadow.needsUpdate = true;

  // 6. Soft ember / ash / dust sprite
  const partCanvas = document.createElement('canvas');
  partCanvas.width = 64;
  partCanvas.height = 64;
  const pCtx = partCanvas.getContext('2d')!;
  const pGrad = pCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  pGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  pGrad.addColorStop(0.4, 'rgba(255, 210, 160, 0.6)');
  pGrad.addColorStop(1, 'rgba(255, 180, 120, 0)');
  pCtx.fillStyle = pGrad;
  pCtx.fillRect(0, 0, 64, 64);
  const particleSoft = new THREE.CanvasTexture(partCanvas);
  particleSoft.colorSpace = THREE.SRGBColorSpace;
  particleSoft.needsUpdate = true;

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
    },
  };
}
