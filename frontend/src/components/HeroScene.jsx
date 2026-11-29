import { Canvas } from '@react-three/fiber';
import { useMemo } from 'react';

function Wheel({ position }) {
  return (
    <group position={position} rotation={[0, 0, Math.PI / 2]}>
      <mesh castShadow>
        <cylinderGeometry args={[0.43, 0.43, 0.22, 24]} />
        <meshStandardMaterial color="#11181b" roughness={0.72} />
      </mesh>
      <mesh position={[0, 0.121, 0]}>
        <cylinderGeometry args={[0.25, 0.25, 0.012, 18]} />
        <meshStandardMaterial color="#b9c3c5" metalness={0.82} roughness={0.24} />
      </mesh>
      {Array.from({ length: 5 }).map((_, index) => {
        const angle = (index / 5) * Math.PI * 2;
        return (
          <mesh
            key={index}
            position={[Math.cos(angle) * 0.13, 0.132, Math.sin(angle) * 0.13]}
            rotation={[0, 0, -angle]}
          >
            <boxGeometry args={[0.06, 0.012, 0.19]} />
            <meshStandardMaterial color="#59656a" metalness={0.75} roughness={0.3} />
          </mesh>
        );
      })}
    </group>
  );
}

function Car() {
  return (
    <group position={[0, 0.04, 0]} rotation={[0, -0.18, 0]}>
      <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
        <boxGeometry args={[3.18, 0.82, 6.2]} />
        <meshPhysicalMaterial color="#b9c6c8" metalness={0.74} roughness={0.19} clearcoat={1} clearcoatRoughness={0.12} />
      </mesh>
      <mesh position={[0, 1.28, -0.28]} castShadow>
        <boxGeometry args={[2.62, 0.9, 3.25]} />
        <meshPhysicalMaterial color="#b9c6c8" metalness={0.72} roughness={0.2} clearcoat={1} />
      </mesh>
      <mesh position={[0, 1.34, 0.43]} castShadow>
        <boxGeometry args={[2.46, 0.68, 1.95]} />
        <meshPhysicalMaterial color="#1b2d35" metalness={0.42} roughness={0.12} transmission={0.08} />
      </mesh>
      <mesh position={[0, 1.28, 1.28]} rotation={[0.22, 0, 0]} castShadow>
        <boxGeometry args={[2.38, 0.62, 0.08]} />
        <meshPhysicalMaterial color="#17272e" metalness={0.35} roughness={0.14} />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * 1.61, 0.88, 1.72]} castShadow>
            <boxGeometry args={[0.12, 0.12, 0.78]} />
            <meshPhysicalMaterial color="#edf4ef" emissive="#f0d79a" emissiveIntensity={0.28} roughness={0.2} />
          </mesh>
          <mesh position={[side * 1.62, 1.05, -0.1]} castShadow>
            <boxGeometry args={[0.18, 0.22, 0.48]} />
            <meshStandardMaterial color="#d7e1df" metalness={0.65} roughness={0.18} />
          </mesh>
          <mesh position={[side * 1.61, 0.72, -2.95]} castShadow>
            <boxGeometry args={[0.12, 0.16, 0.56]} />
            <meshStandardMaterial color="#6e2322" emissive="#a63129" emissiveIntensity={0.45} />
          </mesh>
          <Wheel position={[side * 1.48, 0.45, 1.92]} />
          <Wheel position={[side * 1.48, 0.45, -1.9]} />
          <mesh position={[side * 1.13, 0.74, 0]} castShadow>
            <boxGeometry args={[0.018, 0.34, 2.1]} />
            <meshStandardMaterial color="#99a7a8" metalness={0.45} roughness={0.22} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 0.98, 3.09]} castShadow>
        <boxGeometry args={[2.46, 0.38, 0.08]} />
        <meshStandardMaterial color="#8d9b9d" metalness={0.75} roughness={0.22} />
      </mesh>
      <mesh position={[0, 0.92, -3.12]} castShadow>
        <boxGeometry args={[2.4, 0.34, 0.08]} />
        <meshStandardMaterial color="#778789" metalness={0.7} roughness={0.22} />
      </mesh>
    </group>
  );
}

function Mountains() {
  const mountains = useMemo(() => [
    [-12, -16, 5, 7], [-7, -18, 7, 9], [-2, -19, 5, 7], [5, -18, 8, 11], [11, -16, 6, 8],
  ], []);
  return (
    <group>
      {mountains.map(([x, z, radius, height], index) => (
        <mesh key={index} position={[x, height * 0.32 - 1.2, z]} receiveShadow>
          <coneGeometry args={[radius, height, 7]} />
          <meshStandardMaterial color={index % 2 ? '#71828a' : '#7f9195'} roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

function Bridge() {
  const piers = [-13, -7, 7, 13];
  return (
    <group>
      <mesh position={[0, -0.2, 0]} receiveShadow>
        <boxGeometry args={[13, 0.55, 34]} />
        <meshStandardMaterial color="#8e9793" roughness={0.92} />
      </mesh>
      {[-5.9, 5.9].map((x) => (
        <group key={x}>
          <mesh position={[x, 0.12, 0]} receiveShadow>
            <boxGeometry args={[0.32, 0.16, 34]} />
            <meshStandardMaterial color="#edf0e9" roughness={0.72} />
          </mesh>
          {piers.map((z) => (
            <group key={z}>
              <mesh position={[x, -2.3, z]} castShadow receiveShadow>
                <boxGeometry args={[1.3, 4.5, 1.3]} />
                <meshStandardMaterial color="#7e8580" roughness={0.98} />
              </mesh>
              <mesh position={[x, 0.18, z]} castShadow>
                <boxGeometry args={[1.8, 0.75, 1.8]} />
                <meshStandardMaterial color="#a5aaa3" roughness={0.9} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
      {[-2.8, 0, 2.8].map((x) => (
        <mesh key={x} position={[x, 0.025, 0]} receiveShadow>
          <boxGeometry args={[0.025, 0.02, 34]} />
          <meshStandardMaterial color="#d8ddcc" roughness={0.8} />
        </mesh>
      ))}
      {[-1.4, 1.4].map((x) => (
        <mesh key={x} position={[x, 0.08, 0]} receiveShadow>
          <boxGeometry args={[0.08, 0.025, 34]} />
          <meshStandardMaterial color="#b5b99f" roughness={0.8} />
        </mesh>
      ))}
    </group>
  );
}

function Scene() {
  return (
    <Canvas
      shadows
      dpr={[1, 1.6]}
      camera={{ position: [9.2, 5.8, 11.8], fov: 34 }}
      gl={{ antialias: true, alpha: true }}
    >
      <fog attach="fog" args={['#c5d0cc', 18, 38]} />
      <ambientLight intensity={1.15} />
      <directionalLight
        position={[8, 13, 7]}
        intensity={3.2}
        color="#fff1c9"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
      />
      <hemisphereLight args={['#cfdee4', '#7b8174', 1.2]} />
      <group position={[0, 0, 0]}>
        <Mountains />
        <Bridge />
        <Car />
      </group>
    </Canvas>
  );
}

export default function HeroScene() {
  return (
    <div className="hero-3d" aria-label="A silver automobile on an elevated road">
      <Scene />
    </div>
  );
}
