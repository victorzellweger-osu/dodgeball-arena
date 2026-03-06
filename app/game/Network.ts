import type { ClientMessage, ServerMessage, PlayerState, BallState } from './types'

type MessageHandler = (message: ServerMessage) => void

export class NetworkManager {
  private ws: WebSocket | null = null
  private handlers: MessageHandler[] = []
  private reconnectAttempts = 0
  private maxReconnectAttempts = 5
  private serverId: string
  private disposed = false

  playerId: string | null = null
  connected = false

  constructor(serverId: string) {
    this.serverId = serverId
  }

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      const url = `${protocol}//${window.location.host}/_ws?serverId=${this.serverId}`

      this.ws = new WebSocket(url)

      this.ws.onopen = () => {
        this.connected = true
        this.reconnectAttempts = 0
        resolve()
      }

      this.ws.onmessage = (event) => {
        try {
          const message: ServerMessage = JSON.parse(event.data)

          if (message.type === 'server:info') {
            this.playerId = message.playerId
          }

          this.handlers.forEach(handler => handler(message))
        } catch (e) {
          console.error('Failed to parse WebSocket message:', e)
        }
      }

      this.ws.onclose = () => {
        this.connected = false
        if (!this.disposed && this.reconnectAttempts < this.maxReconnectAttempts) {
          this.reconnectAttempts++
          const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 10000)
          setTimeout(() => this.connect(), delay)
        }
      }

      this.ws.onerror = () => {
        if (!this.connected) reject(new Error('WebSocket connection failed'))
      }
    })
  }

  onMessage(handler: MessageHandler) {
    this.handlers.push(handler)
    return () => {
      this.handlers = this.handlers.filter(h => h !== handler)
    }
  }

  send(message: ClientMessage) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message))
    }
  }

  sendPlayerState(position: [number, number, number], rotation: [number, number], velocity: [number, number, number], action: PlayerState['action']) {
    this.send({
      type: 'player:move',
      position,
      rotation,
      velocity,
      action,
    })
  }

  sendThrowBall(position: [number, number, number], velocity: [number, number, number]) {
    this.send({
      type: 'ball:throw',
      position,
      velocity,
    })
  }

  disconnect() {
    this.disposed = true
    this.ws?.close()
    this.ws = null
    this.connected = false
  }
}
