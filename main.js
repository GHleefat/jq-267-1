// ========== 全局变量 ==========
let scene, camera, renderer;
let ship, tugs = [];
let dock, water;
let raycaster, mouse;
let isDragging = false;
let draggedTug = null;
let isPaused = false;
let gameStarted = false;
let gameEnded = false;
let startTime = 0;
let elapsedTime = 0;

// 物理状态
let shipState = {
    position: { x: 0, z: 40 },
    velocity: { x: 0, z: -0.5 },
    rotation: 0,
    angularVelocity: 0,
};

// 物理参数
const PHYSICS = {
    shipMass: 1000,
    shipInertia: 5000,
    waterDrag: 0.8,
    angularDrag: 0.85,
    tugMaxForce: 80,
    tugInfluenceRadius: 15,
    forceDelay: 0.3,
    ropeLength: 12,
    ropeStiffness: 30,
    maxShipSpeed: 3,
    maxAngularSpeed: 0.02,
};

// 目标靠泊位置
const DOCK_TARGET = {
    position: { x: 0, z: -25 },
    rotation: 0,
    tolerance: {
        position: 5,
        rotation: 0.1,
        speed: 0.3,
    }
};

// 航道边界
const CHANNEL = {
    width: 30,
    length: 100,
};

// 拖轮配置
const TUG_CONFIGS = [
    { name: '拖轮 A', color: 0xff6644, position: { x: -15, z: 20 } },
    { name: '拖轮 B', color: 0x44aaff, position: { x: 15, z: 20 } },
    { name: '拖轮 C', color: 0x44ff88, position: { x: 0, z: 30 } },
];

// 力矢量可视化
let forceArrows = [];
let ropeLines = [];
let resultantArrow;

// ========== 初始化 ==========
function init() {
    const container = document.getElementById('canvas-container');

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x002244);
    scene.fog = new THREE.Fog(0x002244, 80, 200);

    camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(0, 60, 70);
    camera.lookAt(0, 0, 0);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    raycaster = new THREE.Raycaster();
    mouse = new THREE.Vector2();

    setupLights();
    createWater();
    createDock();
    createChannel();
    createShip();
    createTugs();
    createForceArrows();
    setupEventListeners();

    window.addEventListener('resize', onWindowResize);
    animate();
}

function setupLights() {
    const ambient = new THREE.AmbientLight(0x4488aa, 0.5);
    scene.add(ambient);

    const sun = new THREE.DirectionalLight(0xffffee, 0.8);
    sun.position.set(50, 80, 30);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.left = -80;
    sun.shadow.camera.right = 80;
    sun.shadow.camera.top = 80;
    sun.shadow.camera.bottom = -80;
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 200;
    scene.add(sun);

    const fill = new THREE.DirectionalLight(0x6699ff, 0.3);
    fill.position.set(-30, 40, -20);
    scene.add(fill);
}

function createWater() {
    const geometry = new THREE.PlaneGeometry(300, 300, 50, 50);
    const material = new THREE.MeshPhongMaterial({
        color: 0x0066aa,
        transparent: true,
        opacity: 0.85,
        shininess: 100,
        specular: 0x4488cc,
    });
    water = new THREE.Mesh(geometry, material);
    water.rotation.x = -Math.PI / 2;
    water.receiveShadow = true;
    scene.add(water);

    const positions = geometry.attributes.position;
    water.userData.waveTime = 0;
    water.userData.basePositions = new Float32Array(positions.array);
}

