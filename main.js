const {
  app,
  BrowserWindow,
  Menu,
  ipcMain,
  screen,
  powerSaveBlocker
} = require('electron');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const debugLogPath = process.env.DESKTOP_THUNDER_DEBUG_LOG || '';
function debugLog(message) {
  if (!debugLogPath) {
    return;
  }
  try {
    fs.appendFileSync(debugLogPath, `${new Date().toISOString()} ${message}\n`);
  } catch {}
}

if (process.platform !== 'win32') {
  process.stderr.write('Desktop Thunder currently supports Windows only.\n');
  app.quit();
}

app.setAppUserModelId('com.desktopthunder.game');

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

let mainWindow = null;
let bridgeProcess = null;
let bridgeBuffer = '';
let bridgeData = null;
let bridgeDataPromise = null;
let desktopDataPromise = null;
let iconsHidden = false;
let isQuitting = false;
let displayBlockerId = null;
const testCapture = process.env.DESKTOP_THUNDER_TEST === '1';

function bridgeExecutablePath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'app.asar.unpacked', 'native', 'DesktopIconBridge.exe');
  }

  return path.join(__dirname, 'native', 'DesktopIconBridge.exe');
}

function iconExtractorExecutablePath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'app.asar.unpacked', 'native', 'IconExtractor.exe');
  }

  return path.join(__dirname, 'native', 'IconExtractor.exe');
}

function startDesktopBridge() {
  if (bridgeData) {
    return Promise.resolve(bridgeData);
  }

  if (bridgeDataPromise) {
    return bridgeDataPromise;
  }

  bridgeDataPromise = new Promise((resolve, reject) => {
    const executable = bridgeExecutablePath();
    const icons = [];
    let settled = false;

    if (!fs.existsSync(executable)) {
      reject(new Error(`Desktop icon bridge not found: ${executable}`));
      return;
    }

    bridgeProcess = spawn(executable, [], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe']
    });

    const finish = (error, value) => {
      if (settled) {
        return;
      }

      settled = true;
      if (error) {
        reject(error);
      } else {
        bridgeData = value;
        resolve(value);
      }
    };

    const timeout = setTimeout(() => {
      finish(new Error('Desktop icon bridge timed out.'));
    }, 7000);

    bridgeProcess.stdout.setEncoding('utf8');
    bridgeProcess.stderr.setEncoding('utf8');

    bridgeProcess.stdout.on('data', (chunk) => {
      bridgeBuffer += chunk;
      const lines = bridgeBuffer.split(/\r?\n/);
      bridgeBuffer = lines.pop() || '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) {
          continue;
        }

        if (line.startsWith('READY ')) {
          icons.length = 0;
          continue;
        }

        if (line.startsWith('ICON ')) {
          const parts = line.split(' ');
          if (parts.length < 5) {
            continue;
          }

          const index = Number(parts[1]);
          const x = Number(parts[2]);
          const y = Number(parts[3]);
          let label = '';

          try {
            label = Buffer.from(parts[4], 'base64').toString('utf8');
          } catch {
            label = '';
          }

          icons.push({ index, x, y, label });
          continue;
        }

        if (line === 'END') {
          clearTimeout(timeout);
          finish(null, { icons });
          continue;
        }

        if (line.startsWith('ERR ')) {
          clearTimeout(timeout);
          finish(new Error(line));
        }
      }
    });

    bridgeProcess.stderr.on('data', (chunk) => {
      process.stderr.write(`[desktop-bridge] ${chunk}`);
    });

    bridgeProcess.on('error', (error) => {
      clearTimeout(timeout);
      finish(error);
    });

    bridgeProcess.on('exit', (code) => {
      clearTimeout(timeout);
      iconsHidden = false;
      bridgeProcess = null;
      if (!settled) {
        finish(new Error(`Desktop icon bridge exited with code ${code}.`));
      }
    });
  });

  return bridgeDataPromise;
}

function sendBridgeCommand(command) {
  if (!bridgeProcess || !bridgeProcess.stdin.writable) {
    return false;
  }

  bridgeProcess.stdin.write(`${command}\n`);
  return true;
}

function coverWindowToDisplay() {
  if (!mainWindow || mainWindow.isDestroyed() || !bridgeProcess) {
    return;
  }

  const display = screen.getPrimaryDisplay();
  const handleBuffer = mainWindow.getNativeWindowHandle();
  const handle = handleBuffer.length >= 8
    ? handleBuffer.readBigUInt64LE(0).toString()
    : String(handleBuffer.readUInt32LE(0));
  const scale = display.scaleFactor || 1;
  const x = Math.round(display.bounds.x * scale);
  const y = Math.round(display.bounds.y * scale);
  const width = Math.round(display.bounds.width * scale);
  const height = Math.round(display.bounds.height * scale);

  sendBridgeCommand(`WINDOW ${handle} ${x} ${y} ${width} ${height}`);
}

