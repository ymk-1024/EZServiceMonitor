@echo off
setlocal
pushd "%~dp0" || exit /b 1
"%~dp0runtime\node.exe" "%~dp0server.mjs"
set "ezExitCode=%errorlevel%"
popd
exit /b %ezExitCode%
