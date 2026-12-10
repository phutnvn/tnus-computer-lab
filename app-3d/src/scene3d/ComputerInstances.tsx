import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { Computer, STATUS_META } from '../data/types';

interface ComputerInstancesProps {
  computers: Computer[];
  selectedComputerId: string | null;
  onSelect: (id: string) => void;
}

const dummy = new THREE.Object3D();
const tmpColor = new THREE.Color();

/**
 * Hiển thị toàn bộ máy tính trong phòng bằng THREE.InstancedMesh (1 draw call mỗi bộ phận)
 * giúp render cực mượt cả 104 máy ngay cả trên tablet.
 * Đổi màu màn hình & đèn trạng thái theo đúng 6 trạng thái:
 * Đang dùng (xanh dương), Rảnh (xanh lá), Lỗi (đỏ), Bảo trì (vàng), Tắt (xám), Chưa kiểm kê (trắng viền nét đứt).
 */
export const ComputerInstances: React.FC<ComputerInstancesProps> = ({
  computers,
  selectedComputerId,
  onSelect,
}) => {
  const deskRef = useRef<THREE.InstancedMesh>(null);
  const monitorBodyRef = useRef<THREE.InstancedMesh>(null);
  const screenRef = useRef<THREE.InstancedMesh>(null);
  const towerRef = useRef<THREE.InstancedMesh>(null);
  const chairRef = useRef<THREE.InstancedMesh>(null);

  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const count = computers.length;

  useEffect(() => {
    if (!deskRef.current || !monitorBodyRef.current || !screenRef.current || !towerRef.current || !chairRef.current) {
      return;
    }

    computers.forEach((comp, i) => {
      const isSelected = comp.id === selectedComputerId;
      const isHovered = hoveredIdx === i;
      const liftY = isSelected ? 0.08 : isHovered ? 0.04 : 0;

      // 1. Bàn gỗ sáng
      dummy.position.set(comp.x, 0.38, comp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      deskRef.current!.setMatrixAt(i, dummy.matrix);
      tmpColor.set(isSelected ? '#bfdbfe' : comp.status === 'uninventoried' ? '#f8fafc' : '#e5c39b');
      deskRef.current!.setColorAt(i, tmpColor);

      // 2. Thân màn hình + chân đế
      dummy.position.set(comp.x - 0.12, 0.69 + liftY, comp.z - 0.14);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      monitorBodyRef.current!.setMatrixAt(i, dummy.matrix);
      tmpColor.set(isSelected ? '#1d4ed8' : '#1e293b');
      monitorBodyRef.current!.setColorAt(i, tmpColor);

      // 3. Màn hình hiển thị màu trạng thái
      dummy.position.set(comp.x - 0.12, 0.71 + liftY, comp.z - 0.09);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      screenRef.current!.setMatrixAt(i, dummy.matrix);
      tmpColor.set(STATUS_META[comp.status].color);
      screenRef.current!.setColorAt(i, tmpColor);

      // 4. Case máy tính đặt bên phải bàn
      dummy.position.set(comp.x + 0.36, 0.5 + liftY, comp.z - 0.12);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      towerRef.current!.setMatrixAt(i, dummy.matrix);
      tmpColor.set(comp.status === 'error' ? '#dc2626' : '#334155');
      towerRef.current!.setColorAt(i, tmpColor);

      // 5. Ghế ngồi phía sau bàn
      dummy.position.set(comp.x, 0.24, comp.z + 0.45);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      chairRef.current!.setMatrixAt(i, dummy.matrix);
      tmpColor.set(comp.status === 'in_use' ? '#1d4ed8' : '#475569');
      chairRef.current!.setColorAt(i, tmpColor);
    });

    [deskRef, monitorBodyRef, screenRef, towerRef, chairRef].forEach((ref) => {
      if (!ref.current) return;
      ref.current.instanceMatrix.needsUpdate = true;
      if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
    });
  }, [computers, selectedComputerId, hoveredIdx]);

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.instanceId !== undefined && computers[e.instanceId]) {
      onSelect(computers[e.instanceId].id);
    }
  };

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.instanceId !== undefined) {
      setHoveredIdx(e.instanceId);
      document.body.style.cursor = 'pointer';
    }
  };

  const handlePointerOut = () => {
    setHoveredIdx(null);
    document.body.style.cursor = 'auto';
  };

  const hoveredComp = useMemo(
    () => (hoveredIdx !== null ? computers[hoveredIdx] : null),
    [hoveredIdx, computers]
  );

  const selectedComp = useMemo(
    () => computers.find((c) => c.id === selectedComputerId) || null,
    [computers, selectedComputerId]
  );

  return (
    <group>
      {/* Bàn máy */}
      <instancedMesh
        ref={deskRef}
        args={[undefined, undefined, count]}
        castShadow
        receiveShadow
        onClick={handleClick}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
      >
        <boxGeometry args={[1.22, 0.08, 0.72]} />
        <meshStandardMaterial roughness={0.6} />
      </instancedMesh>

      {/* Khung màn hình */}
      <instancedMesh
        ref={monitorBodyRef}
        args={[undefined, undefined, count]}
        castShadow
        onClick={handleClick}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
      >
        <boxGeometry args={[0.64, 0.42, 0.07]} />
        <meshStandardMaterial roughness={0.35} metalness={0.3} />
      </instancedMesh>

      {/* Mặt màn hình đổi màu trạng thái */}
      <instancedMesh
        ref={screenRef}
        args={[undefined, undefined, count]}
        onClick={handleClick}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
      >
        <boxGeometry args={[0.58, 0.36, 0.025]} />
        <meshStandardMaterial roughness={0.25} />
      </instancedMesh>

      {/* Thùng case */}
      <instancedMesh
        ref={towerRef}
        args={[undefined, undefined, count]}
        castShadow
        onClick={handleClick}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
      >
        <boxGeometry args={[0.24, 0.16, 0.34]} />
        <meshStandardMaterial roughness={0.45} metalness={0.35} />
      </instancedMesh>

      {/* Ghế */}
      <instancedMesh ref={chairRef} args={[undefined, undefined, count]} castShadow>
        <boxGeometry args={[0.42, 0.44, 0.38]} />
        <meshStandardMaterial roughness={0.7} />
      </instancedMesh>

      {/* Vòng sáng đánh dấu máy đang chọn */}
      {selectedComp && (
        <mesh position={[selectedComp.x, 0.06, selectedComp.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.66, 0.78, 32]} />
          <meshBasicMaterial color="#2563eb" transparent opacity={0.9} />
        </mesh>
      )}

      {/* Tooltip gọn khi rê chuột */}
      {hoveredComp && (
        <Html position={[hoveredComp.x, 1.35, hoveredComp.z]} center distanceFactor={14} style={{ pointerEvents: 'none' }}>
          <div className="px-2.5 py-1.5 rounded-lg bg-slate-900/95 text-white text-[11px] shadow-xl border border-slate-700 whitespace-nowrap">
            <div className="font-mono font-bold text-sky-300">{hoveredComp.id}</div>
            <div className="text-[10px] text-slate-200">{hoveredComp.brandModel}</div>
            <div className="text-[10px] mt-0.5 flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-full inline-block"
                style={{ backgroundColor: STATUS_META[hoveredComp.status].color }}
              />
              <span>{STATUS_META[hoveredComp.status].label}</span>
            </div>
          </div>
        </Html>
      )}
    </group>
  );
};
