// ========== Constants ==========
const COLS = 10;
const ROWS = 20;
const BLOCK_SIZE = 30;
const EMPTY = 0;

const COLORS = [
    null,
    '#00f0f0', // I - cyan
    '#f0f000', // O - yellow
    '#a000f0', // T - purple
    '#00f000', // S - green
    '#f00000', // Z - red
    '#0000f0', // J - blue
    '#f0a000', // L - orange
];

const GHOST_ALPHA = 0.25;

// Standard Tetromino shapes (SRS)
const SHAPES = [
    null,
    // I
    [
        [0, 0, 0, 0],
        [1, 1, 1, 1],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
    ],
    // O
    [
        [2, 2],
        [2, 2],
    ],
    // T
    [
        [0, 3, 0],
        [3, 3, 3],
        [0, 0, 0],
    ],
    // S
    [
        [0, 4, 4],
        [4, 4, 0],
        [0, 0, 0],
    ],
    // Z
    [
        [5, 5, 0],
        [0, 5, 5],
        [0, 0, 0],
    ],
    // J
    [
        [6, 0, 0],
        [6, 6, 6],
        [0, 0, 0],
    ],
    // L
    [
        [0, 0, 7],
        [7, 7, 7],
        [0, 0, 0],
    ],
];

// SRS wall kick data for J, L, S, T, Z
const WALL_KICKS = {
    '0>1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '1>0': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    '1>2': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    '2>1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '2>3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    '3>2': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '3>0': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '0>3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
};

// SRS wall kick data for I piece
const WALL_KICKS_I = {
    '0>1': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    '1>0': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    '1>2': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
    '2>1': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
    '2>3': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    '3>2': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    '3>0': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
    '0>3': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
};

// Scoring based on lines cleared at once (classic NES-style)
const LINE_POINTS = [0, 100, 300, 500, 800];

// Speed levels: frames per grid-cell drop (approximated as ms)
function getDropInterval(level) {
    // Starts at 800ms, speeds up with level
    return Math.max(50, 800 - (level - 1) * 70);
}

// ========== Canvas Setup ==========
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const holdCanvas = document.getElementById('hold-canvas');
const holdCtx = holdCanvas.getContext('2d');

const overlay = document.getElementById('game-overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayMessage = document.getElementById('overlay-message');

// ========== Game State ==========
let board = [];
let currentPiece = null;
let nextPieces = [];
let holdPiece = null;
let canHold = true;
let score = 0;
let level = 1;
let lines = 0;
let gameState = 'idle'; // idle, playing, paused, gameover
let dropTimer = 0;
let lastTime = 0;
let lockDelay = 0;
let lockDelayActive = false;
const LOCK_DELAY_MS = 500;
const MAX_LOCK_RESETS = 15;
let lockResets = 0;
let animationFrameId = null;

// Randomizer state
let currentRandomizer = '7bag'; // '7bag', 'nes', 'gameboy'
let bag = [];
let lastPieceIndex = -1; // For NES randomizer

// ========== Board Functions ==========
function createBoard() {
    const b = [];
    for (let r = 0; r < ROWS; r++) {
        b.push(new Array(COLS).fill(EMPTY));
    }
    return b;
}

// ========== Randomizers ==========

// 7-Bag: Shuffle all 7 pieces, deal them out, repeat.
// Guarantees each piece exactly once per 7-piece cycle.
function refillBag() {
    bag = [1, 2, 3, 4, 5, 6, 7];
    // Fisher-Yates shuffle
    for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
    }
}

function sevenBagNext() {
    if (bag.length === 0) refillBag();
    return bag.pop();
}

// NES: Roll 0-7 (8 values for 7 pieces indexed 0-6).
// If result == 7 or matches previous piece, reroll once (0-6).
function nesNext() {
    let index = Math.floor(Math.random() * 8); // 0-7
    if (index === 7 || index === lastPieceIndex) {
        index = Math.floor(Math.random() * 7); // 0-6
    }
    lastPieceIndex = index;
    return index + 1; // Piece types are 1-7
}

// Game Boy: True random, each piece independently chosen with equal 1/7 probability.
// No history, no reroll, no bias. Can produce long droughts and floods.
function gameboyNext() {
    return Math.floor(Math.random() * 7) + 1; // 1-7
}

