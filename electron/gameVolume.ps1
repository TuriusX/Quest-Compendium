# The game quieter while Talk listens and speaks (owner, Dec 1 2026, "Desktop Orb Talk": "time to test the game
# quieting feature"). Started by electron/gameVolume.cjs and told what to do one line at a time on stdin:
#   duck <level 0-1> <name|name...>   every app's volume (Windows' Volume Mixer, every output device) times <level>,
#                                      except the named processes (Quest Compendium itself) and system sounds
#   restore                           each one back to the volume it had before (still remembered, for recheck)
#   recheck <level> [last]            any session still at the lowered volume back too (one the game reopened late);
#                                     "last" forgets the remembered volumes afterwards
#   list                              the apps playing sound now, as JSON (for checks)
# Each volume is remembered once and put back exactly; when the app quits or crashes, stdin closes and everything is
# put back before this exits. Only volumes change: nothing is muted, nothing is read or recorded.
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class QcMMDeviceEnumerator {}

[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IQcMMDeviceEnumerator {
  [PreserveSig] int EnumAudioEndpoints(int dataFlow, int stateMask, out IQcMMDeviceCollection devices);
}
[Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IQcMMDeviceCollection {
  [PreserveSig] int GetCount(out int count);
  [PreserveSig] int Item(int index, out IQcMMDevice device);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IQcMMDevice {
  [PreserveSig] int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
}
[Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IQcAudioSessionManager2 {
  int NotImpl1(); int NotImpl2();
  [PreserveSig] int GetSessionEnumerator(out IQcAudioSessionEnumerator sessions);
}
[Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IQcAudioSessionEnumerator {
  [PreserveSig] int GetCount(out int count);
  [PreserveSig] int GetSession(int index, out IQcAudioSessionControl2 session);
}
[Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IQcAudioSessionControl2 {
  int N0(); int N1(); int N2(); int N3(); int N4(); int N5(); int N6(); int N7(); int N8();
  [PreserveSig] int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
  [PreserveSig] int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
  [PreserveSig] int GetProcessId(out int pid);
  [PreserveSig] int IsSystemSoundsSession();
}
[Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IQcSimpleAudioVolume {
  [PreserveSig] int SetMasterVolume(float level, ref Guid context);
  [PreserveSig] int GetMasterVolume(out float level);
}

public class QcSession { public string Key; public int Pid; public string Name; public float Volume; public object Ctl; }

// Volumes are remembered by the session's identifier (the app and device, the same each time the app opens its sound),
// not its instance (owner, Dec 7 2026: Baldur's Gate 3 stayed quiet after an answer). A game that closes and reopens
// its sound mid-answer gets a new instance, which Windows starts at the lowered volume it remembers for the app; keyed
// by instance, restore never found it. The app's name is the last fallback.
public static class QcGameVolume {
  static Dictionary<string, float> saved = new Dictionary<string, float>();
  static Dictionary<string, float> savedByName = new Dictionary<string, float>(StringComparer.OrdinalIgnoreCase);
  static Guid ctx = Guid.Empty;

  static bool Original(QcSession s, out float orig) {
    if (saved.TryGetValue(s.Key, out orig)) return true;
    if (s.Name != "" && savedByName.TryGetValue(s.Name, out orig)) return true;
    return false;
  }

  public static List<QcSession> Sessions() {
    var list = new List<QcSession>();
    var en = (IQcMMDeviceEnumerator)(new QcMMDeviceEnumerator());
    IQcMMDeviceCollection devs;
    if (en.EnumAudioEndpoints(0, 1, out devs) != 0) return list; // render devices, active
    int n; devs.GetCount(out n);
    Guid iid = typeof(IQcAudioSessionManager2).GUID;
    for (int d = 0; d < n; d++) {
      IQcMMDevice dev; if (devs.Item(d, out dev) != 0) continue;
      object o; if (dev.Activate(ref iid, 23, IntPtr.Zero, out o) != 0) continue;
      IQcAudioSessionEnumerator se; if (((IQcAudioSessionManager2)o).GetSessionEnumerator(out se) != 0) continue;
      int c; se.GetCount(out c);
      for (int i = 0; i < c; i++) {
        IQcAudioSessionControl2 s; if (se.GetSession(i, out s) != 0) continue;
        if (s.IsSystemSoundsSession() == 0) continue; // S_OK means it IS the system sounds
        string key = null; s.GetSessionIdentifier(out key);
        if (string.IsNullOrEmpty(key)) s.GetSessionInstanceIdentifier(out key);
        int pid; s.GetProcessId(out pid);
        string name = "";
        try { name = System.Diagnostics.Process.GetProcessById(pid).ProcessName; } catch {}
        float v = 1; try { ((IQcSimpleAudioVolume)s).GetMasterVolume(out v); } catch {}
        list.Add(new QcSession { Key = key ?? (d + ":" + i), Pid = pid, Name = name, Volume = v, Ctl = s });
      }
    }
    return list;
  }

  public static int Duck(float level, string[] except) {
    int changed = 0;
    var skip = new HashSet<string>(except, StringComparer.OrdinalIgnoreCase);
    var before = new HashSet<string>(savedByName.Keys, StringComparer.OrdinalIgnoreCase);
    foreach (var s in Sessions()) {
      if (skip.Contains(s.Name)) continue;
      float orig;
      // A new session of an app lowered by an earlier duck starts at the lowered volume Windows remembers: its original
      // is the app's. (Within one duck, each device's session keeps its own.)
      if (!saved.TryGetValue(s.Key, out orig)) {
        if (s.Name != "" && before.Contains(s.Name)) orig = savedByName[s.Name];
        else orig = s.Volume;
      }
      if (!saved.ContainsKey(s.Key)) saved[s.Key] = orig;
      if (s.Name != "" && !savedByName.ContainsKey(s.Name)) savedByName[s.Name] = orig;
      try { ((IQcSimpleAudioVolume)s.Ctl).SetMasterVolume(Math.Max(0f, Math.Min(1f, orig * level)), ref ctx); changed++; } catch {}
    }
    return changed;
  }

  // Each remembered app back to its volume. onlyIfLowered: a later check that touches only sessions still at the lowered
  // volume (one that reopened late), never a volume the player has changed since. forget: done, nothing remembered.
  public static int Restore(float level, bool onlyIfLowered, bool forget) {
    int back = 0;
    if (saved.Count > 0 || savedByName.Count > 0) {
      foreach (var s in Sessions()) {
        float orig;
        if (!Original(s, out orig)) continue;
        if (Math.Abs(s.Volume - orig) < 0.005f) continue;
        if (onlyIfLowered && Math.Abs(s.Volume - orig * level) > 0.02f) continue;
        try { ((IQcSimpleAudioVolume)s.Ctl).SetMasterVolume(orig, ref ctx); back++; } catch {}
      }
    }
    if (forget) { saved.Clear(); savedByName.Clear(); }
    return back;
  }
}
'@

function Send-Line([string]$s) { [Console]::Out.WriteLine($s); [Console]::Out.Flush() }
Send-Line 'ready'
try {
  while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    $parts = $line.Trim().Split(' ', 3)
    try {
      switch ($parts[0]) {
        'duck' {
          $level = [float]::Parse($parts[1], [Globalization.CultureInfo]::InvariantCulture)
          $except = if ($parts.Length -gt 2) { $parts[2].Split('|') } else { @() }
          Send-Line ("ducked " + [QcGameVolume]::Duck($level, $except))
        }
        'restore' { Send-Line ("restored " + [QcGameVolume]::Restore(0, $false, $false)) }
        'recheck' {
          $level = [float]::Parse($parts[1], [Globalization.CultureInfo]::InvariantCulture)
          $forget = ($parts.Length -gt 2 -and $parts[2] -eq 'last')
          Send-Line ("rechecked " + [QcGameVolume]::Restore($level, $true, $forget))
        }
        'list' {
          $rows = [QcGameVolume]::Sessions() | ForEach-Object { @{ pid = $_.Pid; name = $_.Name; volume = [Math]::Round($_.Volume, 3) } }
          Send-Line ('list ' + (ConvertTo-Json -Compress -InputObject @($rows)))
        }
        default { Send-Line 'unknown' }
      }
    } catch { Send-Line ('error ' + $_.Exception.Message) }
  }
} finally {
  # The app went away (or quit): every volume back as it was.
  try { [void][QcGameVolume]::Restore(0, $false, $true) } catch {}
}