function setDesktopIconsVisible(visible) {
  if (!bridgeProcess) {
    iconsHidden = false;
    return;
  }

  sendBridgeCommand(visible ? 'SHOW' : 'HIDE');
  iconsHidden = !visible;
}

function collectDesktopFiles() {
  const directories = [
    app.getPath('desktop'),
    path.join(process.env.SystemDrive || 'C:', 'Users', 'Public', 'Desktop')
  ];

  const seen = new Set();
  const files = [];

  for (const directory of directories) {
    if (!directory || !fs.existsSync(directory)) {
      continue;
    }

    let entries = [];
    try {
      entries = fs.readdirSync(directory, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      const name = entry.name;
      if (name.startsWith('.') || name.toLowerCase() === 'desktop.ini') {
        continue;
      }

      const fullPath = path.join(directory, name);
      const key = fullPath.toLowerCase();
      if (seen.has(key)) {
        continue;
      }

      seen.add(key);
      files.push({
        name,
        fullPath,
        isDirectory: entry.isDirectory(),
        extension: path.extname(name).toLowerCase()
      });
    }
  }

  return files;
}

function normalizeDesktopName(value) {
  return value
    .toLowerCase()
    .replace(/\s+-\s+快捷方式$/i, '')
    .replace(/\.(lnk|url)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function mapWithConcurrency(items, limit, mapper) {
  const results = new Array(items.length);
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await mapper(items[index], index);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

function accentForName(name) {
  const accents = ['#4ee1ff', '#7bf7c4', '#ffcc66', '#ff6ea9', '#8f9dff'];
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) >>> 0;
  }
  return accents[hash % accents.length];
}

function hpForFile(file) {
  if (!file) {
    return 34;
  }

  if (file.isDirectory) {
    return 40;
  }

  if (file.extension === '.exe' || file.extension === '.lnk') {
    return 28;
  }

  return 22;
}

function extractDesktopIconImages(iconRecords) {
  const executable = iconExtractorExecutablePath();
  const candidates = iconRecords
    .map((record) => ({
      index: record.index,
      iconPath: record.file?.fullPath
    }))
    .filter((record) => Boolean(record.iconPath));

  return new Promise((resolve, reject) => {
    if (!candidates.length || !fs.existsSync(executable)) {
      resolve(new Map());
      return;
    }

    const images = new Map();
    const extractor = spawn(executable, [], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    let buffer = '';
    let remaining = candidates.length;
    let settled = false;

    const finish = (error) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);
      if (error) {
        reject(error);
      } else {
        resolve(images);
      }
    };

    const timeout = setTimeout(() => {
      finish(new Error('Desktop icon extraction timed out.'));
    }, 12000);

    extractor.stdout.setEncoding('utf8');
    extractor.stderr.setEncoding('utf8');
    extractor.stdout.on('data', (chunk) => {
      buffer += chunk;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line === 'READY') {
          continue;
        }
        if (line.startsWith('IMAGE ') || line.startsWith('NULL ')) {
          const parts = line.split(' ');
          const index = Number(parts[1]);
          if (line.startsWith('IMAGE ') && parts[2]) {
            images.set(index, `data:image/png;base64,${parts[2]}`);
          }
          remaining -= 1;
          if (remaining <= 0) {
            extractor.stdin.write('QUIT\n');
            finish(null);
          }
        }
      }
    });
    extractor.stderr.on('data', (chunk) => {
      process.stderr.write(`[icon-extractor] ${chunk}`);
    });
    extractor.on('error', (error) => finish(error));
    extractor.on('exit', (code) => {
      if (!settled && remaining > 0) {
        finish(new Error(`Icon extractor exited with code ${code}.`));
      }
    });

    for (const candidate of candidates) {
      extractor.stdin.write(
        `ICON ${candidate.index} ${Buffer.from(candidate.iconPath, 'utf8').toString('base64')}\n`
      );
    }
  });
}

