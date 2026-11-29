const express = require('express');
const app = express();
app.get('/', (req, res) => res.send('Bot is running!'));
app.listen(process.env.PORT || 3000);
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { Telegraf, Markup } = require('telegraf');
const fs = require('fs');
const path = require('path');
const { loadUsers, saveUsers } = require('./storage');

function loadBotToken() {
  // 1. Cek di Render Environment dulu (buat 24 jam)
  if (process.env.BOT_TOKEN) {
    return process.env.BOT_TOKEN.trim();
  }
  // 2. Kalo di Termux, baru baca token.txt
  const tokenPath = path.join(__dirname, 'token.txt');
  if (fs.existsSync(tokenPath)) {
    return fs.readFileSync(tokenPath, 'utf8').trim();
  }
  console.error('❌ Token gak ketemu! Isi BOT_TOKEN di Render atau token.txt di Termux');
  process.exit(1);

  return token;
}

function loadMiniAppUrl() {
  const configHtmlPath = path.join(__dirname, 'config.html');
  if (fs.existsSync(configHtmlPath)) {
    const html = fs.readFileSync(configHtmlPath, 'utf8');
    const metaMatch = html.match(/<meta[^>]*name=["']mini-app-url["'][^>]*content=["']([^"']+)["'][^>]*>/i)
      || html.match(/<meta[^>]*content=["']([^"']+)["'][^>]*name=["']mini-app-url["'][^>]*>/i);
    if (metaMatch && metaMatch[1].trim()) {
      return metaMatch[1].trim().replace(/\/+$/, '');
    }
    const divMatch = html.match(/<div[^>]*id=["']mini-app-url["'][^>]*>([^<]+)<\/div>/i);
    if (divMatch && divMatch[1].trim()) {
      return divMatch[1].trim().replace(/\/+$/, '');
    }
  }
  return 'https://domain-anda.trycloudflare.com';
}

const BOT_TOKEN = loadBotToken();
const MINI_APP_URL = loadMiniAppUrl();

const bot = new Telegraf(BOT_TOKEN);
const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

// Struktur profil: { step, age, gender, country, province, city, district, interest, language, partnerId, roomId }
let users = new Map();
let waitingQueue = [];

const BACK_BUTTON = '⬅️ Kembali';

const LANGUAGES = [
  '🇮🇩 Indonesia',
  '🇲🇾 Malaysia',
  '🇬🇧 Inggris'
];

const INTEREST_CATEGORIES = [
  '❤️ Cinta',
  '🤝 Hubungan',
  '🔥 Intim',
  '💬 Curhat',
  '☕ Santai',
  '🎵 Musik & Film',
  '🎮 Game',
  '🌍 Jalan-jalan'
];

const COUNTRY_FLAGS = {
  'Indonesia': '🇮🇩',
  'Malaysia': '🇲🇾',
  'Singapura': '🇸🇬',
  'Thailand': '🇹🇭',
  'Vietnam': '🇻🇳',
  'Filipina': '🇵🇭',
  'Brunei': '🇧🇳',
  'Kamboja': '🇰🇭',
  'Laos': '🇱🇦',
  'Myanmar': '🇲🇲',
  'Timor Leste': '🇹🇱'
};

const ID_REGIONS = {
  'Aceh': {
    'Kota Banda Aceh': ['Baiturrahman', 'Kuta Alam', 'Meuraxa', 'Ulee Kareng', 'Lueng Bata'],
    'Kota Lhokseumawe': ['Banda Sakti', 'Muara Dua', 'Blang Mangat', 'Muara Satu'],
    'Kota Langsa': ['Langsa Kota', 'Langsa Barat', 'Langsa Timur', 'Langsa Baro'],
    'Kabupaten Aceh Besar': ['Darussalam', 'Ingin Jaya', 'Kuta Baro', 'Montasik']
  },
  'Sumatera Utara': {
    'Kota Medan': ['Medan Baru', 'Medan Petisah', 'Medan Timur', 'Medan Sunggal', 'Medan Johor'],
    'Kota Binjai': ['Binjai Kota', 'Binjai Utara', 'Binjai Timur', 'Binjai Selatan'],
    'Kota Pematangsiantar': ['Siantar Barat', 'Siantar Timur', 'Siantar Utara', 'Siantar Selatan'],
    'Kabupaten Deli Serdang': ['Percut Sei Tuan', 'Tanjung Morawa', 'Lubuk Pakam', 'Patumbak']
  },
  'Sumatera Barat': {
    'Kota Padang': ['Padang Barat', 'Padang Timur', 'Padang Utara', 'Kuranji', 'Lubuk Begalung'],
    'Kota Bukittinggi': ['Guguk Panjang', 'Mandiangin Koto Selayan', 'Aure Tajung'],
    'Kota Padang Panjang': ['Padang Panjang Barat', 'Padang Panjang Timur'],
    'Kabupaten Agam': ['Lubuk Basung', 'Ampek Angkek', 'Baso', 'Tanjung Raya']
  },
  'Riau': {
    'Kota Pekanbaru': ['Tampan', 'Marpoyan Damai', 'Sukajadi', 'Tenayan Raya', 'Sail'],
    'Kota Dumai': ['Dumai Kota', 'Dumai Timur', 'Dumai Barat', 'Bukit Kapur'],
    'Kabupaten Kampar': ['Bangkinang', 'Siak Hulu', 'Tambang', 'Tapung']
  },
  'Kepulauan Riau': {
    'Kota Batam': ['Batam Kota', 'Nagoya', 'Lubuk Baja', 'Sekupang', 'Batu Aji'],
    'Kota Tanjungpinang': ['Tanjungpinang Kota', 'Bukit Bestari', 'Tanjungpinang Timur'],
    'Kabupaten Bintan': ['Bintan Timur', 'Gunung Kijang', 'Teluk Bintan']
  },
  'Jambi': {
    'Kota Jambi': ['Telanaipura', 'Jambi Selatan', 'Jambi Timur', 'Kota Baru', 'Jelutung'],
    'Kota Sungai Penuh': ['Sungai Penuh', 'Hamparan Rawang', 'Pesisir Bukit'],
    'Kabupaten Muaro Jambi': ['Sekernan', 'Jambi Luar Kota', 'Kumpeh']
  },
  'Sumatera Selatan': {
    'Kota Palembang': ['Ilir Barat I', 'Ilir Timur I', 'Seberang Ulu I', 'Sukarami', 'Kalidoni'],
    'Kota Lubuklinggau': ['Lubuklinggau Barat I', 'Lubuklinggau Timur I', 'Lubuklinggau Selatan I'],
    'Kota Prabumulih': ['Prabumulih Timur', 'Prabumulih Barat', 'Cambai'],
    'Kabupaten Banyuasin': ['Banyuasin I', 'Talang Kelapa', 'Betung']
  },
  'Kepulauan Bangka Belitung': {
    'Kota Pangkalpinang': ['Bukit Intan', 'Girimaya', 'Rangkui', 'Taman Sari'],
    'Kabupaten Bangka': ['Sungailiat', 'Pemali', 'Merawang', 'Belinyu'],
    'Kabupaten Belitung': ['Tanjung Pandan', 'Membalong', 'Selat Nasik']
  },
  'Bengkulu': {
    'Kota Bengkulu': ['Ratu Agung', 'Singaran Pati', 'Gading Cempaka', 'Selebar', 'Teluk Segara'],
    'Kabupaten Bengkulu Tengah': ['Karang Tinggi', 'Pondok Kelapa', 'Taba Penanjung'],
    'Kabupaten Rejang Lebong': ['Curup', 'Curup Tengah', 'Curup Utara']
  },
  'Lampung': {
    'Kota Bandar Lampung': ['Sukarame', 'Kedaton', 'Tanjung Karang Pusat', 'Rajabasa', 'Teluk Betung Selatan'],
    'Kota Metro': ['Metro Pusat', 'Metro Timur', 'Metro Barat', 'Metro Utara'],
    'Kabupaten Lampung Selatan': ['Kalianda', 'Natarg', 'Jati Agung', 'Tanjung Bintang']
  },
  'DKI Jakarta': {
    'Jakarta Pusat': ['Menteng', 'Tanah Abang', 'Gambir', 'Sawah Besar', 'Kemayoran'],
    'Jakarta Selatan': ['Kebayoran Baru', 'Kebayoran Lama', 'Cilandak', 'Tebet', 'Pancoran'],
    'Jakarta Barat': ['Kebon Jeruk', 'Palmerah', 'Grogol Petamburan', 'Cengkareng', 'Kembangan'],
    'Jakarta Timur': ['Cakung', 'Matraman', 'Jatinegara', 'Duren Sawit', 'Kramat Jati'],
    'Jakarta Utara': ['Kelapa Gading', 'Tanjung Priok', 'Koja', 'Penjaringan', 'Pademangan']
  },
  'Jawa Barat': {
    'Kota Bandung': ['Coblong', 'Bandung Wetan', 'Sumur Bandung', 'Cicendo', 'Sukajadi'],
    'Kota Bekasi': ['Bekasi Barat', 'Bekasi Timur', 'Bekasi Selatan', 'Bekasi Utara', 'Jatiasih'],
    'Kota Depok': ['Beji', 'Pancoran Mas', 'Sukmajaya', 'Cinere', 'Sawangan'],
    'Kota Bogor': ['Bogor Tengah', 'Bogor Utara', 'Bogor Selatan', 'Bogor Timur', 'Tanah Sareal'],
    'Kabupaten Bandung': ['Lembang', 'Soreang', 'Majalaya', 'Cileunyi', 'Margahayu']
  },
  'Banten': {
    'Kota Tangerang': ['Tangerang', 'Ciledug', 'Karawaci', 'Cipondoh', 'Larangan'],
    'Kota Tangerang Selatan': ['Serpong', 'Serpong Utara', 'Pamulang', 'Ciputat', 'Pondok Aren'],
    'Kota Serang': ['Serang', 'Cipocok Jaya', 'Walantaka', 'Kasemen'],
    'Kota Cilegon': ['Cilegon', 'Purwakarta', 'Jombang', 'Grogol']
  },
  'Jawa Tengah': {
    'Kota Semarang': ['Semarang Tengah', 'Semarang Selatan', 'Semarang Barat', 'Tembalang', 'Banyumanik'],
    'Kota Surakarta': ['Banjarsari', 'Laweyan', 'Jebres', 'Pasar Kliwon', 'Serengan'],
    'Kota Magelang': ['Magelang Tengah', 'Magelang Selatan', 'Magelang Utara'],
    'Kabupaten Banyumas': ['Purwokerto Timur', 'Purwokerto Barat', 'Purwokerto Utara', 'Baturraden']
  },
  'DI Yogyakarta': {
    'Kota Yogyakarta': ['Gondokusuman', 'Jetis', 'Danurejan', 'Umbulharjo', 'Kotagede'],
    'Kabupaten Sleman': ['Depok', 'Mlati', 'Ngaglik', 'Gamping', 'Berbah'],
    'Kabupaten Bantul': ['Bantul', 'Sewon', 'Kasihan', 'Banguntapan', 'Pleret'],
    'Kabupaten Kulon Progo': ['Wates', 'Pengasih', 'Sentolo', 'Nanggulan']
  },
  'Jawa Timur': {
    'Kota Surabaya': ['Tegalsari', 'Gubeng', 'Wonokromo', 'Rungkut', 'Sukolilo'],
    'Kota Malang': ['Klojen', 'Lowokwaru', 'Blimbing', 'Sukun', 'Kedungkandang'],
    'Kabupaten Sidoarjo': ['Sidoarjo', 'Waru', 'Taman', 'Candi', 'Gedangan'],
    'Kota Kediri': ['Kota', 'Mojoroto', 'Pesantren']
  },
  'Bali': {
    'Kota Denpasar': ['Denpasar Barat', 'Denpasar Selatan', 'Denpasar Timur', 'Denpasar Utara'],
    'Kabupaten Badung': ['Kuta', 'Kuta Utara', 'Mengwi', 'Abiansemal', 'Petang'],
    'Kabupaten Gianyar': ['Gianyar', 'Ubud', 'Sukawati', 'Blahbatuh']
  },
  'Nusa Tenggara Barat': {
    'Kota Mataram': ['Mataram', 'Cakranegara', 'Ampenan', 'Sandubaya', 'Sekarbela'],
    'Kota Bima': ['Rasanae Barat', 'Rasanae Timur', 'Mpunda', 'Asakota'],
    'Kabupaten Lombok Barat': ['Gerung', 'Narmada', 'Gunungsari', 'Labuapi']
  },
  'Nusa Tenggara Timur': {
    'Kota Kupang': ['Oebobo', 'Kelapa Lima', 'Maulafa', 'Alak', 'Kota Raja'],
    'Kabupaten Manggarai Barat': ['Komodo', 'Lembor', 'Sano Nggoang'],
    'Kabupaten Ende': ['Ende Tengah', 'Ende Selatan', 'Ende Utara']
  },
  'Kalimantan Barat': {
    'Kota Pontianak': ['Pontianak Kota', 'Pontianak Selatan', 'Pontianak Barat', 'Pontianak Timur', 'Pontianak Utara'],
    'Kota Singkawang': ['Singkawang Barat', 'Singkawang Tengah', 'Singkawang Selatan'],
    'Kabupaten Kubu Raya': ['Sungai Raya', 'Rasau Jaya', 'Kuala Mandor B']
  },
  'Kalimantan Tengah': {
    'Kota Palangka Raya': ['Jekan Raya', 'Pahandut', 'Sabangau', 'Bukit Batu'],
    'Kabupaten Kotawaringin Timur': ['Baamang', 'Mentawa Baru Ketapang', 'Sampit'],
    'Kabupaten Kotawaringin Barat': ['Arut Selatan', 'Kumai', 'Pangkalan Bun']
  },
  'Kalimantan Selatan': {
    'Kota Banjarmasin': ['Banjarmasin Tengah', 'Banjarmasin Utara', 'Banjarmasin Selatan', 'Banjarmasin Barat', 'Banjarmasin Timur'],
    'Kota Banjarbaru': ['Banjarbaru Selatan', 'Banjarbaru Utara', 'Landasan Ulin', 'Liang Anggang'],
    'Kabupaten Banjar': ['Martapura', 'Gambut', 'Sungai Tabuk']
  },
  'Kalimantan Timur': {
    'Kota Samarinda': ['Samarinda Ulu', 'Samarinda Ilir', 'Sungai Kunjang', 'Samarinda Utara'],
    'Kota Balikpapan': ['Balikpapan Kota', 'Balikpapan Selatan', 'Balikpapan Tengah', 'Balikpapan Utara'],
    'Kota Bontang': ['Bontang Selatan', 'Bontang Utara', 'Bontang Barat']
  },
  'Kalimantan Utara': {
    'Kota Tarakan': ['Tarakan Tengah', 'Tarakan Timur', 'Tarakan Barat', 'Tarakan Utara'],
    'Kabupaten Bulungan': ['Tanjung Selor', 'Tanjung Palas', 'Sekatak'],
    'Kabupaten Nunukan': ['Nunukan', 'Nunukan Selatan', 'Sebatik']
  },
  'Sulawesi Utara': {
    'Kota Manado': ['Wenang', 'Sario', 'Wanea', 'Malalayang', 'Tikala'],
    'Kota Bitung': ['Maesa', 'Madidir', 'Matuari', 'Aertembaga'],
    'Kota Tomohon': ['Tomohon Tengah', 'Tomohon Selatan', 'Tomohon Utara']
  },
  'Gorontalo': {
    'Kota Gorontalo': ['Kota Selatan', 'Kota Tengah', 'Kota Utara', 'Dumbo Raya', 'Hulonthalangi'],
    'Kabupaten Gorontalo': ['Limboto', 'Telaga', 'Batudaa'],
    'Kabupaten Bone Bolango': ['Suwawa', 'Kabila', 'Tapa']
  },
  'Sulawesi Tengah': {
    'Kota Palu': ['Palu Timur', 'Palu Selatan', 'Palu Barat', 'Palu Utara', 'Mantikulore'],
    'Kabupaten Morowali': ['Bungku Tengah', 'Bahodopi', 'Bumi Raya'],
    'Kabupaten Parigi Moutong': ['Parigi', 'Tinombo', 'Ampibabo']
  },
  'Sulawesi Barat': {
    'Kabupaten Mamuju': ['Mamuju', 'Simboro', 'Kalukku', 'Tapalang'],
    'Kabupaten Polewali Mandar': ['Polewali', 'Wonomulyo', 'Campalagian'],
    'Kabupaten Majene': ['Majene', 'Banggae', 'Banggae Timur']
  },
  'Sulawesi Selatan': {
    'Kota Makassar': ['Panakkukang', 'Rappocini', 'Tamalanrea', 'Mamajang', 'Biringkanaya'],
    'Kota Parepare': ['Bacukiki', 'Ujung', 'Soreang'],
    'Kabupaten Gowa': ['Somba Opu', 'Pallangga', 'Bajeng']
  },
  'Sulawesi Tenggara': {
    'Kota Kendari': ['Mandonga', 'Kadia', 'Poasia', 'Baruga', 'Wua-Wua'],
    'Kota Baubau': ['Betoambari', 'Wolio', 'Murhum', 'Kokalukuna'],
    'Kabupaten Konawe': ['Unaaha', 'Wawotobi', 'Pondidaha']
  },
  'Maluku': {
    'Kota Ambon': ['Sirimau', 'Baguala', 'Teluk Ambon', 'Nusaniwe'],
    'Kota Tual': ['Pulau Dullah Utara', 'Pulau Dullah Selatan', 'Tayando Tam'],
    'Kabupaten Maluku Tengah': ['Masohi', 'Amahai', 'Leihitu']
  },
  'Maluku Utara': {
    'Kota Ternate': ['Ternate Selatan', 'Ternate Tengah', 'Ternate Utara', 'Pulau Ternate'],
    'Kota Tidore Kepulauan': ['Tidore', 'Tidore Selatan', 'Tidore Timur', 'Oba'],
    'Kabupaten Halmahera Utara': ['Tobelo', 'Galela', 'Kao']
  },
  'Papua': {
    'Kota Jayapura': ['Jayapura Selatan', 'Jayapura Utara', 'Abepura', 'Heram', 'Muara Tami'],
    'Kabupaten Jayapura': ['Sentani', 'Sentani Timur', 'Depapre'],
    'Kabupaten Biak Numfor': ['Biak Kota', 'Samofa', 'Yendidori']
  },
  'Papua Barat': {
    'Kabupaten Manokwari': ['Manokwari Barat', 'Manokwari Timur', 'Manokwari Selatan', 'Manokwari Utara'],
    'Kabupaten Fakfak': ['Fakfak', 'Pariwari', 'Kokas'],
    'Kabupaten Teluk Bintuni': ['Bintuni', 'Manimeri', 'Kuri']
  },
  'Papua Barat Daya': {
    'Kota Sorong': ['Sorong Barat', 'Sorong Timur', 'Sorong Kota', 'Sorong Utara', 'Klaurung'],
    'Kabupaten Sorong': ['Aimas', 'Mariat', 'Mayamuk'],
    'Kabupaten Raja Ampat': ['Kota Waisai', 'Misool', 'Waigeo Utara']
  },
  'Papua Tengah': {
    'Kabupaten Nabire': ['Nabire', 'Nabire Barat', 'Wanggar', 'Uwapa'],
    'Kabupaten Mimika': ['Mimika Baru', 'Kuala Kencana', 'Tembagapura'],
    'Kabupaten Paniai': ['Enarotali', 'Paniai Timur', 'Yagai']
  },
  'Papua Pegunungan': {
    'Kabupaten Jayawijaya': ['Wamena', 'Asologaima', 'Hubikosi', 'Kurulu'],
    'Kabupaten Lanny Jaya': ['Tiom', 'Pirime', 'Makki'],
    'Kabupaten Yahukimo': ['Dekai', 'Kurima', 'Soba']
  },
  'Papua Selatan': {
    'Kabupaten Merauke': ['Merauke', 'Semangga', 'Tanah Miring', 'Kurik'],
    'Kabupaten Mappi': ['Kepi', 'Obaa', 'Nambioman Bapai'],
    'Kabupaten Asmat': ['Agats', 'Atsy', 'Sawa Erma']
  }
};

const ID_PROVINCES = Object.keys(ID_REGIONS);

const ASEAN_OTHER_CITIES = {
  'Malaysia': ['Kuala Lumpur', 'George Town', 'Johor Bahru', 'Ipoh', 'Shah Alam', 'Kota Kinabalu', 'Kuching'],
  'Singapura': ['Central Region', 'Woodlands', 'Jurong', 'Tampines', 'Orchard'],
  'Thailand': ['Bangkok', 'Chiang Mai', 'Phuket', 'Pattaya', 'Hat Yai', 'Khon Kaen'],
  'Vietnam': ['Ho Chi Minh City', 'Hanoi', 'Da Nang', 'Hai Phong', 'Can Tho', 'Nha Trang'],
  'Filipina': ['Manila', 'Cebu City', 'Davao City', 'Quezon City', 'Clark', 'Iloilo City'],
  'Brunei': ['Bandar Seri Begawan', 'Kuala Belait', 'Tutong', 'Seria'],
  'Kamboja': ['Phnom Penh', 'Siem Reap', 'Sihanoukville', 'Battambang'],
  'Laos': ['Vientiane', 'Luang Prabang', 'Pakse', 'Savannakhet'],
  'Myanmar': ['Yangon', 'Mandalay', 'Naypyidaw', 'Bago'],
  'Timor Leste': ['Dili', 'Baucau', 'Maliana', 'Suai']
};

const ASEAN_COUNTRIES = ['Indonesia', ...Object.keys(ASEAN_OTHER_CITIES)];

function formatCountryLabel(country) {
  const flag = COUNTRY_FLAGS[country] || '🌏';
  return `${flag} ${country}`;
}

function parseCountryInput(input) {
  const cleaned = (input || '').trim();
  if (ASEAN_COUNTRIES.includes(cleaned)) return cleaned;
  return ASEAN_COUNTRIES.find((c) => formatCountryLabel(c) === cleaned) || null;
}

function makeRows(items, cols = 2, includeBack = false) {
  const rows = [];
  for (let i = 0; i < items.length; i += cols) {
    rows.push(items.slice(i, i + cols));
  }
  if (includeBack) {
    rows.push([BACK_BUTTON]);
  }
  return rows;
}

function formatLocation(u) {
  const countryDisplay = formatCountryLabel(u.country);
  if (u.country === 'Indonesia') {
    return [u.district, u.city, u.province, countryDisplay].filter(Boolean).join(', ');
  }
  return [u.city, countryDisplay].filter(Boolean).join(', ');
}

function formatProfileSummary(u) {
  return (
    `• Usia: ${u.age}\n` +
    `• Gender: ${u.gender}\n` +
    `• Bahasa: ${u.language}\n` +
    `• Kesukaan: ${u.interest}\n` +
    `• Lokasi: ${formatLocation(u)}`
  );
}

// --- PROMPT TIAP TAHAP REGISTRASI ---
function promptAge(ctx, user) {
  user.step = 'AGE';
  return ctx.reply(
    'Masukkan **usia Anda** (18 - 60 tahun):',
    { parse_mode: 'Markdown', ...Markup.removeKeyboard() }
  );
}

function promptGender(ctx, user) {
  user.step = 'GENDER';
  return ctx.reply(
    'Pilih **jenis kelamin** Anda:',
    {
      parse_mode: 'Markdown',
      ...Markup.keyboard([['Laki-laki', 'Perempuan'], [BACK_BUTTON]]).oneTime().resize()
    }
  );
}

function promptCountry(ctx, user) {
  user.step = 'COUNTRY';
  const flaggedCountries = ASEAN_COUNTRIES.map(formatCountryLabel);
  return ctx.reply(
    'Pilih **negara asal** Anda di Asia Tenggara:',
    {
      parse_mode: 'Markdown',
      ...Markup.keyboard(makeRows(flaggedCountries, 2, true)).oneTime().resize()
    }
  );
}

function promptProvince(ctx, user) {
  user.step = 'ID_PROVINCE';
  const countryLabel = formatCountryLabel('Indonesia');
  return ctx.reply(
    `Pilih **provinsi** Anda (38 Provinsi) di **${countryLabel}**:`,
    {
      parse_mode: 'Markdown',
      ...Markup.keyboard(makeRows(ID_PROVINCES, 2, true)).oneTime().resize()
    }
  );
}

function promptIdCity(ctx, user) {
  user.step = 'ID_CITY';
  const cities = Object.keys(ID_REGIONS[user.province] || {});
  return ctx.reply(
    `Pilih **kota/kabupaten** di provinsi **${user.province}** (atau ketik manual):`,
    {
      parse_mode: 'Markdown',
      ...Markup.keyboard(makeRows(cities, 2, true)).oneTime().resize()
    }
  );
}

function promptIdDistrict(ctx, user) {
  user.step = 'ID_DISTRICT';
  const districts = (ID_REGIONS[user.province] && ID_REGIONS[user.province][user.city]) || [];
  return ctx.reply(
    `Pilih **kecamatan** Anda di **${user.city}** (atau ketik nama kecamatan Anda):`,
    {
      parse_mode: 'Markdown',
      ...Markup.keyboard(makeRows(districts, 2, true)).oneTime().resize()
    }
  );
}

function promptOtherCity(ctx, user) {
  user.step = 'CITY';
  const countryLabel = formatCountryLabel(user.country);
  const cities = ASEAN_OTHER_CITIES[user.country] || [];
  return ctx.reply(
    `Pilih **kota/wilayah** Anda di **${countryLabel}** (atau ketik manual):`,
    {
      parse_mode: 'Markdown',
      ...Markup.keyboard(makeRows(cities, 2, true)).oneTime().resize()
    }
  );
}

function promptInterest(ctx, user) {
  user.step = 'INTEREST';
  return ctx.reply(
    'Pilih **kategori kesukaan** obrolan Anda (atau ketik kesukaan sendiri):',
    {
      parse_mode: 'Markdown',
      ...Markup.keyboard(makeRows(INTEREST_CATEGORIES, 2, true)).oneTime().resize()
    }
  );
}

function promptLanguage(ctx, user) {
  user.step = 'LANGUAGE';
  return ctx.reply(
    'Pilih **bahasa** obrolan Anda:',
    {
      parse_mode: 'Markdown',
      ...Markup.keyboard(makeRows(LANGUAGES, 2, true)).oneTime().resize()
    }
  );
}

const mainMenu = Markup.keyboard([
  ['🔍 Cari Pasangan', '⏭️ Cari Pasangan Baru'],
  ['⚙️ Ubah Profil', '📞 Telepon Suara (Mini App)'],
  ['❌ Hentikan Obrolan']
]).resize();

function stopCurrentChat(userId) {
  waitingQueue = waitingQueue.filter((id) => id !== userId);
  const user = users.get(userId);
  if (user && user.partnerId) {
    const partnerId = user.partnerId;
    const partner = users.get(partnerId);
    user.partnerId = null;
    user.roomId = null;

    if (partner) {
      partner.partnerId = null;
      partner.roomId = null;
      bot.telegram.sendMessage(partnerId, '⚠️ Pasangan Anda telah mengakhiri obrolan.', mainMenu);
    }
    return true;
  }
  return false;
}

function findMatch(ctx, userId) {
  const user = users.get(userId);
  if (!user || user.step !== 'READY') {
    return ctx.reply('Lengkapi profil Anda terlebih dahulu dengan mengetik /start.');
  }
  if (waitingQueue.includes(userId)) {
    return ctx.reply('⏳ Sedang mencari pasangan di Asia Tenggara... Mohon tunggu.', mainMenu);
  }

  if (waitingQueue.length > 0) {
    const partnerId = waitingQueue.shift();
    const partner = users.get(partnerId);
    const roomId = `room_${userId}_${partnerId}`;

    user.partnerId = partnerId;
    user.roomId = roomId;
    partner.partnerId = userId;
    partner.roomId = roomId;

    const matchInfoForUser =
      `✅ **Pasangan ditemukan!**\n` +
      `${formatProfileSummary(partner)}\n\n` +
      `Mulai kirim pesan atau klik tombol Telepon Suara!`;

    const matchInfoForPartner =
      `✅ **Pasangan ditemukan!**\n` +
      `${formatProfileSummary(user)}\n\n` +
      `Mulai kirim pesan atau klik tombol Telepon Suara!`;

    ctx.reply(matchInfoForUser, { parse_mode: 'Markdown', ...mainMenu });
    bot.telegram.sendMessage(partnerId, matchInfoForPartner, { parse_mode: 'Markdown', ...mainMenu });
  } else {
    waitingQueue.push(userId);
    ctx.reply('⏳ Mencari pasangan di Asia Tenggara... Mohon tunggu.', mainMenu);
  }
}

// --- ALUR REGISTRASI ---
bot.start((ctx) => {
  const userId = ctx.from.id;
  const existing = users.get(userId);
  if (existing && existing.step === 'READY') {
    return ctx.reply(
      `Selamat datang kembali di **Anonymous Chat ASEAN**!\n\n${formatProfileSummary(existing)}\n\nTekan **🔍 Cari Pasangan** untuk mulai mengobrol atau **⚙️ Ubah Profil** jika ingin mengganti data.`,
      { parse_mode: 'Markdown', ...mainMenu }
    );
  }
  users.set(userId, { step: 'AGE' });
  ctx.reply(
    'Selamat datang di **Anonymous Chat ASEAN**!\n\nMasukkan **usia Anda** (18 - 60 tahun):',
    { parse_mode: 'Markdown', ...Markup.removeKeyboard() }
  );
});

bot.hears('⚙️ Ubah Profil', (ctx) => {
  const userId = ctx.from.id;
  const user = users.get(userId);
  if (user && user.partnerId) {
    return ctx.reply('Hentikan obrolan saat ini terlebih dahulu sebelum mengubah profil.', mainMenu);
  }
  users.set(userId, { step: 'AGE' });
  ctx.reply('Masukkan **usia Anda** (18 - 60 tahun):', { parse_mode: 'Markdown', ...Markup.removeKeyboard() });
});

// --- PENCARIAN PASANGAN ---
bot.hears('🔍 Cari Pasangan', (ctx) => {
  const userId = ctx.from.id;
  const user = users.get(userId);
  if (user && user.partnerId) {
    return ctx.reply('Anda sedang berada dalam obrolan. Tekan **⏭️ Cari Pasangan Baru** atau **❌ Hentikan Obrolan**.', {
      parse_mode: 'Markdown',
      ...mainMenu
    });
  }
  findMatch(ctx, userId);
});

bot.hears('⏭️ Cari Pasangan Baru', (ctx) => {
  const userId = ctx.from.id;
  stopCurrentChat(userId);
  findMatch(ctx, userId);
});

// --- HENTIKAN OBROLAN ---
bot.hears('❌ Hentikan Obrolan', (ctx) => {
  const userId = ctx.from.id;
  const hadPartner = stopCurrentChat(userId);
  if (hadPartner) {
    ctx.reply('🛑 Anda telah mengakhiri obrolan.', mainMenu);
  } else {
    ctx.reply('Anda sedang tidak dalam obrolan.', mainMenu);
  }
});

// --- AKSI TOMBOL INLINE ---
bot.action('show_profile', (ctx) => {
  const user = users.get(ctx.from.id);
  ctx.answerCbQuery();
  if (!user || user.step !== 'READY') {
    return ctx.reply('Profil belum lengkap. Ketik /start.');
  }
  ctx.reply(
    `📋 **Profil Anda Saat Ini:**\n${formatProfileSummary(user)}`,
    { parse_mode: 'Markdown', ...mainMenu }
  );
});

// --- TELEPON SUARA MINI APP ---
bot.hears('📞 Telepon Suara (Mini App)', (ctx) => {
  const userId = ctx.from.id;
  const user = users.get(userId);

  if (!user || !user.partnerId || !user.roomId) {
    return ctx.reply('Anda harus terhubung dengan pasangan terlebih dahulu untuk melakukan Telepon Suara.', mainMenu);
  }

  const webAppUrl = `${MINI_APP_URL}/voicecall.html?room=${user.roomId}&user=${userId}`;
  const inlineBtn = Markup.inlineKeyboard([
    [Markup.button.webApp('📞 Mulai Telepon Suara', webAppUrl)]
  ]);

  ctx.reply('Klik tombol di bawah untuk masuk ke ruang Telepon Suara:', inlineBtn);
  bot.telegram.sendMessage(
    user.partnerId,
    '📞 Pasangan Anda mengajak **Telepon Suara**! Klik tombol di bawah untuk bergabung:',
    { parse_mode: 'Markdown', ...inlineBtn }
  );
});

// --- REGISTRASI & TERUSKAN PESAN ---
bot.on('message', async (ctx) => {
  const userId = ctx.from.id;
  const user = users.get(userId);
  const text = (ctx.message.text || '').trim();

  if (!user) return ctx.reply('Ketik /start untuk memulai.');

  if (text === BACK_BUTTON && user.step !== 'READY') {
    if (user.step === 'GENDER') return promptAge(ctx, user);
    if (user.step === 'COUNTRY') return promptGender(ctx, user);
    if (user.step === 'ID_PROVINCE') return promptCountry(ctx, user);
    if (user.step === 'ID_CITY') return promptProvince(ctx, user);
    if (user.step === 'ID_DISTRICT') return promptIdCity(ctx, user);
    if (user.step === 'CITY') return promptCountry(ctx, user);
    if (user.step === 'INTEREST') {
      return user.country === 'Indonesia' ? promptIdDistrict(ctx, user) : promptOtherCity(ctx, user);
    }
    if (user.step === 'LANGUAGE') return promptInterest(ctx, user);
  }

  if (user.step === 'AGE') {
    const age = parseInt(text, 10);
    if (isNaN(age) || age < 18 || age > 60) {
      return ctx.reply('⚠️ Usia tidak valid. Masukkan angka antara **18 hingga 60**:', { parse_mode: 'Markdown' });
    }
    user.age = age;
    return promptGender(ctx, user);
  }

  if (user.step === 'GENDER') {
    if (text !== 'Laki-laki' && text !== 'Perempuan') {
      return ctx.reply('Silakan pilih menggunakan tombol Laki-laki atau Perempuan.');
    }
    user.gender = text;
    return promptCountry(ctx, user);
  }

  if (user.step === 'COUNTRY') {
    const selectedCountry = parseCountryInput(text);
    if (!selectedCountry) {
      return ctx.reply('Silakan pilih negara yang tersedia pada tombol keyboard.');
    }
    user.country = selectedCountry;

    if (selectedCountry === 'Indonesia') {
      return promptProvince(ctx, user);
    }

    user.province = null;
    user.district = null;
    return promptOtherCity(ctx, user);
  }

  if (user.step === 'ID_PROVINCE') {
    if (!ID_PROVINCES.includes(text)) {
      return ctx.reply('Silakan pilih salah satu dari 38 provinsi pada tombol yang tersedia.');
    }
    user.province = text;
    return promptIdCity(ctx, user);
  }

  if (user.step === 'ID_CITY') {
    if (text.length < 2 || text.length > 60) {
      return ctx.reply('⚠️ Nama kota/kabupaten tidak valid (2 - 60 karakter).');
    }
    user.city = text;
    return promptIdDistrict(ctx, user);
  }

  if (user.step === 'ID_DISTRICT') {
    if (text.length < 2 || text.length > 60) {
      return ctx.reply('⚠️ Nama kecamatan tidak valid (2 - 60 karakter).');
    }
    user.district = text;
    return promptInterest(ctx, user);
  }

  if (user.step === 'CITY') {
    if (text.length < 2 || text.length > 60) {
      return ctx.reply('⚠️ Nama kota/wilayah tidak valid (2 - 60 karakter).');
    }
    user.city = text;
    return promptInterest(ctx, user);
  }

  if (user.step === 'INTEREST') {
    if (text.length < 2 || text.length > 40) {
      return ctx.reply('⚠️ Kategori kesukaan tidak valid (2 - 40 karakter).');
    }
    user.interest = text;
    return promptLanguage(ctx, user);
  }

  if (user.step === 'LANGUAGE') {
    if (!LANGUAGES.includes(text)) {
      return ctx.reply('Silakan pilih bahasa menggunakan tombol yang tersedia.');
    }
    user.language = text;
    user.step = 'READY';
    saveUsers(users);

    const profileInline = Markup.inlineKeyboard([
      [Markup.button.callback('📋 Cek Profil Saya', 'show_profile')]
    ]);

    return ctx.reply(
      `🎉 **Profil Tersimpan!**\n${formatProfileSummary(user)}\n\nTekan **🔍 Cari Pasangan** untuk mulai mengobrol.`,
      { parse_mode: 'Markdown', ...mainMenu, ...profileInline }
    );
  }

  if (user.step === 'READY' && user.partnerId) {
    try {
      await ctx.copyMessage(user.partnerId);
    } catch (err) {
      ctx.reply('Gagal mengirim pesan. Pasangan mungkin telah memblokir bot.');
    }
  } else if (user.step === 'READY') {
    ctx.reply('Anda belum terhubung dengan siapa pun. Tekan **🔍 Cari Pasangan**.', { parse_mode: 'Markdown', ...mainMenu });
  }
});

// --- WEBRTC SIGNALING ---
io.on('connection', (socket) => {
  socket.on('join-room', (roomId) => {
    socket.join(roomId);
    socket.to(roomId).emit('user-connected');

    socket.on('offer', (data) => socket.to(roomId).emit('offer', data));
    socket.on('answer', (data) => socket.to(roomId).emit('answer', data));
    socket.on('ice-candidate', (data) => socket.to(roomId).emit('ice-candidate', data));

    socket.on('disconnect', () => {
      socket.to(roomId).emit('user-disconnected');
    });
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, async () => {
  users = await loadUsers();
  console.log(`Server berjalan di port ${PORT}`);
  bot.launch();
  console.log('Bot Telegram aktif!');
});
