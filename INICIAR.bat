@echo off
rem SISMO - inicia o painel, a coleta do Bluesky em tempo real e a agenda de tarefas.
rem Usa o Python embutido (pasta "python") se existir; senao, o .venv do projeto.
setlocal
cd /d "%~dp0"
title SISMO - servidor

if exist "%~dp0python\python.exe" (
  set "PY=%~dp0python\python.exe"
) else if exist "%~dp0.venv\Scripts\python.exe" (
  set "PY=%~dp0.venv\Scripts\python.exe"
) else (
  echo Python nao encontrado. Esta pasta precisa ter "python\python.exe" ou ".venv".
  echo Veja docs\instalacao.md.
  pause
  exit /b 1
)

rem Modelos e dados de linguagem que vem junto com o projeto (funciona sem internet).
set "HF_HOME=%~dp0modelos\huggingface"
set "NLTK_DATA=%~dp0modelos\nltk_data"
if exist "%~dp0modelos\huggingface\hub" (
  set "HF_HUB_OFFLINE=1"
  set "TRANSFORMERS_OFFLINE=1"
)
set "PYTHONNOUSERSITE=1"
set "PYTHONUTF8=1"
set "PYTHONIOENCODING=utf-8"

rem Se o SISMO ja estiver rodando (porta 8000 ocupada), so abre o painel:
rem abrir de novo duplicaria a coleta e o servidor falharia com "porta em uso".
netstat -ano | findstr /r /c:":8000  *0\.0\.0\.0:0 " >nul
if not errorlevel 1 (
  echo O SISMO ja esta rodando. Abrindo o painel no navegador...
  start http://127.0.0.1:8000/
  ping -n 4 127.0.0.1 >nul
  exit /b 0
)

rem Banco: tenta o da nuvem (DATABASE_URL do .env). Sem conexao, usa a copia local
rem db.sqlite3 para a apresentacao nao parar; o arquivo .banco_local avisa todos os
rem processos (servidor, coleta e DEMONSTRACAO.bat) para usarem o mesmo banco.
if exist ".banco_local" del ".banco_local"
echo Conectando ao banco de dados...
"%PY%" manage.py migrate --noinput
if errorlevel 1 (
  echo.
  echo ================================================================
  echo  Sem conexao com o banco na nuvem - Supabase.
  echo  Verifique a internet. Abrindo com o BANCO LOCAL - copia offline.
  echo ================================================================
  echo.
  echo local> ".banco_local"
  "%PY%" manage.py migrate --noinput
  if errorlevel 1 (
    echo Falha ao preparar o banco local. Veja a mensagem acima.
    pause
    exit /b 1
  )
)

if /i "%~1"=="--sem-coleta" goto servidor
start "SISMO - Bluesky ao vivo" "%PY%" manage.py run_jetstream
start "SISMO - agenda (coleta, analise, crises)" "%PY%" manage.py agenda_local

:servidor
start "" cmd /c "timeout /t 5 /nobreak >nul & start http://127.0.0.1:8000/"
echo.
echo SISMO rodando em http://127.0.0.1:8000/
echo Para parar: feche esta janela e as janelas "SISMO - ...".
echo.
"%PY%" manage.py runserver 127.0.0.1:8000 --noreload
pause
