<script setup lang="ts">
interface DeviceSummary {
  id: number | string
  device_name: string
}

interface AutomationSummary {
  id: number
  name: string
  active: boolean
  trigger: string
  action: string
}

const api = useApi()

const loading = ref(true)
const error = ref(false)
const devices = ref<DeviceSummary[]>([])
const automations = ref<AutomationSummary[]>([])

const activeAutomationsCount = computed(() =>
  automations.value.filter(a => a.active).length
)

const fetchOverview = async () => {
  loading.value = true
  error.value = false

  const [devRes, autoRes] = await Promise.allSettled([
    api<{ data?: DeviceSummary[] }>('secret-keys'),
    api<{ data?: any[] }>('automation'),
  ])

  if (devRes.status === 'fulfilled') {
    devices.value = devRes.value?.data || []
  }

  if (autoRes.status === 'fulfilled') {
    automations.value = (autoRes.value?.data || []).map((item: any) => {
      const condition = item.conditions?.[0]
      const action = item.actions?.[0]

      return {
        id: item.id,
        name: item.name,
        active: Boolean(item.is_active),
        trigger:
          condition?.type === 'sensor'
            ? `${condition.sensor_tag} ${condition.operator} ${condition.value}`
            : `At ${condition?.time || '--:--'}`,
        action: `${action?.target_pin || '-'} -> ${action?.value ? 'ON' : 'OFF'}`,
      }
    })
  }

  if (devRes.status === 'rejected' && autoRes.status === 'rejected') {
    error.value = true
  }

  loading.value = false
}

onMounted(() => {
  fetchOverview()
})
</script>

