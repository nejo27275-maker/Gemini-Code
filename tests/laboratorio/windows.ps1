# Laboratório temporário (sai no próximo commit): um cabo de som virtual, para o microfone ouvir o que o computador fala.
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
function Dizer($t) { [Console]::Out.WriteLine("LAB $t") }
function Contar($nome, $f) { $r0 = [Diagnostics.Stopwatch]::StartNew(); try { $r = & $f; Dizer "$nome ($($r0.ElapsedMilliseconds) ms) -> $r" } catch { Dizer "$nome ($($r0.ElapsedMilliseconds) ms) -> ERRO $($_.Exception.GetBaseException().Message)" } }
$d = Join-Path $env:RUNNER_TEMP 'cabo'; New-Item -ItemType Directory -Force $d | Out-Null
Contar 'baixar o VB-Cable' { Invoke-WebRequest 'https://download.vb-audio.com/Download_CABLE/VBCABLE_Driver_Pack45.zip' -OutFile "$d\c.zip" -UseBasicParsing; (Get-FileHash "$d\c.zip").Hash + ' ' + (Get-Item "$d\c.zip").Length }
Contar 'abrir' { Expand-Archive "$d\c.zip" "$d\c" -Force; (Get-ChildItem "$d\c" | ForEach-Object { $_.Name }) -join ' ' }
Contar 'assinatura' { $s = Get-AuthenticodeSignature (Get-ChildItem "$d\c" -Filter '*.cat' | Select-Object -First 1).FullName; $x = New-Object Security.Cryptography.X509Certificates.X509Store 'TrustedPublisher', 'LocalMachine'; $x.Open('ReadWrite'); $x.Add($s.SignerCertificate); $x.Close(); "$($s.Status) $($s.SignerCertificate.Subject)" }
Contar 'serviço de som' { Set-Service Audiosrv -StartupType Automatic; Start-Service Audiosrv; (Get-Service Audiosrv).Status }
Contar 'instalar' { $p = Start-Process "$d\c\VBCABLE_Setup_x64.exe" -ArgumentList '-i', '-h' -PassThru; if (-not $p.WaitForExit(60000)) { $p.Kill(); 'não terminou em 60 s' } else { "código $($p.ExitCode)" } }
Start-Sleep 5
Contar 'som' { (Get-CimInstance Win32_SoundDevice | ForEach-Object { $_.Name + ' ' + $_.Status }) -join ' | ' }
Contar 'aparelhos' { (Get-PnpDevice -Class AudioEndpoint -ErrorAction SilentlyContinue | ForEach-Object { $_.FriendlyName + ' ' + $_.Status }) -join ' | ' }
Add-Type -Namespace Lab -Name Mic -MemberDefinition '[DllImport("winmm.dll")] public static extern int waveInGetNumDevs(); [DllImport("winmm.dll")] public static extern int waveOutGetNumDevs();'
Contar 'waveIn/waveOut' { "$([Lab.Mic]::waveInGetNumDevs()) / $([Lab.Mic]::waveOutGetNumDevs())" }
Contar 'falar no alto-falante' { Add-Type -AssemblyName System.Speech; $s = New-Object Speech.Synthesis.SpeechSynthesizer; $s.Speak('teste'); 'falou' }
Dizer 'fim'
