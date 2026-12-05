@echo off
title SIPMA AI Assistant - Node.js Server
cd /d "%~dp0"
echo ===================================================
echo   Memulai SIPMA AI Assistant Node.js Server...
echo ===================================================

where node >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    node server.js
) else (
    echo Menggunakan runtime Node.js lokal...
    "C:\Users\Run Virakchhay\AppData\Local\ms-playwright-go\1.50.1\node.exe" server.js
)
pause
