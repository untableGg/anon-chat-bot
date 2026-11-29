const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { google } = require('googleapis');

const CREDENTIALS_PATH = path.join(__dirname, 'credentials.json');
const FOLDER_ID_PATH = path.join(__dirname, 'gdrive_folder.txt');
const DB_FILENAME = 'users_db.json';

function getDriveClient() {
  if (!fs.existsSync(CREDENTIALS_PATH)) {
    throw new Error('File credentials.json tidak ditemukan di folder proyek.');
  }
  if (!fs.existsSync(FOLDER_ID_PATH)) {
    throw new Error('File gdrive_folder.txt tidak ditemukan di folder proyek.');
  }
  const folderId = fs.readFileSync(FOLDER_ID_PATH, 'utf8').trim();
  if (!folderId || folderId === 'ISI_FOLDER_ID_GOOGLE_DRIVE_ANDA') {
    throw new Error('Folder ID Google Drive belum diisi di gdrive_folder.txt.');
  }

  const creds = JSON.parse(fs.readFileSync(CREDENTIALS_PATH, 'utf8'));
  const clientEmail = creds.client_email;
  const privateKey = creds.private_key;

  if (!clientEmail || !privateKey) {
    throw new Error('credentials.json tidak memiliki client_email atau private_key yang valid.');
  }

  const auth = new google.auth.JWT({
    email: clientEmail,
    key: privateKey,
    scopes: ['https://www.googleapis.com/auth/drive']
  });

  return {
    drive: google.drive({ version: 'v3', auth }),
    folderId
  };
}

let cachedDriveFileId = null;

async function findOrCreateDbFile(drive, folderId) {
  if (cachedDriveFileId) return cachedDriveFileId;

  const res = await drive.files.list({
    q: `'${folderId}' in parents and name = '${DB_FILENAME}' and trashed = false`,
    fields: 'files(id, name)',
    spaces: 'drive'
  });

  if (res.data.files && res.data.files.length > 0) {
    cachedDriveFileId = res.data.files[0].id;
    return cachedDriveFileId;
  }

  try {
    const created = await drive.files.create({
      requestBody: {
        name: DB_FILENAME,
        parents: [folderId],
        mimeType: 'application/json'
      },
      media: {
        mimeType: 'application/json',
        body: Readable.from(['{}'])
      },
      fields: 'id'
    });
    cachedDriveFileId = created.data.id;
    return cachedDriveFileId;
  } catch (err) {
    throw new Error(
      `File ${DB_FILENAME} belum ada di folder dan service account tidak bisa membuat file baru (${err.message}). Buat/unggah file ${DB_FILENAME} berisi {} ke folder Drive secara manual terlebih dahulu.`
    );
  }
}

async function loadUsers() {
  const map = new Map();
  try {
    const { drive, folderId } = getDriveClient();
    const fileId = await findOrCreateDbFile(drive, folderId);

    const res = await drive.files.get(
      { fileId, alt: 'media' },
      { responseType: 'text' }
    );

    const raw = typeof res.data === 'string' ? JSON.parse(res.data || '{}') : (res.data || {});
    for (const [idStr, profile] of Object.entries(raw)) {
      map.set(Number(idStr), {
        ...profile,
        partnerId: null,
        roomId: null
      });
    }
    console.log(`✅ Berhasil memuat ${map.size} profil dari Google Drive.`);
  } catch (err) {
    console.error('⚠️ Gagal memuat profil dari Google Drive:', err.message);
  }
  return map;
}

let saveQueue = Promise.resolve();

function saveUsers(userMap) {
  const obj = {};
  for (const [userId, profile] of userMap.entries()) {
    if (profile && profile.step === 'READY') {
      obj[String(userId)] = {
        step: 'READY',
        age: profile.age,
        gender: profile.gender,
        country: profile.country,
        province: profile.province || null,
        city: profile.city || null,
        district: profile.district || null,
        interest: profile.interest,
        language: profile.language
      };
    }
  }

  const payload = JSON.stringify(obj, null, 2);

  saveQueue = saveQueue.then(async () => {
    try {
      const { drive, folderId } = getDriveClient();
      const fileId = await findOrCreateDbFile(drive, folderId);

      await drive.files.update({
        fileId,
        media: {
          mimeType: 'application/json',
          body: Readable.from([payload])
        }
      });
      console.log('☁️ Profil berhasil disinkronkan ke Google Drive.');
    } catch (err) {
      console.error('⚠️ Gagal menyimpan profil ke Google Drive:', err.message);
    }
  });

  return saveQueue;
}

module.exports = { loadUsers, saveUsers };
