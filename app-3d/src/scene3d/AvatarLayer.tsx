import React from 'react';
import { Computer } from '../data/types';

interface AvatarLayerProps {
  computers: Computer[];
  hasActiveSession: boolean;
}

/**
 * Hiển thị nhân vật sinh viên tối giản tại các máy đang sử dụng
 * và nhân vật giảng viên tại bục giảng khi phòng đang có ca học.
 */
export const AvatarLayer: React.FC<AvatarLayerProps> = ({ computers, hasActiveSession }) => {
  const activeComps = computers.filter((c) => c.status === 'in_use');

  return (
    <group>
      {/* Nhân vật Giảng viên tại bục giảng */}
      {hasActiveSession && (
        <group position={[3.6, 0.04, -4.35]}>
          <mesh position={[0, 0.55, 0]} castShadow>
            <cylinderGeometry args={[0.17, 0.21, 0.62, 12]} />
            <meshStandardMaterial color="#1e3a8a" roughness={0.6} />
          </mesh>
          <mesh position={[0, 1.02, 0]} castShadow>
            <sphereGeometry args={[0.16, 14, 14]} />
            <meshStandardMaterial color="#fde68a" roughness={0.5} />
          </mesh>
        </group>
      )}

      {/* Nhân vật Sinh viên ngồi tại các máy đang dùng */}
      {activeComps.map((comp) => (
        <group key={`avatar-${comp.id}`} position={[comp.x, 0.25, comp.z + 0.42]}>
          {/* Thân áo xanh dương/vàng nhạt luân phiên */}
          <mesh position={[0, 0.34, 0]} castShadow>
            <cylinderGeometry args={[0.13, 0.17, 0.44, 10]} />
            <meshStandardMaterial
              color={comp.seatNumber % 3 === 0 ? '#0284c7' : comp.seatNumber % 2 === 0 ? '#2563eb' : '#3b82f6'}
              roughness={0.65}
            />
          </mesh>
          {/* Đầu nhân vật */}
          <mesh position={[0, 0.68, 0]} castShadow>
            <sphereGeometry args={[0.13, 12, 12]} />
            <meshStandardMaterial color="#fed7aa" roughness={0.5} />
          </mesh>
        </group>
      ))}
    </group>
  );
};
