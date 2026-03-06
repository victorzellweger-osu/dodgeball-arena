import type { Peer } from 'crossws'

export interface ServerPlayer {
  id: string
  name: string
  peerId: string
  position: [number, number, number]
  rotation: [number, number]
  velocity: [number, number, number]
  action: string
  score: number
  deaths: number
  alive: boolean
}

export interface ServerBall {
  id: string
  ownerId: string
  position: [number, number, number]
  velocity: [number, number, number]
  active: boolean
  createdAt: number
}

export interface GameRoom {
  id: string
  name: string
  players: Map<string, ServerPlayer>
  balls: Map<string, ServerBall>
  peers: Map<string, Peer>
  maxPlayers: number
  map: string
  status: 'waiting' | 'playing'
  tickInterval: ReturnType<typeof setInterval> | null
}

// In-memory game room storage
const rooms = new Map<string, GameRoom>()

// Default server list
const DEFAULT_SERVERS = [
  { id: 'arena-1', name: 'Arena Alpha', maxPlayers: 8, map: 'Procedural Arena' },
  { id: 'arena-2', name: 'Arena Beta', maxPlayers: 8, map: 'Procedural Arena' },
  { id: 'arena-3', name: 'Arena Gamma', maxPlayers: 12, map: 'Procedural Arena' },
]

export function initializeDefaultRooms() {
  for (const server of DEFAULT_SERVERS) {
    if (!rooms.has(server.id)) {
      rooms.set(server.id, {
        id: server.id,
        name: server.name,
        players: new Map(),
        balls: new Map(),
        peers: new Map(),
        maxPlayers: server.maxPlayers,
        map: server.map,
        status: 'waiting',
        tickInterval: null,
      })
    }
  }
}

export function getRoom(id: string): GameRoom | undefined {
  return rooms.get(id)
}

export function getAllRooms() {
  return Array.from(rooms.values()).map(room => ({
    id: room.id,
    name: room.name,
    players: room.players.size,
    maxPlayers: room.maxPlayers,
    map: room.map,
    status: room.status,
  }))
}

export function addPlayerToRoom(room: GameRoom, playerId: string, playerName: string, peer: Peer): ServerPlayer {
  const spawnAngle = (room.players.size / 8) * Math.PI * 2
  const spawnRadius = 12
  const player: ServerPlayer = {
    id: playerId,
    name: playerName,
    peerId: peer.id,
    position: [
      Math.cos(spawnAngle) * spawnRadius,
      1,
      Math.sin(spawnAngle) * spawnRadius,
    ],
    rotation: [0, 0],
    velocity: [0, 0, 0],
    action: 'idle',
    score: 0,
    deaths: 0,
    alive: true,
  }

  room.players.set(playerId, player)
  room.peers.set(playerId, peer)

  if (room.players.size > 0) {
    room.status = 'playing'
  }

  // Start tick if not running
  if (!room.tickInterval) {
    startRoomTick(room)
  }

  return player
}

export function removePlayerFromRoom(room: GameRoom, playerId: string) {
  room.players.delete(playerId)
  room.peers.delete(playerId)

  if (room.players.size === 0) {
    room.status = 'waiting'
    if (room.tickInterval) {
      clearInterval(room.tickInterval)
      room.tickInterval = null
    }
    room.balls.clear()
  }
}

export function broadcastToRoom(room: GameRoom, message: any, excludePlayerId?: string) {
  const data = JSON.stringify(message)
  for (const [playerId, peer] of room.peers) {
    if (playerId === excludePlayerId) continue
    try {
      peer.send(data)
    } catch {
      // Peer may have disconnected
    }
  }
}

export function sendToPlayer(room: GameRoom, playerId: string, message: any) {
  const peer = room.peers.get(playerId)
  if (peer) {
    try {
      peer.send(JSON.stringify(message))
    } catch {
      // Peer may have disconnected
    }
  }
}

const GRAVITY = 30
const BALL_LIFETIME = 8000 // ms

function startRoomTick(room: GameRoom) {
  const TICK_RATE = 50 // ms (20 ticks/sec)

  room.tickInterval = setInterval(() => {
    const now = Date.now()

    // Update balls (simple server-side simulation)
    for (const [ballId, ball] of room.balls) {
      if (!ball.active) continue

      // Remove expired balls
      if (now - ball.createdAt > BALL_LIFETIME) {
        room.balls.delete(ballId)
        continue
      }

      const dt = TICK_RATE / 1000
      ball.velocity[1] -= GRAVITY * dt
      ball.position[0] += ball.velocity[0] * dt
      ball.position[1] += ball.velocity[1] * dt
      ball.position[2] += ball.velocity[2] * dt

      // Simple floor collision
      if (ball.position[1] < 0.2) {
        ball.position[1] = 0.2
        ball.velocity[1] *= -0.5
        ball.velocity[0] *= 0.7
        ball.velocity[2] *= 0.7
      }

      // Check ball-player collisions (server authoritative)
      for (const [playerId, player] of room.players) {
        if (playerId === ball.ownerId || !player.alive) continue

        const dx = player.position[0] - ball.position[0]
        const dy = (player.position[1] - 0.5) - ball.position[1]
        const dz = player.position[2] - ball.position[2]
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz)

        if (dist < 0.7) { // Player radius + ball radius
          // Hit detected!
          ball.active = false
          room.balls.delete(ballId)

          // Update scores
          const attacker = room.players.get(ball.ownerId)
          if (attacker) attacker.score++
          player.deaths++
          player.alive = false

          // Notify all players of hit
          broadcastToRoom(room, {
            type: 'player:hit',
            playerId,
            attackerId: ball.ownerId,
            ballId,
          })

          // Send score update
          broadcastToRoom(room, {
            type: 'score:update',
            scores: Array.from(room.players.values()).map(p => ({
              id: p.id,
              score: p.score,
              deaths: p.deaths,
            })),
          })

          // Schedule respawn
          setTimeout(() => {
            if (!room.players.has(playerId)) return
            const angle = Math.random() * Math.PI * 2
            const radius = 12
            player.position = [Math.cos(angle) * radius, 1, Math.sin(angle) * radius]
            player.velocity = [0, 0, 0]
            player.alive = true

            broadcastToRoom(room, {
              type: 'player:respawn',
              player: {
                id: player.id,
                name: player.name,
                position: player.position,
                rotation: [0, 0],
                velocity: [0, 0, 0],
                action: 'idle',
                health: 100,
                score: player.score,
                deaths: player.deaths,
              },
            })
          }, 3000)

          break
        }
      }
    }

    // Broadcast game state
    broadcastToRoom(room, {
      type: 'game:state',
      players: Array.from(room.players.values()).map(p => ({
        id: p.id,
        name: p.name,
        position: p.position,
        rotation: p.rotation,
        velocity: p.velocity,
        action: p.action,
        health: p.alive ? 100 : 0,
        score: p.score,
        deaths: p.deaths,
      })),
      balls: Array.from(room.balls.values()).map(b => ({
        id: b.id,
        ownerId: b.ownerId,
        position: b.position,
        velocity: b.velocity,
        active: b.active,
      })),
    })
  }, TICK_RATE)
}

// Initialize on import
initializeDefaultRooms()
