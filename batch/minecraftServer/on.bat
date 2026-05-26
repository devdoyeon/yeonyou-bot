@echo off
if "%MINECRAFT_SERVER_PATH%"=="" (
    echo [ERROR] MINECRAFT_SERVER_PATH 환경 변수가 설정되지 않았습니다.
    echo .env 파일의 MINECRAFT_SERVER_PATH 값을 확인하세요.
    pause
    exit /b 1
)
cd /d "%MINECRAFT_SERVER_PATH%"
echo 마인크래프트 서버를 실행합니다...
call run.bat
pause
