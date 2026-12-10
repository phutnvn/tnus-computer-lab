import React, { useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, OrthographicCamera } from '@react-three/drei';
import { Plus, Minus, RotateCcw, Users, Info } from 'lucide-react';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { Computer, Room, STATUS_META, ComputerStatus } from '../data/types';
import { RoomEnvironment } from './RoomEnvironment';
import { ComputerInstances } from './ComputerInstances';
import { AvatarLayer } from './AvatarLayer';

interface LabScene3DProps {
  room: Room;
  computers: Computer[];
  selectedComputerId: string | null;
  onSelectComputer: (id: string) => void;
  hasActiveSession: boolean;
  darkMode: boolean;
}

const DEFAULT_ZOOM = 44;

export const LabScene3D: React.FC<LabScene3DProps> = ({
  room,
  computers,
  selectedComputerId,
  onSelectComputer,
  hasActiveSession,
  darkMode,
}) => {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const [zoom, setZoom] = useState<number>(DEFAULT_ZOOM);
  const [resetKey, setResetKey] = useState(0);

  const handleZoomIn = () => setZoom((z) => Math.min(82, z + 7));
  const handleZoomOut = () => setZoom((z) => Math.max(24, z - 7));
  const handleReset = () => {
    setZoom(DEFAULT_ZOOM);
    setResetKey((k) => k + 1);
    if (controlsRef.current) {
      controlsRef.current.reset();
    }
  };

  const activeCount = computers.filter((c) => c.status === 'in_use').length;
  const legendStatuses: ComputerStatus[] = [
    'in_use',
    'available',
    'error',
    'maintenance',
    'off',
    'uninventoried',
  ];

  return (
    <div className="relative w-full h-full min-h-[480px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-sky-50/70 via-white to-amber-50/50 dark:from-slate-900 dark:via-slate-950 dark:to-slate-900 shadow-sm">
      {/* Thẻ thông tin phòng nổi góc trên trái */}
      <div className="absolute top-3.5 left-3.5 z-10 flex flex-wrap items-center gap-2 pointer-events-none">
        <div className="pointer-events-auto bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200/90 dark:border-slate-700 rounded-xl px-3.5 py-2 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="text-xs font-extrabold text-brand-800 dark:text-sky-300">{room.name}</span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
              {room.totalComputers} máy
            </span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
            <Info className="w-3 h-3 text-blue-500 shrink-0" />
            <span>{room.layoutDescription}</span>
          </div>
        </div>

        {hasActiveSession && (
          <div className="pointer-events-auto bg-blue-600 text-white rounded-xl px-3 py-2 shadow-sm text-xs font-semibold flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" />
            <span>Đang có ca học • {activeCount} sinh viên</span>
          </div>
        )}
      </div>

      {/* Bộ nút Zoom +/− & Reset góc nhìn góc trên phải */}
      <div className="absolute top-3.5 right-3.5 z-10 flex flex-col gap-1.5 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
        <button
          onClick={handleZoomIn}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800 hover:text-blue-600 transition"
          title="Phóng to (+)"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          onClick={handleZoomOut}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800 hover:text-blue-600 transition"
          title="Thu nhỏ (−)"
        >
          <Minus className="w-4 h-4" />
        </button>
        <div className="h-px bg-slate-200 dark:bg-slate-700 my-0.5" />
        <button
          onClick={handleReset}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-amber-50 dark:hover:bg-slate-800 hover:text-amber-600 transition"
          title="Đặt lại góc nhìn Isometric mặc định"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Chú giải 6 trạng thái góc dưới */}
      <div className="absolute bottom-3 left-3.5 right-3.5 z-10 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-200/90 dark:border-slate-700 shadow-sm text-[11px]">
          {legendStatuses.map((st) => (
            <span key={st} className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
              <span
                className={`w-2.5 h-2.5 rounded-full inline-block ${
                  st === 'uninventoried' ? 'border border-dashed border-slate-500' : ''
                }`}
                style={{ backgroundColor: STATUS_META[st].color }}
              />
              <span>{STATUS_META[st].label}</span>
            </span>
          ))}
        </div>
        <div className="pointer-events-auto hidden sm:block bg-white/85 dark:bg-slate-900/85 backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] text-slate-500 dark:text-slate-400">
          Nhấn vào máy tính để mở bảng chi tiết • Kéo chuột để xoay góc nhìn
        </div>
      </div>

      {/* Cảnh 3D Orthographic Isometric */}
      <Canvas shadows dpr={[1, 2]} className="w-full h-full">
        <OrthographicCamera
          key={resetKey}
          makeDefault
          position={[14, 15, 14]}
          zoom={zoom}
          near={-50}
          far={120}
        />
        <ambientLight intensity={darkMode ? 0.55 : 0.78} />
        <directionalLight
          position={[12, 20, 10]}
          intensity={darkMode ? 0.95 : 1.15}
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-camera-left={-12}
          shadow-camera-right={12}
          shadow-camera-top={12}
          shadow-camera-bottom={-12}
        />
        <directionalLight position={[-10, 10, -8]} intensity={0.35} color="#bfdbfe" />

        <RoomEnvironment room={room} darkMode={darkMode} />
        <ComputerInstances
          computers={computers}
          selectedComputerId={selectedComputerId}
          onSelect={onSelectComputer}
        />
        <AvatarLayer computers={computers} hasActiveSession={hasActiveSession} />

        <OrbitControls
          ref={controlsRef}
          enableRotate
          enablePan
          enableZoom
          minZoom={24}
          maxZoom={85}
          maxPolarAngle={Math.PI / 2.25}
          minPolarAngle={Math.PI / 6}
          target={[0, 0.2, 0]}
        />
      </Canvas>
    </div>
  );
};
