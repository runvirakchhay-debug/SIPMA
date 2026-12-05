# SIPMA - Sistem Pengaduan Mahasiswa

SIPMA (**Sistem Pengaduan Mahasiswa**) adalah platform aplikasi berbasis web yang dirancang khusus untuk perguruan tinggi guna mengelola aspirasi, keluhan, dan pelaporan kendala akademik maupun fasilitas kampus secara transparan, akuntabel, dan responsif.

Sistem dibangun menggunakan arsitektur **Native PHP 8 Model-View-Controller (MVC)** murni tanpa ketergantungan framework eksternal yang berat, antarmuka modern dan responsif menggunakan **Bootstrap 5**, serta dilengkapi integrasi **AI Assistant** berbasis prinsip *Human-in-the-Loop* (AI sebagai pendukung keputusan, keputusan administratif final tetap berada pada Super User).

---

## 🌟 Fitur Utama Sistem

### 1. Portal Mahasiswa
* **Autentikasi & Sesi Aman**: Login dengan proteksi Brute-Force Rate Limiting (maks 5 percobaan gagal/15 menit), logout pembersihan sesi total, dan session timeout inaktivitas otomatis.
* **Dashboard Mahasiswa**:
  * 4 Summary Cards metrik personal (*Total Pengaduan, Pengaduan Baru, Sedang Diproses, Pengaduan Selesai*).
  * Tabel 5 pengaduan terbaru dengan status badge dan waktu relatif.
  * Empty-state bersahabat yang memandu mahasiswa baru.
* **Buat Pengaduan**:
  * Nomor tiket dibuat otomatis dan unik dengan format standar: `SIPMA-YYYY-XXXXXX`.
  * Status awal otomatis berstatus `baru`.
  * Validasi form sisi server (judul 5-255 karakter, kategori aktif, deskripsi minimal 10 karakter, prioritas: rendah/sedang/tinggi, lokasi opsional).
  * Upload lampiran bukti aman (JPG, PNG, PDF, DOC, DOCX maks 3 MB) dengan validasi MIME binary type & penamaan unik acak.
  * Widget interaktif **AI Assistant** pada form untuk menganalisis draf keluhan secara *real-time* sebelum dikirim.
* **Pengaduan Saya**:
  * Pencarian instan berdasarkan nomor tiket, judul, maupun lokasi kejadian.
  * Filter multi-kriteria berdasarkan status pengaduan dan kategori permasalahan.
  * Navigasi paginasi dinamis.
* **Detail & Tracking Status (Audit Trail)**:
  * Visualisasi alur status komprehensif (*Complaint History*) yang mencatat setiap transisi status, tanggal/jam, catatan petugas, serta aktor penanggung jawab.
  * Daftar tanggapan dan instruksi resmi dari Super User.
  * Pratinjau gambar lampiran atau tombol unduh berkas dokumen.
  * Hasil analisis AI terkait ringkasan permasalahan dan evaluasi kelengkapan data.
* **Pusat Notifikasi Interaktif**:
  * Indikator lonceng notifikasi pada navigasi dengan *live unread badge*.
  * Mahasiswa mendapat notifikasi otomatis saat:
    1. Pengaduan berhasil diajukan.
    2. Status pengaduan diverifikasi oleh petugas.
    3. Pengaduan masuk status pengerjaan (*diproses*).
    4. Petugas Super User memberikan tanggapan resmi.
    5. Pengaduan dinyatakan selesai dituntaskan (*selesai*).
  * Fitur tandai telah dibaca per item maupun sekaligus (*Tandai Semua Dibaca*).

### 2. Panel Kendali Super User (Administrator)
* **Dashboard Analitik Super User**:
  * 7 Summary Cards metrik komprehensif (*Total Pengaduan, Baru, Diverifikasi, Diproses, Menunggu, Selesai, Ditolak*).
  * Antrean 5 laporan mahasiswa terbaru yang masuk ke sistem.
* **Manajemen Antrean Pengaduan**:
  * Akses seluruh pengaduan mahasiswa di lingkungan universitas.
  * Pencarian global (tiket, nama pelapor, username, judul, lokasi).
  * Filter fleksibel (status, kategori, tingkat urgensi prioritas).
  * Sorting kronologis tanggal pengaduan (ASC / DESC).
  * Kontrol paginasi antrean.
