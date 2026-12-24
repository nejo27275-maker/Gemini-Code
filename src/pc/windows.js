// src/pc/windows.js (v0.107.0) — o lado Windows das funções do computador (som, brilho, janelas, mouse e teclado, elementos
// da tela, rádios, notificação). Só o PowerShell e o .NET que vêm com o Windows: nada para instalar.
// Cada função devolve um passo { arquivo, args, entrada? } de src/pc/sistema.js. Um texto da pessoa ou da IA nunca entra no
// script: vai pela entrada, em JSON ($d). O que entra no script são números conferidos e textos fixos daqui.
'use strict';

const { ps, psAspas, PS_ENTRADA } = require('./sistema');

// na sessão que fica aberta (src/pc/powershell.js), a classe já compilada serve de novo
const csharp = (codigo) => `if (-not ('${/public static class (\w+)/.exec(codigo)[1]}' -as [type])) { Add-Type -TypeDefinition ${psAspas(codigo.replace(/\n\s*/g, '\n'))} }`;
/** Um passo que recebe `dados` como $d. */
const comDados = (script, dados) => ps(`${PS_ENTRADA}; $d=$t | ConvertFrom-Json; ${script}`, { entrada: JSON.stringify(dados) });
const inteiro = (n) => { if (!Number.isInteger(n)) throw new Error('número inválido.'); return n; };

// ---------------------------------------------------------------------------
// Tela, mouse e teclado
// ---------------------------------------------------------------------------

// As posições são sempre as do print (0,0 é o canto do primeiro monitor da esquerda, que no Windows pode ter posição
// negativa) e em pixels de verdade: sem o aviso de "nítido", num monitor com zoom de 125% o clique e o print não batiam.
const CS_TELA = `
using System; using System.Runtime.InteropServices; using System.Threading;
public static class GcTela {
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr c);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [StructLayout(LayoutKind.Sequential)] struct Mouse { public int x, y; public int dado; public uint f, t; public IntPtr e; }
  [StructLayout(LayoutKind.Sequential)] struct Tecla { public ushort vk, sc; public uint f, t; public IntPtr e; }
  [StructLayout(LayoutKind.Explicit)] struct Um { [FieldOffset(0)] public Mouse m; [FieldOffset(0)] public Tecla k; }
  [StructLayout(LayoutKind.Sequential)] struct Entrada { public uint tipo; public Um u; }
  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, Entrada[] i, int s);
  static void Mandar(Entrada i) {
    if (SendInput(1, new Entrada[] { i }, Marshal.SizeOf(typeof(Entrada))) != 1) throw new Exception("o Windows recusou (a janela da frente pode ser de administrador, ou a tela est\\u00e1 bloqueada)");
  }
  public static void Nitido() { try { if (SetProcessDpiAwarenessContext(new IntPtr(-4)) || SetThreadDpiAwarenessContext(new IntPtr(-4)) != IntPtr.Zero) return; } catch (EntryPointNotFoundException) { } SetProcessDPIAware(); }
  public static int X { get { return GetSystemMetrics(76); } }
  public static int Y { get { return GetSystemMetrics(77); } }
  public static int L { get { return GetSystemMetrics(78); } }
  public static int A { get { return GetSystemMetrics(79); } }
  public static void Ir(int x, int y) {
    if (x >= L || y >= A) throw new Exception("a posi\\u00e7\\u00e3o fica fora da tela, que tem " + L + "x" + A);
    if (!SetCursorPos(x + X, y + Y)) throw new Exception("o Windows n\\u00e3o moveu o mouse (a tela est\\u00e1 bloqueada?)");
  }
  public static void Botao(uint f, int dado) { var i = new Entrada(); i.u.m.f = f; i.u.m.dado = dado; Mandar(i); }
  static void Uma(ushort vk, ushort sc, uint f) { var i = new Entrada(); i.tipo = 1; i.u.k.vk = vk; i.u.k.sc = sc; i.u.k.f = f; Mandar(i); }
  public static void Teclas(int[] vks) {
    foreach (int v in vks) Uma((ushort)(v & 255), 0, (v & 256) != 0 ? 1u : 0u);
    Array.Reverse(vks);
    foreach (int v in vks) Uma((ushort)(v & 255), 0, (v & 256) != 0 ? 3u : 2u);
  }
  public static void Digitar(string t) {
    foreach (char c in t.Replace("\\r\\n", "\\n")) {
      if (c == '\\n' || c == '\\t') Teclas(new int[] { c == '\\t' ? 9 : 13 });
      else { Uma(0, c, 4); Uma(0, c, 6); }
      Thread.Sleep(4);
    }
  }
}`;
const TELA = `${csharp(CS_TELA)}; [GcTela]::Nitido()`;

