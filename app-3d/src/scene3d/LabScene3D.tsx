import React, { Component, ErrorInfo, ReactNode, useEffect, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, OrthographicCamera } from '@react-three/drei';
import { Plus, Minus, RotateCcw, Users, Info, Eye, Tag, AlertTriangle } from 'lucide-react';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { Computer, ComputerStatus, Room, STATUS_META } from '../data/types';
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

type CameraPreset = 'isometric' | 'top' | 'front';

const PRESETS: Record<CameraPreset, { pos: [number, number, number]; zoom: number; label: string }> = {
  isometric: { pos: [14, 15, 14], zoom: 38, label: 'Isometric' },
  top: { pos: [0, 22, 0.01], zoom: 36, label: 'Từ trên xuống' },
  front: { pos: [0, 9, 18], zoom: 40, label: 'Nhìn lên bảng' },
};

/**
 * Đồng bộ chắc chắn camera.zoom + updateProjectionMatrix() và vị trí góc nhìn
 * mỗi khi người dùng bấm Zoom +/−, Reset hoặc đổi góc nhìn Preset.
 */
const CameraController: React.FC<{
  zoom: number;
  preset: CameraPreset;
  resetCounter: number;
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
}> = ({ zoom, preset, resetCounter, controlsRef }) => {
  const { camera } = useThree();

  useEffect(() => {
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
  }, [camera, zoom]);

  useEffect(() => {
    const cfg = PRESETS[preset];
    camera.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
    camera.zoom = cfg.zoom;
    camera.updateProjectionMatrix();
    if (controlsRef.current) {
      controlsRef.current.target.set(0, 0.2, 0.2);
      controlsRef.current.update();
    }
  }, [camera, preset, resetCounter, controlsRef]);

  return null;
};

class WebGLErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {}

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-slate-50 dark:bg-slate-900">
          <AlertTriangle className="w-10 h-10 text-amber-500 mb-2" />
          <h3 className="text-sm font-bold text-slate-800 dark:text-white">
            Trình duyệt chưa bật tăng tốc đồ họa WebGL
          </h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md">
            Không thể khởi tạo khung vẽ 3D ({this.state.message}). Bạn vẫn có thể sử dụng đầy đủ tab Dòng việc, Kanban, Lịch thực hành và Báo cáo Excel.
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