function getNextPieceType() {
    switch (currentRandomizer) {
        case 'nes': return nesNext();
        case 'gameboy': return gameboyNext();
        case '7bag':
        default: return sevenBagNext();
    }
}

// ========== Piece ==========
function createPiece(type) {
    const shape = SHAPES[type].map(row => [...row]);
    const size = shape.length;
    return {
        type,
        shape,
        rotation: 0,
        x: Math.floor((COLS - size) / 2),
        y: type === 1 ? -1 : 0, // I piece starts slightly higher
    };
}

function rotateMatrix(matrix, direction) {
    const n = matrix.length;
    const result = [];
    for (let r = 0; r < n; r++) {
        result.push(new Array(n).fill(0));
    }
    for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
            if (direction === 1) {
                // Clockwise
                result[c][n - 1 - r] = matrix[r][c];
            } else {
                // Counter-clockwise
                result[n - 1 - c][r] = matrix[r][c];
            }
        }
    }
    return result;
}

function isValid(piece, board) {
    const { shape, x, y } = piece;
    for (let r = 0; r < shape.length; r++) {
        for (let c = 0; c < shape[r].length; c++) {
            if (shape[r][c] !== 0) {
                const newX = x + c;
                const newY = y + r;
                if (newX < 0 || newX >= COLS || newY >= ROWS) return false;
                if (newY < 0) continue; // Allow pieces above the board
                if (board[newY][newX] !== EMPTY) return false;
            }
        }
    }
    return true;
}

function tryRotate(piece, direction) {
    const oldRotation = piece.rotation;
    const newRotation = (oldRotation + direction + 4) % 4;
    const rotated = rotateMatrix(piece.shape, direction);

    const kickKey = `${oldRotation}>${newRotation}`;
    const kicks = piece.type === 1 ? WALL_KICKS_I[kickKey] : WALL_KICKS[kickKey];

    if (!kicks) return false;

    for (const [dx, dy] of kicks) {
        const test = {
            ...piece,
            shape: rotated,
            rotation: newRotation,
            x: piece.x + dx,
            y: piece.y - dy, // SRS uses upward-positive Y
        };
        if (isValid(test, board)) {
            piece.shape = rotated;
            piece.rotation = newRotation;
            piece.x = test.x;
            piece.y = test.y;
            return true;
        }
    }
    return false;
}

function getGhostY(piece) {
    let ghostY = piece.y;
    while (true) {
        const test = { ...piece, y: ghostY + 1 };
        if (!isValid(test, board)) break;
        ghostY++;
    }
    return ghostY;
}

// ========== Board Operations ==========
function placePiece(piece) {
    const { shape, x, y, type } = piece;
    for (let r = 0; r < shape.length; r++) {
        for (let c = 0; c < shape[r].length; c++) {
            if (shape[r][c] !== 0) {
                const boardY = y + r;
                const boardX = x + c;
                if (boardY >= 0 && boardY < ROWS && boardX >= 0 && boardX < COLS) {
                    board[boardY][boardX] = type;
                }
            }
        }
    }
}

function clearLines() {
    let cleared = 0;
    for (let r = ROWS - 1; r >= 0; r--) {
        if (board[r].every(cell => cell !== EMPTY)) {
            board.splice(r, 1);
            board.unshift(new Array(COLS).fill(EMPTY));
            cleared++;
            r++; // Recheck this row
        }
    }
    return cleared;
}

function isGameOver() {
    // Check if any part of the newly spawned piece overlaps
    return !isValid(currentPiece, board);
}

// ========== Piece Spawning ==========
function fillNextPieces() {
    while (nextPieces.length < 3) {
        nextPieces.push(getNextPieceType());
    }
}

function spawnPiece() {
    fillNextPieces();
    const type = nextPieces.shift();
    fillNextPieces();
    currentPiece = createPiece(type);
    canHold = true;
    lockDelayActive = false;
    lockResets = 0;

    if (isGameOver()) {
        gameState = 'gameover';
        stopMusic();
        showOverlay('GAME OVER', `Score: ${score} | Press ENTER to restart`);
    }
}

