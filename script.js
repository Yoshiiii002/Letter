const asciiCanvas = document.getElementById("ascii-view");
const asciiContext = asciiCanvas.getContext("2d");
const message = document.getElementById("message");
const intro = document.getElementById("envelope-intro");
const openButton = document.getElementById("open-envelope");
const paperStage = document.getElementById("paper-stage");
const restartButton = document.getElementById("restart-button");

const CELL_WIDTH = 8;
const CELL_HEIGHT = 14;
const GLYPHS = " .,:;irsXA253hMHGS#9B&@";
const BLOOM_DURATION = 4;
const MESSAGE_DELAY = 0.45;
const CAMERA_DISTANCE = 13;
const FIELD_OF_VIEW = 42 * Math.PI / 180;

const flowerSpecs = [
    { x: -2.7, y: 4.7, z: -0.45, color: "#ff6fae", petals: 11 },
    { x: -0.9, y: 5.1, z: 0.2, color: "#d69aff", petals: 12 },
    { x: 0.9, y: 5.2, z: -0.2, color: "#ffb6d5", petals: 12 },
    { x: 2.7, y: 4.7, z: 0.4, color: "#ff7895", petals: 11 },
    { x: -1.8, y: 3.8, z: 0.35, color: "#ffd27d", petals: 10 },
    { x: 0.0, y: 3.65, z: -0.4, color: "#ff7895", petals: 10 },
    { x: 1.8, y: 3.8, z: 0.2, color: "#c4a2ff", petals: 10 }
].map((flower, index) => ({ ...flower, delay: index * 0.07 }));

let columns = 1;
let rows = 1;
let cells = [];
let messageShown = false;
let startedAt = null;
let focalLength = 1;

function resize() {
    const width = paperStage.clientWidth || window.innerWidth;
    const height = paperStage.clientHeight || window.innerHeight;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    asciiCanvas.width = Math.floor(width * pixelRatio);
    asciiCanvas.height = Math.floor(height * pixelRatio);
    asciiContext.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    asciiContext.font = '10px "Cascadia Mono", "Consolas", monospace';
    asciiContext.textBaseline = "top";

    columns = Math.max(1, Math.ceil(width / CELL_WIDTH));
    rows = Math.max(1, Math.ceil(height / CELL_HEIGHT));
    const verticalFocalLength = (height * 0.5) / Math.tan(FIELD_OF_VIEW * 0.5);
    const horizontalFocalLength = (width * CAMERA_DISTANCE) / 6.4;
    focalLength = Math.min(verticalFocalLength, horizontalFocalLength);
    cells = new Array(columns * rows);
}

function transformPoint(point, sway) {
    let [x, y, z] = point;

    const cosZ = Math.cos(sway.z);
    const sinZ = Math.sin(sway.z);
    [x, y] = [x * cosZ - y * sinZ, x * sinZ + y * cosZ];

    const cosX = Math.cos(sway.x);
    const sinX = Math.sin(sway.x);
    [y, z] = [y * cosX - z * sinX, y * sinX + z * cosX];

    const cosY = Math.cos(sway.y);
    const sinY = Math.sin(sway.y);
    [x, z] = [x * cosY + z * sinY, -x * sinY + z * cosY];

    return [x, y - 1.35, z];
}

function hexToRgb(hex) {
    if (hexToRgb.cache.has(hex)) return hexToRgb.cache.get(hex);
    const value = Number.parseInt(hex.slice(1), 16);
    const color = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
    hexToRgb.cache.set(hex, color);
    return color;
}
hexToRgb.cache = new Map();