* **Aksi Administratif & Tata Kelola Pengaduan**:
  * **Verifikasi Cepat**: Mengubah status dari `baru` menjadi `diverifikasi` hanya dengan satu klik (dilindungi token CSRF).
  * **Pembaruan Status Administratif**: Transisi alur kerja terstruktur (`baru` → `diverifikasi` → `diproses` → `menunggu` → `selesai` / `ditolak`).
  * **Penyesuaian Kategori & Prioritas**: Evaluasi kembali kategori masalah atau eskalasi tingkat prioritas ke *tinggi*.
  * **Catatan Riwayat Otomatis**: Setiap pembaruan wajib mencatat catatan progres yang langsung masuk ke riwayat audit trail.
  * **Tanggapan Resmi**: Kolom penyampaian klarifikasi, instruksi, atau jadwal penanganan lapangan yang dikirim langsung ke mahasiswa pelapor.
* **Integrasi AI Assistant**:
  * Meninjau hasil klasifikasi AI, estimasi urgensi, ringkasan otomatis, dan daftar informasi yang belum lengkap.
  * Tombol *Terapkan Kategori AI* untuk mengadopsi rekomendasi AI ke dalam form administratif.
  * Tombol pemicu *Jalankan Analisis AI On-Demand* jika analisis perlu diulang.
* **Statistik & Laporan Eksekutif**:
  * Indikator Tingkat Penyelesaian Masalah (*Resolution Rate %*).
  * Indikator Beban Kerja Berjalan (*Active Workload %*).
  * *Stacked Progress Bar* distribusi alur status pengaduan.
  * Tabel distribusi pengaduan per kategori dilengkapi visualisasi proporsi persentase.

### 3. Asisten AI Modular (Human-in-the-Loop)
* **Pola Desain Provider Terisolasi (Provider Pattern)**:
  * `MockAIProvider`: Generator simulasi heuristik deterministik tanpa kuota/koneksi internet (cocok untuk testing & offline dev).
  * `GeminiAIProvider`: Integrasi Google Gemini API (`gemini-1.5-flash`) dengan *prompt boundary shielding* & PII sanitization.
  * `OpenAIProvider`: Integrasi OpenAI API (`gpt-4o-mini`).
* **3 Kemampuan Utama**:
  1. **Klasifikasi Pengaduan**: Rekomendasi 9 kategori kampus (*Akademik, Fasilitas/Kampus, Keuangan, Administrasi, Dosen/Pengajaran, Kemahasiswaan, Teknologi/IT, Lingkungan Kampus, Lainnya*) beserta alasan dan *confidence score*.
  2. **Ringkasan Pengaduan**: Meringkas narasi keluhan mahasiswa menjadi 1-2 kalimat padat bagi petugas.
  3. **Pemeriksaan Kelengkapan**: Evaluasi apakah laporan mahasiswa sudah memuat lokasi spesifik, rincian keluhan, dan saran penambahan data jika kurang lengkap.
* **Prinsip Human-in-the-Loop**: AI tidak pernah mengubah status atau mengeksekusi aksi database secara sepihak. Seluruh rekomendasi AI hanya diposisikan sebagai asisten pendukung staf kampus.

### 4. Standar Keamanan Sistem (Enterprise Security Hardening)
* **Autentikasi & Sesi**:
  * Password di-hash menggunakan algoritma *Bcrypt*.
  * Proteksi *Session Fixation* via `session_regenerate_id(true)` saat login.
  * Cookie sesi dikonfigurasi dengan flag `HttpOnly`, `SameSite=Lax`, dan `Secure` (pada HTTPS).
  * Session idle timeout otomatis setelah 30 menit tanpa aktivitas.
  * Brute-Force Rate Limiting pada tabel `login_attempts` (IP + Username).
* **Otorisasi Ketat & Anti-IDOR**:
  * `AuthMiddleware::role()` memastikan mahasiswa tidak dapat menyentuh fungsi Super User (HTTP 403 Forbidden).
  * Query data mahasiswa dikunci oleh parameter session login `user_id` (`findByUserAndId`, `findByIdAndUser`). Mahasiswa tidak dapat memanipulasi atau mengintip ID pengaduan mahasiswa lain.
