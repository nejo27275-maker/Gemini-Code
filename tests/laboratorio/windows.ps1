# Laboratório temporário (sai no próximo commit): por que a lista de botões veio vazia no Windows, e o que há de som e voz.
param([string]$Saida)
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
function Dizer($t) { [Console]::Out.WriteLine("LAB $t") }
Dizer "PowerShell $($PSVersionTable.PSVersion) apartamento $([Threading.Thread]::CurrentThread.GetApartmentState()) .NET $([Environment]::Version)"
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, WindowsBase
$A = [Windows.Automation.AutomationElement]
Add-Type -Namespace Lab -Name Jan -MemberDefinition '[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);'
$h = [Lab.Jan]::FindWindow([NullString]::Value, 'Cadastro do teste')
Dizer "janela $h"
$j = $A::FromHandle($h)
Dizer "raiz: $($j.Current.Name) / $($j.Current.ClassName) / $($j.Current.FrameworkId) / $($j.Current.ControlType.ProgrammaticName)"
function Contar($nome, $f) { try { $r = & $f; Dizer "$nome -> $r" } catch { Dizer "$nome -> ERRO $($_.Exception.GetBaseException().Message)" } }
Contar 'FindAll Descendants True' { $j.FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition).Count }
Contar 'FindAll Children True' { $j.FindAll('Children', [Windows.Automation.Condition]::TrueCondition).Count }
Contar 'FindAll Descendants ControlView' { $j.FindAll('Descendants', [Windows.Automation.Automation]::ControlViewCondition).Count }
Contar 'TreeWalker cru' { $w = [Windows.Automation.TreeWalker]::RawViewWalker; $n = 0; $k = $w.GetFirstChild($j); while ($k) { $n++; $k = $w.GetNextSibling($k) }; $n }
Contar 'montagens' { ([AppDomain]::CurrentDomain.GetAssemblies() | Where-Object { $_.FullName -like 'UIAutomation*' } | ForEach-Object { $_.FullName }) -join ' | ' }
Contar 'registrar os do cliente' { [Windows.Automation.ClientSettings]::RegisterClientSideProviderAssembly((New-Object Reflection.AssemblyName 'UIAutomationClientsideProviders, Version=4.0.0.0, Culture=neutral, PublicKeyToken=31bf3856ad364e35')); 'ok' }
Contar 'depois: FindAll Descendants True' { $A::FromHandle($h).FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition).Count }
$cs = @'
using System; using System.Text; using System.Windows.Automation;
public static class LabUia {
  public static string Ver(IntPtr h) {
    var s = new StringBuilder();
    var j = AutomationElement.FromHandle(h);
    foreach (AutomationElement e in j.FindAll(TreeScope.Descendants, Condition.TrueCondition)) {
      var c = e.Current; s.Append(c.ControlType.ProgrammaticName + " [" + c.Name + "] fora=" + c.IsOffscreen + " senha=" + c.IsPassword + " " + c.BoundingRectangle + "; ");
    }
    return s.ToString();
  }
}
'@
Contar 'em C#' { Add-Type -TypeDefinition $cs -ReferencedAssemblies UIAutomationClient, UIAutomationTypes, WindowsBase; [LabUia]::Ver($h) }
Contar 'em C#, MTA' { $x = [PowerShell]::Create(); $rs = [RunspaceFactory]::CreateRunspace(); $rs.ApartmentState = 'MTA'; $rs.Open(); $x.Runspace = $rs; [void]$x.AddScript('param($h) [LabUia]::Ver($h)').AddArgument($h); $x.Invoke(); $x.Streams.Error | ForEach-Object { $_.Exception.GetBaseException().Message } }
# o COM nativo (UIAutomationCore), sem o cliente do .NET
$com = @'
using System; using System.Runtime.InteropServices; using System.Text;
[ComImport, Guid("ff48dba4-60ef-4201-aa87-54103eef594e")] class LabCUIA { }
[ComImport, Guid("30cbe57d-d9d0-452a-ab13-7ac5ac4825ee"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface LabIUIA {
  void a1(); void a2(); LabEl Raiz(); LabEl DaJanela(IntPtr h); void a5(); void a6(); void a7(); void a8(); void a9(); void a10(); void a11();
  void a12(); void a13(); void a14(); void a15(); void a16(); void a17();
  [return: MarshalAs(UnmanagedType.IUnknown)] object Pedido(); [return: MarshalAs(UnmanagedType.IUnknown)] object Todos();
}
[ComImport, Guid("d22108aa-8ac5-49a5-837b-37bbb3d7591e"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface LabEl {
  void Foco(); void a2(); void a3(); LabEls Achar(int onde, [MarshalAs(UnmanagedType.IUnknown)] object c); void a5(); void a6(); void a7(); [return: MarshalAs(UnmanagedType.Struct)] object Valor(int p);
}
[ComImport, Guid("14314595-b4bc-4055-95f2-58f2e42c9855"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface LabEls { int Quantos(); LabEl Um(int i); }
public static class LabCom {
  public static string Ver(IntPtr h) {
    var u = (LabIUIA)(new LabCUIA()); var j = u.DaJanela(h); var l = j.Achar(4, u.Todos()); var s = new StringBuilder(l.Quantos() + ": ");
    for (int i = 0; i < l.Quantos(); i++) { var e = l.Um(i); s.Append(e.Valor(30003) + " [" + e.Valor(30005) + "] senha=" + e.Valor(30019) + " fora=" + e.Valor(30022) + " valor=" + e.Valor(30045) + "; "); }
    return s.ToString();
  }
}
'@
Contar 'COM nativo' { Add-Type -TypeDefinition $com; [LabCom]::Ver($h) }
# som, microfone, câmera e vozes
Contar 'som' { (Get-CimInstance Win32_SoundDevice | ForEach-Object { $_.Name }) -join ' | ' }
Contar 'câmeras' { (Get-PnpDevice -Class Camera, Image -ErrorAction SilentlyContinue | ForEach-Object { $_.FriendlyName }) -join ' | ' }
Contar 'vozes' { Add-Type -AssemblyName System.Speech; $s = New-Object Speech.Synthesis.SpeechSynthesizer; ($s.GetInstalledVoices() | ForEach-Object { $_.VoiceInfo.Name + ' ' + $_.VoiceInfo.Culture.Name }) -join ' | ' }
Contar 'vozes novas' { $null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType=WindowsRuntime]; ([Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | ForEach-Object { $_.DisplayName + ' ' + $_.Language }) -join ' | ' }
Contar 'falar no alto-falante' { $s = New-Object Speech.Synthesis.SpeechSynthesizer; $s.Speak('teste'); 'falou' }
Contar 'falar num arquivo' { $s = New-Object Speech.Synthesis.SpeechSynthesizer; $f = Join-Path $env:TEMP 'lab.wav'; $s.SetOutputToWaveFile($f); $s.Speak('teste'); $s.Dispose(); (Get-Item $f).Length }
Add-Type -Namespace Lab -Name Mic -MemberDefinition '[DllImport("winmm.dll")] public static extern int waveInGetNumDevs(); [DllImport("winmm.dll")] public static extern int waveOutGetNumDevs();'
Contar 'waveIn/waveOut' { "$([Lab.Mic]::waveInGetNumDevs()) / $([Lab.Mic]::waveOutGetNumDevs())" }
Dizer 'fim'
