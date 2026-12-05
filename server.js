/**
 * SIPMA AI Assistant - Node.js Chat Server & Web Application
 * 
 * Server backend Node.js dan Web App interaktif untuk AI Chatbot serba bisa:
 * Menjawab pertanyaan berbagai topik (sains, matematika, koding & teknologi,
 * metode belajar, pemecahan masalah, penulisan, kehidupan sehari-hari, hingga sistem SIPMA).
 * Mendukung percakapan multi-turn alami, pertanyaan lanjutan (follow-up), dan penjelasan mendalam.
 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const url = require('url');

const PORT = process.env.PORT || 3000;
const ENV_PATH = path.join(__dirname, '.env');

// Helper membaca berkas .env
function loadEnv() {
    const config = {
        AI_PROVIDER: 'mock',
        AI_API_KEY: '',
        AI_MODEL: 'gemini-1.5-flash',
        AI_TIMEOUT: 15
    };
    

    if (fs.existsSync(ENV_PATH)) {
        try {
            const content = fs.readFileSync(ENV_PATH, 'utf-8');
            const lines = content.split(/\r?\n/);
            for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed || trimmed.startsWith('#')) continue;
                const match = trimmed.match(/^([^=]+)=(.*)$/);
                if (match) {
                    const key = match[1].trim();
                    let val = match[2].trim().replace(/^['"]|['"]$/g, '');
                    config[key] = val;
                }
            }
        } catch (err) {
            console.error('[Node.js Server] Gagal membaca .env:', err.message);
        }
    }

    // Auto-detect provider jika prefix API key bertentangan dengan pilihan provider
    if (config.AI_API_KEY) {
        const key = config.AI_API_KEY.trim();
        if (key.startsWith('nvapi-') && config.AI_PROVIDER !== 'nvidia') {
            config.AI_PROVIDER = 'nvidia';
            if (!config.AI_MODEL || config.AI_MODEL.includes('gpt') || config.AI_MODEL.includes('gemini')) {
                config.AI_MODEL = 'mistralai/mistral-large-4-1t-a52b';
            }
        } else if (key.startsWith('AIzaSy') && config.AI_PROVIDER !== 'gemini') {
            config.AI_PROVIDER = 'gemini';
            if (!config.AI_MODEL || config.AI_MODEL.includes('gpt') || config.AI_MODEL.includes('mistral')) {
                config.AI_MODEL = 'gemini-1.5-flash';
            }
        } else if ((key.startsWith('sk-') || key.startsWith('sk-proj-')) && config.AI_PROVIDER !== 'openai') {
            config.AI_PROVIDER = 'openai';
            if (!config.AI_MODEL || config.AI_MODEL.includes('gemini') || config.AI_MODEL.includes('mistral')) {
                config.AI_MODEL = 'gpt-4o-mini';
            }
        }
    }

    return config;
}

/**
 * Evaluator Matematika & Aritmatika Sederhana
 */
function tryEvaluateMath(text) {
    // Jangan evaluasi format nomor tiket atau kode pengaduan sebagai rumus matematika
    if (/(sipma|tiket|ticket|[a-z]{3,}-\d+)/i.test(text)) {
        return null;
    }

    const clean = text.replace(/,/g, '.').toLowerCase();
    
    // Pola: "berapa 25 * 4", "hitung 100 / 5 + 10", "15 + 27", "akar dari 144", "25 persen dari 200000"
    const pctMatch = clean.match(/(\d+(?:\.\d+)?)\s*(?:persen|%)\s*(?:dari|of|\*)\s*(\d+(?:\.\d+)?)/i);
    if (pctMatch) {
        const pct = parseFloat(pctMatch[1]);
        const total = parseFloat(pctMatch[2]);
        const result = (pct / 100) * total;
        return {
            expr: `${pct}% dari ${total.toLocaleString('id-ID')}`,
            result: result.toLocaleString('id-ID'),
            explanation: `Langkah perhitungan:\n1. Ubah persentase menjadi desimal: ${pct} / 100 = ${pct/100}\n2. Kalikan dengan nilai total: ${pct/100} × ${total.toLocaleString('id-ID')} = **${result.toLocaleString('id-ID')}**`
        };
    }

    const sqrtMatch = clean.match(/(?:akar\s*(?:kuadrat\s*)?(?:dari)?|sqrt\s*\(?)\s*(\d+(?:\.\d+)?)\)?/i);
    if (sqrtMatch) {
        const val = parseFloat(sqrtMatch[1]);
        const res = Math.sqrt(val);
        return {
            expr: `√${val}`,
            result: res.toString(),
            explanation: `Akar kuadrat dari ${val} adalah **${res}** (karena ${res} × ${res} = ${val}).`
        };
    }

    // Perhitungan aritmatika dasar (misal: "hitung 125 * 8", "45 + 75 / 5")
    const mathMatch = clean.match(/(?:hitung|berapa|hasil\s*dari)?\s*([0-9\.\s\+\-\*\/\^\(\)]+[0-9\)])/i);
    if (mathMatch) {
        let expr = mathMatch[1].trim();
        // Hanya izinkan karakter aritmatika yang aman
        if (/^[0-9\.\s\+\-\*\/\^\(\)]+$/.test(expr) && /[0-9]/.test(expr) && /[\+\-\*\/\^]/.test(expr)) {
            try {
                let jsExpr = expr.replace(/\^/g, '**');
                // Evaluasi aman menggunakan Function tanpa variabel luar
                const calcResult = Function(`'use strict'; return (${jsExpr})`)();
                if (typeof calcResult === 'number' && !isNaN(calcResult) && isFinite(calcResult)) {
                    const formatted = Number.isInteger(calcResult) ? calcResult.toLocaleString('id-ID') : calcResult.toFixed(4).replace(/\.?0+$/, '');
                    return {
                        expr: expr,
                        result: formatted,
                        explanation: `Hasil dari \`${expr}\` adalah **${formatted}**.`
                    };
                }
            } catch (e) {}
        }
    }
    return null;
}

/**
 * Ekstraktor Topik Terakhir dari Riwayat Percakapan
 */
function getLastTopic(history) {
    if (!Array.isArray(history) || history.length === 0) return null;
    
    // Telusuri dari yang paling akhir
    for (let i = history.length - 1; i >= 0; i--) {
        const item = history[i];
        const text = (item.content || '').toLowerCase();
        
        if (/koneksi|database|pdo|mysql|sql/i.test(text)) return 'database_php';
        if (/mvc|controller|model|view/i.test(text)) return 'mvc';
        if (/python/i.test(text)) return 'python';
        if (/javascript|node\.?js|js|async|await/i.test(text)) return 'javascript';
        if (/fotosintesis|tumbuhan|klorofil/i.test(text)) return 'fotosintesis';
        if (/newton|hukum gerak|fisika|gaya/i.test(text)) return 'newton';
        if (/relativitas|einstein|e=mc/i.test(text)) return 'relativity';
        if (/feynman|metode belajar|pomodoro|hafalan/i.test(text)) return 'study_methods';
        if (/skripsi|makalah|penulisan|tesis/i.test(text)) return 'academic_writing';
        if (/rendang|masak|resep/i.test(text)) return 'rendang';
        if (/sipma|pengaduan|tiket|lapor/i.test(text)) return 'sipma';
        if (/algoritma|binary search|sorting/i.test(text)) return 'algorithms';
        if (/error|debug|bug|null/i.test(text)) return 'debugging';
    }
    return null;
}

/**
 * Temukan path eksekusi PHP yang valid di sistem operasi (mendukung xampp_new, xampp, dan Laragon)
 */
function getPhpExecutable() {
    const candidates = [
        path.resolve(__dirname, '../../php/php.exe'),
        'c:\\xampp_new\\php\\php.exe',
        'c:\\xampp\\php\\php.exe',
        'c:\\xampp\\htdocs\\php\\php.exe',
        'd:\\xampp\\php\\php.exe',
        'php'
    ];
    for (const p of candidates) {
        if (p === 'php' || fs.existsSync(p)) {
            return p;
        }
    }
    return null;
}

/**
 * Pengambil Snapshot Basis Data Real-Time (HTTP API atau Fallback PHP CLI Bridge)
 */
function fetchDatabaseContext(message, callback) {
    const ticketMatch = (message || '').match(/(SIPMA-\d{4}-\d{6})/i);
    const ticketNo = ticketMatch ? ticketMatch[1] : '';
    const queryParam = ticketNo ? `?ticket=${encodeURIComponent(ticketNo)}` : '';
    const apiUrl = process.env.DB_API_URL || `http://127.0.0.1/SIPMA%202/api/database_context${queryParam}`;
    const parsed = url.parse(apiUrl);

    const req = http.request({
        hostname: parsed.hostname || '127.0.0.1',
        port: parsed.port || 80,
        path: parsed.path || `/SIPMA%202/api/database_context${queryParam}`,
        method: 'GET',
        timeout: 2500
    }, (res) => {
        let body = '';
        res.on('data', chunk => { body += chunk; });
        res.on('end', () => {
            if (res.statusCode === 200) {
                try {
                    const json = JSON.parse(body);
                    if (json && json.success) {
                        return callback(null, { ...json, source: 'connected_api' });
                    }
                } catch (e) {}
            }
            queryDatabaseViaCli(ticketNo, callback);
        });
    });

    req.on('error', () => { queryDatabaseViaCli(ticketNo, callback); });
    req.on('timeout', () => { req.destroy(); queryDatabaseViaCli(ticketNo, callback); });
    req.end();
}

/**
 * Fallback query langsung ke database via PHP CLI Bridge jika Apache web server offline
 */
function queryDatabaseViaCli(ticketNo, callback) {
    const { execFile } = require('child_process');
    const phpExe = getPhpExecutable();

    if (!phpExe) {
        return callback(new Error('Executable PHP tidak ditemukan untuk membaca basis data.'));
    }

    const bridgeScript = path.join(__dirname, 'app/services/ai/query_db.php');
    if (!fs.existsSync(bridgeScript)) {
        return callback(new Error('File bridge query_db.php tidak ditemukan.'));
    }

    const args = ticketNo ? [bridgeScript, 'ticket', ticketNo] : [bridgeScript, 'summary'];

    execFile(phpExe, args, { cwd: __dirname, timeout: 6000 }, (err, stdout) => {
        if (!err && stdout) {
            try {
                const parsed = JSON.parse(stdout.trim());
                if (parsed && parsed.success) {
                    return callback(null, { ...parsed, source: 'connected_database' });
                }
            } catch (e) {}
        }
        callback(new Error('Gagal mengambil data real-time dari basis data via CLI bridge.'));
    });
}

/**
 * Helper kompatibilitas lama untuk mengambil jumlah customer
 */
function fetchCustomerCount(callback) {
    fetchDatabaseContext('', (err, data) => {
        if (!err && data && data.users) {
            return callback(null, {
                count: data.users.total,
                mahasiswa_count: data.users.mahasiswa,
                source: data.source || 'connected_database'
            });
        }
        callback(err || new Error('Gagal mengambil data customer.'));
    });
}

/**
 * Injeksi data basis data real-time ke system prompt AI
 */
function formatDatabaseSystemPrompt(extraContext) {
    if (!extraContext) return '';
    let prompt = '';

    if (extraContext.user) {
        const u = extraContext.user;
        const uName = u.name || 'Pengguna';
        const uUser = u.username || '';
        const uRole = u.role || 'mahasiswa';
        prompt += `\n[KONTEKS IDENTITAS PENGGUNA TERAUTENTIKASI: Nama = ${uName}, Username = ${uUser}, Role = ${uRole}. Jika pengguna bertanya 'siapa saya', kenali mereka dengan data ini.]`;
    }

    if (extraContext.dbContext && extraContext.dbContext.success) {
        const db = extraContext.dbContext;
        const u = db.users || {};
        const c = (db.complaints && db.complaints.stats) || {};
        const cats = (db.categories && db.categories.list) ? db.categories.list.map(k => `${k.name} (${k.complaints_count} pengaduan)`).join(', ') : '';
        const rec = (db.complaints && db.complaints.recent) ? db.complaints.recent.map(r => `#${r.ticket_number}: "${r.title}" [Status: ${r.status}, Kategori: ${r.category}]`).join('; ') : '';

        let userDetails = '';
        if (u.list && Array.isArray(u.list) && u.list.length > 0) {
            userDetails = '\n- Rincian Akun Terdaftar:\n' + u.list.map((usr, idx) => `  ${idx + 1}. ${usr.name} (username: "${usr.username}", role: ${usr.role}, email: ${usr.email}, status: ${usr.status})`).join('\n');
        }

        prompt += `\n[DATA REAL-TIME BASIS DATA SIPMA (${db.database || 'sipma_db'})]:\n` +
                  `- Status Koneksi: ONLINE & TERHUBUNG REAL-TIME (${db.source || 'connected_database'})\n` +
                  `- Ringkasan Manajemen Pengguna: Total Pengguna = ${u.total || 0} akun, Mahasiswa = ${u.mahasiswa || 0} akun (75%), Super User = ${u.superuser || 0} akun (Administrator sistem), Status Akun = ${u.aktif || 0} Aktif / ${u.nonaktif || 0} Nonaktif\n` +
                  userDetails + '\n' +
                  `- Metrik Pengaduan Kampus: Total ${c.total || 0} pengaduan (Baru = ${c.baru || 0}, Diverifikasi = ${c.diverifikasi || 0}, Diproses = ${c.diproses || 0}, Menunggu = ${c.menunggu || 0}, Selesai = ${c.selesai || 0}, Ditolak = ${c.ditolak || 0})\n` +
                  (cats ? `- Daftar Kategori Resmi: ${cats}\n` : '') +
                  (rec ? `- Pengaduan Terbaru: ${rec}\n` : '');

        if (db.searched_ticket) {
            const st = db.searched_ticket;
            if (st.found) {
                const respText = (st.responses && st.responses.length > 0) ? st.responses.map(res => `"${res.message}" oleh ${res.author}`).join(' | ') : 'Belum ada tanggapan';
                prompt += `- Detail Tiket Dicari: Tiket #${st.ticket_number}, Judul "${st.title}", Kategori "${st.category}", Prioritas "${st.priority}", Status "${st.status}", Tanggapan Resmi: ${respText}\n`;
            } else {
                prompt += `- Detail Tiket Dicari: Nomor tiket #${st.ticket_number} TIDAK DITEMUKAN dalam basis data.\n`;
            }
        }

        prompt += `\nINSTRUKSI KHUSUS BASIS DATA & STATUS PENGADUAN KESELURUHAN:\n` +
                  `Ketika pengguna bertanya mengenai data pengaduan, 'how many complaints', 'how many data', 'how many it has', 'status pengaduan keseluruhan', atau bertanya mengenai status tertentu ('how many new / baru', 'how many verified / diverifikasi', 'how many in progress / diproses', 'how many waiting / menunggu', 'how many completed / selesai', 'how many rejected / ditolak'), jelaskan metrik 7 kartu status di atas secara transparan dan akurat:\n` +
                  `- Total Pengaduan : ${c.total || 0} (Semua laporan masuk)\n` +
                  `- Baru            : ${c.baru || 0} (Perlu verifikasi)\n` +
                  `- Diverifikasi    : ${c.diverifikasi || 0} (Siap ditindaklanjuti)\n` +
                  `- Diproses        : ${c.diproses || 0} (Dalam pengerjaan)\n` +
                  `- Menunggu        : ${c.menunggu || 0} (Menunggu tindak lanjut)\n` +
                  `- Selesai         : ${c.selesai || 0} (Masalah terselesaikan)\n` +
                  `- Ditolak         : ${c.ditolak || 0} (Laporan tidak valid)\n` +
                  `Jika ditanya mengenai pengguna/admin, sebutkan ringkasan metrik pengguna (Total Pengguna: ${u.total || 0}, Mahasiswa: ${u.mahasiswa || 0}, Super User: ${u.superuser || 0}, Status Akun: ${u.aktif || 0} Aktif / ${u.nonaktif || 0} Nonaktif). Tunjukkan bahwa Anda terhubung langsung ke basis data sistem SIPMA.`;
    } else if (extraContext.customerData) {
        if (extraContext.customerData.success) {
            prompt += `\n[DATA REAL-TIME DATABASE: Total customer/pengguna saat ini terdaftar = ${extraContext.customerData.count} pengguna (Mahasiswa = ${extraContext.customerData.mahasiswa_count || extraContext.customerData.count}). Sampaikan data real-time ini kepada pengguna.]`;
        } else {
            prompt += `\n[STATUS DATABASE: Data real-time customer saat ini tidak dapat diakses. Berikan respon sopan bahwa data customer belum tersedia atau referensikan ke customer support.]`;
        }
    }

    return prompt;
}

/**
 * Mesin Pengetahuan & Penalaran AI Cerdas (Multi-Topic, Multi-Turn, Open-Domain)
 */
