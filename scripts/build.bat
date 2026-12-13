@echo off
setlocal
node "%~dp0..\build.mjs" %*
exit /b %errorlevel%