// teclas que no teclado têm o prefixo "estendida" (setas, home, delete...): sem ele, shift+seta não seleciona
const ESTENDIDAS = new Set([0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2c, 0x2d, 0x2e, 0x5b, 0x5c, 0xb0, 0xb1, 0xb2, 0xb3]);
const comPrefixo = (vk) => inteiro(vk) + (ESTENDIDAS.has(vk) ? 256 : 0);

const print = (saida) => ps(`${TELA}; Add-Type -AssemblyName System.Drawing; $i=New-Object System.Drawing.Bitmap ([GcTela]::L),([GcTela]::A); $g=[System.Drawing.Graphics]::FromImage($i); $g.CopyFromScreen([GcTela]::X,[GcTela]::Y,0,0,$i.Size); $i.Save(${psAspas(saida)},[System.Drawing.Imaging.ImageFormat]::Png)`);

const BOTAO = { 1: [0x0002, 0x0004], 2: [0x0020, 0x0040], 3: [0x0008, 0x0010] };
const clicar = (x, y, { botao = 1, duplo = false } = {}) => {
  const [baixo, cima] = BOTAO[botao];
  const um = `[GcTela]::Botao(${baixo},0); [GcTela]::Botao(${cima},0)`;
  return ps(`${TELA}; [GcTela]::Ir(${inteiro(x)},${inteiro(y)}); Start-Sleep -Milliseconds 40; ${um}${duplo ? `; Start-Sleep -Milliseconds 60; ${um}` : ''}`);
};
const mover = (x, y) => ps(`${TELA}; [GcTela]::Ir(${inteiro(x)},${inteiro(y)})`);
const arrastar = (x, y, x2, y2) => {
  const passos = Array.from({ length: 12 }, (_, i) => `[GcTela]::Ir(${Math.round(x + ((x2 - x) * (i + 1)) / 12)},${Math.round(y + ((y2 - y) * (i + 1)) / 12)}); Start-Sleep -Milliseconds 25`);
  return ps(`${TELA}; [GcTela]::Ir(${inteiro(x)},${inteiro(y)}); Start-Sleep -Milliseconds 80; [GcTela]::Botao(2,0); Start-Sleep -Milliseconds 120; ${passos.join('; ')}; Start-Sleep -Milliseconds 120; [GcTela]::Botao(4,0)`);
};
const rolar = (horizontal, dado) => ps(`${TELA}; [GcTela]::Botao(${horizontal ? 0x1000 : 0x0800},${inteiro(dado)})`);
const teclas = (vks) => ps(`${TELA}; [GcTela]::Teclas(@(${vks.map(comPrefixo).join(',')}))`);
const digitar = (texto) => ps(`${TELA}; ${PS_ENTRADA}; [GcTela]::Digitar($t)`, { entrada: texto });
const tamanhoDaTela = () => ps(`${TELA}; "$([GcTela]::L)x$([GcTela]::A)"`);

// ---------------------------------------------------------------------------
// Janelas
// ---------------------------------------------------------------------------