function createDock() {
    const dockGroup = new THREE.Group();

    const dockGeo = new THREE.BoxGeometry(80, 4, 8);
    const dockMat = new THREE.MeshPhongMaterial({ color: 0x888888 });
    const dockMain = new THREE.Mesh(dockGeo, dockMat);
    dockMain.position.set(0, 0, -28);
    dockMain.castShadow = true;
    dockMain.receiveShadow = true;
    dockGroup.add(dockMain);

    for (let i = -3; i <= 3; i++) {
        const pileGeo = new THREE.CylinderGeometry(0.5, 0.7, 6, 8);
        const pileMat = new THREE.MeshPhongMaterial({ color: 0x554433 });
        const pile = new THREE.Mesh(pileGeo, pileMat);
        pile.position.set(i * 10, -3, -28);
        pile.castShadow = true;
        dockGroup.add(pile);
    }

    const targetMarker = new THREE.Mesh(
        new THREE.BoxGeometry(30, 0.1, 2),
        new THREE.MeshBasicMaterial({ color: 0x00ff88, transparent: true, opacity: 0.5 })
    );
    targetMarker.position.set(DOCK_TARGET.position.x, 0.05, DOCK_TARGET.position.z + 3);
    dockGroup.add(targetMarker);

    const edgeGeo = new THREE.BoxGeometry(2, 5, 0.2);
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0xff6666, transparent: true, opacity: 0.7 });
    const leftEdge = new THREE.Mesh(edgeGeo, edgeMat);
    leftEdge.position.set(-15, 2.5, -23);
    dockGroup.add(leftEdge);
    const rightEdge = new THREE.Mesh(edgeGeo, edgeMat);
    rightEdge.position.set(15, 2.5, -23);
    dockGroup.add(rightEdge);

    for (let i = 0; i < 8; i++) {
        const light = new THREE.PointLight(0xffff88, 0.5, 15);
        light.position.set(-30 + i * 8.5, 5, -24);
        dockGroup.add(light);
    }

    dock = dockGroup;
    scene.add(dockGroup);
}

function createChannel() {
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0xffaa00, transparent: true, opacity: 0.3 });
    
    const leftEdge = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 0.1, CHANNEL.length),
        edgeMat
    );
    leftEdge.position.set(-CHANNEL.width / 2, 0.05, 0);
    scene.add(leftEdge);

    const rightEdge = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 0.1, CHANNEL.length),
        edgeMat
    );
    rightEdge.position.set(CHANNEL.width / 2, 0.05, 0);
    scene.add(rightEdge);

    for (let i = 0; i < 8; i++) {
        const buoyGeo = new THREE.SphereGeometry(0.5, 16, 16);
        const buoyMat = new THREE.MeshPhongMaterial({ 
            color: i % 2 === 0 ? 0xff0000 : 0x00ff00,
            emissive: i % 2 === 0 ? 0x440000 : 0x004400,
        });
        const buoy1 = new THREE.Mesh(buoyGeo, buoyMat);
        buoy1.position.set(-CHANNEL.width / 2, 1.5, -40 + i * 12);
        scene.add(buoy1);
        const buoy2 = new THREE.Mesh(buoyGeo, buoyMat.clone());
        buoy2.position.set(CHANNEL.width / 2, 1.5, -40 + i * 12);
        scene.add(buoy2);
    }
}

