@echo off
cd /d "%~dp0"
set PYTHONUTF8=1

echo ═══════════════════════════════════════════
echo    LifeOS — Auto-Apply Changes
echo ═══════════════════════════════════════════

echo [1/3] Dry-run — preview changes...
python apply_changes.py --dry-run
if errorlevel 1 goto :dry_failed
echo.

echo Press ENTER to apply for real, or Ctrl+C to cancel.
pause >nul

echo.
echo [2/3] Applying changes + pushing to GitHub...
python apply_changes.py --push
if errorlevel 1 goto :apply_failed

echo.
echo [3/3] Pushing to Google Apps Script...
call clasp.cmd push
if errorlevel 1 goto :clasp_failed

echo.
echo ═══════════════════════════════════════════
echo    DONE — Wait 20s, then reopen APK
echo ═══════════════════════════════════════════
pause
exit /b 0

:dry_failed
echo.
echo ═══════════════════════════════════════════
echo    STOPPED — dry-run found blocks that do
echo    not match. Nothing was written.
echo ═══════════════════════════════════════════
pause
exit /b 1

:apply_failed
echo.
echo ═══════════════════════════════════════════
echo    STOPPED — changes.txt did not fully apply.
echo    Apps Script was NOT pushed.
echo ═══════════════════════════════════════════
pause
exit /b 1

:clasp_failed
echo.
echo ═══════════════════════════════════════════
echo    STOPPED — clasp push failed.
echo    Check clasp login / deployment settings.
echo ═══════════════════════════════════════════
pause
exit /b 1