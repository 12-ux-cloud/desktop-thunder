using System;
using System.Runtime.InteropServices;

internal static class RestoreDesktopIcons
{
    private const int SW_SHOW = 5;
    private const uint RDW_INVALIDATE = 0x0001;
    private const uint RDW_ALLCHILDREN = 0x0080;
    private const uint RDW_UPDATENOW = 0x0100;

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindow(string className, string windowName);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string className, string windowName);

    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr window, int command);

    [DllImport("user32.dll")]
    private static extern bool UpdateWindow(IntPtr window);

    [DllImport("user32.dll")]
    private static extern bool RedrawWindow(IntPtr window, IntPtr rect, IntPtr region, uint flags);

    private static IntPtr FindDesktopListView()
    {
        IntPtr progman = FindWindow("Progman", null);
        IntPtr view = FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);

        if (view == IntPtr.Zero)
        {
            IntPtr worker = IntPtr.Zero;
            while ((worker = FindWindowEx(IntPtr.Zero, worker, "WorkerW", null)) != IntPtr.Zero)
            {
                view = FindWindowEx(worker, IntPtr.Zero, "SHELLDLL_DefView", null);
                if (view != IntPtr.Zero)
                {
                    break;
                }
            }
        }

        if (view == IntPtr.Zero)
        {
            return IntPtr.Zero;
        }

        IntPtr listView = FindWindowEx(view, IntPtr.Zero, "SysListView32", "FolderView");
        if (listView == IntPtr.Zero)
        {
            listView = FindWindowEx(view, IntPtr.Zero, "SysListView32", null);
        }

        return listView;
    }

    private static int Main()
    {
        IntPtr listView = FindDesktopListView();
        if (listView == IntPtr.Zero)
        {
            return 1;
        }

        ShowWindow(listView, SW_SHOW);
        UpdateWindow(listView);
        RedrawWindow(listView, IntPtr.Zero, IntPtr.Zero, RDW_INVALIDATE | RDW_ALLCHILDREN | RDW_UPDATENOW);
        return 0;
    }
}
