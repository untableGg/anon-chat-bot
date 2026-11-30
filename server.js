const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { Telegraf, Markup } = require('telegraf');
const fs = require('fs');
const path = require('path');
const { loadUsers, saveUsers } = require('./storage');

// LOAD DATA KOTA DARI JSON
const ID_REGIONS = require('./indonesia-regions.json');

function loadBotToken() {
  if (process.env.BOT_TOKEN) {
    return process.env.BOT_TOKEN.trim();
  }
  const tokenPath = path.join(__dirname, 'token.txt');
  if (fs.existsSync(tokenPath)) {
    return fs.readFileSync(tokenPath, 'utf8').trim();
  }
  console.error('❌ Token gak ketemu! Isi BOT_TOKEN di Render');
  process.exit(1);
}

function loadMiniAppUrl() {
  // Prioritas dari Render env biar gak perlu edit config.html terus
  if (process.env.RENDER_EXTERNAL_URL) {
    return process.env.RENDER_EXTERNAL_URL.replace(/\/+$/, '');
  }
  const configHtmlPath = path.join(__dirname, 'config.html');
  if (fs.existsSync(configHtmlPath)) {
    const html = fs.readFileSync(configHtmlPath, 'utf8');
    const metaMatch = html.match(/<meta[^>]*name=["']mini-app-url["'][^>]*content=["']([^"']+)["'][^>]*>/i);
    if (metaMatch && metaMatch[1].trim()) return metaMatch[1].trim().replace(/\/+$/, '');
  }
  return 'https://anon-chat-bot-1-qjpy.onrender.com';
}

const BOT_TOKEN = loadBotToken();
const MINI_APP_URL = loadMiniAppUrl();
const bot = new Telegraf(BOT_TOKEN);
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.use(express.static(path.join(__dirname, 'public')));

// FIX: Serve config.html biar mini-app-url kebaca
app.get('/', (req, res) => {
  const configPath = path.join(__dirname, 'config.html');
  if (fs.existsSync(configPath)) {
    res.sendFile(configPath);
  } else {
    res.send('Bot is running! Config.html not found');
  }
});
app.get('/config.html', (req, res) => {
  res.sendFile(path.join(__dirname, 'config.html'));
});

let users = new Map();
let waitingQueue = [];

const BACK_BUTTON = '⬅️ Kembali';
const LANGUAGES = ['🇮🇩 Indonesia','🇲🇾 Malaysia','🇬🇧 Inggris'];
const INTEREST_CATEGORIES = ['❤️ Cinta','🤝 Hubungan','🔥 Intim','💬 Curhat','☕ Santai','🎵 Musik & Film','🎮 Game','🌍 Jalan-jalan'];
const COUNTRY_FLAGS = {'Indonesia':'🇮🇩','Malaysia':'🇲🇾','Singapura':'🇸🇬','Thailand':'🇹🇭','Vietnam':'🇻🇳','Filipina':'🇵🇭','Brunei':'🇧🇳','Kamboja':'🇰🇭','Laos':'🇱🇦','Myanmar':'🇲🇲','Timor Leste':'🇹🇱'};

const ID_PROVINCES = Object.keys(ID_REGIONS);
const ASEAN_OTHER_CITIES = {'Malaysia':['Kuala Lumpur','George Town'],'Singapura':['Central Region'],'Thailand':['Bangkok'],'Vietnam':['Ho Chi Minh City'],'Filipina':['Manila'],'Brunei':['Bandar Seri Begawan'],'Kamboja':['Phnom Penh'],'Laos':['Vientiane'],'Myanmar':['Yangon'],'Timor Leste':['Dili']};
const ASEAN_COUNTRIES = ['Indonesia', ...Object.keys(ASEAN_OTHER_CITIES)];

function formatCountryLabel(c){return `${COUNTRY_FLAGS[c]||'🌏'} ${c}`;}
function parseCountryInput(input){const cleaned=(input||'').trim();if(ASEAN_COUNTRIES.includes(cleaned))return cleaned;return ASEAN_COUNTRIES.find((c)=>formatCountryLabel(c)===cleaned)||null;}
function makeRows(items,cols=2,includeBack=false){const rows=[];for(let i=0;i<items.length;i+=cols){rows.push(items.slice(i,i+cols));}if(includeBack){rows.push([BACK_BUTTON]);}return rows;}
function formatLocation(u){const cd=formatCountryLabel(u.country);if(u.country==='Indonesia'){return [u.district,u.city,u.province,cd].filter(Boolean).join(', ');}return [u.city,cd].filter(Boolean).join(', ');}
function formatProfileSummary(u){return `• Usia: ${u.age}\n• Gender: ${u.gender}\n• Bahasa: ${u.language}\n• Kesukaan: ${u.interest}\n• Lokasi: ${formatLocation(u)}`;}

function promptAge(ctx,user){user.step='AGE';return ctx.reply('Masukkan **usia Anda** (18 - 60 tahun):',{parse_mode:'Markdown',...Markup.removeKeyboard()});}
function promptGender(ctx,user){user.step='GENDER';return ctx.reply('Pilih **jenis kelamin**:',{parse_mode:'Markdown',...Markup.keyboard([['Laki-laki','Perempuan'],[BACK_BUTTON]]).oneTime().resize()});}
function promptCountry(ctx,user){user.step='COUNTRY';const flagged=ASEAN_COUNTRIES.map(formatCountryLabel);return ctx.reply('Pilih **negara asal**:',{parse_mode:'Markdown',...Markup.keyboard(makeRows(flagged,2,true)).oneTime().resize()});}
function promptProvince(ctx,user){user.step='ID_PROVINCE';return ctx.reply(`Pilih **provinsi** di 🇮🇩 Indonesia:`,{parse_mode:'Markdown',...Markup.keyboard(makeRows(ID_PROVINCES,2,true)).oneTime().resize()});}
function promptIdCity(ctx,user){user.step='ID_CITY';const cities=Object.keys(ID_REGIONS[user.province]||{});return ctx.reply(`Pilih **kota/kabupaten** di **${user.province}**:`,{parse_mode:'Markdown',...Markup.keyboard(makeRows(cities,2,true)).oneTime().resize()});}
function promptIdDistrict(ctx,user){user.step='ID_DISTRICT';const districts=(ID_REGIONS[user.province]&&ID_REGIONS[user.province][user.city])||[];return ctx.reply(`Pilih **kecamatan** di **${user.city}**:`,{parse_mode:'Markdown',...Markup.keyboard(makeRows(districts,2,true)).oneTime().resize()});}
function promptOtherCity(ctx,user){user.step='CITY';const cities=ASEAN_OTHER_CITIES[user.country]||[];return ctx.reply(`Pilih **kota** di **${formatCountryLabel(user.country)}**:`,{parse_mode:'Markdown',...Markup.keyboard(makeRows(cities,2,true)).oneTime().resize()});}
function promptInterest(ctx,user){user.step='INTEREST';return ctx.reply('Pilih **kategori kesukaan**:',{parse_mode:'Markdown',...Markup.keyboard(makeRows(INTEREST_CATEGORIES,2,true)).oneTime().resize()});}
function promptLanguage(ctx,user){user.step='LANGUAGE';return ctx.reply('Pilih **bahasa**:',{parse_mode:'Markdown',...Markup.keyboard(makeRows(LANGUAGES,2,true)).oneTime().resize()});}

const mainMenu = Markup.keyboard([['🔍 Cari Pasangan','⏭️ Cari Pasangan Baru'],['⚙️ Ubah Profil','📞 Telepon Suara (Mini App)'],['❌ Hentikan Obrolan']]).resize();

function stopCurrentChat(userId){waitingQueue=waitingQueue.filter((id)=>id!==userId);const user=users.get(userId);if(user&&user.partnerId){const partnerId=user.partnerId;const partner=users.get(partnerId);user.partnerId=null;user.roomId=null;if(partner){partner.partnerId=null;partner.roomId=null;bot.telegram.sendMessage(partnerId,'⚠️ Pasangan Anda telah mengakhiri obrolan.',mainMenu);}return true;}return false;}
function findMatch(ctx,userId){const user=users.get(userId);if(!user||user.step!=='READY'){return ctx.reply('Lengkapi profil dulu /start');}if(waitingQueue.includes(userId)){return ctx.reply('⏳ Sedang mencari...',mainMenu);}if(waitingQueue.length>0){const partnerId=waitingQueue.shift();const partner=users.get(partnerId);const roomId=`room_${userId}_${partnerId}`;user.partnerId=partnerId;user.roomId=roomId;partner.partnerId=userId;partner.roomId=roomId;ctx.reply(`✅ **Pasangan ditemukan!**\n${formatProfileSummary(partner)}`,{parse_mode:'Markdown',...mainMenu});bot.telegram.sendMessage(partnerId,`✅ **Pasangan ditemukan!**\n${formatProfileSummary(user)}`,{parse_mode:'Markdown',...mainMenu});}else{waitingQueue.push(userId);ctx.reply('⏳ Mencari pasangan...',mainMenu);}}

bot.start((ctx)=>{const userId=ctx.from.id;const existing=users.get(userId);if(existing&&existing.step==='READY'){return ctx.reply(`Selamat datang kembali!\n\n${formatProfileSummary(existing)}`,{parse_mode:'Markdown',...mainMenu});}users.set(userId,{step:'AGE'});ctx.reply('Selamat datang di **Anonymous Chat ASEAN**!\n\nMasukkan **usia Anda** (18 - 60 tahun):',{parse_mode:'Markdown',...Markup.removeKeyboard()});});
bot.hears('⚙️ Ubah Profil',(ctx)=>{const userId=ctx.from.id;if(users.get(userId)?.partnerId){return ctx.reply('Hentikan obrolan dulu.',mainMenu);}users.set(userId,{step:'AGE'});ctx.reply('Masukkan usia (18-60):',{parse_mode:'Markdown',...Markup.removeKeyboard()});});
bot.hears('🔍 Cari Pasangan',(ctx)=>{if(users.get(ctx.from.id)?.partnerId){return ctx.reply('Anda sedang dalam obrolan.',mainMenu);}findMatch(ctx,ctx.from.id);});
bot.hears('⏭️ Cari Pasangan Baru',(ctx)=>{stopCurrentChat(ctx.from.id);findMatch(ctx,ctx.from.id);});
bot.hears('❌ Hentikan Obrolan',(ctx)=>{const had=stopCurrentChat(ctx.from.id);ctx.reply(had?'🛑 Obrolan dihentikan.':'Anda tidak dalam obrolan.',mainMenu);});
bot.hears('📞 Telepon Suara (Mini App)',(ctx)=>{
  const user=users.get(ctx.from.id);
  if(!user?.partnerId){return ctx.reply('Harus terhubung dulu.',mainMenu);}
  const url=`${MINI_APP_URL}/voicecall.html?room=${user.roomId}&user=${ctx.from.id}`;
  console.log("VOICE URL:", url);
  const btn=Markup.inlineKeyboard([[Markup.button.webApp('📞 Mulai Telepon',url)]]);
  ctx.reply('Klik tombol untuk telepon:',btn);
  bot.telegram.sendMessage(user.partnerId,'📞 Pasangan mengajak Telepon Suara!',btn);
});

bot.on('message', async (ctx)=>{
  const userId=ctx.from.id;const user=users.get(userId);const text=(ctx.message.text||'').trim();if(!user)return ctx.reply('Ketik /start');
  if(text === BACK_BUTTON) {
    if(user.step === 'GENDER') return promptAge(ctx,user);
    if(user.step === 'COUNTRY') return promptGender(ctx,user);
    if(user.step === 'ID_PROVINCE' || user.step === 'CITY') return promptCountry(ctx,user);
    if(user.step === 'ID_CITY') return promptProvince(ctx,user);
    if(user.step === 'ID_DISTRICT') return promptIdCity(ctx,user);
    if(user.step === 'INTEREST') {
        if(user.country === 'Indonesia' && user.district) return promptIdDistrict(ctx,user);
        return promptCountry(ctx,user);
    }
    if(user.step === 'LANGUAGE') return promptInterest(ctx,user);
  }
  if(user.step==='AGE'){const age=parseInt(text,10);if(isNaN(age)||age<18||age>60){return ctx.reply('⚠️ Usia 18-60');}user.age=age;return promptGender(ctx,user);}
  if(user.step==='GENDER'){if(text!=='Laki-laki'&&text!=='Perempuan'){return ctx.reply('Pilih tombol');}user.gender=text;return promptCountry(ctx,user);}
  if(user.step==='COUNTRY'){const sel=parseCountryInput(text);if(!sel){return ctx.reply('Pilih negara di tombol');}user.country=sel;if(sel==='Indonesia'){return promptProvince(ctx,user);}return promptOtherCity(ctx,user);}
  if(user.step==='ID_PROVINCE'){if(!ID_PROVINCES.includes(text)){return ctx.reply('Pilih provinsi di tombol');}user.province=text;return promptIdCity(ctx,user);}
  if(user.step==='ID_CITY'){user.city=text;return promptIdDistrict(ctx,user);}
  if(user.step==='ID_DISTRICT'){user.district=text;return promptInterest(ctx,user);}
  if(user.step==='CITY'){user.city=text;user.province=null;user.district=null;return promptInterest(ctx,user);}
  if(user.step==='INTEREST'){if(!INTEREST_CATEGORIES.includes(text)) return ctx.reply('Pilih kategori di tombol'); user.interest=text;return promptLanguage(ctx,user);}
  if(user.step==='LANGUAGE'){if(!LANGUAGES.includes(text)) return ctx.reply('Pilih bahasa di tombol'); user.language=text;user.step='READY';await saveUsers(users);return ctx.reply(`🎉 **Profil Tersimpan!**\n${formatProfileSummary(user)}`,{parse_mode:'Markdown',...mainMenu});}
  if(user.step==='READY'&&user.partnerId){try{await ctx.copyMessage(user.partnerId);}catch(e){ctx.reply('Gagal kirim media, coba text dulu');}}else{ctx.reply('Tekan 🔍 Cari Pasangan',mainMenu);}
});

io.on('connection',(socket)=>{
  socket.on('join-room',(roomId)=>{
    socket.join(roomId);
    socket.to(roomId).emit('user-connected');
    socket.on('offer',(d)=>socket.to(roomId).emit('offer',d));
    socket.on('answer',(d)=>socket.to(roomId).emit('answer',d));
    socket.on('ice-candidate',(d)=>socket.to(roomId).emit('ice-candidate',d));
    socket.on('disconnect',()=>{
      socket.to(roomId).emit('user-disconnected');
    });
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, async () => {
  users = await loadUsers();
  console.log(`[CONFIG] MINI_APP_URL = ${MINI_APP_URL}`);
  console.log(`Server jalan di port ${PORT} dengan ${ID_PROVINCES.length} provinsi`);
  bot.launch();
  console.log('Bot aktif!');
});
