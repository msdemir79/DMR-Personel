using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace DmrPersonel
{
    /// <summary>
    /// Sunucunun indirip SHA-256 ile doğruladığı setup dosyasını sessizce çalıştıran,
    /// işlem bitene kadar kullanıcının kapatamadığı markalı güncelleme penceresi.
    /// </summary>
    internal sealed class UpdateForm : Form
    {
        private const string LogoResourceName = "DMR-Personel.Logo.png";
        private const int WaitTimeoutMs = 60000;
        private const int PollIntervalMs = 225;
        private const int RestartStatusDelayMs = 900;
        private const string SetupArguments = "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP-";

        private static readonly Color Navy = Color.FromArgb(20, 49, 92);
        private static readonly Color Amber = Color.FromArgb(242, 160, 7);
        private static readonly Color AmberLight = Color.FromArgb(255, 205, 112);
        private static readonly Color MutedText = Color.FromArgb(102, 112, 133);
        private static readonly object LogLock = new object();

        private readonly string setupPath;
        private readonly string newVersion;
        private readonly Label statusLabel;
        private readonly ProgressBar progressBar;
        private bool allowClose;
        private bool updateStarted;

        internal UpdateForm(string setupPath, string newVersion)
        {
            this.setupPath = setupPath ?? "";
            this.newVersion = (newVersion ?? "").Trim();

            Text = "DMR-Personel Güncelleniyor";
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(480, 280);
            ShowInTaskbar = true;
            TopMost = true;
            AutoScaleMode = AutoScaleMode.None;
            Font = new Font("Segoe UI", 9F, FontStyle.Regular, GraphicsUnit.Point);
            BackColor = Color.White;
            DoubleBuffered = true;
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            // Koyu lacivert başlık + amber vurgu + beyaz gövde
            Panel header = new Panel();
            header.Location = new Point(0, 0);
            header.Size = new Size(480, 92);
            header.BackColor = Navy;

            Label titleLabel = new Label();
            titleLabel.Text = "DMR-Personel Güncelleniyor";
            titleLabel.Font = new Font("Segoe UI", 16F, FontStyle.Bold, GraphicsUnit.Point);
            titleLabel.ForeColor = Color.White;
            titleLabel.BackColor = Color.Transparent;
            titleLabel.AutoSize = false;
            titleLabel.Location = new Point(28, 20);
            titleLabel.Size = new Size(430, 36);
            titleLabel.TextAlign = ContentAlignment.MiddleLeft;

            Label subtitleLabel = new Label();
            subtitleLabel.Text = "Uygulama güncellemesi";
            subtitleLabel.Font = new Font("Segoe UI", 9.5F, FontStyle.Regular, GraphicsUnit.Point);
            subtitleLabel.ForeColor = AmberLight;
            subtitleLabel.BackColor = Color.Transparent;
            subtitleLabel.AutoSize = true;
            subtitleLabel.Location = new Point(30, 59);

            header.Controls.Add(titleLabel);
            header.Controls.Add(subtitleLabel);

            Panel accent = new Panel();
            accent.Location = new Point(0, 92);
            accent.Size = new Size(480, 4);
            accent.BackColor = Amber;

            // Yeni yatay wordmark (exe'ye gömülü kaynak; yoksa düz metinli başlık yeterli).
            PictureBox logo = new PictureBox();
            logo.Location = new Point(22, 108);
            logo.Size = new Size(212, 56);
            logo.SizeMode = PictureBoxSizeMode.Zoom;
            logo.BackColor = Color.White;
            logo.TabStop = false;
            try { logo.Image = LoadLogo(); } catch { }
            if (logo.Image == null) logo.Visible = false;

            Label versionLabel = new Label();
            versionLabel.Text = newVersion.Length > 0 ? "Yeni sürüm: " + newVersion : "Yeni sürüm";
            versionLabel.Font = new Font("Segoe UI", 10F, FontStyle.Bold, GraphicsUnit.Point);
            versionLabel.ForeColor = Navy;
            versionLabel.BackColor = Color.White;
            versionLabel.AutoSize = false;
            versionLabel.Location = new Point(238, 123);
            versionLabel.Size = new Size(218, 26);
            versionLabel.TextAlign = ContentAlignment.MiddleRight;

            statusLabel = new Label();
            statusLabel.Text = "Güncelleme hazırlanıyor...";
            statusLabel.Font = new Font("Segoe UI", 11F, FontStyle.Bold, GraphicsUnit.Point);
            statusLabel.ForeColor = Navy;
            statusLabel.BackColor = Color.White;
            statusLabel.AutoSize = false;
            statusLabel.Location = new Point(28, 172);
            statusLabel.Size = new Size(424, 26);
            statusLabel.TextAlign = ContentAlignment.MiddleLeft;
            statusLabel.AccessibleName = "Güncelleme durumu";

            progressBar = new ProgressBar();
            progressBar.Location = new Point(28, 206);
            progressBar.Size = new Size(424, 14);
            progressBar.Value = 0;
            progressBar.Maximum = 100;
            progressBar.Style = ProgressBarStyle.Marquee;
            progressBar.MarqueeAnimationSpeed = 30;
            progressBar.TabStop = false;
            progressBar.AccessibleName = "Güncelleme ilerlemesi";

            Label hintLabel = new Label();
            hintLabel.Text = "Lütfen işlem tamamlanana kadar bekleyin.\nBu pencere işlem sırasında kapatılamaz.";
            hintLabel.Font = new Font("Segoe UI", 8.25F, FontStyle.Regular, GraphicsUnit.Point);
            hintLabel.ForeColor = MutedText;
            hintLabel.BackColor = Color.White;
            hintLabel.AutoSize = false;
            hintLabel.Location = new Point(28, 230);
            hintLabel.Size = new Size(424, 34);
            hintLabel.TextAlign = ContentAlignment.MiddleLeft;

            Controls.Add(logo);
            Controls.Add(versionLabel);
            Controls.Add(statusLabel);
            Controls.Add(progressBar);
            Controls.Add(hintLabel);
            Controls.Add(header);
            Controls.Add(accent);
            header.BringToFront();
            accent.BringToFront();
        }

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.ClassStyle = cp.ClassStyle | 0x20000; // CS_DROPSHADOW
                return cp;
            }
        }

        protected override void OnShown(EventArgs e)
        {
            base.OnShown(e);
            if (updateStarted) return;
            updateStarted = true;
            try
            {
                // İlk gösterimde de hareketli ilerleme çubuğu (indirme bitti, kurulum/kopyalama aşaması).
                progressBar.Style = ProgressBarStyle.Marquee;
                progressBar.MarqueeAnimationSpeed = 30;
            }
            catch { }
            Task.Run((Action)RunUpdate);
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            // Kullanıcı (Alt+F4, görev çubuğu, görev yöneticisi WM_CLOSE) işlem sırasında kapatamaz.
            // Yalnız kendi akışımız kapatabilir; Windows oturum kapanışında engellemeyiz.
            if (!allowClose && e.CloseReason != CloseReason.WindowsShutDown)
            {
                e.Cancel = true;
            }
            base.OnFormClosing(e);
        }

        private static Image LoadLogo()
        {
            Assembly assembly = Assembly.GetExecutingAssembly();
            using (Stream stream = assembly.GetManifestResourceStream(LogoResourceName))
            {
                if (stream == null) return null;
                using (Image source = Image.FromStream(stream))
                {
                    return new Bitmap(source);
                }
            }
        }

        private void RunUpdate()
        {
            try
            {
                AppendLog("Güncelleme başlatıldı. Yeni sürüm: " + (newVersion.Length > 0 ? newVersion : "bilinmiyor") + "; kurulum: " + setupPath);
                SetStatus("Eski uygulamanın kapanması bekleniyor...");

                // 1) Eski sunucunun portu kapanana ve eski tray mutex'i bırakılana kadar bekle (en fazla ~60 sn).
                int port = ReadServerPort();
                if (!WaitForOldInstance(port, WaitTimeoutMs))
                {
                    Fail("Güncelleme başlatılamadı: eski DMR-Personel süreci 60 saniye içinde kapanmadı.\n\nLütfen sistem tepsisindeki DMR-Personel simgesine sağ tıklayıp \"Sunucuyu Durdur ve Çık\" seçeneğini kullanın ve güncellemeyi yeniden deneyin.");
                    return;
                }

                if (!File.Exists(setupPath))
                {
                    Fail("Kurulum dosyası bulunamadı:\n" + setupPath + "\n\nGüncelleme başlatılamadı. Lütfen güncellemeyi yeniden indirin.");
                    return;
                }

                // 2) Setup'ı sessizce çalıştır; masaüstü/otomatik başlatma görevlerine dokunma (MERGETASKS/NOICONS yok).
                SetStatus("Kuruluyor...");
                AppendLog("Sessiz kurulum çalıştırılıyor.");
                int exitCode = RunSetup();
                if (exitCode != 0)
                {
                    AppendLog("Kurulum hata koduyla sonlandı: " + exitCode);
                    Fail("Güncelleme kurulamadı. Kurulum programı hata koduyla sonlandı (çıkış kodu: " + exitCode + ").");
                    return;
                }
                AppendLog("Kurulum tamamlandı (çıkış kodu 0).");

                string launcherPath = Path.Combine(Program.AppDir, "DMR-Personel.exe");
                if (!File.Exists(launcherPath))
                {
                    Fail("Kurulum tamamlandı ancak yeni uygulama dosyası bulunamadı:\n" + launcherPath + "\n\nLütfen kurulumu yeniden çalıştırın.");
                    return;
                }

                // 3) Başarı: bayrağı temizle, yeni sürümü normal (argümansız) başlat, kısa süre durumu göster, kapan.
                if (!DeleteUpdateFlag())
                {
                    ShowMessage("Güncelleme tamamlandı ancak güncelleme bayrağı silinemedi:\n" + Path.Combine(Program.BaseFolder, "update.flag") + "\n\nLütfen bu dosyayı elle silin.", MessageBoxIcon.Warning);
                }

                SetStatus("Yeniden başlatılıyor...");
                bool started = false;
                try { started = StartApplication(launcherPath); }
                catch (Exception ex) { AppendLog("Yeni sürüm başlatılamadı: " + ex.Message); }
                Thread.Sleep(RestartStatusDelayMs);

                if (!started)
                {
                    ShowMessage("Güncelleme tamamlandı ancak DMR-Personel yeniden başlatılamadı.\n\nLütfen DMR-Personel'i masaüstündeki kısayoldan başlatın.", MessageBoxIcon.Warning);
                }
                else
                {
                    AppendLog("Yeni sürüm başlatıldı: " + launcherPath);
                }
                RequestClose();
            }
            catch (Exception ex)
            {
                AppendLog("Güncelleme hatası: " + ex);
                try { Fail("Güncelleme sırasında beklenmeyen bir hata oluştu:\n" + ex.Message); }
                catch { RequestClose(); }
            }
        }

        private void Fail(string message)
        {
            try
            {
                SetStatus("Güncelleme tamamlanamadı.");
                AppendLog("Güncelleme başarısız: " + OneLine(message));
                ShowMessage(message, MessageBoxIcon.Error);

                // Hata sonrası: bayrağı temizle ve mevcut uygulamayı yeniden başlatmayı dene.
                if (!DeleteUpdateFlag())
                {
                    AppendLog("update.flag silinemedi: " + Path.Combine(Program.BaseFolder, "update.flag"));
                }
                if (!Program.IsTrayMutexHeld())
                {
                    string launcherPath = Path.Combine(Program.AppDir, "DMR-Personel.exe");
                    if (File.Exists(launcherPath))
                    {
                        try
                        {
                            if (StartApplication(launcherPath)) AppendLog("Mevcut uygulama yeniden başlatıldı.");
                        }
                        catch (Exception ex) { AppendLog("Mevcut uygulama yeniden başlatılamadı: " + ex.Message); }
                    }
                }
                Thread.Sleep(300);
            }
            finally
            {
                RequestClose();
            }
        }

        private bool WaitForOldInstance(int port, int timeoutMs)
        {
            Stopwatch watch = Stopwatch.StartNew();
            bool portOpen = port > 0 && Program.CanConnect(port);
            bool mutexHeld = Program.IsTrayMutexHeld();
            AppendLog("Eski süreç bekleniyor. Port: " + (port > 0 ? port.ToString() : "bilinmiyor") + "; port açık: " + portOpen + "; tray mutex: " + (mutexHeld ? "tutuluyor" : "serbest"));

            while (portOpen || mutexHeld)
            {
                if (watch.ElapsedMilliseconds >= timeoutMs) return false;
                Thread.Sleep(PollIntervalMs);
                if (portOpen) portOpen = Program.CanConnect(port);
                if (mutexHeld) mutexHeld = Program.IsTrayMutexHeld();
            }
            return true;
        }

        private static int ReadServerPort()
        {
            try
            {
                if (!File.Exists(Program.PortFile)) return 0;
                int port;
                if (int.TryParse(File.ReadAllText(Program.PortFile).Trim(), out port) && port > 0 && port <= 65535) return port;
            }
            catch { }
            return 0;
        }

        private int RunSetup()
        {
            ProcessStartInfo psi = new ProcessStartInfo();
            psi.FileName = setupPath;
            psi.Arguments = SetupArguments;
            string dir = Path.GetDirectoryName(setupPath);
            psi.WorkingDirectory = string.IsNullOrEmpty(dir) ? Program.AppDir : dir;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            // Geçici güncelleyicinin ortam değişkeni setup'a ve onun başlattığı süreçlere geçmesin.
            try { psi.EnvironmentVariables.Remove("DMR_UPDATE_APP_DIR"); } catch { }

            using (Process process = Process.Start(psi))
            {
                if (process == null) throw new InvalidOperationException("Kurulum işlemi başlatılamadı.");
                process.WaitForExit();
                return process.ExitCode;
            }
        }

        private static bool StartApplication(string exePath)
        {
            ProcessStartInfo psi = new ProcessStartInfo(exePath);
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.WorkingDirectory = Path.GetDirectoryName(exePath);
            try { psi.EnvironmentVariables.Remove("DMR_UPDATE_APP_DIR"); } catch { }
            Process process = Process.Start(psi);
            return process != null;
        }

        private static bool DeleteUpdateFlag()
        {
            string flag = Path.Combine(Program.BaseFolder, "update.flag");
            for (int i = 0; i < 5; i++)
            {
                try
                {
                    if (!File.Exists(flag)) return true;
                    File.Delete(flag);
                    if (!File.Exists(flag)) return true;
                }
                catch { }
                Thread.Sleep(200);
            }
            try { return !File.Exists(flag); } catch { return false; }
        }

        private void SetStatus(string text)
        {
            try
            {
                if (IsDisposed) return;
                Action apply = delegate
                {
                    if (IsDisposed) return;
                    statusLabel.Text = text;
                    statusLabel.Refresh();
                };
                if (InvokeRequired) Invoke(apply); else apply();
            }
            catch (ObjectDisposedException) { }
            catch (InvalidOperationException) { }
        }

        private void ShowMessage(string message, MessageBoxIcon icon)
        {
            try
            {
                if (IsDisposed) return;
                Action show = delegate
                {
                    if (IsDisposed) return;
                    MessageBox.Show(this, message + "\n\nGünlük: " + Program.LogFile, "DMR-Personel Güncelleme", MessageBoxButtons.OK, icon);
                };
                if (InvokeRequired) Invoke(show); else show();
            }
            catch (ObjectDisposedException) { }
            catch (InvalidOperationException) { }
        }

        private void RequestClose()
        {
            try
            {
                if (IsDisposed) return;
                Action close = delegate
                {
                    if (IsDisposed) return;
                    allowClose = true;
                    Close();
                };
                if (InvokeRequired) Invoke(close); else close();
            }
            catch (ObjectDisposedException) { }
            catch (InvalidOperationException) { }
        }

        private static string OneLine(string text)
        {
            return (text ?? "").Replace("\r", " ").Replace("\n", " ");
        }

        private static void AppendLog(string message)
        {
            try
            {
                Directory.CreateDirectory(Program.LogDir);
                string line = "[" + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "] [Güncelleyici] " + OneLine(message) + Environment.NewLine;
                lock (LogLock)
                {
                    File.AppendAllText(Program.LogFile, line, Encoding.UTF8);
                }
            }
            catch { }
        }
    }
}
