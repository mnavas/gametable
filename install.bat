@echo off
rem Installs GameTable on Windows. Double-click this file.
rem It needs Docker Desktop, and tells you where to get it if it is missing.
cd /d "%~dp0"
call gametable.bat install
echo.
if not defined CI pause
