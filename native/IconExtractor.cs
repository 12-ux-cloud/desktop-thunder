using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

internal static class IconExtractor
{
    private const uint SHGFI_ICON = 0x000000100;
    private const uint SHGFI_LARGEICON = 0x000000000;

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct SHFILEINFO
    {
        public IntPtr hIcon;
        public int iIcon;
        public uint dwAttributes;

        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
        public string szDisplayName;

        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 80)]
        public string szTypeName;
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr SHGetFileInfo(
        string path,
        uint fileAttributes,
        ref SHFILEINFO fileInfo,
        uint fileInfoSize,
        uint flags);

    [DllImport("user32.dll")]
    private static extern bool DestroyIcon(IntPtr icon);

    private static bool HasUsefulContent(Bitmap bitmap)
    {
        int nonTransparent = 0;
        int nonWhite = 0;
        for (int y = 0; y < bitmap.Height; y++)
        {
            for (int x = 0; x < bitmap.Width; x++)
            {
                Color color = bitmap.GetPixel(x, y);
                if (color.A <= 8)
                {
                    continue;
                }

                nonTransparent++;
                if (color.R < 244 || color.G < 244 || color.B < 244)
                {
                    nonWhite++;
                }
            }
        }

        return nonTransparent > 20 && (double)nonWhite / nonTransparent > 0.3;
    }

    private static string NormalizeIconLocation(string value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        string normalized = Environment.ExpandEnvironmentVariables(value.Trim().Trim('"'));
        int comma = normalized.LastIndexOf(',');
        if (comma > 2)
        {
            int iconIndex;
            if (int.TryParse(normalized.Substring(comma + 1), out iconIndex))
            {
                normalized = normalized.Substring(0, comma).Trim().Trim('"');
            }
        }

        return normalized;
    }

    private static string ResolvePath(string path)
    {
        string extension = Path.GetExtension(path).ToLowerInvariant();
        if (extension == ".lnk")
        {
            try
            {
                Type shellType = Type.GetTypeFromProgID("WScript.Shell");
                dynamic shell = Activator.CreateInstance(shellType);
                dynamic shortcut = shell.CreateShortcut(path);
                string iconPath = NormalizeIconLocation((string)shortcut.IconLocation);
                string targetPath = NormalizeIconLocation((string)shortcut.TargetPath);

                if (!string.IsNullOrWhiteSpace(iconPath)
                    && (File.Exists(iconPath) || Directory.Exists(iconPath)))
                {
                    return iconPath;
                }
                if (!string.IsNullOrWhiteSpace(targetPath)
                    && (File.Exists(targetPath) || Directory.Exists(targetPath)))
                {
                    return targetPath;
                }
            }
            catch
            {
            }
        }
        else if (extension == ".url")
        {
            try
            {
                foreach (string line in File.ReadAllLines(path))
                {
                    if (!line.StartsWith("IconFile=", StringComparison.OrdinalIgnoreCase))
                    {
                        continue;
                    }

                    string iconPath = NormalizeIconLocation(line.Substring("IconFile=".Length));
                    if (!string.IsNullOrWhiteSpace(iconPath)
                        && (File.Exists(iconPath) || Directory.Exists(iconPath)))
                    {
                        return iconPath;
                    }
                }
            }
            catch
            {
            }
        }

        return path;
    }

    private static string ExtractIcon(string path)
    {
        if (string.IsNullOrWhiteSpace(path))
        {
            return null;
        }

        SHFILEINFO info = new SHFILEINFO();
        string resolvedPath = ResolvePath(path);
        IntPtr result = SHGetFileInfo(
            resolvedPath,
            0,
            ref info,
            (uint)Marshal.SizeOf(typeof(SHFILEINFO)),
            SHGFI_ICON | SHGFI_LARGEICON);

        if (result == IntPtr.Zero || info.hIcon == IntPtr.Zero)
        {
            return null;
        }

        try
        {
            using (Icon icon = (Icon)Icon.FromHandle(info.hIcon).Clone())
            using (Bitmap bitmap = icon.ToBitmap())
            using (MemoryStream stream = new MemoryStream())
            {
                if (!HasUsefulContent(bitmap))
                {
                    return null;
                }
                bitmap.Save(stream, ImageFormat.Png);
                return Convert.ToBase64String(stream.ToArray());
            }
        }
        finally
        {
            DestroyIcon(info.hIcon);
        }
    }

    private static void Main()
    {
        Console.OutputEncoding = Encoding.UTF8;
        Console.InputEncoding = Encoding.UTF8;
        Console.WriteLine("READY");

        string line;
        while ((line = Console.ReadLine()) != null)
        {
            if (line == "QUIT")
            {
                break;
            }

            if (!line.StartsWith("ICON ", StringComparison.Ordinal))
            {
                continue;
            }

            string[] parts = line.Split(new[] { ' ' }, 3, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length < 3)
            {
                continue;
            }

            string id = parts[1];
            string path;
            try
            {
                path = Encoding.UTF8.GetString(Convert.FromBase64String(parts[2]));
            }
            catch
            {
                Console.WriteLine("NULL " + id);
                continue;
            }

            try
            {
                string encoded = ExtractIcon(path);
                Console.WriteLine(encoded == null ? "NULL " + id : "IMAGE " + id + " " + encoded);
            }
            catch
            {
                Console.WriteLine("NULL " + id);
            }
        }
    }
}
