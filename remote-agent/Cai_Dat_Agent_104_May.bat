@echo off
chcp 65001 >nul
title CAI DAT TNUS REMOTE AGENT CHO PHONG MAY (104 MAY)
echo ==================================================================
echo   CAI DAT TU DONG TNUS REMOTE AGENT v2.5 (CHAY NEN KHI KHOI DONG)
echo   Khoa Toan - Tin • Truong Dai hoc Khoa hoc (TNUS)
echo ==================================================================

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [LOI] May tinh chua cai Node.js. Vui long cai Node.js LTS (https://nodejs.org) truoc!
  pause
  exit /b 1
)

set "INSTALL_DIR=C:\ProgramData\TNUS-Remote-Agent"
if not exist "%INSTALL_DIR%" mkdir "%INSTALL_DIR%"

copy /Y "%~dp0tnus-remote-agent.js" "%INSTALL_DIR%\tnus-remote-agent.js" >nul
copy /Y "%~dp0agent-config.json" "%INSTALL_DIR%\agent-config.json" >nul

:: Tao launcher VBS chay ngam hoan toan (khong hien cua so den CMD voi sinh vien)
(
  echo Set WshShell = CreateObject("WScript.Shell"^)
  echo WshShell.Run "node ""C:\ProgramData\TNUS-Remote-Agent\tnus-remote-agent.js""", 0, False
) > "%INSTALL_DIR%\run_agent_hidden.vbs"

:: Dang ky Scheduled Task tu dong chay moi khi mo may / dang nhap Windows
schtasks /Create /TN "TNUS_Remote_Agent" /TR "wscript.exe \"C:\ProgramData\TNUS-Remote-Agent\run_agent_hidden.vbs\"" /SC ONLOGON /RL HIGHEST /F >nul 2>nul
if %errorlevel% neq 0 (
  :: Fallback neu khong chay quyen Administrator: dat vao thu muc Startup cua nguoi dung
  copy /Y "%INSTALL_DIR%\run_agent_hidden.vbs" "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\TNUS_Remote_Agent.vbs" >nul
  echo [OK] Da cai dat tu khoi dong qua Startup cua Windows!
) else (
  echo [OK] Da dang ky Windows Scheduled Task "TNUS_Remote_Agent"!
)

:: Khoi chay ngam ngay lap tuc
wscript.exe "%INSTALL_DIR%\run_agent_hidden.vbs"
echo.
echo ✅ CAI DAT HOAN TAT! May tinh %COMPUTERNAME% dang tu dong ket noi ve may chu quan tri.
echo    Thu muc cai dat: %INSTALL_DIR%
echo ==================================================================
timeout /t 4 >nul