const CS_JANELAS = `
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text; using System.Threading;
public static class GcJanelas {
  [StructLayout(LayoutKind.Sequential)] public struct Area { public int E, C, D, B; }
  [StructLayout(LayoutKind.Sequential)] struct Info { public int tam; public Area tudo, util; public uint f; }
  delegate bool Cada(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Cada f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Area r);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool liga);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr d, int x, int y, int l, int a, uint f);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern void keybd_event(byte k, byte s, uint f, IntPtr e);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref Info i);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int n);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out Area v, int n);
  public static string Titulo(IntPtr h) { var s = new StringBuilder(512); GetWindowText(h, s, 512); return s.ToString(); }
  public static int Dono(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return (int)p; }
  public static Area Onde(IntPtr h) { Area r; if (DwmGetWindowAttribute(h, 9, out r, 16) != 0) GetWindowRect(h, out r); return r; }
  static bool Serve(IntPtr h) {
    int v;
    if (!IsWindowVisible(h) || (GetWindowLong(h, -20) & 0x80) != 0 || Titulo(h) == "") return false;
    return DwmGetWindowAttribute(h, 14, out v, 4) != 0 || v == 0;
  }
  public static List<IntPtr> Todas() {
    var l = new List<IntPtr>();
    EnumWindows(delegate(IntPtr h, IntPtr x) { if (Serve(h)) l.Add(h); return true; }, IntPtr.Zero);
    return l;
  }
  static bool Chegou(IntPtr h) { for (int i = 0; i < 12; i++) { if (GetForegroundWindow() == h) return true; Thread.Sleep(40); } return false; }
  public static bool Frente(IntPtr h) {
    if (IsIconic(h)) ShowWindow(h, 9);
    uint p; uint eu = GetCurrentThreadId(); uint outra = GetWindowThreadProcessId(GetForegroundWindow(), out p);
    AttachThreadInput(eu, outra, true);
    BringWindowToTop(h); SetForegroundWindow(h);
    AttachThreadInput(eu, outra, false);
    if (Chegou(h)) return true;
    keybd_event(0x12, 0, 0, IntPtr.Zero); SetForegroundWindow(h); keybd_event(0x12, 0, 2, IntPtr.Zero);
    return Chegou(h);
  }
  public static void Mostrar(IntPtr h, int c) { ShowWindow(h, c); Thread.Sleep(150); }
  public static void Fechar(IntPtr h) { if (!PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero)) throw new Exception("o Windows recusou fechar essa janela (ela pode ser de administrador)"); }
  public static void Metade(IntPtr h, bool direita) {
    ShowWindow(h, 9); Thread.Sleep(150);
    var i = new Info(); i.tam = Marshal.SizeOf(typeof(Info));
    if (!GetMonitorInfo(MonitorFromWindow(h, 2), ref i)) throw new Exception("n\\u00e3o achei o monitor dessa janela");
    Area fora; Area r = Onde(h); GetWindowRect(h, out fora);
    int meio = (i.util.D - i.util.E) / 2; int x = i.util.E + (direita ? meio : 0);
    SetWindowPos(h, IntPtr.Zero, x - (r.E - fora.E), i.util.C - (r.C - fora.C), meio + (r.E - fora.E) + (fora.D - r.D), i.util.B - i.util.C + (r.C - fora.C) + (fora.B - r.B), 0x14);
  }
}`;
const JANELAS = `${TELA}; ${csharp(CS_JANELAS)}`;
const alca = (id) => `([IntPtr][long]${inteiro(id)})`;

const listarJanelas = () => ps(`${JANELAS}; $f=[GcJanelas]::GetForegroundWindow(); $n=@{}; Get-Process | ForEach-Object { $n[$_.Id]=$_.ProcessName }; $l=@([GcJanelas]::Todas() | Select-Object -First 80 | ForEach-Object { $r=[GcJanelas]::Onde($_); $p=[GcJanelas]::Dono($_); @{ id=[long]$_; titulo=[GcJanelas]::Titulo($_); app=[string]$n[$p]; pid=$p; x=$r.E-[GcTela]::X; y=$r.C-[GcTela]::Y; l=$r.D-$r.E; a=$r.B-$r.C; min=[GcJanelas]::IsIconic($_); frente=($_ -eq $f) } }); ConvertTo-Json -Compress -InputObject $l`);
const SEM_FRENTE = "'o Windows não deixou trazer a janela para a frente (ela piscou na barra de tarefas)'";
const focar = (id) => ps(`${JANELAS}; if (-not [GcJanelas]::Frente(${alca(id)})) { throw ${SEM_FRENTE} }`);
const fechar = (id) => ps(`${JANELAS}; [GcJanelas]::Fechar(${alca(id)})`);
const JANELA = Object.freeze({
  __proto__: null,
  minimizar: (h) => `[GcJanelas]::Mostrar(${h},6)`,
  maximizar: (h) => `[GcJanelas]::Mostrar(${h},3)`,
  restaurar: (h) => `[GcJanelas]::Mostrar(${h},9)`,
  esquerda: (h) => `[GcJanelas]::Metade(${h},$false)`,
  direita: (h) => `[GcJanelas]::Metade(${h},$true)`,
  tela_cheia: (h) => `if (-not [GcJanelas]::Frente(${h})) { throw ${SEM_FRENTE} }; [GcTela]::Teclas(@(0x7a))`,
});
const mudarJanela = (id, comando) => ps(`${JANELAS}; ${JANELA[comando](alca(id))}`);