function createShip() {
    const shipGroup = new THREE.Group();

    const hullGeo = new THREE.BoxGeometry(8, 6, 28);
    hullGeo.translate(0, 0, 0);
    const hullMat = new THREE.MeshPhongMaterial({ color: 0xcc2222 });
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.position.y = 1;
    hull.castShadow = true;
    hull.receiveShadow = true;
    shipGroup.add(hull);

    const bowGeo = new THREE.ConeGeometry(4, 6, 4);
    const bow = new THREE.Mesh(bowGeo, hullMat);
    bow.rotation.x = Math.PI / 2;
    bow.rotation.y = Math.PI / 4;
    bow.position.set(0, 1, -17);
    bow.castShadow = true;
    shipGroup.add(bow);

    const sternGeo = new THREE.ConeGeometry(4, 4, 4);
    const stern = new THREE.Mesh(sternGeo, hullMat);
    stern.rotation.x = -Math.PI / 2;
    stern.rotation.y = Math.PI / 4;
    stern.position.set(0, 1, 17);
    stern.castShadow = true;
    shipGroup.add(stern);

    const deckGeo = new THREE.BoxGeometry(7, 1, 20);
    const deckMat = new THREE.MeshPhongMaterial({ color: 0x888888 });
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.position.set(0, 4.5, 0);
    deck.castShadow = true;
    shipGroup.add(deck);

    const bridgeGeo = new THREE.BoxGeometry(6, 5, 6);
    const bridgeMat = new THREE.MeshPhongMaterial({ color: 0xffffff });
    const bridge = new THREE.Mesh(bridgeGeo, bridgeMat);
    bridge.position.set(0, 7.5, 8);
    bridge.castShadow = true;
    shipGroup.add(bridge);

    const windowMat = new THREE.MeshBasicMaterial({ color: 0xffffaa });
    for (let i = 0; i < 4; i++) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(1, 0.8, 0.1), windowMat);
        win.position.set(-2.2 + i * 1.5, 8, 11.05);
        shipGroup.add(win);
    }

    const funnelGeo = new THREE.CylinderGeometry(0.8, 1, 4, 16);
    const funnelMat = new THREE.MeshPhongMaterial({ color: 0x333333 });
    const funnel = new THREE.Mesh(funnelGeo, funnelMat);
    funnel.position.set(0, 8, 2);
    funnel.castShadow = true;
    shipGroup.add(funnel);

    for (let side = -1; side <= 1; side += 2) {
        for (let i = 0; i < 3; i++) {
            const containerGeo = new THREE.BoxGeometry(2.2, 2, 5.5);
            const colors = [0x3366cc, 0xcc3333, 0x33aa33, 0xccaa33];
            const containerMat = new THREE.MeshPhongMaterial({ 
                color: colors[(i + (side > 0 ? 1 : 0)) % colors.length] 
            });
            const container = new THREE.Mesh(containerGeo, containerMat);
            container.position.set(side * 2.5, 6.5, -6 + i * 6);
            container.castShadow = true;
            shipGroup.add(container);
        }
    }

    for (let i = 0; i < 3; i++) {
        const bollardGeo = new THREE.CylinderGeometry(0.2, 0.3, 0.6, 12);
        const bollardMat = new THREE.MeshPhongMaterial({ color: 0x666666 });
        const bollard1 = new THREE.Mesh(bollardGeo, bollardMat);
        bollard1.position.set(-3.5, 5.2, -10 + i * 8);
        shipGroup.add(bollard1);
        const bollard2 = new THREE.Mesh(bollardGeo, bollardMat);
        bollard2.position.set(3.5, 5.2, -10 + i * 8);
        shipGroup.add(bollard2);
    }

    shipGroup.position.set(shipState.position.x, 0, shipState.position.z);
    shipGroup.rotation.y = shipState.rotation;

    ship = shipGroup;
    ship.userData.bollardPositions = [
        { x: -4, z: -10 },
        { x: 4, z: -10 },
        { x: -4, z: 0 },
        { x: 4, z: 0 },
        { x: -4, z: 10 },
        { x: 4, z: 10 },
    ];
    scene.add(shipGroup);
}

function createTugs() {
    TUG_CONFIGS.forEach((config, index) => {
        const tugGroup = new THREE.Group();

        const hullGeo = new THREE.BoxGeometry(2.5, 2, 6);
        const hullMat = new THREE.MeshPhongMaterial({ color: config.color });
        const hull = new THREE.Mesh(hullGeo, hullMat);
        hull.position.y = 0.8;
        hull.castShadow = true;
        tugGroup.add(hull);

        const bowGeo = new THREE.ConeGeometry(1.2, 2, 4);
        const bow = new THREE.Mesh(bowGeo, hullMat);
        bow.rotation.x = Math.PI / 2;
        bow.rotation.y = Math.PI / 4;
        bow.position.set(0, 0.8, -4);
        bow.castShadow = true;
        tugGroup.add(bow);

        const cabinGeo = new THREE.BoxGeometry(2, 1.8, 2);
        const cabinMat = new THREE.MeshPhongMaterial({ color: 0xffffff });
        const cabin = new THREE.Mesh(cabinGeo, cabinMat);
        cabin.position.set(0, 2.7, 1);
        cabin.castShadow = true;
        tugGroup.add(cabin);

        const tireGeo = new THREE.TorusGeometry(0.4, 0.15, 8, 16);
        const tireMat = new THREE.MeshPhongMaterial({ color: 0x222222 });
        for (let side = -1; side <= 1; side += 2) {
            for (let i = 0; i < 2; i++) {
                const tire = new THREE.Mesh(tireGeo, tireMat);
                tire.position.set(side * 1.35, 0.8, -1.5 + i * 3);
                tire.rotation.y = Math.PI / 2;
                tugGroup.add(tire);
            }
        }

        const glowMat = new THREE.MeshBasicMaterial({ 
            color: config.color, 
            transparent: true, 
            opacity: 0.3 
        });
        const glow = new THREE.Mesh(
            new THREE.SphereGeometry(2, 16, 16),
            glowMat
        );
        glow.position.y = 1;
        tugGroup.add(glow);

        tugGroup.position.set(config.position.x, 0, config.position.z);

        tugGroup.userData = {
            name: config.name,
            color: config.color,
            index: index,
            currentForce: { x: 0, z: 0 },
            targetForce: { x: 0, z: 0 },
            isActive: false,
        };

        tugs.push(tugGroup);
        scene.add(tugGroup);
    });

    updateTugStatusUI();
}

