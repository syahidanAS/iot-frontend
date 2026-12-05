<script setup lang="ts">
const route = useRoute()
const token = useCookie<string | null>('token')
const user = useAuthUser()
const api = useApi()

const {
  isOnline,
  canNativeInstall,
  isStandalone,
  initPwaListeners,
  triggerInstall,
} = usePwaInstall()

const drawerOpen = ref(false)

const navItems = [
  { label: 'Overview', to: '/', icon: 'home' as const, exact: true },
  { label: 'Devices', to: '/device', icon: 'cpu' as const, exact: false },
  { label: 'Automation', to: '/automation', icon: 'sliders' as const, exact: false },
]

const isNavActive = (item: (typeof navItems)[number]) => {
  if (item.exact) {
    return route.path === item.to
  }
  return route.path === item.to || route.path.startsWith(`${item.to}/`)
}

const pageTitle = computed(() => {
  if (route.path === '/') return 'Overview'
  if (route.path === '/device') return 'Devices'
  if (route.path.startsWith('/device/')) return 'Device Control'
  if (route.path.startsWith('/automation')) return 'Automation'
  return 'ARZ Control'
})

const userInitials = computed(() => {
  const name = user.value?.name?.trim()
  if (!name) return 'U'
  const parts = name.split(/\s+/).slice(0, 2)
  return parts.map(p => p.charAt(0).toUpperCase()).join('') || 'U'
})

const fetchUser = async () => {
  if (user.value || !token.value) return
  try {
    const res: any = await api('/profile', { method: 'GET' })
    user.value = res?.user ?? null
  } catch {
    // 401 is handled centrally by useApi()
  }
}

const logout = async () => {
  drawerOpen.value = false
  token.value = null
  user.value = null
  if (import.meta.client) {
    localStorage.removeItem('token')
  }
  await navigateTo('/login')
}

watch(
  () => route.fullPath,
  () => {
    drawerOpen.value = false
  }
)

onMounted(() => {
  initPwaListeners()
  fetchUser()
})
</script>

