// ============================================================================
// JUNGLE TRAIL - DOCUMENTARY EXPERIENCE
// A photorealistic first-person exploration game
// All assets generated procedurally - zero external files
// ============================================================================

import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SAOPass } from 'three/addons/postprocessing/SAOPass.js';
import { AfterimagePass } from 'three/addons/postprocessing/AfterimagePass.js';

// Global state
let scene, camera, renderer, composer, controls;
let clock, deltaTime;
let playerVelocity = new THREE.Vector3();
let playerDirection = new THREE.Vector3();
let moveForward = false, moveBackward = false, moveLeft = false, moveRight = false;
let canJump = false;
let prevTime = performance.now();

// Audio context for procedural sound
let audioContext;
let soundNodes = {};

// Path waypoints for the winding trail
const pathPoints = [];
const pathWidth = [];

// Initialize everything
init();
animate();

function init() {
    // Scene setup
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1a281f);
    scene.fog = new THREE.FogExp2(0x1a281f, 0.015);

    // Camera
    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 500);
    camera.position.set(0, 1.7, 0);

    // Renderer
    renderer = new THREE.WebGLRenderer({ 
        antialias: true, 
        powerPreference: 'high-performance' 
    });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.8;
    document.body.appendChild(renderer.domElement);

    // Controls
    controls = new PointerLockControls(camera, document.body);
    
    document.addEventListener('click', () => {
        if (!audioContext) initAudio();
        controls.lock();
    });

    controls.addEventListener('lock', () => {
        document.getElementById('loading').style.display = 'none';
    });

    controls.addEventListener('unlock', () => {
        document.getElementById('loading').style.display = 'block';
        document.getElementById('loading').textContent = 'Click to continue';
    });

    // Movement handlers
    const onKeyDown = (event) => {
        switch (event.code) {
            case 'ArrowUp': case 'KeyW': moveForward = true; break;
            case 'ArrowLeft': case 'KeyA': moveLeft = true; break;
            case 'ArrowDown': case 'KeyS': moveBackward = true; break;
            case 'ArrowRight': case 'KeyD': moveRight = true; break;
            case 'Space': if (canJump) playerVelocity.y += 5; canJump = false; break;
        }
    };

    const onKeyUp = (event) => {
        switch (event.code) {
            case 'ArrowUp': case 'KeyW': moveForward = false; break;
            case 'ArrowLeft': case 'KeyA': moveLeft = false; break;
            case 'ArrowDown': case 'KeyS': moveBackward = false; break;
            case 'ArrowRight': case 'KeyD': moveRight = false; break;
        }
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);

    clock = new THREE.Clock();

    // Generate path geometry first
    generatePathGeometry();
    
    // Build systems in order
    buildTerrainAndPath();
    buildVegetation();
    buildLightingAndAtmosphere();
    buildStoneRuins();
    buildWaterfall();
    initProceduralSound();
    buildPostProcessing();

    window.addEventListener('resize', onWindowResize);
}

// ============================================================================
// SYSTEM 1: TERRAIN AND PATH GEOMETRY
// ============================================================================

function generatePathGeometry() {
    // Create a winding path through the jungle
    // Starting dense, narrowing, then opening into ruins clearing
    
    const segments = 50;
    const pathLength = 150;
    
    for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const progress = t;
        
        // Winding curve that starts dense and opens up
        let x = Math.sin(t * Math.PI * 2) * 8 * (1 - t * 0.5);
        let z = -t * pathLength;
        
        // Add some organic variation
        x += Math.sin(t * Math.PI * 6) * 2 * Math.sin(t * Math.PI);
        
        pathPoints.push(new THREE.Vector3(x, 0, z));
        
        // Path width varies - narrow in middle, wider at start and end clearing
        let width = 3 + Math.sin(t * Math.PI) * 2;
        if (t > 0.85) width = 15 + (t - 0.85) * 50; // Opens into clearing
        pathWidth.push(width);
    }
}

function buildTerrainAndPath() {
    // Create terrain heightmap using layered noise
    const terrainSize = 200;
    const terrainSegments = 256;
    
    // Create height data
    const heights = new Float32Array((terrainSegments + 1) * (terrainSegments + 1));
    const colors = new Float32Array((terrainSegments + 1) * (terrainSegments + 1) * 3);
    
    for (let z = 0; z <= terrainSegments; z++) {
        for (let x = 0; x <= terrainSegments; x++) {
            const idx = z * (terrainSegments + 1) + x;
            
            // World coordinates
            const wx = (x / terrainSegments - 0.5) * terrainSize;
            const wz = (z / terrainSegments - 0.5) * terrainSize + 50;
            
            // Layered noise for natural terrain
            let height = 0;
            height += fbm(wx * 0.02, wz * 0.02, 4) * 8;
            height += fbm(wx * 0.08, wz * 0.08, 3) * 2;
            height += fbm(wx * 0.2, wz * 0.2, 2) * 0.5;
            
            // Flatten along path
            const pathDist = distanceToPath(wx, wz);
            const pathInfluence = Math.max(0, 1 - pathDist / 8);
            height *= (1 - pathInfluence * 0.8);
            
            // Add slight slope for water drainage
            height -= wz * 0.01;
            
            heights[idx] = height;
            
            // Color based on height and path proximity
            const baseColor = getTerrainColor(pathDist, height);
            colors[idx * 3] = baseColor[0];
            colors[idx * 3 + 1] = baseColor[1];
            colors[idx * 3 + 2] = baseColor[2];
        }
    }
    
    // Create terrain mesh
    const geometry = new THREE.PlaneGeometry(terrainSize, terrainSize, terrainSegments, terrainSegments);
    geometry.rotateX(-Math.PI / 2);
    
    // Apply heights
    const positions = geometry.attributes.position.array;
    for (let z = 0; z <= terrainSegments; z++) {
        for (let x = 0; x <= terrainSegments; x++) {
            const idx = z * (terrainSegments + 1) + x;
            positions[idx * 3 + 1] = heights[idx];
        }
    }
    geometry.attributes.position.needsUpdate = true;
    geometry.computeVertexNormals();
    
    // Add vertex colors
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    
    // Terrain material with custom shader for wet look
    const terrainMaterial = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.9,
        metalness: 0.0,
        side: THREE.DoubleSide
    });
    
    const terrain = new THREE.Mesh(geometry, terrainMaterial);
    terrain.receiveShadow = true;
    scene.add(terrain);
    
    // Create path surface (dirt/mud trail)
    createPathSurface();
}

