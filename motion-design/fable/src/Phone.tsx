import React, {useLayoutEffect, useMemo} from 'react';
import {AbsoluteFill, useVideoConfig} from 'remotion';
import {ThreeCanvas} from '@remotion/three';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';

// A generic modern slab phone, modelled here from primitives. No vendor artwork or logos.
const W = 1;
const H = 2.08;
const D = 0.105;
const R = 0.165;
const BV = 0.02; // edge rounding of the metal frame
const INSET = 0.045; // black bezel between frame and display
export const SCREEN_W = 600; // DOM px of the display; its content is laid out in this box
export const SCREEN_H = Math.round((SCREEN_W * (H - 2 * INSET)) / (W - 2 * INSET));
export const SCREEN_R = Math.round(((R - INSET) * SCREEN_W) / (W - 2 * INSET));

const FOV = 26;
const CAM_Z = 9;

export type Pose = {x: number; y: number; z?: number; rx?: number; ry?: number; rz?: number; s?: number};

const rr = (w: number, h: number, r: number) => {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h);
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, 1.5 * Math.PI, false);
  return s;
};

const Env: React.FC = () => {
  const {gl, scene, invalidate} = useThree();
  useLayoutEffect(() => {
    const pm = new THREE.PMREMGenerator(gl);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    pm.dispose();
    invalidate();
  }, [gl, scene, invalidate]);
  return null;
};

const Body: React.FC<{pose: Pose; tone: 'dark' | 'silver'}> = ({pose, tone}) => {
  const geo = useMemo(() => {
    const body = new THREE.ExtrudeGeometry(rr(W - 2 * BV, H - 2 * BV, R - BV), {
      depth: D - 2 * BV,
      bevelEnabled: true,
      bevelThickness: BV,
      bevelSize: BV,
      bevelSegments: 10,
      curveSegments: 40,
    });
    body.translate(0, 0, -(D - 2 * BV) / 2);
    const glass = new THREE.ShapeGeometry(rr(W - 2 * BV - 0.004, H - 2 * BV - 0.004, R - BV), 40);
    const plate = new THREE.ExtrudeGeometry(rr(0.44, 0.44, 0.12), {
      depth: 0.012,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 4,
      curveSegments: 24,
    });
    return {body, glass, plate};
  }, []);
  const metal = tone === 'dark' ? '#3b3d43' : '#c9cace';
  const back = tone === 'dark' ? '#23252b' : '#e4e4e7';
  const btn = (x: number, y: number, h: number) => (
    <mesh position={[x, y, 0]} castShadow>
      <boxGeometry args={[0.014, h, 0.04]} />
      <meshStandardMaterial color={metal} metalness={1} roughness={0.3} />
    </mesh>
  );
  return (
    <group
      position={[pose.x, pose.y, pose.z ?? 0]}
      rotation={[pose.rx ?? 0, pose.ry ?? 0, pose.rz ?? 0]}
      scale={pose.s ?? 1}
    >
      <mesh geometry={geo.body} castShadow>
        <meshStandardMaterial color={metal} metalness={1} roughness={0.26} envMapIntensity={1.25} />
      </mesh>
      <mesh geometry={geo.glass} position={[0, 0, D / 2 + 0.0006]}>
        <meshPhysicalMaterial color="#030304" roughness={0.1} clearcoat={1} clearcoatRoughness={0.06} envMapIntensity={0.9} />
      </mesh>
      <mesh geometry={geo.glass} position={[0, 0, -D / 2 - 0.0006]} rotation={[0, Math.PI, 0]}>
        <meshPhysicalMaterial color={back} roughness={0.55} metalness={0.15} clearcoat={0.4} clearcoatRoughness={0.5} />
      </mesh>
      <group position={[0.2, H / 2 - 0.34, -D / 2 - 0.001]} rotation={[0, Math.PI, 0]}>
        <mesh geometry={geo.plate}>
          <meshPhysicalMaterial color={back} roughness={0.35} metalness={0.2} clearcoat={0.6} />
        </mesh>
        {[0.1, -0.1].map((y) => (
          <mesh key={y} position={[y, y, 0.024]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.082, 0.082, 0.02, 40]} />
            <meshPhysicalMaterial color="#0a0b10" roughness={0.08} metalness={0.6} clearcoat={1} />
          </mesh>
        ))}
      </group>
      {btn(W / 2 + 0.004, 0.28, 0.3)}
      {btn(-W / 2 - 0.004, 0.42, 0.17)}
      {btn(-W / 2 - 0.004, 0.2, 0.17)}
    </group>
  );
};

