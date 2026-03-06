import type * as THREE from 'three'

export interface PlayerState {
  id: string
  name: string
  position: [number, number, number]
  rotation: [number, number]
  velocity: [number, number, number]
  action: 'idle' | 'walking' | 'jumping' | 'ducking' | 'throwing'
  health: number
  score: number
  deaths: number
}

export interface BallState {
  id: string
  ownerId: string
  position: [number, number, number]
  velocity: [number, number, number]
  active: boolean
}

export interface GameState {
  players: Map<string, PlayerState>
  balls: BallState[]
  timeRemaining: number
}

// WebSocket message types
export type ClientMessage =
  | { type: 'player:move'; position: [number, number, number]; rotation: [number, number]; velocity: [number, number, number]; action: PlayerState['action'] }
  | { type: 'ball:throw'; position: [number, number, number]; velocity: [number, number, number] }
  | { type: 'player:ready' }

export type ServerMessage =
  | { type: 'game:state'; players: PlayerState[]; balls: BallState[] }
  | { type: 'player:joined'; player: PlayerState }
  | { type: 'player:left'; playerId: string }
  | { type: 'player:hit'; playerId: string; attackerId: string; ballId: string }
  | { type: 'player:respawn'; player: PlayerState }
  | { type: 'ball:spawned'; ball: BallState }
  | { type: 'ball:update'; balls: BallState[] }
  | { type: 'score:update'; scores: Array<{ id: string; score: number; deaths: number }> }
  | { type: 'server:info'; playerId: string; serverName: string }

export interface InputState {
  forward: boolean
  backward: boolean
  left: boolean
  right: boolean
  jump: boolean
  duck: boolean
  dodgeLeft: boolean
  dodgeRight: boolean
  mouseDown: boolean
  mouseDownTime: number
  mouseDeltaX: number
  mouseDeltaY: number
}

export interface WorldConfig {
  arenaSize: number
  platformCount: number
  wallCount: number
  rampCount: number
  gravity: number
  playerSpeed: number
  jumpForce: number
  ballSpeed: number
  ballRadius: number
  playerRadius: number
  playerHeight: number
  respawnTime: number
}

export const DEFAULT_WORLD_CONFIG: WorldConfig = {
  arenaSize: 40,
  platformCount: 8,
  wallCount: 12,
  rampCount: 4,
  gravity: 30,
  playerSpeed: 25,
  jumpForce: 15,
  ballSpeed: 30,
  ballRadius: 0.2,
  playerRadius: 0.35,
  playerHeight: 1.0,
  respawnTime: 3000,
}