function putSample(point, normal, color, sway) {
    const [x, y, z] = transformPoint(point, sway);
    const depth = CAMERA_DISTANCE - z;
    if (depth <= 0.1) return;

    const screenX = columns * 0.5 + (x * focalLength) / depth / CELL_WIDTH;
    const screenY = rows * 0.5 - (y * focalLength) / depth / CELL_HEIGHT;
    const column = Math.round(screenX);
    const row = Math.round(screenY);
    if (column < 0 || column >= columns || row < 0 || row >= rows) return;

    const [nx, ny, nz] = normal;
    const light = Math.max(0, nx * -0.38 + ny * 0.5 + nz * 0.77);
    const shade = Math.min(1, 0.27 + light * 0.76);
    const [red, green, blue] = hexToRgb(color);
    const luminance = (red * 0.24 + green * 0.66 + blue * 0.1) / 255;
    const glyphIndex = Math.max(1, Math.min(
        GLYPHS.length - 1,
        Math.round((luminance * 0.42 + shade * 0.58) * (GLYPHS.length - 1))
    ));

    const cellIndex = row * columns + column;
    if (!cells[cellIndex] || depth < cells[cellIndex].depth) {
        cells[cellIndex] = {
            depth,
            glyph: GLYPHS[glyphIndex],
            color: `rgb(${Math.round(red * shade)}, ${Math.round(green * shade)}, ${Math.round(blue * shade)})`
        };
    }
}

function drawEllipsoid(center, radii, color, sway, rotation = 0, steps = 18) {
    const latitudeSteps = Math.max(8, Math.floor(steps * 0.55));
    const longitudeSteps = steps * 2;
    const cosRotation = Math.cos(rotation);
    const sinRotation = Math.sin(rotation);

    for (let latIndex = 0; latIndex <= latitudeSteps; latIndex++) {
        const latitude = -Math.PI / 2 + Math.PI * latIndex / latitudeSteps;
        const cosLatitude = Math.cos(latitude);
        const sinLatitude = Math.sin(latitude);

        for (let lonIndex = 0; lonIndex < longitudeSteps; lonIndex++) {
            const longitude = Math.PI * 2 * lonIndex / longitudeSteps;
            const nx = cosLatitude * Math.cos(longitude);
            const ny = sinLatitude;
            const nz = cosLatitude * Math.sin(longitude);
            let px = nx * radii[0];
            let py = ny * radii[1];
            const pz = nz * radii[2];
            [px, py] = [px * cosRotation - py * sinRotation, px * sinRotation + py * cosRotation];
            const normalX = nx * cosRotation - ny * sinRotation;
            const normalY = nx * sinRotation + ny * cosRotation;
            putSample([center[0] + px, center[1] + py, center[2] + pz], [normalX, normalY, nz], color, sway);
        }
    }
}

function drawStem(start, end, sway) {
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    const dz = (end[2] || 0) - (start[2] || 0);
    const length = Math.hypot(dx, dy);
    const sideX = -dy / length;
    const sideY = dx / length;

    for (let step = 0; step <= 44; step++) {
        const t = step / 44;
        const radius = 0.045 * (0.78 + t * 0.22);
        for (let around = 0; around < 10; around++) {
            const angle = Math.PI * 2 * around / 10;
            const side = Math.cos(angle) * radius;
            const depth = Math.sin(angle) * radius;
            putSample(
                [start[0] + dx * t + sideX * side, start[1] + dy * t + sideY * side, (start[2] || 0) + dz * t + depth - 0.08],
                [sideX * Math.cos(angle), sideY * Math.cos(angle), Math.sin(angle)],
                "#4d9962",
                sway
            );
        }
    }
}

function drawWrapper(sway) {
    for (let step = 0; step <= 30; step++) {
        const t = step / 30;
        const y = -2.05 + t * 1.9;
        const radius = 0.12 + t * 1.63;
        for (let around = 0; around < 52; around++) {
            const angle = Math.PI * 2 * around / 52;
            const x = Math.cos(angle) * radius;
            const z = Math.sin(angle) * radius + 0.12;
            putSample([x, y, z], [Math.cos(angle), 0.24, Math.sin(angle)], "#e9a9c5", sway);
        }
    }

    for (let around = 0; around < 52; around++) {
        const angle = Math.PI * 2 * around / 52;
        putSample(
            [Math.cos(angle) * 0.9, -1.63, Math.sin(angle) * 0.9 + 0.2],
            [Math.cos(angle), 0, Math.sin(angle)],
            "#ffe0ac",
            sway
        );
    }
}

