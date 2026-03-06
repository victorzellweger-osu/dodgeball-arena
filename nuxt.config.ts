export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',

  devtools: { enabled: true },

  modules: [
    '@nuxthub/core',
    '@nuxt/ui',
    'nuxt-auth-utils',
  ],

  hub: {
    kv: true,
  },

  css: ['~/assets/css/main.css'],

  routeRules: {
    '/': { prerender: true },
    '/servers': { ssr: false },
    '/game/**': { ssr: false },
  },

  nitro: {
    experimental: {
      websocket: true,
    },
  },

  runtimeConfig: {
    oauth: {
      github: {
        clientId: '',
        clientSecret: '',
      },
    },
    session: {
      maxAge: 60 * 60 * 24 * 7, // 1 week
    },
  },
})