export const LabScene3D: React.FC<LabScene3DProps> = ({
  room,
  computers,
  selectedComputerId,
  onSelectComputer,
  hasActiveSession,
  darkMode,
}) => {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const [preset, setPreset] = useState<CameraPreset>('isometric');
  const [zoom, setZoom] = useState<number>(PRESETS.isometric.zoom);
  const [resetCounter, setResetCounter] = useState(0);
  const [statusFilter, setStatusFilter] = useState<ComputerStatus | 'all'>('all');
  const [showSeatLabels, setShowSeatLabels] = useState(false);

  const handleZoomIn = () => setZoom((z) => Math.min(82, z + 6));
  const handleZoomOut = () => setZoom((z) => Math.max(22, z - 6));
  const handleReset = () => {
    setPreset('isometric');
    setZoom(PRESETS.isometric.zoom);
    setStatusFilter('all');
    setResetCounter((c) => c + 1);
  };

  const handleSwitchPreset = (next: CameraPreset) => {
    setPreset(next);
    setZoom(PRESETS[next].zoom);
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
      <div className="absolute top-3 left-3.5 z-10 flex flex-wrap items-center gap-2 pointer-events-none">
        <div className="pointer-events-auto bg-white/92 dark:bg-slate-900/92 backdrop-blur-md border border-slate-200/90 dark:border-slate-700 rounded-xl px-3.5 py-2 shadow-sm">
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

      {/* Bộ điều khiển Góc nhìn + Zoom +/− + Nhãn máy góc trên phải */}
      <div className="absolute top-3 right-3.5 z-10 flex flex-col items-end gap-2">
        {/* Preset góc nhìn & Bật/tắt mã số máy */}
        <div className="flex items-center gap-1 bg-white/92 dark:bg-slate-900/92 backdrop-blur-md p-1 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm text-[11px]">
          <Eye className="w-3.5 h-3.5 text-slate-400 ml-1.5 mr-0.5 hidden sm:block" />
          {(Object.keys(PRESETS) as CameraPreset[]).map((key) => (
            <button
              key={key}
              onClick={() => handleSwitchPreset(key)}
              className={`px-2 py-1 rounded-lg font-semibold transition ${
                preset === key
                  ? 'bg-brand-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {PRESETS[key].label}
            </button>
          ))}
          <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />
          <button
            onClick={() => setShowSeatLabels((v) => !v)}
            className={`px-2 py-1 rounded-lg font-semibold inline-flex items-center gap-1 transition ${
              showSeatLabels
                ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
            title="Hiện / Ẩn số thứ tự máy trên sơ đồ 3D"
          >
            <Tag className="w-3 h-3" />
            <span className="hidden md:inline">Số máy</span>
          </button>
        </div>

        {/* Nút Zoom + / − / Reset */}
        <div className="flex flex-col gap-1 bg-white/92 dark:bg-slate-900/92 backdrop-blur-md p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm">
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
            title="Đặt lại góc nhìn & bỏ lọc"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Chú giải 6 trạng thái góc dưới trái — Bấm vào để LỌC nổi bật theo trạng thái */}
      <div className="absolute bottom-3 left-3.5 z-10 pointer-events-none">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 bg-white/92 dark:bg-slate-900/92 backdrop-blur-md px-2.5 py-1.5 rounded-xl border border-slate-200/90 dark:border-slate-700 shadow-sm text-[11px]">
          <button
            onClick={() => setStatusFilter('all')}
            className={`px-2 py-0.5 rounded-lg font-bold transition ${
              statusFilter === 'all'
                ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900'
                : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Tất cả
          </button>
          {legendStatuses.map((st) => {
            const count = computers.filter((c) => c.status === st).length;
            const active = statusFilter === st;
            return (
              <button
                key={st}
                onClick={() => setStatusFilter(active ? 'all' : st)}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg font-medium transition ${
                  active
                    ? 'bg-blue-50 dark:bg-blue-950 text-brand-700 dark:text-sky-300 ring-1 ring-brand-500 font-bold'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
                title={`Lọc nổi bật máy: ${STATUS_META[st].label}`}
              >
                <span
                  className={`w-2.5 h-2.5 rounded-full inline-block ${
                    st === 'uninventoried' ? 'border border-dashed border-slate-500' : ''
                  }`}
                  style={{ backgroundColor: STATUS_META[st].color }}
                />
                <span>{STATUS_META[st].label}</span>
                <span className="font-mono text-[10px] opacity-75">({count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Cảnh 3D Orthographic Isometric */}
      <WebGLErrorBoundary>
        <Canvas shadows dpr={[1, 2]} className="w-full h-full">
          <OrthographicCamera
            makeDefault
            position={PRESETS.isometric.pos}
            zoom={zoom}
            near={-50}
            far={120}
          />
          <CameraController
            zoom={zoom}
            preset={preset}
            resetCounter={resetCounter}
            controlsRef={controlsRef}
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
            statusFilter={statusFilter}
            showSeatLabels={showSeatLabels}
            onSelect={onSelectComputer}
          />
          <AvatarLayer computers={computers} hasActiveSession={hasActiveSession} />

          <OrbitControls
            ref={controlsRef}
            enableRotate
            enablePan
            enableZoom
            minZoom={22}
            maxZoom={85}
            maxPolarAngle={Math.PI / 2.15}
            minPolarAngle={0.05}
            target={[0, 0.2, 0.2]}
          />
        </Canvas>
      </WebGLErrorBoundary>
    </div>
  );
};