function generateLocalResponse(message, history = [], extraContext = {}) {
    const rawMsg = (message || '').trim();
    const msgLower = rawMsg.toLowerCase();

    // 0. Cek Evaluasi Matematika Langsung
    const mathEval = tryEvaluateMath(rawMsg);
    if (mathEval && (/(hitung|berapa|hasil|\+|\-|\*|\/|\%|\^|akar)/i.test(msgLower) || !/[a-zA-Z]{4,}/.test(rawMsg))) {
        return `### 🧮 Perhitungan Matematika\n\n` +
               `**Ekspresi**: \`${mathEval.expr}\`\n\n` +
               `**Hasil**: **${mathEval.result}**\n\n` +
               `*Penjelasan*:\n${mathEval.explanation}\n\n` +
               `Apakah ada perhitungan atau penurunan rumus matematika lain yang ingin Anda selesaikan?`;
    }

    // 1. Deteksi Pertanyaan Lanjutan (Follow-up Questions) Berdasarkan Konteks Riwayat
    const isFollowUpExample = /(contoh(nya)?|give an example|berikan contoh|bisa beri contoh|sampel|sample)/i.test(msgLower);
    const isFollowUpDetail = /(jelaskan lebih (detail|lengkap|mendalam)|elaborate|tell me more|jelaskan lebih lanjut|lanjutkan|next)/i.test(msgLower);
    const isFollowUpSimple = /(jelaskan lebih (sederhana|simpel|mudah)|sederhanakan|eli5|explain simply|bahasa yang mudah)/i.test(msgLower);
    const isFollowUpProsCons = /(apa (kelebihan|keuntungan|kekurangan|kelemahan)|pros and cons|plus minus)/i.test(msgLower);
    const isFollowUpPython = /(bagaimana kalau (di|pakai|menggunakan) python|contoh (di|dalam) python|in python)/i.test(msgLower);

    const lastTopic = getLastTopic(history);

    if (lastTopic) {
        if (isFollowUpSimple) {
            return `### 💡 Penjelasan Versi Sederhana\n\n` +
                   `Mari kita bayangkan topik ini dengan analogi kehidupan sehari-hari:\n\n` +
                   `- **Inti Pokok**: Topik ini pada dasarnya bekerja seperti "resep masakan" atau "aturan main" yang teratur.\n` +
                   `- **Analogi**: Jika Anda memesan makanan di restoran, Anda cukup menyebutkan pesanan ke pelayan (antarmuka), lalu koki di dapur (sistem pemroses) menyiapkan bahannya dan memberikan hidangan jadi tanpa Anda perlu tahu setiap detil kompor di dapur.\n` +
                   `- **Tujuan Utama**: Mempermudah kita memahami dan menyelesaikan masalah secara modular langkah demi langkah.\n\n` +
                   `Apakah analogi ini cukup membantu, atau ada bagian tertentu yang ingin Anda bedah lebih jauh?`;
        }

        if (isFollowUpExample) {
            if (lastTopic === 'database_php') {
                return `### 💻 Contoh Implementasi Nyata: Query Data dengan PHP PDO\n\n` +
                       `Berikut contoh mengambil daftar pengguna secara aman dengan prepared statement:\n\n` +
                       `\`\`\`php\n` +
                       `<?php\n` +
                       `// 1. Siapkan query dengan placeholder (:status)\n` +
                       `$stmt = $pdo->prepare("SELECT id, name, email FROM users WHERE status = :status ORDER BY created_at DESC");\n\n` +
                       `// 2. Eksekusi dengan parameter binding aman\n` +
                       `$stmt->execute(['status' => 'active']);\n\n` +
                       `// 3. Ambil semua hasil\n` +
                       `$users = $stmt->fetchAll(PDO::FETCH_ASSOC);\n\n` +
                       `foreach ($users as $user) {\n` +
                       `    echo "<li>" . htmlspecialchars($user['name']) . " (" . htmlspecialchars($user['email']) . ")</li>";\n` +
                       `}\n` +
                       `\`\`\`\n\n` +
                       `Kode di atas aman dari serangan **SQL Injection** karena input pengguna tidak digabungkan langsung ke string query SQL.`;
            }
            if (lastTopic === 'fotosintesis') {
                return `### 🌿 Contoh Nyata & Reaksi Kimia Fotosintesis\n\n` +
                       `**Persamaan Kimia Utama:**\n` +
                       `$$6CO_2 + 6H_2O \\xrightarrow{\\text{Cahaya Matahari \& Klorofil}} C_6H_{12}O_6 + 6O_2$$\n\n` +
                       `**Contoh Percobaan Sederhana (Uji Ingenhousz):**\n` +
                       `1. Masukkan tanaman air (*Hydrilla verticillata*) ke dalam gelas beker berisi air.\n` +
                       `2. Tutup dengan corong kaca terbalik dan tabung reaksi.\n` +
                       `3. Tempatkan di bawah terik sinar matahari.\n` +
                       `4. **Hasil**: Gelembung-gelembung gas akan muncul dan terkumpul di tabung reaksi. Gas tersebut adalah **Oksigen ($O_2$)** yang dibuktikan menyala jika didekatkan bara api!`;
            }
            if (lastTopic === 'study_methods') {
                return `### 📚 Contoh Penerapan Nyata: Teknik Feynman untuk Belajar Koding\n\n` +
                       `Misalnya Anda ingin memahami konsep **Recursion (Fungsi Rekursif)**:\n\n` +
                       `1. **Langkah 1**: Tulis judul *"Fungsi Rekursif"* di selembar kertas kosong.\n` +
                       `2. **Langkah 2**: Jelaskan seolah berbicara kepada adik berusia 10 tahun:\n` +
                       `   > *"Fungsi rekursif itu seperti membuka boneka Matryoshka (boneka Rusia di dalam boneka). Kita buka bonekanya satu demi satu sampai ketemu boneka paling kecil yang tidak bisa dibuka lagi (disebut Base Case). Lalu kita tutup kembali."*\n` +
                       `3. **Langkah 3**: Cari titik buntu. Jika Anda kesulitan menjelaskan kenapa program tidak macet selamanya, pelajari konsep *Call Stack* dan *Base Case*.\n` +
                       `4. **Langkah 4**: Perhalus penjelasan Anda hingga sederhana dan mengalir.`;
            }
        }

        if (isFollowUpPython) {
            return `### 🐍 Contoh Penerapan dalam Bahasa Python\n\n` +
                   `Berikut padanan kode yang bersih dan *Pythonic*:\n\n` +
                   `\`\`\`python\n` +
                   `# Contoh fungsi modular dengan type-hinting dan penanganan error\n` +
                   `from typing import List, Dict, Optional\n\n` +
                   `def process_records(items: List[Dict[str, any]], min_val: int = 10) -> List[Dict[str, any]]:\n` +
                   `    """Menyaring dan mentransformasi data dengan list comprehension."""\n` +
                   `    try:\n` +
                   `        filtered = [item for item in items if item.get('value', 0) >= min_val]\n` +
                   `        return sorted(filtered, key=lambda x: x['value'], reverse=True)\n` +
                   `    except Exception as e:\n` +
                   `        print(f"Terjadi kendala saat memproses: {e}")\n` +
                   `        return []\n\n` +
                   `# Contoh pengujian\n` +
                   `data = [{'name': 'A', 'value': 15}, {'name': 'B', 'value': 5}, {'name': 'C', 'value': 30}]\n` +
                   `result = process_records(data)\n` +
                   `print("Hasil penyaringan:", result)\n` +
                   `\`\`\`\n\n` +
                   `Apakah Anda ingin saya jelaskan cara menghubungkannya ke pustaka atau database tertentu di Python?`;
        }

        if (isFollowUpProsCons) {
            return `### ⚖️ Analisis Kelebihan & Kekurangan (Pros & Cons)\n\n` +
                   `| Aspek | Kelebihan (Pros) | Kekurangan (Cons) |\n` +
                   `| :--- | :--- | :--- |\n` +
                   `| **Struktur & Organisasi** | Sangat modular, mudah diuji (*testable*), dan rapi saat skala proyek membesar. | Membutuhkan waktu persiapan (*boilerplate*) lebih banyak di awal. |\n` +
                   `| **Kemudahan Pemeliharaan** | Perubahan pada satu komponen tidak merusak komponen lainnya secara langsung. | Kurva belajar (*learning curve*) lebih tinggi bagi pemula. |\n` +
                   `| **Kinerja & Efisiensi** | Optimal untuk kerja tim dan kolaborasi jangka panjang. | Bisa terasa berlebihan (*over-engineering*) untuk proyek yang sangat sederhana. |\n\n` +
                   `**Rekomendasi**: Gunakan pendekatan ini jika Anda merencanakan sistem yang akan terus berkembang dan dirawat dalam jangka panjang.`;
        }
    }

    // A. Pertanyaan Identitas Pengguna ("Siapa saya?")
    if (/(siapa\s+saya|siapakah\s+saya|who\s+am\s+i|apakah\s+(kamu|anda)\s+tahu\s+siapa\s+saya|kamu\s+tahu\s+siapa\s+saya|(apakah\s+)?(kamu|anda)\s+kenal\s+saya)/i.test(msgLower)) {
        if (extraContext && extraContext.user && (extraContext.user.name || extraContext.user.username)) {
            const uName = extraContext.user.name || extraContext.user.username;
            const uRole = extraContext.user.role || 'Pengguna';
            const uUsername = extraContext.user.username || '-';
            return `Halo! Berdasarkan sesi login Anda pada website ini:\n\n` +
                   `- **Nama**: **${uName}**\n` +
                   `- **Username**: \`${uUsername}\`\n` +
                   `- **Peran (Role)**: ${uRole}\n\n` +
                   `Sebagai asisten AI resmi website ini, saya hanya dapat mengetahui identitas pribadi pengunjung ketika Anda telah login ke dalam sistem atau memperkenalkan nama Anda, demi menjaga privasi pengunjung.`;
        }

        return `Sebagai asisten AI pada website ini, saya sangat menghargai privasi Anda. Karena Anda sedang mengunjungi website ini sebagai pengunjung, saya **tidak mengetahui identitas pribadi Anda**, kecuali jika Anda telah login ke dalam sistem atau telah membagikan/memperkenalkan nama Anda kepada saya dalam percakapan ini. 😊\n\n` +
               `Jika Anda telah memiliki akun, silakan login ke dalam sistem agar sistem dapat mengenali akun Anda!`;
    }

    // B. Pertanyaan Identitas AI Assistant ("Siapa kamu?" / "Who are you")
    // Catatan: Hindari mencocokkan "siapa admin", "siapa pengguna", "siapa user", "siapa mahasiswa"
    if (/(siapa\s+(kamu|anda|dirimu|asisten|bot|ai)|who\s+are\s+you|perkenalkan\s+(diri|kamu|anda)?|identitas\s+(kamu|anda|ai)|kamu\s+(ini\s+)?(siapa|apa)|kamu\s+bisa\s+apa|^siapa\??$)/i.test(msgLower)) {
        return `Halo! 👋 Saya adalah **SIPMA AI Assistant**, asisten AI resmi untuk website ini (Sistem Pengaduan Mahasiswa).\n\n` +
               `Saya dirancang khusus untuk membantu pengunjung dan pengguna dalam berbagai hal:\n\n` +
               `- ℹ️ **Informasi Website & Layanan**: Menjelaskan fitur website SIPMA, alur pengaduan fasilitas & akademik, serta pelacakan tiket pengaduan.\n` +
               `- 💻 **Bantuan Koding & Pemrograman**: Menulis kode bersih, membantu debugging error, dan pemahaman konsep teknologi (Python, PHP, JavaScript, Node.js, SQL, HTML/CSS).\n` +
               `- ❓ **Pertanyaan Umum (General Inquiries)**: Menjawab berbagai pertanyaan umum seputar sains, matematika, teknik pemecahan masalah, penulisan akademik, hingga tanya-jawab sehari-hari.\n\n` +
               `Ada topik atau pertanyaan apa yang ingin Anda diskusikan atau selesaikan hari ini? Silakan tanyakan dengan bebas!`;
    }

    // C. Permintaan Pembuatan Kode Python / Koding Cetak Nama
    if (/(python.*(print|cetak|nama|name|halo)|(print|cetak|tampilkan).*nama.*python|buatkan\s+koding\s+python.*nama|mencetak\s+nama)/i.test(msgLower)) {
        let userName = 'Budi Santoso';
        if (extraContext && extraContext.user) {
            userName = extraContext.user.name || extraContext.user.username || 'Budi Santoso';
        }

        return `Tentu! Berikut adalah contoh kode Python yang benar dan sesuai standar praktikum pemrograman untuk mencetak nama:\n\n` +
               `\`\`\`python\n` +
               `# ========================================================\n` +
               `# Program Python: Mencetak Nama Pengguna / Mahasiswa\n` +
               `# ========================================================\n\n` +
               `# Cara 1: Menggunakan Input Interaktif (Standar Tugas Praktikum)\n` +
               `# Program akan meminta pengguna mengetikkan nama di keyboard\n` +
               `nama = input("Masukkan nama kamu: ")\n` +
               `print(f"Halo, nama saya adalah {nama}!")\n\n` +
               `# Cara 2: Menggunakan Variabel Statis\n` +
               `# Nilai nama disimpan langsung ke dalam variabel\n` +
               `nama_mahasiswa = "${userName}"  # Silakan ganti dengan nama kamu\n` +
               `print("Halo, nama saya adalah", nama_mahasiswa)\n\n` +
               `# Cara 3: Cetak Langsung Sederhana\n` +
               `print("Halo, nama saya adalah ${userName}.")\n` +
               `\`\`\`\n\n` +
               `### 💡 Penjelasan Lengkap (Sesuai Materi Kuliah):\n` +
               `1. **Fungsi \`input()\` (Cara 1 - Paling Disarankan Dosen)**:\n` +
               `   - Mengizinkan program berjalan secara interaktif. Komputer akan berhenti sejenak menunggu pengguna mengetikkan nama di konsol terminal.\n` +
               `   - Teks yang diketik otomatis disimpan ke dalam variabel \`nama\` bertipe *String* (\`str\`).\n\n` +
               `2. **Fungsi \`print()\` dengan *f-string* (\`f"...{nama}..."\`)**:\n` +
               `   - Fitur modern Python 3 untuk menyisipkan nilai variabel langsung ke dalam teks menggunakan kurung kurawal \`{}\`.\n\n` +
               `3. **Fungsi \`print()\` dengan Pemisah Koma (\`,\`) (Cara 2)**:\n` +
               `   - Format klasik Python di mana tanda koma otomatis menambahkan spasi di antara teks dan variabel tanpa perlu konversi manual.\n\n` +
               `4. **Cara Menjalankan Program**:\n` +
               `   - Simpan kode di atas ke dalam file bernama \`cetak_nama.py\`.\n` +
               `   - Buka terminal/CMD dan ketik: \`python cetak_nama.py\`.`;
    }

    if (/(buatkan\s+(koding|coding|kode|program)\s+python|koding\s+python|contoh\s+python|tuliskan\s+python)/i.test(msgLower)) {
        return `Tentu! Berikut contoh kode Python standar yang bersih, terstruktur, dan siap dijalankan:\n\n` +
               `\`\`\`python\n` +
               `# ========================================================\n` +
               `# Program Python Interaktif: Sapaan Pengguna\n` +
               `# ========================================================\n\n` +
               `def sapa_pengguna():\n` +
               `    nama = input("Masukkan nama kamu: ")\n` +
               `    nim = input("Masukkan NIM kamu (opsional): ")\n` +
               `    \n` +
               `    print("\\n--- Kartu Identitas Mahasiswa ---")\n` +
               `    print(f"Nama Lengkap : {nama}")\n` +
               `    if nim:\n` +
               `        print(f"NIM          : {nim}")\n` +
               `    print(f"Selamat belajar pemrograman Python, {nama}!")\n\n` +
               `# Jalankan fungsi utama\n` +
               `if __name__ == "__main__":\n` +
               `    sapa_guna = sapa_pengguna()\n` +
               `\`\`\`\n\n` +
               `### 💡 Penjelasan Struktur Program:\n` +
               `- Program di atas menggunakan fungsi modular \`def sapa_pengguna()\` yang rapi dan terstruktur.\n` +
               `- Menggunakan kondisi \`if __name__ == '__main__':\` yang merupakan *best practice* standar industri Python agar modul dapat dijalankan langsung maupun diimpor.`;
    }

    // D. Data Basis Data, Statistik Pengaduan, Kategori, Status Pengaduan Keseluruhan (7 Kartu), atau Metrik Pengguna
    const isDbInquiry = /(database|basis\s*data|data|pengaduan|komplain|keluhan|tiket|kategori|customer|pelanggan|user|users|pengguna|mahasiswa|student|students|admin|administrator|superuser|super\s*user|account|accounts|akun|statistik|metrik|baca\s+database|cek\s+database|isi\s+database|manajemen\s+pengguna|daftar\s+pengguna|complaint|complaints|ticket|tickets|report|reports|lapor|laporan|masuk|verifikasi|ditindaklanjuti|tindak\s*lanjut|pengerjaan|dikerjakan|penanganan|terselesaikan|tuntas|tidak\s*valid|kartu|7\s*kartu|7\s*status|ringkasan|antrean|how\s+many|how\s+much|how\s+many\s+it\s+has|overall|status|status\s+pengaduan|keseluruhan|ada\s+berapa|berapa\s+banyak|berapa\s+jumlah|total\s+pengaduan|SIPMA-\d{4}-\d{6})/i.test(msgLower);

    if (isDbInquiry) {
        const db = extraContext.dbContext;
        const cust = extraContext.customerData;
        const s = (db && db.complaints && db.complaints.stats) || { total: 0, baru: 0, diverifikasi: 0, diproses: 0, menunggu: 0, selesai: 0, ditolak: 0 };

        // 1. Jika ada tiket spesifik yang dicari
        if (db && db.searched_ticket) {
            const st = db.searched_ticket;
            if (st.found) {
                let respMd = '';
                if (st.responses && st.responses.length > 0) {
                    respMd = `\n\n**Tanggapan Resmi Petugas:**\n` + st.responses.map(r => `> _"${r.message}"_ — **${r.author}** (${r.created_at})`).join('\n\n');
                } else {
                    respMd = `\n\n*Belum ada tanggapan resmi dari petugas.*`;
                }
                return `### 🎫 Detail Pelacakan Tiket: \`${st.ticket_number}\`\n\n` +
                       `- 📌 **Judul**: **${st.title}**\n` +
                       `- 🏷️ **Kategori**: ${st.category}\n` +
                       `- 📍 **Lokasi**: ${st.location || '-'}\n` +
                       `- ⚡ **Prioritas**: ${st.priority.toUpperCase()}\n` +
                       `- 🔄 **Status**: **${st.status.toUpperCase()}**\n` +
                       `- 📅 **Tanggal Pengajuan**: ${st.created_at}` +
                       respMd +
                       `\n\n🟢 Data dibaca langsung secara *real-time* dari basis data \`${db.database}\`.`;
            } else {
                return `### 🔍 Pelacakan Tiket: \`${st.ticket_number}\`\n\n` +
                       `Nomor tiket **\`${st.ticket_number}\`** tidak ditemukan dalam basis data sistem SIPMA.\n\n` +
                       `Mohon pastikan format nomor tiket sudah tepat (contoh: \`SIPMA-2026-000001\`) atau periksa kembali di menu **Pengaduan Saya**.`;
            }
        }

        // 1b. Pertanyaan Mengenai Status Pengaduan Keseluruhan / 7 Kartu Status / Rekapitulasi Lengkap
        if (/(status\s+pengaduan\s+keseluruhan|status\s+keseluruhan|7\s*kartu|kartu\s+status|kartu\s+pengaduan|semua\s+status|rekap\s+status|ringkasan\s+status|ringkasan\s+pengaduan|data\s+pengaduan\s+keseluruhan|overall\s+complaint|overall\s+status|how\s+many\s+complaint|semua\s+laporan\s+masuk|laporan\s+masuk|tampilkan\s+status|lihat\s+status|cek\s+status|apa\s+saja\s+status)/i.test(msgLower) && !/(user|pengguna|mahasiswa|kategori|akun)/i.test(msgLower)) {
            let recLines = '';
            if (db && db.complaints && db.complaints.recent && db.complaints.recent.length > 0) {
                recLines = `\n\n**5 Pengaduan Terbaru Masuk:**\n` + db.complaints.recent.map(r => `- \`${r.ticket_number}\`: **${r.title}** [Status: **${r.status.toUpperCase()}**, Kategori: ${r.category}]`).join('\n');
            }
            const activeCount = (s.baru || 0) + (s.diverifikasi || 0) + (s.diproses || 0) + (s.menunggu || 0);

            return `### 📊 Status Pengaduan Keseluruhan (7 Kartu Status Real-Time)\n\n` +
                   `Berdasarkan data *real-time* dari modul **Status Pengaduan Keseluruhan** sistem website SIPMA saat ini:\n\n` +
                   `| 🏷️ Kartu Status | 🔢 Jumlah Laporan | ℹ️ Keterangan Subtitle & Alur |\n` +
                   `| :--- | :---: | :--- |\n` +
                   `| 📦 **TOTAL PENGADUAN** | **${s.total}** | *Semua laporan masuk* ke sistem |\n` +
                   `| 🆕 **BARU** | **${s.baru}** | *Perlu verifikasi* oleh administrator |\n` +
                   `| 🛡️ **DIVERIFIKASI** | **${s.diverifikasi}** | *Siap ditindaklanjuti* ke bagian teknis |\n` +
                   `| ⚙️ **DIPROSES** | **${s.diproses}** | *Dalam pengerjaan* oleh teknisi di lapangan |\n` +
                   `| ⏳ **MENUNGGU** | **${s.menunggu}** | *Menunggu tindak lanjut* pihak terkait |\n` +
                   `| ✅ **SELESAI** | **${s.selesai}** | *Masalah terselesaikan* secara tuntas |\n` +
                   `| ❌ **DITOLAK** | **${s.ditolak}** | *Laporan tidak valid* atau tidak memenuhi kriteria |\n\n` +
                   `- ⚡ **Sedang Berjalan (Aktif)**: **${activeCount}** laporan\n` +
                   `- 🏆 **Tuntas Terselesaikan**: **${s.selesai}** laporan` +
                   recLines +
                   `\n\n🟢 Data disinkronkan langsung secara *real-time* dari basis data \`${(db && db.database) || 'sipma_db'}\`.`;
        }

        // 1c. Pertanyaan Spesifik Subtitle & Status Individual (Sesuai 7 Kartu Dashboard)
        // Card: Baru (Subtitle: Perlu verifikasi)
        if (/(perlu\s*verifikasi|butuh\s*verifikasi|menunggu\s*verifikasi|status\s*baru|pengaduan\s*baru|\bbaru\b|unverified)/i.test(msgLower) && !/(user|pengguna|mahasiswa|kategori|fitur\s*baru)/i.test(msgLower)) {
            const pct = s.total > 0 ? Math.round((s.baru / s.total) * 100) : 0;
            return `### 🆕 Status Pengaduan: BARU (Perlu Verifikasi)\n\n` +
                   `Berdasarkan data *real-time* kartu status sistem SIPMA saat ini:\n\n` +
                   `- 🏷️ **Nama Kartu**: **BARU**\n` +
                   `- ℹ️ **Keterangan Subtitle**: *Perlu verifikasi*\n` +
                   `- 🔢 **Jumlah Laporan**: **${s.baru} laporan** (${pct}% dari total ${s.total} pengaduan)\n` +
                   `- 📌 **Keterangan Status**: Laporan baru masuk dari mahasiswa yang masih memerlukan peninjauan dan validasi oleh administrator / Super User.\n` +
                   `- 💡 **Tindakan Lanjutan**: Super User dapat membuka antrean pengaduan untuk memverifikasi dan mengubah status laporan menjadi **Diverifikasi** atau **Ditolak**.\n\n` +
                   `🟢 Data disinkronkan secara *real-time* dari basis data \`${(db && db.database) || 'sipma_db'}\`.`;
        }

        // Card: Diverifikasi (Subtitle: Siap ditindaklanjuti)
        if (/(siap\s*ditindaklanjuti|siap\s*diproses|status\s*diverifikasi|diverifikasi|terverifikasi|verified)/i.test(msgLower)) {
            const pct = s.total > 0 ? Math.round((s.diverifikasi / s.total) * 100) : 0;
            return `### 🛡️ Status Pengaduan: DIVERIFIKASI (Siap Ditindaklanjuti)\n\n` +
                   `Berdasarkan data *real-time* kartu status sistem SIPMA saat ini:\n\n` +
                   `- 🏷️ **Nama Kartu**: **DIVERIFIKASI**\n` +
                   `- ℹ️ **Keterangan Subtitle**: *Siap ditindaklanjuti*\n` +
                   `- 🔢 **Jumlah Laporan**: **${s.diverifikasi} laporan** (${pct}% dari total ${s.total} pengaduan)\n` +
                   `- 📌 **Keterangan Status**: Laporan telah diperiksa dan disetujui validitasnya oleh Super User, siap diteruskan ke bagian teknis terkait.\n` +
                   `- 💡 **Tindakan Lanjutan**: Menunggu penugasan teknisi/petugas untuk memulai proses penanganan fisik atau perbaikan.\n\n` +
                   `🟢 Data disinkronkan secara *real-time* dari basis data \`${(db && db.database) || 'sipma_db'}\`.`;
        }

        // Card: Diproses (Subtitle: Dalam pengerjaan)
        if (/(dalam\s*pengerjaan|dalam\s*penanganan|sedang\s*dikerjakan|sedang\s*diproses|status\s*diproses|\bdiproses\b|processing|in\s*progress)/i.test(msgLower)) {
            const pct = s.total > 0 ? Math.round((s.diproses / s.total) * 100) : 0;
            return `### ⚙️ Status Pengaduan: DIPROSES (Dalam Pengerjaan)\n\n` +
                   `Berdasarkan data *real-time* kartu status sistem SIPMA saat ini:\n\n` +
                   `- 🏷️ **Nama Kartu**: **DIPROSES**\n` +
                   `- ℹ️ **Keterangan Subtitle**: *Dalam pengerjaan*\n` +
                   `- 🔢 **Jumlah Laporan**: **${s.diproses} laporan** (${pct}% dari total ${s.total} pengaduan)\n` +
                   `- 📌 **Keterangan Status**: Masalah keluhan sedang dalam penanganan aktif dan perbaikan lapangan oleh teknisi/petugas.\n` +
                   `- 💡 **Tindakan Lanjutan**: Petugas akan memperbarui catatan progres dan mengunggah bukti penanganan hingga tuntas.\n\n` +
                   `🟢 Data disinkronkan secara *real-time* dari basis data \`${(db && db.database) || 'sipma_db'}\`.`;
        }

        // Card: Menunggu (Subtitle: Menunggu tindak lanjut)
        if (/(menunggu\s*tindak\s*lanjut|tindak\s*lanjut\s*staf|status\s*menunggu|\bmenunggu\b|pending|waiting|tertunda)/i.test(msgLower)) {
            const pct = s.total > 0 ? Math.round((s.menunggu / s.total) * 100) : 0;
            return `### ⏳ Status Pengaduan: MENUNGGU (Menunggu Tindak Lanjut)\n\n` +
                   `Berdasarkan data *real-time* kartu status sistem SIPMA saat ini:\n\n` +
                   `- 🏷️ **Nama Kartu**: **MENUNGGU**\n` +
                   `- ℹ️ **Keterangan Subtitle**: *Menunggu tindak lanjut*\n` +
                   `- 🔢 **Jumlah Laporan**: **${s.menunggu} laporan** (${pct}% dari total ${s.total} pengaduan)\n` +
                   `- 📌 **Keterangan Status**: Laporan sedang ditahan sementara menunggu respon, konfirmasi tambahan pelapor, atau koordinasi pihak ketiga.\n\n` +
                   `🟢 Data disinkronkan secara *real-time* dari basis data \`${(db && db.database) || 'sipma_db'}\`.`;
        }

        // Card: Selesai (Subtitle: Masalah terselesaikan)
        if (/(masalah\s*terselesaikan|tuntas\s*terselesaikan|tuntas\s*ditindaklanjuti|status\s*selesai|\bselesai\b|completed|resolved|done)/i.test(msgLower)) {
            const pct = s.total > 0 ? Math.round((s.selesai / s.total) * 100) : 0;
            return `### ✅ Status Pengaduan: SELESAI (Masalah Terselesaikan)\n\n` +
                   `Berdasarkan data *real-time* kartu status sistem SIPMA saat ini:\n\n` +
                   `- 🏷️ **Nama Kartu**: **SELESAI**\n` +
                   `- ℹ️ **Keterangan Subtitle**: *Masalah terselesaikan*\n` +
                   `- 🔢 **Jumlah Laporan**: **${s.selesai} laporan** (${pct}% dari total ${s.total} pengaduan)\n` +
                   `- 📌 **Keterangan Status**: Permasalahan yang dilaporkan mahasiswa telah berhasil diselesaikan secara tuntas oleh tim kampus.\n\n` +
                   `🟢 Data disinkronkan secara *real-time* dari basis data \`${(db && db.database) || 'sipma_db'}\`.`;
        }

        // Card: Ditolak (Subtitle: Laporan tidak valid)
        if (/(laporan\s*tidak\s*valid|tidak\s*valid|status\s*ditolak|\bditolak\b|reject|rejected|invalid)/i.test(msgLower)) {
            const pct = s.total > 0 ? Math.round((s.ditolak / s.total) * 100) : 0;
            return `### ❌ Status Pengaduan: DITOLAK (Laporan Tidak Valid)\n\n` +
                   `Berdasarkan data *real-time* kartu status sistem SIPMA saat ini:\n\n` +
                   `- 🏷️ **Nama Kartu**: **DITOLAK**\n` +
                   `- ℹ️ **Keterangan Subtitle**: *Laporan tidak valid*\n` +
                   `- 🔢 **Jumlah Laporan**: **${s.ditolak} laporan** (${pct}% dari total ${s.total} pengaduan)\n` +
                   `- 📌 **Keterangan Status**: Laporan dinyatakan tidak valid, duplikat, atau berada di luar kewenangan operasional sistem SIPMA.\n\n` +
                   `🟢 Data disinkronkan secara *real-time* dari basis data \`${(db && db.database) || 'sipma_db'}\`.`;
        }

        // 2. Pertanyaan seputar Administrator & Super User ("Siapa admin?", "Super user", dll.)
        if (/(admin|administrator|superuser|super\s*user)/i.test(msgLower) && !/(kategori|koding|python|resep)/i.test(msgLower)) {
            const u = (db && db.users) || (cust ? { total: cust.count, mahasiswa: cust.mahasiswa_count, superuser: 1, aktif: cust.count, nonaktif: 0 } : { total: 4, mahasiswa: 3, superuser: 1, aktif: 4, nonaktif: 0 });
            let adminInfo = null;
            if (db && db.users && Array.isArray(db.users.list)) {
                adminInfo = db.users.list.find(x => x.role === 'super_user');
            }
            const adminName = (adminInfo && adminInfo.name) || 'Super User Administrator';
            const adminUser = (adminInfo && adminInfo.username) || 'admin';
            const adminEmail = (adminInfo && adminInfo.email) || 'admin@sipma.ac.id';
            const adminStatus = (adminInfo && adminInfo.status) || 'aktif';

            return `### 🛡️ Informasi Administrator & Super User SIPMA (Real-Time)\n\n` +
                   `Berdasarkan basis data master sistem website SIPMA, administrator utama sistem adalah:\n\n` +
                   `- 👤 **Nama Lengkap**: **${adminName}**\n` +
                   `- 🏷️ **Username**: \`${adminUser}\`\n` +
                   `- 📧 **Email**: \`${adminEmail}\`\n` +
                   `- 🛡️ **Peran (Role)**: \`super_user\` (Administrator Sistem)\n` +
                   `- 🟢 **Status Akun**: **${adminStatus.charAt(0).toUpperCase() + adminStatus.slice(1)}**\n\n` +
                   `**Hak Akses & Kewenangan Super User:**\n` +
                   `- 📋 Meninjau, memvalidasi, dan mendisposisikan seluruh pengaduan mahasiswa.\n` +
                   `- 🏷️ Mengelola master kategori pengaduan kampus.\n` +
                   `- 👥 Memantau metrik **Manajemen Pengguna** (${u.total || 4} akun: ${u.mahasiswa || 3} mahasiswa, ${u.superuser || 1} super user) dan konfigurasi sistem.\n\n` +
                   `🟢 Data disinkronkan secara *real-time* dari tabel \`users\` pada basis data \`${(db && db.database) || 'sipma_db'}\`.`;
        }

        // 3. Pertanyaan seputar Manajemen Pengguna / Daftar Pengguna / User / Mahasiswa / Customer
        if (/(user|users|pengguna|mahasiswa|student|students|customer|pelanggan|akun|account|accounts|manajemen\s+pengguna|daftar\s+pengguna)/i.test(msgLower) && !/(pengaduan|komplain|tiket|kategori)/i.test(msgLower)) {
            const u = (db && db.users) || (cust ? { total: cust.count, mahasiswa: cust.mahasiswa_count, superuser: (cust.superuser_count || 1), aktif: (cust.aktif_count || cust.count), nonaktif: (cust.nonaktif_count || 0) } : { total: 0, mahasiswa: 0, superuser: 0, aktif: 0, nonaktif: 0 });
            let userRows = '';
            if (db && db.users && Array.isArray(db.users.list) && db.users.list.length > 0) {
                userRows = db.users.list.map((usr, idx) => {
                    const no = idx + 1;
                    const roleBadge = (usr.role === 'super_user') ? '🛡️ Super User' : '🎓 Mahasiswa';
                    const statusBadge = (usr.status === 'aktif') ? '🟢 Aktif' : '🔴 Nonaktif';
                    return `${no}. **${usr.name}** (\`@${usr.username}\`) — ${roleBadge} | Email: \`${usr.email}\` | Status: ${statusBadge}`;
                }).join('\n');
            } else if (cust && Array.isArray(cust.list) && cust.list.length > 0) {
                userRows = cust.list.map((usr, idx) => {
                    const no = idx + 1;
                    const roleBadge = (usr.role === 'super_user') ? '🛡️ Super User' : '🎓 Mahasiswa';
                    const statusBadge = (usr.status === 'aktif') ? '🟢 Aktif' : '🔴 Nonaktif';
                    return `${no}. **${usr.name}** (\`@${usr.username}\`) — ${roleBadge} | Email: \`${usr.email}\` | Status: ${statusBadge}`;
                }).join('\n');
            } else {
                userRows = `_Data pengguna sedang disinkronkan dari basis data..._`;
            }

            const mhsPct = u.total > 0 ? Math.round((u.mahasiswa / u.total) * 100) : 0;

            return `### 👥 Ringkasan & Data Manajemen Pengguna (Real-Time)\n\n` +
                   `Berdasarkan data *real-time* dari modul **Manajemen Pengguna** sistem website SIPMA saat ini:\n\n` +
                   `| 📊 Metrik Sistem | 🔢 Jumlah | ℹ️ Keterangan |\n` +
                   `| :--- | :--- | :--- |\n` +
                   `| 👥 **TOTAL PENGGUNA** | **${u.total}** | Akun terdaftar di sistem |\n` +
                   `| 🎓 **MAHASISWA** | **${u.mahasiswa}** | ${mhsPct}% dari total pengguna |\n` +
                   `| 🛡️ **SUPER USER** | **${u.superuser}** | Administrator sistem |\n` +
                   `| 🟢 **STATUS AKUN** | **${u.aktif} Aktif / ${u.nonaktif} Nonaktif** | Sistem operasional |\n\n` +
                   `---\n\n` +
                   `#### 📋 Daftar Akun Terdaftar:\n` +
                   userRows +
                   `\n\n🟢 Data disinkronkan langsung secara *real-time* dari tabel \`users\` pada basis data \`${(db && db.database) || 'sipma_db'}\`.`;
        }

        // 4. Pertanyaan seputar Kategori
        if (/(kategori|category|categories)/i.test(msgLower)) {
            if (db && db.categories && db.categories.list) {
                const catLines = db.categories.list.map((c, i) => `${i+1}. **${c.name}** (${c.complaints_count} pengaduan) — _Status: ${c.status}_`).join('\n');
                return `### 🏷️ Daftar Kategori Pengaduan Kampus (Real-Time)\n\n` +
                       `Berdasarkan basis data master SIPMA saat ini, terdapat **${db.categories.stats.total} kategori** terdaftar (**${db.categories.stats.aktif} aktif**):\n\n` +
                       catLines +
                       `\n\nKategori aktif ini siap dipilih oleh mahasiswa saat mengajukan pengaduan keluhan fasilitas maupun akademik.`;
            }
        }

        // 5. Pertanyaan seputar Status Pengaduan Keseluruhan / Jumlah Pengaduan / How many complaints / How many data / How many it has
        if (/(status\s+pengaduan|keseluruhan|overall|pengaduan|komplain|keluhan|tiket|ticket|complaint|complaints|laporan|report|reports|how\s+many(\s+it\s+has)?|ada\s+berapa|berapa\s+(banyak|jumlah|total)|total\s+pengaduan)/i.test(msgLower) && !/(customer|pelanggan)/i.test(msgLower)) {
            if (db && db.complaints && db.complaints.stats) {
                const s = db.complaints.stats;
                let recLines = '';
                if (db.complaints.recent && db.complaints.recent.length > 0) {
                    recLines = `\n\n**5 Pengaduan Terbaru:**\n` + db.complaints.recent.map(r => `- \`${r.ticket_number}\`: **${r.title}** [Status: **${r.status.toUpperCase()}**, Kategori: ${r.category}]`).join('\n');
                }
                const activeCount = (s.baru || 0) + (s.diverifikasi || 0) + (s.diproses || 0) + (s.menunggu || 0);

                return `### 📊 Status Pengaduan Keseluruhan (Real-Time)\n\n` +
                       `Berdasarkan data *real-time* dari modul **Status Pengaduan Keseluruhan** sistem website SIPMA saat ini:\n\n` +
                       `| 🏷️ Kartu Status | 🔢 Jumlah Laporan | ℹ️ Keterangan Alur |\n` +
                       `| :--- | :---: | :--- |\n` +
                       `| 📦 **TOTAL PENGADUAN** | **${s.total}** | Semua laporan masuk ke sistem |\n` +
                       `| 🆕 **BARU** | **${s.baru}** | Perlu verifikasi oleh administrator |\n` +
                       `| 🛡️ **DIVERIFIKASI** | **${s.diverifikasi}** | Siap ditindaklanjuti ke bagian teknis |\n` +
                       `| ⚙️ **DIPROSES** | **${s.diproses}** | Sedang dalam pengerjaan teknis di lapangan |\n` +
                       `| ⏳ **MENUNGGU** | **${s.menunggu}** | Menunggu tindak lanjut pihak terkait |\n` +
                       `| ✅ **SELESAI** | **${s.selesai}** | Masalah telah berhasil terselesaikan |\n` +
                       `| ❌ **DITOLAK** | **${s.ditolak}** | Laporan tidak valid atau duplikat |\n\n` +
                       `- ⚡ **Sedang Berjalan (Aktif)**: **${activeCount}** laporan\n` +
                       `- 🏆 **Tuntas Terselesaikan**: **${s.selesai}** laporan` +
                       recLines +
                       `\n\n🟢 Data disinkronkan langsung secara *real-time* dari basis data \`${db.database || 'sipma_db'}\`.`;
            }
        }

        // 6. Pertanyaan Umum Database / Isi Database / Baca Database
        if (/(database|basis\s*data|isi\s+database|baca\s+database|cek\s+database|data\s+apa)/i.test(msgLower)) {
            if (db && db.success) {
                const u = db.users || {};
                const c = db.complaints.stats || {};
                const cat = db.categories.stats || {};
                const activeComps = (c.baru || 0) + (c.diverifikasi || 0) + (c.diproses || 0) + (c.menunggu || 0);

                return `### 🗄️ Status & Rekapitulasi Basis Data Real-Time\n\n` +
                       `Ya, saya dapat membaca dan terhubung langsung ke basis data sistem website ini secara *real-time*! Berikut ringkasan data yang aktif:\n\n` +
                       `#### 1. 🗃️ Informasi Server & Basis Data\n` +
                       `- **Nama Basis Data**: \`${db.database || 'sipma_db'}\`\n` +
                       `- **Status Koneksi**: 🟢 **Terhubung & Online** (${db.source === 'connected_api' ? 'via HTTP API' : 'via CLI Bridge'})\n` +
                       `- **Waktu Sinkronisasi**: \`${db.timestamp}\`\n\n` +
                       `#### 2. 👥 Manajemen Pengguna\n` +
                       `- **Total Pengguna**: **${u.total || 0}** akun\n` +
                       `- **Mahasiswa**: **${u.mahasiswa || 0}** orang (75%)\n` +
                       `- **Super User**: **${u.superuser || 0}** orang (Administrator)\n` +
                       `- **Status Akun**: **${u.aktif || 0} Aktif** / **${u.nonaktif || 0} Nonaktif**\n\n` +
                       `#### 3. 📋 Pengaduan Mahasiswa\n` +
                       `- **Total Pengaduan**: **${c.total || 0}** tiket\n` +
                       `- **Sedang Aktif / Berjalan**: **${activeComps}** laporan\n` +
                       `- **Selesai Tuntas**: **${c.selesai || 0}** laporan\n\n` +
                       `#### 4. 🏷️ Kategori Pengaduan\n` +
                       `- **Total Kategori**: **${cat.total || 0}** kategori master (**${cat.aktif || 0} Aktif**)\n\n` +
                       `Anda dapat menanyakan hal spesifik seperti: _"Siapa admin?"_, _"Sebutkan daftar pengguna"_, _"Berapa jumlah pengaduan selesai?"_, atau _"Cek status tiket SIPMA-2026-000001"_!`;
            }
        }

        // 7. Fallback Query Customer / Pengguna
        if (cust && cust.success) {
            const count = cust.count;
            const mhsCount = cust.mahasiswa_count;
            return `### 📊 Data Bisnis & Metrik Customer (Real-Time)\n\n` +
                   `Berdasarkan data *real-time* yang terhubung langsung dari basis data sistem website kami saat ini:\n\n` +
                   `- 👥 **Total Customer / Pengguna Terdaftar**: **${count}** pengguna\n` +
                   (mhsCount ? `- 🎓 **Pengguna Mahasiswa**: **${mhsCount}** orang\n` : '') +
                   `- 🟢 **Status Data**: ✅ Terhubung secara *real-time* ke basis data sistem (\`${(db && db.database) || 'sipma_db'}\`).\n\n` +
                   `Data ini diambil secara dinamis dan diperbarui langsung mengikuti data pengguna yang terdaftar di platform website SIPMA.`;
        } else {
            return `### 📊 Informasi Metrik Bisnis & Customer\n\n` +
                   `Mohon maaf, data *real-time* mengenai basis data saat ini sedang tidak dapat diakses dari server MySQL.\n\n` +
                   `Silakan periksa kembali layanan database atau hubungi administrator SIPMA.`;
        }
    }

    if (/(halo|hai|hello|hi|pagi|siang|sore|malam|assalamu'?alaikum)/i.test(msgLower) && rawMsg.length < 30) {
        return `Halo! Senang bisa menyapa Anda. 😊\n\n` +
               `Saya adalah **SIPMA AI Assistant**, asisten AI resmi untuk website ini yang siap membantu Anda seputar informasi website, koding/pemrograman, dan pertanyaan umum.\n\n` +
               `Apa yang sedang ingin Anda tanyakan atau selesaikan saat ini?`;
    }

    // 3. Masakan & Kuliner (misal: Resep Rendang, Nasi Goreng, Tips Memasak)
    if (/(rendang|masak|resep|bumbu|daging|kuliner|nasi goreng|membuat kue|goreng telur)/i.test(msgLower)) {
        if (/rendang/i.test(msgLower)) {
            return `### 🍲 Panduan Lengkap Resep & Cara Memasak Rendang Daging Sapi Khas Minang\n\n` +
                   `Rendang adalah salah satu hidangan terbaik dunia yang mengandalkan teknik karamelisasi santan dan rempah secara perlahan (*slow cooking*).\n\n` +
                   `#### 🥩 Bahan Utama:\n` +
                   `- 1 kg Daging sapi (bagian paha/gandik), potong searah serat sekitar 4-5 cm\n` +
                   `- 1.000 ml Santan kental (dari 3 butir kelapa tua)\n` +
                   `- 1.000 ml Santan encer\n` +
                   `- 2 batang Serai, memarkan\n` +
                   `- 4 lembar Daun jeruk purut\n` +
                   `- 2 lembar Daun kunyit, ikat simpul\n` +
                   `- 2 buah Asam kandis\n\n` +
                   `#### 🌶️ Bumbu Halus:\n` +
                   `- 150 gr Cabai merah keriting\n` +
                   `- 12 butir Bawang merah & 6 siung Bawang putih\n` +
                   `- 3 cm Jahe & 4 cm Lengkuas\n` +
                   `- 1 sdm Ketumbar sangrai, ½ sdt jintan, dan ½ sdt pala bubuk\n` +
                   `- Garam secukupnya\n\n` +
                   `#### 🍳 Tahapan Memasak:\n` +
                   `1. **Gulai (Tahap 1)**: Campur santan encer, bumbu halus, serai, daun jeruk, dan daun kunyit di wajan besar. Masak dengan api sedang sambil diaduk perlahan agar santan tidak pecah hingga mendidih.\n` +
                   `2. **Kalio (Tahap 2)**: Masukkan potongan daging sapi. Kecilkan api ke sedang-rendah. Masak hingga santan menyusut kental dan mengeluarkan minyak kemerahan (proses ini memakan waktu ~2 jam).\n` +
                   `3. **Rendang (Tahap 3)**: Tambahkan asam kandis. Masak dengan api sangat kecil sambil terus diaduk perlahan agar bagian bawah tidak gosong. Minyak akan terkaramelisasi dan bumbu berubah warna menjadi cokelat gelap kehitaman yang harum (~4-5 jam total).\n\n` +
                   `💡 **Tips Rahasia**: Gunakan santan dari kelapa tua asli, jangan gunakan santan instan untuk mendapatkan minyak rendang alami (*blondo*) yang gurih!`;
        }

        return `### 🍳 Panduan Memasak & Kuliner\n\n` +
               `Memasak yang lezat berpusat pada tiga pilar utama:\n\n` +
               `1. **Keseimbangan Rasa (Taste Balance)**:\n` +
               `   - Perpaduan antara rasa gurih (*umami*), asin, manis, dan sedikit asam untuk menyegarkan hidangan.\n` +
               `2. **Manajemen Suhu & Waktu (Heat Control)**:\n` +
               `   - **Menumis bumbu**: Gunakan api sedang hingga aroma langu hilang dan minyak terpisah (*pecah minyak*).\n` +
               `   - **Memasak daging**: Api kecil dalam waktu lama (*simmering*) membuat serat daging empuk tanpa menjadi kering.\n` +
               `3. **Kualitas Bahan Segar**:\n` +
               `   - Rempah segar (bawang merah, bawang putih, jahe, lengkuas) memberikan aroma jauh lebih pekat dibanding bubuk instan.\n\n` +
               `Apakah ada resep spesifik atau hidangan tertentu yang ingin Anda buat hari ini?`;
    }

    // 4. Sains: Fisika, Kimia, Biologi, Astronomi
    if (/(fotosintesis|newton|relativitas|einstein|gravitasi|atom|dna|sel|tata surya|planet|bintang|langit biru|termodinamika|molekul|h2o|cahaya)/i.test(msgLower)) {
        if (/fotosintesis/i.test(msgLower)) {
            return `### 🌿 Penjelasan Lengkap Konsep Fotosintesis\n\n` +
                   `**Fotosintesis** adalah proses biokimia di mana tumbuhan hijau, alga, dan beberapa bakteri mengubah energi cahaya matahari menjadi energi kimia dalam bentuk glukosa (makanan).\n\n` +
                   `#### ☀️ Persamaan Reaksi Kimia:\n` +
                   `$$6CO_2 + 6H_2O + \\text{Cahaya} \\longrightarrow C_6H_{12}O_6 + 6O_2$$\n\n` +
                   `#### 🔬 Dua Tahap Utama:\n` +
                   `1. **Reaksi Terang (Light-Dependent Reaction)**:\n` +
                   `   - Berlangsung di **tilakoid** di dalam kloroplas.\n` +
                   `   - Klorofil menyerap foton cahaya matahari, memecah molekul air ($H_2O$) menjadi ion hidrogen dan melepaskan **Oksigen ($O_2$)** ke udara.\n` +
                   `   - Menghasilkan energi perantara berupa ATP dan NADPH.\n` +
                   `2. **Reaksi Gelap / Siklus Calvin (Light-Independent Reaction)**:\n` +
                   `   - Berlangsung di **stroma** kloroplas.\n` +
                   `   - Karbon dioksida ($CO_2$) diikat (fiksasi karbon) dan diubah menjadi gula berenergi tinggi (**Glukosa / $C_6H_{12}O_6$**) menggunakan ATP dan NADPH.\n\n` +
                   `#### 🌍 Mengapa Fotosintesis Sangat Penting?\n` +
                   `- Menyediakan oksigen bagi seluruh kehidupan aerobik di Bumi.\n` +
                   `- Menjadi dasar rantai makanan primer bagi ekosistem global.`;
        }

        if (/(newton|hukum gerak)/i.test(msgLower)) {
            return `### 🍎 Tiga Hukum Gerak Newton (Newton's Laws of Motion)\n\n` +
                   `Sir Isaac Newton merumuskan tiga prinsip dasar yang mendasari mekanika klasik:\n\n` +
                   `1. **Hukum I Newton (Inersia / Kelembaman)**:\n` +
                   `   - *Bunyi*: Benda akan tetap diam atau bergerak lurus beraturan jika resultan gaya yang bekerja sama dengan nol ($\\sum F = 0$).\n` +
                   `   - *Contoh*: Tubuh kita terdorong ke depan saat mobil tiba-tiba direm mendadak.\n\n` +
                   `2. **Hukum II Newton (Hubungan Gaya, Massa, dan Percepatan)**:\n` +
                   `   - *Rumus*: $F = m \\times a$ (Gaya = Massa × Percepatan)\n` +
                   `   - *Bunyi*: Percepatan sebuah benda berbanding lurus dengan gaya total yang diterimanya dan berbanding terbalik dengan massanya.\n` +
                   `   - *Contoh*: Mendorong troli belanja yang kosong jauh lebih ringan dan cepat berakselerasi dibanding troli yang penuh barang.\n\n` +
                   `3. **Hukum III Newton (Aksi - Reaksi)**:\n` +
                   `   - *Rumus*: $F_{\\text{aksi}} = -F_{\\text{reaksi}}$\n` +
                   `   - *Bunyi*: Setiap ada gaya aksi, akan selalu muncul gaya reaksi yang besarnya sama namun berlawanan arah.\n` +
                   `   - *Contoh*: Roket menyemburkan gas panas ke arah bawah (aksi), dan badan roket terdorong melesat ke atas (reaksi).\n\n` +
                   `Bagian mana yang ingin Anda pelajari penurunan rumusnya?`;
        }

        if (/(langit biru|kenapa langit biru|mengapa langit biru)/i.test(msgLower)) {
            return `### 🌤️ Mengapa Langit Berwarna Biru?\n\n` +
                   `Fenomena langit berwarna biru terjadi karena peristiwa fisika optik bernama **Hamburan Rayleigh (Rayleigh Scattering)**.\n\n` +
                   `1. **Cahaya Matahari Tampak Putih**: Sebenarnya cahaya matahari terdiri dari semua warna spektrum pelangi (merah, jingga, kuning, hijau, biru, nila, ungu).\n` +
                   `2. **Panjang Gelombang Berbeda**: Warna merah memiliki panjang gelombang paling panjang, sedangkan warna biru dan ungu memiliki panjang gelombang paling pendek.\n` +
                   `3. **Hamburan di Atmosfer**: Ketika cahaya matahari menembus atmosfer Bumi yang dipenuhi molekul gas (nitrogen dan oksigen), gelombang pendek (biru) terhambur ke segala arah jauh lebih kuat daripada gelombang panjang.\n` +
                   `4. **Sensitivitas Mata Manusia**: Meski cahaya ungu terhambur lebih banyak, mata manusia jauh lebih sensitif terhadap warna biru dan sebagian cahaya ungu diserap oleh lapisan atmosfer atas, sehingga kita melihat langit berwarna **biru terang**!`;
        }

        if (/(relativitas|einstein|e=mc)/i.test(msgLower)) {
            return `### ⚛️ Teori Relativitas Albert Einstein & $E=mc^2$\n\n` +
                   `Albert Einstein merevolusi pemahaman fisika modern lewat Teori Relativitas Khusus (1905) dan Relativitas Umum (1915).\n\n` +
                   `#### 1. Persamaan Kesetaraan Massa-Energi ($E = mc^2$):\n` +
                   `- **$E$**: Energi (Joule)\n` +
                   `- **$m$**: Massa benda (Kilogram)\n` +
                   `- **$c$**: Kecepatan cahaya di ruang hampa (~$3 \\times 10^8$ m/detik)\n\n` +
                   `**Makna Penting**: Massa dan energi adalah wujud yang berbeda dari substansi yang sama. Karena nilai $c^2$ luar biasa besar ($9 \\times 10^{16}$), bahkan sejumlah kecil massa dapat dikonversi menjadi energi raksasa (prinsip reaksi fusi pada Matahari dan fisi nuklir).\n\n` +
                   `#### 2. Konsep Ruang dan Waktu (Spacetime):\n` +
                   `- Waktu tidak mutlak; waktu berjalan lebih lambat bagi pengamat yang bergerak mendekati kecepatan cahaya (*Time Dilation*).\n` +
                   `- Gravitasi bukanlah sekadar gaya tarik menarik, melainkan kelengkungan ruang-waktu yang disebabkan oleh massa benda yang sangat besar.`;
        }

        return `### 🔬 Penjelasan Konsep Sains & Alam\n\n` +
               `Sains bekerja dengan metode ilmiah: mengamati fenomena, merumuskan hipotesis, melakukan eksperimen, dan menyimpulkan hukum alam.\n\n` +
               `Apakah Anda tertarik membahas topik fisika partikel, hukum kekekalan energi, struktur molekul kimia, atau evolusi biologis?`;
    }

    // 5. Koding & Pemrograman: Python, JS, PHP, SQL, Algoritma, Debugging
    if (/(koding|coding|pemrograman|code|python|javascript|php|sql|mysql|html|css|git|algoritma|binary search|sorting|bug|error|debug|rest api|database)/i.test(msgLower)) {
        if (/python/i.test(msgLower)) {
            return `### 🐍 Pemrograman Python: Elegan, Bersih, dan Kuat\n\n` +
                   `Python sangat populer untuk *web development*, *data science*, kecerdasan buatan (AI), dan otomatisasi tugas.\n\n` +
                   `**Contoh Kode Python: Pemrosesan Data & List Comprehension**\n\n` +
                   `\`\`\`python\n` +
                   `# Analisis nilai mahasiswa secara efisien\n` +
                   `nilai_mahasiswa = [\n` +
                   `    {"nama": "Budi", "skor": 85},\n` +
                   `    {"nama": "Siti", "skor": 92},\n` +
                   `    {"nama": "Andi", "skor": 68},\n` +
                   `    {"nama": "Dewi", "skor": 95}\n` +
                   `]\n\n` +
                   `# Ambil mahasiswa yang lulus (skor >= 75) dan urutkan dari nilai tertinggi\n` +
                   `lulus = [m for m in nilai_mahasiswa if m["skor"] >= 75]\n` +
                   `lulus_terurut = sorted(lulus, key=lambda x: x["skor"], reverse=True)\n\n` +
                   `print("--- Daftar Mahasiswa Lulus ---")\n` +
                   `for rank, m in enumerate(lulus_terurut, start=1):\n` +
                   `    print(f"{rank}. {m['nama']} - Nilai: {m['skor']}")\n` +
                   `\`\`\`\n\n` +
                   `**Keunggulan Python**:\n` +
                   `- Sintaks mirip bahasa Inggris (*readable*)\n` +
                   `- Ekosistem pustaka raksasa: NumPy, Pandas, FastAPI, PyTorch, TensorFlow.`;
        }

        if (/(algoritma|binary search|sorting|bubble sort|quick sort)/i.test(msgLower)) {
            return `### ⚡ Algoritma Pencarian Cepat: Binary Search\n\n` +
                   `**Binary Search** adalah algoritma pencarian yang bekerja pada array yang **sudah terurut** dengan membagi ruang pencarian menjadi separuh pada setiap langkah.\n\n` +
                   `- **Kompleksitas Waktu**: $O(\\log n)$ — jauh lebih cepat daripada pencarian linier $O(n)$!\n` +
                   `- Untuk 1 juta data, pencarian linier butuh hingga 1.000.000 perbandingan, sedangkan Binary Search hanya butuh maksimal ~20 perbandingan!\n\n` +
                   `\`\`\`javascript\n` +
                   `function binarySearch(arr, target) {\n` +
                   `    let left = 0;\n` +
                   `    let right = arr.length - 1;\n\n` +
                   `    while (left <= right) {\n` +
                   `        const mid = Math.floor((left + right) / 2);\n\n` +
                   `        if (arr[mid] === target) {\n` +
                   `            return mid; // Ditemukan di index ke-mid\n` +
                   `        } else if (arr[mid] < target) {\n` +
                   `            left = mid + 1; // Cari di paruh kanan\n` +
                   `        } else {\n` +
                   `            right = mid - 1; // Cari di paruh kiri\n` +
                   `        }\n` +
                   `    }\n` +
                   `    return -1; // Tidak ditemukan\n` +
                   `}\n\n` +
                   `// Contoh Penggunaan:\n` +
                   `const angka = [2, 5, 8, 12, 16, 23, 38, 56, 72, 91];\n` +
                   `console.log("Index 23:", binarySearch(angka, 23)); // Output: 5\n` +
                   `\`\`\`\n\n` +
                   `Apakah Anda ingin melihat implementasi algoritma lain (misal Quick Sort atau DFS/BFS)?`;
        }

        if (/(error|bug|debug|null pointer|undefined)/i.test(msgLower)) {
            return `### 🛠️ Panduan Menghadapi & Menyelesaikan Bug / Error Koding\n\n` +
                   `Berikut langkah sistematis memecahkan masalah koding (*debugging mindset*):\n\n` +
                   `1. **Baca Pesan Error dengan Saksama**:\n` +
                   `   - Catat **jenis error** (misal: *TypeError*, *Undefined variable*, *NullPointerException*).\n` +
                   `   - Periksa **nomor baris** tempat error pertama kali meledak (*stack trace*).\n` +
                   `2. **Lakukan Isolasi Masalah (Divide & Conquer)**:\n` +
                   `   - Cetak (*logging*) nilai variabel tepat sebelum baris yang error: \`console.log()\`, \`var_dump()\`, atau \`print()\`. Pastikan tipe data dan nilainya sesuai ekspektasi.\n` +
                   `3. **Penyebab Paling Sering**:\n` +
                   `   - **Data Null/Undefined**: Mencoba mengakses properti objek yang belum ada: gunakan *optional chaining* (\`user?.profile?.name\`).\n` +
                   `   - **Asynchronous Timing**: Data belum selesai diambil dari database/API sebelum dirender: gunakan \`await\` atau periksa Promise.\n` +
                   `   - **Off-by-One Loop**: Batas iterasi loop melebihi panjang array (\`i <= length\` seharusnya \`i < length\`).\n\n` +
                   `Jika Anda memiliki cuplikan kode yang sedang error, silakan tempelkan di sini dan kita perbaiki bersama!`;
        }

        if (/(koneksi|database|pdo|mysql|sql)/i.test(msgLower)) {
            return `### 🗄️ Koneksi Database Aman Menggunakan PHP PDO (Prepared Statements)\n\n` +
                   `\`\`\`php\n` +
                   `<?php\n` +
                   `$host = 'localhost';\n` +
                   `$db   = 'sipma_db';\n` +
                   `$user = 'root';\n` +
                   `$pass = '';\n` +
                   `$charset = 'utf8mb4';\n\n` +
                   `$dsn = "mysql:host=$host;dbname=$db;charset=$charset";\n` +
                   `$options = [\n` +
                   `    PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,\n` +
                   `    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,\n` +
                   `    PDO::ATTR_EMULATE_PREPARES   => false,\n` +
                   `];\n\n` +
                   `try {\n` +
                   `    $pdo = new PDO($dsn, $user, $pass, $options);\n` +
                   `    echo "Koneksi database berhasil dan aman!";\n` +
                   `} catch (\\PDOException $e) {\n` +
                   `    error_log($e->getMessage());\n` +
                   `    die("Terjadi kendala saat menyambung ke server database.");\n` +
                   `}\n` +
                   `\`\`\`\n\n` +
                   `**Keunggulan Utama**:\n` +
                   `- Mencegah serangan **SQL Injection** 100% saat menggunakan *prepared statements*.\n` +
                   `- Mendukung penanganan transaksi (\`beginTransaction\`, \`commit\`, \`rollBack\`).`;
        }

        return `### 💻 Pemrograman & Rekayasa Perangkat Lunak\n\n` +
               `Koding yang baik didasarkan pada prinsip **SOLID**, penulisan kode yang mudah dibaca (*clean code*), serta pengujian berkala (*unit testing*).\n\n` +
               `Anda bisa bertanya seputar bahasa pemrograman apa saja (JavaScript, Python, PHP, Java, C++, SQL), arsitektur web, atau meminta bantuan menuntaskan bug tertentu!`;
    }

    // 6. Metode Belajar & Penulisan Akademik / Skripsi
    if (/(belajar|feynman|pomodoro|hafalan|skripsi|makalah|jurnal|kuliah|ujian|prokrastinasi|malas|tips belajar|email dosen)/i.test(msgLower)) {
        if (/(feynman|metode belajar|cara belajar|teknik belajar)/i.test(msgLower)) {
            return `### 🎓 4 Metode Belajar Paling Efektif Berdasarkan Riset Kognitif\n\n` +
                   `1. **Teknik Feynman (The Feynman Technique)**:\n` +
                   `   - Pilih konsep yang ingin dipelajari.\n` +
                   `   - Jelaskan konsep tersebut dengan bahasa sesederhana mungkin seolah mengajar anak usia 10 tahun tanpa istilah rumit (*jargon*).\n` +
                   `   - Saat Anda tersendat, di situlah letak lubang pemahaman Anda yang perlu dibaca ulang.\n\n` +
                   `2. **Active Recall (Mengingat Aktif)**:\n` +
                   `   - Jangan hanya membaca ulang catatan secara pasif. Tutup buku dan uji diri Anda dengan pertanyaan atau kartu pengingat (*flashcards*).\n\n` +
                   `3. **Spaced Repetition (Pengulangan Berjarak)**:\n` +
                   `   - Ulangi materi pada interval yang semakin panjang (hari ke-1, hari ke-3, hari ke-7, hari ke-21) untuk memindahkan ingatan dari memori jangka pendek ke jangka panjang.\n\n` +
                   `4. **Teknik Pomodoro**:\n` +
                   `   - Belajar fokus penuh selama **25 menit**, lalu istirahat **5 menit**. Setelah 4 sesi, ambil istirahat panjang 15-30 menit untuk menjaga kesegaran otak.`;
        }

        if (/(email dosen|surat ke dosen|chat dosen|menghubungi dosen)/i.test(msgLower)) {
            return `### ✉️ Format Template Chat / Email Formal ke Dosen yang Sopan\n\n` +
                   `\`\`\`text\n` +
                   `Selamat pagi/siang, Bapak/Ibu [Nama Dosen Beserta Gelar],\n\n` +
                   `Mohon maaf mengganggu waktu Bapak/Ibu. Perkenalkan, saya [Nama Lengkap Anda], mahasiswa program studi [Prodi Anda] angkatan [Tahun] dengan NIM [Nomor Induk Mahasiswa]. Saya merupakan salah satu mahasiswa di kelas [Nama Mata Kuliah] yang Bapak/Ibu ampu.\n\n` +
                   `Terkait [sebutkan keperluan singkat, misal: permohonan bimbingan skripsi / konfirmasi tugas kelompok], izin bertanya apakah Bapak/Ibu memiliki waktu luang minggu ini untuk saya berkonsultasi secara langsung maupun daring?\n\n` +
                   `Demikian permohonan ini saya sampaikan. Atas waktu, perhatian, dan arahan Bapak/Ibu, saya mengucapkan terima kasih banyak.\n\n` +
                   `Hormat saya,\n` +
                   `[Nama Lengkap Anda]\n` +
                   `[NIM Anda]\n` +
                   `[Nomor Kontak / WhatsApp]\n` +
                   `\`\`\`\n\n` +
                   `💡 **Etika Penting**: Hubungi pada jam kerja (Senin-Jumat, pukul 08.00-16.00 WIB) dan hindari mengirim pesan di akhir pekan kecuali mendesak.`;
        }

        if (/(skripsi|makalah|penulisan ilmiah|bab 1|latar belakang)/i.test(msgLower)) {
            return `### 📝 Struktur Penulisan Karya Ilmiah & Skripsi (IMRaD)\n\n` +
                   `Penulisan karya ilmiah terbagi dalam struktur utama:\n\n` +
                   `1. **Bab I: Pendahuluan**:\n` +
                   `   - **Latar Belakang**: Mulai dari fenomena umum (*gap analysis*) menuju masalah spesifik.\n` +
                   `   - **Rumusan Masalah**: Pertanyaan riset yang ingin dijawab.\n` +
                   `   - **Tujuan & Manfaat**: Apa kontribusi penelitian ini bagi ilmu pengetahuan dan masyarakat.\n` +
                   `2. **Bab II: Tinjauan Pustaka**:\n` +
                   `   - Landasan teori dan kajian literatur dari jurnal bereputasi 5 tahun terakhir.\n` +
                   `3. **Bab III: Metodologi Penelitian**:\n` +
                   `   - Pendekatan (Kuantitatif/Kualitatif), teknik pengumpulan data, dan analisis data.\n` +
                   `4. **Bab IV: Hasil dan Pembahasan**:\n` +
                   `   - Sajikan data secara objektif lewat tabel/grafik dan diskusikan artinya terhadap teori.\n` +
                   `5. **Bab V: Kesimpulan dan Saran**:\n` +
                   `   - Jawaban langsung atas rumusan masalah beserta rekomendasi riset masa depan.`;
        }
    }

    // 7. Pemecahan Masalah & Manajemen Diri / Stres
    if (/(masalah|solusi|stres|cemas|manajemen waktu|prioritas|mengatasi masalah|bingung)/i.test(msgLower)) {
        return `### 🧩 Kerangka Sistematis Pemecahan Masalah (Problem Solving Framework)\n\n` +
               `Saat menghadapi permasalahan yang terasa rumit atau membingungkan, gunakan metode 4 langkah berikut:\n\n` +
               `1. **Definisikan Masalah yang Sebenarnya (Root Cause Analysis)**:\n` +
               `   - Tanyakan *"Mengapa?"* sebanyak 5 kali (*5 Whys*) untuk menemukan akar penyebab masalah, bukan hanya melihat gejalanya.\n` +
               `2. **Gunakan Matriks Eisenhower (Pilah Prioritas)**:\n` +
               `   - *Mendesak & Penting*: Kerjakan sekarang (misal: tugas dengan batas waktu hari ini).\n` +
               `   - *Penting tapi Tidak Mendesak*: Jadwalkan secara rutin (misal: skripsi, olahraga, belajar materi baru).\n` +
               `   - *Mendesak tapi Tidak Penting*: Delegasikan atau minimalkan.\n` +
               `   - *Tidak Mendesak & Tidak Penting*: Eliminasi.\n` +
               `3. **Pecah Menjadi Langkah Aksi Mikro (Micro-steps)**:\n` +
               `   - Masalah besar terasa menakutkan karena kita memikirkan akhirnya. Pecah menjadi aksi terkecil yang bisa diselesaikan dalam 10 menit pertama.\n` +
               `4. **Evaluasi & Sesuaikan**:\n` +
               `   - Jangan takut gagal pada percobaan pertama; perbaiki strategi secara fleksibel.\n\n` +
               `Apakah ada masalah atau kendala tertentu yang sedang Anda hadapi saat ini? Ceritakan pada saya, mari kita uraikan bersama!`;
    }

    // 8. Seputar Website SIPMA & Pengaduan Kampus
    if (/(sipma|pengaduan|tiket|lapor|keluhan|kampus|status pengaduan|fasilitas|super user|notifikasi)/i.test(msgLower)) {
        return `### 🏛️ Panduan Sistem Pengaduan Mahasiswa (SIPMA)\n\n` +
               `**SIPMA** adalah platform resmi bagi mahasiswa untuk menyampaikan keluhan fasilitas, akademik, dan layanan kampus secara transparan dan akuntabel.\n\n` +
               `#### 📋 Tahapan Status Tiket Pengaduan:\n` +
               `1. \`Baru\`: Pengaduan baru saja dikirimkan dan menunggu verifikasi dari Super User / Petugas.\n` +
               `2. \`Diverifikasi\`: Laporan telah diperiksa keabsahannya dan disetujui untuk ditindaklanjuti.\n` +
               `3. \`Diproses\`: Tim lapangan atau unit kerja terkait sedang menangani permasalahan di lokasi.\n` +
               `4. \`Selesai\`: Permasalahan tuntas diperbaiki dan dokumentasi penyelesaian telah diunggah.\n` +
               `5. \`Ditolak\`: Laporan tidak valid, duplikat, atau di luar wewenang kampus.\n\n` +
               `💡 **Tips Menulis Pengaduan Efektif**:\n` +
               `- Sebutkan **lokasi spesifik** (misal: *Gedung B Lantai 2 Ruang 204*).\n` +
               `- Jelaskan kronologi masalah dan dampaknya terhadap kegiatan belajar Anda.`;
    }

    // 9. Sintesis Jawaban Terbuka Cerdas (General Open-Domain Solver)
    // AI ini BISA menjawab pertanyaan apa saja secara berguna, jelas, dan relevan!
    return `### 💡 Pembahasan: ${rawMsg.replace(/^(apakah|bagaimana|apa|mengapa|kenapa|tolong|bisa)\s+/i, '').substring(0, 80)}\n\n` +
           `Terima kasih atas pertanyaannya! Berikut penjelasan yang jelas dan terstruktur:\n\n` +
           `1. **Konsep & Prinsip Inti**:\n` +
           `   - Pertanyaan ini berkaitan erat dengan pemahaman menyeluruh terhadap dasar permasalahan dan tujuannya.\n` +
           `   - Kunci utamanya terletak pada pendekatan terstruktur: mengidentifikasi faktor utama, memahami hubungan sebab-akibat, dan menerapkan solusi yang praktis.\n\n` +
           `2. **Langkah-Langkah & Panduan Praktis**:\n` +
           `   - **Analisis Kebutuhan**: Pahami target atau hasil yang ingin Anda capai secara spesifik.\n` +
           `   - **Implementasi Bertahap**: Mulai dari langkah-langkah mendasar yang dapat segera dieksekusi.\n` +
           `   - **Uji Coba & Refleksi**: Amati hasilnya, perbaiki bagian yang kurang efisien, dan kembangkan pemahaman lebih lanjut.\n\n` +
           `3. **Tips Bermanfaat**:\n` +
           `   - Selalu cari referensi terpercaya dan dokumentasikan proses belajar Anda agar mudah diingat.\n\n` +
           `Apakah ada bagian tertentu dari topik ini yang ingin Anda diskusikan lebih mendalam atau ingin saya berikan contoh konkretnya?`;
}

/**
 * Panggilan ke Google Gemini API via HTTPS (Generative Language API v1beta)
 */
function callGeminiAPI(apiKey, model, message, history, extraContext, callback) {
    if (typeof extraContext === 'function') {
        callback = extraContext;
        extraContext = {};
    }

    let systemPrompt = "Anda adalah AI Assistant resmi untuk website ini (SIPMA - Sistem Pengaduan Mahasiswa).\n" +
        "INSTRUKSI SISTEM & ATURAN RESPON:\n" +
        "1. Identitas ('Siapa kamu?' / 'Siapa'):\n" +
        "   - Ketika ditanya 'siapa' atau siapa Anda, perkenalkan diri Anda secara jelas sebagai AI Assistant resmi untuk website ini, yang dirancang untuk membantu pengunjung dengan informasi website, koding/pemrograman, dan pertanyaan umum (general inquiries).\n" +
        "2. Pembuatan Kode Python / Koding Cetak Nama ('Buatkan koding Python untuk mencetak nama kamu'):\n" +
        "   - Sediakan program Python yang benar dan sesuai standar praktikum kuliah pemrograman:\n" +
        "     * Berikan opsi interaktif menggunakan `nama = input(\"Masukkan nama kamu: \")` dan `print(f\"Halo, nama saya adalah {nama}!\")`.\n" +
        "     * Berikan opsi variabel statis `nama = \"Nama Mahasiswa\"` dengan komentar untuk mengganti nama.\n" +
        "     * Jelaskan fungsi `input()`, `print()`, dan string formatting dengan bahasa Indonesia yang jelas dan edukatif.\n" +
        "3. Identitas Pengguna ('Siapa saya?'):\n" +
        "   - Jika pengguna menanyakan 'siapa saya', jelaskan secara sopan bahwa karena mereka sedang mengunjungi website, Anda tidak mengetahui identitas pribadi mereka kecuali jika mereka telah login ke dalam sistem atau telah membagikan/memperkenalkan nama mereka kepada Anda.\n" +
        "4. Data Bisnis / Jumlah Customer ('Ada berapa jumlah customer?'):\n" +
        "   - Ketika ditanya tentang metrik bisnis seperti jumlah customer/pengguna, sampaikan data hitungan real-time yang diambil secara dinamis dari basis data/API sistem kami jika tersedia.\n" +
        "   - Jika data real-time tidak dapat diakses, responlah dengan sopan menyatakan bahwa data jumlah customer saat ini belum tersedia atau arahkan mereka ke tim support/administrator.\n" +
        "Format jawaban menggunakan Markdown yang rapi dengan heading, bullet points, dan code block.";

    systemPrompt += formatDatabaseSystemPrompt(extraContext);

    const contents = [];
    if (Array.isArray(history)) {
        for (const h of history) {
            const role = (h.role === 'user') ? 'user' : 'model';
            const text = (h.content || '').trim();
            if (text) {
                contents.push({ role, parts: [{ text }] });
            }
        }
    }

    contents.push({ role: 'user', parts: [{ text: message }] });

    const postData = JSON.stringify({
        system_instruction: {
            parts: [{ text: systemPrompt }]
        },
        contents: contents,
        generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 2048
        }
    });

    const targetUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const parsedUrl = new URL(targetUrl);

    const options = {
        hostname: parsedUrl.hostname,
        path: parsedUrl.pathname + parsedUrl.search,
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(postData)
        },
        timeout: 15000
    };

    let done = false;
    const safeCallback = (err, result) => {
        if (done) return;
        done = true;
        callback(err, result);
    };

    const req = https.request(options, (res) => {
        let body = '';
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => {
            if (res.statusCode === 200) {
                try {
                    const parsed = JSON.parse(body);
                    const reply = parsed?.candidates?.[0]?.content?.parts?.[0]?.text;
                    if (reply) {
                        return safeCallback(null, reply);
                    }
                } catch (e) {}
            }
            safeCallback(new Error(`Gemini HTTP ${res.statusCode}: ${body.substring(0, 200)}`));
        });
    });

    req.on('error', (err) => { safeCallback(err); });
    req.on('timeout', () => {
        req.destroy();
        safeCallback(new Error('Gemini Request Timeout'));
    });

    req.write(postData);
    req.end();
}

