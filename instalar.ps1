# instalar.ps1 (v0.110.0) - instala o gemini-code no Windows 10 ou 11 com uma linha, no PowerShell comum (sem administrador):
#   irm https://raw.githubusercontent.com/nejo27275-maker/Gemini-Code/main/instalar.ps1 | iex
# Rodar de novo atualiza, sem apagar nada seu. No Termux, no Linux e no Mac: instalar.sh.
#
# O que ele faz, e so isso: baixa o gemini-code para a pasta gemini-code da sua conta (com o git) e deixa o comando
# "gemini-code" pronto. Sem o Git ou sem o Node 22, pergunta e instala pelo winget, a loja de programas da Microsoft.
# Este arquivo so usa letras sem acento: o PowerShell 5 le um arquivo sem BOM como ANSI, e o texto sairia trocado.
# GEMINI_CODE_SIM=1 nao pergunta; GEMINI_CODE_PASTA e GEMINI_CODE_RAMO mudam a pasta e o ramo.
function Instalar-GeminiCode {
  $ErrorActionPreference = 'Stop'
  $repo = if ($env:GEMINI_CODE_REPO) { $env:GEMINI_CODE_REPO } else { 'https://github.com/nejo27275-maker/Gemini-Code.git' }
  $ramo = if ($env:GEMINI_CODE_RAMO) { $env:GEMINI_CODE_RAMO } else { 'main' }
  $pasta = if ($env:GEMINI_CODE_PASTA) { $env:GEMINI_CODE_PASTA } else { Join-Path $env:USERPROFILE 'gemini-code' }

  function Parar($houve, $fazer) { throw "`nNao deu para instalar: $houve`nO que fazer: $fazer" }
  function Passo($t) { Write-Host "`n== $t ==" }
  # o que acabou de ser instalado so entra no PATH de um terminal novo: aqui ele e lido de novo
  function Reler-Path { $env:Path = (@([Environment]::GetEnvironmentVariable('Path', 'Machine'), [Environment]::GetEnvironmentVariable('Path', 'User')) | Where-Object { $_ }) -join ';' }
  function Achar($nome) { $c = Get-Command $nome -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1; if ($c) { $c.Source } }
  # um programa de fora: a saida de erro dele nao vira erro do PowerShell; vale o codigo de saida
  function Rodar([string]$programa, [string[]]$argumentos) {
    $antes = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { & $programa @argumentos 2>&1 | ForEach-Object { Write-Host "$_" } } finally { $ErrorActionPreference = $antes }
    return $LASTEXITCODE -eq 0
  }
  function Node-Serve($node) {
    if (-not $node) { return $false }
    try { $v = & $node -p 'process.versions.node.split(String.fromCharCode(46))[0]' 2>$null; return ([int]$v -ge 22) } catch { return $false }
  }
  function Pelo-Winget($id, $nome, $site) {
    if (-not (Achar 'winget.exe')) { Parar "falta o $nome, e este Windows nao tem o winget." "baixe o $nome em $site, instale, abra um PowerShell novo e rode a linha de novo." }
    if ($env:GEMINI_CODE_SIM -ne '1') {
      $r = Read-Host "Falta o $nome. Instalo agora pelo winget, a loja da Microsoft? (s/n)"
      if ($r -notmatch '^[sSyY]') { Parar "sem o $nome ele nao funciona." "baixe em $site, abra um PowerShell novo e rode a linha de novo." }
    }
    Passo "Instalando o $nome"
    $foi = Rodar 'winget.exe' @('install', '--id', $id, '-e', '--source', 'winget', '--silent', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity')
    Reler-Path
    if (-not $foi) { Write-Host "(o winget avisou um problema com o $nome; confiro se ele ficou pronto)" }
  }

  if (-not (Achar 'git.exe')) { Pelo-Winget 'Git.Git' 'Git' 'https://git-scm.com' }
  $git = Achar 'git.exe'
  if (-not $git) { Parar 'o Git nao ficou pronto.' 'abra um PowerShell novo e rode a linha de novo.' }
  if (-not (Node-Serve (Achar 'node.exe'))) { Pelo-Winget 'OpenJS.NodeJS.LTS' 'Node.js (22 ou mais novo)' 'https://nodejs.org' }
  $node = Achar 'node.exe'
  if (-not (Node-Serve $node)) { Parar 'o Node 22 (ou mais novo) nao ficou pronto.' 'se houver um Node antigo, tire-o em Configuracoes > Aplicativos; abra um PowerShell novo e rode a linha de novo.' }
  Write-Host "Node: $(& $node -v) ($node)"

  if (Test-Path (Join-Path $pasta '.git')) {
    Passo "O gemini-code ja esta em ${pasta}: trazendo a versao nova"
    if (-not (Rodar $node @((Join-Path $pasta 'bin\gemini-code.js'), 'atualizar', '--ramo', $ramo))) { Write-Host 'Aviso: fico com a versao que ja esta aqui. Depois: gemini-code atualizar' }
  } else {
    if ((Test-Path $pasta) -and (Get-ChildItem -Force $pasta | Select-Object -First 1)) { Parar "a pasta $pasta ja existe e nao e do gemini-code (nao mexi nela)." 'mude o nome dela e rode a linha de novo.' }
    Passo "Baixando o gemini-code para $pasta"
    # baixa ao lado e so depois troca o nome: uma queda no meio nao deixa uma pasta pela metade
    $nova = "$pasta.baixando.$PID"
    if (-not (Rodar $git @('clone', '--quiet', '--depth', '1', '-b', $ramo, $repo, $nova))) {
      if (Test-Path $nova) { Remove-Item -Recurse -Force -LiteralPath $nova }
      Parar 'o download do GitHub falhou.' 'confira a internet e rode a linha de novo.'
    }
    if (Test-Path $pasta) { Remove-Item -LiteralPath $pasta }
    Move-Item -LiteralPath $nova -Destination $pasta
  }

  Passo 'Instalando o que ele usa'
  $npm = Join-Path (Split-Path $node) 'npm.cmd'
  if (-not (Test-Path $npm)) { $npm = Achar 'npm.cmd' }
  Push-Location $pasta
  try { $foi = $npm -and (Rodar $npm @('install', '--omit=dev', '--no-audit', '--no-fund', '--no-update-notifier', '--loglevel=error')) } finally { Pop-Location }
  if (-not $foi) { Write-Host 'Aviso: o npm install falhou. So a conexao do celular com o PC (cowork) precisa dele; tudo o mais funciona.' }

  # o comando: um .cmd numa pasta so dele, no PATH da sua conta (nao no do computador)
  $bin = Join-Path $env:LOCALAPPDATA 'gemini-code\bin'
  New-Item -ItemType Directory -Force $bin | Out-Null
  $cmd = Join-Path $bin 'gemini-code.cmd'
  # o nome da sua conta pode ter acento: o .cmd usa as variaveis do Windows quando da, e a tabela UTF-8 no resto
  $alvo = (Join-Path $pasta 'bin\gemini-code.js') -replace [regex]::Escape($env:USERPROFILE), '%USERPROFILE%'
  $linhas = @('@echo off', "node `"$alvo`" %*")
  [IO.File]::WriteAllText($cmd, ($linhas -join "`r`n") + "`r`n", (New-Object Text.UTF8Encoding $false))
  $doUsuario = [Environment]::GetEnvironmentVariable('Path', 'User')
  if (-not (("$doUsuario" -split ';') -contains $bin)) { [Environment]::SetEnvironmentVariable('Path', (@($doUsuario, $bin) | Where-Object { $_ }) -join ';', 'User') }
  if (-not (($env:Path -split ';') -contains $bin)) { $env:Path = "$env:Path;$bin" }

  $versao = & $cmd --version 2>&1
  if ($LASTEXITCODE -ne 0) { Parar "ele instalou, mas nao abriu: $versao" 'rode a linha de novo; se repetir, mande essa mensagem em https://github.com/nejo27275-maker/Gemini-Code/issues' }
  Write-Host "`nPronto: $versao"
  Write-Host '  gemini-code site --abrir     abre no navegador; na primeira vez ele pede a chave do Gemini (gratis)'
  Write-Host '  gemini-code app atalho       poe um icone no menu Iniciar'
  Write-Host '  gemini-code atualizar        traz a versao nova'
}
# o erro ja diz o que houve e o que fazer: sai so ele, sem o rastro do PowerShell, e a janela nao fecha
try { Instalar-GeminiCode } catch { Write-Host "$($_.Exception.Message)" -ForegroundColor Red; $global:LASTEXITCODE = 1; if ($env:GEMINI_CODE_CI) { exit 1 } } finally { Remove-Item Function:\Instalar-GeminiCode -ErrorAction SilentlyContinue }