// ========== Hold ==========
function doHold() {
    if (!canHold) return;
    canHold = false;
    const type = currentPiece.type;
    if (holdPiece !== null) {
        const swapType = holdPiece;
        holdPiece = type;
        currentPiece = createPiece(swapType);
    } else {
        holdPiece = type;
        spawnPiece();
    }
    lockDelayActive = false;
    lockResets = 0;
}

// ========== Movement ==========
function moveLeft() {
    const test = { ...currentPiece, x: currentPiece.x - 1 };
    if (isValid(test, board)) {
        currentPiece.x--;
        resetLockDelay();
    }
}

function moveRight() {
    const test = { ...currentPiece, x: currentPiece.x + 1 };
    if (isValid(test, board)) {
        currentPiece.x++;
        resetLockDelay();
    }
}

function moveDown() {
    const test = { ...currentPiece, y: currentPiece.y + 1 };
    if (isValid(test, board)) {
        currentPiece.y++;
        score += 1; // Soft drop bonus
        return true;
    }
    return false;
}

function hardDrop() {
    let dropped = 0;
    while (true) {
        const test = { ...currentPiece, y: currentPiece.y + 1 };
        if (!isValid(test, board)) break;
        currentPiece.y++;
        dropped++;
    }
    score += dropped * 2; // Hard drop bonus
    lock();
}

function lock() {
    placePiece(currentPiece);
    const cleared = clearLines();
    if (cleared > 0) {
        lines += cleared;
        score += LINE_POINTS[cleared] * level;
        level = Math.floor(lines / 10) + 1;
    }
    updateUI();
    lockDelayActive = false;
    spawnPiece();
}

function resetLockDelay() {
    if (lockDelayActive && lockResets < MAX_LOCK_RESETS) {
        lockDelay = 0;
        lockResets++;
    }
}

function isPieceOnGround() {
    const test = { ...currentPiece, y: currentPiece.y + 1 };
    return !isValid(test, board);
}

// ========== Drawing ==========
function drawBlock(context, x, y, colorIndex, size, alpha) {
    const color = COLORS[colorIndex];
    if (!color) return;

    context.globalAlpha = alpha || 1;
    context.fillStyle = color;
    context.fillRect(x * size, y * size, size, size);

    // Highlight (top-left edge)
    context.fillStyle = 'rgba(255, 255, 255, 0.2)';
    context.fillRect(x * size, y * size, size, 2);
    context.fillRect(x * size, y * size, 2, size);

    // Shadow (bottom-right edge)
    context.fillStyle = 'rgba(0, 0, 0, 0.3)';
    context.fillRect(x * size, (y + 1) * size - 2, size, 2);
    context.fillRect((x + 1) * size - 2, y * size, 2, size);

    context.globalAlpha = 1;
}

function drawBoard() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw grid lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.lineWidth = 1;
    for (let r = 0; r <= ROWS; r++) {
        ctx.beginPath();
        ctx.moveTo(0, r * BLOCK_SIZE);
        ctx.lineTo(canvas.width, r * BLOCK_SIZE);
        ctx.stroke();
    }
    for (let c = 0; c <= COLS; c++) {
        ctx.beginPath();
        ctx.moveTo(c * BLOCK_SIZE, 0);
        ctx.lineTo(c * BLOCK_SIZE, canvas.height);
        ctx.stroke();
    }

    // Draw placed blocks
    for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
            if (board[r][c] !== EMPTY) {
                drawBlock(ctx, c, r, board[r][c], BLOCK_SIZE);
            }
        }
    }
}

function drawGhost() {
    if (!currentPiece) return;
    const ghostY = getGhostY(currentPiece);
    if (ghostY === currentPiece.y) return;

    const { shape, x, type } = currentPiece;
    for (let r = 0; r < shape.length; r++) {
        for (let c = 0; c < shape[r].length; c++) {
            if (shape[r][c] !== 0) {
                const drawY = ghostY + r;
                if (drawY >= 0) {
                    drawBlock(ctx, x + c, drawY, type, BLOCK_SIZE, GHOST_ALPHA);
                }
            }
        }
    }
}

function drawCurrentPiece() {
    if (!currentPiece) return;
    const { shape, x, y, type } = currentPiece;
    for (let r = 0; r < shape.length; r++) {
        for (let c = 0; c < shape[r].length; c++) {
            if (shape[r][c] !== 0) {
                const drawY = y + r;
                if (drawY >= 0) {
                    drawBlock(ctx, x + c, drawY, type, BLOCK_SIZE);
                }
            }
        }
    }
}