* **Anti-CSRF (Cross-Site Request Forgery)**:
  * Token CSRF 64-karakter hex unik di-generate per sesi via `Csrf::getToken()`.
  * Verifikasi timing-safe (`hash_equals`) pada seluruh request formulir POST (`Csrf::verifyRequest()`).
* **Anti-XSS & SQL Injection**:
  * Seluruh output teks di-escape menggunakan `htmlspecialchars(..., ENT_QUOTES, 'UTF-8')`.
  * 100% interaksi database menggunakan PDO Prepared Statements dengan parameter binding (`:param`).
  * Perlindungan *Mass Assignment* dan validasi nama kolom whitelist (`$fillable`) di `Model.php`.
* **Keamanan Upload Berkas**:
  * Whitelist ekstensi ketat (`jpg`, `jpeg`, `png`, `pdf`, `doc`, `docx`).
  * Validasi MIME binary type menggunakan ekstensi PHP `fileinfo`.
  * Penamaan file unik acak anti-collision (`attachment_YYYYMMDD_HHMMSS_randomhex.ext`).
  * Direktori upload dilindungi konfigurasi Apache `.htaccess` (`php_flag engine off`, `SetHandler default-handler`) sehingga berkas yang diunggah tidak dapat dieksekusi sebagai script PHP.
* **Keamanan AI & Privasi**:
  * Penyaringan otomatis Data Pribadi / PII (Email, Nomor HP, Password/Token, Nomor Rekening/NIK) sebelum dikirim ke API eksternal.
  * *Prompt injection shields* menggunakan pembatas `<<<STUDENT_COMPLAINT>>>`.
  * File kredensial `.env` diblokir dari akses web langsung via root `.htaccess`.

---

## 📁 Struktur Direktori Proyek

