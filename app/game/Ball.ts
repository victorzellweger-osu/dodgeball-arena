import * as THREE from 'three'
import type { Octree } from 'three/addons/math/Octree.js'
import type { Capsule } from 'three/addons/math/Capsule.js'
import type { WorldConfig } from './types'
import { DEFAULT_WORLD_CONFIG } from './types'

const BALL_LIFETIME = 8 // seconds before ball despawns

export interface BallInstance {
  id: string
  ownerId: string
  mesh: THREE.Mesh
  collider: THREE.Sphere
  velocity: THREE.Vector3
  active: boolean
  age: number
}

export class BallManager {
  private scene: THREE.Scene
  private octree: Octree
  private config: WorldConfig
  private balls: Map<string, BallInstance> = new Map()
  private ballGeometry: THREE.IcosahedronGeometry
  private ballMaterial: THREE.MeshStandardMaterial

  onPlayerHit: ((ballId: string, ownerId: string) => void) | null = null

  constructor(scene: THREE.Scene, octree: Octree, config: Partial<WorldConfig> = {}) {
    this.scene = scene
    this.octree = octree
    this.config = { ...DEFAULT_WORLD_CONFIG, ...config }

    this.ballGeometry = new THREE.IcosahedronGeometry(this.config.ballRadius, 3)
    this.ballMaterial = new THREE.MeshStandardMaterial({
      color: 0xff4444,
      roughness: 0.3,
      metalness: 0.7,
      emissive: 0xff2222,
      emissiveIntensity: 0.3,
    })
  }

  throwBall(
    id: string,
    ownerId: string,
    position: THREE.Vector3,
    direction: THREE.Vector3,
    power: number,
    additionalVelocity?: THREE.Vector3,
  ): BallInstance {
    const mesh = new THREE.Mesh(this.ballGeometry, this.ballMaterial.clone())
    mesh.castShadow = true
    this.scene.add(mesh)

    const impulse = this.config.ballSpeed * (0.5 + power * 0.5)
    const velocity = direction.clone().multiplyScalar(impulse)
    if (additionalVelocity) {
      velocity.addScaledVector(additionalVelocity, 0.5)
    }

    const ball: BallInstance = {
      id,
      ownerId,
      mesh,
      collider: new THREE.Sphere(position.clone(), this.config.ballRadius),
      velocity,
      active: true,
      age: 0,
    }

    this.balls.set(id, ball)
    return ball
  }

  spawnRemoteBall(id: string, ownerId: string, position: [number, number, number], velocity: [number, number, number]) {
    const mesh = new THREE.Mesh(this.ballGeometry, this.ballMaterial.clone())
    mesh.castShadow = true
    this.scene.add(mesh)

    const ball: BallInstance = {
      id,
      ownerId,
      mesh,
      collider: new THREE.Sphere(new THREE.Vector3(...position), this.config.ballRadius),
      velocity: new THREE.Vector3(...velocity),
      active: true,
      age: 0,
    }

    this.balls.set(id, ball)
    return ball
  }

  update(deltaTime: number, localPlayerCollider?: Capsule, localPlayerId?: string) {
    for (const [id, ball] of this.balls) {
      if (!ball.active) continue

      ball.age += deltaTime

      // Remove old balls
      if (ball.age > BALL_LIFETIME) {
        this.removeBall(id)
        continue
      }

      // Apply gravity
      ball.velocity.y -= this.config.gravity * deltaTime

      // Move ball
      ball.collider.center.addScaledVector(ball.velocity, deltaTime)

      // World collision
      const worldResult = this.octree.sphereIntersect(ball.collider)
      if (worldResult) {
        ball.velocity.addScaledVector(worldResult.normal, -worldResult.normal.dot(ball.velocity) * 1.5)
        ball.collider.center.add(worldResult.normal.multiplyScalar(worldResult.depth))

        // Dampen on bounce
        ball.velocity.multiplyScalar(0.6)

        // Deactivate if very slow
        if (ball.velocity.lengthSq() < 1) {
          ball.active = false
        }
      }

      // Check collision with local player (only for balls from other players)
      if (localPlayerCollider && localPlayerId && ball.ownerId !== localPlayerId && ball.age < 5) {
        if (this.checkCapsuleSphereCollision(localPlayerCollider, ball.collider)) {
          this.onPlayerHit?.(ball.id, ball.ownerId)
          this.removeBall(id)
          continue
        }
      }

      // Apply drag
      const damping = Math.exp(-1.5 * deltaTime) - 1
      ball.velocity.addScaledVector(ball.velocity, damping)

      // Update mesh position
      ball.mesh.position.copy(ball.collider.center)

      // Spin the ball
      ball.mesh.rotation.x += ball.velocity.length() * deltaTime * 2
      ball.mesh.rotation.z += deltaTime
    }
  }

  updateRemoteBalls(ballStates: Array<{ id: string; ownerId: string; position: [number, number, number]; velocity: [number, number, number]; active: boolean }>) {
    for (const state of ballStates) {
      const existing = this.balls.get(state.id)
      if (existing) {
        existing.collider.center.set(...state.position)
        existing.velocity.set(...state.velocity)
        existing.active = state.active
        if (!state.active) this.removeBall(state.id)
      } else if (state.active) {
        this.spawnRemoteBall(state.id, state.ownerId, state.position, state.velocity)
      }
    }
  }

  private checkCapsuleSphereCollision(capsule: Capsule, sphere: THREE.Sphere): boolean {
    // Find closest point on capsule line segment to sphere center
    const capsuleAxis = new THREE.Vector3().subVectors(capsule.end, capsule.start)
    const sphereToStart = new THREE.Vector3().subVectors(sphere.center, capsule.start)

    const t = Math.max(0, Math.min(1, sphereToStart.dot(capsuleAxis) / capsuleAxis.lengthSq()))

    const closestPoint = capsule.start.clone().addScaledVector(capsuleAxis, t)
    const distance = closestPoint.distanceTo(sphere.center)

    return distance < capsule.radius + sphere.radius
  }

  removeBall(id: string) {
    const ball = this.balls.get(id)
    if (ball) {
      this.scene.remove(ball.mesh)
      ball.mesh.geometry.dispose()
      if (ball.mesh.material instanceof THREE.Material) ball.mesh.material.dispose()
      this.balls.delete(id)
    }
  }

  dispose() {
    for (const [id] of this.balls) {
      this.removeBall(id)
    }
    this.ballGeometry.dispose()
    this.ballMaterial.dispose()
  }
}
