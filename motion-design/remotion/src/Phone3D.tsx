// iPhone-like device modelled in Three.js (no Apple artwork): titanium frame with bevels, side buttons,
// black glass with environment glare, screen = canvas texture redrawn every frame.
import React, {useMemo} from 'react';
import {ThreeCanvas} from '@remotion/three';
import {useThree} from '@react-three/fiber';
import {useVideoConfig} from 'remotion';
import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {PH, PW, SCALE} from './screens';

const W = .715, H = 1.467, R = .118, D = .056, BEV = .012, BEZ = .02;
const PX = 1080 / (2 * 3.6 * Math.tan((15 * Math.PI) / 180)); // px per world unit at z=0 (camera z=3.6, fov 30)

function rrShape(w: number, h: number, r: number) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function planeUV(geo: THREE.BufferGeometry, w: number, h: number) {
  const pos = geo.attributes.position, uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) { uv[i * 2] = pos.getX(i) / w + .5; uv[i * 2 + 1] = pos.getY(i) / h + .5; }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

const Env: React.FC = () => {
  const {gl, scene} = useThree();
  useMemo(() => {
    const pm = new THREE.PMREMGenerator(gl);
    scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture;
  }, [gl, scene]);
  return null;
};

const Device: React.FC<{draw: (c: CanvasRenderingContext2D) => void; pos: PhonePos}> = ({draw, pos}) => {
  const geo = useMemo(() => {
    const body = new THREE.ExtrudeGeometry(rrShape(W - 2 * BEV, H - 2 * BEV, R - BEV), {depth: D, bevelEnabled: true, bevelThickness: BEV, bevelSize: BEV, bevelSegments: 10, curveSegments: 48});
    body.translate(0, 0, -D / 2);
    const glass = new THREE.ShapeGeometry(rrShape(W - .008, H - .008, R - .004), 48);
    const sw = W - 2 * BEZ, sh = H - 2 * BEZ;
    const screen = planeUV(new THREE.ShapeGeometry(rrShape(sw, sh, R - BEZ), 48), sw, sh);
    return {body, glass, screen};
  }, []);
  const mats = useMemo(() => ({
    frame: new THREE.MeshPhysicalMaterial({color: '#9a9ca2', metalness: 1, roughness: .32, clearcoat: .4, envMapIntensity: 1.3}),
    glass: new THREE.MeshPhysicalMaterial({color: '#050506', metalness: 0, roughness: .08, clearcoat: 1}),
    glare: new THREE.MeshStandardMaterial({color: '#000', metalness: 0, roughness: .03, envMapIntensity: 1.0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false}),
  }), []);
  const {canvas, tex} = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = PW * SCALE; canvas.height = PH * SCALE;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    return {canvas, tex};
  }, []);
  // redraw synchronously for this frame (frame-driven, no useFrame)
  const c = canvas.getContext('2d')!;
  c.setTransform(SCALE, 0, 0, SCALE, 0, 0); c.clearRect(0, 0, PW, PH); draw(c);
  tex.needsUpdate = true;
  const front = D / 2 + BEV;
  const btn = (x: number, y: number, h: number) => (
    <mesh position={[x, y, 0]} material={mats.frame}><boxGeometry args={[.012, h, .03]} /></mesh>
  );
  return (
    <group position={[(pos.x ?? 0) / PX, -(pos.y ?? 0) / PX, (pos.z ?? 0) / PX]}
      rotation={[THREE.MathUtils.degToRad(pos.rx ?? 0), THREE.MathUtils.degToRad(pos.ry ?? 0), THREE.MathUtils.degToRad(pos.rz ?? 0)]}
      scale={pos.s ?? 1}>
      <mesh geometry={geo.body} material={mats.frame} />
      <mesh geometry={geo.glass} material={mats.glass} position={[0, 0, front + .0004]} />
      <mesh geometry={geo.screen} position={[0, 0, front + .0009]}>
        <meshBasicMaterial map={tex} toneMapped={false} />
      </mesh>
      <mesh geometry={geo.glass} material={mats.glare} position={[0, 0, front + .0014]} />
      {btn(-W / 2 - .003, .42, .07)}{btn(-W / 2 - .003, .28, .12)}{btn(-W / 2 - .003, .13, .12)}{btn(W / 2 + .003, .25, .18)}
    </group>
  );
};

export type PhonePos = {x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; s?: number};

export const Phone3D: React.FC<{draw: (c: CanvasRenderingContext2D) => void; pos: PhonePos; opacity?: number}> = ({draw, pos, opacity = 1}) => {
  const {width, height} = useVideoConfig();
  return (
    <div style={{position: 'absolute', inset: 0, opacity}}>
      <ThreeCanvas width={width} height={height} camera={{fov: 30, position: [0, 0, 3.6]}} gl={{antialias: true, alpha: true}}>
        <Env />
        <ambientLight intensity={.35} />
        <directionalLight position={[2.5, 3, 4]} intensity={1.6} />
        <directionalLight position={[-3, -1, 2]} intensity={.6} color="#9fb8ff" />
        <Device draw={draw} pos={pos} />
      </ThreeCanvas>
    </div>
  );
};
