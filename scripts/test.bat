@echo off
setlocal
if not defined DSH_NODE_EXECUTABLE exit /b 2
if not defined DSH_INSTALL_DIR exit /b 2
call "%~dp0build.bat" --check
if errorlevel 1 exit /b 1
set ELECTRON_RUN_AS_NODE=1
for %%F in (host-resolution auth transport store) do (
  start "" /wait /b "%DSH_NODE_EXECUTABLE%" "%~dp0..\tests\%%F.mjs"
  if errorlevel 1 exit /b 1
)
exit /b 0
