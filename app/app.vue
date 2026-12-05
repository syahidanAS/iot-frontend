<script setup lang="ts">
import { Toaster } from 'vue-sonner'
import 'vue-sonner/style.css'
</script>

<template>
  <NuxtPwaManifest />

  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>

  <Toaster
    position="bottom-right"
    :mobile-offset="{ bottom: 76 }"
    :toast-options="{ class: 'text-sm font-sans' }"
    rich-colors
  />
</template>