function drawPiecePreview(context, type, canvasWidth, canvasHeight, yOffset) {
    if (!type) return;
    const shape = SHAPES[type];
    const size = 20;
    const pieceWidth = shape[0].length * size;
    const pieceHeight = shape.length * size;
    const offsetX = (canvasWidth - pieceWidth) / 2;
    const offsetY = yOffset !== undefined ? yOffset : (canvasHeight - pieceHeight) / 2;

    for (let r = 0; r < shape.length; r++) {
        for (let c = 0; c < shape[r].length; c++) {
            if (shape[r][c] !== 0) {
                context.globalAlpha = 1;
                context.fillStyle = COLORS[type];
                context.fillRect(
                    offsetX + c * size,
                    offsetY + r * size,
                    size,
                    size
                );
                context.fillStyle = 'rgba(255, 255, 255, 0.2)';
                context.fillRect(offsetX + c * size, offsetY + r * size, size, 2);
                context.fillRect(offsetX + c * size, offsetY + r * size, 2, size);
                context.fillStyle = 'rgba(0, 0, 0, 0.3)';
                context.fillRect(offsetX + c * size, offsetY + (r + 1) * size - 2, size, 2);
                context.fillRect(offsetX + (c + 1) * size - 2, offsetY + r * size, 2, size);
            }
        }
    }
}

function drawNextPieces() {
    nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
    for (let i = 0; i < Math.min(3, nextPieces.length); i++) {
        drawPiecePreview(nextCtx, nextPieces[i], nextCanvas.width, 100, i * 100 + 10);
    }
}

function drawHoldPiece() {
    holdCtx.clearRect(0, 0, holdCanvas.width, holdCanvas.height);
    if (holdPiece !== null) {
        drawPiecePreview(holdCtx, holdPiece, holdCanvas.width, holdCanvas.height);
    }
}

// ========== UI ==========
function updateUI() {
    document.getElementById('score-value').textContent = score;
    document.getElementById('level-value').textContent = level;
    document.getElementById('lines-value').textContent = lines;
}

function showOverlay(title, message) {
    overlayTitle.textContent = title;
    overlayMessage.textContent = message;
    overlay.classList.remove('hidden');
}

function hideOverlay() {
    overlay.classList.add('hidden');
}

// ========== Music (Web Audio API) ==========
let audioCtx = null;
let masterGain = null;
let musicPlaying = false;
let musicEnabled = true;
let musicLoopTimeout = null;

const NOTE_FREQS = {
    'E2': 82.41, 'A2': 110.00, 'B2': 123.47,
    'C3': 130.81, 'D3': 146.83,
    'G#3': 207.65, 'A3': 220.00, 'B3': 246.94,
    'C4': 261.63, 'D4': 293.66, 'E4': 329.63, 'F4': 349.23,
    'G4': 392.00, 'G#4': 415.30, 'A4': 440.00,
};

// Korobeiniki (Tetris Theme A) - [note, duration in beats]
const MELODY = [
    // Part A, phrase 1
    ['E4', 1], ['B3', 0.5], ['C4', 0.5], ['D4', 1], ['C4', 0.5], ['B3', 0.5],
    ['A3', 1], ['A3', 0.5], ['C4', 0.5], ['E4', 1], ['D4', 0.5], ['C4', 0.5],
    ['B3', 1.5], ['C4', 0.5], ['D4', 1], ['E4', 1],
    ['C4', 1], ['A3', 1], ['A3', 2],
    // Part A, phrase 2
    ['REST', 0.5], ['D4', 1], ['F4', 0.5], ['A4', 1], ['G4', 0.5], ['F4', 0.5],
    ['E4', 1.5], ['C4', 0.5], ['E4', 1], ['D4', 0.5], ['C4', 0.5],
    ['B3', 1.5], ['C4', 0.5], ['D4', 1], ['E4', 1],
    ['C4', 1], ['A3', 1], ['A3', 2],
    // Part B
    ['E4', 2], ['C4', 2],
    ['D4', 2], ['B3', 2],
    ['C4', 2], ['A3', 2],
    ['G#3', 2], ['B3', 2],
    ['E4', 2], ['C4', 2],
    ['D4', 2], ['B3', 2],
    ['C4', 1], ['E4', 1], ['A4', 2],
    ['G#4', 4],
];

