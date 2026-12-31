"""
Windows only: the firewall rule that lets phones in, and the Task String icon next to the clock with its
notifications. Everything here is optional - the hub works without it. Plain ctypes, no packages.
"""

import ctypes
import logging
import os
import queue
import sys
import threading

RULE = "TaskBridge"
FW_KEY = r"SYSTEM\CurrentControlSet\Services\SharedAccess\Parameters\FirewallPolicy"


# ---------------------------------------------------------------------------
# Firewall
# ---------------------------------------------------------------------------

def parse_rule(text):
    """'v2.31|Action=Allow|Active=TRUE|Dir=In|Profile=Private|App=C:\\x.exe|' -> dict of lists"""
    out = {}
    for part in text.split("|"):
        k, eq, v = part.partition("=")
        if eq:
            out.setdefault(k.lower(), []).append(v)
    return out


def judge_rules(rules, exe):
    """'ok', 'blocked' (a rule blocks our program; Windows adds one when its question is dismissed) or 'missing'."""
    want = os.path.normcase(os.path.expandvars(exe)).lower()
    allowed = set()
    for text in rules:
        r = parse_rule(text)
        first = lambda k: (r.get(k) or [""])[0]
        if os.path.expandvars(first("app")).lower() != want or first("dir").lower() != "in" \
                or first("active").lower() != "true":
            continue
        profiles = set(p.lower() for p in r.get("profile", [])) or {"private", "public"}
        if first("action").lower() == "block":
            return "blocked"
        if first("protocol") in ("", "6"):
            allowed |= profiles
    return "ok" if {"private", "public"} <= allowed else "missing"


def firewall_state(exe=None):
    """'ok', 'missing', 'blocked', or 'unknown' (not Windows, or not readable)."""
    if os.name != "nt":
        return "unknown"
    import winreg
    try:
        off = 0
        for prof in ("StandardProfile", "PublicProfile"):
            with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, FW_KEY + "\\" + prof) as k:
                off += winreg.QueryValueEx(k, "EnableFirewall")[0] == 0
        if off == 2:
            return "ok"
        rules = []
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, FW_KEY + r"\FirewallRules") as k:
            i = 0
            while True:
                try:
                    v = winreg.EnumValue(k, i)[1]
                except OSError:
                    break
                if isinstance(v, str):
                    rules.append(v)
                i += 1
        return judge_rules(rules, exe or sys.executable)
    except OSError:
        return "unknown"


def firewall_params(exe, netsh):
    """Parameters for cmd.exe. The whole command needs its own pair of quotes: cmd /c drops the first and
    the last one, which without them breaks the line (that was the bug in 1.1.x: no rule was ever added).
    Same network only on public networks; removing old rules first also removes Windows' own block rules."""
    fw = '"%s" advfirewall firewall ' % netsh
    add = fw + 'add rule name="%s" dir=in action=allow program="%s" enable=yes ' % (RULE, exe)
    return '/c "%s & %s & %s && %s"' % (
        fw + 'delete rule name="%s"' % RULE,
        fw + 'delete rule name=all dir=in program="%s"' % exe,
        add + "profile=private,domain", add + "profile=public remoteip=localsubnet")


def allow_through_firewall(exe=None):
    """Asks Windows (one permission prompt) to add the rule. True if it was added."""
    if os.name != "nt":
        return False
    from ctypes import wintypes as w

    class Info(ctypes.Structure):
        _fields_ = [("cbSize", w.DWORD), ("fMask", w.ULONG), ("hwnd", w.HWND), ("lpVerb", w.LPCWSTR),
                    ("lpFile", w.LPCWSTR), ("lpParameters", w.LPCWSTR), ("lpDirectory", w.LPCWSTR), ("nShow", ctypes.c_int),
                    ("hInstApp", w.HINSTANCE), ("lpIDList", ctypes.c_void_p), ("lpClass", w.LPCWSTR), ("hkeyClass", w.HKEY),
                    ("dwHotKey", w.DWORD), ("hIcon", w.HANDLE), ("hProcess", w.HANDLE)]

    sysdir = os.path.join(os.environ.get("SystemRoot", r"C:\Windows"), "System32")
    exe = exe or sys.executable
    if '"' in exe or "%" in exe:
        return False
    i = Info(cbSize=ctypes.sizeof(Info), fMask=0x40, lpVerb="runas", lpFile=os.path.join(sysdir, "cmd.exe"),
             lpParameters=firewall_params(exe, os.path.join(sysdir, "netsh.exe")), nShow=0)
    sh = ctypes.WinDLL("shell32", use_last_error=True)
    if not sh.ShellExecuteExW(ctypes.byref(i)):
        logging.info("Firewall permission was not given (%s)", ctypes.get_last_error())
        return False
    k = ctypes.WinDLL("kernel32")
    k.WaitForSingleObject.argtypes = [w.HANDLE, w.DWORD]
    k.GetExitCodeProcess.argtypes = [w.HANDLE, ctypes.POINTER(w.DWORD)]
    k.CloseHandle.argtypes = [w.HANDLE]
    k.WaitForSingleObject(i.hProcess, 30000)
    code = w.DWORD(1)
    k.GetExitCodeProcess(i.hProcess, ctypes.byref(code))
    k.CloseHandle(i.hProcess)
    logging.info("Firewall rule: exit code %d", code.value)
    return code.value == 0