function createForceArrows() {
    tugs.forEach((tug) => {
        const arrowGroup = new THREE.Group();

        const lineGeo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(0, 0, -1),
        ]);
        const lineMat = new THREE.LineBasicMaterial({ color: tug.userData.color, linewidth: 2 });
        const line = new THREE.Line(lineGeo, lineMat);
        arrowGroup.add(line);

        const coneGeo = new THREE.ConeGeometry(0.3, 0.8, 8);
        const coneMat = new THREE.MeshBasicMaterial({ color: tug.userData.color });
        const cone = new THREE.Mesh(coneGeo, coneMat);
        cone.rotation.x = -Math.PI / 2;
        arrowGroup.add(cone);

        arrowGroup.userData.line = line;
        arrowGroup.userData.cone = cone;
        tug.userData.forceArrow = arrowGroup;
        forceArrows.push(arrowGroup);
        scene.add(arrowGroup);
    });

    const ropeMat = new THREE.LineDashedMaterial({ 
        color: 0x00ff88, 
        dashSize: 0.5, 
        gapSize: 0.3,
        linewidth: 2,
    });
    for (let i = 0; i < tugs.length; i++) {
        const ropeGeo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(0, 5, 0),
            new THREE.Vector3(0, 5, 0),
        ]);
        const rope = new THREE.Line(ropeGeo, ropeMat);
        rope.computeLineDistances();
        ropeLines.push(rope);
        scene.add(rope);
    }

    const resultGroup = new THREE.Group();
    const resultLineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 5, 0),
        new THREE.Vector3(0, 5, -1),
    ]);
    const resultLineMat = new THREE.LineBasicMaterial({ color: 0xffcc00, linewidth: 3 });
    const resultLine = new THREE.Line(resultLineGeo, resultLineMat);
    resultGroup.add(resultLine);

    const resultConeGeo = new THREE.ConeGeometry(0.5, 1.2, 8);
    const resultConeMat = new THREE.MeshBasicMaterial({ color: 0xffcc00 });
    const resultCone = new THREE.Mesh(resultConeGeo, resultConeMat);
    resultCone.rotation.x = -Math.PI / 2;
    resultGroup.add(resultCone);

    resultGroup.userData.line = resultLine;
    resultGroup.userData.cone = resultCone;
    resultantArrow = resultGroup;
    scene.add(resultGroup);
}

// ========== 交互 ==========
function setupEventListeners() {
    const canvas = renderer.domElement;

    canvas.addEventListener('mousedown', onMouseDown);
    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('mouseup', onMouseUp);
    canvas.addEventListener('mouseleave', onMouseUp);
    canvas.addEventListener('wheel', onMouseWheel);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
}

function onMouseDown(event) {
    if (!gameStarted || gameEnded) return;

    mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);

    const tugMeshes = tugs.map(t => t.children).flat();
    const intersects = raycaster.intersectObjects(tugMeshes, true);

    if (intersects.length > 0) {
        let obj = intersects[0].object;
        while (obj.parent && !tugs.includes(obj)) {
            obj = obj.parent;
        }
        if (tugs.includes(obj)) {
            isDragging = true;
            draggedTug = obj;
        }
    }
}

function onMouseMove(event) {
    mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;

    if (isDragging && draggedTug) {
        raycaster.setFromCamera(mouse, camera);
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
        const intersectPoint = new THREE.Vector3();
        raycaster.ray.intersectPlane(plane, intersectPoint);

        if (intersectPoint) {
            const x = Math.max(-CHANNEL.width / 2 + 3, Math.min(CHANNEL.width / 2 - 3, intersectPoint.x));
            const z = Math.max(-45, Math.min(50, intersectPoint.z));
            draggedTug.position.x = x;
            draggedTug.position.z = z;
            draggedTug.userData.isActive = true;
        }
    }

    if (event.buttons === 2) {
        camera.position.x -= event.movementX * 0.1;
        camera.position.y = Math.max(20, Math.min(120, camera.position.y - event.movementY * 0.1));
        camera.lookAt(ship.position.x, 0, ship.position.z);
    }
}

function onMouseUp() {
    if (isDragging && draggedTug) {
        draggedTug.userData.isActive = false;
    }
    isDragging = false;
    draggedTug = null;
}