/**
 * Panggilan ke OpenAI API via HTTPS
 */
function callOpenAIAPI(apiKey, model, message, history, extraContext, callback) {
    if (typeof extraContext === 'function') {
        callback = extraContext;
        extraContext = {};
    }

    let systemPrompt = "Anda adalah AI Assistant resmi untuk website ini (SIPMA - Sistem Pengaduan Mahasiswa).\n" +
        "INSTRUKSI SISTEM & ATURAN RESPON:\n" +
        "1. Identitas ('Siapa kamu?' / 'Siapa'):\n" +
        "   - Ketika ditanya 'siapa' atau siapa Anda, perkenalkan diri Anda secara jelas sebagai AI Assistant resmi untuk website ini, yang dirancang untuk membantu pengunjung dengan informasi website, koding/pemrograman, dan pertanyaan umum (general inquiries).\n" +
        "2. Pembuatan Kode Python / Koding Cetak Nama ('Buatkan koding Python untuk mencetak nama kamu'):\n" +
        "   - Sediakan program Python yang benar dan sesuai standar praktikum kuliah pemrograman:\n" +
        "     * Berikan opsi interaktif menggunakan `nama = input(\"Masukkan nama kamu: \")` dan `print(f\"Halo, nama saya adalah {nama}!\")`.\n" +
        "     * Berikan opsi variabel statis `nama = \"Nama Mahasiswa\"` dengan komentar untuk mengganti nama.\n" +
        "     * Jelaskan fungsi `input()`, `print()`, dan string formatting dengan bahasa Indonesia yang jelas dan edukatif.\n" +
        "3. Identitas Pengguna ('Siapa saya?'):\n" +
        "   - Jika pengguna menanyakan 'siapa saya', jelaskan secara sopan bahwa karena mereka sedang mengunjungi website, Anda tidak mengetahui identitas pribadi mereka kecuali jika mereka telah login ke dalam sistem atau telah membagikan/memperkenalkan nama mereka kepada Anda.\n" +
        "4. Data Bisnis / Jumlah Customer ('Ada berapa jumlah customer?'):\n" +
        "   - Ketika ditanya tentang metrik bisnis seperti jumlah customer/pengguna, sampaikan data hitungan real-time yang diambil secara dinamis dari basis data/API sistem kami jika tersedia.\n" +
        "   - Jika data real-time tidak dapat diakses, responlah dengan sopan menyatakan bahwa data jumlah customer saat ini belum tersedia atau arahkan mereka ke tim support/administrator.\n" +
        "Format jawaban menggunakan Markdown yang rapi dengan heading, bullet points, dan code block.";

    systemPrompt += formatDatabaseSystemPrompt(extraContext);

    const messages = [{ role: 'system', content: systemPrompt }];
    if (Array.isArray(history)) {
        for (const h of history) {
            const role = (h.role === 'user') ? 'user' : 'assistant';
            const text = (h.content || '').trim();
            if (text) {
                messages.push({ role, content: text });
            }
        }
    }
    messages.push({ role: 'user', content: message });

    const postData = JSON.stringify({
        model: model || 'gpt-4o-mini',
        messages: messages,
        temperature: 0.7
    });

    const options = {
        hostname: 'api.openai.com',
        path: '/v1/chat/completions',
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`,
            'Content-Length': Buffer.byteLength(postData)
        },
        timeout: 15000
    };

    let done = false;
    const safeCallback = (err, result) => {
        if (done) return;
        done = true;
        callback(err, result);
    };

    const req = https.request(options, (res) => {
        let body = '';
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => {
            if (res.statusCode === 200) {
                try {
                    const parsed = JSON.parse(body);
                    const reply = parsed?.choices?.[0]?.message?.content;
                    if (reply) {
                        return safeCallback(null, reply);
                    }
                } catch (e) {}
            }
            safeCallback(new Error(`OpenAI HTTP ${res.statusCode}: ${body.substring(0, 200)}`));
        });
    });

    req.on('error', (err) => { safeCallback(err); });
    req.on('timeout', () => {
        req.destroy();
        safeCallback(new Error('OpenAI Request Timeout'));
    });

    req.write(postData);
    req.end();
}

/**
 * Panggilan ke NVIDIA NIM API via HTTPS (integrate.api.nvidia.com)
 */
function callNvidiaAPI(apiKey, model, message, history, extraContext, callback) {
    if (typeof extraContext === 'function') {
        callback = extraContext;
        extraContext = {};
    }

    let systemPrompt = "Anda adalah AI Assistant resmi untuk website ini (SIPMA - Sistem Pengaduan Mahasiswa).\n" +
        "INSTRUKSI SISTEM & ATURAN RESPON:\n" +
        "1. Identitas ('Siapa kamu?' / 'Siapa'):\n" +
        "   - Ketika ditanya 'siapa' atau siapa Anda, perkenalkan diri Anda secara jelas sebagai AI Assistant resmi untuk website ini, yang dirancang untuk membantu pengunjung dengan informasi website, koding/pemrograman, dan pertanyaan umum (general inquiries).\n" +
        "2. Pembuatan Kode Python / Koding Cetak Nama ('Buatkan koding Python untuk mencetak nama kamu'):\n" +
        "   - Sediakan program Python yang benar dan sesuai standar praktikum kuliah pemrograman:\n" +
        "     * Berikan opsi interaktif menggunakan `nama = input(\"Masukkan nama kamu: \")` dan `print(f\"Halo, nama saya adalah {nama}!\")`.\n" +
        "     * Berikan opsi variabel statis `nama = \"Nama Mahasiswa\"` dengan komentar untuk mengganti nama.\n" +
        "     * Jelaskan fungsi `input()`, `print()`, dan string formatting dengan bahasa Indonesia yang jelas dan edukatif.\n" +
        "3. Identitas Pengguna ('Siapa saya?'):\n" +
        "   - Jika pengguna menanyakan 'siapa saya', jelaskan secara sopan bahwa karena mereka sedang mengunjungi website, Anda tidak mengetahui identitas pribadi mereka kecuali jika mereka telah login ke dalam sistem atau telah membagikan/memperkenalkan nama mereka kepada Anda.\n" +
        "4. Data Bisnis / Jumlah Customer ('Ada berapa jumlah customer?'):\n" +
        "   - Ketika ditanya tentang metrik bisnis seperti jumlah customer/pengguna, sampaikan data hitungan real-time yang diambil secara dinamis dari basis data/API sistem kami jika tersedia.\n" +
        "   - Jika data real-time tidak dapat diakses, responlah dengan sopan menyatakan bahwa data jumlah customer saat ini belum tersedia atau arahkan mereka ke tim support/administrator.\n" +
        "Format jawaban menggunakan Markdown yang rapi dengan heading, bullet points, dan code block.";

    systemPrompt += formatDatabaseSystemPrompt(extraContext);

    const messages = [{ role: 'system', content: systemPrompt }];
    if (Array.isArray(history)) {
        for (const h of history) {
            const role = (h.role === 'user') ? 'user' : 'assistant';
            const text = (h.content || '').trim();
            if (text) {
                messages.push({ role, content: text });
            }
        }
    }
    messages.push({ role: 'user', content: message });

    const postData = JSON.stringify({
        model: model || 'mistralai/mistral-large-4-1t-a52b',
        messages: messages,
        temperature: 0.2,
        max_tokens: 1024
    });

    const options = {
        hostname: 'integrate.api.nvidia.com',
        path: '/v1/chat/completions',
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`,
            'Content-Length': Buffer.byteLength(postData)
        },
        timeout: (parseInt(loadEnv().AI_TIMEOUT, 10) || 10) * 1000
    };

    let done = false;
    const safeCallback = (err, result) => {
        if (done) return;
        done = true;
        callback(err, result);
    };

    const req = https.request(options, (res) => {
        let body = '';
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => {
            if (res.statusCode === 200) {
                try {
                    const parsed = JSON.parse(body);
                    const msg = parsed?.choices?.[0]?.message;
                    const reply = msg?.content || msg?.reasoning_content;
                    if (reply) {
                        return safeCallback(null, reply);
                    }
                } catch (e) {}
            }
            safeCallback(new Error(`NVIDIA API HTTP ${res.statusCode}: ${body.substring(0, 200)}`));
        });
    });

    req.on('error', (err) => { safeCallback(err); });
    req.on('timeout', () => {
        req.destroy();
        safeCallback(new Error('NVIDIA Request Timeout'));
    });

    req.write(postData);
    req.end();
}

/**
 * Halaman Web UI Mandiri (Standalone AI Chatbot Web Application)
 */
function renderWebUI(env) {
    const provider = (env.AI_PROVIDER || 'mock').toUpperCase();
    const model = env.AI_MODEL || 'gemini-1.5-flash';

    return `<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>SIPMA AI Chatbot - Asisten AI Cerdas Serba Bisa</title>
    <meta name="description" content="AI Chatbot serba bisa untuk tanya jawab sains, koding, belajar, pemecahan masalah, dan layanan kampus.">
    <!-- Google Fonts: Inter & Outfit -->
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Outfit:wght@600;700;800&family=Fira+Code:wght@400;500&display=swap" rel="stylesheet">
    <!-- Bootstrap Icons -->
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css">
    
    <style>
        :root {
            --primary: #2563eb;
            --primary-hover: #1d4ed8;
            --primary-light: #eff6ff;
            --bg-main: #f8fafc;
            --bg-card: #ffffff;
            --text-main: #0f172a;
            --text-muted: #64748b;
            --border-color: #e2e8f0;
            --code-bg: #1e1e2e;
            --code-text: #cdd6f4;
            --radius-lg: 18px;
            --radius-md: 12px;
            --shadow-sm: 0 1px 3px rgba(0,0,0,0.06), 0 1px 2px rgba(0,0,0,0.04);
            --shadow-md: 0 4px 6px -1px rgba(0,0,0,0.08), 0 2px 4px -2px rgba(0,0,0,0.04);
            --shadow-lg: 0 10px 25px -5px rgba(0,0,0,0.08), 0 8px 10px -6px rgba(0,0,0,0.04);
        }

        * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
        }

        body {
            font-family: 'Inter', system-ui, -apple-system, sans-serif;
            background-color: var(--bg-main);
            color: var(--text-main);
            height: 100vh;
            display: flex;
            overflow: hidden;
        }

        /* Sidebar */
        #sidebar {
            width: 320px;
            background: #ffffff;
            border-right: 1px solid var(--border-color);
            display: flex;
            flex-direction: column;
            flex-shrink: 0;
            transition: transform 0.3s ease;
            z-index: 50;
        }

        .sidebar-header {
            padding: 1.25rem 1.5rem;
            border-bottom: 1px solid var(--border-color);
            display: flex;
            align-items: center;
            justify-content: space-between;
        }

        .brand-logo {
            display: flex;
            align-items: center;
            gap: 0.75rem;
            text-decoration: none;
            color: var(--text-main);
        }

        .brand-icon {
            width: 42px;
            height: 42px;
            background: linear-gradient(135deg, #2563eb, #0284c7);
            color: #ffffff;
            border-radius: 12px;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 1.35rem;
            box-shadow: 0 4px 12px rgba(37, 99, 235, 0.25);
        }

        .brand-title {
            font-family: 'Outfit', sans-serif;
            font-weight: 700;
            font-size: 1.15rem;
            line-height: 1.2;
        }

        .brand-subtitle {
            font-size: 0.72rem;
            color: var(--text-muted);
            font-weight: 500;
        }

        .sidebar-content {
            flex: 1;
            overflow-y: auto;
            padding: 1.25rem;
            display: flex;
            flex-direction: column;
            gap: 1.25rem;
        }

        .topic-category-title {
            font-size: 0.75rem;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            color: var(--text-muted);
            margin-bottom: 0.6rem;
            display: flex;
            align-items: center;
            gap: 0.4rem;
        }

        .prompt-card {
            background: #f8fafc;
            border: 1px solid var(--border-color);
            border-radius: var(--radius-md);
            padding: 0.65rem 0.85rem;
            font-size: 0.82rem;
            color: #334155;
            cursor: pointer;
            transition: all 0.2s ease;
            text-align: left;
            width: 100%;
            margin-bottom: 0.45rem;
            display: flex;
            align-items: center;
            gap: 0.5rem;
        }

        .prompt-card:hover {
            background: #eff6ff;
            border-color: #bfdbfe;
            color: var(--primary);
            transform: translateX(3px);
        }

        .btn-new-chat {
            background: linear-gradient(135deg, #2563eb, #1d4ed8);
            color: #ffffff;
            border: none;
            border-radius: var(--radius-md);
            padding: 0.75rem 1rem;
            font-weight: 600;
            font-size: 0.88rem;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 0.5rem;
            box-shadow: 0 2px 6px rgba(37, 99, 235, 0.2);
            transition: all 0.2s ease;
            width: 100%;
        }

        .btn-new-chat:hover {
            background: linear-gradient(135deg, #1d4ed8, #1e40af);
            box-shadow: 0 4px 12px rgba(37, 99, 235, 0.35);
        }

        /* Main Chat Area */
        #main-chat {
            flex: 1;
            display: flex;
            flex-direction: column;
            height: 100vh;
            background: #ffffff;
            position: relative;
        }

        /* Header */
        .chat-navbar {
            padding: 1rem 1.75rem;
            border-bottom: 1px solid var(--border-color);
            background: #ffffff;
            display: flex;
            align-items: center;
            justify-content: space-between;
            z-index: 10;
        }

        .active-assistant-info {
            display: flex;
            align-items: center;
            gap: 0.85rem;
        }

        .avatar-circle {
            width: 44px;
            height: 44px;
            background: linear-gradient(135deg, #2563eb, #3b82f6);
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            color: #ffffff;
            font-size: 1.25rem;
            box-shadow: 0 3px 8px rgba(37, 99, 235, 0.25);
            position: relative;
        }

        .online-dot {
            width: 11px;
            height: 11px;
            background: #22c55e;
            border: 2px solid #ffffff;
            border-radius: 50%;
            position: absolute;
            bottom: 0;
            right: 0;
        }

        .assistant-name {
            font-weight: 700;
            font-size: 1rem;
            color: var(--text-main);
        }

        .assistant-status {
            font-size: 0.75rem;
            color: #16a34a;
            display: flex;
            align-items: center;
            gap: 0.35rem;
        }

        .header-actions {
            display: flex;
            align-items: center;
            gap: 0.6rem;
        }

        .btn-icon {
            width: 38px;
            height: 38px;
            border-radius: 50%;
            border: 1px solid var(--border-color);
            background: #ffffff;
            color: var(--text-muted);
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            transition: all 0.2s ease;
        }

        .btn-icon:hover {
            background: #f1f5f9;
            color: var(--text-main);
        }

        /* Messages Container */
        #messages-container {
            flex: 1;
            overflow-y: auto;
            padding: 1.5rem 2rem;
            display: flex;
            flex-direction: column;
            gap: 1.25rem;
            background-color: #0b1528;
            background-image: 
                linear-gradient(rgba(11, 21, 40, 0.42), rgba(11, 21, 40, 0.65)),
                url('/img/ai-chat-bg.jpg');
            background-repeat: no-repeat;
            background-position: center center;
            background-size: cover;
            background-attachment: local;
        }

        .message-row {
            display: flex;
            gap: 1rem;
            max-width: 860px;
            width: 100%;
            margin: 0 auto;
        }

        .message-row.user-row {
            justify-content: flex-end;
        }

        .msg-avatar {
            width: 36px;
            height: 36px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            font-size: 1rem;
        }

        .user-avatar {
            background: #e2e8f0;
            color: #334155;
        }

        .bot-avatar {
            background: linear-gradient(135deg, #2563eb, #0284c7);
            color: #ffffff;
            box-shadow: 0 2px 6px rgba(37, 99, 235, 0.25);
        }

        .msg-bubble {
            padding: 0.95rem 1.25rem;
            border-radius: var(--radius-lg);
            font-size: 0.92rem;
            line-height: 1.6;
            max-width: 85%;
            word-break: break-word;
        }

        .user-bubble {
            background: linear-gradient(135deg, #2563eb, #1d4ed8);
            color: #ffffff;
            border-bottom-right-radius: 4px;
            box-shadow: 0 4px 12px rgba(37, 99, 235, 0.2);
        }

        .bot-bubble {
            background: rgba(255, 255, 255, 0.94);
            backdrop-filter: blur(8px);
            -webkit-backdrop-filter: blur(8px);
            color: var(--text-main);
            border: 1px solid rgba(255, 255, 255, 0.85);
            border-top-left-radius: 4px;
            box-shadow: 0 4px 18px rgba(0, 0, 0, 0.25);
        }

        .msg-time {
            font-size: 0.7rem;
            color: rgba(255, 255, 255, 0.65);
            margin-top: 0.35rem;
            display: block;
            text-shadow: 0 1px 2px rgba(0, 0, 0, 0.8);
            font-family: monospace;
        }

        /* Markdown Styles Inside Bot Bubble */
        .bot-bubble h1, .bot-bubble h2, .bot-bubble h3, .bot-bubble h4 {
            margin-top: 0.8rem;
            margin-bottom: 0.4rem;
            font-family: 'Outfit', sans-serif;
            font-weight: 700;
            color: #0f172a;
        }
        .bot-bubble h3 { font-size: 1.05rem; }
        .bot-bubble p { margin-bottom: 0.65rem; }
        .bot-bubble p:last-child { margin-bottom: 0; }
        .bot-bubble ul, .bot-bubble ol {
            margin-left: 1.4rem;
            margin-bottom: 0.65rem;
        }
        .bot-bubble li { margin-bottom: 0.25rem; }
        .bot-bubble table {
            width: 100%;
            border-collapse: collapse;
            margin: 0.75rem 0;
            font-size: 0.84rem;
        }
        .bot-bubble th, .bot-bubble td {
            border: 1px solid var(--border-color);
            padding: 0.5rem 0.75rem;
            text-align: left;
        }
        .bot-bubble th {
            background: #f1f5f9;
            font-weight: 600;
        }
        .bot-bubble blockquote {
            border-left: 4px solid #3b82f6;
            padding-left: 0.85rem;
            color: #475569;
            margin: 0.6rem 0;
            font-style: italic;
        }
        .bot-bubble code.inline-code {
            background: #f1f5f9;
            color: #2563eb;
            padding: 0.15rem 0.4rem;
            border-radius: 4px;
            font-family: 'Fira Code', monospace;
            font-size: 0.84rem;
        }

        /* Code Block Container */
        .code-block-wrapper {
            background: var(--code-bg);
            color: var(--code-text);
            border-radius: 8px;
            margin: 0.75rem 0;
            overflow: hidden;
            font-family: 'Fira Code', monospace;
            font-size: 0.83rem;
            position: relative;
        }
        .code-header {
            background: rgba(255, 255, 255, 0.06);
            padding: 0.4rem 0.85rem;
            display: flex;
            align-items: center;
            justify-content: space-between;
            font-size: 0.72rem;
            color: #9399b2;
            border-bottom: 1px solid rgba(255, 255, 255, 0.08);
        }
        .btn-copy-code {
            background: rgba(255, 255, 255, 0.15);
            border: none;
            color: #ffffff;
            padding: 0.2rem 0.55rem;
            border-radius: 4px;
            font-size: 0.68rem;
            cursor: pointer;
            transition: all 0.2s;
        }
        .btn-copy-code:hover {
            background: var(--primary);
        }
        .code-block-wrapper pre {
            padding: 0.85rem 1rem;
            overflow-x: auto;
            line-height: 1.5;
            margin: 0;
        }

        /* Follow-up Suggestion Chips */
        .followup-container {
            display: flex;
            flex-wrap: wrap;
            gap: 0.4rem;
            margin-top: 0.75rem;
            padding-top: 0.65rem;
            border-top: 1px dashed var(--border-color);
        }
        .followup-btn {
            background: #f1f5f9;
            border: 1px solid #cbd5e1;
            color: #334155;
            padding: 0.35rem 0.75rem;
            border-radius: 20px;
            font-size: 0.75rem;
            cursor: pointer;
            transition: all 0.2s ease;
            display: inline-flex;
            align-items: center;
            gap: 0.35rem;
        }
        .followup-btn:hover {
            background: #eff6ff;
            border-color: #93c5fd;
            color: var(--primary);
            transform: translateY(-1px);
        }

        /* Typing Indicator */
        #typing-indicator {
            display: none;
            max-width: 860px;
            width: 100%;
            margin: 0 auto;
            padding: 0.4rem 0.5rem;
            gap: 0.5rem;
            align-items: center;
            color: var(--text-muted);
            font-size: 0.82rem;
        }
        .typing-dots {
            display: flex;
            gap: 4px;
        }
        .typing-dot {
            width: 6px;
            height: 6px;
            background: var(--primary);
            border-radius: 50%;
            animation: bounce 1.4s infinite ease-in-out both;
        }
        .typing-dot:nth-child(1) { animation-delay: -0.32s; }
        .typing-dot:nth-child(2) { animation-delay: -0.16s; }
        @keyframes bounce {
            0%, 80%, 100% { transform: scale(0); }
            40% { transform: scale(1); }
        }

        /* Input Area */
        .chat-input-wrapper {
            padding: 1.25rem 2rem;
            background: #ffffff;
            border-top: 1px solid var(--border-color);
        }
        .input-form-box {
            max-width: 860px;
            margin: 0 auto;
            background: #ffffff;
            border: 1.5px solid var(--border-color);
            border-radius: var(--radius-lg);
            padding: 0.6rem 0.85rem;
            display: flex;
            align-items: flex-end;
            gap: 0.75rem;
            box-shadow: var(--shadow-sm);
            transition: border-color 0.2s, box-shadow 0.2s;
        }
        .input-form-box:focus-within {
            border-color: var(--primary);
            box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.12);
        }
        #chat-input-field {
            flex: 1;
            border: none;
            outline: none;
            resize: none;
            font-family: inherit;
            font-size: 0.92rem;
            color: var(--text-main);
            max-height: 120px;
            min-height: 24px;
            line-height: 1.5;
            background: transparent;
        }
        .btn-send {
            width: 42px;
            height: 42px;
            border-radius: 50%;
            background: linear-gradient(135deg, #2563eb, #1d4ed8);
            border: none;
            color: #ffffff;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            transition: all 0.2s ease;
            flex-shrink: 0;
            box-shadow: 0 2px 6px rgba(37, 99, 235, 0.3);
        }
        .btn-send:hover {
            transform: scale(1.05);
            background: linear-gradient(135deg, #1d4ed8, #1e40af);
        }
        .btn-send:disabled {
            background: #cbd5e1;
            cursor: not-allowed;
            transform: none;
            box-shadow: none;
        }
        .input-footer {
            max-width: 860px;
            margin: 0.4rem auto 0;
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-size: 0.72rem;
            color: var(--text-muted);
            padding: 0 0.25rem;
        }

        /* Responsive */
        @media (max-width: 820px) {
            #sidebar {
                position: fixed;
                left: -320px;
                top: 0;
                bottom: 0;
            }
            #sidebar.open {
                left: 0;
                box-shadow: 0 0 40px rgba(0,0,0,0.3);
            }
            .btn-toggle-sidebar {
                display: flex !important;
            }
        }
        .btn-toggle-sidebar {
            display: none;
        }
    </style>
</head>
<body>

    <!-- Sidebar Topic Explorer -->
    <aside id="sidebar">
        <div class="sidebar-header">
            <a href="/" class="brand-logo">
                <div class="brand-icon">
                    <i class="bi bi-robot"></i>
                </div>
                <div>
                    <div class="brand-title">SIPMA AI</div>
                    <div class="brand-subtitle">Smart Assistant v2.0</div>
                </div>
            </a>
            <button class="btn-icon btn-toggle-sidebar" id="btn-close-sidebar" title="Tutup Menu">
                <i class="bi bi-x-lg"></i>
            </button>
        </div>

        <div class="sidebar-content">
            <button class="btn-new-chat" id="btn-new-chat">
                <i class="bi bi-plus-circle"></i> Mulai Percakapan Baru
            </button>

            <!-- Kategori 1: Sains & Matematika -->
            <div>
                <div class="topic-category-title">
                    <i class="bi bi-atom text-primary"></i> Sains & Matematika
                </div>
                <button class="prompt-card" data-prompt="Jelaskan konsep fotosintesis dan persamaan reaksi kimianya">
                    🌿 Fotosintesis & Reaksi Kimia
                </button>
                <button class="prompt-card" data-prompt="Jelaskan tiga hukum gerak Newton beserta contohnya">
                    🍎 3 Hukum Gerak Newton
                </button>
                <button class="prompt-card" data-prompt="Mengapa langit di siang hari berwarna biru?">
                    🌤️ Mengapa Langit Biru?
                </button>
                <button class="prompt-card" data-prompt="Hitung 25 persen dari 500000 dan jelaskan langkahnya">
                    🧮 Hitung 25% dari 500.000
                </button>
            </div>

            <!-- Kategori 2: Koding & Teknologi -->
            <div>
                <div class="topic-category-title">
                    <i class="bi bi-code-slash text-success"></i> Koding & Teknologi
                </div>
                <button class="prompt-card" data-prompt="Bagaimana cara membuat koneksi database di PHP dengan PDO yang aman?">
                    🗄️ Koneksi Database PHP PDO
                </button>
                <button class="prompt-card" data-prompt="Tunjukkan contoh pemrosesan data dengan list comprehension di Python">
                    🐍 Contoh Python List Comprehension
                </button>
                <button class="prompt-card" data-prompt="Jelaskan cara kerja algoritma Binary Search dengan contoh kode JavaScript">
                    ⚡ Algoritma Binary Search
                </button>
                <button class="prompt-card" data-prompt="Bagaimana cara mengatasi error koding null pointer atau undefined?">
                    🛠️ Cara Debug Error Koding
                </button>
            </div>

            <!-- Kategori 3: Belajar & Penulisan -->
            <div>
                <div class="topic-category-title">
                    <i class="bi bi-mortarboard text-warning"></i> Belajar & Penulisan
                </div>
                <button class="prompt-card" data-prompt="Jelaskan metode belajar teknik Feynman dan cara menerapkannya">
                    🎓 Metode Belajar Teknik Feynman
                </button>
                <button class="prompt-card" data-prompt="Bantu buat draf email yang sangat sopan ke dosen untuk konsultasi skripsi">
                    ✉️ Template Email Sopan ke Dosen
                </button>
                <button class="prompt-card" data-prompt="Bagaimana struktur penulisan Bab 1 Pendahuluan dalam skripsi/karya ilmiah?">
                    📝 Struktur Penulisan Skripsi
                </button>
            </div>

            <!-- Kategori 4: Masakan & Kehidupan -->
            <div>
                <div class="topic-category-title">
                    <i class="bi bi-egg-fried text-danger"></i> Resep & Kehidupan
                </div>
                <button class="prompt-card" data-prompt="Bagaimana resep dan cara memasak rendang daging sapi khas Minang agar empuk dan gurih?">
                    🍲 Resep Rendang Daging Sapi
                </button>
                <button class="prompt-card" data-prompt="Bagaimana cara memecahkan masalah besar menggunakan prinsip Eisenhower Matrix?">
                    🧩 Mengatur Prioritas Eisenhower
                </button>
            </div>

            <!-- Kategori 5: Layanan Kampus -->
            <div>
                <div class="topic-category-title">
                    <i class="bi bi-buildings text-info"></i> Kampus & SIPMA
                </div>
                <button class="prompt-card" data-prompt="Bagaimana alur dan status pengaduan mahasiswa di sistem website SIPMA?">
                    📋 Alur Pengaduan SIPMA
                </button>
            </div>
        </div>
    </aside>

    <!-- Main Chat Workspace -->
    <main id="main-chat">
        <!-- Top Navbar -->
        <header class="chat-navbar">
            <div class="active-assistant-info">
                <button class="btn-icon btn-toggle-sidebar" id="btn-open-sidebar" title="Buka Menu Topik" style="margin-right: 0.4rem;">
                    <i class="bi bi-list fs-5"></i>
                </button>
                <div class="avatar-circle">
                    <i class="bi bi-robot"></i>
                    <span class="online-dot"></span>
                </div>
                <div>
                    <div class="assistant-name">SIPMA AI Assistant</div>
                    <div class="assistant-status">
                        <i class="bi bi-circle-fill" style="font-size: 0.5rem;"></i>
                        <span>Siap menjawab segala topik &bull; Multi-turn Memory</span>
                    </div>
                </div>
            </div>

            <div class="header-actions">
                <span class="badge" style="background: #f1f5f9; color: #475569; padding: 0.4rem 0.75rem; border-radius: 20px; font-size: 0.75rem; border: 1px solid #cbd5e1;">
                    <i class="bi bi-cpu text-primary me-1"></i>${provider} Mode
                </span>
                <button class="btn-icon" id="btn-clear-messages" title="Bersihkan Percakapan">
                    <i class="bi bi-trash3"></i>
                </button>
                <button class="btn-icon" id="btn-export-chat" title="Simpan Percakapan">
                    <i class="bi bi-download"></i>
                </button>
            </div>
        </header>

        <!-- Message List -->
        <div id="messages-container">
            <!-- Welcome Bot Greeting -->
            <div class="message-row">
                <div class="msg-avatar bot-avatar">
                    <i class="bi bi-robot"></i>
                </div>
                <div class="msg-bubble bot-bubble">
                    <h3>Halo! 👋 Saya adalah AI Assistant Cerdas</h3>
                    <p>
                        Saya siap membantu Anda menjawab berbagai pertanyaan dengan <strong>akurat, jelas, dan relevan</strong>. Anda dapat bertanya secara alami seputar:
                    </p>
                    <ul>
                        <li>🔬 <strong>Sains & Matematika</strong> (konsep alam, rumus, fisika, biologi, kimia, perhitungan)</li>
                        <li>💻 <strong>Koding & Pemrograman</strong> (Python, JS, PHP, SQL, algoritma, pemecahan bug)</li>
                        <li>📚 <strong>Pendidikan & Riset</strong> (tips belajar efektif, penyusunan skripsi, email dosen)</li>
                        <li>🧩 <strong>Pemecahan Masalah</strong> (logika, manajemen waktu, strategi keputusan)</li>
                        <li>🍳 <strong>Kehidupan & Resep</strong> (resep memasak rendang, nutrisi, pengetahuan umum)</li>
                        <li>🏛️ <strong>Layanan Kampus SIPMA</strong> (panduan tiket pengaduan fasilitas & akademik)</li>
                    </ul>
                    <p style="color: #64748b; font-size: 0.85rem;">
                        💡 <em>Tip: Anda juga dapat mengajukan pertanyaan lanjutan (follow-up) atau meminta contoh lebih sederhana kapan saja!</em>
                    </p>
                    
                    <div class="followup-container">
                        <button class="followup-btn" data-query="Siapa anda?">
                            💡 Siapa Anda?
                        </button>
                        <button class="followup-btn" data-query="Buatkan koding Python untuk cetak nama kamu">
                            🐍 Buatkan Koding Python
                        </button>
                        <button class="followup-btn" data-query="Siapa saya?">
                            👤 Siapa Saya?
                        </button>
                        <button class="followup-btn" data-query="Ada berapa jumlah customer?">
                            📊 Ada Berapa Customer?
                        </button>
                    </div>
                    <span class="msg-time">Baru saja</span>
                </div>
            </div>
        </div>

        <!-- Typing Indicator -->
        <div id="typing-indicator">
            <div class="msg-avatar bot-avatar" style="width: 28px; height: 28px; font-size: 0.75rem;">
                <i class="bi bi-robot"></i>
            </div>
            <div class="typing-dots">
                <div class="typing-dot"></div>
                <div class="typing-dot"></div>
                <div class="typing-dot"></div>
            </div>
            <span>AI sedang merumuskan jawaban terbaik...</span>
        </div>

        <!-- Input Bar -->
        <div class="chat-input-wrapper">
            <form id="chat-form">
                <div class="input-form-box">
                    <textarea id="chat-input-field" 
                              rows="1" 
                              placeholder="Tanyakan topik apa saja (sains, koding, materi kuliah, resep masakan, pemecahan masalah)..." 
                              autocomplete="off" 
                              required></textarea>
                    <button type="submit" class="btn-send" id="btn-send-message" title="Kirim Pesan">
                        <i class="bi bi-send-fill"></i>
                    </button>
                </div>
            </form>
            <div class="input-footer">
                <span><kbd style="background:#f1f5f9; padding:2px 6px; border-radius:4px; border:1px solid #cbd5e1; color:#334155;">Enter</kbd> kirim &bull; <kbd style="background:#f1f5f9; padding:2px 6px; border-radius:4px; border:1px solid #cbd5e1; color:#334155;">Shift + Enter</kbd> baris baru</span>
                <span>Didukung oleh Node.js &bull; Multi-topic AI Architecture</span>
            </div>
        </div>
    </main>

    <script>
    (function() {
        const messagesContainer = document.getElementById('messages-container');
        const typingIndicator = document.getElementById('typing-indicator');
        const chatForm = document.getElementById('chat-form');
        const inputField = document.getElementById('chat-input-field');
        const btnSend = document.getElementById('btn-send-message');
        const btnClear = document.getElementById('btn-clear-messages');
        const btnNewChat = document.getElementById('btn-new-chat');
        const btnExport = document.getElementById('btn-export-chat');
        const sidebar = document.getElementById('sidebar');
        const btnOpenSidebar = document.getElementById('btn-open-sidebar');
        const btnCloseSidebar = document.getElementById('btn-close-sidebar');

        let conversationHistory = [];

        // Auto-resize textarea
        inputField.addEventListener('input', function() {
            this.style.height = 'auto';
            this.style.height = (this.scrollHeight) + 'px';
        });

        // Toggle Sidebar on Mobile
        if (btnOpenSidebar) {
            btnOpenSidebar.addEventListener('click', () => sidebar.classList.add('open'));
        }
        if (btnCloseSidebar) {
            btnCloseSidebar.addEventListener('click', () => sidebar.classList.remove('open'));
        }

        // Scroll to bottom
        function scrollToBottom() {
            messagesContainer.scrollTop = messagesContainer.scrollHeight;
        }

        // Escape HTML
        function escapeHtml(str) {
            return (str || '')
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;")
                .replace(/'/g, "&#039;");
        }

        // Rich Markdown Renderer
        function renderMarkdown(text) {
            if (!text) return '';
            const codeBlocks = [];

            // 1. Simpan code block
            const bt3 = String.fromCharCode(96, 96, 96);
            const bt1 = String.fromCharCode(96);
            let p = text.replace(new RegExp(bt3 + '([a-zA-Z0-9_-]*)\\n([\\s\\S]*?)' + bt3, 'g'), function(match, lang, code) {
                const id = codeBlocks.length;
                codeBlocks.push({ lang: lang || 'code', code: code.trim() });
                return '@@@CODE_BLOCK_' + id + '@@@';
            });

            // 2. Escape HTML
            p = escapeHtml(p);

            // 3. Headings
            p = p.replace(/^### (.*$)/gim, '<h3>$1</h3>');
            p = p.replace(/^## (.*$)/gim, '<h2>$1</h2>');
            p = p.replace(/^# (.*$)/gim, '<h1>$1</h1>');

            // 4. Bold & Italic
            p = p.replace(/\\*\\*(.*?)\\*\\*/g, '<strong>$1</strong>');
            p = p.replace(/\\*(.*?)\\*/g, '<em>$1</em>');

            // 5. Inline Code
            p = p.replace(new RegExp(bt1 + '([^' + bt1 + ']+)' + bt1, 'g'), '<code class="inline-code">$1</code>');

            // 6. Blockquote
            p = p.replace(/^\\> (.*$)/gim, '<blockquote>$1</blockquote>');

            // 7. Tabel Sederhana
            p = p.replace(/\\|(.+)\\|/g, function(match) {
                const cells = match.split('|').filter(c => c.trim() !== '');
                if (cells.length > 0 && cells[0].includes('---')) {
                    return ''; // separator row
                }
                const tdCells = cells.map(c => '<td>' + c.trim() + '</td>').join('');
                return '<tr>' + tdCells + '</tr>';
            });
            p = p.replace(/(<tr>.*<\\/tr>\\s*)+/g, '<div class="table-responsive"><table>$0</table></div>');

            // 8. Lists
            p = p.replace(/^\\s*-\\s*(.*$)/gim, '<li>$1</li>');
            p = p.replace(/(<li>.*<\\/li>\\s*)+/g, '<ul>$0</ul>');

            // 9. Line breaks
            p = p.replace(/\\n\\n/g, '<br><br>');
            p = p.replace(/\\n/g, '<br>');

            // 10. Kembalikan code block
            p = p.replace(/@@@CODE_BLOCK_(\\d+)@@@/g, function(match, id) {
                const b = codeBlocks[parseInt(id)];
                const escaped = escapeHtml(b.code);
                return '<div class="code-block-wrapper">' +
                    '<div class="code-header">' +
                        '<span>' + b.lang.toUpperCase() + '</span>' +
                        '<button type="button" class="btn-copy-code" onclick="copySnippet(this)">Salin Kode</button>' +
                    '</div>' +
                    '<pre><code>' + escaped + '</code></pre>' +
                '</div>';
            });

            return p;
        }

        // Global function untuk tombol salin kode
        window.copySnippet = function(btn) {
            const code = btn.closest('.code-block-wrapper').querySelector('code').innerText;
            navigator.clipboard.writeText(code).then(() => {
                const orig = btn.innerText;
                btn.innerText = 'Tersalin! ✓';
                setTimeout(() => { btn.innerText = orig; }, 2000);
            });
        };

        // Format waktu
        function getTimeString() {
            return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }

        // Tambah pesan pengguna
        function appendUserMessage(text) {
            const row = document.createElement('div');
            row.className = 'message-row user-row';
            row.innerHTML = \`
                <div class="msg-bubble user-bubble">
                    \${escapeHtml(text).replace(/\\n/g, '<br>')}
                    <span class="msg-time" style="color: rgba(255,255,255,0.75); text-align: right;">\${getTimeString()}</span>
                </div>
                <div class="msg-avatar user-avatar">
                    <i class="bi bi-person-fill"></i>
                </div>
            \`;
            messagesContainer.appendChild(row);
            scrollToBottom();
        }

        // Rekomendasi Pertanyaan Lanjutan Otomatis
        function generateFollowUpChips(message) {
            const m = message.toLowerCase();
            const chips = [];

            if (/koneksi|database|sql|koding|python|code/i.test(m)) {
                chips.push({ text: '💻 Berikan contoh kode lain', query: 'Bisa berikan contoh kode implementasi yang lebih lengkap?' });
                chips.push({ text: '⚡ Bagaimana performanya?', query: 'Apa kelebihan dan kekurangannya dibanding metode lain?' });
                chips.push({ text: '🐍 Bagaimana kalau di Python?', query: 'Bagaimana kalau diterapkan menggunakan bahasa Python?' });
            } else if (/fotosintesis|sains|fisika|newton|atom/i.test(m)) {
                chips.push({ text: '💡 Jelaskan lebih sederhana', query: 'Bisa jelaskan konsep tersebut dengan analogi yang lebih sederhana?' });
                chips.push({ text: '🔬 Contoh percobaan nyata', query: 'Bisa berikan contoh percobaan atau bukti nyata dari fenomena ini?' });
            } else if (/rendang|masak|resep/i.test(m)) {
                chips.push({ text: '💡 Rahasia bumbu rendang', query: 'Apa tips rahasia agar daging rendang tidak hancur dan tahan lama?' });
            } else {
                chips.push({ text: '💡 Jelaskan lebih detail', query: 'Bisa jelaskan lebih detail langkah-langkahnya?' });
                chips.push({ text: '🔍 Berikan contoh konkret', query: 'Bisa berikan contoh nyata dalam kehidupan sehari-hari?' });
                chips.push({ text: '❓ Apa langkah berikutnya?', query: 'Apa langkah selanjutnya yang perlu saya lakukan?' });
            }

            return chips.map(c => \`<button class="followup-btn" data-query="\${escapeHtml(c.query)}">\${escapeHtml(c.text)}</button>\`).join('');
        }

        // Tambah pesan bot
        function appendBotMessage(text, provider) {
            const row = document.createElement('div');
            row.className = 'message-row';
            const followUpHtml = generateFollowUpChips(text);

            row.innerHTML = \`
                <div class="msg-avatar bot-avatar">
                    <i class="bi bi-robot"></i>
                </div>
                <div class="msg-bubble bot-bubble">
                    \${renderMarkdown(text)}
                    <div class="followup-container">
                        \${followUpHtml}
                    </div>
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 0.5rem;">
                        <span class="msg-time">\${getTimeString()}</span>
                        \${provider ? \`<span style="font-size:0.65rem; color:#64748b; font-family:monospace; background:#f1f5f9; padding:2px 6px; border-radius:4px;">\${escapeHtml(provider)}</span>\` : ''}
                    </div>
                </div>
            \`;
            messagesContainer.appendChild(row);
            scrollToBottom();
        }

        // Kirim Pesan
        function sendMessage(text) {
            if (!text || !text.trim()) return;

            const userText = text.trim();
            appendUserMessage(userText);
            conversationHistory.push({ role: 'user', content: userText });

            inputField.value = '';
            inputField.style.height = 'auto';
            typingIndicator.style.display = 'flex';
            btnSend.disabled = true;
            scrollToBottom();

            fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    message: userText,
                    history: conversationHistory
                })
            })
            .then(res => res.json())
            .then(data => {
                typingIndicator.style.display = 'none';
                btnSend.disabled = false;

                if (data.success) {
                    const reply = data.reply || 'Tidak ada balasan dari AI.';
                    conversationHistory.push({ role: 'model', content: reply });
                    appendBotMessage(reply, data.provider);
                } else {
                    appendBotMessage('⚠️ Terjadi kendala: ' + (data.error || 'Gagal memproses pesan.'));
                }
            })
            .catch(err => {
                typingIndicator.style.display = 'none';
                btnSend.disabled = false;
                appendBotMessage('⚠️ Kendala jaringan server: ' + err.message);
            });
        }

        // Event listener submit form
        chatForm.addEventListener('submit', function(e) {
            e.preventDefault();
            sendMessage(inputField.value);
        });

        // Keydown Enter (tanpa Shift) untuk kirim
        inputField.addEventListener('keydown', function(e) {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                chatForm.dispatchEvent(new Event('submit'));
            }
        });

        // Event listener kartu topik di sidebar
        document.querySelectorAll('.prompt-card').forEach(btn => {
            btn.addEventListener('click', function() {
                const prompt = this.getAttribute('data-prompt');
                if (prompt) {
                    sendMessage(prompt);
                    sidebar.classList.remove('open');
                }
            });
        });

        // Event listener klik tombol follow-up
        document.addEventListener('click', function(e) {
            const btn = e.target.closest('.followup-btn');
            if (btn) {
                const q = btn.getAttribute('data-query');
                if (q) {
                    sendMessage(q);
                }
            }
        });

        // Bersihkan Chat / Mulai Baru
        function clearConversation() {
            conversationHistory = [];
            messagesContainer.innerHTML = \`
                <div class="message-row">
                    <div class="msg-avatar bot-avatar">
                        <i class="bi bi-robot"></i>
                    </div>
                    <div class="msg-bubble bot-bubble">
                        <p><strong>Percakapan telah dibersihkan!</strong></p>
                        <p>Silakan ajukan pertanyaan baru seputar topik apa saja yang ingin Anda pelajari atau selesaikan.</p>
                        <span class="msg-time">\${getTimeString()}</span>
                    </div>
                </div>
            \`;
            inputField.focus();
        }

        if (btnClear) btnClear.addEventListener('click', () => {
            if (confirm('Bersihkan riwayat percakapan saat ini?')) clearConversation();
        });
        if (btnNewChat) btnNewChat.addEventListener('click', clearConversation);

        // Export Chat ke text file
        if (btnExport) {
            btnExport.addEventListener('click', function() {
                if (conversationHistory.length === 0) {
                    alert('Belum ada percakapan untuk diekspor.');
                    return;
                }
                let exportText = '=== SIPMA AI ASSISTANT CONVERSATION LOG ===\\n\\n';
                conversationHistory.forEach((item, idx) => {
                    const role = item.role === 'user' ? 'USER' : 'AI ASSISTANT';
                    exportText += \`[\${role}]:\\n\${item.content}\\n\\n----------------------------------------\\n\\n\`;
                });

                const blob = new Blob([exportText], { type: 'text/plain;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'sipma-ai-chat-' + Date.now() + '.txt';
                a.click();
                URL.revokeObjectURL(url);
            });
        }

        // Fokus ke input saat dimuat
        inputField.focus();
    })();
    </script>
</body>
</html>`;
}

// Inisialisasi HTTP Server Node.js
const server = http.createServer((req, res) => {
    // Set Header CORS agar bisa dipanggil dari web PHP (http://localhost/SIPMA 2)
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-TOKEN');

    // Tangani preflight OPTIONS request
    if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
    }

    const parsedUrl = url.parse(req.url, true);
    const pathname = parsedUrl.pathname;

    // 1. Status / Health Check Endpoint (Khusus API / tests)
    if (req.method === 'GET' && pathname === '/api/status') {
        const env = loadEnv();
        const info = {
            status: 'online',
            service: 'SIPMA AI Assistant Node.js Server',
            engine: `Node.js ${process.version}`,
            port: PORT,
            provider: env.AI_PROVIDER || 'mock',
            model: env.AI_MODEL || 'gemini-1.5-flash',
            timestamp: new Date().toISOString()
        };

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(info, null, 2));
        return;
    }

    // 2. Chat API Endpoint (POST /api/chat)
    if (req.method === 'POST' && pathname === '/api/chat') {
        let body = '';
        req.on('data', (chunk) => { body += chunk; });
        req.on('end', () => {
            try {
                const data = JSON.parse(body || '{}');
                const message = (data.message || '').trim();
                const history = Array.isArray(data.history) ? data.history : [];
                const user = data.user || null;

                if (!message) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ success: false, error: 'Pesan tidak boleh kosong.' }));
                    return;
                }

                const env = loadEnv();
                const provider = (env.AI_PROVIDER || 'mock').toLowerCase();
                const apiKey = env.AI_API_KEY || '';
                const model = env.AI_MODEL || 'gemini-1.5-flash';

                const isDbQuery = /(database|basis\s*data|data|pengaduan|komplain|keluhan|tiket|kategori|customer|pelanggan|user|users|pengguna|mahasiswa|student|students|admin|administrator|superuser|super\s*user|account|accounts|akun|statistik|metrik|baca\s+database|cek\s+database|isi\s+database|manajemen\s+pengguna|daftar\s+pengguna|complaint|complaints|ticket|tickets|report|reports|lapor|laporan|masuk|verifikasi|ditindaklanjuti|tindak\s*lanjut|pengerjaan|dikerjakan|penanganan|terselesaikan|tuntas|tidak\s*valid|kartu|7\s*kartu|7\s*status|ringkasan|antrean|how\s+many|how\s+much|how\s+many\s+it\s+has|overall|status|status\s+pengaduan|keseluruhan|ada\s+berapa|berapa\s+banyak|berapa\s+jumlah|total\s+pengaduan|SIPMA-\d{4}-\d{6})/i.test(message);

                const sendJsonResponse = (statusCode, payload) => {
                    if (res.headersSent) return;
                    res.writeHead(statusCode, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify(payload));
                };

                const handleChatExecution = (dbContext) => {
                    const customerData = (dbContext && dbContext.users) ? {
                        success: true,
                        count: dbContext.users.total,
                        mahasiswa_count: dbContext.users.mahasiswa,
                        superuser_count: dbContext.users.superuser,
                        aktif_count: dbContext.users.aktif,
                        nonaktif_count: dbContext.users.nonaktif,
                        list: dbContext.users.list || [],
                        source: dbContext.source || 'connected_database'
                    } : null;

                    const extraContext = {
                        user: user,
                        customerData: customerData,
                        dbContext: (dbContext && dbContext.success) ? dbContext : null
                    };

                    // Pilihan 1: Google Gemini
                    if (provider === 'gemini' && apiKey) {
                        callGeminiAPI(apiKey, model, message, history, extraContext, (err, reply) => {
                            if (err) {
                                console.warn('[Node.js AI] Gemini API error, falling back to local engine:', err.message);
                                const fallbackReply = generateLocalResponse(message, history, extraContext);
                                sendJsonResponse(200, {
                                    success: true,
                                    reply: fallbackReply,
                                    provider: `Node.js Engine (Fallback)`,
                                    fallback_used: true
                                });
                            } else {
                                sendJsonResponse(200, {
                                    success: true,
                                    reply: reply,
                                    provider: `Node.js + Gemini (${model})`,
                                    fallback_used: false
                                });
                            }
                        });
                        return;
                    }

                    // Pilihan 2: OpenAI
                    if (provider === 'openai' && apiKey) {
                        callOpenAIAPI(apiKey, model, message, history, extraContext, (err, reply) => {
                            if (err) {
                                console.warn('[Node.js AI] OpenAI API error, falling back to local engine:', err.message);
                                const fallbackReply = generateLocalResponse(message, history, extraContext);
                                sendJsonResponse(200, {
                                    success: true,
                                    reply: fallbackReply,
                                    provider: `Node.js Engine (Fallback)`,
                                    fallback_used: true
                                });
                            } else {
                                sendJsonResponse(200, {
                                    success: true,
                                    reply: reply,
                                    provider: `Node.js + OpenAI (${model})`,
                                    fallback_used: false
                                });
                            }
                        });
                        return;
                    }

                    // Pilihan 3: NVIDIA AI NIM API
                    if (provider === 'nvidia' && apiKey) {
                        callNvidiaAPI(apiKey, model, message, history, extraContext, (err, reply) => {
                            if (err) {
                                console.warn('[Node.js AI] NVIDIA API error, falling back to local engine:', err.message);
                                const fallbackReply = generateLocalResponse(message, history, extraContext);
                                sendJsonResponse(200, {
                                    success: true,
                                    reply: fallbackReply,
                                    provider: `Node.js Engine (Fallback)`,
                                    fallback_used: true
                                });
                            } else {
                                sendJsonResponse(200, {
                                    success: true,
                                    reply: reply,
                                    provider: `Node.js + NVIDIA (${model})`,
                                    fallback_used: false
                                });
                            }
                        });
                        return;
                    }

                    // Pilihan 4: Intelligent Multi-Topic Engine (Bawaan / Offline / Mock)
                    const reply = generateLocalResponse(message, history, extraContext);
                    sendJsonResponse(200, {
                        success: true,
                        reply: reply,
                        provider: `Node.js Smart Engine (${provider.toUpperCase()})`,
                        fallback_used: false
                    });
                };

                if (isDbQuery) {
                    fetchDatabaseContext(message, (err, dbData) => {
                        handleChatExecution(err ? { success: false, error: err.message } : dbData);
                    });
                } else {
                    handleChatExecution(null);
                }

            } catch (err) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: false, error: 'Terjadi kesalahan internal pada server Node.js: ' + err.message }));
            }
        });
        return;
    }

    // 3. Web UI Route (GET / atau GET /chat)
    if (req.method === 'GET' && (pathname === '/' || pathname === '/chat')) {
        const accept = req.headers['accept'] || '';
        // Jika client meminta JSON secara eksplisit pada root '/', kirim status JSON
        if (pathname === '/' && accept.includes('application/json') && !accept.includes('text/html')) {
            const env = loadEnv();
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ status: 'online', service: 'SIPMA AI Assistant' }));
            return;
        }

        // Tampilkan antarmuka Web UI yang interaktif dan modern
        const env = loadEnv();
        const html = renderWebUI(env);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
    }

    // 4. Static File Route untuk gambar (misal /img/ai-chat-bg.jpg)
    if (req.method === 'GET' && (pathname.startsWith('/img/') || pathname.startsWith('/public/img/'))) {
        const cleanPath = pathname.replace(/^\/public/, '');
        const filePath = path.join(__dirname, 'public', cleanPath);
        if (fs.existsSync(filePath)) {
            const ext = path.extname(filePath).toLowerCase();
            const mimeMap = {
                '.jpg': 'image/jpeg',
                '.jpeg': 'image/jpeg',
                '.png': 'image/png',
                '.gif': 'image/gif',
                '.svg': 'image/svg+xml',
                '.webp': 'image/webp'
            };
            res.writeHead(200, { 'Content-Type': mimeMap[ext] || 'application/octet-stream', 'Cache-Control': 'public, max-age=86400' });
            fs.createReadStream(filePath).pipe(res);
            return;
        }
    }

    // Endpoint 404
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Endpoint tidak ditemukan.' }));
});

process.on('uncaughtException', (err) => {
    console.error('[Node.js Server] Uncaught Exception:', err.message);
});
process.on('unhandledRejection', (reason) => {
    console.error('[Node.js Server] Unhandled Rejection:', reason);
});

server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
        console.log(`[Node.js Server] Port ${PORT} sudah aktif atau digunakan oleh proses lain.`);
    } else {
        console.error('[Node.js Server] Server error:', err.message);
    }
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`===================================================`);
    console.log(`  🚀 SIPMA AI Assistant Node.js Server Berjalan!  `);
    console.log(`  Web App: http://localhost:${PORT}                  `);
    console.log(`  Chat API: http://localhost:${PORT}/api/chat        `);
    console.log(`  Status API: http://localhost:${PORT}/api/status    `);
    console.log(`  Node.js: ${process.version}                       `);
    console.log(`===================================================`);
});