function createPathSurface() {
    // Create the actual walkable path
    const pathGeometry = new THREE.BufferGeometry();
    const vertices = [];
    const uvs = [];
    const colors = [];
    
    for (let i = 0; i < pathPoints.length - 1; i++) {
        const p1 = pathPoints[i];
        const p2 = pathPoints[i + 1];
        const width1 = pathWidth[i];
        const width2 = pathWidth[i + 1];
        
        // Direction perpendicular to path
        const dir = new THREE.Vector3().subVectors(p2, p1).normalize();
        const perp = new THREE.Vector3(-dir.z, 0, dir.x);
        
        // Get terrain height at each point
        const h1 = getTerrainHeight(p1.x, p1.z);
        const h2 = getTerrainHeight(p2.x, p2.z);
        
        // Left side
        vertices.push(
            p1.x - perp.x * width1 / 2, h1 + 0.05, p1.z - perp.z * width1 / 2,
            p2.x - perp.x * width2 / 2, h2 + 0.05, p2.z - perp.z * width2 / 2,
            p1.x + perp.x * width1 / 2, h1 + 0.05, p1.z + perp.z * width1 / 2
        );
        
        // Right side
        vertices.push(
            p2.x - perp.x * width2 / 2, h2 + 0.05, p2.z - perp.z * width2 / 2,
            p2.x + perp.x * width2 / 2, h2 + 0.05, p2.z + perp.z * width2 / 2,
            p1.x + perp.x * width1 / 2, h1 + 0.05, p1.z + perp.z * width1 / 2
        );
        
        // Colors - muddy brown with variation
        const mudColor = [0.35 + Math.random() * 0.1, 0.25 + Math.random() * 0.08, 0.15 + Math.random() * 0.05];
        for (let j = 0; j < 6; j++) {
            colors.push(...mudColor);
        }
    }
    
    pathGeometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    pathGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    pathGeometry.computeVertexNormals();
    
    const pathMaterial = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.95,
        metalness: 0.0
    });
    
    const pathMesh = new THREE.Mesh(pathGeometry, pathMaterial);
    pathMesh.receiveShadow = true;
    scene.add(pathMesh);
}

// Simple FBM noise function
function fbm(x, y, octaves) {
    let value = 0;
    let amplitude = 1;
    let frequency = 1;
    let maxValue = 0;
    
    for (let i = 0; i < octaves; i++) {
        value += amplitude * pseudoNoise(x * frequency, y * frequency);
        maxValue += amplitude;
        amplitude *= 0.5;
        frequency *= 2;
    }
    
    return value / maxValue;
}

function pseudoNoise(x, y) {
    const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    return n - Math.floor(n);
}

function distanceToPath(x, z) {
    let minDist = Infinity;
    for (const point of pathPoints) {
        const dist = Math.sqrt((x - point.x) ** 2 + (z - point.z) ** 2);
        minDist = Math.min(minDist, dist);
    }
    return minDist;
}

function getTerrainHeight(x, z) {
    // Simplified height lookup
    let height = fbm(x * 0.02, z * 0.02, 4) * 8;
    height += fbm(x * 0.08, z * 0.08, 3) * 2;
    height *= (1 - Math.max(0, 1 - distanceToPath(x, z) / 8) * 0.8);
    height -= z * 0.01;
    return height;
}

function getTerrainColor(pathDist, height) {
    // Rich jungle soil colors
    if (pathDist < 3) {
        // Path area - muddy brown
        return [0.35, 0.25, 0.15];
    } else if (pathDist < 8) {
        // Near path - disturbed earth
        return [0.28, 0.22, 0.12];
    } else {
        // Forest floor - dark rich soil with leaf litter
        const variation = pseudoNoise(pathDist, height) * 0.1;
        return [0.15 + variation, 0.12 + variation, 0.08];
    }
}

// ============================================================================
// SYSTEM 2: VEGETATION (TREES, VINES, FERNS, GROUND COVER)
// ============================================================================

function buildVegetation() {
    // Tree textures generated procedurally
    const treeTextures = generateTreeTextures();
    
    // Dense canopy at start, thinning toward ruins
    for (let i = 0; i < 300; i++) {
        const t = i / 300;
        const density = 1 - t * 0.6; // Less dense near ruins
        
        if (Math.random() > density) continue;
        
        // Position away from path
        const angle = Math.random() * Math.PI * 2;
        const dist = 8 + Math.random() * 40 * (1 - t * 0.3);
        
        // Find position along path
        const pathIdx = Math.floor(t * (pathPoints.length - 1));
        const pathPoint = pathPoints[pathIdx];
        
        const x = pathPoint.x + Math.cos(angle) * dist;
        const z = pathPoint.z + Math.sin(angle) * dist;
        const y = getTerrainHeight(x, z);
        
        // Skip if too close to path
        if (distanceToPath(x, z) < 6) continue;
        
        // Create tree
        const treeHeight = 15 + Math.random() * 20;
        const trunkRadius = 0.3 + Math.random() * 0.5;
        
        createTree(x, y, z, treeHeight, trunkRadius, treeTextures);
    }
    
    // Understory vegetation - ferns, small plants
    for (let i = 0; i < 800; i++) {
        const t = i / 800;
        const angle = Math.random() * Math.PI * 2;
        const dist = 4 + Math.random() * 20;
        
        const pathIdx = Math.floor(Math.random() * pathPoints.length);
        const pathPoint = pathPoints[pathIdx];
        
        const x = pathPoint.x + Math.cos(angle) * dist;
        const z = pathPoint.z + Math.sin(angle) * dist;
        const y = getTerrainHeight(x, z);
        
        if (distanceToPath(x, z) < 2) continue;
        
        createUnderstoryPlant(x, y, z);
    }
    
    // Hanging vines from trees
    for (let i = 0; i < 150; i++) {
        const pathIdx = Math.floor(Math.random() * pathPoints.length * 0.7);
        const pathPoint = pathPoints[pathIdx];
        
        const angle = Math.random() * Math.PI * 2;
        const dist = 10 + Math.random() * 25;
        
        const x = pathPoint.x + Math.cos(angle) * dist;
        const z = pathPoint.z + Math.sin(angle) * dist;
        const y = getTerrainHeight(x, z);
        
        createVine(x, y + 15, z, 8 + Math.random() * 12);
    }
}

