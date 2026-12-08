@echo off
cd /d "%~dp0"
echo Installing VYBE dependencies...
npm install
if errorlevel 1 exit /b 1
echo Running syntax checks...
npm run check
if errorlevel 1 exit /b 1
echo Setup complete. Run start.cmd to launch VYBE.
