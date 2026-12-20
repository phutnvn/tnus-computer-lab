@echo off
chcp 65001 >nul
title TNUS Remote Computer Control — Relay Server (Port 3090)
cd /d "%~dp0"
echo ==================================================================
echo   KHOI CHAY MAY CHU DIEU KHIEN MAY TINH TU XA (TNUS REMOTE RELAY)
echo   Khoa Toan - Tin • Truong Dai hoc Khoa hoc (TNUS)
echo ==================================================================
node remote-agent/remote-relay-server.js
pause
