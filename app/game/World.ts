import * as THREE from 'three'
import { Octree } from 'three/addons/math/Octree.js'
import type { WorldConfig } from './types'
import { DEFAULT_WORLD_CONFIG } from './types'

/**
 * Procedural arena world generator.
 * Creates an enclosed arena with platforms, walls, ramps, and obstacles
 * for dodgeball gameplay. All geometry is added to an Octree for collision detection.
 */
export class World {
  scene: THREE.Scene
  octree: Octree
  config: WorldConfig
  spawnPoints: THREE.Vector3[] = []

  private worldGroup: THREE.Group

  constructor(scene: THREE.Scene, config: Partial<WorldConfig> = {}) {
    this.scene = scene
    this.config = { ...DEFAULT_WORLD_CONFIG, ...config }
    this.octree = new Octree()
    this.worldGroup = new THREE.Group()
    this.scene.add(this.worldGroup)
  }

  build() {
    this.buildSkyAndLighting()
    this.buildFloor()
    this.buildWalls()
    this.buildPlatforms()
    this.buildRamps()
    this.buildObstacles()
    this.buildSpawnPoints()

    // Build octree from all world geometry
    this.octree.fromGraphNode(this.worldGroup)

    return this
  }

  private buildSkyAndLighting() {
    this.scene.background = new THREE.Color(0x1a1a2e)
    this.scene.fog = new THREE.Fog(0x1a1a2e, 30, 60)

    const ambientLight = new THREE.AmbientLight(0x404060, 2)
    this.scene.add(ambientLight)

    const dirLight = new THREE.DirectionalLight(0xffffff, 3)
    dirLight.position.set(10, 20, 10)
    dirLight.castShadow = true
    dirLight.shadow.mapSize.setScalar(2048)
    dirLight.shadow.camera.near = 0.1
    dirLight.shadow.camera.far = 80
    dirLight.shadow.camera.left = -30
    dirLight.shadow.camera.right = 30
    dirLight.shadow.camera.top = 30
    dirLight.shadow.camera.bottom = -30
    this.scene.add(dirLight)

    // Accent colored point lights for arena feel
    const colors = [0xff4444, 0x4444ff, 0x44ff44, 0xffff44]
    const half = this.config.arenaSize / 2 - 2
    const positions = [
      [-half, 8, -half],
      [half, 8, -half],
      [-half, 8, half],
      [half, 8, half],
    ]
    positions.forEach((pos, i) => {
      const light = new THREE.PointLight(colors[i], 10, 30)
      light.position.set(pos[0], pos[1], pos[2])
      this.scene.add(light)
    })
  }

  private buildFloor() {
    const size = this.config.arenaSize
    const geometry = new THREE.BoxGeometry(size, 0.5, size)
    const material = new THREE.MeshStandardMaterial({
      color: 0x333344,
      roughness: 0.8,
      metalness: 0.2,
    })
    const floor = new THREE.Mesh(geometry, material)
    floor.position.set(0, -0.25, 0)
    floor.receiveShadow = true
    this.worldGroup.add(floor)

    // Floor grid lines for visual reference
    const gridHelper = new THREE.GridHelper(size, size / 2, 0x555566, 0x444455)
    gridHelper.position.y = 0.01
    this.scene.add(gridHelper)
  }

  private buildWalls() {
    const size = this.config.arenaSize
    const wallHeight = 10
    const wallThickness = 0.5
    const material = new THREE.MeshStandardMaterial({
      color: 0x2a2a3e,
      roughness: 0.6,
      metalness: 0.3,
    })

    const wallData = [
      { pos: [0, wallHeight / 2, -size / 2], size: [size, wallHeight, wallThickness] },
      { pos: [0, wallHeight / 2, size / 2], size: [size, wallHeight, wallThickness] },
      { pos: [-size / 2, wallHeight / 2, 0], size: [wallThickness, wallHeight, size] },
      { pos: [size / 2, wallHeight / 2, 0], size: [wallThickness, wallHeight, size] },
    ]

    wallData.forEach(({ pos, size: s }) => {
      const geo = new THREE.BoxGeometry(s[0], s[1], s[2])
      const wall = new THREE.Mesh(geo, material)
      wall.position.set(pos[0], pos[1], pos[2])
      wall.castShadow = true
      wall.receiveShadow = true
      this.worldGroup.add(wall)
    })

    // Ceiling (optional, open-top arena for now - just add invisible collision)
    // Not adding ceiling to keep it open
  }