```
SIPMA 2/
├── .env                              # Kredensial lokal database & AI provider
├── .env.example                      # Template konfigurasi environment
├── .htaccess                         # URL rewriting & proteksi file sensitif
├── database.sql                      # Skrip SQL inisialisasi basis data lengkap
├── README.md                         # Dokumentasi teknis & panduan lengkap
├── database/
│   ├── schema.sql                    # Skema tabel database & indeks
│   ├── update_security.sql           # Tabel keamanan login_attempts & notifications
│   └── migrate.php                   # CLI Migration & Seeder runner otomatis
├── docs/
│   └── AI_CONFIGURATION.md           # Panduan detail konfigurasi provider AI
├── app/
│   ├── config/
│   │   └── config.php                # Konstanta global, konfigurasi DB & AI loader
│   ├── controllers/
│   │   ├── AuthController.php        # Otentikasi, login rate limiting, logout
│   │   ├── HomeController.php        # Redirection berdasarkan role pengguna
│   │   ├── MahasiswaController.php   # Seluruh fitur & aksi portal mahasiswa
│   │   └── SuperuserController.php   # Seluruh tata kelola pengaduan Super User
│   ├── core/
│   │   ├── App.php                   # Request router & dispatcher
│   │   ├── Controller.php            # Base controller
│   │   ├── Database.php              # PDO wrapper & transaction helper
│   │   ├── Model.php                 # Base model dengan proteksi mass-assignment & validasi
│   │   ├── Flasher.php               # Flash alert helper (Bootstrap alerts)
│   │   ├── ViewHelper.php            # Helper badge status/prioritas, format tanggal, timeAgo
│   │   ├── Csrf.php                  # Manajemen token CSRF & proteksi request
│   │   └── SecurityHeaders.php       # Injeksi HTTP Security Headers (HSTS, CSP, X-Frame)
│   ├── middlewares/
│   │   └── AuthMiddleware.php        # Role-based access control (RBAC) & session guard
│   ├── models/
│   │   ├── User.php                  # Model pengguna & rate limiting brute force
│   │   ├── Category.php              # Model master kategori pengaduan
│   │   ├── Complaint.php             # Model pengaduan, filter, pagination, audit status
│   │   ├── ComplaintHistory.php      # Model riwayat perubahan status (audit trail)
│   │   ├── Response.php              # Model tanggapan resmi petugas
│   │   ├── Notification.php          # Model notifikasi mahasiswa & IDOR protection
│   │   └── AiAnalysis.php            # Model penyimpanan analisis hasil AI
│   ├── services/
│   │   ├── AIService.php             # Layanan orkestrasi AI, PII scrubber, & category resolver
│   │   └── ai/
│   │       ├── AIProviderInterface.php # Kontrak antarmuka AI Provider
│   │       ├── MockAIProvider.php      # Provider offline/testing
│   │       ├── GeminiAIProvider.php    # Provider Google Gemini API
│   │       └── OpenAIProvider.php      # Provider OpenAI API
│   ├── views/
│   │   ├── layouts/
│   │   │   ├── main.php              # Layout utama, meta viewport, Bootstrap CDN
│   │   │   └── navbar.php            # Navigasi dinamis & lonceng notifikasi unread
│   │   ├── components/
│   │   │   └── card_stat.php         # Reusable card statistik
│   │   ├── auth/
│   │   │   └── login.php             # Form login modern responsif
│   │   ├── errors/
│   │   │   ├── 403.php               # Halaman responsif 403 Forbidden
│   │   │   └── 404.php               # Halaman responsif 404 Not Found
│   │   ├── mahasiswa/
│   │   │   ├── dashboard.php         # Dashboard utama mahasiswa
│   │   │   ├── buat.php              # Form pengaduan + widget analisis AI
│   │   │   ├── pengaduan.php         # Daftar pengaduan, filter, & pencarian
│   │   │   ├── detail.php            # Detail pengaduan, riwayat status, & tanggapan
│   │   │   ├── ai_assistant.php      # Playground mandiri AI Assistant
│   │   │   ├── notifikasi.php        # Daftar notifikasi lengkap
│   │   │   └── profil.php            # Profil data mahasiswa
│   │   └── superuser/
│   │       ├── dashboard.php         # Dashboard kendali Super User (7 metrik)
│   │       ├── pengaduan.php         # Antrean seluruh pengaduan mahasiswa
│   │       ├── detail.php            # Detail pengaduan, aksi verifikasi, tanggapan
│   │       ├── statistik.php         # Laporan analitik SLA & visualisasi kategori
│   │       ├── kategori.php          # Master data kategori
│   │       └── pengguna.php          # Manajemen akun pengguna
│   └── init.php                      # Bootstrap inisialisasi aplikasi
├── public/
│   ├── index.php                     # Single entry point aplikasi
│   ├── .htaccess                     # URL rewrite Apache ke public/index.php
│   ├── css/                          # Kustom CSS pendukung
│   ├── js/                           # Kustom JS pendukung
│   └── uploads/
│       ├── .htaccess                 # Anti-script execution restriction
│       └── complaints/               # Folder penyimpanan berkas lampiran bukti
└── tests/
    ├── test_final_checklist.php      # Master Checklist Test Suite (48 pengujian komprehensif)
    ├── test_security_audit.php       # Suite pengujian audit keamanan (21 pengujian)
    ├── test_models.php               # Pengujian model & integritas relasi data (19 pengujian)
    ├── test_auth.php                 # Pengujian otentikasi, sesi & timeout (9 pengujian)
    ├── test_controller_guard.php     # Pengujian RBAC Controller & Route Guard (2 pengujian)
    ├── test_dashboard_mahasiswa.php  # Pengujian modul dashboard mahasiswa (16 pengujian)
    ├── test_flow_pengaduan.php       # Pengujian alur pengaduan mahasiswa (19 pengujian)
    ├── test_superuser_module.php     # Pengujian modul administrasi Super User (25 pengujian)
    ├── test_ai_module.php            # Pengujian orkestrasi & provider AI (22 pengujian)
    └── test_notification_ux.php      # Pengujian notifikasi & ViewHelper UX (18 pengujian)
```

---

## 👥 Matriks Hak Akses Pengguna (Role-Based Access Control)

