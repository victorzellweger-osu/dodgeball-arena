import * as THREE from 'three'
import { World } from './World'
import { LocalPlayer, RemotePlayer } from './Player'
import { BallManager } from './Ball'
import { InputManager } from './Input'
import { NetworkManager } from './Network'
import type { ServerMessage, PlayerState, WorldConfig } from './types'
import { DEFAULT_WORLD_CONFIG } from './types'

const STEPS_PER_FRAME = 5
const NETWORK_TICK_RATE = 1000 / 20 // 20 ticks/sec

export class GameEngine {
  private renderer: THREE.WebGLRenderer
  private camera: THREE.PerspectiveCamera
  private scene: THREE.Scene
  private clock: THREE.Clock
  private world: World
  private localPlayer: LocalPlayer
  private remotePlayers: Map<string, RemotePlayer> = new Map()
  private ballManager: BallManager
  private input: InputManager
  private network: NetworkManager
  private config: WorldConfig

  private container: HTMLElement
  private animationId: number | null = null
  private lastNetworkTick = 0
  private disposed = false

  // HUD state callbacks
  onScoreUpdate: ((scores: Array<{ id: string; name: string; score: number; deaths: number }>) => void) | null = null
  onHit: ((attackerName: string) => void) | null = null
  onRespawning: ((timeMs: number) => void) | null = null
  onConnected: (() => void) | null = null
  onPlayerCount: ((count: number) => void) | null = null

  private respawning = false

  constructor(container: HTMLElement, serverId: string, config: Partial<WorldConfig> = {}) {
    this.container = container
    this.config = { ...DEFAULT_WORLD_CONFIG, ...config }

    // Scene
    this.scene = new THREE.Scene()

    // Camera
    this.camera = new THREE.PerspectiveCamera(70, container.clientWidth / container.clientHeight, 0.1, 100)
    this.camera.rotation.order = 'YXZ'

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    this.renderer.setPixelRatio(window.devicePixelRatio)
    this.renderer.setSize(container.clientWidth, container.clientHeight)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.VSMShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    container.appendChild(this.renderer.domElement)

    // Clock
    this.clock = new THREE.Clock()

    // World
    this.world = new World(this.scene, this.config)
    this.world.build()

    // Player
    this.localPlayer = new LocalPlayer(this.camera, this.config)

    // Balls
    this.ballManager = new BallManager(this.scene, this.world.octree, this.config)

    // Input
    this.input = new InputManager(this.renderer.domElement)

    // Network
    this.network = new NetworkManager(serverId)

    this.setupInputCallbacks()
    this.setupNetworkHandlers()
    this.setupResizeHandler()
  }

  async start() {
    await this.network.connect()
    this.onConnected?.()
    this.network.send({ type: 'player:ready' })
    this.animate()
  }

  private setupInputCallbacks() {
    this.input.onThrow((power: number) => {
      if (this.respawning) return

      const direction = new THREE.Vector3()
      this.camera.getWorldDirection(direction)

      const position = this.localPlayer.collider.end.clone()
        .addScaledVector(direction, this.config.playerRadius * 1.5)

      const impulse = this.config.ballSpeed * (0.5 + power * 0.5)
      const velocity = direction.multiplyScalar(impulse)
      velocity.addScaledVector(this.localPlayer.velocity, 0.5)

      const ballId = `${this.network.playerId}-${Date.now()}`
      this.ballManager.throwBall(
        ballId,
        this.network.playerId!,
        position,
        direction.normalize(),
        power,
        this.localPlayer.velocity,
      )

      this.network.sendThrowBall(
        [position.x, position.y, position.z],
        [velocity.x, velocity.y, velocity.z],
      )
    })
  }

  private setupNetworkHandlers() {
    this.network.onMessage((msg: ServerMessage) => {
      switch (msg.type) {
        case 'server:info':
          // Spawn local player
          const spawn = this.world.getRandomSpawnPoint()
          this.localPlayer.spawn(spawn)
          break

        case 'game:state':
          this.syncGameState(msg.players, msg.balls)
          break

        case 'player:joined':
          this.addRemotePlayer(msg.player)
          this.onPlayerCount?.(this.remotePlayers.size + 1)
          break

        case 'player:left':
          this.removeRemotePlayer(msg.playerId)
          this.onPlayerCount?.(this.remotePlayers.size + 1)
          break

        case 'player:hit':
          if (msg.playerId === this.network.playerId) {
            this.handleLocalPlayerHit(msg.attackerId)
          }
          break

        case 'player:respawn':
          if (msg.player.id === this.network.playerId) {
            const pos = new THREE.Vector3(...msg.player.position)
            this.localPlayer.spawn(pos)
            this.respawning = false
          }
          break

        case 'ball:spawned':
          if (msg.ball.ownerId !== this.network.playerId) {
            this.ballManager.spawnRemoteBall(
              msg.ball.id,
              msg.ball.ownerId,
              msg.ball.position,
              msg.ball.velocity,
            )
          }
          break

        case 'ball:update':
          this.ballManager.updateRemoteBalls(msg.balls)
          break

        case 'score:update':
          this.handleScoreUpdate(msg.scores)
          break
      }
    })

    this.ballManager.onPlayerHit = (ballId: string, ownerId: string) => {
      // We detected a hit locally - notify server
      // Server is authoritative and will confirm
    }
  }