async function loadDesktopGameData() {
  debugLog('loadDesktopGameData:start');
  const display = screen.getPrimaryDisplay();
  const scale = display.scaleFactor || 1;
  const files = collectDesktopFiles();
  const fileByName = new Map();

  for (const file of files) {
    fileByName.set(normalizeDesktopName(file.name), file);
    fileByName.set(normalizeDesktopName(path.parse(file.name).name), file);
    fileByName.set(path.parse(file.name).name.toLowerCase(), file);
  }

  let sourceIcons = [];
  try {
    const data = await startDesktopBridge();
    sourceIcons = data.icons;
  } catch (error) {
    process.stderr.write(`[desktop-bridge] ${error.message}\n`);
  }

  if (!sourceIcons.length) {
    sourceIcons = files.map((file, index) => ({
      index,
      x: 42 + (index % 8) * 98,
      y: 32 + Math.floor(index / 8) * 96,
      label: path.parse(file.name).name
    }));
  }

  const iconRecords = sourceIcons.map((source) => {
    const normalized = normalizeDesktopName(source.label);
    const file = fileByName.get(normalized)
      || fileByName.get(normalized.replace(/\s+-\s+快捷方式$/i, ''))
      || null;

    return {
      ...source,
      file,
      normalized
    };
  });

  let extractedImages = new Map();
  try {
    debugLog('icon-extractor:start');
    extractedImages = await extractDesktopIconImages(iconRecords);
    debugLog(`icon-extractor:done:${extractedImages.size}`);
  } catch (error) {
    process.stderr.write(`[icon-extractor] ${error.message}\n`);
  }

  const imageRecords = iconRecords.map((record) => ({
    ...record,
    image: extractedImages.get(record.index) || null
  }));

  const icons = imageRecords.map((record) => ({
    id: record.index,
    label: record.label || record.file?.name || `桌面项目 ${record.index + 1}`,
    image: record.image,
    type: record.file?.isDirectory ? 'folder' : (record.file?.extension || 'system'),
    hp: hpForFile(record.file),
    accent: accentForName(record.label || String(record.index)),
    origin: {
      x: Math.round(record.x / scale),
      y: Math.round(record.y / scale)
    }
  }));

  return {
    icons,
    display: {
      width: display.bounds.width,
      height: display.bounds.height,
      scaleFactor: scale
    },
    source: 'windows-desktop'
  };
}

function getDesktopGameData() {
  if (!desktopDataPromise) {
    desktopDataPromise = loadDesktopGameData();
  }

  return desktopDataPromise;
}

function createWindow() {
  const display = screen.getPrimaryDisplay();

  mainWindow = new BrowserWindow({
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: true,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    show: false,
    focusable: true,
    roundedCorners: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  Menu.setApplicationMenu(null);
  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  mainWindow.setMenuBarVisibility(false);
  mainWindow.setIgnoreMouseEvents(false);

  mainWindow.once('ready-to-show', () => {
    focusMainWindow();
    startDesktopBridge()
      .then(() => {
        setTimeout(coverWindowToDisplay, 80);
      })
      .catch(() => {});
  });

  mainWindow.on('blur', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:blur');
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.on('did-finish-load', () => {
    focusMainWindow();
  });

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' && input.type !== 'keyUp' && input.type !== 'char') {
      return;
    }

    if (input.alt && input.key === 'F4') {
      return;
    }

    event.preventDefault();
    mainWindow.webContents.send('keyboard:input', {
      type: input.type,
      key: input.key,
      code: input.code,
      control: input.control,
      alt: input.alt,
      shift: input.shift,
      meta: input.meta,
      repeat: input.isAutoRepeat
    });
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  if (testCapture) {
    mainWindow.webContents.once('did-finish-load', () => {
      runCaptureTest();
    });
  }
}

function focusMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }

  mainWindow.show();
  mainWindow.moveTop();
  mainWindow.focus();
  mainWindow.webContents.focus();
}