function drawFlower(flower, elapsed, sway) {
    const progress = Math.max(0, Math.min((elapsed - flower.delay) / 3.1, 1));
    const opening = progress * progress * (3 - 2 * progress);
    const center = [flower.x, flower.y, flower.z + 0.08];
    const [red, green, blue] = hexToRgb(flower.color);
    const petalColor = `#${[red, green, blue].map(value => value.toString(16).padStart(2, "0")).join("")}`;

    for (let petalIndex = 0; petalIndex < flower.petals; petalIndex++) {
        const angle = petalIndex * Math.PI * 2 / flower.petals * opening;
        const scale = 0.1 + opening * 0.9;
        const cosAngle = Math.cos(angle);
        const sinAngle = Math.sin(angle);
        const centerX = flower.x - sinAngle * 0.38 * scale;
        const centerY = flower.y + cosAngle * 0.38 * scale;
        drawEllipsoid(
            [centerX, centerY, flower.z],
            [0.2 * scale, 0.48 * scale, 0.085 * scale],
            petalColor,
            sway,
            angle,
            12
        );
    }

    drawEllipsoid(center, [0.2, 0.2, 0.14], "#ffd66b", sway, 0, 18);

    const baseX = flower.x * 0.17;
    const baseY = -2.05;
    drawStem([baseX, baseY, 0], [flower.x, flower.y, flower.z], sway);

    for (let index = 0; index < 2; index++) {
        const along = 0.42 + index * 0.12;
        const leafCenter = [
            baseX + (flower.x - baseX) * along + (index === 0 ? -0.1 : 0.1),
            baseY + (flower.y - baseY) * along,
            flower.z * along + 0.04
        ];
        drawEllipsoid(leafCenter, [0.13, 0.42, 0.055], "#55a66c", sway, index === 0 ? 0.72 : -0.72, 12);
    }
}

function renderAscii(elapsed) {
    cells.fill(null);
    const breezeTime = Math.max(0, elapsed - BLOOM_DURATION);
    const sway = elapsed < BLOOM_DURATION
        ? { x: 0, y: 0, z: 0 }
        : {
            z: Math.sin(breezeTime * 0.9) * 0.095 + Math.sin(breezeTime * 1.7) * 0.025,
            x: Math.sin(breezeTime * 0.72) * 0.045 + Math.cos(breezeTime * 1.3) * 0.012,
            y: Math.sin(breezeTime * 0.52) * 0.035
        };

    drawWrapper(sway);
    for (const flower of flowerSpecs) drawFlower(flower, elapsed, sway);

    asciiContext.clearRect(0, 0, paperStage.clientWidth, paperStage.clientHeight);
    for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
            const cell = cells[row * columns + column];
            if (!cell) continue;
            asciiContext.fillStyle = cell.color;
            asciiContext.fillText(cell.glyph, column * CELL_WIDTH, row * CELL_HEIGHT);
        }
    }
}

const fireworkCanvas = document.getElementById("fireworks");
const fireworkContext = fireworkCanvas.getContext("2d");
let fireworkWidth = 0;
let fireworkHeight = 0;
const rockets = [];
const sparks = [];
const fireworkColors = ["#ff6b9d", "#ffd166", "#8be9fd", "#bd93f9", "#ffffff"];
let lastFrame = 0;
let fireworksRunning = false;

function resizeFireworks() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    fireworkWidth = paperStage.clientWidth || window.innerWidth;
    fireworkHeight = paperStage.clientHeight || window.innerHeight;
    fireworkCanvas.width = Math.floor(fireworkWidth * ratio);
    fireworkCanvas.height = Math.floor(fireworkHeight * ratio);
    fireworkContext.setTransform(ratio, 0, 0, ratio, 0, 0);
}

function launchFirework() {
    rockets.push({
        x: fireworkWidth * (0.08 + Math.random() * 0.84),
        y: fireworkHeight,
        targetY: fireworkHeight * (0.12 + Math.random() * 0.42),
        speed: 3.5 + Math.random() * 2.5,
        color: fireworkColors[Math.floor(Math.random() * fireworkColors.length)]
    });
}