| Modul & Endpoint | Mahasiswa | Super User | Tamu / Guest |
| :--- | :---: | :---: | :---: |
| **Login** (`/auth/login`) | Auto-redirect ke Dashboard | Auto-redirect ke Dashboard | Diizinkan |
| **Logout** (`/auth/logout`) | Diizinkan | Diizinkan | Redirect ke Login |
| **Dashboard Mahasiswa** (`/mahasiswa/dashboard`) | **Diizinkan** | Ditolak (403 Forbidden) | Redirect ke Login |
| **Buat Pengaduan** (`/mahasiswa/buat`) | **Diizinkan** | Ditolak (403 Forbidden) | Redirect ke Login |
| **Pengaduan Saya** (`/mahasiswa/pengaduan`) | **Diizinkan** | Ditolak (403 Forbidden) | Redirect ke Login |
| **Detail Pengaduan Mahasiswa** (`/mahasiswa/detail/{id}`) | **Diizinkan (Hanya miliknya)** | Ditolak (403 Forbidden) | Redirect ke Login |
| **AI Assistant** (`/mahasiswa/ai_assistant`) | **Diizinkan** | Ditolak (403 Forbidden) | Redirect ke Login |
| **Notifikasi Mahasiswa** (`/mahasiswa/notifikasi`) | **Diizinkan** | Ditolak (403 Forbidden) | Redirect ke Login |
| **Dashboard Super User** (`/superuser/dashboard`) | Ditolak (403 Forbidden) | **Diizinkan** | Redirect ke Login |
| **Kelola Antrean Pengaduan** (`/superuser/pengaduan`) | Ditolak (403 Forbidden) | **Diizinkan** | Redirect ke Login |
| **Detail & Resolusi Pengaduan** (`/superuser/detail/{id}`) | Ditolak (403 Forbidden) | **Diizinkan** | Redirect ke Login |
| **Aksi Verifikasi & Update Status** | Ditolak (403 Forbidden) | **Diizinkan (CSRF Protected)** | Redirect ke Login |
| **Beri Tanggapan Resmi** | Ditolak (403 Forbidden) | **Diizinkan (CSRF Protected)** | Redirect ke Login |
| **Statistik & Laporan SLA** (`/superuser/statistik`) | Ditolak (403 Forbidden) | **Diizinkan** | Redirect ke Login |
| **Kelola Kategori & Pengguna** | Ditolak (403 Forbidden) | **Diizinkan** | Redirect ke Login |

---

## 🔑 Akun Bawaan (Default Seeders)

Aplikasi telah dilengkapi dengan akun bawaan untuk mempermudah pengujian:

| Role | Username | Email | Password Default | Akses Portal |
| :--- | :--- | :--- | :--- | :--- |
| **Super User** | `admin` | `admin@sipma.ac.id` | `password123` | Panel Admin & Kelola Pengaduan |
| **Mahasiswa** | `mahasiswa` | `mahasiswa@sipma.ac.id` | `password123` | Portal Aspirasi & Tracking |

*Catatan: Seluruh password tersimpan dalam bentuk hash Bcrypt standar industri.*

---

## 🛠️ Panduan Instalasi (Local Development)

### Kebutuhan Sistem:
* **Web Server**: Apache dengan modul `mod_rewrite` aktif.
* **PHP**: Versi **8.0** atau lebih baru (ekstensi aktif: `pdo_mysql`, `fileinfo`, `curl`, `mbstring`).
* **Database**: MySQL versi 5.7+ atau MariaDB 10.3+.
* **XAMPP / Laragon**: Sangat direkomendasikan untuk pengguna Windows.

### Langkah-langkah Instalasi:

1. **Clone atau Letakkan Project**:
   Tempatkan folder proyek pada direktori web server Anda, contoh pada XAMPP:
   ```
   C:\xampp\htdocs\SIPMA 2
   ```
   *(Atau root virtual host sesuai konfigurasi web server Anda)*.

2. **Salin File Konfigurasi Environment**:
   Salin `.env.example` menjadi `.env`:
   ```bash
   cp .env.example .env
   ```

3. **Konfigurasi File `.env`**:
   Sesuaikan URL dan kredensial database lokal:
   ```ini
   APP_NAME="SIPMA"
   APP_ENV=development
   BASE_URL="http://localhost/SIPMA 2"

   DB_HOST=localhost
   DB_PORT=3306
   DB_NAME=sipma_db
   DB_USER=root
   DB_PASS=

   AI_PROVIDER=mock
   GEMINI_API_KEY=
   OPENAI_API_KEY=
   ```