function onMouseWheel(event) {
    const zoomSpeed = 0.001;
    const delta = event.deltaY * zoomSpeed;
    camera.position.y = Math.max(20, Math.min(120, camera.position.y * (1 + delta)));
    camera.position.z = Math.max(30, Math.min(150, camera.position.z * (1 + delta)));
    camera.lookAt(ship.position.x, 0, ship.position.z);
}

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

// ========== 物理模拟 ==========
function updatePhysics(dt) {
    if (!gameStarted || gameEnded || isPaused) return;

    let totalForceX = 0;
    let totalForceZ = 0;
    let totalTorque = 0;
    const tugForces = [];

    tugs.forEach((tug, idx) => {
        const tugPos = tug.position;
        const shipPos = ship.position;

        const dx = shipPos.x - tugPos.x;
        const dz = shipPos.z - tugPos.z;
        const dist = Math.sqrt(dx * dx + dz * dz);

        if (dist < PHYSICS.tugInfluenceRadius && dist > 0.1) {
            const nx = dx / dist;
            const nz = dz / dist;

            let falloff = 1 - (dist / PHYSICS.tugInfluenceRadius);
            falloff = falloff * falloff;
            const magnitude = PHYSICS.tugMaxForce * falloff;

            const targetFx = nx * magnitude;
            const targetFz = nz * magnitude;

            tug.userData.targetForce.x = targetFx;
            tug.userData.targetForce.z = targetFz;

            const alpha = 1 - Math.exp(-dt / PHYSICS.forceDelay);
            tug.userData.currentForce.x += (targetFx - tug.userData.currentForce.x) * alpha;
            tug.userData.currentForce.z += (targetFz - tug.userData.currentForce.z) * alpha;
        } else {
            tug.userData.targetForce.x = 0;
            tug.userData.targetForce.z = 0;
            const alpha = 1 - Math.exp(-dt / PHYSICS.forceDelay);
            tug.userData.currentForce.x += (0 - tug.userData.currentForce.x) * alpha;
            tug.userData.currentForce.z += (0 - tug.userData.currentForce.z) * alpha;
        }

        const fx = tug.userData.currentForce.x;
        const fz = tug.userData.currentForce.z;

        totalForceX += fx;
        totalForceZ += fz;
        tugForces.push({ fx, fz, tug });

        const cosR = Math.cos(-shipState.rotation);
        const sinR = Math.sin(-shipState.rotation);
        const relX = (tugPos.x - shipPos.x) * cosR - (tugPos.z - shipPos.z) * sinR;
        const relZ = (tugPos.x - shipPos.x) * sinR + (tugPos.z - shipPos.z) * cosR;

        const forceLocalX = fx * cosR + fz * sinR;
        const forceLocalZ = -fx * sinR + fz * cosR;

        const torque = -relX * forceLocalZ + relZ * forceLocalX;
        totalTorque += torque;
    });

    if (ship.userData.bollardPositions) {
        ship.userData.bollardPositions.forEach((bollard, idx) => {
            const cosR = Math.cos(shipState.rotation);
            const sinR = Math.sin(shipState.rotation);
            const worldX = ship.position.x + bollard.x * cosR - bollard.z * sinR;
            const worldZ = ship.position.z + bollard.x * sinR + bollard.z * cosR;

            const dockZ = DOCK_TARGET.position.z + 3;
            const targetX = worldX;
            const targetZ = dockZ;

            const dx = targetX - worldX;
            const dz = targetZ - worldZ;
            const dist = Math.sqrt(dx * dx + dz * dz);

            if (dist > PHYSICS.ropeLength && ship.position.z < 10) {
                const nx = dx / dist;
                const nz = dz / dist;
                const stretch = dist - PHYSICS.ropeLength;
                const ropeForce = PHYSICS.ropeStiffness * stretch * 0.1;

                totalForceX += nx * ropeForce;
                totalForceZ += nz * ropeForce;

                const cosR2 = Math.cos(-shipState.rotation);
                const sinR2 = Math.sin(-shipState.rotation);
                const relX = bollard.x;
                const relZ = bollard.z;
                const forceLocalX2 = (nx * ropeForce) * cosR2 + (nz * ropeForce) * sinR2;
                const forceLocalZ2 = -(nx * ropeForce) * sinR2 + (nz * ropeForce) * cosR2;
                totalTorque += (-relX * forceLocalZ2 + relZ * forceLocalX2) * 0.3;
            }
        });
    }

    const currentDrag = 0.5 + Math.abs(shipState.velocity.z) * 0.1;
    shipState.velocity.x += (totalForceX / PHYSICS.shipMass) * dt;
    shipState.velocity.z += (totalForceZ / PHYSICS.shipMass) * dt;

    shipState.velocity.x *= Math.pow(PHYSICS.waterDrag, dt * 60);
    shipState.velocity.z *= Math.pow(currentDrag, dt * 60);

    const speed = Math.sqrt(shipState.velocity.x ** 2 + shipState.velocity.z ** 2);
    if (speed > PHYSICS.maxShipSpeed) {
        shipState.velocity.x = (shipState.velocity.x / speed) * PHYSICS.maxShipSpeed;
        shipState.velocity.z = (shipState.velocity.z / speed) * PHYSICS.maxShipSpeed;
    }

    shipState.angularVelocity += (totalTorque / PHYSICS.shipInertia) * dt;
    shipState.angularVelocity *= Math.pow(PHYSICS.angularDrag, dt * 60);
    shipState.angularVelocity = Math.max(-PHYSICS.maxAngularSpeed, Math.min(PHYSICS.maxAngularSpeed, shipState.angularVelocity));

    shipState.position.x += shipState.velocity.x * dt * 10;
    shipState.position.z += shipState.velocity.z * dt * 10;
    shipState.rotation += shipState.angularVelocity * dt * 60;

    ship.position.x = shipState.position.x;
    ship.position.z = shipState.position.z;
    ship.rotation.y = shipState.rotation;

    if (Math.abs(shipState.position.x) > CHANNEL.width / 2 - 4) {
        endGame(false, '大船偏离航道！');
        return;
    }

    if (shipState.position.z < DOCK_TARGET.position.z - 5) {
        endGame(false, '大船撞向码头！');
        return;
    }

    const distToTarget = Math.sqrt(
        (shipState.position.x - DOCK_TARGET.position.x) ** 2 +
        (shipState.position.z - DOCK_TARGET.position.z) ** 2
    );
    const angleError = Math.abs(shipState.rotation - DOCK_TARGET.rotation);

    if (distToTarget < DOCK_TARGET.tolerance.position &&
        angleError < DOCK_TARGET.tolerance.rotation &&
        speed < DOCK_TARGET.tolerance.speed) {
        endGame(true);
        return;
    }

    updateForceArrows();
    updateRopeLines();
    updateResultantArrow(totalForceX, totalForceZ);
    updateShipDirection();
}

