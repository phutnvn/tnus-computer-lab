@echo off
chcp 65001 >nul
echo ============================================================
echo   BOT TELEGRAM PHONG MAY TINH TNUS (@tnus_lab_schedule_bot)
echo   Khoa Toan - Tin • Truong Dai hoc Khoa hoc (TNUS)
echo ============================================================
cd /d "%~dp0"
node scripts/telegram_bot_daemon.js
pause