4. **Inisialisasi Database Otomatis**:
   Jalankan migrasi dan seeder data awal via PHP CLI:
   ```bash
   php database/migrate.php
   ```
   Skrip akan secara otomatis membuat basis data `sipma_db`, mengonstruksi seluruh tabel relasi, indeks performa, serta akun bawaan.

5. **Akses Aplikasi Melalui Browser**:
   Buka peramban dan akses:
   ```
   http://localhost/SIPMA 2
   ```
   Sistem akan langsung menampilkan halaman login modern SIPMA.

---

## 🗄️ Panduan Konfigurasi Basis Data (MySQL)

Jika Anda ingin mengimpor database secara manual tanpa CLI `migrate.php`:
1. Buka **phpMyAdmin** atau GUI client database pilihan Anda (DBeaver/Navicat/HeidiSQL).
2. Buat basis data baru bernama `sipma_db` dengan collation `utf8mb4_unicode_ci`:
   ```sql
   CREATE DATABASE sipma_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```
3. Impor berkas `database.sql` yang terletak di root direktori project:
   ```bash
   mysql -u root -p sipma_db < database.sql
   ```
4. Pastikan tabel-tabel berikut terbentuk dengan benar:
   * `users` — Akun pelapor dan administrator
   * `categories` — Master kategori keluhan
   * `complaints` — Data tiket pengaduan
   * `complaint_history` — Audit trail alur status pengaduan
   * `responses` — Catatan tanggapan resmi staf
   * `ai_analysis` — Hasil rekomendasi AI dan kelengkapan data
   * `notifications` — Log pemberitahuan real-time mahasiswa
   * `login_attempts` — Audit percobaan login gagal untuk proteksi brute-force

---

## 🤖 Panduan Konfigurasi AI Assistant

SIPMA mendukung 3 mode AI Provider yang dapat diubah secara instan melalui file `.env`:

### 1. Mode Mock (Bawaan - Offline & Testing)
Tidak memerlukan koneksi internet maupun API key. Menggunakan algoritma analisis kontekstual teks berbasis kata kunci untuk menghasilkan rekomendasi kategori yang akurat, ringkasan dinamis, dan evaluasi kelengkapan.
```ini
AI_PROVIDER=mock
```