<template>
  <div class="space-y-6">
    <!-- Page Header -->
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 class="text-lg font-semibold tracking-tight text-zinc-900">
          System Overview
        </h2>
        <p class="mt-0.5 text-sm text-zinc-500">
          Registered hardware devices and active automation rules
        </p>
      </div>

      <button
        type="button"
        :disabled="loading"
        class="inline-flex items-center gap-2 self-start rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50 hover:text-zinc-900 disabled:opacity-50"
        @click="fetchOverview"
      >
        <AppIcon name="refresh" :size="15" :class="{ 'animate-spin': loading }" />
        <span>Refresh</span>
      </button>
    </div>

    <!-- Error State -->
    <div
      v-if="error && !loading"
      class="flex flex-col items-center justify-center rounded-2xl border border-zinc-200 bg-white px-6 py-12 text-center"
    >
      <div class="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-red-50 text-red-600">
        <AppIcon name="alert-triangle" :size="18" />
      </div>
      <p class="text-sm font-medium text-zinc-900">
        Unable to load system overview
      </p>
      <p class="mt-1 text-xs text-zinc-500">
        Check your connection and try refreshing.
      </p>
      <button
        type="button"
        class="mt-4 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800"
        @click="fetchOverview"
      >
        Try again
      </button>
    </div>

    <template v-else>
      <!-- Summary Metrics -->
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div class="rounded-2xl border border-zinc-200/90 bg-white p-5">
          <p class="text-xs font-medium uppercase tracking-wider text-zinc-500">
            Total Devices
          </p>
          <div v-if="loading" class="skeleton-shimmer mt-3 h-8 w-14" />
          <p v-else class="font-mono-num mt-2 text-2xl font-semibold text-zinc-900">
            {{ devices.length }}
          </p>
        </div>

        <div class="rounded-2xl border border-zinc-200/90 bg-white p-5">
          <p class="text-xs font-medium uppercase tracking-wider text-zinc-500">
            Active Automations
          </p>
          <div v-if="loading" class="skeleton-shimmer mt-3 h-8 w-14" />
          <div v-else class="mt-2 flex items-baseline gap-2">
            <p class="font-mono-num text-2xl font-semibold text-emerald-600">
              {{ activeAutomationsCount }}
            </p>
            <span class="text-xs text-zinc-400">enabled</span>
          </div>
        </div>

        <div class="rounded-2xl border border-zinc-200/90 bg-white p-5">
          <p class="text-xs font-medium uppercase tracking-wider text-zinc-500">
            Total Rules
          </p>
          <div v-if="loading" class="skeleton-shimmer mt-3 h-8 w-14" />
          <p v-else class="font-mono-num mt-2 text-2xl font-semibold text-zinc-900">
            {{ automations.length }}
          </p>
        </div>
      </div>

      <!-- Two-column Overview Lists -->
      <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <!-- Devices Card -->
        <section class="rounded-2xl border border-zinc-200/90 bg-white">
          <div class="flex items-center justify-between border-b border-zinc-100 px-5 py-4">
            <h3 class="text-sm font-semibold text-zinc-900">
              Your Devices
            </h3>
            <NuxtLink
              to="/device"
              class="text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-900"
            >
              View all
            </NuxtLink>
          </div>

          <div v-if="loading" class="divide-y divide-zinc-100 px-5">
            <div v-for="i in 3" :key="i" class="flex items-center justify-between py-3.5">
              <div class="space-y-1.5">
                <div class="skeleton-shimmer h-4 w-36" />
                <div class="skeleton-shimmer h-3 w-16" />
              </div>
              <div class="skeleton-shimmer h-4 w-4" />
            </div>
          </div>

          <div v-else-if="devices.length === 0" class="px-5 py-10 text-center text-sm text-zinc-500">
            No devices registered yet.
          </div>

          <div v-else class="divide-y divide-zinc-100">
            <NuxtLink
              v-for="device in devices.slice(0, 5)"
              :key="device.id"
              :to="{
                path: `/device/${device.id}`,
                query: { device_name: device.device_name },
              }"
              class="group flex items-center justify-between px-5 py-3.5 transition-colors hover:bg-zinc-50"
            >
              <div class="flex items-center gap-3 min-w-0">
                <div class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-600">
                  <AppIcon name="cpu" :size="15" />
                </div>
                <div class="min-w-0">
                  <p class="truncate text-sm font-medium text-zinc-900">
                    {{ device.device_name }}
                  </p>
                  <p class="font-mono-num text-xs text-zinc-400">
                    ID #{{ device.id }}
                  </p>
                </div>
              </div>
              <AppIcon
                name="chevron-right"
                :size="16"
                class="text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-700"
              />
            </NuxtLink>
          </div>
        </section>

        <!-- Automation Rules Card -->
        <section class="rounded-2xl border border-zinc-200/90 bg-white">
          <div class="flex items-center justify-between border-b border-zinc-100 px-5 py-4">
            <h3 class="text-sm font-semibold text-zinc-900">
              Automation Rules
            </h3>
            <NuxtLink
              to="/automation"
              class="text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-900"
            >
              Manage
            </NuxtLink>
          </div>

          <div v-if="loading" class="divide-y divide-zinc-100 px-5">
            <div v-for="i in 3" :key="i" class="flex items-center justify-between py-3.5">
              <div class="space-y-1.5">
                <div class="skeleton-shimmer h-4 w-40" />
                <div class="skeleton-shimmer h-3 w-48" />
              </div>
              <div class="skeleton-shimmer h-5 w-14 rounded-full" />
            </div>
          </div>

          <div v-else-if="automations.length === 0" class="px-5 py-10 text-center">
            <p class="text-sm text-zinc-500">
              No automation rules configured.
            </p>
            <NuxtLink
              to="/automation"
              class="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-zinc-900 hover:underline"
            >
              <span>Create a rule</span>
              <AppIcon name="chevron-right" :size="14" />
            </NuxtLink>
          </div>

          <div v-else class="divide-y divide-zinc-100">
            <div
              v-for="rule in automations.slice(0, 5)"
              :key="rule.id"
              class="flex items-center justify-between gap-3 px-5 py-3.5"
            >
              <div class="min-w-0">
                <p class="truncate text-sm font-medium text-zinc-900">
                  {{ rule.name }}
                </p>
                <p class="font-mono-num mt-0.5 truncate text-xs text-zinc-500">
                  {{ rule.trigger }} · {{ rule.action }}
                </p>
              </div>
              <span
                class="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium"
                :class="
                  rule.active
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-zinc-100 text-zinc-500'
                "
              >
                <span
                  class="h-1.5 w-1.5 rounded-full"
                  :class="rule.active ? 'bg-emerald-500' : 'bg-zinc-400'"
                />
                {{ rule.active ? 'Active' : 'Paused' }}
              </span>
            </div>
          </div>
        </section>
      </div>
    </template>
  </div>
</template>
