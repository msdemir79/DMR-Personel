using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace DmrPersonel
{
    internal static class Program
    {
        internal static string AppDir;
        internal static string BaseFolder;
        internal static string DataDir;
        internal static string LogDir;
        internal static string LogFile;
        internal static string PortFile;

        private static bool HasArg(string[] args, string name)
        {
            foreach (string a in args) if (string.Equals(a, name, StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }

        [STAThread]
        private static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            InitializePaths();

            if (HasArg(args, "--open-data")) { OpenFolder(DataDir); return; }
            if (HasArg(args, "--open-log")) { OpenLog(); return; }

            int updateIndex = IndexOfArg(args, "--update");
            if (updateIndex >= 0)
            {
                string setupPath = updateIndex + 1 < args.Length ? (args[updateIndex + 1] ?? "").Trim().Trim('"') : "";
                string newVersion = updateIndex + 2 < args.Length ? (args[updateIndex + 2] ?? "").Trim().Trim('"') : "";
                if (setupPath.Length == 0)
                {
                    MessageBox.Show("Güncelleme başlatılamadı: kurulum dosyası yolu belirtilmedi.\n\nGünlük: " + LogFile, "DMR-Personel Güncelleme", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    return;
                }
                RunUpdateMode(setupPath, newVersion);
                return;
            }

            bool createdNew;
            using (Mutex mutex = new Mutex(true, "Local\\DMR-Personel-Tray-Mutex", out createdNew))
            {
                if (!createdNew)
                {
                    OpenExistingInstance();
                    return;
                }
                try { Directory.CreateDirectory(DataDir); Directory.CreateDirectory(LogDir); }
                catch (Exception ex) { MessageBox.Show("DMR-Personel veri klasörü oluşturulamadı:\n" + ex.Message, "DMR-Personel", MessageBoxButtons.OK, MessageBoxIcon.Error); return; }

                using (TrayContext context = new TrayContext(HasArg(args, "--background")))
                {
                    Application.Run(context);
                }
                try { mutex.ReleaseMutex(); } catch { }
            }
        }

        private static void InitializePaths()
        {
            AppDir = Path.GetDirectoryName(Application.ExecutablePath);
            ComputeStoragePaths();
        }

        private static void ComputeStoragePaths()
        {
            string envData = Environment.GetEnvironmentVariable("DMR_DATA_DIR");
            if (!string.IsNullOrEmpty(envData))
            {
                DataDir = envData;
                BaseFolder = Directory.GetParent(DataDir).FullName;
            }
            else if (File.Exists(Path.Combine(AppDir, "portable.flag")))
            {
                BaseFolder = AppDir;
                DataDir = Path.Combine(AppDir, "data");
            }
            else
            {
                BaseFolder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DMR-Personel");
                DataDir = Path.Combine(BaseFolder, "data");
            }
            LogDir = Path.Combine(BaseFolder, "logs");
            LogFile = Path.Combine(LogDir, "server.log");
            PortFile = Path.Combine(BaseFolder, "port.txt");
        }

        private static int IndexOfArg(string[] args, string name)
        {
            for (int i = 0; i < args.Length; i++) if (string.Equals(args[i], name, StringComparison.OrdinalIgnoreCase)) return i;
            return -1;
        }

        private static string QuoteArgument(string value)
        {
            if (value == null) value = "";
            StringBuilder sb = new StringBuilder();
            sb.Append('"');
            int backslashes = 0;
            foreach (char c in value)
            {
                if (c == '\\') { backslashes++; continue; }
                if (c == '"')
                {
                    sb.Append('\\', backslashes * 2 + 1);
                    sb.Append('"');
                    backslashes = 0;
                    continue;
                }
                if (backslashes > 0) { sb.Append('\\', backslashes); backslashes = 0; }
                sb.Append(c);
            }
            if (backslashes > 0) sb.Append('\\', backslashes * 2);
            sb.Append('"');
            return sb.ToString();
        }

        private static bool IsUnderDirectory(string filePath, string directory)
        {
            try
            {
                string dir = Path.GetFullPath(directory).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar) + Path.DirectorySeparatorChar;
                return Path.GetFullPath(filePath).StartsWith(dir, StringComparison.OrdinalIgnoreCase);
            }
            catch { return false; }
        }

        private static string TempUpdateRoot
        {
            get { return Path.Combine(Path.GetTempPath(), "DMR-Personel-Update"); }
        }

        // Önceki güncellemelerden kalan (artık çalışmayan) geçici güncelleyici kopyalarını temizlemeyi dener.
        private static void TryCleanupStaleRunners()
        {
            try
            {
                string root = TempUpdateRoot;
                if (!Directory.Exists(root)) return;
                foreach (string dir in Directory.GetDirectories(root))
                {
                    try { Directory.Delete(dir, true); } catch { }
                }
                try { if (Directory.GetFileSystemEntries(root).Length == 0) Directory.Delete(root); } catch { }
            }
            catch { }
        }

        // Bu süreç (geçici kopyadan çalışan güncelleyici) çıktıktan hemen sonra kendi geçici klasörünü silmeyi dener.
        private static void ScheduleTempCleanup(string runnerDirectory)
        {
            try
            {
                string root = Path.GetFullPath(TempUpdateRoot).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
                string dir = string.IsNullOrEmpty(runnerDirectory) ? "" : Path.GetFullPath(runnerDirectory).TrimEnd(Path.DirectorySeparatorChar);
                if (dir.Length == 0 || !dir.StartsWith(root, StringComparison.OrdinalIgnoreCase)) return;
                if (!Directory.Exists(dir)) return;
                string script = "ping -n 3 127.0.0.1 >nul & rmdir /s /q \"" + dir.Replace("%", "%%") + "\"";
                ProcessStartInfo psi = new ProcessStartInfo("cmd.exe", "/d /s /c \"" + script + "\"");
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                psi.WindowStyle = ProcessWindowStyle.Hidden;
                Process.Start(psi);
            }
            catch { }
        }

        private static void RunUpdateMode(string setupPath, string newVersion)
        {
            string runnerAppDir = Environment.GetEnvironmentVariable("DMR_UPDATE_APP_DIR");
            bool isTempRunner = !string.IsNullOrEmpty(runnerAppDir) && IsUnderDirectory(Application.ExecutablePath, TempUpdateRoot);

            if (!isTempRunner)
            {
                // Inno Setup, çalışan {app}\DMR-Personel.exe dosyasının üzerine yazamaz. Güncelleyiciyi
                // geçici bir kopyadan aynı argümanlarla başlatıp hemen çıkıyoruz; kurulum sırasında
                // AppDir'deki exe kilitli kalmaz. Gerçek kurulum klasörü env ile kopyaya aktarılır.
                try
                {
                    TryCleanupStaleRunners();
                    string tempDir = Path.Combine(TempUpdateRoot, Guid.NewGuid().ToString("N"));
                    Directory.CreateDirectory(tempDir);
                    string tempExe = Path.Combine(tempDir, "DMR-Personel.exe");
                    File.Copy(Application.ExecutablePath, tempExe, true);
                    ProcessStartInfo psi = new ProcessStartInfo(tempExe, "--update " + QuoteArgument(setupPath) + " " + QuoteArgument(newVersion));
                    psi.UseShellExecute = false;
                    psi.CreateNoWindow = true;
                    psi.WorkingDirectory = tempDir;
                    psi.EnvironmentVariables["DMR_UPDATE_APP_DIR"] = AppDir;
                    Process.Start(psi);
                }
                catch (Exception ex)
                {
                    MessageBox.Show("Güncelleme başlatılamadı:\n" + ex.Message + "\n\nGünlük: " + LogFile, "DMR-Personel Güncelleme", MessageBoxButtons.OK, MessageBoxIcon.Error);
                    try
                    {
                        // Eski tray, update.flag sayesinde sessizce kapanır. Bayrağı temizleyip mevcut uygulamayı yeniden başlatmayı dene.
                        for (int i = 0; i < 40 && IsTrayMutexHeld(); i++) Thread.Sleep(250);
                        try { string flag = Path.Combine(BaseFolder, "update.flag"); if (File.Exists(flag)) File.Delete(flag); } catch { }
                        if (!IsTrayMutexHeld())
                        {
                            string launcher = Path.Combine(AppDir, "DMR-Personel.exe");
                            if (File.Exists(launcher))
                            {
                                ProcessStartInfo restart = new ProcessStartInfo(launcher);
                                restart.UseShellExecute = false;
                                restart.WorkingDirectory = AppDir;
                                Process.Start(restart);
                            }
                        }
                    }
                    catch { }
                }
                return;
            }

            // Yalnız --update modundaki geçici kopyada: AppDir gerçek kurulum klasörüne döner,
            // veri/günlük/port yolları normal kurallarla (DMR_DATA_DIR dahil) yeniden hesaplanır.
            AppDir = runnerAppDir;
            ComputeStoragePaths();
            try
            {
                using (UpdateForm form = new UpdateForm(setupPath, newVersion))
                {
                    Application.Run(form);
                }
            }
            finally
            {
                ScheduleTempCleanup(Path.GetDirectoryName(Application.ExecutablePath));
            }
        }

        internal static bool IsUpdatePending()
        {
            try { return File.Exists(Path.Combine(BaseFolder, "update.flag")); }
            catch { return false; }
        }

        internal static bool IsTrayMutexHeld()
        {
            try
            {
                using (Mutex mutex = Mutex.OpenExisting("Local\\DMR-Personel-Tray-Mutex"))
                {
                    return true;
                }
            }
            catch (WaitHandleCannotBeOpenedException) { return false; }
            catch (UnauthorizedAccessException) { return true; }
            catch { return true; }
        }

        internal static bool IsPortFree(int port)
        {
            TcpListener listener = null;
            try
            {
                listener = new TcpListener(IPAddress.Loopback, port);
                listener.Start();
                return true;
            }
            catch { return false; }
            finally { if (listener != null) try { listener.Stop(); } catch { } }
        }

        internal static bool CanConnect(int port)
        {
            try
            {
                using (TcpClient client = new TcpClient())
                {
                    IAsyncResult ar = client.BeginConnect(IPAddress.Loopback, port, null, null);
                    if (!ar.AsyncWaitHandle.WaitOne(250)) return false;
                    client.EndConnect(ar);
                    return true;
                }
            }
            catch { return false; }
        }

        internal static void OpenFolder(string folder)
        {
            try { Directory.CreateDirectory(folder); Process.Start("explorer.exe", "\"" + folder + "\""); }
            catch (Exception ex) { MessageBox.Show("Klasör açılamadı:\n" + ex.Message, "DMR-Personel", MessageBoxButtons.OK, MessageBoxIcon.Warning); }
        }

        private static void OpenLog()
        {
            try
            {
                Directory.CreateDirectory(LogDir);
                if (File.Exists(LogFile)) Process.Start("notepad.exe", "\"" + LogFile + "\"");
                else OpenFolder(LogDir);
            }
            catch (Exception ex) { MessageBox.Show(ex.Message, "DMR-Personel", MessageBoxButtons.OK, MessageBoxIcon.Warning); }
        }

        private static void OpenExistingInstance()
        {
            int port = 1510;
            try { if (File.Exists(PortFile)) { int p; if (int.TryParse(File.ReadAllText(PortFile).Trim(), out p)) port = p; } }
            catch { }
            for (int i = 0; i < 30; i++) { if (CanConnect(port)) break; Thread.Sleep(200); }
            try { Process.Start(new ProcessStartInfo("http://localhost:" + port + "/") { UseShellExecute = true }); }
            catch { }
        }
    }

    internal sealed class TrayContext : ApplicationContext
    {
        private readonly NotifyIcon tray;
        private readonly System.Windows.Forms.Timer timer;
        private Process server;
        private int port;
        private bool stopping;
        private readonly object logLock = new object();

        internal TrayContext(bool background)
        {
            try { StartServer(); }
            catch (Exception ex)
            {
                MessageBox.Show("DMR-Personel başlatılamadı.\n\n" + ex.Message + "\n\nGünlük: " + Program.LogFile, "DMR-Personel", MessageBoxButtons.OK, MessageBoxIcon.Error);
                ExitThread();
                return;
            }

            tray = new NotifyIcon();
            try { tray.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            if (tray.Icon == null) tray.Icon = SystemIcons.Application;
            tray.Text = "DMR-Personel — çalışıyor";
            tray.Visible = true;

            ContextMenuStrip menu = new ContextMenuStrip();
            menu.Items.Add("DMR-Personel'i Aç", null, delegate { OpenBrowser(); });
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Veri Klasörünü Aç", null, delegate { Program.OpenFolder(Program.DataDir); });
            menu.Items.Add("Sunucu Günlüğünü Aç", null, delegate { try { if (File.Exists(Program.LogFile)) Process.Start("notepad.exe", "\"" + Program.LogFile + "\""); else Program.OpenFolder(Program.LogDir); } catch { } });
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Sunucuyu Durdur ve Çık", null, delegate { StopAndExit(); });
            tray.ContextMenuStrip = menu;
            tray.DoubleClick += delegate { OpenBrowser(); };

            timer = new System.Windows.Forms.Timer();
            timer.Interval = 2000;
            timer.Tick += delegate { OnTimer(); };
            timer.Start();

            if (!background) OpenBrowser();
        }

        private void StartServer()
        {
            int chosen = 0;
            for (int p = 1510; p < 1600; p++) { if (Program.IsPortFree(p)) { chosen = p; break; } }
            if (chosen == 0) throw new Exception("1510–1599 port aralığında boş port bulunamadı.");
            port = chosen;
            try { File.WriteAllText(Program.PortFile, port.ToString()); } catch { }

            string nodePath = Path.Combine(Program.AppDir, "node.exe");
            string serverPath = Path.Combine(Program.AppDir, "server.js");
            if (!File.Exists(nodePath) || !File.Exists(serverPath)) throw new Exception("Uygulama dosyaları eksik. Kurulumu yeniden yapın.");

            ProcessStartInfo psi = new ProcessStartInfo(nodePath, "\"" + serverPath + "\"");
            psi.WorkingDirectory = Program.AppDir;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            try { psi.StandardOutputEncoding = Encoding.UTF8; psi.StandardErrorEncoding = Encoding.UTF8; } catch { }
            psi.EnvironmentVariables["DMR_DATA_DIR"] = Program.DataDir;
            psi.EnvironmentVariables["PORT"] = port.ToString();
            try { psi.EnvironmentVariables["DMR_HOST"] = "0.0.0.0"; } catch { }

            server = new Process();
            server.StartInfo = psi;
            server.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e) { if (e.Data != null) AppendLog(e.Data); };
            server.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e) { if (e.Data != null) AppendLog(e.Data); };
            server.Start();
            server.BeginOutputReadLine();
            server.BeginErrorReadLine();

            for (int i = 0; i < 120; i++)
            {
                if (server.HasExited) throw new Exception("Sunucu işlemi başlatılırken sonlandı. Günlüğü kontrol edin.");
                if (Program.CanConnect(port)) return;
                Thread.Sleep(200);
            }
            throw new Exception("Sunucu 24 saniye içinde yanıt vermedi. Günlüğü kontrol edin.");
        }

        private void AppendLog(string line)
        {
            try
            {
                lock (logLock)
                {
                    File.AppendAllText(Program.LogFile, "[" + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "] " + line + Environment.NewLine, Encoding.UTF8);
                }
            }
            catch { }
        }

        private void OpenBrowser()
        {
            try { Process.Start(new ProcessStartInfo("http://localhost:" + port + "/") { UseShellExecute = true }); }
            catch (Exception ex) { MessageBox.Show("Tarayıcı açılamadı:\n" + ex.Message, "DMR-Personel", MessageBoxButtons.OK, MessageBoxIcon.Warning); }
        }

        private void OnTimer()
        {
            if (stopping || server == null) return;
            if (server.HasExited)
            {
                timer.Stop();
                tray.Visible = false;
                if (Program.IsUpdatePending())
                {
                    // Sunucu güncelleme için kapandı; hata göstermeden tray'i kapat, güncelleyici devam eder.
                    ExitThread();
                    return;
                }
                MessageBox.Show("DMR-Personel sunucusu beklenmedik şekilde durdu.\n\nGünlük: " + Program.LogFile, "DMR-Personel", MessageBoxButtons.OK, MessageBoxIcon.Error);
                ExitThread();
            }
        }

        private void StopAndExit()
        {
            stopping = true;
            timer.Stop();
            tray.Visible = false;
            try { if (server != null && !server.HasExited) { server.Kill(); server.WaitForExit(3000); } } catch { }
            ExitThread();
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                stopping = true;
                try { if (timer != null) { timer.Stop(); timer.Dispose(); } } catch { }
                try { if (tray != null) { tray.Visible = false; tray.Dispose(); } } catch { }
                try { if (server != null && !server.HasExited) { server.Kill(); server.WaitForExit(2000); } } catch { }
                try { if (server != null) server.Dispose(); } catch { }
            }
            base.Dispose(disposing);
        }
    }
}