function animateFireworks() {
    if (!fireworksRunning) return;
    fireworkContext.clearRect(0, 0, fireworkWidth, fireworkHeight);
    for (let index = rockets.length - 1; index >= 0; index--) {
        const rocket = rockets[index];
        rocket.y -= rocket.speed;
        fireworkContext.fillStyle = rocket.color;
        fireworkContext.fillRect(rocket.x, rocket.y, 2, 2);
        if (rocket.y <= rocket.targetY) {
            const sparkCount = 85 + Math.floor(Math.random() * 70);
            for (let sparkIndex = 0; sparkIndex < sparkCount; sparkIndex++) {
                const angle = Math.random() * Math.PI * 2;
                const speed = 2.2 + Math.random() * 4.4;
                sparks.push({
                    x: rocket.x,
                    y: rocket.y,
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed,
                    alpha: 0.95,
                    decay: 0.009 + Math.random() * 0.004,
                    size: 1.2 + Math.random() * 2.2,
                    color: rocket.color
                });
            }
            rockets.splice(index, 1);
        }
    }

    for (let index = sparks.length - 1; index >= 0; index--) {
        const spark = sparks[index];
        spark.x += spark.vx;
        spark.y += spark.vy;
        spark.vy += 0.012;
        spark.alpha -= spark.decay;
        fireworkContext.globalAlpha = Math.max(0, spark.alpha);
        fireworkContext.fillStyle = spark.color;
        fireworkContext.beginPath();
        fireworkContext.arc(spark.x, spark.y, spark.size, 0, Math.PI * 2);
        fireworkContext.fill();
        if (spark.alpha <= 0) sparks.splice(index, 1);
    }
    fireworkContext.globalAlpha = 1;
    requestAnimationFrame(animateFireworks);
}

function animate(now) {
    if (startedAt === null) return;
    if (now - lastFrame < 1000 / 24) {
        requestAnimationFrame(animate);
        return;
    }
    lastFrame = now;
    const elapsed = (now - startedAt) / 1000;
    renderAscii(elapsed);

    if (!messageShown && elapsed >= BLOOM_DURATION + MESSAGE_DELAY) {
        message.classList.add("show");
        message.setAttribute("aria-hidden", "false");
        restartButton.classList.add("show");
        messageShown = true;
    }
    requestAnimationFrame(animate);
}

function scheduleFirework() {
    if (!fireworksRunning) return;
    launchFirework();
    if (Math.random() < 0.35) {
        window.setTimeout(() => {
            if (fireworksRunning) launchFirework();
        }, 100 + Math.random() * 180);
    }
    window.setTimeout(scheduleFirework, 320 + Math.random() * 430);
}

function resetSurprise() {
    startedAt = null;
    messageShown = false;
    lastFrame = 0;
    fireworksRunning = false;
    rockets.length = 0;
    sparks.length = 0;

    message.classList.remove("show");
    message.setAttribute("aria-hidden", "true");
    restartButton.classList.remove("show");
    openButton.disabled = false;
    intro.className = "intro";
    paperStage.className = "paper-stage";

    asciiContext.clearRect(0, 0, paperStage.clientWidth, paperStage.clientHeight);
    fireworkContext.clearRect(0, 0, fireworkWidth, fireworkHeight);
}

resize();
resizeFireworks();
window.addEventListener("resize", () => {
    resize();
    resizeFireworks();
});

openButton.addEventListener("click", () => {
    if (startedAt !== null || openButton.disabled) return;
    openButton.disabled = true;
    intro.classList.add("opened");

    window.setTimeout(() => {
        paperStage.classList.add("expanding", "expanded");
        intro.classList.add("paper-started");

        window.setTimeout(() => {
            resize();
            resizeFireworks();
            intro.classList.add("dismissed");
            paperStage.classList.add("revealed");
            startedAt = performance.now();
            fireworksRunning = true;
            requestAnimationFrame(animate);
            requestAnimationFrame(animateFireworks);
            scheduleFirework();
        }, 1000);
    }, 650);
});

restartButton.addEventListener("click", resetSurprise);