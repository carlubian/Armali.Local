@echo off
setlocal

set "SCRIPT_DIR=%~dp0"
set "IS_DOUBLE_CLICK=0"
echo %CMDCMDLINE% | find /i "/c" >nul && set "IS_DOUBLE_CLICK=1"

if "%~1"=="" if "%IS_DOUBLE_CLICK%"=="1" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT_DIR%build-antea.ps1" -OpenFolder
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%SCRIPT_DIR%build-antea.ps1" %*
)

set "EXIT_CODE=%ERRORLEVEL%"

if "%IS_DOUBLE_CLICK%"=="1" (
  echo.
  if not "%EXIT_CODE%"=="0" (
    echo La generacion del ejecutable ha fallado con codigo %EXIT_CODE%.
  )
  pause
)

exit /b %EXIT_CODE%
