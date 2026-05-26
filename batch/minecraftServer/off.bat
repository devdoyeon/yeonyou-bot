@echo off
:: 25565 포트를 사용하는 프로세스를 찾아 강제 종료
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :25565 ^| findstr LISTENING') do (
    taskkill /f /pid %%a
)