function updateForceArrows() {
    tugs.forEach((tug, idx) => {
        const arrow = tug.userData.forceArrow;
        const fx = tug.userData.currentForce.x;
        const fz = tug.userData.currentForce.z;
        const magnitude = Math.sqrt(fx * fx + fz * fz);

        if (magnitude > 0.5) {
            arrow.visible = true;
            const scale = magnitude / 20;
            arrow.position.set(tug.position.x, 3, tug.position.z);

            const angle = Math.atan2(fx, fz);
            arrow.rotation.y = angle;

            const line = arrow.userData.line;
            const cone = arrow.userData.cone;

            line.scale.z = scale * 8;
            line.position.z = 0;

            cone.scale.set(1 + scale * 0.5, 1 + scale * 0.5, 1 + scale * 0.5);
            cone.position.z = -scale * 8;
        } else {
            arrow.visible = false;
        }
    });
}

function updateRopeLines() {
    if (!ship.userData.bollardPositions) return;

    ropeLines.forEach((rope, idx) => {
        if (idx >= 3) return;
        const tug = tugs[idx];
        const bollard = ship.userData.bollardPositions[idx * 2];
        if (!bollard) {
            rope.visible = false;
            return;
        }

        const cosR = Math.cos(shipState.rotation);
        const sinR = Math.sin(shipState.rotation);
        const worldX = ship.position.x + bollard.x * cosR - bollard.z * sinR;
        const worldZ = ship.position.z + bollard.x * sinR + bollard.z * cosR;

        const dx = worldX - tug.position.x;
        const dz = worldZ - tug.position.z;
        const dist = Math.sqrt(dx * dx + dz * dz);

        if (dist < PHYSICS.tugInfluenceRadius) {
            rope.visible = true;
            const positions = rope.geometry.attributes.position;
            positions.setXYZ(0, tug.position.x, 2, tug.position.z);
            positions.setXYZ(1, worldX, 5, worldZ);
            positions.needsUpdate = true;
            rope.computeLineDistances();
        } else {
            rope.visible = false;
        }
    });
}

