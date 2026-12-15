import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  FIELD_BOTTOM,
  FIELD_LEFT,
  FIELD_RIGHT,
  FIELD_TOP,
  GOAL_BOTTOM,
  GOAL_DEPTH,
  GOAL_TOP,
  PITCH_HEIGHT,
  PITCH_WIDTH,
} from '../shared/footballEngine.ts';
import type { MatchState, PlayerEntity } from '../shared/footballEngine.ts';
import type { KitPattern, TeamConfig } from '../shared/teamPresets.ts';

export type CameraPreset = 'broadcast' | 'chase' | 'sideline' | 'top';

const WORLD_SCALE = 0.1;

function toWorldX(px: number): number {
  return (px - PITCH_WIDTH / 2) * WORLD_SCALE;
}

function toWorldZ(py: number): number {
  return (py - PITCH_HEIGHT / 2) * WORLD_SCALE;
}

const _desiredCamPos = new THREE.Vector3();
const _desiredLookAt = new THREE.Vector3();
const _currentLookAt = new THREE.Vector3(0, 0, 0);
const _dummyMatrix = new THREE.Matrix4();
const _dummyPos = new THREE.Vector3();
const _dummyEuler = new THREE.Euler();
const _dummyQuat = new THREE.Quaternion();
const _dummyScale = new THREE.Vector3(1, 1, 1);

