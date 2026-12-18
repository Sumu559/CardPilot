const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const https = require('https');
const { execFile } = require('child_process');
const sevenZip = require('7zip-bin');

const DEFAULT_PATHS = {
  json: 'PRIVATE/M4ROOT/GENERAL/LUT',
  wav: 'PRIVATE/M4ROOT/GENERAL/SOUNDS',
  cubeSD: 'PRIVATE/Sony/PRO/LUT',
  cubeCFA: 'Sony/PRO/LUT',
};

let mainWindow = null;
let config = { kinds: {}, paths: { ...DEFAULT_PATHS }, policy: 'overwrite' };

function configPath() {
  return path.join(app.getPath('userData'), 'config.json');
}

function loadConfig() {
  try {
    const saved = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
    config = {
      kinds: saved.kinds || {},
      paths: { ...DEFAULT_PATHS, ...(saved.paths || {}) },
      policy: saved.policy || 'overwrite',
    };
  } catch (_) { /* 使用默认配置 */ }
}

function saveConfig() {
  try { fs.writeFileSync(configPath(), JSON.stringify(config, null, 2), 'utf8'); } catch (_) {}
}

function sendLog(text, level = 'info') {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('log', { text, level });
  }
}

function sendDone() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('done');
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 920,
    height: 780,
    minWidth: 820,
    minHeight: 640,
    title: 'CardPilot',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
}

app.whenReady().then(() => {
  loadConfig();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'win32') app.quit();
});

// ---------- 磁盘与卡类型 ----------

function driveKey(drive) {
  return drive.letter + '|' + drive.name;
}

function detectKind(drive) {
  const saved = config.kinds[driveKey(drive)];
  if (saved === 'CFA' || saved === 'SD') return saved;
  try {
    if (fs.existsSync(path.join(drive.root, 'Sony', 'PRO', 'LUT')) ||
        fs.existsSync(path.join(drive.root, '导入'))) return 'CFA';
  } catch (_) {}
  return 'SD';
}

ipcMain.handle('list-drives', () => new Promise((resolve) => {
  execFile(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command',
      'Get-CimInstance Win32_LogicalDisk | ForEach-Object { "$($_.DeviceID)|$($_.DriveType)|$($_.VolumeName)" }'],
    { windowsHide: true, timeout: 15000 },
    (err, stdout) => {
      if (err) {
        sendLog('读取磁盘列表失败：' + err.message, 'error');
        return resolve([]);
      }
      const drives = stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).map((line) => {
        const [letter, typeRaw, label] = line.split('|');
        const type = Number(typeRaw);
        const drive = {
          root: letter + path.sep,
          letter,
          name: label || letter,
          type,
          removable: type === 2,
        };
        drive.kind = detectKind(drive);
        return drive;
      });
      drives.sort((a, b) => (a.removable === b.removable ? 0 : a.removable ? -1 : 1));
      resolve(drives);
    }
  );
}));

ipcMain.handle('set-kind', async (_, args) => {
  config.kinds[args.key] = args.kind;
  saveConfig();
  sendLog(`${args.name} 已标记为 ${args.kind} 卡`);
});

ipcMain.handle('get-settings', async () => ({ paths: config.paths, policy: config.policy }));

ipcMain.handle('set-settings', async (_, settings) => {
  config.paths = { ...DEFAULT_PATHS, ...(settings.paths || {}) };
  config.policy = settings.policy || 'overwrite';
  saveConfig();
});

ipcMain.handle('reset-settings', async () => {
  config.paths = { ...DEFAULT_PATHS };
  config.policy = 'overwrite';
  saveConfig();
  return { paths: config.paths, policy: config.policy };
});

// ---------- 本地文件 ----------

ipcMain.handle('choose-files', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '选择要导入的文件或文件夹',
    properties: ['openFile', 'openDirectory', 'multiSelections'],
  });
  return result.canceled ? [] : result.filePaths;
});

// 统一识别文件类型。Windows 默认会隐藏已知扩展名，用户看到的 lut.json
// 实际可能是 lut.json.txt，因此这里兼容 .ext.扩展名 的双扩展名形式。
function classifyFile(file) {
  const name = path.basename(String(file)).toLowerCase().trim();
  const match = /\.(json|wav|cube)(\.txt)?$/.exec(name);
  return match ? match[1] : null;
}

function isMedia(file) {
  return classifyFile(file) !== null;
}

function collectFiles(inputs) {
  const result = [];
  const skipped = [];
  const walk = (target) => {
    let stat;
    try { stat = fs.statSync(target); } catch (_) { return; }
    if (stat.isDirectory()) {
      let entries = [];
      try { entries = fs.readdirSync(target); } catch (_) { return; }
      for (const entry of entries) {
        if (entry.startsWith('.')) continue;
        walk(path.join(target, entry));
      }
    } else if (isMedia(target)) {
      result.push(target);
    } else {
      skipped.push(target);
    }
  };
  inputs.forEach(walk);
  if (skipped.length) {
    const names = skipped.slice(0, 8).map((f) => `${path.basename(f)}[${path.extname(f) || '无扩展名'}]`).join('、');
    sendLog(`忽略 ${skipped.length} 个非目标文件：${names}${skipped.length > 8 ? '…' : ''}`, 'warning');
  }
  return result;
}

function safeSegments(relative) {
  return String(relative || '').split(/[\\/]+/).filter((s) => s && s !== '.' && s !== '..');
}

