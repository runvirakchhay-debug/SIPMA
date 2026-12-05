-- ==========================================================
-- SIPMA (Sistem Pengaduan Mahasiswa)
-- Database Schema & Initial Migration
-- ==========================================================

CREATE DATABASE IF NOT EXISTS `sipma_db` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `sipma_db`;

-- Nonaktifkan foreign key checks sementara untuk drop tabel
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS `ai_analysis`;
DROP TABLE IF EXISTS `complaint_history`;
DROP TABLE IF EXISTS `responses`;
DROP TABLE IF EXISTS `complaints`;
DROP TABLE IF EXISTS `categories`;
DROP TABLE IF EXISTS `users`;

SET FOREIGN_KEY_CHECKS = 1;

-- ----------------------------------------------------------
-- 1. Table: users
-- ----------------------------------------------------------
CREATE TABLE `users` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(100) NOT NULL,
  `username` VARCHAR(50) NOT NULL,
  `email` VARCHAR(100) NOT NULL,
  `password` VARCHAR(255) NOT NULL,
  `role` ENUM('mahasiswa', 'super_user') NOT NULL DEFAULT 'mahasiswa',
  `status` ENUM('aktif', 'nonaktif') NOT NULL DEFAULT 'aktif',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_username` (`username`),
  UNIQUE KEY `uq_users_email` (`email`),
  INDEX `idx_users_role` (`role`),
  INDEX `idx_users_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------
-- 2. Table: categories
-- ----------------------------------------------------------
CREATE TABLE `categories` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(100) NOT NULL,
  `description` TEXT DEFAULT NULL,
  `status` ENUM('aktif', 'nonaktif') NOT NULL DEFAULT 'aktif',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_categories_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------
-- 3. Table: complaints
-- ----------------------------------------------------------
CREATE TABLE `complaints` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `ticket_number` VARCHAR(30) NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `category_id` INT UNSIGNED NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `description` TEXT NOT NULL,
  `location` VARCHAR(255) DEFAULT NULL,
  `attachment` VARCHAR(255) DEFAULT NULL,
  `priority` ENUM('rendah', 'sedang', 'tinggi') NOT NULL DEFAULT 'sedang',
  `status` ENUM('baru', 'diverifikasi', 'diproses', 'menunggu', 'selesai', 'ditolak') NOT NULL DEFAULT 'baru',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_complaints_ticket_number` (`ticket_number`),
  INDEX `idx_complaints_user_id` (`user_id`),
  INDEX `idx_complaints_category_id` (`category_id`),
  INDEX `idx_complaints_status` (`status`),
  INDEX `idx_complaints_priority` (`priority`),
  CONSTRAINT `fk_complaints_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_complaints_category` FOREIGN KEY (`category_id`) REFERENCES `categories` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------
-- 4. Table: responses
-- ----------------------------------------------------------
CREATE TABLE `responses` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `complaint_id` INT UNSIGNED NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `response` TEXT NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_responses_complaint_id` (`complaint_id`),
  INDEX `idx_responses_user_id` (`user_id`),
  CONSTRAINT `fk_responses_complaint` FOREIGN KEY (`complaint_id`) REFERENCES `complaints` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_responses_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------
-- 5. Table: complaint_history
-- ----------------------------------------------------------
CREATE TABLE `complaint_history` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `complaint_id` INT UNSIGNED NOT NULL,
  `user_id` INT UNSIGNED NOT NULL,
  `status` ENUM('baru', 'diverifikasi', 'diproses', 'menunggu', 'selesai', 'ditolak') NOT NULL,
  `notes` TEXT DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_history_complaint_id` (`complaint_id`),
  INDEX `idx_history_user_id` (`user_id`),
  CONSTRAINT `fk_history_complaint` FOREIGN KEY (`complaint_id`) REFERENCES `complaints` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_history_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------
-- 6. Table: ai_analysis
-- ----------------------------------------------------------
CREATE TABLE `ai_analysis` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `complaint_id` INT UNSIGNED NOT NULL,
  `recommended_category` VARCHAR(100) DEFAULT NULL,
  `summary` TEXT DEFAULT NULL,
  `confidence` DECIMAL(5,2) DEFAULT NULL,
  `analysis_result` JSON DEFAULT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_ai_complaint_id` (`complaint_id`),
  CONSTRAINT `fk_ai_complaint` FOREIGN KEY (`complaint_id`) REFERENCES `complaints` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==========================================================
-- SEED DATA
-- ==========================================================

-- Password default: password123 (bcrypt: $2y$10$JIGx/uhuAWu0vo11tW..TOiRhr6/8Crw0XNcW7L3mgeyw1W/rOYtO)
INSERT INTO `users` (`name`, `username`, `email`, `password`, `role`, `status`) VALUES
('Super User Administrator', 'admin', 'admin@sipma.ac.id', '$2y$10$JIGx/uhuAWu0vo11tW..TOiRhr6/8Crw0XNcW7L3mgeyw1W/rOYtO', 'super_user', 'aktif'),
('Budi Mahasiswa', 'mahasiswa', 'mahasiswa@sipma.ac.id', '$2y$10$JIGx/uhuAWu0vo11tW..TOiRhr6/8Crw0XNcW7L3mgeyw1W/rOYtO', 'mahasiswa', 'aktif');

-- Seed data kategori
INSERT INTO `categories` (`name`, `description`, `status`) VALUES
('Fasilitas & Sarana Prasarana', 'Pengaduan terkait fasilitas fisik kampus seperti AC, proyektor, meja/kursi kelas, toilet, dan laboratorium.', 'aktif'),
('Akademik & Perkuliahan', 'Pengaduan terkait jadwal perkuliahan, transparansi nilai, absensi, dosen pengampu, dan kurikulum.', 'aktif'),
('Layanan Administrasi & Keuangan', 'Pengaduan terkait proses pembayaran UKT, beasiswa, pengurusan KTM, transkrip, dan surat pengantar.', 'aktif'),
('Keamanan & Ketertiban', 'Pengaduan terkait ketertiban kampus, area parkir kendaraan, kehilangan barang, dan kenyamanan lingkungan.', 'aktif'),
('Kemahasiswaan & Organisasi', 'Pengaduan terkait kegiatan ormawa/UKM, pendanaan kegiatan mahasiswa, dan pembinaan prestasi.', 'aktif');
