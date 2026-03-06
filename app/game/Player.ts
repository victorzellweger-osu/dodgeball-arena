import * as THREE from 'three'
import { Capsule } from 'three/addons/math/Capsule.js'
import type { Octree } from 'three/addons/math/Octree.js'
import type { InputState, WorldConfig } from './types'
import { DEFAULT_WORLD_CONFIG } from './types'

const _playerDirection = new THREE.Vector3()

export class LocalPlayer {
  camera: THREE.PerspectiveCamera
  collider: Capsule
  velocity = new THREE.Vector3()
  onFloor = false
  config: WorldConfig

  private isDucking = false
  private dodgeCooldown = 0
  private readonly standingHeight: number
  private readonly duckingHeight: number

  constructor(camera: THREE.PerspectiveCamera, config: Partial<WorldConfig> = {}) {
    this.camera = camera
    this.config = { ...DEFAULT_WORLD_CONFIG, ...config }

    this.standingHeight = this.config.playerHeight
    this.duckingHeight = this.config.playerHeight * 0.5

    this.collider = new Capsule(
      new THREE.Vector3(0, this.config.playerRadius, 0),
      new THREE.Vector3(0, this.standingHeight, 0),
      this.config.playerRadius,
    )
  }

  spawn(position: THREE.Vector3) {
    this.collider.start.set(position.x, position.y + this.config.playerRadius, position.z)
    this.collider.end.set(position.x, position.y + this.standingHeight, position.z)
    this.velocity.set(0, 0, 0)
    this.camera.position.copy(this.collider.end)
  }

  update(deltaTime: number, input: InputState, octree: Octree) {
    // Apply gravity
    let damping = Math.exp(-4 * deltaTime) - 1
    if (!this.onFloor) {
      this.velocity.y -= this.config.gravity * deltaTime
      damping *= 0.1
    }
    this.velocity.addScaledVector(this.velocity, damping)

    // Apply movement from input
    this.applyMovement(deltaTime, input)

    // Apply dodge
    this.applyDodge(deltaTime, input)

    // Apply duck
    this.applyDuck(input)

    // Move and collide
    const deltaPosition = this.velocity.clone().multiplyScalar(deltaTime)
    this.collider.translate(deltaPosition)
    this.resolveCollisions(octree)

    // Update camera
    this.camera.position.copy(this.collider.end)

    // Reduce dodge cooldown
    if (this.dodgeCooldown > 0) {
      this.dodgeCooldown -= deltaTime
    }

    // Teleport if out of bounds
    if (this.collider.end.y < -20) {
      this.velocity.set(0, 0, 0)
      this.collider.start.set(0, this.config.playerRadius, 0)
      this.collider.end.set(0, this.standingHeight, 0)
    }
  }

  private applyMovement(deltaTime: number, input: InputState) {
    const speedDelta = deltaTime * (this.onFloor ? this.config.playerSpeed : this.config.playerSpeed * 0.3)

    if (input.forward) {
      this.velocity.add(this.getForwardVector().multiplyScalar(speedDelta))
    }
    if (input.backward) {
      this.velocity.add(this.getForwardVector().multiplyScalar(-speedDelta))
    }
    if (input.left) {
      this.velocity.add(this.getSideVector().multiplyScalar(-speedDelta))
    }
    if (input.right) {
      this.velocity.add(this.getSideVector().multiplyScalar(speedDelta))
    }

    // Jump
    if (this.onFloor && input.jump) {
      this.velocity.y = this.config.jumpForce
    }
  }

  private applyDodge(deltaTime: number, input: InputState) {
    if (this.dodgeCooldown > 0 || !this.onFloor) return

    const dodgeForce = 20

    if (input.dodgeLeft) {
      this.velocity.add(this.getSideVector().multiplyScalar(-dodgeForce))
      this.dodgeCooldown = 0.8
    }
    if (input.dodgeRight) {
      this.velocity.add(this.getSideVector().multiplyScalar(dodgeForce))
      this.dodgeCooldown = 0.8
    }
  }

  private applyDuck(input: InputState) {
    const targetHeight = input.duck ? this.duckingHeight : this.standingHeight

    if (input.duck && !this.isDucking) {
      this.isDucking = true
      this.collider.end.y = this.collider.start.y + (this.duckingHeight - this.config.playerRadius)
    } else if (!input.duck && this.isDucking) {
      this.isDucking = false
      this.collider.end.y = this.collider.start.y + (this.standingHeight - this.config.playerRadius)
    }
  }