async function doImport(files, driveRoot, kind, policy, pathsCfg) {
  let ok = 0, skipped = 0, failed = 0;
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const ext = classifyFile(file);
    if (!ext) {
      failed++;
      sendLog(`✗ 跳过：${path.basename(file)}（无法识别类型，实际扩展名 ${path.extname(file) || '无'}）`, 'warning');
      continue;
    }
    let relative = '';
    if (ext === 'json') relative = pathsCfg.json;
    else if (ext === 'wav') relative = pathsCfg.wav;
    else if (ext === 'cube') relative = kind === 'CFA' ? pathsCfg.cubeCFA : pathsCfg.cubeSD;

    try {
      const dir = path.join(driveRoot, ...safeSegments(relative));
      fs.mkdirSync(dir, { recursive: true });
      let dest = path.join(dir, path.basename(file));
      if (fs.existsSync(dest)) {
        if (policy === 'skip') {
          skipped++;
          sendLog(`跳过（已存在）：${path.basename(file)}`, 'warning');
          continue;
        }
        if (policy === 'rename') {
          const base = path.basename(file, path.extname(file));
          const suffix = path.extname(file);
          let n = 2;
          while (fs.existsSync(dest)) dest = path.join(dir, `${base}_${n++}${suffix}`);
        } else {
          fs.rmSync(dest, { force: true });
        }
      }
      fs.copyFileSync(file, dest);
      ok++;
      sendLog(`✓ ${ext.toUpperCase()}  ${path.basename(file)}  →  ${relative}`, 'success');
    } catch (e) {
      failed++;
      sendLog(`✗ ${path.basename(file)} 导入失败：${e.message}`, 'error');
    }
  }
  sendLog(`导入完成：成功 ${ok}，跳过 ${skipped}，失败 ${failed}`, failed ? 'warning' : 'success');
}

ipcMain.handle('import-files', async (_, args) => {
  const files = collectFiles(args.files || []);
  if (!files.length) {
    sendLog('未找到 .json / .wav / .cube 文件', 'warning');
    sendDone();
    return;
  }
  await doImport(files, args.driveRoot, args.kind, args.policy, args.paths);
  sendDone();
});

// ---------- 网址下载与解压 ----------

function downloadFile(urlString, dir, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('重定向次数过多'));
    let parsed;
    try { parsed = new URL(urlString); } catch (e) { return reject(e); }
    const lib = parsed.protocol === 'https:' ? https : http;
    const req = lib.get(parsed, { headers: { 'User-Agent': 'CardPilot/1.0' } }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        return resolve(downloadFile(new URL(res.headers.location, parsed.href).href, dir, redirects + 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error('HTTP ' + res.statusCode));
      }
      let name = path.basename(parsed.pathname) || 'download';
      const cd = res.headers['content-disposition'];
      if (cd) {
        const m = /filename\*?=(?:UTF-8''|"?)([^";]+)/i.exec(cd);
        if (m) {
          try { name = decodeURIComponent(m[1].replace(/^"|"$/g, '')); } catch (_) {}
        }
      }
      name = name.replace(/[\\/:*?"<>|]/g, '_') || 'download';
      const dest = path.join(dir, name);
      const ws = fs.createWriteStream(dest);
      res.pipe(ws);
      ws.on('finish', () => ws.close(() => resolve({ path: dest, name })));
      ws.on('error', reject);
    });
    req.on('error', reject);
    req.setTimeout(120000, () => req.destroy(new Error('下载超时')));
  });
}

function extractArchive(archive, dest) {
  return new Promise((resolve, reject) => {
    const bin = sevenZip.path7za;
    execFile(
      bin,
      ['x', archive, '-o' + dest, '-y', '-bso0', '-bsp0'],
      { windowsHide: true, timeout: 180000, maxBuffer: 16 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) return reject(new Error('解压失败：' + ((stderr || stdout || '').trim() || err.message)));
        resolve();
      }
    );
  });
}

ipcMain.handle('import-url', async (_, args) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cardpilot-'));
  try {
    sendLog('开始下载：' + args.url);
    const downloaded = await downloadFile(args.url, tmp);
    sendLog('下载完成：' + downloaded.name);

    const lower = downloaded.name.toLowerCase();
    const ext = path.extname(lower).slice(1);
    const archiveExts = ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'tbz', 'txz'];
    const isArchive = archiveExts.includes(ext) || /\.(tar\.gz|tar\.bz2|tar\.xz)$/.test(lower);

    let scanDir;
    if (isArchive) {
      scanDir = path.join(tmp, 'extracted');
      fs.mkdirSync(scanDir, { recursive: true });
      sendLog('解压中：' + downloaded.name);
      await extractArchive(downloaded.path, scanDir);
    } else if (isMedia(downloaded.path)) {
      scanDir = tmp;
    } else {
      throw new Error('不支持的文件类型：' + downloaded.name);
    }

    const files = collectFiles([scanDir]);
    if (!files.length) throw new Error('压缩包内没有找到 .json / .wav / .cube 文件');
    sendLog(`压缩包内找到 ${files.length} 个可导入文件`);
    await doImport(files, args.driveRoot, args.kind, args.policy, args.paths);
  } catch (e) {
    sendLog('网址导入失败：' + e.message, 'error');
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) {}
    sendDone();
  }
});