function generateTreeTextures() {
    // Generate bark texture
    const barkCanvas = document.createElement('canvas');
    barkCanvas.width = 512;
    barkCanvas.height = 512;
    const barkCtx = barkCanvas.getContext('2d');
    
    // Base bark color
    barkCtx.fillStyle = '#3d2817';
    barkCtx.fillRect(0, 0, 512, 512);
    
    // Add bark details
    for (let i = 0; i < 2000; i++) {
        const x = Math.random() * 512;
        const y = Math.random() * 512;
        const len = 5 + Math.random() * 20;
        const angle = Math.random() * Math.PI * 2;
        
        barkCtx.strokeStyle = `rgba(${40 + Math.random() * 30}, ${25 + Math.random() * 20}, ${15 + Math.random() * 10}, ${0.3 + Math.random() * 0.4})`;
        barkCtx.lineWidth = 1 + Math.random() * 2;
        
        barkCtx.beginPath();
        barkCtx.moveTo(x, y);
        barkCtx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
        barkCtx.stroke();
    }
    
    // Vertical bark ridges
    for (let i = 0; i < 50; i++) {
        const x = Math.random() * 512;
        barkCtx.strokeStyle = `rgba(30, 20, 10, 0.2)`;
        barkCtx.lineWidth = 2 + Math.random() * 4;
        
        barkCtx.beginPath();
        barkCtx.moveTo(x, 0);
        for (let y = 0; y < 512; y += 10) {
            barkCtx.lineTo(x + Math.sin(y * 0.1) * 5, y);
        }
        barkCtx.stroke();
    }
    
    const barkTexture = new THREE.CanvasTexture(barkCanvas);
    barkTexture.wrapS = THREE.RepeatWrapping;
    barkTexture.wrapT = THREE.RepeatWrapping;
    
    // Generate leaf texture
    const leafCanvas = document.createElement('canvas');
    leafCanvas.width = 512;
    leafCanvas.height = 512;
    const leafCtx = leafCanvas.getContext('2d');
    
    // Transparent background
    leafCtx.clearRect(0, 0, 512, 512);
    
    // Draw multiple leaves
    for (let i = 0; i < 100; i++) {
        const cx = Math.random() * 512;
        const cy = Math.random() * 512;
        const size = 20 + Math.random() * 40;
        const rotation = Math.random() * Math.PI * 2;
        
        leafCtx.save();
        leafCtx.translate(cx, cy);
        leafCtx.rotate(rotation);
        
        // Leaf gradient - deep jungle greens
        const gradient = leafCtx.createRadialGradient(0, 0, 0, 0, 0, size);
        const greenVar = Math.random() * 40;
        gradient.addColorStop(0, `rgb(${20 + greenVar}, ${80 + greenVar}, ${30 + greenVar})`);
        gradient.addColorStop(0.7, `rgb(${15 + greenVar}, ${60 + greenVar}, ${25 + greenVar})`);
        gradient.addColorStop(1, `rgba(${10 + greenVar}, ${40 + greenVar}, ${20 + greenVar}, 0)`);
        
        leafCtx.fillStyle = gradient;
        leafCtx.beginPath();
        leafCtx.ellipse(0, 0, size, size * 0.4, 0, 0, Math.PI * 2);
        leafCtx.fill();
        
        // Leaf vein
        leafCtx.strokeStyle = `rgba(${30 + greenVar}, ${100 + greenVar}, ${40 + greenVar}, 0.5)`;
        leafCtx.lineWidth = 1;
        leafCtx.beginPath();
        leafCtx.moveTo(-size * 0.8, 0);
        leafCtx.lineTo(size * 0.8, 0);
        leafCtx.stroke();
        
        leafCtx.restore();
    }
    
    const leafTexture = new THREE.CanvasTexture(leafCanvas);
    
    return { bark: barkTexture, leaf: leafTexture };
}

function createTree(x, y, z, height, trunkRadius, textures) {
    const treeGroup = new THREE.Group();
    treeGroup.position.set(x, y, z);
    
    // Trunk with slight curve
    const trunkGeometry = new THREE.CylinderGeometry(trunkRadius * 0.7, trunkRadius, height * 0.6, 8);
    const trunkMaterial = new THREE.MeshStandardMaterial({
        map: textures.bark,
        roughness: 0.9,
        bumpMap: textures.bark,
        bumpScale: 0.02
    });
    const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
    trunk.position.y = height * 0.3;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    treeGroup.add(trunk);
    
    // Upper trunk branches
    for (let i = 0; i < 4; i++) {
        const branchAngle = (i / 4) * Math.PI * 2;
        const branchLength = height * 0.2;
        const branchRadius = trunkRadius * 0.4;
        
        const branchGeom = new THREE.CylinderGeometry(branchRadius * 0.5, branchRadius, branchLength, 6);
        const branch = new THREE.Mesh(branchGeom, trunkMaterial);
        
        branch.position.set(
            Math.cos(branchAngle) * trunkRadius,
            height * 0.55,
            Math.sin(branchAngle) * trunkRadius
        );
        branch.rotation.z = Math.PI / 3;
        branch.rotation.y = -branchAngle;
        branch.castShadow = true;
        treeGroup.add(branch);
    }
    
    // Canopy - multiple layers of foliage
    const canopyLevels = 3;
    for (let level = 0; level < canopyLevels; level++) {
        const levelY = height * 0.5 + level * height * 0.15;
        const levelRadius = (height * 0.3) * (1 - level * 0.2);
        
        // Create clustered spheres for natural canopy
        const numClusters = 5 + Math.floor(Math.random() * 5);
        for (let c = 0; c < numClusters; c++) {
            const clusterRadius = levelRadius * (0.3 + Math.random() * 0.3);
            const clusterGeom = new THREE.SphereGeometry(clusterRadius, 8, 8);
            
            const leafMaterial = new THREE.MeshStandardMaterial({
                map: textures.leaf,
                alphaTest: 0.5,
                roughness: 0.8,
                side: THREE.DoubleSide,
                color: new THREE.Color().setHSL(0.25 + Math.random() * 0.1, 0.6 + Math.random() * 0.2, 0.15 + Math.random() * 0.1)
            });
            
            const cluster = new THREE.Mesh(clusterGeom, leafMaterial);
            
            // Position clusters naturally
            const angle = (c / numClusters) * Math.PI * 2;
            const dist = Math.random() * levelRadius * 0.5;
            cluster.position.set(
                Math.cos(angle) * dist,
                levelY + Math.random() * height * 0.1,
                Math.sin(angle) * dist
            );
            
            cluster.castShadow = true;
            cluster.receiveShadow = true;
            treeGroup.add(cluster);
        }
    }
    
    scene.add(treeGroup);
}