// Bass line (one chord root per measure)
const BASS_LINE = [
    // Part A, phrase 1: Em - Am - B7 - Am
    ['E2', 4], ['A2', 4], ['B2', 4], ['A2', 4],
    // Part A, phrase 2: Dm - C - B7 - Am
    ['D3', 4], ['C3', 4], ['B2', 4], ['A2', 4],
    // Part B: Am - Em - Am - E (x2)
    ['A2', 4], ['E2', 4], ['A2', 4], ['E2', 4],
    ['A2', 4], ['E2', 4], ['A2', 4], ['E2', 4],
];

const MUSIC_BPM = 144;
const BEAT_SEC = 60 / MUSIC_BPM;
const LOOP_BEATS = 64;

function initAudio() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
}

function playNote(freq, startTime, duration, waveType, volume) {
    if (!freq || !masterGain) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = waveType;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.setValueAtTime(volume, startTime + duration * 0.8);
    gain.gain.linearRampToValueAtTime(0, startTime + duration);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(startTime);
    osc.stop(startTime + duration);
}

function scheduleMelody(startAt) {
    if (!musicPlaying) return;
    const startTime = startAt || (audioCtx.currentTime + 0.05);

    // Schedule melody (square wave)
    let time = startTime;
    for (const [note, beats] of MELODY) {
        const dur = beats * BEAT_SEC;
        if (note !== 'REST') {
            playNote(NOTE_FREQS[note], time, dur * 0.9, 'square', 0.10);
        }
        time += dur;
    }

    // Schedule bass (triangle wave)
    time = startTime;
    for (const [note, beats] of BASS_LINE) {
        const dur = beats * BEAT_SEC;
        playNote(NOTE_FREQS[note], time, dur * 0.85, 'triangle', 0.08);
        time += dur;
    }

    // Schedule next loop using precise Web Audio timing
    const loopEnd = startTime + LOOP_BEATS * BEAT_SEC;
    const msUntilEnd = (loopEnd - audioCtx.currentTime) * 1000;
    musicLoopTimeout = setTimeout(() => {
        if (musicPlaying) scheduleMelody(loopEnd);
    }, Math.max(0, msUntilEnd - 100));
}

function startMusic() {
    if (!musicEnabled) return;
    initAudio();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    stopMusic();
    masterGain = audioCtx.createGain();
    masterGain.connect(audioCtx.destination);
    musicPlaying = true;
    scheduleMelody();
}

function stopMusic() {
    musicPlaying = false;
    if (musicLoopTimeout) {
        clearTimeout(musicLoopTimeout);
        musicLoopTimeout = null;
    }
    if (masterGain) {
        masterGain.gain.setValueAtTime(0, audioCtx.currentTime);
        const oldGain = masterGain;
        masterGain = null;
        setTimeout(() => oldGain.disconnect(), 200);
    }
}

function toggleMusic() {
    musicEnabled = !musicEnabled;
    document.getElementById('music-toggle').textContent = musicEnabled ? 'ON' : 'OFF';
    if (!musicEnabled) {
        stopMusic();
    } else if (gameState === 'playing') {
        startMusic();
    }
}

// ========== Game Loop ==========
function update(deltaTime) {
    if (gameState !== 'playing') return;

    if (isPieceOnGround()) {
        if (!lockDelayActive) {
            lockDelayActive = true;
            lockDelay = 0;
        }
        lockDelay += deltaTime;
        if (lockDelay >= LOCK_DELAY_MS) {
            lock();
            return;
        }
    } else {
        lockDelayActive = false;
        lockDelay = 0;
    }

    dropTimer += deltaTime;
    const interval = getDropInterval(level);
    if (dropTimer >= interval) {
        dropTimer -= interval;
        if (!isPieceOnGround()) {
            currentPiece.y++;
        }
    }
}

function draw() {
    drawBoard();
    if (currentPiece && gameState === 'playing') {
        drawGhost();
        drawCurrentPiece();
    }
    drawNextPieces();
    drawHoldPiece();
}

function gameLoop(timestamp) {
    const deltaTime = timestamp - lastTime;
    lastTime = timestamp;

    update(deltaTime);
    draw();

    animationFrameId = requestAnimationFrame(gameLoop);
}

