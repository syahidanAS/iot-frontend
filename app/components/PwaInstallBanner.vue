<script setup lang="ts">
const {
  showInstallBanner,
  canNativeInstall,
  isIosSafari,
  triggerInstall,
  dismissInstall,
} = usePwaInstall()
</script>

<template>
  <div
    v-if="showInstallBanner"
    class="flex items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white px-4 py-3 shadow-sm"
  >
    <div class="flex min-w-0 items-center gap-3">
      <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-white">
        <AppIcon :name="canNativeInstall ? 'download' : 'share'" :size="15" />
      </div>

      <div class="min-w-0">
        <p class="truncate text-xs font-semibold text-zinc-900 sm:text-sm">
          Install ARZ Control
        </p>
        <p v-if="canNativeInstall" class="truncate text-xs text-zinc-500">
          Add to your home screen for quick app launch
        </p>
        <p v-else-if="isIosSafari" class="text-xs text-zinc-500">
          Tap <span class="font-medium text-zinc-700">Share</span>, then <span class="font-medium text-zinc-700">Add to Home Screen</span>
        </p>
      </div>
    </div>

    <div class="flex shrink-0 items-center gap-1.5">
      <button
        v-if="canNativeInstall"
        type="button"
        class="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-zinc-800"
        @click="triggerInstall"
      >
        Install
      </button>

      <button
        type="button"
        aria-label="Dismiss install prompt"
        class="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700"
        @click="dismissInstall"
      >
        <AppIcon name="x" :size="15" />
      </button>
    </div>
  </div>
</template>