// Os botões, campos e links de uma janela (a árvore de acessibilidade do Windows): nome, tipo e onde ficam. O que está
// escrito num campo de senha nem é lido. Num app mais antigo (Win32, Windows Forms), quem diz o que cada parte é são os
// tradutores do próprio .NET, que em algumas máquinas não entram sozinhos: sem eles, tudo vira "Pane". O pedido só vale
// depois de um primeiro uso. O Chrome (e os apps feitos com ele) só monta a lista da página quando alguém pergunta: na
// primeira vez em cada janela, lê de novo até a lista parar de crescer.
const UIA = '[Windows.Automation.AutomationElement]';
const elementos = (id, max) => ps(`${JANELAS}; Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes; $h=${id === null ? '[GcJanelas]::GetForegroundWindow()' : alca(id)}; $j=${UIA}::FromHandle($h);
if (-not $global:gcTradutores) { [void]$j.FindAll('Children',[Windows.Automation.Condition]::TrueCondition); $n=New-Object Reflection.AssemblyName 'UIAutomationClientsideProviders, Version=4.0.0.0, Culture=neutral, PublicKeyToken=31bf3856ad364e35'; try { [Windows.Automation.ClientSettings]::RegisterClientSideProviderAssembly($n); $global:gcTradutores=$true } catch { $porque=$_.Exception.GetBaseException().Message }; $j=${UIA}::FromHandle($h) }
$e=${UIA}; $c=New-Object Windows.Automation.CacheRequest; foreach ($p in $e::NameProperty,$e::ControlTypeProperty,$e::BoundingRectangleProperty,$e::IsEnabledProperty,$e::IsOffscreenProperty,$e::IsPasswordProperty,[Windows.Automation.ValuePattern]::ValueProperty) { $c.Add($p) }; $c.Add([Windows.Automation.ValuePattern]::Pattern)
$vezes=1; if ($j.Current.ClassName -like 'Chrome_WidgetWin*') { if (-not $global:gcVistas) { $global:gcVistas=@{} }; if (-not $global:gcVistas[[string]$h]) { $global:gcVistas[[string]$h]=$true; $vezes=8 } }
$n=-1; while ($vezes -gt 0) { $s=$c.Activate(); try { $t=$j.FindAll('Descendants',[Windows.Automation.Automation]::ControlViewCondition) } finally { $s.Dispose() }; $vezes-=1; if ($vezes -gt 0) { if ($t.Count -eq $n -and $vezes -lt 5) { break }; $n=$t.Count; Start-Sleep -Milliseconds 250 } }
$l=New-Object Collections.ArrayList; foreach ($i in $t) { if ($l.Count -ge ${inteiro(max)}) { break }; $k=$i.Cached; $r=$k.BoundingRectangle; if ($k.IsOffscreen -or $r.IsEmpty -or $r.Width -lt 1 -or $r.Height -lt 1) { continue }; $v=''; if ($k.IsPassword) { $v='(senha)' } else { $o=$null; if ($i.TryGetCachedPattern([Windows.Automation.ValuePattern]::Pattern,[ref]$o)) { $v=[string]$o.Cached.Value; if ($v.Length -gt 120) { $v=$v.Substring(0,120) } } }; $m=[string]$k.Name; if ($m.Length -gt 160) { $m=$m.Substring(0,160) }; [void]$l.Add(@{ tipo=($k.ControlType.ProgrammaticName -replace '^ControlType\\.',''); nome=$m; valor=$v; ligado=$k.IsEnabled; x=[int]$r.X-[GcTela]::X; y=[int]$r.Y-[GcTela]::Y; l=[int]$r.Width; a=[int]$r.Height }) }
ConvertTo-Json -Compress -Depth 3 -InputObject @{ janela=[GcJanelas]::Titulo($h); itens=@($l); porque=[string]$porque }`);

// ---------------------------------------------------------------------------
// Som e brilho
// ---------------------------------------------------------------------------

const CS_SOM = `
using System; using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), ComImport]
interface GcVolume {
  void A(IntPtr p); void B(IntPtr p); void C(out int n); void D(float v, ref Guid g);
  void Por(float v, ref Guid g); void E(out float v); void Ler(out float v);
  void F(uint c, float v, ref Guid g); void G(uint c, float v, ref Guid g); void H(uint c, out float v); void I(uint c, out float v);
  void Calar([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid g); void Calado([MarshalAs(UnmanagedType.Bool)] out bool m);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), ComImport]
interface GcAparelho { void Ativar(ref Guid id, int contexto, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown), ComImport]
interface GcAparelhos { void A(int f, int e, out IntPtr l); void Padrao(int fluxo, int papel, out GcAparelho a); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class GcAparelhosCom { }
public static class GcSom {
  static Guid nada = Guid.Empty;
  static GcVolume V() {
    GcAparelho a; object o; Guid id = typeof(GcVolume).GUID;
    try { ((GcAparelhos)(new GcAparelhosCom())).Padrao(0, 1, out a); } catch (COMException) { throw new Exception("n\\u00e3o achei nenhuma sa\\u00edda de som neste computador"); }
    a.Ativar(ref id, 23, IntPtr.Zero, out o); return (GcVolume)o;
  }
  public static string Ler() { float v; bool m; var a = V(); a.Ler(out v); a.Calado(out m); return Math.Round(v * 100) + (m ? " mudo" : ""); }
  public static void Por(int n) { V().Por(n / 100f, ref nada); }
  public static void Mudo(bool m) { V().Calar(m, ref nada); }
}`;
const lerVolume = () => ps(`${csharp(CS_SOM)}; [GcSom]::Ler()`);
const porVolume = (n) => ps(`${csharp(CS_SOM)}; [GcSom]::Por(${inteiro(n)}); [GcSom]::Ler()`);
const mudo = (sim) => ps(`${csharp(CS_SOM)}; [GcSom]::Mudo(${sim ? '$true' : '$false'}); [GcSom]::Ler()`);