/** Projects the display corners with the same camera as the WebGL scene → CSS matrix3d for the DOM screen. */
const screenMatrix = (pose: Pose, vw: number, vh: number) => {
  const cam = new THREE.PerspectiveCamera(FOV, vw / vh, 0.1, 60);
  cam.position.set(0, 0, CAM_Z);
  cam.updateMatrixWorld();
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(pose.x, pose.y, pose.z ?? 0),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(pose.rx ?? 0, pose.ry ?? 0, pose.rz ?? 0)),
    new THREE.Vector3().setScalar(pose.s ?? 1),
  );
  const hw = W / 2 - INSET;
  const hh = H / 2 - INSET;
  const zf = D / 2 + 0.001;
  const pts = [
    [-hw, hh],
    [hw, hh],
    [hw, -hh],
    [-hw, -hh],
  ].map(([x, y]) => {
    const v = new THREE.Vector3(x, y, zf).applyMatrix4(m).project(cam);
    return [((v.x + 1) / 2) * vw, ((1 - v.y) / 2) * vh];
  });
  const normal = new THREE.Vector3(0, 0, 1).transformDirection(m);
  const centre = new THREE.Vector3(0, 0, zf).applyMatrix4(m);
  const facing = normal.dot(cam.position.clone().sub(centre).normalize());
  // homography (0,0)-(SCREEN_W,SCREEN_H) → pts
  const src = [
    [0, 0],
    [SCREEN_W, 0],
    [SCREEN_W, SCREEN_H],
    [0, SCREEN_H],
  ];
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i];
    const [u, v] = pts[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
    }
  }
  const h = A.map((row, i) => row[8] / row[i]);
  const css = `matrix3d(${h[0]},${h[3]},0,${h[6]},${h[1]},${h[4]},0,${h[7]},0,0,1,0,${h[2]},${h[5]},0,1)`;
  return {css, facing, normal};
};

/**
 * Real 3D phone (three.js body, PBR metal, soft shadow) with a live DOM display mapped onto its glass.
 * `pose` is in world units: the phone is 1 wide and 2.08 tall, the camera sees ~4.16 units of height.
 */
export const Phone: React.FC<{
  pose: Pose;
  tone?: 'dark' | 'silver';
  shadow?: number;
  children: React.ReactNode;
}> = ({pose, tone = 'dark', shadow = 0.35, children}) => {
  const {width, height} = useVideoConfig();
  const {css, facing, normal} = screenMatrix(pose, width, height);
  return (
    <AbsoluteFill>
      <ThreeCanvas
        width={width}
        height={height}
        shadows={{type: THREE.VSMShadowMap}}
        camera={{fov: FOV, position: [0, 0, CAM_Z], near: 0.1, far: 60}}
        gl={{antialias: true, alpha: true}}
        style={{position: 'absolute', inset: 0}}
      >
        <Env />
        <ambientLight intensity={0.25} />
        <directionalLight
          position={[-2.5, 4.5, 7]}
          intensity={2.2}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-radius={14}
          shadow-blurSamples={25}
          shadow-bias={-0.0005}
          shadow-camera-left={-6}
          shadow-camera-right={6}
          shadow-camera-top={5}
          shadow-camera-bottom={-5}
          shadow-camera-near={1}
          shadow-camera-far={30}
        />
        <pointLight position={[4, 1.5, 2.5]} intensity={60} color="#7fb0ff" />
        <mesh position={[0, 0, -0.9]} receiveShadow>
          <planeGeometry args={[30, 20]} />
          <shadowMaterial opacity={shadow} />
        </mesh>
        <Body pose={pose} tone={tone} />
      </ThreeCanvas>
      {facing > 0.02 && (
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: SCREEN_W,
            height: SCREEN_H,
            transformOrigin: '0 0',
            transform: css,
            borderRadius: SCREEN_R,
            overflow: 'hidden',
            background: '#000',
            opacity: Math.min(1, facing * 6),
          }}
        >
          {children}
          {/* glass sheen follows the viewing angle */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: `linear-gradient(${105 + normal.x * 40}deg, rgba(255,255,255,0) ${30 + normal.x * 90}%, rgba(255,255,255,${
                0.05 + Math.abs(normal.x) * 0.22
              }) ${48 + normal.x * 90}%, rgba(255,255,255,0) ${62 + normal.x * 90}%)`,
              pointerEvents: 'none',
            }}
          />
        </div>
      )}
    </AbsoluteFill>
  );
};
