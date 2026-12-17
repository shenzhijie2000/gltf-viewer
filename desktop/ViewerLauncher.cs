using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Linq;
using System.Collections.Generic;
using System.Threading;

internal static class ViewerLauncher
{
    [STAThread]
    private static int Main(string[] args)
    {
        try
        {
            var assembly = Assembly.GetExecutingAssembly();
            string cache = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "LocalGLBViewer", assembly.ManifestModule.ModuleVersionId.ToString("N"));
            Directory.CreateDirectory(cache);
            string page = Path.Combine(cache, "viewer.html");
            if (!File.Exists(page))
            {
                string temp = Path.Combine(cache, Path.GetRandomFileName());
                try
                {
                    using (var input = assembly.GetManifestResourceStream("viewer.html"))
                    using (var output = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                        input.CopyTo(output);
                    try { File.Move(temp, page); }
                    catch (IOException) { if (!File.Exists(page)) throw; }
                }
                finally { if (File.Exists(temp)) File.Delete(temp); }
            }

            string url = new Uri(page).AbsoluteUri;
            if (args.Length > 0)
            {
                string[] paths = args.Select(Path.GetFullPath).ToArray();
                if (!paths.All(File.Exists) || paths.Count(p => new[] { ".glb", ".gltf" }.Contains(Path.GetExtension(p), StringComparer.OrdinalIgnoreCase)) != 1)
                    throw new ArgumentException("请拖入一个 GLB 或 glTF 模型；外置 .bin 和贴图可一起拖入。");
                ServeSelection(page, paths);
                return 0;
            }
            Launch(url);
            return 0;
        }
        catch (Exception ex)
        {
            MessageBox.Show(ex.Message, "GLB 查看器 · 启动失败", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    // Serve only the explicitly dropped files. No model copies, directory listing or permanent listener.
    private static void ServeSelection(string page, string[] paths)
    {
        var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        try
        {
            string prefix = "/" + Guid.NewGuid().ToString("N") + "/";
            string origin = "http://127.0.0.1:" + ((IPEndPoint)listener.LocalEndpoint).Port;
            var routes = new Dictionary<string,string> { {prefix + "viewer", page} };
            for (int i=0; i<paths.Length; i++) routes.Add(prefix + i, paths[i]);
            var pending = new HashSet<string>(routes.Keys);
            Launch(origin + prefix + "viewer#open=" + string.Join("&", paths.Select(p => Uri.EscapeDataString(Path.GetFileName(p)))));
            var idle = Stopwatch.StartNew();
            while (pending.Count > 0 && idle.Elapsed < TimeSpan.FromMinutes(2))
            {
                if (!listener.Pending()) { Thread.Sleep(30); continue; }
                using (TcpClient client = listener.AcceptTcpClient())
                try
                {
                    client.ReceiveTimeout = 2500; client.SendTimeout = 30000;
                    using (var stream = client.GetStream())
                    {
                        var header = new StringBuilder();
                        for (int c; header.Length < 16384 && (c=stream.ReadByte()) >= 0; )
                        {
                            header.Append((char)c); int n=header.Length;
                            if(n>=4 && header[n-4]=='\r' && header[n-3]=='\n' && header[n-2]=='\r' && header[n-1]=='\n') break;
                        }
                        string[] req = header.ToString().Split('\n')[0].Trim().Split(' ');
                        string file; bool ok = req.Length==3 && req[0]=="GET" && routes.ContainsKey(req[1]);
                        if (!ok) { Send(stream,"HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n"); continue; }
                        file=routes[req[1]];
                        using (var input = File.OpenRead(file))
                        {
                            string type=req[1]==prefix+"viewer"?"text/html; charset=utf-8":"application/octet-stream";
                            Send(stream,"HTTP/1.1 200 OK\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\nContent-Type: "+type+"\r\nContent-Length: "+input.Length+"\r\n\r\n");
                            input.CopyTo(stream);
                        }
                        pending.Remove(req[1]); idle.Restart();
                    }
                } catch (IOException) { /* Browser disconnected; allow its retry. */ }
            }
        } finally { listener.Stop(); }
    }
    private static void Send(Stream stream,string text) { byte[] bytes=Encoding.ASCII.GetBytes(text);stream.Write(bytes,0,bytes.Length); }
    private static void Launch(string url)
    {
            foreach (string browser in new[] { @"Microsoft\Edge\Application\msedge.exe", @"Google\Chrome\Application\chrome.exe" })
                foreach (var folder in new[] { Environment.SpecialFolder.ProgramFilesX86, Environment.SpecialFolder.ProgramFiles, Environment.SpecialFolder.LocalApplicationData })
                {
                    string exe = Path.Combine(Environment.GetFolderPath(folder), browser);
                    if (!File.Exists(exe)) continue;
                    Process.Start(new ProcessStartInfo(exe, "--app=\"" + url + "\"") { UseShellExecute = false });
                    return;
                }
            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
    }
}
