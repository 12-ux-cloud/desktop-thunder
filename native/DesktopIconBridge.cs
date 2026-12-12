using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

internal static class DesktopIconBridge
{
    private const uint LVM_FIRST = 0x1000;
    private const uint LVM_GETITEMCOUNT = LVM_FIRST + 4;
    private const uint LVM_GETITEMPOSITION = LVM_FIRST + 16;
    private const uint LVM_GETITEMTEXTW = LVM_FIRST + 115;

    private const uint PROCESS_VM_OPERATION = 0x0008;
    private const uint PROCESS_VM_READ = 0x0010;
    private const uint PROCESS_VM_WRITE = 0x0020;
    private const uint PROCESS_QUERY_INFORMATION = 0x0400;
    private const uint MEM_COMMIT = 0x1000;
    private const uint MEM_RELEASE = 0x8000;
    private const uint PAGE_READWRITE = 0x04;

    private const int SW_HIDE = 0;
    private const int SW_SHOW = 5;
    private const uint RDW_INVALIDATE = 0x0001;
    private const uint RDW_ALLCHILDREN = 0x0080;
    private const uint RDW_UPDATENOW = 0x0100;
    private const uint SWP_SHOWWINDOW = 0x0040;
    private const uint SWP_NOACTIVATE = 0x0010;

    private static IntPtr _listView = IntPtr.Zero;
    private static bool _iconsHidden;

    [StructLayout(LayoutKind.Sequential)]
    private struct Point
    {
        public int X;
        public int Y;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct ListViewItem
    {
        public uint Mask;
        public int Item;
        public int SubItem;
        public uint State;
        public uint StateMask;
        public IntPtr Text;
        public int TextLength;
        public int Image;
        public IntPtr Param;
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindow(string className, string windowName);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string className, string windowName);

    [DllImport("user32.dll")]
    private static extern IntPtr SendMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);

    [DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr window, int command);

    [DllImport("user32.dll")]
    private static extern bool UpdateWindow(IntPtr window);

    [DllImport("user32.dll")]
    private static extern bool RedrawWindow(IntPtr window, IntPtr rect, IntPtr region, uint flags);

    [DllImport("user32.dll")]
    private static extern bool SetWindowPos(
        IntPtr window,
        IntPtr insertAfter,
        int x,
        int y,
        int width,
        int height,
        uint flags);

    [DllImport("user32.dll")]
    private static extern bool SetProcessDPIAware();

    [DllImport("kernel32.dll")]
    private static extern IntPtr OpenProcess(uint access, bool inheritHandle, uint processId);

    [DllImport("kernel32.dll")]
    private static extern IntPtr VirtualAllocEx(IntPtr process, IntPtr address, UIntPtr size, uint allocationType, uint protect);

    [DllImport("kernel32.dll")]
    private static extern bool VirtualFreeEx(IntPtr process, IntPtr address, UIntPtr size, uint freeType);

    [DllImport("kernel32.dll")]
    private static extern bool ReadProcessMemory(IntPtr process, IntPtr address, IntPtr buffer, UIntPtr size, out UIntPtr bytesRead);

    [DllImport("kernel32.dll")]
    private static extern bool WriteProcessMemory(IntPtr process, IntPtr address, IntPtr buffer, UIntPtr size, out UIntPtr bytesWritten);

    [DllImport("kernel32.dll")]
    private static extern bool CloseHandle(IntPtr handle);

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

    private static IntPtr GetListView()
    {
        if (_listView != IntPtr.Zero)
        {
            return _listView;
        }

        for (int attempt = 0; attempt < 20; attempt++)
        {
            _listView = FindDesktopListView();
            if (_listView != IntPtr.Zero)
            {
                return _listView;
            }

            Thread.Sleep(100);
        }

        return IntPtr.Zero;
    }

    private static void HideIcons()
    {
        IntPtr listView = GetListView();
        if (listView == IntPtr.Zero)
        {
            Console.WriteLine("ERR desktop-list-not-found");
            return;
        }

        if (!_iconsHidden)
        {
            ShowWindow(listView, SW_HIDE);
            _iconsHidden = true;
        }

        Console.WriteLine("OK HIDE");
    }

    private static void ShowIcons()
    {
        if (!_iconsHidden || _listView == IntPtr.Zero)
        {
            _iconsHidden = false;
            return;
        }

        ShowWindow(_listView, SW_SHOW);
        UpdateWindow(_listView);
        RedrawWindow(_listView, IntPtr.Zero, IntPtr.Zero, RDW_INVALIDATE | RDW_ALLCHILDREN | RDW_UPDATENOW);
        _iconsHidden = false;
    }