async function runCaptureTest() {
  const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

  try {
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const ready = await mainWindow.webContents.executeJavaScript(
        "Boolean(window.__desktopThunder) && !document.getElementById('startButton').disabled"
      );
      if (ready) {
        break;
      }
      await wait(250);
    }

    const workDirectory = app.isPackaged
      ? path.join(app.getPath('temp'), 'desktop-thunder-test')
      : path.join(__dirname, 'work');
    fs.mkdirSync(workDirectory, { recursive: true });

    const lobbyImage = await mainWindow.webContents.capturePage();
    fs.writeFileSync(path.join(workDirectory, 'electron-lobby.png'), lobbyImage.toPNG());

    await mainWindow.webContents.executeJavaScript('window.__desktopThunder.startGame()');
    await wait(2600);

    const metrics = await mainWindow.webContents.executeJavaScript(`(() => {
      const snapshot = window.__desktopThunder.getState();
      const canvas = document.getElementById('gameCanvas');
      const context = canvas.getContext('2d');
      const scale = canvas.width / window.innerWidth;
      let opaqueEnemyCenters = 0;
      for (const enemy of snapshot.game.enemies) {
        const x = Math.max(0, Math.min(canvas.width - 1, Math.round(enemy.x * scale)));
        const y = Math.max(0, Math.min(canvas.height - 1, Math.round(enemy.y * scale)));
        if (context.getImageData(x, y, 1, 1).data[3] > 20) {
          opaqueEnemyCenters += 1;
        }
      }
      return {
        mode: snapshot.mode,
        enemyCount: snapshot.game.enemies.length,
        enemiesWithImages: snapshot.game.enemies.filter((enemy) => Boolean(enemy.image)).length,
        distinctIconImages: new Set(
          snapshot.game.enemies.map((enemy) => enemy.image).filter(Boolean)
        ).size,
        opaqueEnemyCenters,
        enemySizes: [...new Set(snapshot.game.enemies.map((enemy) => enemy.size))],
        enemyHp: [...new Set(snapshot.game.enemies.map((enemy) => enemy.maxHp))],
        attackTypes: [...new Set(snapshot.game.enemies.map((enemy) => enemy.attackType))],
        formationName: snapshot.game.formationName,
        uniqueFormationX: new Set(snapshot.game.enemies.map((enemy) => Math.round(enemy.baseX))).size,
        uniqueFormationY: new Set(snapshot.game.enemies.map((enemy) => Math.round(enemy.baseY))).size,
        playerMaxHp: snapshot.player.maxHp,
        viewport: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio },
        bullets: snapshot.game.bullets.length,
        enemyBullets: snapshot.game.enemyBullets.length,
        score: snapshot.game.score,
        playerHp: snapshot.player.hp
      };
    })()`);
    const primaryDisplay = screen.getPrimaryDisplay();
    metrics.display = {
      bounds: primaryDisplay.bounds,
      workArea: primaryDisplay.workArea,
      scaleFactor: primaryDisplay.scaleFactor
    };
    metrics.windowBounds = mainWindow.getBounds();

    const gameImage = await mainWindow.webContents.capturePage();
    fs.writeFileSync(path.join(workDirectory, 'electron-active.png'), gameImage.toPNG());
    fs.writeFileSync(path.join(workDirectory, 'metrics.json'), JSON.stringify(metrics, null, 2));
    process.stdout.write(`[capture-test] ${JSON.stringify(metrics)}\n`);
  } catch (error) {
    process.stderr.write(`[capture-test] ${error.stack || error.message}\n`);
  } finally {
    closeApplication();
  }
}

ipcMain.handle('desktop:get-data', async () => {
  return getDesktopGameData();
});

ipcMain.handle('desktop:set-icons-visible', async (_event, visible) => {
  setDesktopIconsVisible(Boolean(visible));
  return true;
});

ipcMain.handle('game:set-active', async (_event, active) => {
  if (active && displayBlockerId === null) {
    displayBlockerId = powerSaveBlocker.start('prevent-display-sleep');
  } else if (!active && displayBlockerId !== null) {
    powerSaveBlocker.stop(displayBlockerId);
    displayBlockerId = null;
  }

  return true;
});

ipcMain.handle('app:quit', async () => {
  closeApplication();
  return true;
});

ipcMain.handle('app:focus', async () => {
  focusMainWindow();
  return true;
});

function closeApplication() {
  if (isQuitting) {
    return;
  }

  setDesktopIconsVisible(true);
  isQuitting = true;

  setTimeout(() => {
    if (bridgeProcess) {
      sendBridgeCommand('QUIT');
    }
    setTimeout(() => app.exit(0), 100);
  }, 140);
}

app.on('second-instance', () => {
  focusMainWindow();
});

app.on('before-quit', (event) => {
  if (!isQuitting) {
    event.preventDefault();
    closeApplication();
  }
});

app.on('window-all-closed', () => {
  closeApplication();
});

app.on('will-quit', () => {
  if (displayBlockerId !== null) {
    powerSaveBlocker.stop(displayBlockerId);
  }
  setDesktopIconsVisible(true);
});

app.whenReady().then(() => {
  debugLog('app:ready');
  getDesktopGameData().catch((error) => {
    process.stderr.write(`[desktop-data] ${error.stack || error.message}\n`);
  });
  createWindow();
  debugLog('window:created');
});