# ---------------------------------------------------------------------------
# Icon next to the clock + notifications
# ---------------------------------------------------------------------------

WM_DESTROY, WM_CLOSE, WM_NULL = 0x0002, 0x0010, 0x0000
WM_LBUTTONUP, WM_RBUTTONUP, WM_USER, WM_APP = 0x0202, 0x0205, 0x0400, 0x8000
NIN_BALLOONTIMEOUT, NIN_BALLOONUSERCLICK = WM_USER + 4, WM_USER + 5
CB_MSG, WAKE_MSG = WM_APP + 1, WM_APP + 2


class Tray:
    """items: [(label, function)] for the right-click menu; the first one also runs on a normal click."""

    def __init__(self, icon_path, tip, items):
        self.icon_path, self.tip, self.items = icon_path, tip, items
        self.q = queue.Queue()
        self.on_click = None
        self.hwnd = None
        self.ready = threading.Event()

    def start(self):
        if os.name != "nt":
            return False
        threading.Thread(target=self._run_safe, daemon=True, name="tray").start()
        self.ready.wait(5)
        return bool(self.hwnd)

    def notify(self, title, text, on_click=None):
        """Shows a Windows notification. Clicking it runs on_click. False if there is no icon to show it from."""
        if not self.hwnd:
            return False
        self.q.put((title, text, on_click))
        self.u.PostMessageW(self.hwnd, WAKE_MSG, 0, 0)
        return True

    def close(self):
        if self.hwnd:
            self.u.PostMessageW(self.hwnd, WM_CLOSE, 0, 0)

    def _run_safe(self):
        try:
            self._run()
        except Exception:
            logging.exception("tray icon failed")
        finally:
            self.hwnd = None
            self.ready.set()

    @staticmethod
    def _call(fn):
        def go():
            try:
                fn()
            except Exception:
                logging.exception("tray action failed")
        if fn:
            threading.Thread(target=go, daemon=True).start()

    def _run(self):
        from ctypes import wintypes as w
        u = self.u = ctypes.WinDLL("user32", use_last_error=True)
        sh = ctypes.WinDLL("shell32", use_last_error=True)
        k = ctypes.WinDLL("kernel32", use_last_error=True)
        lresult = ctypes.c_ssize_t
        proc_t = ctypes.WINFUNCTYPE(lresult, w.HWND, w.UINT, w.WPARAM, w.LPARAM)

        class WndClass(ctypes.Structure):
            _fields_ = [("style", w.UINT), ("proc", proc_t), ("cls", ctypes.c_int), ("wnd", ctypes.c_int),
                        ("inst", w.HINSTANCE), ("icon", w.HANDLE), ("cursor", w.HANDLE), ("brush", w.HANDLE),
                        ("menu", w.LPCWSTR), ("name", w.LPCWSTR)]

        class Icon(ctypes.Structure):
            _fields_ = [("cbSize", w.DWORD), ("hWnd", w.HWND), ("uID", w.UINT), ("uFlags", w.UINT), ("uCallbackMessage", w.UINT),
                        ("hIcon", w.HANDLE), ("szTip", w.WCHAR * 128), ("dwState", w.DWORD), ("dwStateMask", w.DWORD),
                        ("szInfo", w.WCHAR * 256), ("uVersion", w.UINT), ("szInfoTitle", w.WCHAR * 64),
                        ("dwInfoFlags", w.DWORD), ("guidItem", ctypes.c_byte * 16), ("hBalloonIcon", w.HANDLE)]

        k.GetModuleHandleW.restype = w.HMODULE
        k.GetModuleHandleW.argtypes = [w.LPCWSTR]
        u.DefWindowProcW.restype = lresult
        u.DefWindowProcW.argtypes = [w.HWND, w.UINT, w.WPARAM, w.LPARAM]
        u.RegisterClassW.argtypes = [ctypes.POINTER(WndClass)]
        u.CreateWindowExW.restype = w.HWND
        u.CreateWindowExW.argtypes = [w.DWORD, w.LPCWSTR, w.LPCWSTR, w.DWORD] + [ctypes.c_int] * 4 + \
            [w.HWND, w.HMENU, w.HINSTANCE, w.LPVOID]
        u.LoadImageW.restype = w.HANDLE
        u.LoadImageW.argtypes = [w.HINSTANCE, w.LPCWSTR, w.UINT, ctypes.c_int, ctypes.c_int, w.UINT]
        u.PostMessageW.argtypes = [w.HWND, w.UINT, w.WPARAM, w.LPARAM]
        u.DestroyWindow.argtypes = [w.HWND]
        u.SetForegroundWindow.argtypes = [w.HWND]
        u.CreatePopupMenu.restype = w.HMENU
        u.AppendMenuW.argtypes = [w.HMENU, w.UINT, ctypes.c_size_t, w.LPCWSTR]
        u.TrackPopupMenu.argtypes = [w.HMENU, w.UINT, ctypes.c_int, ctypes.c_int, ctypes.c_int, w.HWND, w.LPVOID]
        u.DestroyMenu.argtypes = [w.HMENU]
        u.GetMessageW.argtypes = [ctypes.POINTER(w.MSG), w.HWND, w.UINT, w.UINT]
        u.TranslateMessage.argtypes = u.DispatchMessageW.argtypes = [ctypes.POINTER(w.MSG)]
        u.RegisterWindowMessageW.argtypes = [w.LPCWSTR]
        sh.Shell_NotifyIconW.argtypes = [w.DWORD, ctypes.POINTER(Icon)]

        taskbar_created = u.RegisterWindowMessageW("TaskbarCreated")
        inst = k.GetModuleHandleW(None)
        load = lambda size: u.LoadImageW(None, self.icon_path, 1, size, size, 0x10)  # IMAGE_ICON, LR_LOADFROMFILE
        small, large = load(16), load(32)

        def data(flags):
            d = Icon(cbSize=ctypes.sizeof(Icon), hWnd=self.hwnd, uID=1, uFlags=flags, uCallbackMessage=CB_MSG,
                     hIcon=small, szTip=self.tip[:127])
            return d

        def add():
            sh.Shell_NotifyIconW(0, ctypes.byref(data(0x7)))  # NIM_ADD: message, icon, tip

        def balloon(title, text, fn):
            d = data(0x17)  # + NIF_INFO
            d.szInfoTitle, d.szInfo = title[:63], text[:255]
            d.dwInfoFlags, d.hBalloonIcon = 0x4 | 0x20, large  # our own, large icon
            self.on_click = fn
            if not sh.Shell_NotifyIconW(1, ctypes.byref(d)):
                add()
                sh.Shell_NotifyIconW(1, ctypes.byref(d))

        def menu():
            m = u.CreatePopupMenu()
            for i, (label, _) in enumerate(self.items):
                u.AppendMenuW(m, 0, i + 1, label)
            p = w.POINT()
            u.GetCursorPos(ctypes.byref(p))
            u.SetForegroundWindow(self.hwnd)   # otherwise the menu stays open when you click elsewhere
            n = u.TrackPopupMenu(m, 0x100 | 0x2, p.x, p.y, 0, self.hwnd, None)  # TPM_RETURNCMD | TPM_RIGHTBUTTON
            u.PostMessageW(self.hwnd, WM_NULL, 0, 0)
            u.DestroyMenu(m)
            if n:
                self._call(self.items[n - 1][1])

        def proc(hwnd, msg, wp, lp):
            try:
                if msg == CB_MSG:
                    if lp == WM_LBUTTONUP:
                        self._call(self.items[0][1])
                    elif lp == WM_RBUTTONUP:
                        menu()
                    elif lp == NIN_BALLOONUSERCLICK:
                        fn, self.on_click = self.on_click, None
                        self._call(fn)
                    return 0
                if msg == WAKE_MSG:
                    while not self.q.empty():
                        balloon(*self.q.get_nowait())
                    return 0
                if msg == taskbar_created:      # Explorer restarted
                    add()
                    return 0
                if msg == WM_CLOSE:
                    u.DestroyWindow(hwnd)
                    return 0
                if msg == WM_DESTROY:
                    sh.Shell_NotifyIconW(2, ctypes.byref(data(0)))
                    u.PostQuitMessage(0)
                    return 0
            except Exception:
                logging.exception("tray message failed")
            return u.DefWindowProcW(hwnd, msg, wp, lp)

        self._proc = proc_t(proc)   # keep a reference: Windows calls it
        wc = WndClass(proc=self._proc, inst=inst, name="TaskBridgeTray")
        u.RegisterClassW(ctypes.byref(wc))
        hwnd = u.CreateWindowExW(0, "TaskBridgeTray", "Task String", 0, 0, 0, 0, 0, None, None, inst, None)
        if not hwnd:
            raise OSError("CreateWindowEx failed: %d" % ctypes.get_last_error())
        self.hwnd = hwnd
        add()
        self.ready.set()
        m = w.MSG()
        while u.GetMessageW(ctypes.byref(m), None, 0, 0) > 0:
            u.TranslateMessage(ctypes.byref(m))
            u.DispatchMessageW(ctypes.byref(m))