  private buildPlatforms() {
    const material = new THREE.MeshStandardMaterial({
      color: 0x445566,
      roughness: 0.5,
      metalness: 0.4,
    })

    const half = this.config.arenaSize / 2 - 4
    const seededRandom = this.createSeededRandom(42)

    for (let i = 0; i < this.config.platformCount; i++) {
      const width = 2 + seededRandom() * 4
      const depth = 2 + seededRandom() * 4
      const height = 1.5 + seededRandom() * 4

      const x = (seededRandom() - 0.5) * 2 * half
      const z = (seededRandom() - 0.5) * 2 * half

      const geometry = new THREE.BoxGeometry(width, 0.4, depth)
      const platform = new THREE.Mesh(geometry, material)
      platform.position.set(x, height, z)
      platform.castShadow = true
      platform.receiveShadow = true
      this.worldGroup.add(platform)

      // Support pillars
      const pillarGeo = new THREE.CylinderGeometry(0.15, 0.15, height)
      const pillarMat = new THREE.MeshStandardMaterial({ color: 0x334455 })
      const corners = [
        [x - width / 2 + 0.3, height / 2, z - depth / 2 + 0.3],
        [x + width / 2 - 0.3, height / 2, z - depth / 2 + 0.3],
        [x - width / 2 + 0.3, height / 2, z + depth / 2 - 0.3],
        [x + width / 2 - 0.3, height / 2, z + depth / 2 - 0.3],
      ]
      corners.forEach(([px, py, pz]) => {
        const pillar = new THREE.Mesh(pillarGeo, pillarMat)
        pillar.position.set(px, py, pz)
        pillar.castShadow = true
        this.worldGroup.add(pillar)
      })
    }
  }

  private buildRamps() {
    const material = new THREE.MeshStandardMaterial({
      color: 0x556655,
      roughness: 0.7,
      metalness: 0.2,
    })
    const seededRandom = this.createSeededRandom(123)

    for (let i = 0; i < this.config.rampCount; i++) {
      const half = this.config.arenaSize / 2 - 6
      const x = (seededRandom() - 0.5) * 2 * half
      const z = (seededRandom() - 0.5) * 2 * half
      const angle = seededRandom() * Math.PI * 2

      // Create ramp as a rotated box
      const rampWidth = 2.5
      const rampLength = 5
      const rampHeight = 0.3
      const geometry = new THREE.BoxGeometry(rampWidth, rampHeight, rampLength)
      const ramp = new THREE.Mesh(geometry, material)
      ramp.position.set(x, 1.2, z)
      ramp.rotation.x = -0.3 // Slope angle
      ramp.rotation.y = angle
      ramp.castShadow = true
      ramp.receiveShadow = true
      this.worldGroup.add(ramp)
    }
  }

  private buildObstacles() {
    // Scatter cover objects throughout the arena
    const materials = [
      new THREE.MeshStandardMaterial({ color: 0x664444, roughness: 0.6, metalness: 0.3 }),
      new THREE.MeshStandardMaterial({ color: 0x446644, roughness: 0.6, metalness: 0.3 }),
      new THREE.MeshStandardMaterial({ color: 0x444466, roughness: 0.6, metalness: 0.3 }),
    ]
    const seededRandom = this.createSeededRandom(777)
    const half = this.config.arenaSize / 2 - 3

    // Cover walls (short walls to hide behind)
    for (let i = 0; i < this.config.wallCount; i++) {
      const width = 1 + seededRandom() * 3
      const height = 1 + seededRandom() * 1.5
      const x = (seededRandom() - 0.5) * 2 * half
      const z = (seededRandom() - 0.5) * 2 * half

      const geometry = new THREE.BoxGeometry(width, height, 0.4)
      const wall = new THREE.Mesh(geometry, materials[i % materials.length])
      wall.position.set(x, height / 2, z)
      wall.rotation.y = seededRandom() * Math.PI
      wall.castShadow = true
      wall.receiveShadow = true
      this.worldGroup.add(wall)
    }

    // Cylindrical pillars
    for (let i = 0; i < 6; i++) {
      const radius = 0.3 + seededRandom() * 0.5
      const height = 2 + seededRandom() * 3
      const x = (seededRandom() - 0.5) * 2 * half
      const z = (seededRandom() - 0.5) * 2 * half

      const geometry = new THREE.CylinderGeometry(radius, radius, height, 12)
      const pillar = new THREE.Mesh(geometry, materials[i % materials.length])
      pillar.position.set(x, height / 2, z)
      pillar.castShadow = true
      pillar.receiveShadow = true
      this.worldGroup.add(pillar)
    }
  }

  private buildSpawnPoints() {
    const half = this.config.arenaSize / 2 - 4
    // Create spawn points around the arena perimeter
    const spawnCount = 8
    for (let i = 0; i < spawnCount; i++) {
      const angle = (i / spawnCount) * Math.PI * 2
      const x = Math.cos(angle) * half * 0.7
      const z = Math.sin(angle) * half * 0.7
      this.spawnPoints.push(new THREE.Vector3(x, 1, z))
    }
  }

  getRandomSpawnPoint(): THREE.Vector3 {
    const idx = Math.floor(Math.random() * this.spawnPoints.length)
    return this.spawnPoints[idx].clone()
  }

  private createSeededRandom(seed: number) {
    let s = seed
    return () => {
      s = (s * 16807 + 0) % 2147483647
      return (s - 1) / 2147483646
    }
  }
}
