<script setup lang="ts">
import { GameEngine } from '~/game/Engine'

definePageMeta({ layout: 'game' })

const route = useRoute()
const { loggedIn } = useUserSession()

if (!loggedIn.value) {
  navigateTo('/')
}

const serverId = route.params.id as string
const canvasRef = ref<HTMLElement>()
const gameEngine = ref<GameEngine>()

const connected = ref(false)
const playerCount = ref(0)
const showCrosshair = ref(true)
const hitMessage = ref('')
const respawnTimer = ref(0)
const scores = ref<Array<{ id: string; name: string; score: number; deaths: number }>>([])
const showScoreboard = ref(false)

// Handle Tab key for scoreboard
onMounted(() => {
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'Tab') {
      e.preventDefault()
      showScoreboard.value = true
    }
    if (e.code === 'Escape') {
      showScoreboard.value = false
    }
  }
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.code === 'Tab') showScoreboard.value = false
  }
  document.addEventListener('keydown', onKeyDown)
  document.addEventListener('keyup', onKeyUp)

  onUnmounted(() => {
    document.removeEventListener('keydown', onKeyDown)
    document.removeEventListener('keyup', onKeyUp)
  })
})

onMounted(async () => {
  if (!canvasRef.value) return

  const engine = new GameEngine(canvasRef.value, serverId)

  engine.onConnected = () => {
    connected.value = true
  }

  engine.onPlayerCount = (count: number) => {
    playerCount.value = count
  }

  engine.onHit = (attackerName: string) => {
    hitMessage.value = `Eliminated by ${attackerName}!`
    setTimeout(() => { hitMessage.value = '' }, 3000)
  }

  engine.onRespawning = (timeMs: number) => {
    respawnTimer.value = timeMs / 1000
    const interval = setInterval(() => {
      respawnTimer.value = Math.max(0, respawnTimer.value - 0.1)
      if (respawnTimer.value <= 0) clearInterval(interval)
    }, 100)
  }

  engine.onScoreUpdate = (newScores) => {
    scores.value = newScores.sort((a, b) => b.score - a.score)
  }

  try {
    await engine.start()
    gameEngine.value = engine
  } catch (e) {
    console.error('Failed to connect to game server:', e)
    navigateTo('/servers')
  }
})

onUnmounted(() => {
  gameEngine.value?.dispose()
})
</script>

<template>
  <div class="relative w-full h-full bg-black">
    <!-- Three.js canvas container -->
    <div ref="canvasRef" class="game-canvas" />

    <!-- Crosshair -->
    <div v-if="showCrosshair && connected" class="game-hud inset-0 flex items-center justify-center">
      <div class="w-6 h-6 relative">
        <div class="absolute top-1/2 left-0 w-full h-px bg-white/60" />
        <div class="absolute left-1/2 top-0 h-full w-px bg-white/60" />
      </div>
    </div>

    <!-- Top-left: Connection & player count -->
    <div class="game-hud top-4 left-4">
      <div class="bg-black/50 backdrop-blur-sm rounded-lg px-3 py-2 text-sm">
        <div class="flex items-center gap-2">
          <div class="w-2 h-2 rounded-full" :class="connected ? 'bg-green-500' : 'bg-red-500'" />
          <span class="text-white/80">{{ connected ? `${playerCount} players` : 'Connecting...' }}</span>
        </div>
      </div>
    </div>

    <!-- Hit notification -->
    <div v-if="hitMessage" class="game-hud inset-x-0 top-1/3 flex justify-center">
      <div class="bg-red-900/80 backdrop-blur-sm rounded-lg px-6 py-3 text-lg font-bold text-red-200 animate-pulse">
        {{ hitMessage }}
      </div>
    </div>

    <!-- Respawn timer -->
    <div v-if="respawnTimer > 0" class="game-hud inset-x-0 top-1/2 flex justify-center">
      <div class="bg-black/70 backdrop-blur-sm rounded-lg px-6 py-3 text-center">
        <div class="text-white/60 text-sm">Respawning in</div>
        <div class="text-3xl font-bold text-white">{{ respawnTimer.toFixed(1) }}s</div>
      </div>
    </div>

    <!-- Scoreboard (hold Tab) -->
    <div v-if="showScoreboard" class="game-hud inset-0 flex items-center justify-center">
      <div class="bg-black/80 backdrop-blur-md rounded-xl p-6 min-w-80">
        <h2 class="text-lg font-bold text-white mb-4 text-center">Scoreboard</h2>
        <table class="w-full text-sm">
          <thead>
            <tr class="text-white/50 border-b border-white/10">
              <th class="text-left pb-2">Player</th>
              <th class="text-right pb-2">Kills</th>
              <th class="text-right pb-2">Deaths</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="s in scores" :key="s.id" class="text-white/90">
              <td class="py-1" :class="s.name === 'You' ? 'text-yellow-400 font-bold' : ''">{{ s.name }}</td>
              <td class="text-right py-1">{{ s.score }}</td>
              <td class="text-right py-1">{{ s.deaths }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Bottom: Controls hint -->
    <div v-if="connected" class="game-hud bottom-4 inset-x-0 flex justify-center">
      <div class="bg-black/40 backdrop-blur-sm rounded-lg px-4 py-2 text-xs text-white/40 flex gap-4">
        <span>WASD Move</span>
        <span>Space Jump</span>
        <span>C Duck</span>
        <span>Q/E Dodge</span>
        <span>Click Throw</span>
        <span>Tab Scores</span>
      </div>
    </div>

    <!-- Click to start overlay -->
    <div v-if="connected && !respawnTimer" class="game-hud inset-0 flex items-center justify-center pointer-events-none" id="click-to-play">
      <div class="text-white/30 text-lg">Click to play</div>
    </div>
  </div>
</template>