function detectSoftwareWebGL(): boolean {
  try {
    const testCanvas = document.createElement('canvas');
    const gl = testCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createPitchTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 2048;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Base perimeter grass
  ctx.fillStyle = '#14532D';
  ctx.fillRect(0, 0, w, h);

  // Map engine coordinates onto texture
  const sx = w / PITCH_WIDTH;
  const sy = h / PITCH_HEIGHT;
  const fl = FIELD_LEFT * sx;
  const fr = FIELD_RIGHT * sx;
  const ft = FIELD_TOP * sy;
  const fb = FIELD_BOTTOM * sy;
  const fw = fr - fl;
  const fh = fb - ft;

  // Mowed turf alternating stripes
  const stripes = 14;
  const stripeW = fw / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#166534' : '#15803D';
    ctx.fillRect(fl + i * stripeW, ft, Math.ceil(stripeW), fh);
  }

  // Subtle turf grass noise for close-up PBR richness
  ctx.fillStyle = 'rgba(255,255,255,0.025)';
  for (let i = 0; i < 4500; i++) {
    const gx = (i * 197) % w;
    const gy = (i * 313) % h;
    ctx.fillRect(gx, gy, 3, 2);
  }

  // Crisp white pitch lines
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 6;
  ctx.strokeRect(fl, ft, fw, fh);

  // Halfway line & center circle
  const midX = (fl + fr) / 2;
  const midY = (ft + fb) / 2;
  ctx.beginPath();
  ctx.moveTo(midX, ft);
  ctx.lineTo(midX, fb);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(midX, midY, 54 * sx, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.arc(midX, midY, 6, 0, Math.PI * 2);
  ctx.fill();

  // Penalty boxes
  const penW = 88 * sx;
  const penH = 196 * sy;
  const penTop = midY - penH / 2;
  ctx.strokeRect(fl, penTop, penW, penH);
  ctx.strokeRect(fr - penW, penTop, penW, penH);

  // 6-yard goal boxes
  const sixW = 34 * sx;
  const sixH = 112 * sy;
  ctx.strokeRect(fl, midY - sixH / 2, sixW, sixH);
  ctx.strokeRect(fr - sixW, midY - sixH / 2, sixW, sixH);

  // Penalty spots
  ctx.beginPath();
  ctx.arc(fl + 60 * sx, midY, 5, 0, Math.PI * 2);
  ctx.arc(fr - 60 * sx, midY, 5, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createBallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, size, size);

  // Classic hexagonal/pentagonal football panels + accent seams
  ctx.fillStyle = '#0F172A';
  const rows = 4;
  const cols = 6;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = (c + (r % 2 === 0 ? 0.5 : 0)) * (size / cols);
      const cy = (r + 0.5) * (size / rows);
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
        const px = cx + Math.cos(a) * 24;
        const py = cy + Math.sin(a) * 24;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createJerseyTexture(
  primary: string,
  secondary: string,
  pattern: KitPattern,
  isGk: boolean,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const pCol = isGk ? '#1E293B' : primary;
  const sCol = isGk ? '#FACC15' : secondary;

  ctx.fillStyle = pCol;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = sCol;
  if (isGk) {
    ctx.fillRect(0, 88, size, 64);
  } else if (pattern === 'stripes') {
    for (let x = 0; x < size; x += 44) {
      ctx.fillRect(x, 0, 20, size);
    }
  } else if (pattern === 'hoops') {
    for (let y = 0; y < size; y += 52) {
      ctx.fillRect(0, y, size, 24);
    }
  } else if (pattern === 'sash') {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(54, 0);
    ctx.lineTo(size, size - 54);
    ctx.lineTo(size, size);
    ctx.lineTo(size - 54, size);
    ctx.lineTo(0, 54);
    ctx.closePath();
    ctx.fill();
  } else if (pattern === 'halves') {
    ctx.fillRect(size / 2, 0, size / 2, size);
  } else {
    // Collar / chest trim
    ctx.fillRect(0, 0, size, 26);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAdBoardTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, w, h);

  const panels = [
    { bg: '#064E3B', fg: '#34D399', text: 'WORLD GAME 2027' },
    { bg: '#1E293B', fg: '#FACC15', text: 'PIXEL PITCH 3D' },
    { bg: '#1E3A8A', fg: '#F8FAFC', text: 'DIVISION RIVALS' },
    { bg: '#7F1D1D', fg: '#FCA5A5', text: 'ULTIMATE SQUAD' },
  ];

  const pw = w / panels.length;
  panels.forEach((p, idx) => {
    ctx.fillStyle = p.bg;
    ctx.fillRect(idx * pw + 6, 10, pw - 12, h - 20);
    ctx.fillStyle = p.fg;
    ctx.font = 'bold 28px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.text, idx * pw + pw / 2, h / 2);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

interface PlayerRig3D {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  torsoMesh: THREE.Mesh;
  shortsMesh: THREE.Mesh;
  sockLMesh: THREE.Mesh;
  sockRMesh: THREE.Mesh;
  skinMat: THREE.MeshStandardMaterial;
  hairMat: THREE.MeshStandardMaterial;
  jerseyMat: THREE.MeshStandardMaterial;
  shortsMat: THREE.MeshStandardMaterial;
  socksMat: THREE.MeshStandardMaterial;
  gloveMat: THREE.MeshStandardMaterial;
  ringMesh: THREE.Mesh;
  chevronMesh: THREE.Mesh;
  chargeBg: THREE.Mesh;
  chargeFill: THREE.Mesh;
  lastStyleKey: string;
}

function buildPlayerRig(team: 0 | 1): PlayerRig3D {
  const root = new THREE.Group();

  // Contact shadow disc
  const shadowGeo = new THREE.CircleGeometry(0.85, 20);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.02;
  root.add(shadowMesh);

  // Active player selection ring
  const ringGeo = new THREE.RingGeometry(0.95, 1.22, 28);
  const ringMat = new THREE.MeshBasicMaterial({
    color: team === 0 ? 0x10b981 : 0xf59e0b,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = -Math.PI / 2;
  ringMesh.position.y = 0.04;
  ringMesh.visible = false;
  root.add(ringMesh);

  // Overhead active indicator chevron
  const chevronGeo = new THREE.ConeGeometry(0.32, 0.55, 4);
  const chevronMat = new THREE.MeshStandardMaterial({
    color: team === 0 ? 0x34d399 : 0xfbbf24,
    emissive: team === 0 ? 0x059669 : 0xb45309,
    emissiveIntensity: 0.7,
    roughness: 0.3,
  });
  const chevronMesh = new THREE.Mesh(chevronGeo, chevronMat);
  chevronMesh.rotation.x = Math.PI;
  chevronMesh.position.y = 3.25;
  chevronMesh.visible = false;
  root.add(chevronMesh);

  // Shot charge bar above player
  const chargeBg = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 0.16, 0.08),
    new THREE.MeshBasicMaterial({ color: 0x0f172a }),
  );
  chargeBg.position.set(0, 2.8, 0);
  chargeBg.visible = false;
  root.add(chargeBg);

  const chargeFill = new THREE.Mesh(
    new THREE.BoxGeometry(1.32, 0.1, 0.1),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
  );
  chargeFill.position.set(0, 2.8, 0);
  chargeFill.visible = false;
  root.add(chargeFill);

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const jerseyMat = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.05 });
  const shortsMat = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.05 });
  const socksMat = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.05 });
  const skinMat = new THREE.MeshStandardMaterial({ roughness: 0.65, metalness: 0.02 });
  const hairMat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.05 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.32, metalness: 0.12 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5, metalness: 0.05 });

  // Torso (primary silhouette)
  const torsoMesh = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.92, 0.52), jerseyMat);
  torsoMesh.position.y = 1.48;
  torsoMesh.castShadow = true;
  bodyPivot.add(torsoMesh);

  // Waist / Shorts band
  const shortsMesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.34, 0.5), shortsMat);
  shortsMesh.position.y = 0.94;
  shortsMesh.castShadow = true;
  bodyPivot.add(shortsMesh);

  // Head + Hair
  const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.6), skinMat);
  headMesh.position.y = 2.28;
  headMesh.castShadow = true;
  bodyPivot.add(headMesh);

  const hairMesh = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.22, 0.64), hairMat);
  hairMesh.position.y = 2.58;
  hairMesh.castShadow = true;
  bodyPivot.add(hairMesh);

  // Eyes (directional face cue on +Z local forward)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.05), eyeMat);
  eyeL.position.set(-0.15, 2.3, 0.31);
  const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.05), eyeMat);
  eyeR.position.set(0.15, 2.3, 0.31);
  bodyPivot.add(eyeL, eyeR);

  // Articulated Arms
  const makeArm = (side: -1 | 1) => {
    const armGroup = new THREE.Group();
    armGroup.position.set(side * 0.62, 1.85, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.42, 0.28), jerseyMat);
    sleeve.position.y = -0.18;
    sleeve.castShadow = true;
    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.24), skinMat);
    forearm.position.y = -0.52;
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.24), gloveMat);
    hand.position.y = -0.74;
    armGroup.add(sleeve, forearm, hand);
    bodyPivot.add(armGroup);
    return armGroup;
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  // Articulated Legs
  const makeLeg = (side: -1 | 1) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(side * 0.24, 0.82, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.32, 0.36), shortsMat);
    thigh.position.y = -0.16;
    const sock = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.38, 0.3), socksMat);
    sock.position.y = -0.48;
    sock.castShadow = true;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.46), bootMat);
    boot.position.set(0, -0.73, 0.08);
    boot.castShadow = true;
    legGroup.add(thigh, sock, boot);
    bodyPivot.add(legGroup);
    return { legGroup, sock };
  };
  const leftLegBuilt = makeLeg(-1);
  const rightLegBuilt = makeLeg(1);

  return {
    root,
    bodyPivot,
    legL: leftLegBuilt.legGroup,
    legR: rightLegBuilt.legGroup,
    armL,
    armR,
    torsoMesh,
    shortsMesh,
    sockLMesh: leftLegBuilt.sock,
    sockRMesh: rightLegBuilt.sock,
    skinMat,
    hairMat,
    jerseyMat,
    shortsMat,
    socksMat,
    gloveMat,
    ringMesh,
    chevronMesh,
    chargeBg,
    chargeFill,
    lastStyleKey: '',
  };
}

