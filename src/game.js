(() => {
  'use strict';

  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d', { alpha: true, desynchronized: true });
  const labelContext = document.createElement('canvas').getContext('2d');
  const query = new URLSearchParams(window.location.search);
  const isElectron = Boolean(window.desktopAPI);

  const ui = {
    body: document.body,
    hud: document.getElementById('hud'),
    score: document.getElementById('scoreValue'),
    combo: document.getElementById('comboValue'),
    wave: document.getElementById('waveValue'),
    waveProgress: document.getElementById('waveProgress'),
    inputStatus: document.getElementById('inputStatus'),
    hullValue: document.getElementById('hullValue'),
    hullText: document.getElementById('hullText'),
    soundButton: document.getElementById('soundButton'),
    pauseButton: document.getElementById('pauseButton'),
    quitButton: document.getElementById('quitButton'),
    lobby: document.getElementById('lobbyPanel'),
    desktopStatus: document.getElementById('desktopStatus'),
    iconCount: document.getElementById('iconCountLabel'),
    bestLobby: document.getElementById('bestScoreLobby'),
    formStatus: document.getElementById('formStatus'),
    startButton: document.getElementById('startButton'),
    pausePanel: document.getElementById('pausePanel'),
    resumeButton: document.getElementById('resumeButton'),
    pauseMuteButton: document.getElementById('pauseMuteButton'),
    pauseExitButton: document.getElementById('pauseExitButton'),
    gameOverPanel: document.getElementById('gameOverPanel'),
    finalScore: document.getElementById('finalScore'),
    finalBest: document.getElementById('finalBest'),
    finalWave: document.getElementById('finalWave'),
    restartButton: document.getElementById('restartButton'),
    returnButton: document.getElementById('returnButton'),
    powerToast: document.getElementById('powerToast'),
    bombMeter: document.getElementById('bombMeter'),
    bombFill: document.getElementById('bombFill'),
    bombReady: document.getElementById('bombReady'),
    controlHint: document.getElementById('controlHint'),
    fatalError: document.getElementById('fatalError'),
    fatalErrorText: document.getElementById('fatalErrorText'),
    fatalQuitButton: document.getElementById('fatalQuitButton')
  };

  const viewport = {
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: Math.max(1, Math.min(2, window.devicePixelRatio || 1))
  };

  const keys = new Set();
  const ambient = [];
  let desktopData = null;
  let loading = true;
  let starting = false;
  let mode = 'lobby';
  let lastFrameTime = performance.now();
  let toastTimer = null;
  let hintTimer = null;
  let overSequenceTimer = null;
  let bestScore = Number(localStorage.getItem('desktopThunderBest') || 0);
  let fireSoundTick = 0;

  const game = {
    elapsed: 0,
    score: 0,
    wave: 1,
    waveElapsed: 0,
    waveDuration: 18,
    combo: 0,
    comboTimer: 0,
    bombCharge: 0,
    formationSway: 0,
    formationLift: 0,
    formationPattern: 0,
    formationName: '混沌云团',
    entranceStart: 0,
    diveTimer: 2.2,
    enemyFireTimer: 0.7,
    shake: 0,
    shakeX: 0,
    shakeY: 0,
    showArena: false,
    enemies: [],
    bullets: [],
    playerMissiles: [],
    arcs: [],
    enemyBullets: [],
    powerups: [],
    particles: [],
    shockwaves: [],
    floatingTexts: []
  };

  const player = {
    x: viewport.width / 2,
    y: viewport.height - 96,
    radius: 8,
    speed: 540,
    hp: 100,
    maxHp: 100,
    invulnerable: 0,
    shield: 0,
    rapid: 0,
    spread: 0,
    pierce: 0,
    wing: 0,
    slow: 0,
    laser: 0,
    missiles: 0,
    tesla: 0,
    overdrive: 0,
    laserTick: 0,
    missileCooldown: 0,
    teslaCooldown: 0,
    weaponLevel: 1,
    fireCooldown: 0,
    engineTick: 0,
    triggerHeld: false
  };

  const pointer = {
    x: viewport.width / 2,
    y: viewport.height - 94,
    active: false,
    down: false,
    activity: 0
  };

  const POWERUP_META = {
    rapid: { glyph: '速', color: '#ffd166', shape: 'triangle' },
    spread: { glyph: '散', color: '#49ddf9', shape: 'hex' },
    shield: { glyph: '盾', color: '#78f6c4', shape: 'hex' },
    repair: { glyph: '+', color: '#84f7c7', shape: 'circle' },
    pierce: { glyph: '穿', color: '#c2ff78', shape: 'diamond' },
    wing: { glyph: '翼', color: '#8f9dff', shape: 'triangle' },
    slow: { glyph: '缓', color: '#77b8ff', shape: 'circle' },
    bomb: { glyph: '爆', color: '#ffb45f', shape: 'diamond' },
    laser: { glyph: '光', color: '#6fe8ff', shape: 'diamond' },
    missiles: { glyph: '导', color: '#ff9d5c', shape: 'triangle' },
    tesla: { glyph: '电', color: '#c6b8ff', shape: 'hex' },
    overdrive: { glyph: '超', color: '#ff79b8', shape: 'circle' }
  };

  const ATTACK_MODES = ['aimed', 'fan', 'ring', 'beam', 'homing'];
  const ATTACK_LABELS = {
    aimed: { glyph: '瞄', color: '#ff6e9d' },
    fan: { glyph: '扇', color: '#ffb45f' },
    ring: { glyph: '环', color: '#ff7ac8' },
    beam: { glyph: '光', color: '#75f5ff' },
    homing: { glyph: '追', color: '#ffd166' }
  };

  const FORMATION_KEYS = [
    'chaos', 'plane', 'tank', 'robot', 'car', 'sphere', 'triangle', 'demon'
  ];
  const FORMATION_NAMES = [
    '混沌云团', '战机形态', '坦克形态', '机器人形态',
    '汽车形态', '大圆球形态', '三角形形态', '恶魔头形态'
  ];

  class AudioEngine {
    constructor() {
      this.context = null;
      this.master = null;
      this.compressor = null;
      this.noiseBuffer = null;
      this.muted = localStorage.getItem('desktopThunderMuted') === '1';
    }

    ensure() {
      if (!this.context) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) {
          return;
        }

        this.context = new AudioContextClass();
        this.master = this.context.createGain();
        this.compressor = this.context.createDynamicsCompressor();
        this.compressor.threshold.value = -18;
        this.compressor.knee.value = 18;
        this.compressor.ratio.value = 5;
        this.compressor.attack.value = 0.004;
        this.compressor.release.value = 0.18;
        this.master.gain.value = this.muted ? 0 : 0.72;
        this.master.connect(this.compressor);
        this.compressor.connect(this.context.destination);

        const length = Math.floor(this.context.sampleRate * 0.32);
        this.noiseBuffer = this.context.createBuffer(1, length, this.context.sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let index = 0; index < length; index += 1) {
          data[index] = Math.random() * 2 - 1;
        }
      }

      if (this.context.state === 'suspended') {
        this.context.resume();
      }
    }

    setMuted(muted) {
      this.muted = muted;
      localStorage.setItem('desktopThunderMuted', muted ? '1' : '0');
      if (this.master && this.context) {
        this.master.gain.setTargetAtTime(muted ? 0 : 0.72, this.context.currentTime, 0.025);
      }
      updateMuteButton();
    }

    tone(frequency, duration, options = {}) {
      if (this.muted) {
        return;
      }
      this.ensure();
      if (!this.context || !this.master) {
        return;
      }

      const now = this.context.currentTime;
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.type = options.type || 'sine';
      oscillator.frequency.setValueAtTime(frequency, now);
      if (options.endFrequency) {
        oscillator.frequency.exponentialRampToValueAtTime(options.endFrequency, now + duration);
      }
      gain.gain.setValueAtTime(options.volume || 0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      oscillator.connect(gain);
      gain.connect(this.master);
      oscillator.start(now);
      oscillator.stop(now + duration + 0.02);
    }

    noise(duration = 0.2, volume = 0.18, cutoff = 900) {
      if (this.muted) {
        return;
      }
      this.ensure();
      if (!this.context || !this.master || !this.noiseBuffer) {
        return;
      }

      const now = this.context.currentTime;
      const source = this.context.createBufferSource();
      const filter = this.context.createBiquadFilter();
      const gain = this.context.createGain();
      source.buffer = this.noiseBuffer;
      filter.type = 'lowpass';
      filter.frequency.value = cutoff;
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      source.start(now);
      source.stop(now + duration);
    }

    shoot() {
      fireSoundTick += 1;
      if (fireSoundTick % 4 !== 0) {
        return;
      }
      this.tone(780, 0.055, { type: 'triangle', volume: 0.055, endFrequency: 1120 });
    }

    hit() {
      this.tone(190, 0.045, { type: 'square', volume: 0.05, endFrequency: 120 });
    }

    explode() {
      this.noise(0.23, 0.2, 760);
      this.tone(95, 0.18, { type: 'sawtooth', volume: 0.14, endFrequency: 42 });
    }

    powerup() {
      this.tone(620, 0.12, { type: 'sine', volume: 0.14, endFrequency: 980 });
      setTimeout(() => this.tone(980, 0.14, { type: 'sine', volume: 0.11, endFrequency: 1240 }), 70);
    }

    damage() {
      this.noise(0.18, 0.18, 460);
      this.tone(150, 0.22, { type: 'sawtooth', volume: 0.16, endFrequency: 58 });
    }

    bomb() {
      this.noise(0.55, 0.25, 520);
      this.tone(68, 0.6, { type: 'sine', volume: 0.24, endFrequency: 30 });
    }

    wave() {
      this.tone(440, 0.12, { type: 'triangle', volume: 0.11, endFrequency: 660 });
      setTimeout(() => this.tone(660, 0.16, { type: 'triangle', volume: 0.09, endFrequency: 880 }), 90);
    }

    startup() {
      this.tone(220, 0.18, { type: 'sawtooth', volume: 0.12, endFrequency: 440 });
      setTimeout(() => this.tone(440, 0.2, { type: 'triangle', volume: 0.14, endFrequency: 880 }), 90);
      setTimeout(() => this.tone(880, 0.24, { type: 'sine', volume: 0.12, endFrequency: 1320 }), 190);
    }

    enemyShot() {
      this.tone(260, 0.05, { type: 'square', volume: 0.026, endFrequency: 180 });
    }

    missile() {
      this.noise(0.12, 0.07, 1300);
      this.tone(420, 0.12, { type: 'sawtooth', volume: 0.04, endFrequency: 820 });
    }

    tesla() {
      this.noise(0.09, 0.08, 2400);
      this.tone(920, 0.1, { type: 'square', volume: 0.04, endFrequency: 1800 });
    }
  }

  const audio = new AudioEngine();

  const api = window.desktopAPI || {
    getDesktopData: async () => createMockDesktopData(),
    setDesktopIconsVisible: async () => true,
    setGameActive: async () => true,
    focusWindow: async () => true,
    quit: async () => window.location.reload(),
    onWindowBlur: () => () => {}
  };

  function randomBetween(min, max) {
    return min + Math.random() * (max - min);
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function lerp(start, end, amount) {
    return start + (end - start) * amount;
  }

  function easeOutCubic(value) {
    return 1 - Math.pow(1 - value, 3);
  }

  function easeInOutCubic(value) {
    return value < 0.5
      ? 4 * value * value * value
      : 1 - Math.pow(-2 * value + 2, 3) / 2;
  }

  function padScore(value) {
    return Math.max(0, Math.floor(value)).toString().padStart(6, '0');
  }

  function rgba(hex, alpha) {
    const value = hex.replace('#', '');
    const normalized = value.length === 3
      ? value.split('').map((character) => character + character).join('')
      : value;
    const number = Number.parseInt(normalized, 16);
    const red = (number >> 16) & 255;
    const green = (number >> 8) & 255;
    const blue = number & 255;
    return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
  }

  function resizeCanvas() {
    viewport.width = window.innerWidth;
    viewport.height = window.innerHeight;
    viewport.dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    canvas.width = Math.round(viewport.width * viewport.dpr);
    canvas.height = Math.round(viewport.height * viewport.dpr);
    ctx.setTransform(viewport.dpr, 0, 0, viewport.dpr, 0, 0);

    if (!game.enemies.length) {
      player.x = viewport.width / 2;
      player.y = viewport.height - 96;
    }

    seedAmbient();
    if (desktopData && mode === 'lobby') {
      buildFormation(game.formationPattern);
    }
  }

  function seedAmbient() {
    ambient.length = 0;
    const count = Math.min(110, Math.round((viewport.width * viewport.height) / 17000));
    for (let index = 0; index < count; index += 1) {
      ambient.push({
        x: Math.random() * viewport.width,
        y: Math.random() * viewport.height,
        speed: randomBetween(10, 44),
        size: randomBetween(0.45, 1.5),
        alpha: randomBetween(0.12, 0.48),
        phase: Math.random() * Math.PI * 2
      });
    }
  }

  function makeShortLabel(value, maxWidth = 66) {
    const characters = Array.from(value || '');
    labelContext.font = '9px "Microsoft YaHei UI", "Segoe UI", sans-serif';

    if (labelContext.measureText(value).width <= maxWidth) {
      return value;
    }

    while (characters.length > 1) {
      characters.pop();
      const candidate = `${characters.join('')}…`;
      if (labelContext.measureText(candidate).width <= maxWidth) {
        return candidate;
      }
    }

    return '…';
  }

  function loadImage(source) {
    return new Promise((resolve) => {
      if (!source) {
        resolve(null);
        return;
      }

      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => resolve(null);
      image.src = source;
    });
  }

  async function prepareEnemies(icons) {
    const loadedImages = await Promise.all(icons.map((icon) => loadImage(icon.image)));

    game.enemies = icons.map((icon, index) => {
      const originX = clamp(icon.origin.x + 16, 20, viewport.width - 20);
      const originY = clamp(icon.origin.y + 16, 20, viewport.height - 40);
      const sourceHp = Number(icon.hp) || 2;
      const baseHp = Math.max(18, sourceHp >= 10 ? sourceHp : sourceHp * 10);
      const enemySize = viewport.height < 800 ? 34 : 40;
      const attackType = attackTypeFor(icon, index);

      return {
        id: icon.id,
        index,
        label: icon.label,
        shortLabel: makeShortLabel(icon.label),
        image: loadedImages[index],
        accent: icon.accent || '#4ee1ff',
        type: icon.type,
        attackType,
        attackSwitchTimer: randomBetween(1.8, 4.8),
        attackSwitchFlash: 0,
        originX,
        originY,
        x: originX,
        y: originY,
        baseX: originX,
        baseY: originY,
        baseHp,
        hp: baseHp,
        maxHp: baseHp,
        phase: Math.random() * Math.PI * 2,
        size: enemySize,
        hitFlash: 0,
        state: 'idle',
        respawnTimer: 0,
        deathScale: 1,
        enterDelay: 0,
        diveAt: 0,
        diveT: 0,
        diveDuration: 1,
        diveStartX: 0,
        diveStartY: 0,
        diveDirection: Math.random() < 0.5 ? -1 : 1,
        diveShot: false,
        cooldown: 0
      };
    });

    buildFormation(0);
    setBestScore(bestScore);
  }

  function attackTypeFor(icon, index) {
    const type = String(icon.type || '').toLowerCase();
    const label = String(icon.label || '').toLowerCase();

    if (label.includes('回收站') || label.includes('recycle')) {
      return 'ring';
    }
    if (label.includes('此电脑') || label.includes('this pc')) {
      return 'beam';
    }
    if (label.includes('网络') || label.includes('network')) {
      return 'fan';
    }
    if (type === 'folder') {
      return 'fan';
    }
    if (/\.(png|jpe?g|gif|webp|bmp|svg)$/.test(type)) {
      return 'ring';
    }
    if (/\.(mp3|wav|flac|mp4|mkv|mov|avi)$/.test(type)) {
      return 'fan';
    }
    if (/\.(pdf|docx?|xlsx?|pptx?|txt|md)$/.test(type)) {
      return 'homing';
    }
    if (type === '.lnk' || type === '.exe') {
      return index % 5 === 0 ? 'beam' : 'aimed';
    }
    return ATTACK_MODES[index % ATTACK_MODES.length];
  }

  async function initialize() {
    resizeCanvas();
    bindEvents();
    updateMuteButton();
    requestAnimationFrame(frame);

    try {
      desktopData = await api.getDesktopData();
      await prepareEnemies(desktopData.icons || []);
      loading = false;
      ui.startButton.disabled = false;
      ui.desktopStatus.textContent = `${game.enemies.length} 个目标已锁定`;
      ui.iconCount.textContent = `${game.enemies.length} 个桌面图标`;
      document.title = `桌面雷霆 · ${game.enemies.length} 个图标`;

      if (query.get('autostart') === '1') {
        window.setTimeout(startGame, 280);
      }
    } catch (error) {
      loading = false;
      ui.desktopStatus.textContent = '桌面扫描失败';
      ui.startButton.disabled = true;
      ui.fatalError.hidden = false;
      ui.fatalErrorText.textContent = error?.message || String(error);
    }
  }

  function bindEvents() {
    window.addEventListener('resize', resizeCanvas);
    if (isElectron && api.onKeyboardInput) {
      api.onKeyboardInput(handleMainKeyboardInput);
    } else {
      window.addEventListener('keydown', handleKeyDown);
      window.addEventListener('keyup', (event) => keys.delete(event.code));
    }
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    window.addEventListener('contextmenu', (event) => event.preventDefault());
    window.addEventListener('blur', () => {
      keys.clear();
      pointer.down = false;
      player.triggerHeld = false;
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && mode === 'playing') {
        pauseGame();
      }
    });

    api.onWindowBlur(() => {
      if (mode === 'playing') {
        pauseGame();
      }
    });

    ui.startButton.addEventListener('click', startGame);
    ui.soundButton.addEventListener('click', toggleMute);
    ui.pauseButton.addEventListener('click', pauseGame);
    ui.resumeButton.addEventListener('click', resumeGame);
    ui.quitButton.addEventListener('click', quitApplication);
    ui.pauseExitButton.addEventListener('click', quitApplication);
    ui.restartButton.addEventListener('click', startGame);
    ui.returnButton.addEventListener('click', quitApplication);
    ui.pauseMuteButton.addEventListener('click', toggleMute);
    ui.fatalQuitButton.addEventListener('click', quitApplication);
  }

  function handleMainKeyboardInput(input) {
    if (!input || !input.code) {
      if (input?.type === 'char' && input.key) {
        handleCharacterInput(input.key);
      }
      return;
    }

    if (input.type === 'char') {
      handleCharacterInput(input.key || input.code);
      return;
    }

    if (input.type === 'keyUp') {
      keys.delete(input.code);
      return;
    }

    handleKeyDown({
      code: input.code,
      key: input.key,
      controlKey: Boolean(input.control),
      ctrlKey: Boolean(input.control),
      altKey: Boolean(input.alt),
      shiftKey: Boolean(input.shift),
      metaKey: Boolean(input.meta),
      repeat: Boolean(input.repeat),
      preventDefault: () => {}
    });
  }

  function handleCharacterInput(character) {
    const code = keyToCode(character);
    const movementKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
    if (!code || !movementKeys.includes(code) || mode !== 'playing') {
      return;
    }

    keys.add(code);
    pointer.active = false;
    setInputStatus('keys');
    hideControlHint();
    window.setTimeout(() => keys.delete(code), 150);
  }

  function keyToCode(key) {
    if (!key) {
      return '';
    }
    if (/^[a-z]$/i.test(key)) {
      return `Key${key.toUpperCase()}`;
    }
    return {
      ' ': 'Space',
      ArrowUp: 'ArrowUp',
      ArrowDown: 'ArrowDown',
      ArrowLeft: 'ArrowLeft',
      ArrowRight: 'ArrowRight'
    }[key] || '';
  }

  function handlePointerMove(event) {
    if (event.target instanceof Element && event.target.closest('button')) {
      return;
    }

    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.activity = Math.max(pointer.activity, 0.7);

    if (mode === 'playing') {
      pointer.active = true;
      setInputStatus('mouse');
      hideControlHint();
    }
  }

  function handlePointerDown(event) {
    if (event.button !== 0 || mode !== 'playing') {
      return;
    }

    if (event.target instanceof Element && event.target.closest('button')) {
      return;
    }

    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.active = true;
    pointer.down = true;
    pointer.activity = 1;
    player.triggerHeld = true;
    setInputStatus('mouse');
    hideControlHint();
  }

  function handlePointerUp(event) {
    if (event.button !== 0 && event.type !== 'pointercancel') {
      return;
    }

    pointer.down = false;
    player.triggerHeld = false;
  }

  function setInputStatus(source) {
    if (!ui.inputStatus) {
      return;
    }

    if (source === 'mouse') {
      ui.inputStatus.textContent = 'INPUT / MOUSE LIVE';
    } else if (source === 'keys') {
      ui.inputStatus.textContent = 'INPUT / KEYS LIVE';
    } else {
      ui.inputStatus.textContent = 'INPUT / READY';
    }
    ui.inputStatus.classList.toggle('live', source === 'mouse' || source === 'keys');
  }

  function showControlHint() {
    clearTimeout(hintTimer);
    ui.controlHint.hidden = false;
    ui.controlHint.classList.remove('is-hiding');
    hintTimer = window.setTimeout(hideControlHint, 5200);
  }

  function hideControlHint() {
    if (!ui.controlHint || ui.controlHint.hidden) {
      return;
    }

    clearTimeout(hintTimer);
    ui.controlHint.classList.add('is-hiding');
    hintTimer = window.setTimeout(() => {
      ui.controlHint.hidden = true;
      ui.controlHint.classList.remove('is-hiding');
    }, 440);
  }

  function handleKeyDown(event) {
    const gameKeys = [
      'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
      'KeyW', 'KeyA', 'KeyS', 'KeyD',
      'Space', 'ShiftLeft', 'ShiftRight', 'Escape', 'Enter'
    ];

    if (gameKeys.includes(event.code)) {
      event.preventDefault();
    }

    const movementKeys = [
      'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
      'KeyW', 'KeyA', 'KeyS', 'KeyD'
    ];
    if (movementKeys.includes(event.code) && mode === 'playing') {
      pointer.active = false;
      setInputStatus('keys');
      hideControlHint();
    }

    if (!event.repeat) {
      if (event.code === 'Enter') {
        if (mode === 'lobby' || mode === 'gameover') {
          startGame();
        } else if (mode === 'paused') {
          resumeGame();
        }
      } else if (event.code === 'Escape') {
        if (mode === 'playing') {
          pauseGame();
        } else if (mode === 'paused') {
          resumeGame();
        }
      } else if (event.code === 'Space' && mode === 'playing') {
        triggerBomb();
      } else if (event.code === 'KeyM') {
        toggleMute();
      } else if (event.code === 'F10' || (event.ctrlKey && event.code === 'KeyQ')) {
        quitApplication();
      }
    }

    keys.add(event.code);
  }

  function toggleMute() {
    audio.setMuted(!audio.muted);
    showToast(audio.muted ? '声音已关闭' : '声音已开启');
  }

  function updateMuteButton() {
    if (ui.pauseMuteButton) {
      ui.pauseMuteButton.textContent = audio.muted ? '声音 关' : '声音 开';
    }
    if (ui.soundButton) {
      ui.soundButton.classList.toggle('muted', audio.muted);
      ui.soundButton.title = audio.muted ? '声音：关' : '声音：开';
      ui.soundButton.setAttribute('aria-label', ui.soundButton.title);
    }
  }

  function setBestScore(value) {
    bestScore = Math.max(bestScore, Math.floor(value));
    localStorage.setItem('desktopThunderBest', String(bestScore));
    ui.bestLobby.textContent = `最高分 ${padScore(bestScore)}`;
  }

  function resetGame() {
    clearTimeout(overSequenceTimer);
    game.elapsed = 0;
    game.score = 0;
    game.wave = 1;
    game.waveElapsed = 0;
    game.combo = 0;
    game.comboTimer = 0;
    game.bombCharge = 0;
    game.formationSway = 0;
    game.formationLift = 0;
    game.formationPattern = Math.floor(Math.random() * FORMATION_KEYS.length);
    game.formationName = FORMATION_NAMES[game.formationPattern];
    game.entranceStart = 0;
    game.diveTimer = 2.1;
    game.enemyFireTimer = 0.7;
    game.shake = 0;
    game.showArena = true;
    game.bullets.length = 0;
    game.playerMissiles.length = 0;
    game.arcs.length = 0;
    game.enemyBullets.length = 0;
    game.powerups.length = 0;
    game.particles.length = 0;
    game.shockwaves.length = 0;
    game.floatingTexts.length = 0;

    player.x = viewport.width / 2;
    player.y = viewport.height - 94;
    player.maxHp = 100;
    player.hp = 100;
    player.invulnerable = 1.4;
    player.shield = 0;
    player.rapid = 0;
    player.spread = 0;
    player.pierce = 0;
    player.wing = 0;
    player.slow = 0;
    player.laser = 0;
    player.missiles = 0;
    player.tesla = 0;
    player.overdrive = 0;
    player.laserTick = 0;
    player.missileCooldown = 0;
    player.teslaCooldown = 0;
    player.weaponLevel = 1;
    player.fireCooldown = 0;
    player.triggerHeld = false;
    pointer.x = player.x;
    pointer.y = player.y;
    pointer.active = false;
    pointer.down = false;
    pointer.activity = 0;
    setInputStatus('ready');

    for (const enemy of game.enemies) {
      enemy.x = enemy.originX;
      enemy.y = enemy.originY;
      enemy.baseHp = Math.max(2, enemy.baseHp);
      enemy.hp = enemy.baseHp;
      enemy.maxHp = enemy.baseHp;
      enemy.hitFlash = 0;
      enemy.state = 'entering';
      enemy.respawnTimer = 0;
      enemy.deathScale = 1;
      enemy.enterDelay = Math.min(0.42, enemy.index * 0.0045);
      enemy.cooldown = 0;
      enemy.diveT = 0;
      enemy.diveShot = false;
      enemy.attackType = ATTACK_MODES[Math.floor(Math.random() * ATTACK_MODES.length)];
      enemy.attackSwitchTimer = randomBetween(1.8, 4.8);
      enemy.attackSwitchFlash = 0;
    }

    buildFormation(game.formationPattern);
    updateHud(true);
  }

  async function startGame() {
    if (loading || starting || !game.enemies.length) {
      return;
    }

    if (mode === 'paused') {
      resumeGame();
      return;
    }

    starting = true;
    audio.ensure();
    ui.startButton.disabled = true;
    resetGame();

    try {
      await api.setDesktopIconsVisible(false);
      await api.setGameActive(true);
      await api.focusWindow();
    } catch (error) {
      showToast(`桌面接入异常：${error?.message || error}`);
    }

    mode = 'playing';
    ui.body.classList.add('playing');
    ui.body.classList.remove('lobby');
    ui.lobby.hidden = true;
    ui.pausePanel.hidden = true;
    ui.gameOverPanel.hidden = true;
    ui.hud.hidden = false;
    ui.bombMeter.hidden = false;
    ui.startButton.disabled = false;
    ui.startButton.blur();
    document.body.tabIndex = -1;
    document.body.focus();
    window.focus();
    setInputStatus('ready');
    showControlHint();
    showToast(`编队：${game.formationName}`);
    audio.startup();
    lastFrameTime = performance.now();
    starting = false;
  }

  function pauseGame() {
    if (mode !== 'playing') {
      return;
    }

    mode = 'paused';
    keys.clear();
    pointer.down = false;
    player.triggerHeld = false;
    hideControlHint();
    ui.body.classList.remove('playing');
    ui.pausePanel.hidden = false;
    ui.bombMeter.hidden = true;
    api.setGameActive(false);
  }

  function resumeGame() {
    if (mode !== 'paused') {
      return;
    }

    mode = 'playing';
    ui.body.classList.add('playing');
    ui.pausePanel.hidden = true;
    ui.bombMeter.hidden = false;
    setInputStatus('ready');
    lastFrameTime = performance.now();
    api.setGameActive(true);
    api.focusWindow();
    window.focus();
  }

  function finishGame() {
    if (mode === 'gameover') {
      return;
    }

    mode = 'gameover';
    keys.clear();
    pointer.down = false;
    player.triggerHeld = false;
    hideControlHint();
    ui.body.classList.remove('playing');
    ui.bombMeter.hidden = true;
    setBestScore(game.score);
    ui.finalScore.textContent = padScore(game.score);
    ui.finalBest.textContent = padScore(bestScore);
    ui.finalWave.textContent = String(game.wave).padStart(2, '0');
    api.setGameActive(false);
    audio.damage();

    spawnExplosion(player.x, player.y, '#8ef7ff', 42, 1.7);
    game.shake = 24;

    overSequenceTimer = window.setTimeout(async () => {
      if (mode !== 'gameover') {
        return;
      }
      game.showArena = false;
      await api.setDesktopIconsVisible(true);
      ui.gameOverPanel.hidden = false;
      ui.hud.hidden = true;
    }, 620);
  }

  async function quitApplication() {
    if (mode === 'exiting') {
      return;
    }

    mode = 'exiting';
    hideControlHint();
    await api.setDesktopIconsVisible(true);
    await api.setGameActive(false);
    await api.quit();
  }

  function showToast(message) {
    clearTimeout(toastTimer);
    ui.powerToast.textContent = message;
    ui.powerToast.hidden = false;
    toastTimer = window.setTimeout(() => {
      ui.powerToast.hidden = true;
    }, 1500);
  }

  function buildFormation(pattern = 0) {
    if (!game.enemies.length) {
      return;
    }

    game.formationPattern = ((pattern % FORMATION_KEYS.length) + FORMATION_KEYS.length)
      % FORMATION_KEYS.length;
    const formationKey = FORMATION_KEYS[game.formationPattern];
    game.formationName = FORMATION_NAMES[game.formationPattern];
    const count = game.enemies.length;
    const iconSize = game.enemies[0]?.size || 40;
    const left = 72;
    const right = viewport.width - 72;
    const top = Math.max(116, viewport.height * 0.105);
    const bottom = Math.min(viewport.height * 0.57, top + 465);
    const centerX = viewport.width / 2;
    const centerY = (top + bottom) / 2;
    const rng = mulberry32(
      ((game.wave + 2) * 2654435761 + count * 97 + game.formationPattern * 7919) >>> 0
    );
    const bounds = formationBounds(formationKey, left, right, top, bottom);
    const candidates = [];
    const columns = 38;
    const rows = 20;

    if (formationKey === 'chaos') {
      for (let index = 0; index < count * 4; index += 1) {
        candidates.push({
          x: lerp(left, right, rng()),
          y: lerp(top, bottom, rng())
        });
      }
    } else {
      for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < columns; column += 1) {
          const nx = (column / (columns - 1)) * 2 - 1;
          const ny = (row / (rows - 1)) * 2 - 1;
          if (!formationMask(formationKey, nx, ny)) {
            continue;
          }
          candidates.push({
            x: centerX + nx * bounds.width / 2 + (rng() - 0.5) * 18,
            y: centerY + ny * bounds.height / 2 + (rng() - 0.5) * 14
          });
        }
      }
    }

    while (candidates.length < count) {
      candidates.push({
        x: lerp(bounds.left, bounds.right, rng()),
        y: lerp(bounds.top, bounds.bottom, rng())
      });
    }

    for (let index = candidates.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(rng() * (index + 1));
      const temporary = candidates[index];
      candidates[index] = candidates[swapIndex];
      candidates[swapIndex] = temporary;
    }
    const points = candidates.slice(0, count).map((point) => ({
      x: clamp(point.x, left, right),
      y: clamp(point.y, top, bottom)
    }));

    const area = Math.max(1, (right - left) * (bottom - top));
    const minDistance = clamp(
      Math.max(iconSize + 6, Math.sqrt(area / count) * 0.5),
      48,
      70
    );
    for (let iteration = 0; iteration < (formationKey === 'chaos' ? 42 : 28); iteration += 1) {
      for (let a = 0; a < points.length; a += 1) {
        for (let b = a + 1; b < points.length; b += 1) {
          const first = points[a];
          const second = points[b];
          let dx = second.x - first.x;
          let dy = second.y - first.y;
          let distance = Math.hypot(dx, dy);
          if (distance >= minDistance) {
            continue;
          }
          if (distance < 0.001) {
            dx = rng() - 0.5;
            dy = rng() - 0.5;
            distance = Math.max(0.001, Math.hypot(dx, dy));
          }
          const push = (minDistance - distance) * 0.52;
          const nx = dx / distance;
          const ny = dy / distance;
          first.x -= nx * push;
          first.y -= ny * push;
          second.x += nx * push;
          second.y += ny * push;
        }
      }

      for (const point of points) {
        point.x = clamp(point.x, left, right);
        point.y = clamp(point.y, top, bottom);
      }
    }

    for (let index = 0; index < game.enemies.length; index += 1) {
      const enemy = game.enemies[index];
      const point = points[index];
      enemy.baseX = point.x + (rng() - 0.5) * 6;
      enemy.baseY = point.y + (rng() - 0.5) * 5;
    }
  }

  function formationBounds(key, left, right, top, bottom) {
    const areaWidth = right - left;
    const areaHeight = bottom - top;
    const centerX = (left + right) / 2;
    const centerY = (top + bottom) / 2;
    let width = areaWidth;
    let height = areaHeight;

    if (key === 'plane') {
      width = Math.min(areaWidth * 0.48, areaHeight * 1.32);
      height = areaHeight * 0.96;
    } else if (key === 'tank') {
      width = Math.min(areaWidth * 0.92, 1180);
      height = areaHeight * 0.78;
    } else if (key === 'robot') {
      width = Math.min(areaWidth * 0.6, 760);
      height = areaHeight * 0.96;
    } else if (key === 'car') {
      width = Math.min(areaWidth * 0.88, 1080);
      height = areaHeight * 0.72;
    } else if (key === 'sphere') {
      width = Math.min(areaWidth * 0.58, 690);
      height = areaHeight * 0.92;
    } else if (key === 'triangle') {
      width = Math.min(areaWidth * 0.7, 880);
      height = areaHeight * 0.96;
    } else if (key === 'demon') {
      width = Math.min(areaWidth * 0.66, 820);
      height = areaHeight * 0.96;
    }

    return {
      width,
      height,
      left: centerX - width / 2,
      right: centerX + width / 2,
      top: centerY - height / 2,
      bottom: centerY + height / 2
    };
  }

  function formationMask(key, x, y) {
    if (key === 'plane') {
      const fuselage = Math.abs(x) < 0.075 * (1 - y * 0.16) && y > -1 && y < 0.96;
      const mainWing = y > -0.22 && y < 0.2
        && Math.abs(x) < 0.18 + (y + 0.22) * 1.82;
      const tailWing = y < -0.58 && Math.abs(x) < 0.4 * (1 - Math.abs(y + 0.58) / 0.42);
      return fuselage || mainWing || tailWing;
    }
    if (key === 'tank') {
      const body = Math.abs(x) < 0.78 && y > -0.12 && y < 0.35;
      const tracks = Math.abs(x) < 0.9 && y > 0.3 && y < 0.65
        && Math.abs(y - 0.48) < 0.18 - Math.pow(x, 2) * 0.08;
      const turret = Math.pow((x + 0.06) / 0.28, 2) + Math.pow((y + 0.28) / 0.28, 2) < 1;
      const barrel = x > 0 && x < 0.98 && Math.abs(y + 0.3) < 0.065;
      return body || tracks || turret || barrel;
    }
    if (key === 'robot') {
      const head = Math.abs(x) < 0.2 && y > -0.95 && y < -0.5;
      const antenna = Math.abs(x) < 0.025 && y > -1 && y < -0.86;
      const body = Math.abs(x) < 0.38 && y > -0.45 && y < 0.2;
      const arms = Math.abs(x) > 0.43 && Math.abs(x) < 0.78 && y > -0.38 && y < 0.27;
      const legs = y > 0.2 && y < 0.98 && Math.abs(x) > 0.08
        && Math.abs(x) < 0.4 && Math.abs(y - 0.58) < 0.4;
      return head || antenna || body || arms || legs;
    }
    if (key === 'car') {
      const body = y > 0.02 && y < 0.42 && Math.abs(x) < 0.9;
      const cabin = y > -0.42 && y < 0.05 && Math.abs(x) < 0.58
        && y > -0.42 + Math.abs(x) * 0.62;
      const wheelLeft = Math.pow((x + 0.54) / 0.18, 2) + Math.pow((y - 0.52) / 0.2, 2) < 1;
      const wheelRight = Math.pow((x - 0.54) / 0.18, 2) + Math.pow((y - 0.52) / 0.2, 2) < 1;
      return body || cabin || wheelLeft || wheelRight;
    }
    if (key === 'sphere') {
      const radius = Math.hypot(x, y);
      return radius < 0.92 || (radius > 0.73 && radius < 0.83);
    }
    if (key === 'triangle') {
      return y > -0.96 && Math.abs(x) < (y + 0.96) * 0.58;
    }
    if (key === 'demon') {
      const head = Math.pow(x / 0.62, 2) + Math.pow((y - 0.04) / 0.72, 2) < 1;
      const leftHorn = x < -0.25 && x > -0.9 && y < -0.32
        && y > -1 + (-x - 0.25) * 0.9;
      const rightHorn = x > 0.25 && x < 0.9 && y < -0.32
        && y > -1 + (x - 0.25) * 0.9;
      const leftEye = Math.pow((x + 0.24) / 0.12, 2) + Math.pow((y + 0.08) / 0.1, 2) < 1;
      const rightEye = Math.pow((x - 0.24) / 0.12, 2) + Math.pow((y + 0.08) / 0.1, 2) < 1;
      const mouth = y > 0.36 && y < 0.52 && Math.abs(x) < 0.27;
      return (head || leftHorn || rightHorn) && !leftEye && !rightEye && !mouth;
    }
    return true;
  }

  function mulberry32(seed) {
    let value = seed >>> 0;
    return () => {
      value += 0x6D2B79F5;
      let result = value;
      result = Math.imul(result ^ (result >>> 15), result | 1);
      result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
      return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
    };
  }

  function currentHome(enemy) {
    const bobX = Math.sin(game.elapsed * 1.18 + enemy.phase) * 8;
    const bobY = Math.cos(game.elapsed * 0.94 + enemy.phase * 0.7) * 6;
    return {
      x: enemy.baseX + game.formationSway + bobX,
      y: enemy.baseY + game.formationLift + bobY
    };
  }

  function update(delta) {
    game.elapsed += delta;
    updateAmbient(delta);

    if (game.shake > 0) {
      game.shake = Math.max(0, game.shake - delta * 38);
      game.shakeX = randomBetween(-game.shake, game.shake) * 0.34;
      game.shakeY = randomBetween(-game.shake, game.shake) * 0.34;
    } else {
      game.shakeX = 0;
      game.shakeY = 0;
    }

    if (mode !== 'playing') {
      updateParticles(delta);
      updateFloatingTexts(delta);
      return;
    }

    updatePlayer(delta);
    updateWave(delta);
    updateEnemies(delta);
    updatePlayerBullets(delta);
    updatePlayerMissiles(delta);
    updateArcs(delta);
    updateEnemyBullets(delta);
    updateEnemyFire(delta);
    updatePowerups(delta);
    updateParticles(delta);
    updateShockwaves(delta);
    updateFloatingTexts(delta);
    updateCombo(delta);
    updateHud(false);

    if (player.hp <= 0) {
      finishGame();
    }
  }

  function updateAmbient(delta) {
    const speedScale = mode === 'playing' ? 1 : 0.34;
    for (const star of ambient) {
      star.y += star.speed * delta * speedScale;
      star.x += Math.sin(game.elapsed * 0.32 + star.phase) * delta * 2.2;
      if (star.y > viewport.height + 5) {
        star.y = -5;
        star.x = Math.random() * viewport.width;
      }
      if (star.x < -5) {
        star.x = viewport.width + 5;
      } else if (star.x > viewport.width + 5) {
        star.x = -5;
      }
    }
  }

  function updatePlayer(delta) {
    let horizontal = 0;
    let vertical = 0;

    if (keys.has('ArrowLeft') || keys.has('KeyA')) {
      horizontal -= 1;
    }
    if (keys.has('ArrowRight') || keys.has('KeyD')) {
      horizontal += 1;
    }
    if (keys.has('ArrowUp') || keys.has('KeyW')) {
      vertical -= 1;
    }
    if (keys.has('ArrowDown') || keys.has('KeyS')) {
      vertical += 1;
    }

    if (horizontal !== 0 || vertical !== 0) {
      const length = Math.hypot(horizontal, vertical);
      const focused = keys.has('ShiftLeft') || keys.has('ShiftRight');
      const speed = player.speed * (focused ? 0.55 : 1);
      player.x += (horizontal / length) * speed * delta;
      player.y += (vertical / length) * speed * delta;
      pointer.active = false;
    } else if (pointer.active) {
      const targetX = clamp(pointer.x, 28, viewport.width - 28);
      const targetY = clamp(pointer.y, viewport.height * 0.56, viewport.height - 34);
      const follow = Math.min(1, delta * (pointer.down ? 19 : 15));
      player.x += (targetX - player.x) * follow;
      player.y += (targetY - player.y) * follow;
    }

    pointer.activity = Math.max(0, pointer.activity - delta * 2.6);
    player.x = clamp(player.x, 28, viewport.width - 28);
    player.y = clamp(player.y, viewport.height * 0.56, viewport.height - 34);
    player.invulnerable = Math.max(0, player.invulnerable - delta);
    player.shield = Math.max(0, player.shield - delta);
    player.rapid = Math.max(0, player.rapid - delta);
    player.spread = Math.max(0, player.spread - delta);
    player.pierce = Math.max(0, player.pierce - delta);
    player.wing = Math.max(0, player.wing - delta);
    player.slow = Math.max(0, player.slow - delta);
    player.laser = Math.max(0, player.laser - delta);
    player.missiles = Math.max(0, player.missiles - delta);
    player.tesla = Math.max(0, player.tesla - delta);
    player.overdrive = Math.max(0, player.overdrive - delta);
    player.fireCooldown -= delta;
    player.laserTick -= delta;
    player.missileCooldown -= delta;
    player.teslaCooldown -= delta;
    player.engineTick += delta;

    if (player.laser > 0) {
      updatePlayerLaser(delta);
      player.fireCooldown = 0;
    } else if (player.fireCooldown <= 0) {
      firePlayerWeapon();
      const overdriveRate = player.overdrive > 0 ? 0.72 : 1;
      player.fireCooldown = (player.triggerHeld
        ? 0.036
        : (player.rapid > 0 ? 0.034 : 0.068)) * overdriveRate;
    }

    if (player.missiles > 0 && player.missileCooldown <= 0) {
      spawnPlayerMissile();
      player.missileCooldown = player.overdrive > 0 ? 0.28 : 0.42;
    }

    if (player.tesla > 0 && player.teslaCooldown <= 0) {
      triggerTeslaArc();
      player.teslaCooldown = 0.52;
    }

    if (Math.random() < delta * 30) {
      addParticle({
        x: player.x + randomBetween(-5, 5),
        y: player.y + 18,
        vx: randomBetween(-12, 12),
        vy: randomBetween(80, 150),
        life: 0.28,
        maxLife: 0.28,
        size: randomBetween(1, 2.4),
        color: Math.random() < 0.35 ? '#ffd166' : '#63e7ff',
        kind: 'spark'
      });
    }
  }

  function firePlayerWeapon() {
    const speed = 1180;
    const spreadActive = player.spread > 0;
    const patterns = [];

    if (spreadActive) {
      const angles = player.weaponLevel >= 3
        ? [-0.21, -0.105, 0, 0.105, 0.21]
        : [-0.14, 0, 0.14];
      for (const angle of angles) {
        patterns.push({ x: player.x, y: player.y - 18, angle });
      }
    } else {
      patterns.push({ x: player.x - 7, y: player.y - 16, angle: 0 });
      patterns.push({ x: player.x + 7, y: player.y - 16, angle: 0 });
      if (player.weaponLevel >= 2) {
        patterns.push({ x: player.x, y: player.y - 22, angle: 0 });
      }
      if (player.weaponLevel >= 3) {
        patterns.push({ x: player.x - 12, y: player.y - 9, angle: -0.075 });
        patterns.push({ x: player.x + 12, y: player.y - 9, angle: 0.075 });
      }
    }

    if (player.triggerHeld) {
      patterns.push({
        x: player.x,
        y: player.y - 27,
        angle: 0,
        damage: 4.2,
        radius: 4.6,
        overdrive: true
      });
    }

    if (player.wing > 0) {
      patterns.push({
        x: player.x - 34,
        y: player.y + 2,
        angle: -0.055,
        damage: 2,
        radius: 3.2,
        wingShot: true
      });
      patterns.push({
        x: player.x + 34,
        y: player.y + 2,
        angle: 0.055,
        damage: 2,
        radius: 3.2,
        wingShot: true
      });
    }

    if (player.overdrive > 0) {
      patterns.push({ x: player.x - 15, y: player.y - 12, angle: -0.34, damage: 2.1 });
      patterns.push({ x: player.x + 15, y: player.y - 12, angle: 0.34, damage: 2.1 });
    }

    for (const pattern of patterns) {
      if (game.bullets.length >= 180) {
        break;
      }
      game.bullets.push({
        x: pattern.x,
        y: pattern.y,
        vx: Math.sin(pattern.angle) * speed,
        vy: -Math.cos(pattern.angle) * speed,
        damage: (pattern.damage || 1.4) * (player.overdrive > 0 ? 1.4 : 1),
        radius: pattern.radius || 3.4,
        overdrive: Boolean(pattern.overdrive),
        wingShot: Boolean(pattern.wingShot),
        pierce: player.pierce > 0 ? (pattern.overdrive ? 4 : 2) : 0,
        hitIds: new Set(),
        life: 2.2,
        dead: false
      });
    }

    audio.shoot();
  }

  function updatePlayerLaser() {
    if (player.laserTick > 0 || mode !== 'playing') {
      return;
    }

    player.laserTick = 0.06;
    const beamWidth = player.overdrive > 0 ? 31 : 23;
    const damage = player.overdrive > 0 ? 1.15 : 0.82;
    for (const enemy of game.enemies) {
      if (enemy.state === 'dead' || enemy.y >= player.y) {
        continue;
      }
      if (Math.abs(enemy.x - player.x) <= beamWidth + enemy.size * 0.2) {
        damageEnemy(enemy, damage, { silent: true });
      }
    }
  }

  function spawnPlayerMissile() {
    const side = game.playerMissiles.length % 2 === 0 ? -1 : 1;
    game.playerMissiles.push({
      x: player.x + side * 23,
      y: player.y - 2,
      vx: side * 68,
      vy: -210,
      speed: 310,
      turnRate: 4.2,
      life: 4.4,
      phase: Math.random() * Math.PI * 2
    });
    audio.missile();
  }

  function updatePlayerMissiles(delta) {
    for (let index = game.playerMissiles.length - 1; index >= 0; index -= 1) {
      const missile = game.playerMissiles[index];
      missile.life -= delta;
      if (missile.life <= 0) {
        game.playerMissiles.splice(index, 1);
        continue;
      }

      let target = null;
      let nearest = Infinity;
      for (const enemy of game.enemies) {
        if (enemy.state === 'dead') {
          continue;
        }
        const distance = Math.hypot(enemy.x - missile.x, enemy.y - missile.y);
        if (distance < nearest) {
          nearest = distance;
          target = enemy;
        }
      }

      if (target) {
        const desired = Math.atan2(target.y - missile.y, target.x - missile.x);
        const current = Math.atan2(missile.vy, missile.vx);
        let difference = ((desired - current + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        difference = clamp(difference, -missile.turnRate * delta, missile.turnRate * delta);
        const angle = current + difference;
        missile.vx = Math.cos(angle) * missile.speed;
        missile.vy = Math.sin(angle) * missile.speed;
      }

      missile.x += missile.vx * delta;
      missile.y += missile.vy * delta;

      for (const enemy of game.enemies) {
        if (enemy.state === 'dead') {
          continue;
        }
        if (Math.hypot(enemy.x - missile.x, enemy.y - missile.y) < enemy.size * 0.55) {
          damageEnemy(enemy, player.overdrive > 0 ? 7 : 5.2);
          spawnExplosion(missile.x, missile.y, '#ff9d5c', 10, 0.55);
          game.playerMissiles.splice(index, 1);
          break;
        }
      }
    }
  }

  function triggerTeslaArc() {
    const targets = game.enemies
      .filter((enemy) => enemy.state !== 'dead')
      .map((enemy) => ({
        enemy,
        distance: Math.hypot(enemy.x - player.x, enemy.y - player.y)
      }))
      .filter((target) => target.distance < 520)
      .sort((first, second) => first.distance - second.distance)
      .slice(0, player.overdrive > 0 ? 5 : 3);

    if (targets.length) {
      audio.tesla();
    }

    let fromX = player.x;
    let fromY = player.y - 22;
    for (const target of targets) {
      game.arcs.push({
        fromX,
        fromY,
        toX: target.enemy.x,
        toY: target.enemy.y,
        life: 0.2,
        maxLife: 0.2,
        seed: Math.random() * 1000
      });
      damageEnemy(target.enemy, player.overdrive > 0 ? 3.8 : 2.8, { silent: true });
      fromX = target.enemy.x;
      fromY = target.enemy.y;
    }
  }

  function updateArcs(delta) {
    for (let index = game.arcs.length - 1; index >= 0; index -= 1) {
      game.arcs[index].life -= delta;
      if (game.arcs[index].life <= 0) {
        game.arcs.splice(index, 1);
      }
    }
  }

  function playerForm() {
    if (player.overdrive > 0) {
      return { key: 'overdrive', name: '超载形态', color: '#ff79b8', accent: '#ffd166' };
    }
    if (player.laser > 0) {
      return { key: 'laser', name: '激光形态', color: '#6fe8ff', accent: '#eaffff' };
    }
    if (player.missiles > 0) {
      return { key: 'missile', name: '导弹形态', color: '#ff9d5c', accent: '#ffe0a8' };
    }
    if (player.wing > 0) {
      return { key: 'wing', name: '僚机形态', color: '#8f9dff', accent: '#d8ddff' };
    }
    if (player.pierce > 0) {
      return { key: 'pierce', name: '穿甲形态', color: '#c2ff78', accent: '#f2ffd8' };
    }
    if (player.rapid > 0 || player.spread > 0) {
      return { key: 'strike', name: '突击形态', color: '#49ddf9', accent: '#dffcff' };
    }
    return { key: 'base', name: '标准形态', color: '#49ddf9', accent: '#dffcff' };
  }

  function updateWave(delta) {
    game.waveElapsed += delta;
    if (game.waveElapsed < game.waveDuration) {
      return;
    }

    game.wave += 1;
    game.waveElapsed = 0;
    game.waveDuration = 16.5 + Math.min(5, game.wave * 0.45);
    game.diveTimer = Math.min(game.diveTimer, 1.2);
    player.hp = Math.min(player.maxHp, player.hp + player.maxHp * 0.07);
    game.bombCharge = Math.min(100, game.bombCharge + 12);
    buildFormation(game.formationPattern + 1);
    showToast(`WAVE ${String(game.wave).padStart(2, '0')} · ${game.formationName}`);
    audio.wave();

    for (const enemy of game.enemies) {
      if (enemy.state === 'dead' && enemy.respawnTimer > 1.2) {
        enemy.respawnTimer = Math.min(enemy.respawnTimer, 1.2);
      }
    }
  }

  function updateEnemies(delta) {
    game.formationSway = Math.sin(game.elapsed * 0.52) * Math.min(16, viewport.width * 0.012);
    game.formationLift = Math.sin(game.elapsed * 0.76) * 4;

    for (const enemy of game.enemies) {
      enemy.hitFlash = Math.max(0, enemy.hitFlash - delta * 5.5);
      enemy.cooldown = Math.max(0, enemy.cooldown - delta);
      enemy.attackSwitchFlash = Math.max(0, enemy.attackSwitchFlash - delta * 1.8);

      if (enemy.state !== 'dead') {
        enemy.attackSwitchTimer -= delta;
        if (enemy.attackSwitchTimer <= 0) {
          const currentIndex = Math.max(0, ATTACK_MODES.indexOf(enemy.attackType));
          let nextIndex = Math.floor(Math.random() * ATTACK_MODES.length);
          if (nextIndex === currentIndex) {
            nextIndex = (nextIndex + 1 + Math.floor(Math.random() * (ATTACK_MODES.length - 1)))
              % ATTACK_MODES.length;
          }
          enemy.attackType = ATTACK_MODES[nextIndex];
          enemy.attackSwitchTimer = randomBetween(1.8, 4.8);
          enemy.attackSwitchFlash = 1;
          spawnImpact(
            enemy.x,
            enemy.y,
            ATTACK_LABELS[enemy.attackType]?.color || enemy.accent,
            4
          );
        }
      }

      if (enemy.state === 'dead') {
        enemy.respawnTimer -= delta;
        enemy.deathScale = Math.max(0, enemy.deathScale - delta * 1.8);
        if (enemy.respawnTimer <= 0) {
          respawnEnemy(enemy);
        }
        continue;
      }

      const home = currentHome(enemy);

      if (enemy.state === 'entering') {
        const progress = clamp((game.elapsed - game.entranceStart - enemy.enterDelay) / 0.78, 0, 1);
        const eased = easeOutCubic(progress);
        enemy.x = lerp(enemy.originX, home.x, eased);
        enemy.y = lerp(enemy.originY, home.y, eased) - Math.sin(progress * Math.PI) * 20;
        if (progress >= 1) {
          enemy.state = 'formation';
        }
        continue;
      }

      if (enemy.state === 'queued') {
        if (game.elapsed >= enemy.diveAt) {
          startDive(enemy);
        } else {
          enemy.x += (home.x - enemy.x) * Math.min(1, delta * 7);
          enemy.y += (home.y - enemy.y) * Math.min(1, delta * 7);
        }
        continue;
      }

      if (enemy.state === 'diving') {
        updateDive(enemy, delta);
        continue;
      }

      enemy.x += (home.x - enemy.x) * Math.min(1, delta * 5.6);
      enemy.y += (home.y - enemy.y) * Math.min(1, delta * 5.6);
    }

    game.diveTimer -= delta;
    if (game.diveTimer <= 0) {
      launchDiveSquad();
    }
  }

  function launchDiveSquad() {
    const candidates = game.enemies.filter((enemy) => (
      enemy.state === 'formation'
      && enemy.cooldown <= 0
    ));

    if (candidates.length < 4) {
      game.diveTimer = 1.2;
      return;
    }

    candidates.sort(() => Math.random() - 0.5);
    const squadSize = Math.min(candidates.length, 3 + Math.floor(game.wave * 0.7), 10);
    for (let index = 0; index < squadSize; index += 1) {
      const enemy = candidates[index];
      enemy.state = 'queued';
      enemy.diveAt = game.elapsed + index * 0.11;
      enemy.cooldown = randomBetween(4.6, 7.8);
      enemy.diveDirection = Math.random() < 0.5 ? -1 : 1;
    }

    game.diveTimer = Math.max(1.15, 2.8 - game.wave * 0.12);
  }

  function startDive(enemy) {
    const home = currentHome(enemy);
    enemy.state = 'diving';
    enemy.diveT = 0;
    enemy.diveDuration = randomBetween(2.2, 3.1);
    enemy.diveStartX = home.x;
    enemy.diveStartY = home.y;
    enemy.diveShot = false;
    enemy.x = home.x;
    enemy.y = home.y;
  }

  function updateDive(enemy, delta) {
    enemy.diveT += delta / enemy.diveDuration;
    const t = clamp(enemy.diveT, 0, 1);
    const targetY = Math.min(viewport.height - 115, viewport.height * 0.77);
    const home = currentHome(enemy);

    if (t < 0.52) {
      const progress = easeInOutCubic(t / 0.52);
      enemy.x = enemy.diveStartX
        + Math.sin(t * Math.PI * 1.55) * 120 * enemy.diveDirection;
      enemy.y = lerp(enemy.diveStartY, targetY, progress);
    } else {
      const progress = easeInOutCubic((t - 0.52) / 0.48);
      enemy.x = lerp(
        enemy.diveStartX + Math.sin(0.52 * Math.PI * 1.55) * 120 * enemy.diveDirection,
        home.x,
        progress
      );
      enemy.y = lerp(targetY, home.y, progress);
    }

    if (!enemy.diveShot && t > 0.25 && t < 0.55) {
      enemy.diveShot = true;
      spawnEnemyBullet(enemy, -0.15);
      if (game.wave >= 4) {
        spawnEnemyBullet(enemy, 0.15);
      }
    }

    if (t > 0.18 && t < 0.72) {
      const distance = Math.hypot(enemy.x - player.x, enemy.y - player.y);
      if (distance < 33) {
        damagePlayer(24);
        enemy.diveT = 0.74;
        spawnImpact(enemy.x, enemy.y, '#ffd166', 14);
      }
    }

    if (enemy.diveT >= 1) {
      enemy.state = 'formation';
      spawnWarp(enemy.baseX, enemy.baseY, enemy.accent);
    }
  }

  function respawnEnemy(enemy) {
    const home = currentHome(enemy);
    enemy.hp = enemy.baseHp;
    enemy.maxHp = enemy.baseHp;
    enemy.deathScale = 1;
    enemy.state = 'formation';
    enemy.x = home.x;
    enemy.y = Math.max(92, home.y - 25);
    enemy.cooldown = randomBetween(1.2, 2.8);
    enemy.attackType = ATTACK_MODES[Math.floor(Math.random() * ATTACK_MODES.length)];
    enemy.attackSwitchTimer = randomBetween(2.8, 6.4);
    enemy.attackSwitchFlash = 1;
    spawnWarp(home.x, home.y, enemy.accent);
  }

  function updatePlayerBullets(delta) {
    for (let bulletIndex = game.bullets.length - 1; bulletIndex >= 0; bulletIndex -= 1) {
      const bullet = game.bullets[bulletIndex];
      bullet.x += bullet.vx * delta;
      bullet.y += bullet.vy * delta;
      bullet.life -= delta;

      if (
        bullet.life <= 0
        || bullet.y < -30
        || bullet.x < -30
        || bullet.x > viewport.width + 30
      ) {
        game.bullets.splice(bulletIndex, 1);
        continue;
      }

      for (const enemy of game.enemies) {
        if (enemy.state === 'dead' || enemy.hitFlash > 0.75) {
          continue;
        }
        if (bullet.hitIds?.has(enemy.id)) {
          continue;
        }

        const half = enemy.size * 0.58;
        if (
          Math.abs(bullet.x - enemy.x) <= half + bullet.radius
          && Math.abs(bullet.y - enemy.y) <= half + bullet.radius
        ) {
          damageEnemy(enemy, bullet.damage);
          bullet.hitIds?.add(enemy.id);
          if (bullet.pierce > 0) {
            bullet.pierce -= 1;
          } else {
            bullet.dead = true;
          }
          break;
        }
      }

      if (bullet.dead) {
        game.bullets.splice(bulletIndex, 1);
      }
    }
  }

  function damageEnemy(enemy, damage, options = {}) {
    if (enemy.state === 'dead') {
      return;
    }

    enemy.hp -= damage;
    enemy.hitFlash = 1;
    game.combo += 1;
    game.comboTimer = 1.75;
    if (!options.skipCharge) {
      game.bombCharge = Math.min(100, game.bombCharge + 0.18);
    }
    if (!options.silent) {
      spawnImpact(enemy.x, enemy.y, enemy.accent, 5);
      audio.hit();
    }

    if (enemy.hp <= 0) {
      killEnemy(enemy, options);
    }
  }

  function killEnemy(enemy, options = {}) {
    const multiplier = 1 + Math.min(2.4, Math.floor(game.combo / 10) * 0.2);
    const value = Math.round((70 + enemy.maxHp * 36) * multiplier);
    game.score += value;
    if (!options.skipCharge) {
      game.bombCharge = Math.min(100, game.bombCharge + 4.5);
    }
    enemy.state = 'dead';
    enemy.hp = 0;
    enemy.respawnTimer = randomBetween(2.2, 3.7);
    enemy.deathScale = 1;
    spawnExplosion(enemy.x, enemy.y, enemy.accent, 18, 0.9);
    addFloatingText(enemy.x, enemy.y - 14, `+${value}`, multiplier > 1 ? '#ffd166' : '#b9fbff');
    audio.explode();

    if (Math.random() < 0.26 && game.powerups.length < 10) {
      dropPowerup(enemy.x, enemy.y);
    }
  }

  function spawnEnemyBullet(enemy, extraAngle = 0, options = {}) {
    if (game.enemyBullets.length > 230) {
      return;
    }

    const targetAngle = Math.atan2(player.y - enemy.y, player.x - enemy.x);
    const angle = options.absoluteAngle ?? (targetAngle + extraAngle);
    const speed = options.speed ?? (176 + Math.min(84, game.wave * 6.2));
    game.enemyBullets.push({
      x: enemy.x,
      y: enemy.y + (options.offsetY ?? 10),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: options.radius ?? 4.2,
      damage: options.damage ?? 10,
      life: options.life ?? 5.5,
      phase: Math.random() * Math.PI * 2,
      age: 0,
      kind: options.kind || 'orb',
      color: options.color || '#ff5c8c',
      homing: options.homing || 0,
      turnRate: options.turnRate || 0
    });
  }

  function detonateEnemyProjectile(projectile) {
    const count = projectile.kind === 'bomb' ? 11 : 8;
    const color = projectile.kind === 'bomb' ? '#ff9b72' : '#ff6e9d';
    for (let index = 0; index < count; index += 1) {
      spawnEnemyBullet(
        { x: projectile.x, y: projectile.y },
        0,
        {
          absoluteAngle: (index / count) * Math.PI * 2 + Math.random() * 0.18,
          kind: projectile.kind === 'bomb' ? 'shard' : 'orb',
          color,
          speed: projectile.kind === 'bomb' ? 205 : 168,
          radius: 4,
          damage: projectile.kind === 'bomb' ? 8 : 7,
          life: 3.8
        }
      );
    }
    spawnShockwave(projectile.x, projectile.y, color, projectile.kind === 'bomb' ? 82 : 58);
    spawnExplosion(projectile.x, projectile.y, color, 10, 0.55);
  }

  function updateEnemyBullets(delta) {
    for (let index = game.enemyBullets.length - 1; index >= 0; index -= 1) {
      const bullet = game.enemyBullets[index];
      bullet.age += delta;
      if (
        (bullet.kind === 'mine' || bullet.kind === 'bomb')
        && bullet.age > (bullet.kind === 'mine' ? 1.8 : 2.25)
      ) {
        detonateEnemyProjectile(bullet);
        game.enemyBullets.splice(index, 1);
        continue;
      }
      if (bullet.homing > 0) {
        const desired = Math.atan2(player.y - bullet.y, player.x - bullet.x);
        const current = Math.atan2(bullet.vy, bullet.vx);
        let difference = ((desired - current + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        const maxTurn = bullet.turnRate * delta;
        difference = clamp(difference, -maxTurn, maxTurn);
        const angle = current + difference;
        const speed = Math.hypot(bullet.vx, bullet.vy);
        bullet.vx = Math.cos(angle) * speed;
        bullet.vy = Math.sin(angle) * speed;
      }

      const timeScale = player.slow > 0 ? 0.48 : 1;
      bullet.x += bullet.vx * timeScale * delta;
      bullet.y += bullet.vy * timeScale * delta;
      bullet.life -= delta;

      if (
        bullet.life <= 0
        || bullet.x < -40
        || bullet.x > viewport.width + 40
        || bullet.y < -40
        || bullet.y > viewport.height + 40
      ) {
        game.enemyBullets.splice(index, 1);
        continue;
      }

      const hitRadius = player.radius + bullet.radius;
      if (Math.hypot(bullet.x - player.x, bullet.y - player.y) <= hitRadius) {
        game.enemyBullets.splice(index, 1);
        if (bullet.kind === 'mine' || bullet.kind === 'bomb') {
          detonateEnemyProjectile(bullet);
          damagePlayer(18);
        } else {
          damagePlayer(bullet.damage);
        }
        spawnImpact(bullet.x, bullet.y, '#ff6e9d', 8);
      }
    }
  }

  function fireEnemyAttack(enemy) {
    const attack = enemy.attackType || 'aimed';
    audio.enemyShot();

    if (attack === 'fan') {
      const angles = [-0.28, -0.14, 0, 0.14, 0.28];
      for (const angle of angles) {
        spawnEnemyBullet(enemy, angle, {
          kind: 'wave',
          color: '#ffb45f',
          speed: 188,
          radius: 4.6
        });
      }
      return;
    }

    if (attack === 'ring') {
      const count = game.wave >= 5 ? 9 : 7;
      const offset = Math.random() * Math.PI * 2;
      for (let index = 0; index < count; index += 1) {
        spawnEnemyBullet(enemy, 0, {
          absoluteAngle: offset + (index / count) * Math.PI * 2,
          kind: 'ring',
          color: '#ff6ea9',
          speed: 142 + game.wave * 3,
          radius: 4.3,
          damage: 8
        });
      }
      if (game.wave >= 3 || Math.random() < 0.35) {
        spawnEnemyBullet(enemy, 0, {
          absoluteAngle: offset,
          kind: 'mine',
          color: '#ff4f8b',
          speed: 56,
          radius: 6,
          damage: 0,
          life: 5.2
        });
      }
      return;
    }

    if (attack === 'beam') {
      spawnEnemyBullet(enemy, 0, {
        kind: 'beam',
        color: '#75f5ff',
        speed: 390,
        radius: 5.2,
        damage: 14,
        life: 3.4
      });
      return;
    }

    if (attack === 'homing') {
      spawnEnemyBullet(enemy, 0, {
        kind: 'missile',
        color: '#ffd166',
        speed: 138,
        radius: 5,
        damage: 13,
        homing: 1,
        turnRate: 1.55,
        life: 6.8
      });
      if (game.wave >= 5) {
        spawnEnemyBullet(enemy, 0.18, {
          kind: 'missile',
          color: '#ffd166',
          speed: 132,
          radius: 5,
          damage: 11,
          homing: 1,
          turnRate: 1.4,
          life: 6.8
        });
      }
      return;
    }

    spawnEnemyBullet(enemy, 0, {
      kind: 'orb',
      color: '#ff5c8c',
      speed: 198 + Math.min(68, game.wave * 5),
      radius: 4.2,
      damage: 10
    });
    if (game.wave >= 4) {
      spawnEnemyBullet(enemy, 0.16, {
        kind: 'orb',
        color: '#ff5c8c',
        speed: 198 + Math.min(68, game.wave * 5),
        radius: 4.2,
        damage: 10
      });
    }
    if (game.wave >= 5) {
      spawnEnemyBullet(enemy, 0, {
        kind: 'bomb',
        color: '#ff7d5f',
        speed: 118,
        radius: 7,
        damage: 0,
        life: 5
      });
    }
  }

  function updateEnemyFire(delta) {
    game.enemyFireTimer -= delta;
    if (game.enemyFireTimer > 0) {
      return;
    }

    const active = game.enemies.filter((enemy) => enemy.state !== 'dead');
    if (!active.length) {
      game.enemyFireTimer = 0.8;
      return;
    }

    const shotCount = 1 + (game.wave >= 4 ? 1 : 0);
    for (let shot = 0; shot < shotCount; shot += 1) {
      const enemy = active[Math.floor(Math.random() * active.length)];
      fireEnemyAttack(enemy);
      spawnImpact(enemy.x, enemy.y, enemy.accent, 3);
    }

    const baseInterval = Math.max(0.26, 0.92 - game.wave * 0.055);
    game.enemyFireTimer = baseInterval * randomBetween(0.82, 1.18);
  }

  function damagePlayer(amount) {
    if (player.invulnerable > 0 || mode !== 'playing') {
      return;
    }

    if (player.shield > 0) {
      player.shield = 0;
      player.invulnerable = 0.7;
      game.shake = 10;
      spawnShockwave(player.x, player.y, '#78f6c4', 70);
      showToast('护盾已破碎');
      audio.damage();
      return;
    }

    player.hp = Math.max(0, player.hp - amount);
    player.invulnerable = 1.05;
    game.combo = 0;
    game.comboTimer = 0;
    game.shake = 13;
    spawnImpact(player.x, player.y, '#ff6e9d', 18);
    updateHud(true);
    audio.damage();
  }

  function dropPowerup(x, y) {
    const types = [
      'rapid', 'spread', 'shield', 'repair', 'pierce', 'wing',
      'slow', 'bomb', 'laser', 'missiles', 'tesla', 'overdrive'
    ];
    const type = types[Math.floor(Math.random() * types.length)];
    game.powerups.push({
      x,
      y,
      type,
      vy: randomBetween(42, 62),
      phase: Math.random() * Math.PI * 2,
      age: 0,
      radius: 14
    });
  }

  function updatePowerups(delta) {
    for (let index = game.powerups.length - 1; index >= 0; index -= 1) {
      const powerup = game.powerups[index];
      powerup.age += delta;
      powerup.y += powerup.vy * delta;
      powerup.x += Math.sin(powerup.age * 2.4 + powerup.phase) * 18 * delta;

      if (powerup.y > viewport.height + 30) {
        game.powerups.splice(index, 1);
        continue;
      }

      if (Math.hypot(powerup.x - player.x, powerup.y - player.y) < 31) {
        applyPowerup(powerup.type);
        spawnImpact(powerup.x, powerup.y, '#ffd166', 14);
        game.powerups.splice(index, 1);
      }
    }
  }

  function applyPowerup(type) {
    if (type === 'rapid') {
      player.rapid = Math.max(player.rapid, 10);
      showToast('射速强化');
    } else if (type === 'spread') {
      player.spread = Math.max(player.spread, 9);
      player.weaponLevel = Math.min(3, player.weaponLevel + 1);
      showToast(`散射升级 · LV ${player.weaponLevel}`);
    } else if (type === 'shield') {
      player.shield = Math.max(player.shield, 9);
      showToast('能量护盾上线');
    } else if (type === 'repair') {
      const repaired = Math.round(player.maxHp * 0.2);
      player.hp = Math.min(player.maxHp, player.hp + repaired);
      showToast(`机体修复 +${repaired}`);
    } else if (type === 'pierce') {
      player.pierce = Math.max(player.pierce, 10);
      showToast('穿透弹上线');
    } else if (type === 'wing') {
      player.wing = Math.max(player.wing, 12);
      showToast('僚机编队加入');
    } else if (type === 'slow') {
      player.slow = Math.max(player.slow, 8);
      showToast('弹幕减速启动');
    } else if (type === 'bomb') {
      game.bombCharge = Math.min(100, game.bombCharge + 55);
      showToast('炸弹充能 +55');
    } else if (type === 'laser') {
      player.laser = Math.max(player.laser, 9);
      player.overdrive = Math.max(player.overdrive, 5);
      showToast('激光炮展开');
    } else if (type === 'missiles') {
      player.missiles = Math.max(player.missiles, 11);
      player.missileCooldown = 0;
      showToast('追踪导弹舱上线');
    } else if (type === 'tesla') {
      player.tesla = Math.max(player.tesla, 9);
      player.teslaCooldown = 0;
      showToast('特斯拉电弧充能');
    } else if (type === 'overdrive') {
      player.overdrive = Math.max(player.overdrive, 10);
      showToast('机体超载变身');
    }
    game.score += 100;
    audio.powerup();
    updateHud(true);
  }

  function triggerBomb() {
    if (game.bombCharge < 100) {
      return;
    }

    game.bombCharge = 0;
    player.invulnerable = Math.max(player.invulnerable, 1.25);
    game.shake = 26;
    spawnShockwave(player.x, player.y, '#ffd166', Math.max(viewport.width, viewport.height) * 0.82);
    audio.bomb();

    for (const enemy of game.enemies) {
      if (enemy.state !== 'dead') {
        damageEnemy(enemy, 7, { skipCharge: true });
      }
    }

    for (const bullet of game.enemyBullets) {
      addParticle({
        x: bullet.x,
        y: bullet.y,
        vx: randomBetween(-100, 100),
        vy: randomBetween(-100, 100),
        life: 0.5,
        maxLife: 0.5,
        size: randomBetween(1, 3),
        color: '#ffd166',
        kind: 'spark'
      });
    }
    game.enemyBullets.length = 0;
    updateHud(true);
  }

  function updateCombo(delta) {
    if (game.combo <= 0) {
      return;
    }

    game.comboTimer -= delta;
    if (game.comboTimer <= 0) {
      game.combo = 0;
      game.comboTimer = 0;
    }
  }

  function spawnImpact(x, y, color, count = 8) {
    for (let index = 0; index < count; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = randomBetween(45, 220);
      addParticle({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: randomBetween(0.18, 0.48),
        maxLife: 0.48,
        size: randomBetween(0.8, 2.4),
        color,
        kind: 'spark'
      });
    }
  }

  function spawnExplosion(x, y, color, count = 22, scale = 1) {
    for (let index = 0; index < count; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = randomBetween(55, 330) * scale;
      addParticle({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: randomBetween(0.28, 0.82) * scale,
        maxLife: 0.82 * scale,
        size: randomBetween(1, 4.4) * scale,
        color: Math.random() < 0.25 ? '#ffffff' : color,
        kind: 'spark'
      });
    }
    spawnShockwave(x, y, color, 46 * scale);
  }

  function spawnWarp(x, y, color) {
    for (let index = 0; index < 11; index += 1) {
      const angle = (index / 11) * Math.PI * 2;
      addParticle({
        x: x + Math.cos(angle) * 22,
        y: y + Math.sin(angle) * 22,
        vx: Math.cos(angle) * -36,
        vy: Math.sin(angle) * -36,
        life: 0.38,
        maxLife: 0.38,
        size: 1.7,
        color,
        kind: 'spark'
      });
    }
  }

  function addParticle(particle) {
    if (game.particles.length > 280) {
      game.particles.shift();
    }
    game.particles.push(particle);
  }

  function spawnShockwave(x, y, color, maxRadius) {
    game.shockwaves.push({
      x,
      y,
      color,
      radius: 4,
      maxRadius,
      life: 0.48,
      maxLife: 0.48
    });
  }

  function addFloatingText(x, y, text, color) {
    game.floatingTexts.push({
      x,
      y,
      text,
      color,
      life: 0.8,
      maxLife: 0.8
    });
  }

  function updateParticles(delta) {
    for (let index = game.particles.length - 1; index >= 0; index -= 1) {
      const particle = game.particles[index];
      particle.life -= delta;
      if (particle.life <= 0) {
        game.particles.splice(index, 1);
        continue;
      }

      particle.x += particle.vx * delta;
      particle.y += particle.vy * delta;
      particle.vx *= Math.pow(0.16, delta);
      particle.vy *= Math.pow(0.16, delta);
    }
  }

  function updateShockwaves(delta) {
    for (let index = game.shockwaves.length - 1; index >= 0; index -= 1) {
      const shockwave = game.shockwaves[index];
      shockwave.life -= delta;
      const progress = 1 - shockwave.life / shockwave.maxLife;
      shockwave.radius = lerp(4, shockwave.maxRadius, easeOutCubic(progress));
      if (shockwave.life <= 0) {
        game.shockwaves.splice(index, 1);
      }
    }
  }

  function updateFloatingTexts(delta) {
    for (let index = game.floatingTexts.length - 1; index >= 0; index -= 1) {
      const text = game.floatingTexts[index];
      text.life -= delta;
      text.y -= 34 * delta;
      if (text.life <= 0) {
        game.floatingTexts.splice(index, 1);
      }
    }
  }

  function updateHud(force) {
    const score = padScore(game.score);
    if (force || ui.score.textContent !== score) {
      ui.score.textContent = score;
    }

    const wave = String(game.wave).padStart(2, '0');
    if (force || ui.wave.textContent !== wave) {
      ui.wave.textContent = wave;
    }

    const wavePercent = clamp(game.waveElapsed / game.waveDuration, 0, 1) * 100;
    ui.waveProgress.style.width = `${wavePercent.toFixed(1)}%`;

    const hullPercent = clamp(player.hp / player.maxHp, 0, 1) * 100;
    ui.hullValue.style.width = `${hullPercent}%`;
    ui.hullValue.style.background = hullPercent < 35
      ? 'linear-gradient(90deg, #ff6d7f, #ffb36a)'
      : 'linear-gradient(90deg, #78f6c4, #49ddf9)';
    ui.hullText.textContent = String(Math.ceil(player.hp));

    ui.combo.textContent = game.combo > 1
      ? `x${game.combo} COMBO · ${Math.round((1 + Math.min(2.4, Math.floor(game.combo / 10) * 0.2)) * 100)}%`
      : '';

    const form = playerForm();
    ui.formStatus.textContent = form.name;
    ui.formStatus.style.color = form.color;
    ui.formStatus.style.textShadow = `0 0 10px ${rgba(form.color, 0.58)}`;

    const bombPercent = clamp(game.bombCharge, 0, 100);
    ui.bombFill.style.width = `${bombPercent}%`;
    ui.bombMeter.classList.toggle('ready', bombPercent >= 100);
    ui.bombReady.textContent = bombPercent >= 100 ? '就绪' : `${Math.floor(bombPercent)}%`;
  }

  function drawBackground() {
    if (game.showArena) {
      ctx.fillStyle = 'rgba(1, 7, 11, 0.30)';
      ctx.fillRect(0, 0, viewport.width, viewport.height);

      const topGradient = ctx.createLinearGradient(0, 0, 0, 180);
      topGradient.addColorStop(0, 'rgba(2, 14, 19, 0.44)');
      topGradient.addColorStop(1, 'rgba(2, 14, 19, 0)');
      ctx.fillStyle = topGradient;
      ctx.fillRect(0, 0, viewport.width, 180);
    }

    for (const star of ambient) {
      const alpha = star.alpha * (mode === 'playing' ? 1 : 0.55);
      ctx.fillStyle = `rgba(169, 242, 255, ${alpha})`;
      ctx.fillRect(star.x, star.y, star.size, star.size * 2.2);
    }

    ctx.strokeStyle = 'rgba(127, 232, 250, 0.035)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = 80; y < viewport.height; y += 92) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(viewport.width, y + 0.5);
    }
    ctx.stroke();
  }

  function drawFormationLines() {
    if (FORMATION_KEYS[game.formationPattern] === 'sphere') {
      ctx.strokeStyle = 'rgba(104, 229, 250, 0.055)';
      ctx.beginPath();
      for (let index = 0; index < game.enemies.length; index += 7) {
        const enemy = game.enemies[index];
        if (enemy.state === 'dead') {
          continue;
        }
        ctx.moveTo(enemy.x, enemy.y);
        ctx.lineTo(viewport.width / 2, Math.min(viewport.height * 0.32, 340));
      }
      ctx.stroke();
      return;
    }

    ctx.strokeStyle = 'rgba(104, 229, 250, 0.035)';
    ctx.beginPath();
    for (let index = 0; index < game.enemies.length; index += 9) {
      const enemy = game.enemies[index];
      if (enemy.state === 'dead') {
        continue;
      }
      ctx.moveTo(enemy.x, enemy.y + 20);
      ctx.lineTo(enemy.x, enemy.y + 54);
    }
    ctx.stroke();
  }

  function drawEnemies() {
    for (const enemy of game.enemies) {
      drawEnemy(enemy);
    }
  }

  function drawEnemy(enemy) {
    if (enemy.state === 'dead' && enemy.deathScale <= 0.02) {
      return;
    }

    const scale = enemy.state === 'diving' ? 1.13 : 1;
    const visibleScale = enemy.state === 'dead' ? enemy.deathScale : enemy.enterDelay > 0 ? 1 : 1;
    const size = enemy.size;
    const alpha = enemy.state === 'dead' ? clamp(enemy.deathScale, 0, 1) : 1;
    ctx.save();
    ctx.translate(enemy.x, enemy.y);
    ctx.scale(scale * visibleScale, scale * visibleScale);
    ctx.globalAlpha = alpha;

    drawEnemyAttackAura(enemy, size);

    if (enemy.attackSwitchFlash > 0) {
      const meta = ATTACK_LABELS[enemy.attackType] || ATTACK_LABELS.aimed;
      ctx.strokeStyle = rgba(meta.color, enemy.attackSwitchFlash * 0.72);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, size * (0.7 + (1 - enemy.attackSwitchFlash) * 0.45), 0, Math.PI * 2);
      ctx.stroke();
    }
    const iconGlow = ctx.createRadialGradient(0, 0, size * 0.08, 0, 0, size * 0.82);
    iconGlow.addColorStop(0, rgba(enemy.accent, 0.16));
    iconGlow.addColorStop(1, rgba(enemy.accent, 0));
    ctx.fillStyle = iconGlow;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.82, 0, Math.PI * 2);
    ctx.fill();

    if (enemy.state === 'diving') {
      const trailGradient = ctx.createLinearGradient(0, -size, 0, -size - 28);
      trailGradient.addColorStop(0, rgba(enemy.accent, 0.26));
      trailGradient.addColorStop(1, rgba(enemy.accent, 0));
      ctx.fillStyle = trailGradient;
      ctx.fillRect(-4, -size - 28, 8, 28);
    }

    if (enemy.image) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(enemy.image, -size / 2, -size / 2, size, size);
    } else {
      drawSystemIcon(enemy, size);
    }

    if (enemy.hitFlash > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255, 255, 255, ${enemy.hitFlash * 0.42})`;
      ctx.fillRect(-size / 2, -size / 2, size, size);
      ctx.globalCompositeOperation = 'source-over';
    }

    const width = 52;
    ctx.fillStyle = 'rgba(4, 15, 19, 0.86)';
    ctx.fillRect(-width / 2, size / 2 + 4, width, 3);
    ctx.fillStyle = enemy.accent;
    ctx.fillRect(-width / 2, size / 2 + 4, width * clamp(enemy.hp / enemy.maxHp, 0, 1), 3);

    ctx.font = '10px "Microsoft YaHei UI", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0, 7, 10, 0.84)';
    ctx.strokeText(enemy.shortLabel, 0, size / 2 + 11);
    ctx.fillStyle = enemy.state === 'diving' ? '#ffffff' : 'rgba(226, 249, 252, 0.86)';
    ctx.fillText(enemy.shortLabel, 0, size / 2 + 11);
    ctx.restore();
  }

  function drawEnemyAttackAura(enemy, size) {
    const color = rgba(enemy.accent, enemy.state === 'diving' ? 0.9 : 0.48);
    const radius = size * 0.72;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();

    if (enemy.attackType === 'ring') {
      ctx.arc(0, 0, radius + 3, 0, Math.PI * 2);
      for (let side = 0; side < 4; side += 1) {
        const angle = side * Math.PI / 2;
        ctx.moveTo(Math.cos(angle) * (radius + 1), Math.sin(angle) * (radius + 1));
        ctx.lineTo(Math.cos(angle) * (radius + 7), Math.sin(angle) * (radius + 7));
      }
    } else if (enemy.attackType === 'fan') {
      for (let side = -1; side <= 1; side += 1) {
        ctx.moveTo(side * 11, -radius - 2);
        ctx.lineTo(side * 5, -radius + 7);
        ctx.lineTo(side * 17, -radius + 7);
        ctx.closePath();
      }
    } else if (enemy.attackType === 'beam') {
      ctx.moveTo(-radius - 9, -5);
      ctx.lineTo(-radius - 2, 0);
      ctx.lineTo(-radius - 9, 5);
      ctx.moveTo(radius + 9, -5);
      ctx.lineTo(radius + 2, 0);
      ctx.lineTo(radius + 9, 5);
    } else if (enemy.attackType === 'homing') {
      ctx.arc(0, 0, radius + 3, 0, Math.PI * 2);
      ctx.moveTo(0, -radius - 10);
      ctx.lineTo(5, -radius - 2);
      ctx.lineTo(-5, -radius - 2);
      ctx.closePath();
    } else {
      const arm = 7;
      ctx.moveTo(-radius, -radius + arm);
      ctx.lineTo(-radius, -radius);
      ctx.lineTo(-radius + arm, -radius);
      ctx.moveTo(radius - arm, -radius);
      ctx.lineTo(radius, -radius);
      ctx.lineTo(radius, -radius + arm);
      ctx.moveTo(radius, radius - arm);
      ctx.lineTo(radius, radius);
      ctx.lineTo(radius - arm, radius);
      ctx.moveTo(-radius + arm, radius);
      ctx.lineTo(-radius, radius);
      ctx.lineTo(-radius, radius - arm);
    }
    ctx.stroke();

    const meta = ATTACK_LABELS[enemy.attackType] || ATTACK_LABELS.aimed;
    ctx.font = '700 8px "Microsoft YaHei UI", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = meta.color;
    ctx.fillText(meta.glyph, radius - 1, -radius - 2);
  }

  function drawSystemIcon(enemy, size) {
    const label = enemy.label.toLowerCase();
    const scale = size / 32;
    ctx.save();
    ctx.scale(scale, scale);

    if (label.includes('回收站') || label.includes('recycle')) {
      ctx.strokeStyle = '#cdeff2';
      ctx.fillStyle = 'rgba(91, 208, 225, 0.18)';
      ctx.lineWidth = 1.4;
      roundedRectPath(-8, -7, 16, 20, 3);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-10, -9);
      ctx.lineTo(10, -9);
      ctx.moveTo(-4, -12);
      ctx.lineTo(4, -12);
      ctx.moveTo(-3, -3);
      ctx.lineTo(-2, 9);
      ctx.moveTo(3, -3);
      ctx.lineTo(2, 9);
      ctx.stroke();
    } else if (label.includes('此电脑') || label.includes('this pc') || label.includes('computer')) {
      ctx.strokeStyle = '#bfefff';
      ctx.fillStyle = 'rgba(73, 221, 249, 0.17)';
      ctx.lineWidth = 1.5;
      roundedRectPath(-12, -10, 24, 17, 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, 7);
      ctx.lineTo(0, 12);
      ctx.moveTo(-6, 13);
      ctx.lineTo(6, 13);
      ctx.stroke();
    } else if (label.includes('网络') || label.includes('network')) {
      ctx.strokeStyle = '#a9edff';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.ellipse(0, 0, 4.6, 11, 0, 0, Math.PI * 2);
      ctx.moveTo(-11, 0);
      ctx.lineTo(11, 0);
      ctx.moveTo(-9.5, -5);
      ctx.lineTo(9.5, -5);
      ctx.moveTo(-9.5, 5);
      ctx.lineTo(9.5, 5);
      ctx.stroke();
    } else if (enemy.type === 'folder') {
      ctx.fillStyle = 'rgba(255, 209, 102, 0.26)';
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-12, -9);
      ctx.lineTo(-2, -9);
      ctx.lineTo(1, -5);
      ctx.lineTo(12, -5);
      ctx.lineTo(12, 11);
      ctx.lineTo(-12, 11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(111, 232, 250, 0.16)';
      ctx.strokeStyle = '#a4effa';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-8, -12);
      ctx.lineTo(4, -12);
      ctx.lineTo(10, -6);
      ctx.lineTo(10, 12);
      ctx.lineTo(-8, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(4, -12);
      ctx.lineTo(4, -6);
      ctx.lineTo(10, -6);
      ctx.stroke();
    }

    ctx.restore();
  }

  function roundedRectPath(x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function drawPlayerBullets() {
    ctx.save();
    for (const bullet of game.bullets) {
      const tailX = bullet.x - bullet.vx * 0.016;
      const tailY = bullet.y - bullet.vy * 0.016;
      const bulletColor = bullet.overdrive
        ? '#ffd166'
        : bullet.wingShot
          ? '#78f6c4'
          : bullet.pierce > 0
            ? '#c2ff78'
            : '#52e5ff';
      ctx.strokeStyle = rgba(bulletColor, 0.42);
      ctx.lineWidth = bullet.overdrive ? 7 : 5;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(bullet.x, bullet.y);
      ctx.stroke();
      ctx.strokeStyle = bullet.overdrive ? '#fff4b8' : rgba(bulletColor, 0.98);
      ctx.lineWidth = bullet.overdrive ? 2.2 : 1.6;
      ctx.beginPath();
      ctx.moveTo(tailX + (bullet.x - tailX) * 0.35, tailY + (bullet.y - tailY) * 0.35);
      ctx.lineTo(bullet.x, bullet.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPlayerLaser() {
    if (player.laser <= 0 || mode !== 'playing') {
      return;
    }

    const width = player.overdrive > 0 ? 20 : 14;
    const pulse = 0.82 + Math.sin(game.elapsed * 26) * 0.12;
    const endY = -20;
    const beam = ctx.createLinearGradient(0, player.y, 0, endY);
    beam.addColorStop(0, `rgba(234, 255, 255, ${pulse})`);
    beam.addColorStop(0.45, `rgba(111, 232, 255, ${0.82 * pulse})`);
    beam.addColorStop(1, 'rgba(111, 232, 255, 0.08)');
    ctx.save();
    ctx.strokeStyle = `rgba(111, 232, 255, ${0.2 * pulse})`;
    ctx.lineWidth = width * 2.7;
    ctx.beginPath();
    ctx.moveTo(player.x, player.y - 24);
    ctx.lineTo(player.x, endY);
    ctx.stroke();
    ctx.strokeStyle = beam;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.strokeStyle = `rgba(239, 255, 255, ${0.92 * pulse})`;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  function drawPlayerMissiles() {
    for (const missile of game.playerMissiles) {
      const angle = Math.atan2(missile.vy, missile.vx) + Math.PI / 2;
      ctx.save();
      ctx.translate(missile.x, missile.y);
      ctx.rotate(angle);
      ctx.fillStyle = '#ffb36a';
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(5, 6);
      ctx.lineTo(0, 3);
      ctx.lineTo(-5, 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 220, 150, 0.7)';
      ctx.beginPath();
      ctx.arc(0, 8, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawPlayerArcs() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const arc of game.arcs) {
      const alpha = clamp(arc.life / arc.maxLife, 0, 1);
      const dx = arc.toX - arc.fromX;
      const dy = arc.toY - arc.fromY;
      const length = Math.hypot(dx, dy);
      const normalX = length > 0 ? -dy / length : 0;
      const normalY = length > 0 ? dx / length : 0;
      ctx.strokeStyle = `rgba(198, 184, 255, ${alpha * 0.9})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(arc.fromX, arc.fromY);
      const segments = 7;
      for (let segment = 1; segment < segments; segment += 1) {
        const progress = segment / segments;
        const offset = Math.sin(arc.seed + segment * 4.7) * 14 * Math.sin(progress * Math.PI);
        ctx.lineTo(
          lerp(arc.fromX, arc.toX, progress) + normalX * offset,
          lerp(arc.fromY, arc.toY, progress) + normalY * offset
        );
      }
      ctx.lineTo(arc.toX, arc.toY);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawEnemyBullets() {
    ctx.save();
    for (const bullet of game.enemyBullets) {
      const tailX = bullet.x - bullet.vx * 0.04;
      const tailY = bullet.y - bullet.vy * 0.04;
      const angle = Math.atan2(bullet.vy, bullet.vx);
      const color = bullet.color || '#ff5c8c';

      ctx.strokeStyle = rgba(color, 0.18);
      ctx.lineWidth = bullet.kind === 'beam' ? 12 : 6;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(bullet.x, bullet.y);
      ctx.stroke();

      ctx.save();
      ctx.translate(bullet.x, bullet.y);
      ctx.rotate(angle);
      ctx.shadowColor = color;
      ctx.shadowBlur = 9;
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 1.4;

      if (bullet.kind === 'shard') {
        ctx.beginPath();
        ctx.moveTo(bullet.radius * 2.2, 0);
        ctx.lineTo(-bullet.radius, bullet.radius);
        ctx.lineTo(-bullet.radius * 0.4, 0);
        ctx.lineTo(-bullet.radius, -bullet.radius);
        ctx.closePath();
        ctx.fill();
      } else if (bullet.kind === 'ring') {
        ctx.beginPath();
        ctx.arc(0, 0, bullet.radius + 1.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = rgba(color, 0.72);
        ctx.beginPath();
        ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (bullet.kind === 'beam') {
        const beamGradient = ctx.createLinearGradient(-18, 0, 10, 0);
        beamGradient.addColorStop(0, rgba(color, 0));
        beamGradient.addColorStop(0.48, color);
        beamGradient.addColorStop(1, '#ffffff');
        ctx.fillStyle = beamGradient;
        ctx.fillRect(-18, -2.2, 28, 4.4);
      } else if (bullet.kind === 'missile') {
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-6, 5);
        ctx.lineTo(-2, 0);
        ctx.lineTo(-6, -5);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = rgba(color, 0.5);
        ctx.beginPath();
        ctx.arc(-10, 0, 3.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (bullet.kind === 'mine') {
        ctx.rotate(bullet.age * 2.2);
        ctx.beginPath();
        for (let spike = 0; spike < 8; spike += 1) {
          const spikeAngle = (spike / 8) * Math.PI * 2;
          ctx.moveTo(Math.cos(spikeAngle) * 4, Math.sin(spikeAngle) * 4);
          ctx.lineTo(Math.cos(spikeAngle) * 10, Math.sin(spikeAngle) * 10);
        }
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (bullet.kind === 'bomb') {
        const pulse = 1 + Math.sin(bullet.age * 12) * 0.18;
        ctx.beginPath();
        ctx.arc(0, 0, bullet.radius * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fff1c7';
        ctx.beginPath();
        ctx.moveTo(0, -bullet.radius);
        ctx.quadraticCurveTo(8, -12, 2, -16);
        ctx.stroke();
      } else if (bullet.kind === 'wave') {
        ctx.beginPath();
        ctx.arc(0, 0, bullet.radius + 2.5, -1.05, 1.05);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, bullet.radius + 2.5, Math.PI - 1.05, Math.PI + 1.05);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, bullet.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff2f6';
        ctx.beginPath();
        ctx.arc(0, 0, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
    ctx.restore();
  }

  function drawPowerups() {
    for (const powerup of game.powerups) {
      const meta = POWERUP_META[powerup.type] || POWERUP_META.repair;
      const color = meta.color;

      ctx.save();
      ctx.translate(powerup.x, powerup.y);
      ctx.rotate(game.elapsed * 0.8);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();

      if (meta.shape === 'circle') {
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
      } else if (meta.shape === 'diamond') {
        ctx.moveTo(0, -15);
        ctx.lineTo(15, 0);
        ctx.lineTo(0, 15);
        ctx.lineTo(-15, 0);
        ctx.closePath();
      } else if (meta.shape === 'triangle') {
        ctx.moveTo(0, -15);
        ctx.lineTo(14, 10);
        ctx.lineTo(-14, 10);
        ctx.closePath();
      } else {
        for (let side = 0; side < 6; side += 1) {
          const angle = (side / 6) * Math.PI * 2 - Math.PI / 2;
          const x = Math.cos(angle) * 14;
          const y = Math.sin(angle) * 14;
          if (side === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.closePath();
      }
      ctx.stroke();
      ctx.fillStyle = rgba(color, 0.13);
      ctx.fill();
      ctx.rotate(-game.elapsed * 0.8);
      ctx.fillStyle = color;
      ctx.font = '700 10px "Microsoft YaHei UI", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(meta.glyph, 0, 0.5);
      ctx.restore();
    }
  }

  function drawPlayer() {
    if (player.hp <= 0) {
      return;
    }

    if (player.invulnerable > 0 && Math.floor(player.invulnerable * 14) % 2 === 0) {
      return;
    }

    ctx.save();
    ctx.translate(player.x, player.y);
    const form = playerForm();

    const glow = ctx.createRadialGradient(0, 8, 2, 0, 8, 38);
    glow.addColorStop(0, rgba(form.color, 0.24));
    glow.addColorStop(1, rgba(form.color, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 8, 38, 0, Math.PI * 2);
    ctx.fill();

    const flame = 12 + Math.sin(player.engineTick * 28) * 5;
    const flameGradient = ctx.createLinearGradient(0, 12, 0, 12 + flame);
    flameGradient.addColorStop(0, '#fff6c7');
    flameGradient.addColorStop(0.4, form.color);
    flameGradient.addColorStop(1, rgba(form.color, 0));
    ctx.fillStyle = flameGradient;
    ctx.beginPath();
    ctx.moveTo(-4, 11);
    ctx.lineTo(0, 12 + flame);
    ctx.lineTo(4, 11);
    ctx.closePath();
    ctx.fill();

    ctx.shadowColor = form.color;
    ctx.shadowBlur = 16;
    ctx.fillStyle = form.accent;
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(6, -8);
    ctx.lineTo(20, 12);
    ctx.lineTo(8, 9);
    ctx.lineTo(5, 17);
    ctx.lineTo(0, 12);
    ctx.lineTo(-5, 17);
    ctx.lineTo(-8, 9);
    ctx.lineTo(-20, 12);
    ctx.lineTo(-6, -8);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.fillStyle = form.color;
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(4, -1);
    ctx.lineTo(0, 7);
    ctx.lineTo(-4, -1);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = rgba(form.accent, 0.92);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(0, 10);
    ctx.stroke();

    if (form.key === 'laser') {
      ctx.strokeStyle = '#bff7ff';
      ctx.fillStyle = 'rgba(111, 232, 255, 0.3)';
      ctx.lineWidth = 2;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 13, -5);
        ctx.lineTo(side * 20, -28);
        ctx.lineTo(side * 24, -25);
        ctx.lineTo(side * 18, 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#eaffff';
        ctx.fillRect(side * 20 - 1.5, -30, 3, 9);
        ctx.fillStyle = 'rgba(111, 232, 255, 0.3)';
      }
    } else if (form.key === 'missile') {
      for (const side of [-1, 1]) {
        ctx.fillStyle = 'rgba(255, 157, 92, 0.34)';
        ctx.strokeStyle = '#ffd0a0';
        ctx.lineWidth = 1;
        roundedRectPath(side * 27 - 7, -8, 14, 24, 4);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffe7c4';
        for (let missile = 0; missile < 2; missile += 1) {
          ctx.beginPath();
          ctx.moveTo(side * 27, -5 + missile * 8);
          ctx.lineTo(side * 30, 1 + missile * 8);
          ctx.lineTo(side * 24, 1 + missile * 8);
          ctx.closePath();
          ctx.fill();
        }
      }
    } else if (form.key === 'overdrive') {
      ctx.fillStyle = 'rgba(255, 121, 184, 0.3)';
      ctx.strokeStyle = '#ffd1e5';
      ctx.lineWidth = 1.4;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 10, -7);
        ctx.lineTo(side * 34, 7);
        ctx.lineTo(side * 21, 16);
        ctx.lineTo(side * 7, 9);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = '#fff0a8';
      ctx.beginPath();
      ctx.arc(0, -2, 5, 0, Math.PI * 2);
      ctx.fill();
    } else if (form.key === 'pierce') {
      ctx.strokeStyle = '#eaffc8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-7, -13);
      ctx.lineTo(-3, -30);
      ctx.moveTo(7, -13);
      ctx.lineTo(3, -30);
      ctx.stroke();
    }

    if (player.wing > 0) {
      ctx.strokeStyle = 'rgba(120, 246, 196, 0.36)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-8, -4);
      ctx.lineTo(-31, 3);
      ctx.moveTo(8, -4);
      ctx.lineTo(31, 3);
      ctx.stroke();

      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * 35, 3);
        ctx.fillStyle = '#d9fff3';
        ctx.strokeStyle = '#78f6c4';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, -9);
        ctx.lineTo(6, 7);
        ctx.lineTo(0, 4);
        ctx.lineTo(-6, 7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    if (player.shield > 0) {
      ctx.strokeStyle = `rgba(120, 246, 196, ${0.58 + Math.sin(game.elapsed * 5) * 0.16})`;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 31, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (keys.has('ShiftLeft') || keys.has('ShiftRight')) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, player.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ff5f8f';
      ctx.beginPath();
      ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawInputReticle() {
    if (!pointer.active || mode !== 'playing') {
      return;
    }

    const color = pointer.down ? '#ffd166' : '#9cf5ff';
    const radius = 11 + pointer.activity * 4;

    ctx.save();
    if (Math.hypot(pointer.x - player.x, pointer.y - player.y) > 42) {
      ctx.strokeStyle = rgba(color, 0.12);
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 7]);
      ctx.beginPath();
      ctx.moveTo(player.x, player.y);
      ctx.lineTo(pointer.x, pointer.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.translate(pointer.x, pointer.y);
    ctx.strokeStyle = rgba(color, pointer.down ? 0.92 : 0.72);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    for (let side = 0; side < 4; side += 1) {
      const angle = side * Math.PI / 2;
      const inner = radius + 4;
      const outer = radius + (pointer.down ? 11 : 8);
      ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
      ctx.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
    }
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, pointer.down ? 2.4 : 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawParticles() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const particle of game.particles) {
      const alpha = clamp(particle.life / particle.maxLife, 0, 1);
      ctx.fillStyle = rgba(particle.color, alpha);
      if (particle.kind === 'spark') {
        const speed = Math.hypot(particle.vx, particle.vy);
        const length = clamp(speed * 0.028, 2, 11);
        const directionX = speed > 0 ? particle.vx / speed : 0;
        const directionY = speed > 0 ? particle.vy / speed : 0;
        ctx.strokeStyle = rgba(particle.color, alpha);
        ctx.lineWidth = particle.size;
        ctx.beginPath();
        ctx.moveTo(particle.x, particle.y);
        ctx.lineTo(particle.x - directionX * length, particle.y - directionY * length);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawShockwaves() {
    ctx.save();
    for (const shockwave of game.shockwaves) {
      const alpha = clamp(shockwave.life / shockwave.maxLife, 0, 1);
      ctx.strokeStyle = rgba(shockwave.color, alpha * 0.6);
      ctx.lineWidth = 2 + alpha * 2;
      ctx.beginPath();
      ctx.arc(shockwave.x, shockwave.y, shockwave.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawFloatingTexts() {
    ctx.save();
    ctx.font = '700 11px "Bahnschrift", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    for (const text of game.floatingTexts) {
      const alpha = clamp(text.life / text.maxLife, 0, 1);
      ctx.fillStyle = rgba(text.color, alpha);
      ctx.fillText(text.text, text.x, text.y);
    }
    ctx.restore();
  }

  function render() {
    ctx.setTransform(viewport.dpr, 0, 0, viewport.dpr, 0, 0);
    ctx.clearRect(0, 0, viewport.width, viewport.height);
    ctx.save();
    ctx.translate(game.shakeX, game.shakeY);
    drawBackground();

    if (game.showArena) {
      drawFormationLines();
      drawEnemies();
      drawPowerups();
      drawPlayerBullets();
      drawPlayerLaser();
      drawPlayerMissiles();
      if (mode !== 'gameover') {
        drawPlayer();
        drawInputReticle();
        drawPlayerArcs();
      }
      drawEnemyBullets();
      drawShockwaves();
      drawParticles();
      drawFloatingTexts();
    } else if (mode !== 'lobby') {
      drawParticles();
      drawShockwaves();
    }

    ctx.restore();
  }

  function frame(timestamp) {
    const delta = Math.min(0.034, (timestamp - lastFrameTime) / 1000);
    lastFrameTime = timestamp;
    update(delta);
    render();
    requestAnimationFrame(frame);
  }

  function createMockDesktopData() {
    const labels = [
      '回收站', '此电脑', '网络', 'Adobe After Effects 2026', 'Autodesk ReCap',
      'Blender', 'Canva', 'ChatGPT', 'Cloudflare One Client', 'Code', 'Discord',
      'Figma', 'GitHub Desktop', 'Illustrator', 'Lightroom', 'Notion',
      'Obsidian', 'Photoshop', 'Premiere Pro', 'Spotify', 'Steam', 'Visual Studio Code',
      'Word', 'Excel', 'PowerPoint', '微信', '网易云音乐', '哔哩哔哩', '剪映专业版',
      'QQ', '迅雷', '百度网盘', '设计稿', '项目资料', '截图', '旅行照片',
      '工作记录.xlsx', '方案.pdf', '灵感.jpeg', '部署说明.txt', '素材', '录屏',
      '音乐', '下载', '文档', '测试工具', '新媒体中心', '桌面雷霆'
    ];

    const colors = ['#4ee1ff', '#7bf7c4', '#ffcc66', '#ff6ea9', '#8f9dff'];
    const icons = labels.map((label, index) => {
      const color = colors[index % colors.length];
      const initials = label
        .replace(/\.[^.]+$/, '')
        .slice(0, 2)
        .toUpperCase();
      const system = index < 3;
      return {
        id: index,
        label,
        image: system ? null : makeMockIcon(initials, color),
        type: label === '素材' ? 'folder' : 'lnk',
        hp: index === 2 ? 4 : 2 + (index % 3),
        accent: color,
        origin: {
          x: 24 + (index % 5) * 91,
          y: 22 + Math.floor(index / 5) * 88
        }
      };
    });

    return {
      icons,
      display: {
        width: window.innerWidth,
        height: window.innerHeight,
        scaleFactor: window.devicePixelRatio || 1
      },
      source: 'mock'
    };
  }

  function makeMockIcon(initials, color) {
    const mockCanvas = document.createElement('canvas');
    mockCanvas.width = 96;
    mockCanvas.height = 96;
    const mockContext = mockCanvas.getContext('2d');
    mockContext.clearRect(0, 0, 96, 96);
    mockContext.fillStyle = 'rgba(4, 18, 24, 0.9)';
    mockContext.strokeStyle = color;
    mockContext.lineWidth = 4;
    roundedRectPathOn(mockContext, 8, 8, 80, 80, 18);
    mockContext.fill();
    mockContext.stroke();
    mockContext.fillStyle = color;
    mockContext.font = '700 28px "Segoe UI", sans-serif';
    mockContext.textAlign = 'center';
    mockContext.textBaseline = 'middle';
    mockContext.fillText(initials || 'APP', 48, 50);
    return mockCanvas.toDataURL('image/png');
  }

  function roundedRectPathOn(targetContext, x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    targetContext.beginPath();
    targetContext.moveTo(x + r, y);
    targetContext.lineTo(x + width - r, y);
    targetContext.quadraticCurveTo(x + width, y, x + width, y + r);
    targetContext.lineTo(x + width, y + height - r);
    targetContext.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    targetContext.lineTo(x + r, y + height);
    targetContext.quadraticCurveTo(x, y + height, x, y + height - r);
    targetContext.lineTo(x, y + r);
    targetContext.quadraticCurveTo(x, y, x + r, y);
    targetContext.closePath();
  }

  window.__desktopThunder = {
    startGame,
    pauseGame,
    resumeGame,
    triggerBomb,
    toggleMute,
    getAudioState: () => ({
      muted: audio.muted,
      state: audio.context?.state || 'none',
      masterGain: audio.master?.gain.value ?? 0
    }),
    getState: () => ({ mode, game, player, pointer }),
    isElectron
  };

  initialize();
})();
