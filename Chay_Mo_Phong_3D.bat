@echo off
chcp 65001 >nul
echo ============================================================
echo   MO PHONG PHONG MAY 3D - KHOA TOAN - TIN (TNUS)
echo   React + TypeScript + Vite + React Three Fiber 3D
echo ============================================================
cd /d "%~dp0app-3d"
if not exist "node_modules" (
  echo Dang cai dat thu vien...
  call npm install
)
echo Dang khoi dong may chu phat trien tai http://localhost:5173 ...
start "" "http://localhost:5173"
call npm run dev