<template>
  <div class="min-h-screen bg-[#F6F7F8] text-zinc-900">
    <!-- Desktop Sidebar -->
    <aside class="hidden md:fixed md:inset-y-0 md:left-0 md:z-30 md:flex md:w-60 md:flex-col border-r border-zinc-200/80 bg-white">
      <div class="flex h-14 items-center gap-2.5 border-b border-zinc-100 px-5">
        <div class="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-900 text-white">
          <AppIcon name="cpu" :size="15" />
        </div>
        <span class="text-sm font-semibold tracking-tight text-zinc-900">
          ARZ Control
        </span>
      </div>

      <nav aria-label="Primary navigation" class="flex-1 space-y-1 px-3 py-4">
        <NuxtLink
          v-for="item in navItems"
          :key="item.to"
          :to="item.to"
          class="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors"
          :class="
            isNavActive(item)
              ? 'bg-zinc-100 text-zinc-900'
              : 'text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900'
          "
        >
          <AppIcon
            :name="item.icon"
            :size="17"
            :class="isNavActive(item) ? 'text-zinc-900' : 'text-zinc-400'"
          />
          <span>{{ item.label }}</span>
        </NuxtLink>
      </nav>

      <div class="border-t border-zinc-100 p-3">
        <div class="flex items-center gap-2.5 rounded-lg px-2.5 py-2">
          <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-xs font-semibold text-zinc-700">
            {{ userInitials }}
          </div>
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium text-zinc-900">
              {{ user?.name || 'Account' }}
            </p>
            <p v-if="user?.email" class="truncate text-xs text-zinc-500">
              {{ user.email }}
            </p>
          </div>
        </div>

        <button
          type="button"
          class="mt-1 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-zinc-600 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900"
          @click="logout"
        >
          <AppIcon name="logout" :size="16" />
          <span>Sign out</span>
        </button>
      </div>
    </aside>

    <!-- Mobile Account Sheet Backdrop -->
    <div
      v-if="drawerOpen"
      class="fixed inset-0 z-40 bg-zinc-950/35 backdrop-blur-[1px] md:hidden"
      aria-hidden="true"
      @click="drawerOpen = false"
    />

    <!-- Mobile Account Slide-over Sheet -->
    <aside
      class="pt-safe pb-safe fixed inset-y-0 right-0 z-50 flex w-72 flex-col border-l border-zinc-200 bg-white shadow-xl transition-transform duration-200 ease-out md:hidden"
      :class="drawerOpen ? 'translate-x-0' : 'translate-x-full'"
    >
      <div class="flex h-14 items-center justify-between border-b border-zinc-100 px-4">
        <div class="flex items-center gap-2.5">
          <div class="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-900 text-white">
            <AppIcon name="cpu" :size="15" />
          </div>
          <span class="text-sm font-semibold tracking-tight text-zinc-900">
            ARZ Control
          </span>
        </div>

        <button
          type="button"
          aria-label="Close account panel"
          class="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800"
          @click="drawerOpen = false"
        >
          <AppIcon name="x" :size="18" />
        </button>
      </div>

      <div class="flex-1 space-y-4 px-4 py-5">
        <div class="flex items-center gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50 p-3">
          <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-sm font-semibold text-zinc-700 border border-zinc-200">
            {{ userInitials }}
          </div>
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-semibold text-zinc-900">
              {{ user?.name || 'Account' }}
            </p>
            <p v-if="user?.email" class="truncate text-xs text-zinc-500">
              {{ user.email }}
            </p>
          </div>
        </div>

        <button
          v-if="canNativeInstall && !isStandalone"
          type="button"
          class="flex w-full items-center gap-2.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm font-medium text-zinc-800 transition-colors hover:bg-zinc-50"
          @click="triggerInstall"
        >
          <AppIcon name="download" :size="16" class="text-zinc-600" />
          <span>Install app</span>
        </button>
      </div>

      <div class="border-t border-zinc-100 p-4">
        <button
          type="button"
          class="flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700 transition-colors hover:bg-red-100/70"
          @click="logout"
        >
          <AppIcon name="logout" :size="16" />
          <span>Sign out</span>
        </button>
      </div>
    </aside>

    <!-- Main Column -->
    <div class="flex min-h-screen flex-col md:pl-60">
      <header class="pt-safe sticky top-0 z-20 border-b border-zinc-200/80 bg-white/85 backdrop-blur-md">
        <div class="flex h-14 items-center justify-between px-4 sm:px-6">
          <div class="flex items-center gap-2.5">
            <div class="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-900 text-white md:hidden">
              <AppIcon name="cpu" :size="14" />
            </div>
            <h1 class="text-sm font-semibold tracking-tight text-zinc-900 sm:text-base">
              {{ pageTitle }}
            </h1>
          </div>

          <div class="flex items-center gap-2.5">
            <div class="hidden items-center gap-2 rounded-full border border-zinc-200/80 bg-zinc-50 px-3 py-1 md:flex">
              <span class="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              <span class="text-xs font-medium text-zinc-600">
                {{ user?.name || 'Signed in' }}
              </span>
            </div>

            <button
              type="button"
              aria-label="Open account menu"
              class="flex h-9 w-9 items-center justify-center rounded-full border border-zinc-200 bg-white text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 md:hidden"
              @click="drawerOpen = true"
            >
              {{ userInitials }}
            </button>
          </div>
        </div>

        <!-- Offline Indicator Banner -->
        <div
          v-if="!isOnline"
          role="status"
          class="flex items-center justify-center gap-2 border-t border-amber-200 bg-amber-50 px-4 py-1.5 text-xs font-medium text-amber-800"
        >
          <AppIcon name="wifi-off" :size="13" />
          <span>You are offline. Live telemetry and controls require an active connection.</span>
        </div>
      </header>

      <main class="mx-auto w-full max-w-5xl flex-1 px-4 pt-5 pb-24 sm:px-6 lg:px-8 md:py-6">
        <PwaInstallBanner class="mb-5" />
        <slot />
      </main>
    </div>

    <!-- Mobile Bottom Tab Bar -->
    <nav
      aria-label="Mobile navigation"
      class="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-zinc-200/90 bg-white/95 backdrop-blur-md md:hidden"
    >
      <div class="grid grid-cols-3">
        <NuxtLink
          v-for="item in navItems"
          :key="item.to"
          :to="item.to"
          class="flex min-h-[56px] flex-col items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium transition-colors"
          :class="isNavActive(item) ? 'text-zinc-900' : 'text-zinc-400 hover:text-zinc-700'"
        >
          <div
            class="flex h-7 w-12 items-center justify-center rounded-full transition-colors"
            :class="isNavActive(item) ? 'bg-zinc-100 text-zinc-900' : 'text-zinc-400'"
          >
            <AppIcon :name="item.icon" :size="18" />
          </div>
          <span>{{ item.label }}</span>
        </NuxtLink>
      </div>
    </nav>
  </div>
</template>