function updateResultantArrow(fx, fz) {
    const magnitude = Math.sqrt(fx * fx + fz * fz);
    if (magnitude > 1) {
        resultantArrow.visible = true;
        resultantArrow.position.set(ship.position.x, 6, ship.position.z);
        const angle = Math.atan2(fx, fz);
        resultantArrow.rotation.y = angle;

        const scale = Math.min(magnitude / 50, 3);
        resultantArrow.userData.line.scale.z = scale * 6;
        resultantArrow.userData.cone.scale.set(1 + scale, 1 + scale, 1 + scale);
        resultantArrow.userData.cone.position.z = -scale * 6;
    } else {
        resultantArrow.visible = false;
    }
}

function updateShipDirection() {
    const targetDirZ = shipState.velocity.z;
    if (Math.abs(targetDirZ) > 0.05) {
        const targetRot = Math.atan2(shipState.velocity.x, -shipState.velocity.z) * 0.3;
        shipState.rotation += (targetRot - shipState.rotation) * 0.02;
    }
}

function updateWater(dt) {
    water.userData.waveTime += dt;
    const positions = water.geometry.attributes.position;
    const base = water.userData.basePositions;
    const t = water.userData.waveTime;

    for (let i = 0; i < positions.count; i++) {
        const x = base[i * 3];
        const z = base[i * 3 + 2];
        positions.setY(i,
            Math.sin(x * 0.05 + t) * 0.2 +
            Math.cos(z * 0.07 + t * 0.8) * 0.15
        );
    }
    positions.needsUpdate = true;
    water.geometry.computeVertexNormals();
}

// ========== UI更新 ==========
function updateUI() {
    if (!gameStarted || gameEnded) return;

    const speed = Math.sqrt(shipState.velocity.x ** 2 + shipState.velocity.z ** 2) * 10;
    const angleDeg = (shipState.rotation * 180 / Math.PI) % 360;
    const angleErrDeg = Math.abs(shipState.rotation - DOCK_TARGET.rotation) * 180 / Math.PI;
    const distToTarget = Math.sqrt(
        (shipState.position.x - DOCK_TARGET.position.x) ** 2 +
        (shipState.position.z - DOCK_TARGET.position.z) ** 2
    );

    let totalForce = 0;
    tugs.forEach(tug => {
        totalForce += Math.sqrt(tug.userData.currentForce.x ** 2 + tug.userData.currentForce.z ** 2);
    });

    document.getElementById('ship-speed').textContent = speed.toFixed(2) + ' m/s';
    document.getElementById('ship-speed').className = 'stat-value' + 
        (speed > 1.5 ? ' danger' : speed > 0.8 ? ' warning' : '');

    document.getElementById('ship-angle').textContent = angleDeg.toFixed(1) + '°';
    document.getElementById('ship-distance').textContent = distToTarget.toFixed(1) + ' m';
    document.getElementById('angle-error').textContent = angleErrDeg.toFixed(1) + '°';
    document.getElementById('angle-error').className = 'stat-value' +
        (angleErrDeg > 15 ? ' danger' : angleErrDeg > 5 ? ' warning' : ' success');

    document.getElementById('total-force').textContent = totalForce.toFixed(0) + ' kN';
    document.getElementById('force-bar-fill').style.width = Math.min(totalForce / 200 * 100, 100) + '%';

    elapsedTime = (Date.now() - startTime) / 1000;
    document.getElementById('elapsed-time').textContent = elapsedTime.toFixed(1) + 's';

    updateTugStatusUI();
}

function updateTugStatusUI() {
    const container = document.getElementById('tug-status-list');
    container.innerHTML = '';
    tugs.forEach((tug) => {
        const force = Math.sqrt(tug.userData.currentForce.x ** 2 + tug.userData.currentForce.z ** 2);
        const colorHex = '#' + tug.userData.color.toString(16).padStart(6, '0');
        const div = document.createElement('div');
        div.innerHTML = `
            <div class="tug-info">
                <div class="tug-color" style="background: ${colorHex}"></div>
                <span style="flex: 1;">${tug.userData.name}</span>
                <span class="stat-value" style="font-size: 12px;">${force.toFixed(0)} kN</span>
            </div>
        `;
        container.appendChild(div);
    });
}