// a tela do notebook responde pelo WMI; um monitor à parte, pelo cabo (DDC/CI), quando ele aceita
const CS_MONITOR = `
using System; using System.Runtime.InteropServices;
public static class GcMonitor {
  delegate bool Cada(IntPtr m, IntPtr a, IntPtr b, IntPtr c);
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Fisico { public IntPtr h; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string nome; }
  [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr d, IntPtr r, Cada f, IntPtr l);
  [DllImport("dxva2.dll")] static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr m, out uint n);
  [DllImport("dxva2.dll", CharSet = CharSet.Unicode)] static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr m, uint n, [Out] Fisico[] l);
  [DllImport("dxva2.dll", CharSet = CharSet.Unicode)] static extern bool DestroyPhysicalMonitors(uint n, Fisico[] l);
  [DllImport("dxva2.dll")] static extern bool GetMonitorBrightness(IntPtr h, out uint min, out uint agora, out uint max);
  [DllImport("dxva2.dll")] static extern bool SetMonitorBrightness(IntPtr h, uint v);
  public static int Brilho(int novo) {
    int r = -1;
    EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr m, IntPtr a, IntPtr b, IntPtr c) {
      uint n; if (!GetNumberOfPhysicalMonitorsFromHMONITOR(m, out n) || n == 0) return true;
      var l = new Fisico[n]; if (!GetPhysicalMonitorsFromHMONITOR(m, n, l)) return true;
      foreach (var p in l) {
        uint min, v, max; if (!GetMonitorBrightness(p.h, out min, out v, out max) || max <= min) continue;
        if (novo >= 0) { v = min + (uint)Math.Round((max - min) * novo / 100.0); if (!SetMonitorBrightness(p.h, v)) continue; }
        if (r < 0) r = (int)Math.Round((v - min) * 100.0 / (max - min));
      }
      DestroyPhysicalMonitors(n, l); return true;
    }, IntPtr.Zero);
    return r;
  }
}`;
const SEM_BRILHO = "'este monitor não deixa mudar o brilho pelo computador: use os botões dele'";
const brilho = (n) => ps(`$b=$null; try { $b=@(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness)[0] } catch { }; if ($b) { ${n === null ? '' : `$m=@(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods)[0]; [void](Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{ Timeout=[uint32]1; Brightness=[byte]${inteiro(n)} }); Start-Sleep -Milliseconds 300; $b=@(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness)[0]; `}[string]$b.CurrentBrightness } else { ${csharp(CS_MONITOR)}; $r=[GcMonitor]::Brilho(${n === null ? -1 : inteiro(n)}); if ($r -lt 0) { throw ${SEM_BRILHO} }; [string]$r }`);

// ---------------------------------------------------------------------------
// WinRT: música tocando, Wi-Fi e Bluetooth, notificação
// ---------------------------------------------------------------------------

const WINRT = "Add-Type -AssemblyName System.Runtime.WindowsRuntime; $gcT=@([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]; function Espera($op,$tipo) { $x=$gcT.MakeGenericMethod($tipo).Invoke($null,@($op)); if (-not $x.Wait(8000)) { throw 'o Windows não respondeu a tempo' }; $x.Result }";

const MIDIA = Object.freeze({ __proto__: null, tocar_pausar: ['TryTogglePlayPauseAsync', 0xb3], proxima: ['TrySkipNextAsync', 0xb0], anterior: ['TrySkipPreviousAsync', 0xb1], parar: ['TryStopAsync', 0xb2] });
const SESSAO = `${WINRT}; [void][Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]; $m=Espera ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]); $s=$m.GetCurrentSession()`;
const midia = (comando) => {
  const [metodo, tecla] = MIDIA[comando];
  return ps(`$ok=$false; try { ${SESSAO}; if ($s) { $ok=Espera ($s.${metodo}()) ([bool]) } } catch { }; if ($ok) { 'sessao' } else { ${TELA}; [GcTela]::Teclas(@(${comPrefixo(tecla)})); 'tecla' }`);
};
const tocando = () => ps(`${SESSAO}; if (-not $s) { '{}' } else { $p=Espera ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]); @{ titulo=[string]$p.Title; artista=[string]$p.Artist; estado=[string]$s.GetPlaybackInfo().PlaybackStatus } | ConvertTo-Json -Compress }`);

