@echo off
chcp 65001 >nul
title GO CAI DAT TNUS REMOTE AGENT
echo Dang dung va go cai dat TNUS Remote Agent...
schtasks /Delete /TN "TNUS_Remote_Agent" /F >nul 2>nul
del /F /Q "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\TNUS_Remote_Agent.vbs" >nul 2>nul
wmic process where "name='node.exe' and CommandLine like '%%tnus-remote-agent.js%%'" call terminate >nul 2>nul
rmdir /S /Q "C:\ProgramData\TNUS-Remote-Agent" >nul 2>nul
echo ✅ Da go cai dat hoan toan TNUS Remote Agent khoi may tinh nay.
pause
