@echo off
title SIPMA AI Assistant Server
echo ===================================================
echo   Starting SIPMA AI Assistant Engine...
echo ===================================================
cd /d "%~dp0"

where node >nul 2>&1
if %errorlevel% equ 0 (
    node server.js
) else (
    if exist "C:\Users\Run Virakchhay\AppData\Local\ms-playwright-go\1.50.1\node.exe" (
        "C:\Users\Run Virakchhay\AppData\Local\ms-playwright-go\1.50.1\node.exe" server.js
    ) else (
        echo [ERROR] Node.js not found. Please install Node.js from https://nodejs.org
        pause
    )
)
pause
