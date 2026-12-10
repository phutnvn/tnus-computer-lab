import React from 'react';
import { Room } from '../data/types';

interface RoomEnvironmentProps {
  room: Room;
  darkMode: boolean;
}

/**
 * Môi trường kiến trúc phòng máy 3D Isometric phong cách "Văn phòng AI 3D":
 * - Sàn gỗ sáng, vạch lối đi chuẩn theo từng phòng (1 lối PM1/PM2, 2 lối PM3/PM4)
 * - Tường kính hiện đại, 2 cửa hành lang xanh ngọc bên trái, rèm cửa sổ nhẹ bên phải
 * - Bảng từ / Màn hình tương tác thông minh, bàn giảng viên có máy chủ & tủ Rack Wi-Fi
 */
export const RoomEnvironment: React.FC<RoomEnvironmentProps> = ({ room, darkMode }) => {
  const floorColor = darkMode ? '#3a332b' : '#eadbc4';
  const wallColor = darkMode ? '#1e293b' : '#f8fafc';
  const trimColor = darkMode ? '#334155' : '#cbd5e1';
  const aisleColor = darkMode ? '#302a23' : '#f5ebd9';

  return (
    <group>
      {/* Nền đế phòng máy */}
      <mesh position={[0, -0.18, 0.2]} receiveShadow>
        <boxGeometry args={[13.6, 0.32, 13.4]} />
        <meshStandardMaterial color={darkMode ? '#0f172a' : '#e2e8f0'} roughness={0.9} />
      </mesh>

      {/* Sàn gỗ sáng */}
      <mesh position={[0, 0, 0.2]} receiveShadow>
        <boxGeometry args={[13.0, 0.08, 12.8]} />
        <meshStandardMaterial color={floorColor} roughness={0.68} metalness={0.04} />
      </mesh>

      {/* Dải sàn lối đi thực tế theo bố cục từng phòng */}
      {room.layoutType === 'aisle_2_4' ? (
        // PM1 & PM2: 1 lối đi rộng giữa dãy 2 máy trái và 4 máy phải
        <mesh position={[-2.1, 0.044, 0.8]} receiveShadow>
          <boxGeometry args={[1.18, 0.006, 10.6]} />
          <meshStandardMaterial color={aisleColor} roughness={0.85} />
        </mesh>
      ) : (
        // PM3 & PM4: 2 lối đi (lối chính giữa 1 trái & 2 giữa, lối phụ giữa 2 giữa & 1 phải)
        <>
          <mesh position={[-2.8, 0.044, 0.6]} receiveShadow>
            <boxGeometry args={[1.55, 0.006, 11.2]} />
            <meshStandardMaterial color={aisleColor} roughness={0.85} />
          </mesh>
          <mesh position={[2.1, 0.044, 0.6]} receiveShadow>
            <boxGeometry args={[1.45, 0.006, 11.2]} />
            <meshStandardMaterial color={aisleColor} roughness={0.85} />
          </mesh>
        </>
      )}

      {/* Đường vân sàn gỗ nhẹ */}
      {[-4.5, -2.25, 0, 2.25, 4.5].map((x) => (
        <mesh key={`plank-${x}`} position={[x, 0.042, 0.2]} receiveShadow>
          <boxGeometry args={[0.02, 0.004, 12.6]} />
          <meshStandardMaterial color={darkMode ? '#29241e' : '#d6bf9e'} roughness={0.9} />
        </mesh>
      ))}

      {/* Tường phía trước (Bục giảng) */}
      <mesh position={[0, 1.45, -6.15]} receiveShadow castShadow>
        <boxGeometry args={[13.0, 2.9, 0.18]} />
        <meshStandardMaterial color={wallColor} roughness={0.85} />
      </mesh>

      {/* Màn hình tương tác (PM3/PM4) hoặc Bảng từ + Màn chiếu (PM1/PM2) */}
      {room.hasSmartScreen ? (
        <group position={[0, 1.55, -6.01]}>
          <mesh castShadow>
            <boxGeometry args={[3.5, 1.62, 0.08]} />
            <meshStandardMaterial color="#0f172a" roughness={0.25} metalness={0.4} />
          </mesh>
          <mesh position={[0, 0, 0.046]}>
            <planeGeometry args={[3.3, 1.44]} />
            <meshStandardMaterial color="#1d4ed8" emissive="#1e40af" emissiveIntensity={0.4} />
          </mesh>
          {/* Thanh màn chiếu cuốn phía trên màn hình tương tác */}
          <mesh position={[0, 0.96, 0.03]}>
            <boxGeometry args={[3.8, 0.08, 0.08]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.4} />
          </mesh>
        </group>
      ) : (
        <group position={[0, 1.55, -6.01]}>
          <mesh castShadow>
            <boxGeometry args={[4.1, 1.45, 0.06]} />
            <meshStandardMaterial color="#065f46" roughness={0.7} />
          </mesh>
          <mesh position={[0, 0.86, 0.04]}>
            <boxGeometry args={[3.3, 0.1, 0.08]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.4} />
          </mesh>
        </group>
      )}

      {/* Bảng nội quy xanh dương góc trước-trái */}
      <mesh position={[-4.2, 1.65, -6.02]}>
        <boxGeometry args={[0.92, 1.12, 0.04]} />
        <meshStandardMaterial color="#0284c7" roughness={0.5} />
      </mesh>

      {/* Bàn Giảng viên (có máy chủ GV) + Tủ mạng Rack góc trước-phải */}
      <group position={[3.6, 0, -4.95]}>
        <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.65, 0.08, 0.8]} />
          <meshStandardMaterial color="#d4a373" roughness={0.55} />
        </mesh>
        <mesh position={[-0.74, 0.21, 0]} castShadow>
          <boxGeometry args={[0.08, 0.42, 0.72]} />
          <meshStandardMaterial color="#64748b" metalness={0.3} roughness={0.6} />
        </mesh>
        <mesh position={[0.74, 0.21, 0]} castShadow>
          <boxGeometry args={[0.08, 0.42, 0.72]} />
          <meshStandardMaterial color="#64748b" metalness={0.3} roughness={0.6} />
        </mesh>
        {/* Màn hình máy giảng viên */}
        <mesh position={[-0.2, 0.68, 0.05]} castShadow>
          <boxGeometry args={[0.54, 0.34, 0.05]} />
          <meshStandardMaterial color="#0f172a" roughness={0.3} />
        </mesh>
        <mesh position={[-0.2, 0.68, 0.01]}>
          <boxGeometry args={[0.48, 0.28, 0.02]} />
          <meshStandardMaterial color="#38bdf8" emissive="#0284c7" emissiveIntensity={0.35} />
        </mesh>
        {/* Tủ mạng Rack + Bộ phát Wi-Fi */}
        <mesh position={[1.55, 0.52, -0.25]} castShadow>
          <boxGeometry args={[0.58, 1.0, 0.55]} />
          <meshStandardMaterial color="#1e293b" metalness={0.5} roughness={0.4} />
        </mesh>
        <mesh position={[1.55, 1.06, -0.25]}>
          <boxGeometry args={[0.32, 0.08, 0.22]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.3} />
        </mesh>
        {/* Đèn LED trạng thái Switch xanh lá */}
        <mesh position={[1.25, 0.82, -0.25]}>
          <boxGeometry args={[0.02, 0.06, 0.24]} />
          <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={0.8} />
        </mesh>
      </group>

      {/* Tường kính bên trái (Hành lang) + 2 cửa khung xanh ngọc */}
      <group position={[-6.45, 0, 0.2]}>
        <mesh position={[0, 0.5, 0]} receiveShadow>
          <boxGeometry args={[0.14, 1.0, 12.8]} />
          <meshStandardMaterial color={wallColor} roughness={0.85} />
        </mesh>
        <mesh position={[0, 1.85, 0]}>
          <boxGeometry args={[0.08, 1.7, 12.6]} />
          <meshPhysicalMaterial
            color="#bae6fd"
            transparent
            opacity={0.28}
            roughness={0.1}
            metalness={0.05}
          />
        </mesh>
        {/* Cửa chính 1 (trước) & Cửa sau 2 (khung xanh ngọc) */}
        {[-3.4, 3.6].map((zPos, i) => (
          <mesh key={`door-${i}`} position={[0.06, 1.15, zPos]} castShadow>
            <boxGeometry args={[0.1, 2.2, 1.4]} />
            <meshStandardMaterial color="#0d9488" roughness={0.45} />
          </mesh>
        ))}
      </group>

      {/* Tường kính thấp bên phải + Rèm cửa sổ trong suốt nhẹ để không che khuất dãy máy */}
      <group position={[6.45, 0, 0.2]}>
        <mesh position={[0, 0.35, 0]} receiveShadow>
          <boxGeometry args={[0.14, 0.7, 12.8]} />
          <meshStandardMaterial color={wallColor} roughness={0.85} />
        </mesh>
        <mesh position={[0, 1.05, 0]}>
          <boxGeometry args={[0.06, 0.7, 12.6]} />
          <meshPhysicalMaterial color="#fef3c7" transparent opacity={0.18} roughness={0.1} />
        </mesh>
        {[-2.8, 2.8].map((zPos, i) => (
          <group key={`curtain-${i}`} position={[-0.06, 0.9, zPos]}>
            <mesh>
              <boxGeometry args={[0.04, 0.85, 4.2]} />
              <meshStandardMaterial color={room.curtainColor} roughness={0.85} opacity={0.38} transparent />
            </mesh>
            <mesh position={[-0.1, 0.58, 0]} castShadow>
              <boxGeometry args={[0.2, 0.2, 0.95]} />
              <meshStandardMaterial color="#f1f5f9" roughness={0.35} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Viền sàn trang trí nhẹ */}
      <mesh position={[0, 0.05, 6.55]}>
        <boxGeometry args={[13.0, 0.12, 0.1]} />
        <meshStandardMaterial color={trimColor} />
      </mesh>
    </group>
  );
};