  private resolveCollisions(octree: Octree) {
    const result = octree.capsuleIntersect(this.collider)
    this.onFloor = false

    if (result) {
      this.onFloor = result.normal.y > 0

      if (!this.onFloor) {
        this.velocity.addScaledVector(result.normal, -result.normal.dot(this.velocity))
      }

      if (result.depth >= 1e-10) {
        this.collider.translate(result.normal.multiplyScalar(result.depth))
      }
    }
  }

  getForwardVector(): THREE.Vector3 {
    this.camera.getWorldDirection(_playerDirection)
    _playerDirection.y = 0
    _playerDirection.normalize()
    return _playerDirection
  }

  getSideVector(): THREE.Vector3 {
    this.camera.getWorldDirection(_playerDirection)
    _playerDirection.y = 0
    _playerDirection.normalize()
    _playerDirection.cross(this.camera.up)
    return _playerDirection
  }

  getPosition(): [number, number, number] {
    const p = this.collider.end
    return [p.x, p.y, p.z]
  }

  getRotation(): [number, number] {
    return [this.camera.rotation.x, this.camera.rotation.y]
  }

  getAction(): 'idle' | 'walking' | 'jumping' | 'ducking' | 'throwing' {
    if (this.isDucking) return 'ducking'
    if (!this.onFloor) return 'jumping'
    if (this.velocity.lengthSq() > 1) return 'walking'
    return 'idle'
  }
}

/**
 * Represents another player in the game world (remote/networked).
 * Uses simple interpolation for smooth movement.
 */
export class RemotePlayer {
  id: string
  name: string
  mesh: THREE.Group
  targetPosition = new THREE.Vector3()
  targetRotation = new THREE.Euler()
  score = 0
  deaths = 0

  private nameSprite: THREE.Sprite

  constructor(id: string, name: string, scene: THREE.Scene) {
    this.id = id
    this.name = name

    this.mesh = new THREE.Group()

    // Simple capsule-shaped body
    const bodyGeo = new THREE.CapsuleGeometry(0.35, 0.65, 4, 8)
    const bodyMat = new THREE.MeshStandardMaterial({
      color: this.getPlayerColor(id),
      roughness: 0.4,
      metalness: 0.6,
    })
    const body = new THREE.Mesh(bodyGeo, bodyMat)
    body.position.y = 0.675
    body.castShadow = true
    this.mesh.add(body)

    // Head
    const headGeo = new THREE.SphereGeometry(0.2, 8, 6)
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xeecc99,
      roughness: 0.5,
    })
    const head = new THREE.Mesh(headGeo, headMat)
    head.position.y = 1.2
    head.castShadow = true
    this.mesh.add(head)

    // Name label
    this.nameSprite = this.createNameSprite(name)
    this.nameSprite.position.y = 1.6
    this.mesh.add(this.nameSprite)

    scene.add(this.mesh)
  }

  update(deltaTime: number) {
    // Interpolate position
    this.mesh.position.lerp(this.targetPosition, Math.min(1, deltaTime * 10))
    // Apply rotation (just Y for now)
    this.mesh.rotation.y = this.targetRotation.y
  }

  setPosition(x: number, y: number, z: number) {
    this.targetPosition.set(x, y - 1, z) // Offset down since camera is at capsule end
  }

  setRotation(rx: number, ry: number) {
    this.targetRotation.set(0, ry, 0)
  }

  dispose(scene: THREE.Scene) {
    scene.remove(this.mesh)
    this.mesh.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose()
        if (child.material instanceof THREE.Material) child.material.dispose()
      }
    })
  }

  private getPlayerColor(id: string): number {
    let hash = 0
    for (let i = 0; i < id.length; i++) {
      hash = id.charCodeAt(i) + ((hash << 5) - hash)
    }
    const hue = Math.abs(hash) % 360
    const color = new THREE.Color()
    color.setHSL(hue / 360, 0.7, 0.5)
    return color.getHex()
  }

  private createNameSprite(name: string): THREE.Sprite {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')!
    canvas.width = 256
    canvas.height = 64

    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)'
    ctx.roundRect(0, 0, 256, 64, 8)
    ctx.fill()

    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 28px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(name.slice(0, 16), 128, 32)

    const texture = new THREE.CanvasTexture(canvas)
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true })
    const sprite = new THREE.Sprite(material)
    sprite.scale.set(2, 0.5, 1)
    return sprite
  }
}