const RADIOS = `${WINRT}; [void][Windows.Devices.Radios.Radio,Windows.System.Devices,ContentType=WindowsRuntime]; [void][Windows.Devices.Radios.RadioAccessStatus,Windows.System.Devices,ContentType=WindowsRuntime]; [void][Windows.Devices.Radios.RadioState,Windows.System.Devices,ContentType=WindowsRuntime]; [void](Espera ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus])); $rs=Espera ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])`;
/** `tipo`: 'WiFi' ou 'Bluetooth'; `ligar`: true, false ou null (só dizer como está). */
const radio = (tipo, ligar) => ps(`${RADIOS}; $r=@($rs | Where-Object { $_.Kind -eq '${tipo === 'WiFi' ? 'WiFi' : 'Bluetooth'}' })[0]; if (-not $r) { 'sem' } else { ${ligar === null ? '' : `$a=Espera ($r.SetStateAsync('${ligar ? 'On' : 'Off'}')) ([Windows.Devices.Radios.RadioAccessStatus]); if ($a -ne 'Allowed') { throw 'o Windows não autorizou (veja Configurações › Privacidade › Rádios)' }; Start-Sleep -Milliseconds 400; `}[string]$r.State }`);

// a notificação é do "Windows PowerShell": sem um app instalado, o Windows só aceita o nome de um que já exista
const APP_POWERSHELL = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe';
const notificar = (titulo, texto) => comDados(`$g=[Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime]; $x=$g::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02); $n=$x.GetElementsByTagName('text'); [void]$n.Item(0).AppendChild($x.CreateTextNode($d.titulo)); [void]$n.Item(1).AppendChild($x.CreateTextNode($d.texto)); $g::CreateToastNotifier(${psAspas(APP_POWERSHELL)}).Show([Windows.UI.Notifications.ToastNotification]::new($x)); Start-Sleep -Milliseconds 300`, { titulo, texto });

// ---------------------------------------------------------------------------
// O resto
// ---------------------------------------------------------------------------

