// Map peer IDs to their room/player info
const peerContext = new Map<string, { roomId: string; playerId: string }>()

export default defineWebSocketHandler({
  async open(peer) {
    // Parse serverId from the peer URL or context
    // crossws provides peer.url or peer.request?.url depending on version
    const peerUrl = (peer as any).url || (peer as any).request?.url || ''
    const url = new URL(peerUrl, 'http://localhost')
    const serverId = url.searchParams.get('serverId')

    if (!serverId) {
      peer.send(JSON.stringify({ type: 'error', message: 'Missing serverId' }))
      peer.close(1008, 'Missing serverId')
      return
    }

    const room = getRoom(serverId)
    if (!room) {
      peer.send(JSON.stringify({ type: 'error', message: 'Server not found' }))
      peer.close(1008, 'Server not found')
      return
    }

    if (room.players.size >= room.maxPlayers) {
      peer.send(JSON.stringify({ type: 'error', message: 'Server full' }))
      peer.close(1008, 'Server full')
      return
    }

    // Try to get user session from the upgrade request
    let playerName = `Player${Math.floor(Math.random() * 9999)}`
    let playerId = `p-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

    try {
      // In production, we'd validate the session from cookies
      // For now, generate a unique player ID
      const cookies = peer.request?.headers?.get('cookie') || ''
      // Extract name from cookie if available (nuxt-session)
      // This is simplified - in production use proper session validation
    } catch {
      // Use default name
    }

    const player = addPlayerToRoom(room, playerId, playerName, peer)
    peerContext.set(peer.id, { roomId: serverId, playerId })

    // Send server info to the connecting player
    sendToPlayer(room, playerId, {
      type: 'server:info',
      playerId,
      serverName: room.name,
    })

    // Notify others
    broadcastToRoom(room, {
      type: 'player:joined',
      player: {
        id: player.id,
        name: player.name,
        position: player.position,
        rotation: player.rotation,
        velocity: player.velocity,
        action: player.action,
        health: 100,
        score: player.score,
        deaths: player.deaths,
      },
    }, playerId)

    // Send current score state
    sendToPlayer(room, playerId, {
      type: 'score:update',
      scores: Array.from(room.players.values()).map(p => ({
        id: p.id,
        score: p.score,
        deaths: p.deaths,
      })),
    })
  },

  message(peer, message) {
    const ctx = peerContext.get(peer.id)
    if (!ctx) return

    const room = getRoom(ctx.roomId)
    if (!room) return

    const player = room.players.get(ctx.playerId)
    if (!player) return

    try {
      const raw = typeof message === 'string' ? message : (message as any).text?.() || String(message)
      const data = JSON.parse(raw)

      switch (data.type) {
        case 'player:move':
          if (!player.alive) break
          player.position = data.position
          player.rotation = data.rotation
          player.velocity = data.velocity
          player.action = data.action
          break

        case 'ball:throw': {
          if (!player.alive) break
          const ballId = `${ctx.playerId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
          const ball = {
            id: ballId,
            ownerId: ctx.playerId,
            position: data.position as [number, number, number],
            velocity: data.velocity as [number, number, number],
            active: true,
            createdAt: Date.now(),
          }
          room.balls.set(ballId, ball)

          // Broadcast to other players
          broadcastToRoom(room, {
            type: 'ball:spawned',
            ball: {
              id: ball.id,
              ownerId: ball.ownerId,
              position: ball.position,
              velocity: ball.velocity,
              active: true,
            },
          }, ctx.playerId)
          break
        }

        case 'player:ready':
          // Player is ready, already handled in open
          break
      }
    } catch (e) {
      console.error('Failed to parse message:', e)
    }
  },

  close(peer) {
    const ctx = peerContext.get(peer.id)
    if (!ctx) return

    const room = getRoom(ctx.roomId)
    if (room) {
      removePlayerFromRoom(room, ctx.playerId)
      broadcastToRoom(room, {
        type: 'player:left',
        playerId: ctx.playerId,
      })
    }

    peerContext.delete(peer.id)
  },

  error(peer, error) {
    console.error('WebSocket error:', error)
    const ctx = peerContext.get(peer.id)
    if (ctx) {
      const room = getRoom(ctx.roomId)
      if (room) {
        removePlayerFromRoom(room, ctx.playerId)
        broadcastToRoom(room, {
          type: 'player:left',
          playerId: ctx.playerId,
        })
      }
      peerContext.delete(peer.id)
    }
  },
})