// ========== Input Handling ==========
const keys = {};

document.addEventListener('keydown', (e) => {
    if (keys[e.code]) return; // Prevent key repeat for certain actions
    keys[e.code] = true;

    if (e.code === 'Enter') {
        e.preventDefault();
        if (gameState === 'idle' || gameState === 'gameover') {
            startGame();
        }
        return;
    }

    if (e.code === 'KeyM') {
        toggleMusic();
        return;
    }

    if (e.code === 'KeyP') {
        if (gameState === 'playing') {
            gameState = 'paused';
            stopMusic();
            showOverlay('PAUSED', 'Press P to resume');
        } else if (gameState === 'paused') {
            gameState = 'playing';
            startMusic();
            hideOverlay();
        }
        return;
    }

    if (gameState !== 'playing') return;

    switch (e.code) {
        case 'ArrowLeft':
            e.preventDefault();
            moveLeft();
            break;
        case 'ArrowRight':
            e.preventDefault();
            moveRight();
            break;
        case 'ArrowDown':
            e.preventDefault();
            moveDown();
            break;
        case 'ArrowUp':
        case 'KeyX':
            e.preventDefault();
            tryRotate(currentPiece, 1);
            resetLockDelay();
            break;
        case 'KeyZ':
            e.preventDefault();
            tryRotate(currentPiece, -1);
            resetLockDelay();
            break;
        case 'Space':
            e.preventDefault();
            hardDrop();
            break;
        case 'KeyC':
        case 'ShiftLeft':
        case 'ShiftRight':
            e.preventDefault();
            doHold();
            break;
    }
});

document.addEventListener('keyup', (e) => {
    keys[e.code] = false;
});

// DAS (Delayed Auto Shift) for left/right movement
let dasTimer = 0;
let dasDirection = 0;
const DAS_DELAY = 170; // ms before auto-repeat starts
const DAS_RATE = 50;   // ms between auto-repeat moves
let dasPhase = 'delay'; // 'delay' or 'repeat'

setInterval(() => {
    if (gameState !== 'playing') return;

    let dir = 0;
    if (keys['ArrowLeft']) dir = -1;
    if (keys['ArrowRight']) dir = 1;
    if (keys['ArrowLeft'] && keys['ArrowRight']) dir = 0;

    if (dir !== dasDirection) {
        dasDirection = dir;
        dasTimer = 0;
        dasPhase = 'delay';
    }

    if (dir === 0) return;

    dasTimer += 16; // ~60fps tick

    if (dasPhase === 'delay' && dasTimer >= DAS_DELAY) {
        dasPhase = 'repeat';
        dasTimer = 0;
        if (dir === -1) moveLeft();
        else moveRight();
    } else if (dasPhase === 'repeat' && dasTimer >= DAS_RATE) {
        dasTimer = 0;
        if (dir === -1) moveLeft();
        else moveRight();
    }

    // Soft drop auto-repeat
    if (keys['ArrowDown']) {
        moveDown();
    }
}, 16);

// ========== Game Start/Restart ==========
function startGame() {
    board = createBoard();
    bag = [];
    lastPieceIndex = -1;
    nextPieces = [];
    holdPiece = null;
    canHold = true;
    score = 0;
    level = 1;
    lines = 0;
    dropTimer = 0;
    lockDelay = 0;
    lockDelayActive = false;
    lockResets = 0;
    gameState = 'playing';

    // Read selected randomizer
    currentRandomizer = document.getElementById('randomizer-select').value;

    updateUI();
    hideOverlay();
    startMusic();

    fillNextPieces();
    spawnPiece();
}

// ========== Initialize ==========
function init() {
    board = createBoard();
    showOverlay('TETRIS', 'Press ENTER to start');
    gameState = 'idle';
    lastTime = performance.now();
    animationFrameId = requestAnimationFrame(gameLoop);
    draw();

    // Prevent the select from keeping focus during gameplay
    const randSelect = document.getElementById('randomizer-select');
    randSelect.addEventListener('change', () => {
        randSelect.blur();
    });

    // Music toggle button
    const musicBtn = document.getElementById('music-toggle');
    musicBtn.addEventListener('click', () => {
        toggleMusic();
        musicBtn.blur();
    });
}

init();
