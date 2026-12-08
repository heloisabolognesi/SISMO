@echo off
rem SISMO - modo demonstracao: simula uma crise ao vivo numa marca real
rem (e, se quiser, cria marcas ficticias com 30 dias de historico).
setlocal
cd /d "%~dp0"
title SISMO - demonstracao

if exist "%~dp0python\python.exe" (
  set "PY=%~dp0python\python.exe"
) else if exist "%~dp0.venv\Scripts\python.exe" (
  set "PY=%~dp0.venv\Scripts\python.exe"
) else (
  echo Python nao encontrado. Veja docs\instalacao.md.
  pause
  exit /b 1
)
set "HF_HOME=%~dp0modelos\huggingface"
set "NLTK_DATA=%~dp0modelos\nltk_data"
if exist "%~dp0modelos\huggingface\hub" (
  set "HF_HUB_OFFLINE=1"
  set "TRANSFORMERS_OFFLINE=1"
)
set "PYTHONNOUSERSITE=1"
set "PYTHONUTF8=1"
set "PYTHONIOENCODING=utf-8"

"%PY%" manage.py migrate --noinput || (pause & exit /b 1)

echo.
echo  1 - Simular uma crise ao vivo numa marca real (deixe o INICIAR.bat aberto e o painel na tela)
echo  2 - Remover os dados da simulacao (rode depois da apresentacao)
echo  3 - Criar marcas FICTICIAS com 30 dias de historico (mistura dados falsos no painel)
echo  4 - Remover as marcas ficticias
echo.
set /p OP="Escolha (1-4): "

if "%OP%"=="1" (
  set /p MARCA="Marca (ifood, nubank ou correios) [ifood]: "
  set /p REDE="Rede da crise (bluesky, youtube ou ambas) [youtube]: "
  if not defined MARCA set "MARCA=ifood"
  if not defined REDE set "REDE=youtube"
  call "%PY%" manage.py simular --estacao %%MARCA%% --abalo-em 60s --fonte %%REDE%%
  echo.
  echo Depois da apresentacao, rode este arquivo de novo e escolha a opcao 2.
)
if "%OP%"=="2" "%PY%" manage.py simular --limpar
if "%OP%"=="3" "%PY%" manage.py popular_demo
if "%OP%"=="4" "%PY%" manage.py popular_demo --limpar
pause