    private static void DumpIcons()
    {
        IntPtr listView = GetListView();
        if (listView == IntPtr.Zero)
        {
            Console.WriteLine("ERR desktop-list-not-found");
            return;
        }

        int count = SendMessage(listView, LVM_GETITEMCOUNT, IntPtr.Zero, IntPtr.Zero).ToInt32();
        Console.WriteLine("READY " + count);

        uint processId;
        GetWindowThreadProcessId(listView, out processId);
        IntPtr process = OpenProcess(
            PROCESS_VM_OPERATION | PROCESS_VM_READ | PROCESS_VM_WRITE | PROCESS_QUERY_INFORMATION,
            false,
            processId);

        if (process == IntPtr.Zero)
        {
            Console.WriteLine("END");
            return;
        }

        IntPtr remote = VirtualAllocEx(process, IntPtr.Zero, (UIntPtr)4096, MEM_COMMIT, PAGE_READWRITE);
        if (remote == IntPtr.Zero)
        {
            CloseHandle(process);
            Console.WriteLine("END");
            return;
        }

        try
        {
            for (int index = 0; index < count; index++)
            {
                Point point;
                ReadItemPoint(listView, process, remote, index, out point);
                string label = ReadItemLabel(listView, process, remote, index);
                string encoded = Convert.ToBase64String(Encoding.UTF8.GetBytes(label));
                Console.WriteLine("ICON " + index + " " + point.X + " " + point.Y + " " + encoded);
            }
        }
        finally
        {
            VirtualFreeEx(process, remote, UIntPtr.Zero, MEM_RELEASE);
            CloseHandle(process);
        }

        Console.WriteLine("END");
    }

    private static void CoverWindow(string[] parts)
    {
        if (parts.Length < 6)
        {
            Console.WriteLine("ERR invalid-window-command");
            return;
        }

        long rawHandle;
        int x;
        int y;
        int width;
        int height;
        if (
            !long.TryParse(parts[1], out rawHandle)
            || !int.TryParse(parts[2], out x)
            || !int.TryParse(parts[3], out y)
            || !int.TryParse(parts[4], out width)
            || !int.TryParse(parts[5], out height)
        )
        {
            Console.WriteLine("ERR invalid-window-values");
            return;
        }

        IntPtr window = new IntPtr(rawHandle);
        bool result = SetWindowPos(
            window,
            new IntPtr(-1),
            x,
            y,
            width,
            height,
            SWP_SHOWWINDOW | SWP_NOACTIVATE);
        Console.WriteLine(result ? "OK WINDOW" : "ERR set-window-pos");
    }

    private static void ReadItemPoint(IntPtr listView, IntPtr process, IntPtr remote, int index, out Point point)
    {
        point = new Point();
        SendMessage(listView, LVM_GETITEMPOSITION, (IntPtr)index, remote);

        IntPtr local = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(Point)));
        try
        {
            UIntPtr read;
            if (ReadProcessMemory(process, remote, local, (UIntPtr)Marshal.SizeOf(typeof(Point)), out read))
            {
                point = (Point)Marshal.PtrToStructure(local, typeof(Point));
            }
        }
        finally
        {
            Marshal.FreeHGlobal(local);
        }
    }

    private static string ReadItemLabel(IntPtr listView, IntPtr process, IntPtr remote, int index)
    {
        const int textOffset = 256;
        const int textLength = 260;
        int itemSize = Marshal.SizeOf(typeof(ListViewItem));

        ListViewItem item = new ListViewItem();
        item.Mask = 0x0001;
        item.Item = index;
        item.SubItem = 0;
        item.Text = IntPtr.Add(remote, textOffset);
        item.TextLength = textLength;

        IntPtr localItem = Marshal.AllocHGlobal(itemSize);
        try
        {
            Marshal.StructureToPtr(item, localItem, false);
            UIntPtr written;
            UIntPtr read;
            WriteProcessMemory(process, remote, localItem, (UIntPtr)itemSize, out written);
            SendMessage(listView, LVM_GETITEMTEXTW, (IntPtr)index, remote);

            IntPtr localText = Marshal.AllocHGlobal(textLength * 2);
            try
            {
                ReadProcessMemory(process, IntPtr.Add(remote, textOffset), localText, (UIntPtr)(textLength * 2), out read);
                return Marshal.PtrToStringUni(localText) ?? string.Empty;
            }
            finally
            {
                Marshal.FreeHGlobal(localText);
            }
        }
        finally
        {
            Marshal.FreeHGlobal(localItem);
        }
    }

    private static void Main()
    {
        Console.OutputEncoding = Encoding.UTF8;
        Console.InputEncoding = Encoding.UTF8;
        SetProcessDPIAware();
        AppDomain.CurrentDomain.ProcessExit += delegate { ShowIcons(); };

        DumpIcons();

        string line;
        while ((line = Console.ReadLine()) != null)
        {
            line = line.Trim();
            if (line == "HIDE")
            {
                HideIcons();
            }
            else if (line == "SHOW")
            {
                ShowIcons();
                Console.WriteLine("OK SHOW");
            }
            else if (line == "REFRESH")
            {
                _listView = IntPtr.Zero;
                DumpIcons();
            }
            else if (line == "PING")
            {
                Console.WriteLine("OK PONG");
            }
            else if (line.StartsWith("WINDOW ", StringComparison.Ordinal))
            {
                CoverWindow(line.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries));
            }
            else if (line == "QUIT")
            {
                break;
            }
        }

        ShowIcons();
    }
}
