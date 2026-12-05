<script setup lang="ts">
interface DeviceItem {
  id: number | string
  device_name: string
}

const api = useApi()
const { fetchDeviceCatalog } = useDeviceCatalog()

const devices = ref<DeviceItem[]>([])
const loading = ref(true)
const error = ref(false)
const searchQuery = ref('')

const filteredDevices = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return devices.value
  return devices.value.filter(
    d =>
      d.device_name?.toLowerCase().includes(q) ||
      String(d.id).toLowerCase().includes(q)
  )
})

const fetchDevices = async () => {
  loading.value = true
  error.value = false

  try {
    const res: any = await api('secret-keys')
    devices.value = res?.data || []
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  fetchDevices()
  void fetchDeviceCatalog().catch(() => {})
})
</script>

<template>
  <div class="space-y-6">
    <!-- Header & Search -->
    <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <div class="flex items-center gap-2.5">
          <h2 class="text-lg font-semibold tracking-tight text-zinc-900">
            Devices
          </h2>
          <span
            v-if="!loading && !error"
            class="font-mono-num rounded-full border border-zinc-200 bg-white px-2 py-0.5 text-xs font-medium text-zinc-600"
          >
            {{ devices.length }}
          </span>
        </div>
        <p class="mt-0.5 text-sm text-zinc-500">
          Select a hardware node to inspect telemetry and toggle relays
        </p>
      </div>

      <div class="flex items-center gap-2.5">
        <div class="relative flex-1 sm:w-56 sm:flex-initial">
          <AppIcon
            name="search"
            :size="15"
            class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400"
          />
          <input
            v-model="searchQuery"
            type="search"
            placeholder="Search devices..."
            aria-label="Search devices"
            class="w-full rounded-xl border border-zinc-200 bg-white py-2 pl-9 pr-3 text-base text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 sm:text-sm"
          />
        </div>

        <button
          type="button"
          :disabled="loading"
          aria-label="Refresh devices"
          class="inline-flex h-[38px] items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50 hover:text-zinc-900 disabled:opacity-50"
          @click="fetchDevices"
        >
          <AppIcon name="refresh" :size="15" :class="{ 'animate-spin': loading }" />
          <span class="hidden sm:inline">Refresh</span>
        </button>
      </div>
    </div>

    <!-- Loading Skeleton Grid -->
    <div v-if="loading" class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <div
        v-for="i in 6"
        :key="i"
        class="rounded-2xl border border-zinc-200/90 bg-white p-5"
      >
        <div class="flex items-start justify-between">
          <div class="skeleton-shimmer h-9 w-9 rounded-xl" />
          <div class="skeleton-shimmer h-4 w-4" />
        </div>
        <div class="skeleton-shimmer mt-4 h-4 w-36" />
        <div class="skeleton-shimmer mt-2 h-3 w-20" />
      </div>
    </div>

    <!-- Error State -->
    <div
      v-else-if="error"
      class="flex flex-col items-center justify-center rounded-2xl border border-zinc-200 bg-white px-6 py-14 text-center"
    >
      <div class="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-red-50 text-red-600">
        <AppIcon name="alert-triangle" :size="18" />
      </div>
      <p class="text-sm font-medium text-zinc-900">
        Failed to load devices
      </p>
      <p class="mt-1 text-xs text-zinc-500">
        Unable to reach the device registry.
      </p>
      <button
        type="button"
        class="mt-4 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800"
        @click="fetchDevices"
      >
        Retry
      </button>
    </div>

    <!-- Empty State -->
    <div
      v-else-if="devices.length === 0"
      class="flex flex-col items-center justify-center rounded-2xl border border-zinc-200 bg-white px-6 py-14 text-center"
    >
      <div class="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-zinc-100 text-zinc-500">
        <AppIcon name="cpu" :size="18" />
      </div>
      <p class="text-sm font-medium text-zinc-900">
        No devices registered
      </p>
      <p class="mt-1 text-xs text-zinc-500">
        Registered IoT hardware will appear here once provisioned.
      </p>
    </div>

    <!-- No Search Match -->
    <div
      v-else-if="filteredDevices.length === 0"
      class="flex flex-col items-center justify-center rounded-2xl border border-zinc-200 bg-white px-6 py-12 text-center"
    >
      <p class="text-sm font-medium text-zinc-900">
        No devices match "{{ searchQuery }}"
      </p>
      <button
        type="button"
        class="mt-3 text-xs font-medium text-zinc-600 underline hover:text-zinc-900"
        @click="searchQuery = ''"
      >
        Clear search
      </button>
    </div>

    <!-- Device Grid -->
    <div v-else class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <NuxtLink
        v-for="device in filteredDevices"
        :key="device.id"
        :to="{
          path: `/device/${device.id}`,
          query: { device_name: device.device_name },
        }"
        class="group flex flex-col justify-between rounded-2xl border border-zinc-200/90 bg-white p-5 transition-all duration-150 hover:border-zinc-300 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900"
      >
        <div>
          <div class="flex items-start justify-between gap-3">
            <div class="flex h-10 w-10 items-center justify-center rounded-xl border border-zinc-200/80 bg-zinc-50 text-zinc-700 transition-colors group-hover:border-zinc-300 group-hover:bg-zinc-100">
              <AppIcon name="cpu" :size="18" />
            </div>
            <AppIcon
              name="chevron-right"
              :size="17"
              class="text-zinc-300 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-600"
            />
          </div>

          <h3 class="mt-4 truncate text-base font-semibold tracking-tight text-zinc-900">
            {{ device.device_name }}
          </h3>
          <p class="font-mono-num mt-0.5 text-xs text-zinc-500">
            ID #{{ device.id }}
          </p>
        </div>

        <div class="mt-5 flex items-center justify-between border-t border-zinc-100 pt-3 text-xs font-medium text-zinc-500 group-hover:text-zinc-900">
          <span>Open controller</span>
          <span class="font-mono-num text-[11px] text-zinc-400">MQTT</span>
        </div>
      </NuxtLink>
    </div>
  </div>
</template>
