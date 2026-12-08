# SISMO - monta o pacote portátil para Windows (64 bits), pronto para o INICIAR.bat.
#
# O pacote leva tudo: código, .env, banco (cópia consistente do db.sqlite3),
# modelos de linguagem (pysentimiento + NLTK) e um Python embutido com todas as
# bibliotecas do .venv. Quem recebe só extrai o .zip e dá dois cliques no INICIAR.bat.
#
# Uso (na raiz do projeto, com o .venv pronto e a análise já executada uma vez):
#   powershell -ExecutionPolicy Bypass -File scripts\empacotar_windows.ps1
# Saída: dist\sismo-windows.zip
param(
  [string]$Saida = "dist",
  [switch]$SemZip
)
$ErrorActionPreference = "Stop"
$raiz = Split-Path -Parent $PSScriptRoot
Set-Location $raiz

$venvPy = Join-Path $raiz ".venv\Scripts\python.exe"
if (-not (Test-Path $venvPy)) { throw "Crie o .venv antes (veja docs\instalacao.md)." }
$versao = (& $venvPy -c "import platform; print(platform.python_version())").Trim()
$curta = ($versao -split '\.')[0..1] -join ''          # 3.13.12 -> 313
$dist = Join-Path $raiz $Saida
$pacote = Join-Path $dist "sismo"
$cache = Join-Path $dist "cache"
New-Item -ItemType Directory -Force $dist, $cache | Out-Null
if (Test-Path $pacote) { Remove-Item -Recurse -Force $pacote }
New-Item -ItemType Directory -Force $pacote | Out-Null

Write-Host "1/6 Código (arquivos do git + .env)"
$arquivos = git ls-files
foreach ($a in $arquivos) {
  $destino = Join-Path $pacote $a
  New-Item -ItemType Directory -Force (Split-Path -Parent $destino) | Out-Null
  Copy-Item -LiteralPath (Join-Path $raiz $a) -Destination $destino
}
if (Test-Path ".env") { Copy-Item ".env" (Join-Path $pacote ".env") -Force }

Write-Host "2/6 Python $versao embutido"
$zipPy = Join-Path $cache "python-$versao-embed-amd64.zip"
if (-not (Test-Path $zipPy)) {
  Invoke-WebRequest -UseBasicParsing "https://www.python.org/ftp/python/$versao/python-$versao-embed-amd64.zip" -OutFile $zipPy
}
$pyDir = Join-Path $pacote "python"
Expand-Archive -Path $zipPy -DestinationPath $pyDir -Force
# ._pth: inclui as bibliotecas, a pasta do projeto (..) e ativa o "import site" (.pth dos pacotes).
Set-Content -Encoding ascii -Path (Join-Path $pyDir "python$curta._pth") -Value @("python$curta.zip", ".", "Lib\site-packages", "..", "import site")

Write-Host "3/6 Bibliotecas do .venv (pode levar alguns minutos)"
$sp = Join-Path $pyDir "Lib\site-packages"
robocopy (Join-Path $raiz ".venv\Lib\site-packages") $sp /E /NFL /NDL /NJH /NJS /NP /XD __pycache__ | Out-Null
if ($LASTEXITCODE -ge 8) { throw "Falha ao copiar as bibliotecas (robocopy $LASTEXITCODE)." }

Write-Host "4/6 Modelos de linguagem"
$hf = Join-Path $env:USERPROFILE ".cache\huggingface\hub"
if ($env:HF_HOME) { $hf = Join-Path $env:HF_HOME "hub" }
if (Test-Path $hf) {
  robocopy $hf (Join-Path $pacote "modelos\huggingface\hub") /E /NFL /NDL /NJH /NJS /NP | Out-Null
} else { Write-Warning "Modelo do pysentimiento não encontrado: rode uma análise antes de empacotar." }
$nltk = @($env:NLTK_DATA, (Join-Path $env:APPDATA "nltk_data"), (Join-Path $env:USERPROFILE "nltk_data")) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if ($nltk) { robocopy $nltk (Join-Path $pacote "modelos\nltk_data") /E /NFL /NDL /NJH /NJS /NP | Out-Null }
else { Write-Warning "Dados do NLTK não encontrados (serão baixados no primeiro uso)." }

Write-Host "5/6 Banco de dados (cópia consistente)"
if (Test-Path "db.sqlite3") {
  $alvo = (Join-Path $pacote "db.sqlite3") -replace '\\', '/'
  & $venvPy -c "import sqlite3; o=sqlite3.connect('db.sqlite3', timeout=60); d=sqlite3.connect('$alvo'); o.backup(d); d.execute('PRAGMA journal_mode=DELETE'); d.close(); o.close()"
  if ($LASTEXITCODE -ne 0) { throw "Falha ao copiar o banco." }
}

Write-Host "6/6 Teste rápido do pacote"
& (Join-Path $pyDir "python.exe") (Join-Path $pacote "manage.py") check
if ($LASTEXITCODE -ne 0) { throw "O pacote não passou no 'manage.py check'." }

if (-not $SemZip) {
  $zip = Join-Path $dist "sismo-windows.zip"
  if (Test-Path $zip) { Remove-Item $zip }
  Write-Host "Compactando em $zip"
  Push-Location $dist
  & "$env:SystemRoot\System32\tar.exe" -a -c -f "sismo-windows.zip" "sismo"
  Pop-Location
  if ($LASTEXITCODE -ne 0) { throw "Falha ao compactar." }
  $mb = [math]::Round((Get-Item $zip).Length / 1MB)
  Write-Host "Pronto: $zip ($mb MB)"
}
