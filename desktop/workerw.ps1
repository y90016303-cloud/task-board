param(
  [Parameter(Mandatory=$true)][ValidateSet('attach','detach','status')][string]$Action,
  [Parameter(Mandatory=$true)][UInt64]$Hwnd,
  [int]$X = 0,
  [int]$Y = 0,
  [int]$Width = 400,
  [int]$Height = 300
)

$signature = @'
using System;
using System.Runtime.InteropServices;

public static class NebulaDesktopHost {
  public delegate bool EnumWindowsProc(IntPtr hwnd, IntPtr lParam);
  [DllImport("user32.dll", SetLastError=true)] public static extern IntPtr FindWindow(string cls, string title);
  [DllImport("user32.dll", SetLastError=true)] public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
  [DllImport("user32.dll", SetLastError=true)] public static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);
  [DllImport("user32.dll", SetLastError=true)] public static extern IntPtr SetParent(IntPtr child, IntPtr parent);
  [DllImport("user32.dll", SetLastError=true)] public static extern IntPtr GetParent(IntPtr child);
  [DllImport("user32.dll", CharSet=CharSet.Auto)] public static extern int GetClassName(IntPtr hwnd, System.Text.StringBuilder name, int maxCount);
  [DllImport("user32.dll", SetLastError=true)] public static extern IntPtr GetWindowLongPtr(IntPtr hwnd, int index);
  [DllImport("user32.dll", SetLastError=true)] public static extern IntPtr SetWindowLongPtr(IntPtr hwnd, int index, IntPtr value);
  [DllImport("user32.dll", SetLastError=true)] public static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll", CharSet=CharSet.Auto)] public static extern IntPtr SendMessageTimeout(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam, uint flags, uint timeout, out IntPtr result);

  public const int GWL_STYLE = -16;
  public const long WS_CHILD = 0x40000000L;
  public const long WS_POPUP = unchecked((long)0x80000000L);
  public const uint SMTO_NORMAL = 0;
  public const uint SWP_NOACTIVATE = 0x0010;
  public const uint SWP_FRAMECHANGED = 0x0020;

  private static IntPtr FindExistingDesktopWorker() {
    IntPtr worker = IntPtr.Zero;
    EnumWindows((top, param) => {
      IntPtr shellView = FindWindowEx(top, IntPtr.Zero, "SHELLDLL_DefView", null);
      if (shellView != IntPtr.Zero) {
        worker = FindWindowEx(IntPtr.Zero, top, "WorkerW", null);
        return false;
      }
      return true;
    }, IntPtr.Zero);
    return worker;
  }

  public static IntPtr FindDesktopWorker() {
    IntPtr worker = FindExistingDesktopWorker();
    if (worker != IntPtr.Zero) return worker;
    IntPtr progman = FindWindow("Progman", null);
    if (progman == IntPtr.Zero) return IntPtr.Zero;
    IntPtr ignored;
    SendMessageTimeout(progman, 0x052C, IntPtr.Zero, IntPtr.Zero, SMTO_NORMAL, 1000, out ignored);
    worker = FindExistingDesktopWorker();
    return worker != IntPtr.Zero ? worker : progman;
  }

  public static bool Attach(IntPtr child, int x, int y, int width, int height) {
    IntPtr host = FindDesktopWorker();
    if (host == IntPtr.Zero) return false;
    long style = GetWindowLongPtr(child, GWL_STYLE).ToInt64();
    style = (style & ~WS_POPUP) | WS_CHILD;
    SetWindowLongPtr(child, GWL_STYLE, new IntPtr(style));
    SetParent(child, host);
    return SetWindowPos(child, IntPtr.Zero, x, y, width, height, SWP_NOACTIVATE | SWP_FRAMECHANGED);
  }

  public static bool Detach(IntPtr child, int x, int y, int width, int height) {
    SetParent(child, IntPtr.Zero);
    long style = GetWindowLongPtr(child, GWL_STYLE).ToInt64();
    style = (style & ~WS_CHILD) | WS_POPUP;
    SetWindowLongPtr(child, GWL_STYLE, new IntPtr(style));
    return SetWindowPos(child, IntPtr.Zero, x, y, width, height, SWP_NOACTIVATE | SWP_FRAMECHANGED);
  }

  public static string ParentClass(IntPtr child) {
    IntPtr parent = GetParent(child);
    var name = new System.Text.StringBuilder(256);
    GetClassName(parent, name, name.Capacity);
    return name.ToString();
  }
}
'@

Add-Type -TypeDefinition $signature -Language CSharp
$handle = [IntPtr]([Int64]$Hwnd)
if ($Action -eq 'status') {
  Write-Output ([NebulaDesktopHost]::ParentClass($handle))
  exit 0
}
$ok = if ($Action -eq 'attach') { [NebulaDesktopHost]::Attach($handle, $X, $Y, $Width, $Height) } else { [NebulaDesktopHost]::Detach($handle, $X, $Y, $Width, $Height) }
if (-not $ok) { throw "WorkerW desktop operation failed" }
Write-Output "OK"