const copiar = (texto) => ps(`${PS_ENTRADA}; Set-Clipboard -Value $t`, { entrada: texto });
// em base64: a quebra de linha do Windows e um texto comprido chegam inteiros. O que um gerenciador de senhas marcou, não.
const lerCopiado = (max) => ps(`Add-Type -AssemblyName System.Windows.Forms; $f=@(); try { $o=[Windows.Forms.Clipboard]::GetDataObject(); if ($o) { $f=$o.GetFormats($false) } } catch { }; $h=$null; if ($f -contains 'CanIncludeInClipboardHistory') { $h=$o.GetData('CanIncludeInClipboardHistory') }; if ($f -contains 'ExcludeClipboardContentFromMonitorProcessing' -or $f -contains 'Clipboard Viewer Ignore' -or ($h -is [IO.Stream] -and $h.ReadByte() -eq 0)) { 'senha'; return }; $c=Get-Clipboard -Raw; if ($null -eq $c) { $c='' }; if ($c.Length -gt ${inteiro(max)}) { $c=$c.Substring(0,${inteiro(max)}) }; [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($c))`);
const CS_PAPEL = `
using System.Runtime.InteropServices;
public static class GcPapel { [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool SystemParametersInfo(uint a, uint b, string c, uint d); }`;
const papelDeParede = (arquivo) => comDados(`${csharp(CS_PAPEL)}; if (-not [GcPapel]::SystemParametersInfo(20,0,$d.arquivo,3)) { throw 'o Windows não aceitou essa imagem' }`, { arquivo });
const lerPapelDeParede = () => ps("(Get-ItemProperty 'HKCU:\\Control Panel\\Desktop').WallPaper");
const CHAVE_TEMA = "'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize'";
const CS_AVISO = `
using System; using System.Runtime.InteropServices;
public static class GcAviso { [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, string l, uint f, uint t, out IntPtr r); }`;
const tema = (escuro) => ps(`$k=${CHAVE_TEMA}; if (-not (Test-Path $k)) { [void](New-Item -Path $k -Force) }; foreach ($n in 'AppsUseLightTheme','SystemUsesLightTheme') { Set-ItemProperty -Path $k -Name $n -Value ${escuro ? 0 : 1} -Type DWord }; ${csharp(CS_AVISO)}; $r=[IntPtr]::Zero; [void][GcAviso]::SendMessageTimeout([IntPtr]0xffff,0x1a,[IntPtr]::Zero,'ImmersiveColorSet',2,2000,[ref]$r)`);
const lerTema = () => ps(`$v=(Get-ItemProperty ${CHAVE_TEMA} -ErrorAction SilentlyContinue).AppsUseLightTheme; if ($v -eq 0) { 'escuro' } else { 'claro' }`);
const lixeira = (arquivo) => comDados("Add-Type -AssemblyName Microsoft.VisualBasic; $fs=[Microsoft.VisualBasic.FileIO.FileSystem]; if (Test-Path -LiteralPath $d.arquivo -PathType Container) { $fs::DeleteDirectory($d.arquivo,'OnlyErrorDialogs','SendToRecycleBin') } else { $fs::DeleteFile($d.arquivo,'OnlyErrorDialogs','SendToRecycleBin') }; if (Test-Path -LiteralPath $d.arquivo) { throw 'o arquivo continua no lugar' }", { arquivo });
const imprimir = (arquivo) => comDados('[void](Start-Process -FilePath $d.arquivo -Verb Print -WindowStyle Hidden)', { arquivo });
const suspender = (hibernar) => ps(`Add-Type -AssemblyName System.Windows.Forms; if (-not [System.Windows.Forms.Application]::SetSuspendState('${hibernar ? 'Hibernate' : 'Suspend'}',$false,$false)) { throw 'o Windows não aceitou${hibernar ? ' (a hibernação pode estar desligada)' : ''}' }`);
const apps = () => ps('ConvertTo-Json -Compress -InputObject @(Get-StartApps | ForEach-Object { @{ nome=$_.Name; id=$_.AppID } })');
const abrirApp = (id) => comDados('Start-Process -FilePath ("shell:AppsFolder\\" + $d.id)', { id });
const energiaEPrograma = () => ps("Add-Type -AssemblyName System.Windows.Forms; $p=[System.Windows.Forms.SystemInformation]::PowerStatus; @{ bateria=$(if ($p.BatteryChargeStatus -band 128) { -1 } else { [int]($p.BatteryLifePercent*100) }); tomada=($p.PowerLineStatus -eq 'Online') } | ConvertTo-Json -Compress");
// a porcentagem de processador sai de duas leituras com meio segundo no meio
const programas = () => ps("$a=@{}; Get-Process | ForEach-Object { try { $a[$_.Id]=$_.TotalProcessorTime.TotalMilliseconds } catch { } }; $r=[Diagnostics.Stopwatch]::StartNew(); Start-Sleep -Milliseconds 700; $t=$r.Elapsed.TotalMilliseconds*[Environment]::ProcessorCount; ConvertTo-Json -Compress -InputObject @(Get-Process | Group-Object ProcessName | ForEach-Object { $c=0; $m=0; foreach ($p in $_.Group) { $m+=$p.WorkingSet64; try { if ($a.ContainsKey($p.Id)) { $c+=$p.TotalProcessorTime.TotalMilliseconds-$a[$p.Id] } } catch { } }; @{ nome=$_.Name; cpu=[Math]::Round(100*$c/$t,1); mb=[int]($m/1MB); n=$_.Count } } | Sort-Object { -$_.mb } | Select-Object -First 400)");


const VK = Object.freeze({
  __proto__: null, ctrl: 0x11, alt: 0x12, shift: 0x10, super: 0x5b, cmd: 0x5b, enter: 0x0d, tab: 0x09, esc: 0x1b, space: 0x20, backspace: 0x08, delete: 0x2e, insert: 0x2d,
  up: 0x26, down: 0x28, left: 0x25, right: 0x27, home: 0x24, end: 0x23, pageup: 0x21, pagedown: 0x22, print: 0x2c, menu: 0x5d, capslock: 0x14, plus: 0xbb, minus: 0xbd,
});
const vk = (t) => VK[t] || (/^f(\d+)$/.test(t) ? 0x6f + Number(t.slice(1)) : t.toUpperCase().charCodeAt(0));

// ---------------------------------------------------------------------------
// O lado: as mesmas funções de linux.js e mac.js, com o contexto `c` (src/pc/sistema.js) — é por aqui que o resto chama
// ---------------------------------------------------------------------------

const PRAZO = { prazoMs: 40000 }; // a primeira vez depois de ligar, o PowerShell leva uns segundos para abrir
const fazer = async (c, passo, o) => { await c.exigir(passo, { ...PRAZO, ...o }); };
const ler = async (c, passo, o) => (await c.exigir(passo, { ...PRAZO, ...o })).trim();
const json = async (c, passo) => JSON.parse((await ler(c, passo)) || 'null');
const limitar = (n) => Math.min(100, Math.max(0, Math.round(n)));
const AVISO = 'Gemini Code: para cancelar, "gemini-code computador energia cancelar".';
const TIPO = { wifi: 'WiFi', bluetooth: 'Bluetooth' };

