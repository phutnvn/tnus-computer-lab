import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { Computer, ComputerStatus, STATUS_META } from '../data/types';

interface ComputerInstancesProps {
  computers: Computer[];
  selectedComputerId: string | null;
  statusFilter: ComputerStatus | 'all';
  showSeatLabels: boolean;
  onSelect: (id: string) => void;
}

const dummy = new THREE.Object3D();
const tmpColor = new THREE.Color();

/**
 * Hiển thị toàn bộ máy tính trong phòng bằng THREE.InstancedMesh (siêu mượt cho 104 máy)
 * - Gồm: Bàn gỗ, Chân đế + Khung màn hình, Mặt màn hình đổi màu theo 6 trạng thái, Bàn phím, Case, Ghế
 * - Hỗ trợ lọc nổi bật theo trạng thái, hiện mã số máy và biểu tượng cảnh báo nổi trên máy lỗi/bảo trì
 */
export const ComputerInstances: React.FC<ComputerInstancesProps> = ({
  computers,
  selectedComputerId,
  statusFilter,
  showSeatLabels,
  onSelect,
}) => {
  const deskRef = useRef<THREE.InstancedMesh>(null);
  const monitorBodyRef = useRef<THREE.InstancedMesh>(null);
  const screenRef = useRef<THREE.InstancedMesh>(null);
  const keyboardRef = useRef<THREE.InstancedMesh>(null);
  const towerRef = useRef<THREE.InstancedMesh>(null);
  const chairRef = useRef<THREE.InstancedMesh>(null);

  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const count = computers.length;

  useEffect(() => {
    if (
      !deskRef.current ||
      !monitorBodyRef.current ||
      !screenRef.current ||
      !keyboardRef.current ||
      !towerRef.current ||
      !chairRef.current
    ) {
      return;
    }

    computers.forEach((comp, i) => {
      const isSelected = comp.id === selectedComputerId;
      const isHovered = hoveredIdx === i;
      const isDimmed = statusFilter !== 'all' && comp.status !== statusFilter;
      const liftY = isSelected ? 0.09 : isHovered ? 0.04 : 0;

      // 1. Bàn gỗ sáng
      dummy.position.set(comp.x, 0.38, comp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      deskRef.current!.setMatrixAt(i, dummy.matrix);
      tmpColor.set(
        isSelected
          ? '#93c5fd'
          : isDimmed
            ? '#cbd5e1'
            : comp.status === 'uninventoried'
              ? '#f8fafc'
              : '#e5c39b'
      );
      deskRef.current!.setColorAt(i, tmpColor);

      // 2. Thân màn hình
      dummy.position.set(comp.x - 0.12, 0.69 + liftY, comp.z - 0.14);
      dummy.updateMatrix();
      monitorBodyRef.current!.setMatrixAt(i, dummy.matrix);
      tmpColor.set(isSelected ? '#1d4ed8' : isDimmed ? '#94a3b8' : '#1e293b');
      monitorBodyRef.current!.setColorAt(i, tmpColor);

      // 3. Mặt màn hình đổi màu trạng thái
      dummy.position.set(comp.x - 0.12, 0.71 + liftY, comp.z - 0.09);
      dummy.updateMatrix();
      screenRef.current!.setMatrixAt(i, dummy.matrix);
      tmpColor.set(isDimmed ? '#cbd5e1' : STATUS_META[comp.status].color);
      screenRef.current!.setColorAt(i, tmpColor);

      // 4. Bàn phím đặt trên mặt bàn
      dummy.position.set(comp.x - 0.12, 0.435 + liftY * 0.4, comp.z + 0.12);
      dummy.updateMatrix();
      keyboardRef.current!.setMatrixAt(i, dummy.matrix);
      tmpColor.set(isDimmed ? '#94a3b8' : '#334155');
      keyboardRef.current!.setColorAt(i, tmpColor);

      // 5. Case máy tính đặt bên phải bàn
      dummy.position.set(comp.x + 0.36, 0.5 + liftY, comp.z - 0.12);
      dummy.updateMatrix();
      towerRef.current!.setMatrixAt(i, dummy.matrix);
      tmpColor.set(
        isDimmed
          ? '#94a3b8'
          : comp.status === 'error'
            ? '#dc2626'
            : comp.status === 'maintenance'
              ? '#d97706'
              : '#334155'
      );
      towerRef.current!.setColorAt(i, tmpColor);

      // 6. Ghế ngồi phía sau bàn
      dummy.position.set(comp.x, 0.24, comp.z + 0.45);
      dummy.updateMatrix();
      chairRef.current!.setMatrixAt(i, dummy.matrix);
      tmpColor.set(isDimmed ? '#cbd5e1' : comp.status === 'in_use' ? '#1d4ed8' : '#475569');
      chairRef.current!.setColorAt(i, tmpColor);
    });

    [deskRef, monitorBodyRef, screenRef, keyboardRef, towerRef, chairRef].forEach((ref) => {
      if (!ref.current) return;
      ref.current.instanceMatrix.needsUpdate = true;
      if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
    });
  }, [computers, selectedComputerId, hoveredIdx, statusFilter]);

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

  const alertComps = useMemo(
    () => computers.filter((c) => c.status === 'error' || c.status === 'maintenance'),
    [computers]
  );

  return (
    <group>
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

      <instancedMesh ref={keyboardRef} args={[undefined, undefined, count]}>
        <boxGeometry args={[0.46, 0.025, 0.16]} />
        <meshStandardMaterial roughness={0.6} />
      </instancedMesh>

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

      <instancedMesh ref={chairRef} args={[undefined, undefined, count]} castShadow>
        <boxGeometry args={[0.42, 0.44, 0.38]} />
        <meshStandardMaterial roughness={0.7} />
      </instancedMesh>

      {/* Vòng sáng đánh dấu máy đang chọn */}
      {selectedComp && (
        <mesh position={[selectedComp.x, 0.06, selectedComp.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.66, 0.8, 32]} />
          <meshBasicMaterial color="#2563eb" transparent opacity={0.92} />
        </mesh>
      )}

      {/* Đèn cảnh báo nổi trên máy Lỗi / Bảo trì */}
      {alertComps.map((c) => (
        <mesh key={`beacon-${c.id}`} position={[c.x - 0.12, 1.12, c.z - 0.12]}>
          <octahedronGeometry args={[0.11, 0]} />
          <meshStandardMaterial
            color={c.status === 'error' ? '#ef4444' : '#f59e0b'}
            emissive={c.status === 'error' ? '#dc2626' : '#d97706'}
            emissiveIntensity={0.75}
          />
        </mesh>
      ))}

      {/* Tùy chọn hiển thị nhãn số thứ tự máy trên sơ đồ 3D */}
      {showSeatLabels &&
        computers.map((c) => (
          <Html
            key={`lbl-${c.id}`}
            position={[c.x, 0.46, c.z + 0.28]}
            center
            style={{ pointerEvents: 'none' }}
          >
            <span className="px-1 py-0.2 rounded bg-slate-900/80 text-white font-mono text-[9px] font-bold leading-none">
              {String(c.seatNumber).padStart(2, '0')}
            </span>
          </Html>
        ))}

      {/* Tooltip gọn khi rê chuột */}
      {hoveredComp && (
        <Html position={[hoveredComp.x, 1.4, hoveredComp.z]} center style={{ pointerEvents: 'none' }}>
          <div className="px-2.5 py-1.5 rounded-lg bg-slate-900/95 text-white text-[11px] shadow-xl border border-slate-700 whitespace-nowrap">
            <div className="font-mono font-bold text-sky-300">{hoveredComp.id}</div>
            <div className="text-[10px] text-slate-200">{hoveredComp.brandModel}</div>
            <div className="text-[10px] mt-0.5 flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-full inline-block"
                style={{ backgroundColor: STATUS_META[hoveredComp.status].color }}
              />
              <span>{STATUS_META[hoveredComp.status].label}</span>
              {!hoveredComp.inventoried && (
                <span className="text-amber-300 font-semibold">• Chưa kiểm kê</span>
              )}
            </div>
          </div>
        </Html>
      )}
    </group>
  );
};