function createUnderstoryPlant(x, y, z) {
    const plantType = Math.random();
    
    if (plantType < 0.4) {
        // Fern
        const fernGroup = new THREE.Group();
        fernGroup.position.set(x, y, z);
        
        const frondCount = 5 + Math.floor(Math.random() * 8);
        const frondMaterial = new THREE.MeshStandardMaterial({
            color: new THREE.Color().setHSL(0.28, 0.5, 0.2),
            roughness: 0.7,
            side: THREE.DoubleSide
        });
        
        for (let i = 0; i < frondCount; i++) {
            const frondGeom = new THREE.PlaneGeometry(0.3, 0.8);
            const frond = new THREE.Mesh(frondGeom, frondMaterial);
            
            const angle = (i / frondCount) * Math.PI * 2;
            frond.position.set(Math.cos(angle) * 0.1, 0.4, Math.sin(angle) * 0.1);
            frond.rotation.y = angle;
            frond.rotation.x = -0.3;
            
            fernGroup.add(frond);
        }
        
        scene.add(fernGroup);
    } else if (plantType < 0.7) {
        // Small ground plant
        const plantGeom = new THREE.ConeGeometry(0.15, 0.4, 6);
        const plantMaterial = new THREE.MeshStandardMaterial({
            color: new THREE.Color().setHSL(0.3, 0.4, 0.15),
            roughness: 0.8
        });
        
        const plant = new THREE.Mesh(plantGeom, plantMaterial);
        plant.position.set(x, y + 0.2, z);
        plant.rotation.set(Math.random() * 0.3, Math.random() * Math.PI, Math.random() * 0.3);
        scene.add(plant);
    } else {
        // Broad leaf plant
        const leafGeom = new THREE.SphereGeometry(0.3, 6, 6);
        const leafMaterial = new THREE.MeshStandardMaterial({
            color: new THREE.Color().setHSL(0.25, 0.5, 0.18),
            roughness: 0.6,
            side: THREE.DoubleSide
        });
        
        const leaf = new THREE.Mesh(leafGeom, leafMaterial);
        leaf.position.set(x, y + 0.3, z);
        leaf.scale.set(1, 0.2, 1);
        leaf.rotation.y = Math.random() * Math.PI;
        scene.add(leaf);
    }
}

function createVine(x, y, z, length) {
    const points = [];
    const segments = 20;
    
    for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        points.push(new THREE.Vector3(
            x + (Math.random() - 0.5) * 0.3 * t,
            y - t * length,
            z + (Math.random() - 0.5) * 0.3 * t
        ));
    }
    
    const vineGeom = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 20, 0.03, 6, false);
    const vineMaterial = new THREE.MeshStandardMaterial({
        color: new THREE.Color().setHSL(0.25, 0.3, 0.15),
        roughness: 0.8
    });
    
    const vine = new THREE.Mesh(vineGeom, vineMaterial);
    vine.castShadow = true;
    scene.add(vine);
}

// ============================================================================
// SYSTEM 3: LIGHTING AND ATMOSPHERE
// ============================================================================

function buildLightingAndAtmosphere() {
    // Ambient light - filtered through canopy
    const ambientLight = new THREE.AmbientLight(0x2a3a2a, 0.4);
    scene.add(ambientLight);
    
    // Main sun light filtering through canopy (god rays effect)
    const sunLight = new THREE.DirectionalLight(0xfff5e6, 1.2);
    sunLight.position.set(50, 80, 30);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 200;
    sunLight.shadow.camera.left = -50;
    sunLight.shadow.camera.right = 50;
    sunLight.shadow.camera.top = 50;
    sunLight.shadow.camera.bottom = -50;
    sunLight.shadow.bias = -0.0001;
    scene.add(sunLight);
    
    // Fill lights for depth
    const fillLight1 = new THREE.DirectionalLight(0x4a6a4a, 0.3);
    fillLight1.position.set(-30, 40, -20);
    scene.add(fillLight1);
    
    const fillLight2 = new THREE.DirectionalLight(0x3a5a3a, 0.2);
    fillLight2.position.set(20, 30, -40);
    scene.add(fillLight2);
    
    // Volumetric mist particles
    createVolumetricMist();
    
    // Light shafts through canopy
    createLightShafts();
}

function createVolumetricMist() {
    // Create mist using many small transparent spheres
    const mistParticles = [];
    const mistGeometry = new THREE.SphereGeometry(1, 4, 4);
    const mistMaterial = new THREE.MeshBasicMaterial({
        color: 0x8fbc8f,
        transparent: true,
        opacity: 0.03,
        depthWrite: false,
        blending: THREE.AdditiveBlending
    });
    
    for (let i = 0; i < 500; i++) {
        const mist = new THREE.Mesh(mistGeometry, mistMaterial.clone());
        
        // Distribute along path, denser in forest areas
        const t = Math.random();
        const pathIdx = Math.floor(t * pathPoints.length);
        const pathPoint = pathPoints[pathIdx];
        
        const angle = Math.random() * Math.PI * 2;
        const dist = Math.random() * 30;
        
        mist.position.set(
            pathPoint.x + Math.cos(angle) * dist,
            1 + Math.random() * 8,
            pathPoint.z + Math.sin(angle) * dist
        );
        
        mist.scale.setScalar(2 + Math.random() * 4);
        mist.material.opacity = 0.02 + Math.random() * 0.03;
        
        scene.add(mist);
        mistParticles.push(mist);
    }
    
    // Animate mist
    function animateMist() {
        for (const mist of mistParticles) {
            mist.position.y += Math.sin(Date.now() * 0.001 + mist.position.x) * 0.002;
            mist.material.opacity = 0.02 + Math.sin(Date.now() * 0.002 + mist.position.z) * 0.01;
        }
        requestAnimationFrame(animateMist);
    }
    animateMist();
}

function createLightShafts() {
    // Create god ray effect using transparent cones
    const shaftMaterial = new THREE.MeshBasicMaterial({
        color: 0xfff5e6,
        transparent: true,
        opacity: 0.04,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide
    });
    
    // Place light shafts where canopy gaps would be
    for (let i = 0; i < 15; i++) {
        const shaftGeom = new THREE.ConeGeometry(3, 20, 8, 1, true);
        const shaft = new THREE.Mesh(shaftGeom, shaftMaterial.clone());
        
        const t = i / 15;
        const pathIdx = Math.floor(t * pathPoints.length * 0.8);
        const pathPoint = pathPoints[pathIdx];
        
        shaft.position.set(
            pathPoint.x + (Math.random() - 0.5) * 10,
            25,
            pathPoint.z + (Math.random() - 0.5) * 10
        );
        
        shaft.rotation.x = Math.random() * 0.2 - 0.1;
        shaft.rotation.z = Math.random() * 0.2 - 0.1;
        shaft.scale.y = 1;
        
        scene.add(shaft);
    }
}

// ============================================================================
// SYSTEM 4: STONE RUINS AND TEMPLE GEOMETRY
// ============================================================================