const lado = Object.freeze({
  __proto__: null,
  print: (c, saida) => fazer(c, print(saida)),
  mover: (c, x, y) => fazer(c, mover(x, y)),
  clicar: (c, x, y, o) => fazer(c, clicar(x, y, o)),
  arrastar: (c, x, y, x2, y2) => fazer(c, arrastar(x, y, x2, y2)),
  rolar: (c, horizontal, n) => fazer(c, rolar(horizontal, (horizontal ? 120 : -120) * n)),
  teclas: (c, mods, tecla) => fazer(c, teclas([...mods, tecla].map(vk))),
  digitar: (c, texto) => fazer(c, digitar(texto), { prazoMs: 60000 }),
  janelas: async (c) => (await json(c, listarJanelas())) || [],
  focar: (c, id) => fazer(c, focar(id)),
  fechar: (c, id) => fazer(c, fechar(id)),
  mudarJanela: (c, id, comando) => fazer(c, mudarJanela(id, comando)),
  elementos: (c, janela, max) => json(c, elementos(janela ? janela.id : null, max)),
  lerVolume: async (c) => { const [n, m] = (await ler(c, lerVolume())).split(' '); return { n: Number(n), mudo: m === 'mudo' }; },
  porVolume: (c, n) => fazer(c, porVolume(limitar(n))),
  mudo: (c, sim) => fazer(c, mudo(sim)),
  brilho: async (c, n) => Number(await ler(c, brilho(n === null ? null : limitar(n)))),
  midia: (c, comando) => fazer(c, midia(comando)),
  tocando: async (c) => { const t = await json(c, tocando()); return t && t.titulo !== undefined ? t : null; },
  bloquear: async (c) => { await fazer(c, { arquivo: 'rundll32.exe', args: ['user32.dll,LockWorkStation'] }); return true; },
  async energia(c, oque) {
    // depois de suspender, a resposta só chega quando o computador acorda: não se espera por ela
    if (oque === 'suspender' || oque === 'hibernar') return void await c.exigir({ ...suspender(oque === 'hibernar'), solta: true }, { prazoMs: 12 * 3600 * 1000 });
    const args = { reiniciar: ['/r', '/t', '60', '/c', AVISO], desligar: ['/s', '/t', '60', '/c', AVISO], sair: ['/l'], cancelar: ['/a'] }[oque];
    const r = await c.rodar({ arquivo: 'shutdown.exe', args });
    if (!r.ok) throw new Error(oque === 'cancelar' && r.codigo === 1116 ? 'não havia desligamento marcado.' : r.erro);
  },
  bateria: async (c) => { const b = await json(c, energiaEPrograma()); return b && b.bateria >= 0 ? { n: b.bateria, tomada: b.tomada } : null; },
  copiar: (c, texto) => fazer(c, copiar(texto)),
  lerCopiado: async (c, max) => { const t = await ler(c, lerCopiado(max)); return t === 'senha' ? null : Buffer.from(t, 'base64').toString('utf8'); },
  notificar: (c, titulo, texto) => fazer(c, notificar(titulo, texto)),
  papelDeParede: (c, arquivo) => fazer(c, papelDeParede(arquivo)),
  lerPapelDeParede: (c) => ler(c, lerPapelDeParede()),
  tema: (c, escuro) => fazer(c, tema(escuro)),
  lerTema: (c) => ler(c, lerTema()),
  lixeira: (c, arquivo) => fazer(c, lixeira(arquivo)),
  imprimir: (c, arquivo) => fazer(c, imprimir(arquivo)),
  radio: async (c, tipo, ligar) => { const r = await ler(c, radio(TIPO[tipo], ligar)); return r === 'sem' ? null : r === 'On'; },
  apps: async (c) => (await json(c, apps())) || [],
  abrirApp: (c, id) => fazer(c, abrirApp(id)),
  gravador: (c, saida, segundos) => (c.tem('ffmpeg') ? { arquivo: 'ffmpeg', args: ['-hide_banner', '-loglevel', 'error', '-f', 'gdigrab', '-framerate', '20', '-i', 'desktop', '-t', String(segundos), '-vf', 'crop=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-n', saida], parar: 'q' } : c.falta('gravar a tela', 'ffmpeg')),
  programas: async (c) => (await json(c, programas())) || [],
});

module.exports = {
  lado, vk, PREPARO: TELA,
  print, clicar, mover, arrastar, rolar, teclas, digitar, tamanhoDaTela,
  listarJanelas, focar, fechar, mudarJanela, elementos,
  lerVolume, porVolume, mudo, brilho, midia, tocando, radio, notificar,
  copiar, lerCopiado, papelDeParede, lerPapelDeParede, tema, lerTema, lixeira, imprimir, suspender, apps, abrirApp,
  energia: energiaEPrograma, programas, csharp, WINRT,
};