### 2. Mode Google Gemini
Menggunakan model `gemini-1.5-flash` dengan respon latensi rendah.
1. Dapatkan API Key gratis di [Google AI Studio](https://aistudio.google.com/).
2. Konfigurasikan pada `.env`:
   ```ini
   AI_PROVIDER=gemini
   GEMINI_API_KEY=AIzaSyBxxxxxxxxxxxxxxxxxxxxxxxxxxxx
   ```

### 3. Mode OpenAI
Menggunakan model `gpt-4o-mini`.
1. Dapatkan API Key di [OpenAI Platform](https://platform.openai.com/).
2. Konfigurasikan pada `.env`:
   ```ini
   AI_PROVIDER=openai
   OPENAI_API_KEY=sk-proj-xxxxxxxxxxxxxxxxxxxxxxxxxxxx
   ```

*Untuk dokumentasi teknis mendalam mengenai arsitektur AI, parameter respon JSON, dan penanganan fallback otomatis, silakan baca [docs/AI_CONFIGURATION.md](docs/AI_CONFIGURATION.md).*

---

## 🧪 Panduan Menjalankan Pengujian (Testing)

Proyek dilengkapi dengan 10 rangkaian tes otomatis tanpa dependensi PHPUnit eksternal (menggunakan *native assertions runner*):

```bash
# 1. Jalankan Master Checklist Final PRD (48 Assertions)
php tests/test_final_checklist.php

# 2. Jalankan Pengujian Audit Keamanan (21 Assertions)
php tests/test_security_audit.php

# 3. Jalankan Pengujian Model & Relasi Data (19 Assertions)
php tests/test_models.php

# 4. Jalankan Pengujian Otentikasi & Sesi (9 Assertions)
php tests/test_auth.php

# 5. Jalankan Pengujian Guard Otorisasi Role (2 Assertions)
php tests/test_controller_guard.php

# 6. Jalankan Pengujian Dashboard Mahasiswa (16 Assertions)
php tests/test_dashboard_mahasiswa.php

# 7. Jalankan Pengujian Alur Pengaduan Lengkap (19 Assertions)
php tests/test_flow_pengaduan.php

# 8. Jalankan Pengujian Modul Super User (25 Assertions)
php tests/test_superuser_module.php

# 9. Jalankan Pengujian Provider & Sanitasi AI (22 Assertions)
php tests/test_ai_module.php

# 10. Jalankan Pengujian Sistem Notifikasi & UX (18 Assertions)
php tests/test_notification_ux.php
```

### Menjalankan Seluruh Pengujian Sekaligus (PowerShell):
```powershell
Get-ChildItem -Path "tests/test_*.php" | ForEach-Object { 
    Write-Host "=== RUNNING $($_.Name) ===" -ForegroundColor Cyan
    & php $_.FullName 
}
```
*Hasil: **199 pengujian berhasil 100% tanpa error (0 failures).***

---

## 🚀 Panduan Deployment ke Server Production

Ketika merilis SIPMA ke lingkungan *production*, ikuti panduan *best practices* berikut:

### 1. Konfigurasi Environment (`.env`)
* Set `APP_ENV=production` pada file `.env`. Hal ini akan menonaktifkan tampilan error trace mentah ke pengguna akhir.
* Pastikan `BASE_URL` menggunakan skema HTTPS resmi kampus, misalnya: `https://sipma.universitas.ac.id`.
* Konfigurasikan kata sandi basis data yang kuat.

### 2. Konfigurasi Web Server (Apache VirtualHost)
Arahkan `DocumentRoot` langsung ke subdirektori `/public`:
```apache
<VirtualHost *:443>
    ServerName sipma.universitas.ac.id
    DocumentRoot /var/www/sipma/public

    SSLEngine on
    SSLCertificateFile /etc/ssl/certs/sipma.crt
    SSLCertificateKeyFile /etc/ssl/private/sipma.key

    <Directory /var/www/sipma/public>
        Options -Indexes +FollowSymLinks
        AllowOverride All
        Require all granted
    </Directory>

    # Lindungi file konfigurasi dan source code di luar public
    <Directory /var/www/sipma/app>
        Require all denied
    </Directory>
</VirtualHost>
```

### 3. Konfigurasi Web Server (Nginx Alternatif)
Jika menggunakan Nginx + PHP-FPM:
```nginx
server {
    listen 443 ssl http2;
    server_name sipma.universitas.ac.id;
    root /var/www/sipma/public;
    index index.php;

    ssl_certificate /etc/ssl/certs/sipma.crt;
    ssl_certificate_key /etc/ssl/private/sipma.key;

    location / {
        try_files $uri $uri/ /index.php?url=$uri&$args;
    }

    location ~ \.php$ {
        include fastcgi_params;
        fastcgi_pass unix:/var/run/php/php8.2-fpm.sock;
        fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name;
    }

    # Blokir akses ke uploads berkas script
    location /uploads/ {
        location ~ \.(php|phtml|sh|exe)$ {
            deny all;
        }
    }
}
```

### 4. Pengaturan Hak Akses File (Permissions)
* Direktori `public/uploads/complaints/` harus memiliki izin tulis oleh user web server (`www-data`):
  ```bash
  chmod -R 755 public/uploads
  chown -R www-data:www-data public/uploads
  ```
* File `.env` harus memiliki izin baca ketat:
  ```bash
  chmod 600 .env
  chown www-data:www-data .env
  ```

### 5. Penguatan Sesi & SSL (PHP Production Settings)
Pastikan `php.ini` pada server production memiliki pengaturan:
```ini
session.cookie_httponly = 1
session.cookie_secure = 1
session.cookie_samesite = "Lax"
session.use_strict_mode = 1
display_errors = Off
log_errors = On
error_log = /var/log/php/sipma_error.log
upload_max_filesize = 5M
post_max_size = 8M
```

---

## ⚖️ Lisensi & Hak Cipta

Aplikasi SIPMA dikembangkan untuk menunjang tata kelola layanan pengaduan dan aspirasi mahasiswa di lingkungan perguruan tinggi. Hak cipta &copy; 2026 SIPMA Development Team. Dilindungi undang-undang.