function buildStoneRuins() {
    // Generate stone texture procedurally
    const stoneTexture = generateStoneTexture();
    
    // Main ruin structure at end of path
    const ruinCenter = pathPoints[pathPoints.length - 1].clone();
    ruinCenter.y = getTerrainHeight(ruinCenter.x, ruinCenter.z);
    
    // Crumbling wall sections
    createRuinsWall(ruinCenter.x - 12, ruinCenter.y, ruinCenter.z + 8, 8, 6, stoneTexture);
    createRuinsWall(ruinCenter.x + 12, ruinCenter.y, ruinCenter.z + 8, 8, 6, stoneTexture);
    createRuinsWall(ruinCenter.x, ruinCenter.y, ruinCenter.z + 15, 20, 5, stoneTexture);
    
    // Broken pillars
    createPillar(ruinCenter.x - 6, ruinCenter.y, ruinCenter.z + 5, 4, stoneTexture);
    createPillar(ruinCenter.x + 6, ruinCenter.y, ruinCenter.z + 5, 5, stoneTexture);
    createBrokenPillar(ruinCenter.x - 3, ruinCenter.y, ruinCenter.z + 10, 7, stoneTexture);
    createBrokenPillar(ruinCenter.x + 3, ruinCenter.y, ruinCenter.z + 10, 6, stoneTexture);
    
    // Scattered stone blocks
    for (let i = 0; i < 20; i++) {
        const bx = ruinCenter.x + (Math.random() - 0.5) * 25;
        const bz = ruinCenter.z + (Math.random() - 0.5) * 15;
        const by = getTerrainHeight(bx, bz);
        
        createStoneBlock(bx, by, bz, stoneTexture);
    }
    
    // Overgrown steps
    createStoneSteps(ruinCenter.x, ruinCenter.y, ruinCenter.z + 3, 5, stoneTexture);
    
    // Archway remnant
    createArchway(ruinCenter.x, ruinCenter.y, ruinCenter.z, stoneTexture);
}

function generateStoneTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    
    // Base stone color - weathered limestone
    ctx.fillStyle = '#8a8a7a';
    ctx.fillRect(0, 0, 512, 512);
    
    // Add weathering and age
    for (let i = 0; i < 5000; i++) {
        const x = Math.random() * 512;
        const y = Math.random() * 512;
        const gray = 100 + Math.random() * 80;
        const alpha = 0.1 + Math.random() * 0.3;
        
        ctx.fillStyle = `rgba(${gray}, ${gray}, ${gray - 20}, ${alpha})`;
        ctx.fillRect(x, y, 2 + Math.random() * 3, 2 + Math.random() * 3);
    }
    
    // Moss patches
    for (let i = 0; i < 200; i++) {
        const x = Math.random() * 512;
        const y = Math.random() * 512;
        const size = 10 + Math.random() * 30;
        
        const gradient = ctx.createRadialGradient(x, y, 0, x, y, size);
        gradient.addColorStop(0, 'rgba(60, 90, 50, 0.4)');
        gradient.addColorStop(1, 'rgba(40, 70, 35, 0)');
        
        ctx.fillStyle = gradient;
        ctx.fillRect(x - size, y - size, size * 2, size * 2);
    }
    
    // Cracks
    for (let i = 0; i < 30; i++) {
        const startX = Math.random() * 512;
        const startY = Math.random() * 512;
        
        ctx.strokeStyle = 'rgba(50, 50, 45, 0.5)';
        ctx.lineWidth = 1 + Math.random() * 2;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        
        let x = startX, y = startY;
        for (let j = 0; j < 10; j++) {
            x += (Math.random() - 0.5) * 20;
            y += (Math.random() - 0.5) * 20;
            ctx.lineTo(x, y);
        }
        ctx.stroke();
    }
    
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    
    return texture;
}

