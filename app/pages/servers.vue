<script setup lang="ts">
definePageMeta({ layout: 'default' })

const { loggedIn } = useUserSession()

// Redirect to login if not authenticated
if (!loggedIn.value) {
  navigateTo('/')
}

interface GameServer {
  id: string
  name: string
  players: number
  maxPlayers: number
  map: string
  status: 'waiting' | 'playing'
}

const { data: servers, refresh } = await useFetch<GameServer[]>('/api/servers')

function joinServer(serverId: string) {
  navigateTo(`/game/${serverId}`)
}

// Auto-refresh server list every 5 seconds
const refreshInterval = setInterval(() => refresh(), 5000)
onUnmounted(() => clearInterval(refreshInterval))
</script>

<template>
  <div class="max-w-4xl mx-auto px-4 py-12">
    <div class="flex items-center justify-between mb-8">
      <div>
        <h1 class="text-3xl font-bold">Game Servers</h1>
        <p class="text-gray-400 mt-1">Choose a server to join</p>
      </div>
      <div class="flex gap-2">
        <UButton variant="outline" icon="i-lucide-refresh-cw" @click="refresh()">
          Refresh
        </UButton>
        <UButton to="/" variant="ghost">
          Back
        </UButton>
      </div>
    </div>

    <div class="space-y-3">
      <div
        v-for="server in servers"
        :key="server.id"
        class="bg-gray-900 border border-gray-800 rounded-xl p-4 flex items-center justify-between hover:border-gray-700 transition-colors"
      >
        <div class="flex items-center gap-4">
          <div
            class="w-3 h-3 rounded-full"
            :class="server.status === 'waiting' ? 'bg-green-500' : 'bg-yellow-500'"
          />
          <div>
            <h3 class="font-semibold">{{ server.name }}</h3>
            <p class="text-sm text-gray-400">{{ server.map }}</p>
          </div>
        </div>
        <div class="flex items-center gap-6">
          <span class="text-sm text-gray-400">
            {{ server.players }}/{{ server.maxPlayers }} players
          </span>
          <UButton
            :disabled="server.players >= server.maxPlayers"
            size="sm"
            @click="joinServer(server.id)"
          >
            {{ server.players >= server.maxPlayers ? 'Full' : 'Join' }}
          </UButton>
        </div>
      </div>

      <div v-if="!servers?.length" class="text-center py-12 text-gray-500">
        No servers available. Check back soon.
      </div>
    </div>
  </div>
</template>