// ========== 游戏控制 ==========
function startGame() {
    document.getElementById('instruction').classList.add('hidden');
    document.getElementById('info-panel').classList.remove('hidden');
    document.getElementById('status-panel').classList.remove('hidden');
    document.getElementById('control-panel').classList.remove('hidden');
    document.getElementById('legend').classList.remove('hidden');
    gameStarted = true;
    gameEnded = false;
    startTime = Date.now();
    resetShipState();
}

function resetGame() {
    document.getElementById('score-modal').style.display = 'none';
    resetShipState();
    tugs.forEach((tug, idx) => {
        const config = TUG_CONFIGS[idx];
        tug.position.set(config.position.x, 0, config.position.z);
        tug.userData.currentForce = { x: 0, z: 0 };
        tug.userData.targetForce = { x: 0, z: 0 };
        tug.userData.isActive = false;
    });
    gameEnded = false;
    isPaused = false;
    startTime = Date.now();
    document.getElementById('pause-btn').textContent = '⏸️ 暂停';
}

function resetShipState() {
    shipState = {
        position: { x: 0, z: 40 },
        velocity: { x: 0, z: -0.5 },
        rotation: 0,
        angularVelocity: 0,
    };
    ship.position.set(shipState.position.x, 0, shipState.position.z);
    ship.rotation.y = 0;
}

function togglePause() {
    isPaused = !isPaused;
    document.getElementById('pause-btn').textContent = isPaused ? '▶️ 继续' : '⏸️ 暂停';
}

function endGame(success, failReason) {
    gameEnded = true;

    const modal = document.getElementById('score-modal');
    const title = document.getElementById('score-title');
    const scoreDisplay = document.getElementById('score-display');
    const breakdown = document.getElementById('score-breakdown');
    const comment = document.getElementById('score-comment');

    let score = 0;
    let items = [];

    if (success) {
        title.textContent = '🎉 靠泊成功！';
        title.className = 'success';

        const distToTarget = Math.sqrt(
            (shipState.position.x - DOCK_TARGET.position.x) ** 2 +
            (shipState.position.z - DOCK_TARGET.position.z) ** 2
        );
        const angleErrDeg = Math.abs(shipState.rotation - DOCK_TARGET.rotation) * 180 / Math.PI;
        const speed = Math.sqrt(shipState.velocity.x ** 2 + shipState.velocity.z ** 2) * 10;

        const positionScore = Math.max(0, 100 - distToTarget * 10);
        const angleScore = Math.max(0, 100 - angleErrDeg * 5);
        const speedScore = Math.max(0, 100 - speed * 50);
        const timeBonus = Math.max(0, 100 - elapsedTime * 0.5);

        items = [
            ['位置精度', positionScore.toFixed(0) + ' / 100'],
            ['角度误差', angleScore.toFixed(0) + ' / 100'],
            ['靠泊速度', speedScore.toFixed(0) + ' / 100'],
            ['时间奖励', timeBonus.toFixed(0) + ' / 100'],
        ];

        score = (positionScore + angleScore + speedScore + timeBonus) / 4;

        if (score >= 90) {
            comment.textContent = '完美靠泊！你是顶级引航员！⭐⭐⭐';
        } else if (score >= 75) {
            comment.textContent = '优秀！非常专业的操作。⭐⭐';
        } else if (score >= 60) {
            comment.textContent = '及格，还有提升空间。⭐';
        } else {
            comment.textContent = '勉强成功，下次稳一点。';
        }
    } else {
        title.textContent = '💥 ' + (failReason || '靠泊失败！');
        title.className = 'fail';
        score = 0;
        items = [
            ['结果', '任务失败'],
            ['用时', elapsedTime.toFixed(1) + 's'],
        ];
        comment.textContent = '注意大船惯性，提前规划拖轮位置！';
    }

    scoreDisplay.textContent = score.toFixed(0);
    breakdown.innerHTML = items.map(([k, v]) => `<div><span>${k}</span><span>${v}</span></div>`).join('');
    modal.style.display = 'block';
}

// ========== 主循环 ==========
let lastTime = Date.now();
function animate() {
    requestAnimationFrame(animate);

    const now = Date.now();
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    updateWater(dt);
    updatePhysics(dt);
    updateUI();

    renderer.render(scene, camera);
}

// 启动
init();