function createRuinsWall(x, y, z, width, height, texture) {
    const geometry = new THREE.BoxGeometry(width, height, 1.5);
    const material = new THREE.MeshStandardMaterial({
        map: texture,
        roughness: 0.9,
        bumpMap: texture,
        bumpScale: 0.05
    });
    
    const wall = new THREE.Mesh(geometry, material);
    wall.position.set(x, y + height / 2, z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    
    // Add irregular top edge (crumbling)
    const positions = geometry.attributes.position.array;
    const normals = geometry.attributes.normal.array;
    geometry.computeVertexNormals();
    
    scene.add(wall);
    
    // Add vines growing on wall
    for (let i = 0; i < 5; i++) {
        createVine(x + (Math.random() - 0.5) * width, y + height, z + 0.8, 3 + Math.random() * 4);
    }
}

function createPillar(x, y, z, height, texture) {
    const geometry = new THREE.CylinderGeometry(0.8, 1, height, 8);
    const material = new THREE.MeshStandardMaterial({
        map: texture,
        roughness: 0.85,
        bumpMap: texture,
        bumpScale: 0.03
    });
    
    const pillar = new THREE.Mesh(geometry, material);
    pillar.position.set(x, y + height / 2, z);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    scene.add(pillar);
    
    // Moss at base
    createMossPatch(x, y, z, 1.5);
}

function createBrokenPillar(x, y, z, originalHeight, texture) {
    const brokenHeight = originalHeight * (0.4 + Math.random() * 0.4);
    
    // Bottom part
    const bottomGeom = new THREE.CylinderGeometry(0.8, 1, brokenHeight, 8);
    const material = new THREE.MeshStandardMaterial({
        map: texture,
        roughness: 0.85
    });
    
    const bottom = new THREE.Mesh(bottomGeom, material);
    bottom.position.set(x, y + brokenHeight / 2, z);
    bottom.castShadow = true;
    scene.add(bottom);
    
    // Fallen top piece
    const topLength = originalHeight - brokenHeight;
    const topGeom = new THREE.CylinderGeometry(0.5, 0.8, topLength, 8);
    const top = new THREE.Mesh(topGeom, material);
    
    top.position.set(
        x + (Math.random() - 0.5) * 3,
        y + 0.5,
        z + (Math.random() - 0.5) * 3
    );
    top.rotation.z = Math.PI / 2 + (Math.random() - 0.5);
    top.rotation.x = (Math.random() - 0.5);
    top.castShadow = true;
    scene.add(top);
}

function createStoneBlock(x, y, z, texture) {
    const sizes = [
        [1.5, 1, 1],
        [2, 0.8, 1.2],
        [1, 1, 1.5],
        [1.8, 1.2, 0.8]
    ];
    
    const size = sizes[Math.floor(Math.random() * sizes.length)];
    const geometry = new THREE.BoxGeometry(...size);
    const material = new THREE.MeshStandardMaterial({
        map: texture,
        roughness: 0.9
    });
    
    const block = new THREE.Mesh(geometry, material);
    block.position.set(x, y + size[1] / 2, z);
    block.rotation.set(Math.random() * 0.5, Math.random() * Math.PI, Math.random() * 0.3);
    block.castShadow = true;
    scene.add(block);
    
    // Moss
    if (Math.random() > 0.5) {
        createMossPatch(x, y, z, 1);
    }
}

function createStoneSteps(x, y, z, count, texture) {
    for (let i = 0; i < count; i++) {
        const stepWidth = 8 - i * 0.5;
        const stepDepth = 1.5;
        const stepHeight = 0.4;
        
        const geometry = new THREE.BoxGeometry(stepWidth, stepHeight, stepDepth);
        const material = new THREE.MeshStandardMaterial({
            map: texture,
            roughness: 0.85
        });
        
        const step = new THREE.Mesh(geometry, material);
        step.position.set(x, y + i * stepHeight, z - i * stepDepth);
        step.castShadow = true;
        step.receiveShadow = true;
        scene.add(step);
    }
}

function createArchway(x, y, z, texture) {
    // Two pillars with partial arch
    const pillarHeight = 5;
    const pillarGeom = new THREE.CylinderGeometry(0.6, 0.8, pillarHeight, 8);
    const material = new THREE.MeshStandardMaterial({
        map: texture,
        roughness: 0.85
    });
    
    const leftPillar = new THREE.Mesh(pillarGeom, material);
    leftPillar.position.set(x - 2.5, y + pillarHeight / 2, z);
    leftPillar.castShadow = true;
    scene.add(leftPillar);
    
    const rightPillar = new THREE.Mesh(pillarGeom, material);
    rightPillar.position.set(x + 2.5, y + pillarHeight / 2, z);
    rightPillar.castShadow = true;
    scene.add(rightPillar);
    
    // Partial arch top
    const archGeom = new THREE.TorusGeometry(2.5, 0.5, 8, 16, Math.PI);
    const arch = new THREE.Mesh(archGeom, material);
    arch.position.set(x, y + pillarHeight, z + 0.3);
    arch.rotation.x = Math.PI / 2;
    arch.castShadow = true;
    scene.add(arch);
    
    // Vines hanging from arch
    for (let i = 0; i < 8; i++) {
        createVine(x - 2 + i * 0.6, y + pillarHeight, z, 2 + Math.random() * 3);
    }
}

function createMossPatch(x, y, z, size) {
    const mossGeom = new THREE.CircleGeometry(size, 8);
    const mossMaterial = new THREE.MeshStandardMaterial({
        color: new THREE.Color().setHSL(0.25, 0.4, 0.2),
        roughness: 0.9,
        polygonOffset: true,
        polygonOffsetFactor: -1
    });
    
    const moss = new THREE.Mesh(mossGeom, mossMaterial);
    moss.position.set(x, y + 0.01, z);
    moss.rotation.x = -Math.PI / 2;
    scene.add(moss);
}

// ============================================================================
// SYSTEM 5: WATERFALL AND WATER
// ============================================================================

function buildWaterfall() {
    const ruinCenter = pathPoints[pathPoints.length - 1].clone();
    ruinCenter.y = getTerrainHeight(ruinCenter.x, ruinCenter.z);
    
    // Create cliff face behind ruins
    createCliffFace(ruinCenter);
    
    // Create waterfall
    createWaterfall(ruinCenter);
    
    // Create pool at base
    createPool(ruinCenter);
    
    // Splash particles
    createSplashParticles(ruinCenter);
}

function createCliffFace(center) {
    const cliffGeometry = new THREE.PlaneGeometry(80, 60, 32, 32);
    
    // Displace vertices for rocky surface
    const positions = cliffGeometry.attributes.position.array;
    for (let i = 0; i < positions.length; i += 3) {
        const x = positions[i];
        const y = positions[i + 1];
        
        // Add rock detail
        const displacement = fbm(x * 0.1, y * 0.1, 4) * 3;
        positions[i + 2] = displacement;
    }
    cliffGeometry.computeVertexNormals();
    
    // Stone material with wet areas near waterfall
    const cliffMaterial = new THREE.MeshStandardMaterial({
        color: 0x6a6a5a,
        roughness: 0.7,
        bumpScale: 0.1
    });
    
    const cliff = new THREE.Mesh(cliffGeometry, cliffMaterial);
    cliff.position.set(center.x, center.y + 25, center.z + 20);
    cliff.rotation.y = Math.PI;
    cliff.castShadow = true;
    cliff.receiveShadow = true;
    scene.add(cliff);
}

function createWaterfall(center) {
    // Main waterfall sheet
    const waterHeight = 45;
    const waterWidth = 12;
    const waterDepth = 2;
    
    const waterfallGeometry = new THREE.PlaneGeometry(waterWidth, waterHeight, 20, 50);
    
    // Animate water flow
    const positions = waterfallGeometry.attributes.position.array;
    const originalPositions = new Float32Array(positions.length);
    
    for (let i = 0; i < positions.length; i++) {
        originalPositions[i] = positions[i];
    }
    
    const waterfallMaterial = new THREE.MeshStandardMaterial({
        color: 0xaaccff,
        transparent: true,
        opacity: 0.7,
        roughness: 0.2,
        metalness: 0.1,
        side: THREE.DoubleSide,
        emissive: 0x446688,
        emissiveIntensity: 0.2
    });
    
    const waterfall = new THREE.Mesh(waterfallGeometry, waterfallMaterial);
    waterfall.position.set(center.x, center.y + waterHeight / 2, center.z + 15);
    waterfall.rotation.x = -0.1;
    scene.add(waterfall);
    
    // Animate waterfall
    function animateWaterfall() {
        const time = Date.now() * 0.001;
        const positions = waterfall.geometry.attributes.position.array;
        
        for (let i = 0; i < positions.length; i += 3) {
            const y = originalPositions[i + 1];
            const x = originalPositions[i];
            
            // Flow animation
            positions[i] = x + Math.sin(time * 5 + y * 0.5) * 0.1;
            positions[i + 1] = y;
            positions[i + 2] = Math.cos(time * 8 + x * 0.3) * 0.05;
        }
        
        waterfall.geometry.attributes.position.needsUpdate = true;
        waterfall.geometry.computeVertexNormals();
        
        requestAnimationFrame(animateWaterfall);
    }
    animateWaterfall();
    
    // Secondary streams
    for (let i = 0; i < 3; i++) {
        const streamGeom = new THREE.CylinderGeometry(0.3, 0.5, waterHeight * 0.7, 8, 1, true);
        const streamMat = new THREE.MeshStandardMaterial({
            color: 0xbddfff,
            transparent: true,
            opacity: 0.6,
            roughness: 0.1
        });
        
        const stream = new THREE.Mesh(streamGeom, streamMat);
        stream.position.set(
            center.x - 4 + i * 4,
            center.y + waterHeight * 0.5,
            center.z + 15
        );
        scene.add(stream);
    }
}

function createPool(center) {
    const poolGeometry = new THREE.CircleGeometry(20, 64);
    
    // Create water surface with subtle waves
    const positions = poolGeometry.attributes.position.array;
    const originalY = new Float32Array(positions.length / 3);
    
    for (let i = 0; i < positions.length / 3; i++) {
        originalY[i] = positions[i * 3 + 1];
    }
    
    const poolMaterial = new THREE.MeshStandardMaterial({
        color: 0x2a6a8a,
        transparent: true,
        opacity: 0.85,
        roughness: 0.1,
        metalness: 0.3,
        side: THREE.DoubleSide
    });
    
    const pool = new THREE.Mesh(poolGeometry, poolMaterial);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(center.x, center.y + 0.3, center.z - 5);
    scene.add(pool);
    
    // Animate pool surface
    function animatePool() {
        const time = Date.now() * 0.001;
        const positions = pool.geometry.attributes.position.array;
        
        for (let i = 0; i < positions.length; i += 3) {
            const x = positions[i];
            const z = positions[i + 2];
            const dist = Math.sqrt(x * x + z * z);
            
            // Wave animation from waterfall impact
            positions[i + 1] = Math.sin(time * 3 - dist * 0.5) * 0.1 * Math.exp(-dist / 15);
            positions[i + 1] += Math.sin(time * 5 + x * 0.2) * Math.cos(time * 3 + z * 0.2) * 0.05;
        }
        
        pool.geometry.attributes.position.needsUpdate = true;
        pool.geometry.computeVertexNormals();
        
        requestAnimationFrame(animatePool);
    }
    animatePool();
    
    // Wet rocks around pool
    for (let i = 0; i < 15; i++) {
        const angle = Math.random() * Math.PI * 2;
        const dist = 18 + Math.random() * 5;
        const rockSize = 0.5 + Math.random() * 1.5;
        
        const rockGeom = new THREE.DodecahedronGeometry(rockSize, 1);
        const rockMat = new THREE.MeshStandardMaterial({
            color: 0x4a4a3a,
            roughness: 0.4, // Wet look
            metalness: 0.2
        });
        
        const rock = new THREE.Mesh(rockGeom, rockMat);
        rock.position.set(
            center.x + Math.cos(angle) * dist,
            center.y + 0.2,
            center.z - 5 + Math.sin(angle) * dist
        );
        rock.rotation.set(Math.random(), Math.random(), Math.random());
        scene.add(rock);
    }
}

function createSplashParticles(center) {
    const particleCount = 500;
    const particleGeometry = new THREE.BufferGeometry();
    const positions = new Float32Array(particleCount * 3);
    const velocities = [];
    
    for (let i = 0; i < particleCount; i++) {
        positions[i * 3] = center.x + (Math.random() - 0.5) * 8;
        positions[i * 3 + 1] = center.y + Math.random() * 5;
        positions[i * 3 + 2] = center.z + 10 + Math.random() * 5;
        
        velocities.push({
            x: (Math.random() - 0.5) * 2,
            y: Math.random() * 3,
            z: (Math.random() - 0.5) * 2 - 1
        });
    }
    
    particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    
    const particleMaterial = new THREE.PointsMaterial({
        color: 0xaaddff,
        size: 0.1,
        transparent: true,
        opacity: 0.6,
        blending: THREE.AdditiveBlending
    });
    
    const particles = new THREE.Points(particleGeometry, particleMaterial);
    scene.add(particles);
    
    // Animate splash particles
    function animateParticles() {
        const positions = particles.geometry.attributes.position.array;
        
        for (let i = 0; i < particleCount; i++) {
            positions[i * 3] += velocities[i].x * 0.016;
            positions[i * 3 + 1] += velocities[i].y * 0.016;
            positions[i * 3 + 2] += velocities[i].z * 0.016;
            
            velocities[i].y -= 0.1; // Gravity
            
            // Reset if falls below pool
            if (positions[i * 3 + 1] < center.y) {
                positions[i * 3] = center.x + (Math.random() - 0.5) * 8;
                positions[i * 3 + 1] = center.y + Math.random() * 5;
                positions[i * 3 + 2] = center.z + 10 + Math.random() * 5;
                velocities[i].y = Math.random() * 3;
            }
        }
        
        particles.geometry.attributes.position.needsUpdate = true;
        
        requestAnimationFrame(animateParticles);
    }
    animateParticles();
}

// ============================================================================
// SYSTEM 6: PROCEDURAL SOUND DESIGN
// ============================================================================

function initProceduralSound() {
    // Initialize audio context on user interaction
    window.addEventListener('click', () => {
        if (!audioContext) {
            audioContext = new (window.AudioContext || window.webkitAudioContext)();
            createAllSounds();
        }
        if (audioContext.state === 'suspended') {
            audioContext.resume();
        }
    }, { once: true });
}

function createAllSounds() {
    // Waterfall sound - layered noise
    createWaterfallSound();
    
    // Bird calls - procedural FM synthesis
    createBirdSounds();
    
    // Insects/ambience - filtered noise
    createInsectAmbience();
    
    // Wind through trees
    createWindSound();
}

function createWaterfallSound() {
    // Brown noise for waterfall rumble
    const bufferSize = 2 * audioContext.sampleRate;
    const noiseBuffer = audioContext.createBuffer(1, bufferSize, audioContext.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        output[i] = (lastOut + (0.02 * white)) / 1.02;
        lastOut = output[i];
        output[i] *= 3.5;
    }
    
    const noiseSource = audioContext.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop = true;
    
    // Lowpass filter for distance
    const lowpass = audioContext.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 800;
    
    // Gain for volume control
    const gainNode = audioContext.createGain();
    gainNode.gain.value = 0.3;
    
    noiseSource.connect(lowpass);
    lowpass.connect(gainNode);
    gainNode.connect(audioContext.destination);
    noiseSource.start();
    
    soundNodes.waterfall = { source: noiseSource, gain: gainNode };
}

function createBirdSounds() {
    // Create several bird call patterns
    const birdPatterns = [
        { freq: [800, 1000, 800], duration: [0.1, 0.1, 0.15], gap: 0.05 },
        { freq: [1200, 1400], duration: [0.08, 0.12], gap: 0.03 },
        { freq: [600, 700, 900, 800], duration: [0.1, 0.08, 0.1, 0.15], gap: 0.04 },
        { freq: [1500, 1300, 1100], duration: [0.05, 0.05, 0.1], gap: 0.02 }
    ];
    
    function playBirdCall(pattern) {
        const now = audioContext.currentTime;
        let time = now;
        
        for (let i = 0; i < pattern.freq.length; i++) {
            const osc = audioContext.createOscillator();
            const gain = audioContext.createGain();
            
            osc.type = 'sine';
            osc.frequency.setValueAtTime(pattern.freq[i], time);
            osc.frequency.exponentialRampToValueAtTime(pattern.freq[i] * 0.95, time + pattern.duration[i]);
            
            gain.gain.setValueAtTime(0, time);
            gain.gain.linearRampToValueAtTime(0.1, time + 0.01);
            gain.gain.linearRampToValueAtTime(0, time + pattern.duration[i]);
            
            osc.connect(gain);
            gain.connect(audioContext.destination);
            
            osc.start(time);
            osc.stop(time + pattern.duration[i] + 0.1);
            
            time += pattern.duration[i] + pattern.gap;
        }
    }
    
    // Schedule random bird calls
    function scheduleBirds() {
        const pattern = birdPatterns[Math.floor(Math.random() * birdPatterns.length)];
        playBirdCall(pattern);
        
        // Random interval until next call
        setTimeout(scheduleBirds, 2000 + Math.random() * 5000);
    }
    
    scheduleBirds();
}

function createInsectAmbience() {
    // Create cicada-like sound using modulated noise
    const bufferSize = audioContext.sampleRate * 2;
    const noiseBuffer = audioContext.createBuffer(1, bufferSize, audioContext.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    
    for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
    }
    
    const noiseSource = audioContext.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop = true;
    
    // Bandpass filter for insect frequency range
    const bandpass = audioContext.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = 3000;
    bandpass.Q.value = 2;
    
    // Amplitude modulation for chirping effect
    const lfo = audioContext.createOscillator();
    lfo.frequency.value = 8;
    
    const lfoGain = audioContext.createGain();
    lfoGain.gain.value = 0.5;
    
    const ampGain = audioContext.createGain();
    ampGain.gain.value = 0.08;
    
    lfo.connect(lfoGain);
    lfoGain.connect(ampGain.gain);
    
    noiseSource.connect(bandpass);
    bandpass.connect(ampGain);
    ampGain.connect(audioContext.destination);
    
    noiseSource.start();
    lfo.start();
    
    soundNodes.insects = { source: noiseSource, lfo: lfo, gain: ampGain };
}

function createWindSound() {
    // Pink noise for wind
    const bufferSize = 2 * audioContext.sampleRate;
    const noiseBuffer = audioContext.createBuffer(1, bufferSize, audioContext.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        output[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
        output[i] *= 0.11;
        b6 = white * 0.115926;
    }
    
    const noiseSource = audioContext.createBufferSource();
    noiseSource.buffer = noiseBuffer;
    noiseSource.loop = true;
    
    // Lowpass with moving cutoff for wind variation
    const lowpass = audioContext.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 400;
    
    const gainNode = audioContext.createGain();
    gainNode.gain.value = 0.15;
    
    noiseSource.connect(lowpass);
    lowpass.connect(gainNode);
    gainNode.connect(audioContext.destination);
    noiseSource.start();
    
    // Modulate wind intensity
    function modulateWind() {
        const time = Date.now() * 0.001;
        lowpass.frequency.value = 300 + Math.sin(time * 0.5) * 200;
        gainNode.gain.value = 0.1 + Math.sin(time * 0.3) * 0.05;
        requestAnimationFrame(modulateWind);
    }
    modulateWind();
    
    soundNodes.wind = { source: noiseSource, gain: gainNode };
}

// ============================================================================
// SYSTEM 7: POST-PROCESSING AND POLISH
// ============================================================================

function buildPostProcessing() {
    composer = new EffectComposer(renderer);
    
    // Render pass
    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);
    
    // SAO (Scalable Ambient Obscurance) for better shadows
    const saoPass = new SAOPass(scene, camera);
    saoPass.params.saoBias = 0.5;
    saoPass.params.saoIntensity = 0.08;
    saoPass.params.saoScale = 20;
    saoPass.params.saoKernelRadius = 100;
    saoPass.params.saoMinResolution = 0;
    composer.addPass(saoPass);
    
    // Bloom for light bloom effect
    const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        0.3,  // strength
        0.5,  // radius
        0.8   // threshold
    );
    composer.addPass(bloomPass);
    
    // Afterimage for slight motion blur effect
    const afterimagePass = new AfterimagePass();
    afterimagePass.uniforms['damp'].value = 0.85;
    // Not adding afterimage by default - can be too much
    
    // Custom color grading via render target
    setupColorGrading();
}