export class Stadium3DRenderer {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private pitchTexture: THREE.CanvasTexture;
  private ballTexture: THREE.CanvasTexture;
  private adTexture: THREE.CanvasTexture;
  private ballGroup: THREE.Group;
  private ballMesh: THREE.Mesh;
  private ballShadow: THREE.Mesh;
  private leftGoalNet: THREE.Mesh;
  private rightGoalNet: THREE.Mesh;
  private cornerFlags: THREE.Mesh[] = [];
  private confettiMesh: THREE.InstancedMesh;
  private playerRigs = new Map<string, PlayerRig3D>();
  private jerseyTextureCache = new Map<string, THREE.CanvasTexture>();
  private cameraPreset: CameraPreset = 'broadcast';
  private frameId = 0;
  private disposed = false;
  private lastRenderTime = performance.now();
  private onContextLostCb?: () => void;

  constructor(container: HTMLElement, onContextLost?: () => void) {
    this.container = container;
    this.onContextLostCb = onContextLost;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = Math.max(320, container.clientWidth);
    const h = Math.max(200, container.clientHeight);
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.onContextLostCb?.();
    });

    container.appendChild(this.renderer.domElement);

    // Scene + Horizon Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a1018);
    this.scene.fog = new THREE.FogExp2(0x0a1018, 0.0046);

    // Mandatory Studio Environment Reflection
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    } catch {
      // Continue with 3-point stadium lighting if PMREM is unavailable
    }

    // Camera
    this.camera = new THREE.PerspectiveCamera(44, w / h, 0.5, 420);
    this.camera.position.set(0, 27, 36);
    this.camera.lookAt(0, 0, 0);

    // 3-Point Stadium Lighting
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x14532d, 0.72);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff6e5, 1.75);
    keyLight.position.set(28, 46, 26);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 5;
    keyLight.shadow.camera.far = 140;
    keyLight.shadow.camera.left = -48;
    keyLight.shadow.camera.right = 48;
    keyLight.shadow.camera.top = 34;
    keyLight.shadow.camera.bottom = -34;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.65);
    rimLight.position.set(-34, 24, -28);
    this.scene.add(rimLight);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.pitchTexture = createPitchTexture(maxAniso);
    this.ballTexture = createBallTexture(maxAniso);
    this.adTexture = createAdBoardTexture(maxAniso);

    // Continuous outer stadium ground plane (no void edges)
    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(340, 340),
      new THREE.MeshStandardMaterial({ color: 0x0d151e, roughness: 0.95, metalness: 0.05 }),
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.06;
    outerGround.receiveShadow = true;
    this.scene.add(outerGround);

    // Main 3D Football Pitch Surface
    const pitchMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(PITCH_WIDTH * WORLD_SCALE, PITCH_HEIGHT * WORLD_SCALE),
      new THREE.MeshStandardMaterial({
        map: this.pitchTexture,
        roughness: 0.88,
        metalness: 0.02,
      }),
    );
    pitchMesh.rotation.x = -Math.PI / 2;
    pitchMesh.receiveShadow = true;
    this.scene.add(pitchMesh);

    // Build Stadium Bowl, Stands, Crowd, Floodlights, Ad Boards, Goals, Flags
    this.buildStadiumArchitecture();
    const goals = this.buildGoalStructures();
    this.leftGoalNet = goals.leftNet;
    this.rightGoalNet = goals.rightNet;

    // Build 3D Ball + Ground Contact Shadow
    this.ballGroup = new THREE.Group();
    this.ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 24, 24),
      new THREE.MeshStandardMaterial({
        map: this.ballTexture,
        roughness: 0.36,
        metalness: 0.06,
      }),
    );
    this.ballMesh.position.y = 0.62;
    this.ballMesh.castShadow = true;
    this.ballGroup.add(this.ballMesh);

    this.ballShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.62, 18),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      }),
    );
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.position.y = 0.03;
    this.ballGroup.add(this.ballShadow);
    this.scene.add(this.ballGroup);

    // Goal Confetti InstancedMesh
    this.confettiMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.32, 0.32, 0.08),
      new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.2 }),
      80,
    );
    this.confettiMesh.frustumCulled = false;
    this.confettiMesh.visible = false;
    const confettiColors = [0x10b981, 0xfacc15, 0x3b82f6, 0xef4444, 0xf8fafc];
    const tmpCol = new THREE.Color();
    for (let i = 0; i < 80; i++) {
      tmpCol.setHex(confettiColors[i % confettiColors.length]);
      this.confettiMesh.setColorAt(i, tmpCol);
    }
    this.scene.add(this.confettiMesh);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private buildStadiumArchitecture() {
    const stadium = new THREE.Group();

    const standMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.85,
      metalness: 0.15,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.45,
      metalness: 0.6,
    });
    const adMat = new THREE.MeshStandardMaterial({
      map: this.adTexture,
      emissive: 0xffffff,
      emissiveMap: this.adTexture,
      emissiveIntensity: 0.38,
      roughness: 0.4,
    });

    // LED Perimeter Ad Boards
    const adNorth = new THREE.Mesh(new THREE.BoxGeometry(74, 1.35, 0.35), adMat);
    adNorth.position.set(0, 0.68, -24.5);
    const adSouth = new THREE.Mesh(new THREE.BoxGeometry(74, 1.35, 0.35), adMat);
    adSouth.position.set(0, 0.68, 24.5);
    stadium.add(adNorth, adSouth);

    // North & South Tiered Grandstands
    for (const side of [-1, 1]) {
      for (let tier = 0; tier < 3; tier++) {
        const block = new THREE.Mesh(new THREE.BoxGeometry(82, 2.2, 4.4), standMat);
        block.position.set(0, 1.1 + tier * 2.1, side * (28.5 + tier * 3.8));
        block.receiveShadow = true;
        stadium.add(block);
      }
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(84, 0.6, 11), roofMat);
      canopy.position.set(0, 10.5, side * 34);
      stadium.add(canopy);
    }

    // West & East End Stands behind goals
    for (const side of [-1, 1]) {
      for (let tier = 0; tier < 2; tier++) {
        const endBlock = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.2, 50), standMat);
        endBlock.position.set(side * (44.5 + tier * 3.8), 1.1 + tier * 2.1, 0);
        stadium.add(endBlock);
      }
    }

    // Instanced Stadium Crowd Spectators across tiers
    const crowdCount = 240;
    const crowdMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.7, 1.1, 0.6),
      new THREE.MeshStandardMaterial({ roughness: 0.8 }),
      crowdCount,
    );
    const palette = [0x10b981, 0xf59e0b, 0xef4444, 0x3b82f6, 0xf8fafc, 0x94a3b8];
    const col = new THREE.Color();
    for (let i = 0; i < crowdCount; i++) {
      const side = i < crowdCount / 2 ? -1 : 1;
      const idxInSide = i % (crowdCount / 2);
      const tier = idxInSide % 3;
      const x = -37 + (idxInSide / (crowdCount / 2)) * 74;
      const y = 2.6 + tier * 2.1;
      const z = side * (28.2 + tier * 3.8);
      const scaleJitter = 0.85 + ((i * 17) % 30) * 0.01;
      _dummyPos.set(x, y, z);
      _dummyEuler.set(0, 0, 0);
      _dummyQuat.setFromEuler(_dummyEuler);
      _dummyScale.set(scaleJitter, scaleJitter, scaleJitter);
      _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
      crowdMesh.setMatrixAt(i, _dummyMatrix);
      col.setHex(palette[(i * 7) % palette.length]);
      crowdMesh.setColorAt(i, col);
    }
    crowdMesh.computeBoundingSphere();
    stadium.add(crowdMesh);

    // 4 Corner Floodlight Towers
    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      metalness: 0.75,
      roughness: 0.32,
    });
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfff3c4,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const tower = new THREE.Group();
        tower.position.set(sx * 45, 0, sz * 29);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 22, 8), pylonMat);
        pole.position.y = 11;
        const head = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.2, 1.1), pylonMat);
        head.position.set(0, 22, 0);
        head.lookAt(0, 0, 0);
        const bulbs = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.7), lampMat);
        bulbs.position.set(0, 22, 0);
        bulbs.lookAt(0, 0, 0);
        bulbs.translateZ(0.6);
        tower.add(pole, head, bulbs);
        stadium.add(tower);
      }
    }

    // 4 Corner Flags
    const flagPoleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3 });
    const flagClothMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.7,
      side: THREE.DoubleSide,
    });
    const corners = [
      [toWorldX(FIELD_LEFT), toWorldZ(FIELD_TOP)],
      [toWorldX(FIELD_RIGHT), toWorldZ(FIELD_TOP)],
      [toWorldX(FIELD_LEFT), toWorldZ(FIELD_BOTTOM)],
      [toWorldX(FIELD_RIGHT), toWorldZ(FIELD_BOTTOM)],
    ];
    for (const [cx, cz] of corners) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 8), flagPoleMat);
      pole.position.set(cx, 0.8, cz);
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 0.4), flagClothMat);
      cloth.position.set(cx + 0.32, 1.38, cz);
      stadium.add(pole, cloth);
      this.cornerFlags.push(cloth);
    }

    this.scene.add(stadium);
  }

  private buildGoalStructures(): { leftNet: THREE.Mesh; rightNet: THREE.Mesh } {
    const postMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      metalness: 0.65,
      roughness: 0.25,
    });
    const netMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.42,
      wireframe: true,
      side: THREE.DoubleSide,
    });

    const goalSpanZ = (GOAL_BOTTOM - GOAL_TOP) * WORLD_SCALE;
    const goalHeight = 2.9;
    const goalDepth = GOAL_DEPTH * WORLD_SCALE;
    const halfSpan = goalSpanZ / 2;

    const buildOneGoal = (side: -1 | 1): THREE.Mesh => {
      const gx = side === -1 ? toWorldX(FIELD_LEFT) : toWorldX(FIELD_RIGHT);
      const group = new THREE.Group();
      group.position.set(gx, 0, 0);

      const postGeo = new THREE.CylinderGeometry(0.14, 0.14, goalHeight, 12);
      const postA = new THREE.Mesh(postGeo, postMat);
      postA.position.set(0, goalHeight / 2, -halfSpan);
      postA.castShadow = true;

      const postB = new THREE.Mesh(postGeo, postMat);
      postB.position.set(0, goalHeight / 2, halfSpan);
      postB.castShadow = true;

      const crossbar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.14, goalSpanZ + 0.28, 12),
        postMat,
      );
      crossbar.rotation.x = Math.PI / 2;
      crossbar.position.set(0, goalHeight, 0);
      crossbar.castShadow = true;

      // Back stanchion bars
      const backBarTop = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.08, goalSpanZ, 8),
        postMat,
      );
      backBarTop.rotation.x = Math.PI / 2;
      backBarTop.position.set(side * goalDepth, goalHeight - 0.1, 0);

      // Net box (back + sides + roof)
      const netGeo = new THREE.BoxGeometry(goalDepth, goalHeight, goalSpanZ, 6, 4, 10);
      const netMesh = new THREE.Mesh(netGeo, netMat);
      netMesh.position.set(side * (goalDepth / 2), goalHeight / 2, 0);

      group.add(postA, postB, crossbar, backBarTop, netMesh);
      this.scene.add(group);
      return netMesh;
    };

    return {
      leftNet: buildOneGoal(-1),
      rightNet: buildOneGoal(1),
    };
  }

  private getOrCreateJerseyTexture(teamCfg: TeamConfig, isGk: boolean): THREE.CanvasTexture {
    const key = `${teamCfg.primaryColor}_${teamCfg.secondaryColor}_${teamCfg.pattern}_${isGk ? 'gk' : 'out'}`;
    let tex = this.jerseyTextureCache.get(key);
    if (!tex) {
      tex = createJerseyTexture(
        teamCfg.primaryColor,
        teamCfg.secondaryColor,
        teamCfg.pattern,
        isGk,
      );
      this.jerseyTextureCache.set(key, tex);
    }
    return tex;
  }

  private syncPlayerRig(
    p: PlayerEntity,
    teamCfg: TeamConfig,
    isControlled: boolean,
    shotCharge: number,
    tickCount: number,
  ) {
    let rig = this.playerRigs.get(p.id);
    if (!rig) {
      rig = buildPlayerRig(p.team);
      this.playerRigs.set(p.id, rig);
      this.scene.add(rig.root);
    }

    const isGk = p.role === 'GK';
    const styleKey = `${teamCfg.primaryColor}_${teamCfg.secondaryColor}_${teamCfg.pattern}_${teamCfg.shortsColor}_${teamCfg.socksColor}_${teamCfg.skinTone}_${teamCfg.hairColor}_${isGk}`;
    if (rig.lastStyleKey !== styleKey) {
      rig.lastStyleKey = styleKey;
      rig.jerseyMat.map = this.getOrCreateJerseyTexture(teamCfg, isGk);
      rig.jerseyMat.needsUpdate = true;
      rig.shortsMat.color.set(teamCfg.shortsColor);
      rig.socksMat.color.set(teamCfg.socksColor);
      rig.skinMat.color.set(teamCfg.skinTone);
      rig.hairMat.color.set(teamCfg.hairColor);
      rig.gloveMat.color.set(isGk ? '#FACC15' : teamCfg.skinTone);
    }

    // Position & facing rotation
    rig.root.position.set(toWorldX(p.x), 0, toWorldZ(p.y));
    const facingAngle = Math.atan2(p.facingX, p.facingY);
    rig.bodyPivot.rotation.y = facingAngle;

    // Running limb articulation & kick swing
    const speed = Math.hypot(p.vx, p.vy);
    const stride = speed > 10 ? Math.sin(p.runCycle) * 0.65 : 0;
    const kickSwing = p.kickAnim > 0 ? Math.sin(p.kickAnim * 14) * 1.1 : 0;
    rig.legL.rotation.x = stride;
    rig.legR.rotation.x = -stride - kickSwing;
    rig.armL.rotation.x = -stride * 0.7;
    rig.armR.rotation.x = stride * 0.7;

    // Controlled ring + chevron + shot charge bar
    rig.ringMesh.visible = isControlled;
    rig.chevronMesh.visible = isControlled;
    if (isControlled) {
      rig.chevronMesh.position.y = 3.25 + Math.sin(tickCount * 0.18) * 0.14;
      rig.chevronMesh.rotation.y += 0.04;
    }

    const showCharge = isControlled && shotCharge > 0.05;
    rig.chargeBg.visible = showCharge;
    rig.chargeFill.visible = showCharge;
    if (showCharge) {
      const clamped = Math.min(1, shotCharge);
      rig.chargeFill.scale.x = Math.max(0.05, clamped);
      rig.chargeFill.position.x = -0.66 * (1 - clamped);
      (rig.chargeFill.material as THREE.MeshBasicMaterial).color.setHex(
        clamped > 0.75 ? 0xef4444 : 0xf59e0b,
      );
    }
  }

  setCameraPreset(preset: CameraPreset) {
    this.cameraPreset = preset;
  }

  resize() {
    if (this.disposed) return;
    const w = Math.max(320, this.container.clientWidth);
    const h = Math.max(200, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  renderFrame(state: MatchState, homeTeam: TeamConfig, awayTeam: TeamConfig) {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastRenderTime) / 1000));
    this.lastRenderTime = now;

    // Sync all players
    for (const p of state.players) {
      const cfg = p.team === 0 ? homeTeam : awayTeam;
      const isControlled = state.controlledIds[p.team] === p.id;
      this.syncPlayerRig(p, cfg, isControlled, state.shotCharge[p.team], state.tickCount);
    }

    // Sync ball position, altitude bounce, spin, and shadow
    const bx = toWorldX(state.ball.x);
    const bz = toWorldZ(state.ball.y);
    const by = state.ball.z * WORLD_SCALE * 0.55;
    this.ballGroup.position.set(bx, 0, bz);
    this.ballMesh.position.y = 0.62 + by;
    this.ballMesh.rotation.z -= state.ball.vx * dt * 0.03;
    this.ballMesh.rotation.x += state.ball.vy * dt * 0.03;
    const shadowScale = Math.max(0.45, 1 - by * 0.08);
    this.ballShadow.scale.set(shadowScale, shadowScale, 1);

    // Goal net ripple
    const r0 = state.netRipple[0];
    const r1 = state.netRipple[1];
    this.leftGoalNet.scale.x = 1 + (r0 > 0 ? Math.sin(state.tickCount * 0.9) * r0 * 0.25 : 0);
    this.rightGoalNet.scale.x = 1 + (r1 > 0 ? Math.sin(state.tickCount * 0.9) * r1 * 0.25 : 0);

    // Subtle corner flag flutter
    for (let i = 0; i < this.cornerFlags.length; i++) {
      this.cornerFlags[i].rotation.y = Math.sin(state.tickCount * 0.14 + i) * 0.25;
    }

    // Goal Celebration 3D Confetti
    if (state.phase === 'GOAL_CELEBRATION') {
      this.confettiMesh.visible = true;
      const goalX = state.lastScorerTeam === 0 ? toWorldX(FIELD_RIGHT) : toWorldX(FIELD_LEFT);
      for (let i = 0; i < 80; i++) {
        const seed = i * 43;
        const t = (state.tickCount * 0.06 + (seed % 10)) % 4;
        _dummyPos.set(
          goalX + Math.sin(seed + state.tickCount * 0.05) * 8,
          Math.max(0.2, 8 - t * 2.1 + (seed % 4)),
          Math.cos(seed * 1.3 + state.tickCount * 0.05) * 10,
        );
        _dummyEuler.set(state.tickCount * 0.1 + i, state.tickCount * 0.08, i);
        _dummyQuat.setFromEuler(_dummyEuler);
        _dummyScale.set(1, 1, 1);
        _dummyMatrix.compose(_dummyPos, _dummyQuat, _dummyScale);
        this.confettiMesh.setMatrixAt(i, _dummyMatrix);
      }
      this.confettiMesh.instanceMatrix.needsUpdate = true;
    } else {
      this.confettiMesh.visible = false;
    }

    // Smooth camera tracking with exponential damping
    const focusX = THREE.MathUtils.clamp(bx * 0.48, -16, 16);
    const focusZ = THREE.MathUtils.clamp(bz * 0.35, -8, 8);

    if (this.cameraPreset === 'chase') {
      _desiredCamPos.set(bx * 0.72, 13.5, bz * 0.45 + 22);
      _desiredLookAt.set(bx * 0.8, 0.8, bz * 0.65);
    } else if (this.cameraPreset === 'sideline') {
      _desiredCamPos.set(focusX - 8, 21, 30);
      _desiredLookAt.set(focusX, 0.5, focusZ);
    } else if (this.cameraPreset === 'top') {
      _desiredCamPos.set(focusX * 0.3, 53, 8);
      _desiredLookAt.set(focusX * 0.3, 0, 0);
    } else {
      // Broadcast Wide
      _desiredCamPos.set(focusX, 27, 36 + focusZ * 0.25);
      _desiredLookAt.set(focusX, 0.4, focusZ);
    }

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _desiredCamPos.x, 5.5, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _desiredCamPos.y, 5.5, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _desiredCamPos.z, 5.5, dt);
    _currentLookAt.x = THREE.MathUtils.damp(_currentLookAt.x, _desiredLookAt.x, 6.5, dt);
    _currentLookAt.y = THREE.MathUtils.damp(_currentLookAt.y, _desiredLookAt.y, 6.5, dt);
    _currentLookAt.z = THREE.MathUtils.damp(_currentLookAt.z, _desiredLookAt.z, 6.5, dt);
    this.camera.lookAt(_currentLookAt);

    this.renderer.render(this.scene, this.camera);
  }

  getIsSoftwareGl(): boolean {
    return this.isSoftwareGl;
  }

  waitAfterDraw(cb: () => void): number {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
      return this.frameId;
    }
    this.frameId = window.setTimeout(cb, 80);
    return this.frameId;
  }

  dispose() {
    this.disposed = true;
    window.clearTimeout(this.frameId);
    cancelAnimationFrame(this.frameId);

    this.pitchTexture.dispose();
    this.ballTexture.dispose();
    this.adTexture.dispose();
    for (const tex of this.jerseyTextureCache.values()) {
      tex.dispose();
    }
    this.jerseyTextureCache.clear();

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) {
          m.material.forEach((mat) => mat.dispose());
        } else {
          m.material?.dispose();
        }
      }
    });

    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
    this.renderer.dispose();
  }
}
