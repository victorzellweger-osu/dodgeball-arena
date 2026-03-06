<script setup lang="ts">
definePageMeta({ layout: 'default' })

const { loggedIn, user } = useUserSession()
</script>

<template>
  <div class="flex flex-col items-center justify-center min-h-screen px-4">
    <div class="text-center max-w-2xl">
      <h1 class="text-6xl font-bold mb-4 bg-gradient-to-r from-red-500 to-orange-400 bg-clip-text text-transparent">
        Dodgeball Arena
      </h1>
      <p class="text-xl text-gray-400 mb-8">
        Fast-paced multiplayer dodgeball in your browser.
        Throw, dodge, jump, and duck to be the last one standing.
      </p>

      <div v-if="loggedIn" class="space-y-4">
        <p class="text-gray-300">
          Welcome back, <span class="font-semibold text-white">{{ user?.name || user?.login }}</span>
        </p>
        <div class="flex gap-4 justify-center">
          <UButton to="/servers" size="xl" color="primary">
            Browse Servers
          </UButton>
          <UButton size="xl" variant="outline" @click="$fetch('/api/auth/logout', { method: 'POST' }).then(() => window.location.reload())">
            Sign Out
          </UButton>
        </div>
      </div>

      <div v-else class="space-y-4">
        <UButton
          size="xl"
          color="primary"
          icon="i-simple-icons-github"
          to="/api/auth/github"
          external
        >
          Sign in with GitHub
        </UButton>
        <p class="text-sm text-gray-500">
          Sign in to join a game and track your stats.
        </p>
      </div>
    </div>

    <div class="mt-16 grid grid-cols-1 md:grid-cols-3 gap-8 max-w-4xl">
      <div class="text-center p-6">
        <div class="text-3xl mb-2">&#127936;</div>
        <h3 class="font-semibold text-lg mb-1">Throw</h3>
        <p class="text-gray-400 text-sm">Click to throw balls at opponents. Hold longer for more power.</p>
      </div>
      <div class="text-center p-6">
        <div class="text-3xl mb-2">&#128168;</div>
        <h3 class="font-semibold text-lg mb-1">Dodge</h3>
        <p class="text-gray-400 text-sm">Jump, duck, or strafe to avoid incoming balls.</p>
      </div>
      <div class="text-center p-6">
        <div class="text-3xl mb-2">&#127942;</div>
        <h3 class="font-semibold text-lg mb-1">Score</h3>
        <p class="text-gray-400 text-sm">Hit opponents to score points. Most hits wins.</p>
      </div>
    </div>
  </div>
</template>
