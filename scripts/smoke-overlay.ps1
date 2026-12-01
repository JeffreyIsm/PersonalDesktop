<#
.SYNOPSIS
  End-to-end desktop check of TickBit's mascot overlay (Windows).

.DESCRIPTION
  Launches the release build tray-only with --smoke-test and verifies, on the
  real desktop:
    1. tray-only footprint (1 process, small private memory)
    2. the mascot appears without stealing keyboard focus
    3. hovering the close button makes the window clickable
    4. empty space around the mascot stays click-through
    5. clicking the close button dismisses the mascot
    6. the overlay window is released afterwards

  The script moves the mouse: don't touch it for about a minute.
  Quit any running TickBit first (tray icon -> Quit). Exit code 0 = all passed.

.EXAMPLE
  npm run test:desktop
#>
param(
  [string]$Exe = "$PSScriptRoot\..\src-tauri\target\release\tickbit.exe",
  [int]$MaxTrayPrivateMB = 15
)
$ErrorActionPreference = "Stop"

Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public static class SmokeWin {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, UIntPtr e);
  public static IntPtr FindVisible(string title) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => { var sb = new StringBuilder(256); GetWindowText(h, sb, 256);
      if (sb.ToString() == title && IsWindowVisible(h)) found = h; return true; }, IntPtr.Zero);
    return found;
  }
  public static bool ClickThrough(IntPtr h) { return (GetWindowLong(h, -20) & 0x20) != 0; }
  public static void Click() { mouse_event(2, 0, 0, 0, UIntPtr.Zero); System.Threading.Thread.Sleep(60); mouse_event(4, 0, 0, 0, UIntPtr.Zero); }
}
"@

$results = New-Object System.Collections.Generic.List[object]
function Check([string]$Name, [bool]$Ok, [string]$Detail = "") {
  $results.Add([pscustomobject]@{ Check = $Name; Result = $(if ($Ok) { "PASS" } else { "FAIL" }); Detail = $Detail })
}
function Get-ProcessTree([int]$RootId) {
  $all = Get-CimInstance Win32_Process
  $ids = New-Object System.Collections.Generic.List[int]; $ids.Add($RootId)
  for ($i = 0; $i -lt $ids.Count; $i++) { $all | Where-Object { $_.ParentProcessId -eq $ids[$i] } | ForEach-Object { $ids.Add([int]$_.ProcessId) } }
  $ids | ForEach-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue }
}
function Wait-Until([scriptblock]$Cond, [int]$TimeoutSec) {
  $end = (Get-Date).AddSeconds($TimeoutSec)
  while ((Get-Date) -lt $end) { if (& $Cond) { return $true }; Start-Sleep -Milliseconds 250 }
  return $false
}

# --- preconditions -----------------------------------------------------------
if (-not (Test-Path $Exe)) { Write-Host "Release build not found at $Exe. Run: npm run app:build" -ForegroundColor Red; exit 2 }
if (Get-Process tickbit -ErrorAction SilentlyContinue) {
  Write-Host "TickBit is already running. Quit it first (tray icon -> Quit), then re-run." -ForegroundColor Yellow; exit 2
}
$log = Join-Path $env:LOCALAPPDATA "dev.daybit.desktop\logs\TickBit.log"
$logStart = if (Test-Path $log) { (Get-Item $log).Length } else { 0 }
$cursor = New-Object SmokeWin+POINT; [void][SmokeWin]::GetCursorPos([ref]$cursor)
$foreground = [SmokeWin]::GetForegroundWindow()

Write-Host "Running TickBit desktop smoke test (~1 min). Please don't touch the mouse..." -ForegroundColor Cyan
$proc = Start-Process $Exe -ArgumentList "--minimized", "--smoke-test" -PassThru
try {
  # 1. tray-only footprint (the smoke preview starts ~8 s after launch)
  Start-Sleep -Seconds 5
  $tree = @(Get-ProcessTree $proc.Id)
  $privMB = [math]::Round((($tree | Measure-Object PrivateMemorySize64 -Sum).Sum) / 1MB, 1)
  Check "Tray-only footprint" ($tree.Count -eq 1 -and $privMB -le $MaxTrayPrivateMB) "$($tree.Count) process(es), $privMB MB private (limit $MaxTrayPrivateMB MB)"

  # 2. mascot appears without stealing focus
  $shown = Wait-Until { [SmokeWin]::FindVisible("TickBit Mascot") -ne [IntPtr]::Zero } 30
  Check "Mascot appears" $shown
  if (-not $shown) { throw "mascot never appeared; skipping interaction checks" }
  $h = [SmokeWin]::FindVisible("TickBit Mascot")
  Start-Sleep -Seconds 2   # entrance animation + region reports
  Check "Focus not stolen" ([SmokeWin]::GetForegroundWindow() -eq $foreground)

  # Locate the close button from the overlay's own region report (physical px).
  $line = (Get-Content $log -Raw).Substring($logStart) -split "`n" | Where-Object { $_ -match "hit regions: .*close\(" } | Select-Object -Last 1
  if (-not ($line -match "close\((-?\d+),(-?\d+) (\d+)x(\d+)\)")) { throw "no close-button region in the log" }
  $rect = New-Object SmokeWin+RECT; [void][SmokeWin]::GetWindowRect($h, [ref]$rect)
  $cx = $rect.L + [int]$Matches[1] + [int]([int]$Matches[3] / 2)
  $cy = $rect.T + [int]$Matches[2] + [int]([int]$Matches[4] / 2)

  # 3. hovering the close button makes the window clickable
  [void][SmokeWin]::SetCursorPos($cx, $cy)
  Check "Close button is clickable" (Wait-Until { -not [SmokeWin]::ClickThrough($h) } 2) "cursor at ($cx,$cy)"

  # 4. empty space stays click-through (window corner away from the mascot)
  $emptyX = if ($rect.L + 6 -lt $cx) { $rect.L + 6 } else { $rect.R - 6 }
  [void][SmokeWin]::SetCursorPos($emptyX, $rect.T + 6)
  Check "Empty space is click-through" (Wait-Until { [SmokeWin]::ClickThrough($h) } 2)

  # 5. clicking close dismisses the mascot
  [void][SmokeWin]::SetCursorPos($cx, $cy)
  [void](Wait-Until { -not [SmokeWin]::ClickThrough($h) } 2)
  [SmokeWin]::Click()
  Check "Close button dismisses" (Wait-Until { [SmokeWin]::FindVisible("TickBit Mascot") -eq [IntPtr]::Zero } 5)

  # 6. overlay window released after idle
  $released = Wait-Until { @(Get-ProcessTree $proc.Id).Count -eq 1 } 45
  $after = @(Get-ProcessTree $proc.Id)
  Check "Overlay released after visit" $released "$($after.Count) process(es) remaining"
}
catch { Check "Test run" $false $_.Exception.Message }
finally {
  [void][SmokeWin]::SetCursorPos($cursor.X, $cursor.Y)
  Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
}

$results | Format-Table -AutoSize | Out-String -Width 160 | Write-Host
$failed = @($results | Where-Object Result -eq "FAIL").Count
if ($failed) { Write-Host "$failed check(s) failed." -ForegroundColor Red; exit 1 }
Write-Host "All desktop checks passed." -ForegroundColor Green; exit 0