function setupColorGrading() {
    // Adjust scene colors for documentary look
    scene.background = new THREE.Color(0x1a281f);
    scene.fog.color.setHex(0x1a281f);
    
    // Subtle color adjustments through renderer
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.7;
}

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    
    if (composer) {
        composer.setSize(window.innerWidth, window.innerHeight);
    }
}

function animate() {
    requestAnimationFrame(animate);
    
    const time = performance.now();
    deltaTime = (time - prevTime) / 1000;
    prevTime = time;
    
    if (controls.isLocked) {
        // Player movement
        playerVelocity.x -= playerVelocity.x * 10.0 * deltaTime;
        playerVelocity.z -= playerVelocity.z * 10.0 * deltaTime;
        playerVelocity.y -= 9.8 * 2.0 * deltaTime; // Gravity
        
        playerDirection.z = Number(moveForward) - Number(moveBackward);
        playerDirection.x = Number(moveRight) - Number(moveLeft);
        playerDirection.normalize();
        
        if (moveForward || moveBackward) {
            playerVelocity.z -= playerDirection.z * 10.0 * deltaTime;
        }
        if (moveLeft || moveRight) {
            playerVelocity.x -= playerDirection.x * 10.0 * deltaTime;
        }
        
        controls.moveRight(-playerVelocity.x * deltaTime);
        controls.moveForward(-playerVelocity.z * deltaTime);
        camera.position.y += playerVelocity.y * deltaTime;
        
        // Ground collision
        const groundHeight = getTerrainHeight(camera.position.x, camera.position.z);
        if (camera.position.y < groundHeight + 1.7) {
            playerVelocity.y = 0;
            camera.position.y = groundHeight + 1.7;
            canJump = true;
        }
        
        // Update sound based on position (distance to waterfall)
        updateSpatialAudio();
    }
    
    if (composer) {
        composer.render();
    } else {
        renderer.render(scene, camera);
    }
}

function updateSpatialAudio() {
    if (!soundNodes.waterfall || !audioContext) return;
    
    const ruinCenter = pathPoints[pathPoints.length - 1];
    const distToWaterfall = camera.position.distanceTo(ruinCenter);
    
    // Waterfall gets louder as you approach
    const maxDist = 80;
    const volume = Math.max(0, 1 - distToWaterfall / maxDist);
    soundNodes.waterfall.gain.gain.value = 0.15 + volume * 0.25;
}

// Start loading message fade
setTimeout(() => {
    const loading = document.getElementById('loading');
    if (loading) {
        loading.style.transition = 'opacity 1s';
        loading.style.opacity = '0.7';
    }
}, 2000);