  private syncGameState(players: PlayerState[], balls: any[]) {
    for (const playerData of players) {
      if (playerData.id === this.network.playerId) continue

      let remote = this.remotePlayers.get(playerData.id)
      if (!remote) {
        remote = this.addRemotePlayer(playerData)
      }
      remote.setPosition(...playerData.position)
      remote.setRotation(...playerData.rotation)
      remote.score = playerData.score
      remote.deaths = playerData.deaths
    }

    // Remove players no longer in state
    const activeIds = new Set(players.map(p => p.id))
    for (const [id] of this.remotePlayers) {
      if (!activeIds.has(id) && id !== this.network.playerId) {
        this.removeRemotePlayer(id)
      }
    }

    this.onPlayerCount?.(this.remotePlayers.size + 1)
  }

  private addRemotePlayer(player: PlayerState): RemotePlayer {
    if (this.remotePlayers.has(player.id)) return this.remotePlayers.get(player.id)!

    const remote = new RemotePlayer(player.id, player.name, this.scene)
    remote.setPosition(...player.position)
    remote.setRotation(...player.rotation)
    remote.score = player.score
    remote.deaths = player.deaths
    this.remotePlayers.set(player.id, remote)
    return remote
  }

  private removeRemotePlayer(id: string) {
    const remote = this.remotePlayers.get(id)
    if (remote) {
      remote.dispose(this.scene)
      this.remotePlayers.delete(id)
    }
  }

  private handleLocalPlayerHit(attackerId: string) {
    this.respawning = true
    const attackerName = this.remotePlayers.get(attackerId)?.name || 'Unknown'
    this.onHit?.(attackerName)
    this.onRespawning?.(this.config.respawnTime)
  }

  private handleScoreUpdate(scores: Array<{ id: string; score: number; deaths: number }>) {
    const enriched = scores.map(s => {
      const remote = this.remotePlayers.get(s.id)
      return {
        id: s.id,
        name: s.id === this.network.playerId ? 'You' : (remote?.name || 'Unknown'),
        score: s.score,
        deaths: s.deaths,
      }
    })
    this.onScoreUpdate?.(enriched)
  }

  private animate = () => {
    if (this.disposed) return
    this.animationId = requestAnimationFrame(this.animate)

    const deltaTime = Math.min(0.05, this.clock.getDelta()) / STEPS_PER_FRAME

    // Apply mouse look
    const { dx, dy } = this.input.consumeMouseDelta()
    if (this.input.isPointerLocked) {
      this.camera.rotation.y -= dx / 500
      this.camera.rotation.x -= dy / 500
      this.camera.rotation.x = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, this.camera.rotation.x))
    }

    // Physics substeps
    for (let i = 0; i < STEPS_PER_FRAME; i++) {
      if (!this.respawning) {
        this.localPlayer.update(deltaTime, this.input.state, this.world.octree)
      }
      this.ballManager.update(
        deltaTime,
        this.respawning ? undefined : this.localPlayer.collider,
        this.network.playerId || undefined,
      )
    }

    // Update remote players
    for (const remote of this.remotePlayers.values()) {
      remote.update(deltaTime * STEPS_PER_FRAME)
    }

    // Send network updates
    const now = performance.now()
    if (now - this.lastNetworkTick >= NETWORK_TICK_RATE && !this.respawning) {
      this.lastNetworkTick = now
      this.network.sendPlayerState(
        this.localPlayer.getPosition(),
        this.localPlayer.getRotation(),
        [this.localPlayer.velocity.x, this.localPlayer.velocity.y, this.localPlayer.velocity.z],
        this.localPlayer.getAction(),
      )
    }

    this.renderer.render(this.scene, this.camera)
  }

  private setupResizeHandler() {
    const onResize = () => {
      this.camera.aspect = this.container.clientWidth / this.container.clientHeight
      this.camera.updateProjectionMatrix()
      this.renderer.setSize(this.container.clientWidth, this.container.clientHeight)
    }
    window.addEventListener('resize', onResize)
  }

  dispose() {
    this.disposed = true
    if (this.animationId !== null) {
      cancelAnimationFrame(this.animationId)
    }
    this.input.dispose()
    this.network.disconnect()
    this.ballManager.dispose()
    for (const remote of this.remotePlayers.values()) {
      remote.dispose(this.scene)
    }
    this.renderer.dispose()
    if (this.renderer.domElement.parentElement) {
      this.renderer.domElement.parentElement.removeChild(this.renderer.domElement)
    }
  }
}
