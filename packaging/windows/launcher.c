/*
 * TaskBridge.exe - starts TaskBridge with the Python that the installer put next to it.
 *
 *   TaskBridge.exe                start the hub in the background (if needed) and open the app
 *   TaskBridge.exe --background   start the hub in the background; open the app only per settings
 *                                 (used at sign-in and on unlock/wake)
 *   TaskBridge.exe --stop         stop the hub (exit code 0 = stopped or not running, 3 = another copy)
 *   TaskBridge.exe <other args>   passed to hub\server.py as they are
 *
 * Runs "<this folder>\python\pythonw.exe <this folder>\hub\server.py ..." without a console window,
 * waits for it and returns its exit code. Build: see scripts/build/build_windows.py.
 */
#define WIN32_LEAN_AND_MEAN
#ifndef UNICODE
#define UNICODE
#endif
#ifndef _UNICODE
#define _UNICODE
#endif
#include <windows.h>
#include <shellapi.h>
#include <wchar.h>

#define CMD_MAX 32768

static void fail(const wchar_t *msg) {
    MessageBoxW(NULL, msg, L"TaskBridge", MB_OK | MB_ICONERROR);
}

static const wchar_t *after_program_name(const wchar_t *cmd) {
    /* Skip argv[0] in the raw command line, the same way the C runtime does. */
    if (*cmd == L'"') {
        cmd++;
        while (*cmd && *cmd != L'"') cmd++;
        if (*cmd == L'"') cmd++;
    } else {
        while (*cmd && *cmd != L' ' && *cmd != L'\t') cmd++;
    }
    while (*cmd == L' ' || *cmd == L'\t') cmd++;
    return cmd;
}

int WINAPI wWinMain(HINSTANCE inst, HINSTANCE prev, PWSTR unused, int show) {
    static wchar_t dir[MAX_PATH], py[MAX_PATH], script[MAX_PATH], cmd[CMD_MAX];
    (void)inst; (void)prev; (void)unused; (void)show;

    DWORD n = GetModuleFileNameW(NULL, dir, MAX_PATH);
    if (n == 0 || n >= MAX_PATH) { fail(L"Could not find the TaskBridge folder."); return 2; }
    wchar_t *slash = wcsrchr(dir, L'\\');
    if (slash) *slash = 0;

    if (_snwprintf(py, MAX_PATH, L"%ls\\python\\pythonw.exe", dir) < 0 ||
        _snwprintf(script, MAX_PATH, L"%ls\\hub\\server.py", dir) < 0) {
        fail(L"The TaskBridge folder path is too long.");
        return 2;
    }
    if (GetFileAttributesW(py) == INVALID_FILE_ATTRIBUTES || GetFileAttributesW(script) == INVALID_FILE_ATTRIBUTES) {
        fail(L"TaskBridge is incomplete (python\\pythonw.exe or hub\\server.py is missing).\n\n"
             L"Please run the TaskBridge installer again.");
        return 2;
    }

    int argc = 0;
    LPWSTR *argv = CommandLineToArgvW(GetCommandLineW(), &argc);
    const wchar_t *rest = after_program_name(GetCommandLineW());
    const wchar_t *args;
    if (argc <= 1) {
        args = L"--detach --open";
    } else if (argc == 2 && wcscmp(argv[1], L"--background") == 0) {
        args = L"--detach";
    } else {
        args = rest;
    }
    if (_snwprintf(cmd, CMD_MAX, L"\"%ls\" \"%ls\" %ls", py, script, args) < 0) {
        fail(L"The command line is too long.");
        return 2;
    }
    if (argv) LocalFree(argv);

    STARTUPINFOW si;
    PROCESS_INFORMATION pi;
    ZeroMemory(&si, sizeof si);
    si.cb = sizeof si;
    ZeroMemory(&pi, sizeof pi);
    if (!CreateProcessW(py, cmd, NULL, NULL, FALSE, CREATE_NO_WINDOW, NULL, dir, &si, &pi)) {
        fail(L"Could not start TaskBridge's Python. Please run the TaskBridge installer again.");
        return 2;
    }
    WaitForSingleObject(pi.hProcess, INFINITE);
    DWORD code = 1;
    GetExitCodeProcess(pi.hProcess, &code);
    CloseHandle(pi.hThread);
    CloseHandle(pi.hProcess);
    return (int)code;
}
