@echo off
chcp 65001 >nul
title TNUS Remote Agent — Client (May tram)
cd /d "%~dp0"
echo ==================================================================
echo   TNUS REMOTE AGENT — KET NOI MAY TRAM VAO HE THONG QUAN LY
echo ==================================================================
set /p SERVER_URL="Nhap dia chi Relay Server (mac dinh ws://127.0.0.1:3090): "
if "%SERVER_URL%"=="" set SERVER_URL=ws://127.0.0.1:3090
set /p LAB_ID="Nhap phong may (VD: PM1, PM2, PM3, PM4, VP-KHOA): "
if "%LAB_ID%"=="" set LAB_ID=PM1
set /p AGENT_ID="Nhap ma may (bo trong de dung ten may tinh %COMPUTERNAME%): "
if "%AGENT_ID%"=="" set AGENT_ID=%COMPUTERNAME%

node remote-agent/tnus-remote-agent.js --server "%SERVER_URL%" --lab "%LAB_ID%" --id "%AGENT_ID%"
pause
