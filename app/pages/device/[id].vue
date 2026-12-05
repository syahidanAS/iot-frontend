<script setup lang="ts">
import mqtt from 'mqtt'
import { toast } from 'vue-sonner'
import type { IconName } from '~/components/AppIcon.vue'

type MqttStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline'

const route = useRoute()
const config = useRuntimeConfig()
const api = useApi()
const { fetchDeviceCatalog, getCachedDevice } = useDeviceCatalog()

const deviceId = computed(() => String(route.params.id))

// =====================
// AUDIO
// =====================
const sound = useSoundEffects()
const soundEnabled = ref(true)
const dangerMuted = ref(false)

// =====================
// STATE
// =====================
const loading = ref(true)
const fetchError = ref(false)
const pins = ref<any[]>([])
const device = ref<any>(null)
const sensors = reactive<Record<string, number>>({})
const pendingPins = reactive<Record<string, boolean>>({})
const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>()

const mqttStatus = ref<MqttStatus>('connecting')
const lastUpdated = ref<string | null>(null)
const dangerTemperature = ref(false)
const dangerValue = ref<number | null>(null)

let client: mqtt.MqttClient | null = null
let unlockListener: (() => void) | null = null
let hydrationTimer: ReturnType<typeof setTimeout> | null = null

const deviceName = computed(() => {
  if (device.value?.device_name) return device.value.device_name
  const queryName = route.query.device_name
  if (typeof queryName === 'string' && queryName.trim()) return queryName
  return `Device #${deviceId.value}`
})

const relayPins = computed(() =>
  pins.value.filter(pin => pin.data_streams?.tag === 'relay')
)

const sensorPins = computed(() =>
  pins.value.filter(pin => pin.data_streams?.tag !== 'relay')
)

const mqttBadge = computed(() => {
  switch (mqttStatus.value) {
    case 'connected':
      return {
        label: 'Live',
        dotClass: 'bg-emerald-500',
        pillClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
        icon: 'wifi' as IconName,
      }
    case 'reconnecting':
      return {
        label: 'Reconnecting',
        dotClass: 'bg-amber-500 animate-pulse',
        pillClass: 'border-amber-200 bg-amber-50 text-amber-700',
        icon: 'wifi' as IconName,
      }
    case 'offline':
      return {
        label: 'Offline',
        dotClass: 'bg-red-500',
        pillClass: 'border-red-200 bg-red-50 text-red-700',
        icon: 'wifi-off' as IconName,
      }
    default:
      return {
        label: 'Connecting',
        dotClass: 'bg-amber-500 animate-pulse',
        pillClass: 'border-zinc-200 bg-white text-zinc-600',
        icon: 'wifi' as IconName,
      }
  }
})

// =====================
// HELPERS
// =====================
const getUnit = (tag?: string) => {
  switch (tag) {
    case 'temperature':
    case 'temprature':
      return '°C'
    case 'humidity':
      return '%'
    case 'pressure':
      return 'hPa'
    default:
      return ''
  }
}

const getSensorIcon = (tag?: string): IconName => {
  switch (tag) {
    case 'temperature':
    case 'temprature':
      return 'thermometer'
    case 'humidity':
      return 'droplets'
    case 'pressure':
      return 'gauge'
    default:
      return 'activity'
  }
}

const isTemperatureTag = (tag?: string) =>
  tag === 'temperature' || tag === 'temprature'

const formatSensorValue = (pinName: string) => {
  const val = sensors[pinName]
  if (val === undefined || Number.isNaN(val)) return '—'
  return Number.isInteger(val) ? String(val) : val.toFixed(1)
}

const isSensorCritical = (pin: any) => {
  if (!isTemperatureTag(pin.data_streams?.tag)) return false
  const val = sensors[pin.pin_name]
  return val !== undefined && val >= 100
}

// =====================
// NOTIFICATIONS & AUDIO
// =====================
const requestNotificationPermission = async () => {
  if (!import.meta.client || !('Notification' in window)) return
  if (Notification.permission === 'default') {
    try {
      await Notification.requestPermission()
    } catch {
      // Ignore browser permission denial
    }
  }
}

const playRelaySound = (type: 'on' | 'off') => {
  if (!soundEnabled.value) return
  if (type === 'on') {
    sound.playPowerOn()
  } else {
    sound.playPowerOff()
  }
}

const playDangerSound = () => {
  if (!soundEnabled.value || dangerMuted.value) return
  sound.startDangerAlarm()
}

const stopDangerSound = () => {
  sound.stopDangerAlarm()
}

const toggleSoundEnabled = async () => {
  await sound.unlock()
  soundEnabled.value = !soundEnabled.value
  if (!soundEnabled.value) {
    stopDangerSound()
  } else if (dangerTemperature.value && !dangerMuted.value) {
    playDangerSound()
  } else {
    sound.playPowerOn()
  }
}

const muteDangerAlarm = () => {
  dangerMuted.value = true
  stopDangerSound()
}

// =====================
// DATA FETCHING
// =====================
const applyPinsMetadata = (nextPins: any[]) => {
  const existingStates = new Map<string, string | undefined>()
  for (const existing of pins.value) {
    existingStates.set(existing.pin_name, existing.state)
  }

  pins.value = nextPins.map((pin) => {
    const preservedState = existingStates.get(pin.pin_name)
    const rawState = pin.state !== undefined && pin.state !== null ? String(pin.state) : undefined
    return {
      ...pin,
      state: preservedState !== undefined ? preservedState : rawState,
    }
  })
}

const loadControllerData = async () => {
  fetchError.value = false

  // 1. Instant warm-cache render if navigated from /device
  const cached = getCachedDevice(deviceId.value)
  if (cached) {
    device.value = cached
    applyPinsMetadata(cached.virtual_pin || [])
    loading.value = false

    // Silently refresh metadata in background without wiping live MQTT states
    void fetchDeviceCatalog(true)
      .then(() => {
        const refreshed = getCachedDevice(deviceId.value)
        if (refreshed) {
          device.value = refreshed
          applyPinsMetadata(refreshed.virtual_pin || [])
        }
      })
      .catch(() => {})
    return
  }

  loading.value = true

  try {
    // 2. Fast catalog endpoint (~125ms) instead of slow get-device-state (~15s)
    await fetchDeviceCatalog(true)
    const found = getCachedDevice(deviceId.value)
    if (found) {
      device.value = found
      applyPinsMetadata(found.virtual_pin || [])
      loading.value = false
      return
    }
  } catch {
    // Fall through to legacy endpoints
  }

  // 3. Fallback if device was absent from automation/device-infos
  try {
    const [deviceRes, pinsRes] = await Promise.all([
      api<{ data: any }>(`secret-keys/find/${deviceId.value}`),
      api<{ data?: { virtual_pin?: any[] } }>('get-device-state', {
        params: { device_id: deviceId.value },
      }),
    ])

    device.value = deviceRes?.data ?? null
    applyPinsMetadata(pinsRes?.data?.virtual_pin || [])
  } catch {
    fetchError.value = true
  } finally {
    loading.value = false
  }
}

// =====================
// MQTT ACTIONS
// =====================
const clearPendingPin = (pinName: string) => {
  pendingPins[pinName] = false
  const timer = pendingTimers.get(pinName)
  if (timer) {
    clearTimeout(timer)
    pendingTimers.delete(pinName)
  }
}

const publishRelay = (pin: any, value: string) => {
  if (!client || !device.value) return

  const topic = `device/${device.value.device_name}/${pin.pin_name}`
  client.publish(topic, value, {
    qos: 1,
    retain: true,
  })
}

const togglePin = async (pin: any) => {
  await sound.unlock()
  void requestNotificationPermission()

  if (!client || mqttStatus.value !== 'connected') {
    toast.error('Device connection is offline')
    return
  }

  if (pendingPins[pin.pin_name]) return

  const newValue = pin.state == '1' ? '0' : '1'
  pendingPins[pin.pin_name] = true

  const existingTimer = pendingTimers.get(pin.pin_name)
  if (existingTimer) clearTimeout(existingTimer)

  pendingTimers.set(
    pin.pin_name,
    setTimeout(() => {
      pendingPins[pin.pin_name] = false
      pendingTimers.delete(pin.pin_name)
    }, 4000)
  )

  publishRelay(pin, newValue)
}

const initMqtt = () => {
  if (!device.value) return

  if (client) {
    client.end(true)
    client = null
  }

  mqttStatus.value = 'connecting'
  const baseTopic = `device/${device.value.device_name}`

  client = mqtt.connect(config.public.mqttHost as string, {
    username: device.value.device_name,
    password: device.value.key,
    reconnectPeriod: 2000,
    clean: true,
  })

  client.on('connect', () => {
    mqttStatus.value = 'connected'
    const wildcardTopic = `${baseTopic}/#`
    client?.subscribe(wildcardTopic, { qos: 1 }, (err) => {
      if (err) {
        toast.error('Failed to subscribe to device telemetry')
      }
    })

    // Default any relay pin without a retained broker message after 1.5s
    if (hydrationTimer) clearTimeout(hydrationTimer)
    hydrationTimer = setTimeout(() => {
      for (const p of pins.value) {
        if (p.data_streams?.tag === 'relay' && p.state === undefined) {
          p.state = '0'
        }
      }
      hydrationTimer = null
    }, 1500)
  })

  client.on('reconnect', () => {
    mqttStatus.value = 'reconnecting'
  })

  client.on('offline', () => {
    mqttStatus.value = 'offline'
  })

  client.on('close', () => {
    if (mqttStatus.value !== 'reconnecting') {
      mqttStatus.value = 'offline'
    }
  })

  client.on('error', () => {
    mqttStatus.value = 'offline'
  })

  client.on('message', (topic: string, message: Uint8Array) => {
    const value = message.toString()
    const pinName = topic.split('/').pop()
    if (!pinName) return

    const foundPin = pins.value.find(p => p.pin_name === pinName)
    if (!foundPin) return

    if (foundPin.data_streams?.tag === 'relay') {
      const hadKnownState =
        foundPin.state !== undefined &&
        foundPin.state !== null &&
        foundPin.state !== ''
      const oldState = String(foundPin.state ?? '')
      foundPin.state = value
      clearPendingPin(pinName)

      if (hadKnownState && oldState !== value) {
        const isOn = value === '1'
        toast.success(`${foundPin.data_streams?.name || pinName} turned ${isOn ? 'ON' : 'OFF'}`, {
          duration: 2000,
        })
        playRelaySound(isOn ? 'on' : 'off')
      }
    } else {
      const numericValue = Number(value)
      if (Number.isNaN(numericValue)) return

      sensors[pinName] = numericValue
      lastUpdated.value = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })

      if (isTemperatureTag(foundPin.data_streams?.tag)) {
        if (numericValue >= 100) {
          dangerValue.value = numericValue
          if (!dangerTemperature.value) {
            dangerTemperature.value = true
            dangerMuted.value = false

            toast.error(`High temperature alert: ${numericValue}°C`, {
              duration: 5000,
            })

            playDangerSound()

            if (import.meta.client && 'Notification' in window && Notification.permission === 'granted') {
              new Notification('High Temperature Alert', {
                body: `${deviceName.value} reached ${numericValue}°C`,
              })
            }
          }
        } else {
          dangerTemperature.value = false
          dangerValue.value = null
          dangerMuted.value = false
          stopDangerSound()
        }
      }
    }
  })
}

const retryInit = async () => {
  await loadControllerData()
  if (device.value) {
    initMqtt()
  }
}

// =====================
// LIFECYCLE
// =====================
onMounted(async () => {
  unlockListener = async () => {
    await sound.unlock()
    if (unlockListener) {
      window.removeEventListener('pointerdown', unlockListener)
      unlockListener = null
    }
  }
  window.addEventListener('pointerdown', unlockListener)

  await loadControllerData()
  if (device.value) {
    initMqtt()
  }
})

onBeforeUnmount(() => {
  sound.dispose()

  if (hydrationTimer) {
    clearTimeout(hydrationTimer)
    hydrationTimer = null
  }

  if (unlockListener) {
    window.removeEventListener('pointerdown', unlockListener)
    unlockListener = null
  }

  for (const timer of pendingTimers.values()) {
    clearTimeout(timer)
  }
  pendingTimers.clear()

  if (client) {
    client.end(true)
    client = null
  }
})
</script>

<template>
  <div class="space-y-6">
    <!-- Top Control Bar -->
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div class="min-w-0">
        <NuxtLink
          to="/device"
          class="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-900"
        >
          <AppIcon name="arrow-left" :size="14" />
          <span>Devices</span>
        </NuxtLink>

        <div class="mt-1.5 flex flex-wrap items-center gap-2.5">
          <h2 class="truncate text-xl font-semibold tracking-tight text-zinc-900">
            {{ deviceName }}
          </h2>
          <span class="font-mono-num rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-xs text-zinc-500">
            #{{ deviceId }}
          </span>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <!-- MQTT Connection Status Pill -->
        <div
          class="inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium"
          :class="mqttBadge.pillClass"
        >
          <span class="h-1.5 w-1.5 rounded-full" :class="mqttBadge.dotClass" />
          <AppIcon :name="mqttBadge.icon" :size="13" />
          <span>{{ mqttBadge.label }}</span>
        </div>

        <!-- Audio Feedback Toggle -->
        <button
          type="button"
          :aria-label="soundEnabled ? 'Mute sound feedback' : 'Unmute sound feedback'"
          class="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 hover:text-zinc-900"
          @click="toggleSoundEnabled"
        >
          <AppIcon :name="soundEnabled ? 'volume-2' : 'volume-x'" :size="14" />
          <span>{{ soundEnabled ? 'Sound on' : 'Muted' }}</span>
        </button>
      </div>
    </div>

    <!-- Loading Skeleton -->
    <div v-if="loading" class="space-y-6">
      <section class="space-y-3">
        <div class="skeleton-shimmer h-4 w-28" />
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div v-for="i in 3" :key="i" class="rounded-2xl border border-zinc-200/90 bg-white p-5">
            <div class="flex items-center justify-between">
              <div class="skeleton-shimmer h-3.5 w-24" />
              <div class="skeleton-shimmer h-7 w-7 rounded-lg" />
            </div>
            <div class="skeleton-shimmer mt-4 h-8 w-20" />
            <div class="skeleton-shimmer mt-2 h-3 w-12" />
          </div>
        </div>
      </section>

      <section class="space-y-3">
        <div class="skeleton-shimmer h-4 w-28" />
        <div class="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div
            v-for="i in 4"
            :key="'r' + i"
            class="flex items-center justify-between rounded-2xl border border-zinc-200/90 bg-white p-4"
          >
            <div class="space-y-2">
              <div class="skeleton-shimmer h-4 w-32" />
              <div class="skeleton-shimmer h-3 w-14" />
            </div>
            <div class="skeleton-shimmer h-6 w-11 rounded-full" />
          </div>
        </div>
      </section>
    </div>

    <!-- Error State -->
    <div
      v-else-if="fetchError"
      class="flex flex-col items-center justify-center rounded-2xl border border-zinc-200 bg-white px-6 py-14 text-center"
    >
      <div class="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-red-50 text-red-600">
        <AppIcon name="alert-triangle" :size="18" />
      </div>
      <p class="text-sm font-medium text-zinc-900">
        Unable to load device state
      </p>
      <p class="mt-1 text-xs text-zinc-500">
        Verify the device exists and your connection is active.
      </p>
      <button
        type="button"
        class="mt-4 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800"
        @click="retryInit"
      >
        Retry
      </button>
    </div>

    <!-- Controller Content -->
    <template v-else>
      <!-- Temperature Threshold Alert Banner -->
      <div
        v-if="dangerTemperature"
        role="alert"
        class="flex flex-col gap-3 rounded-2xl border border-red-200 border-l-4 border-l-red-600 bg-red-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div class="flex items-start gap-3">
          <div class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-100 text-red-700">
            <AppIcon name="alert-triangle" :size="17" />
          </div>
          <div>
            <p class="text-sm font-semibold text-red-900">
              High temperature threshold exceeded
            </p>
            <p class="mt-0.5 text-xs text-red-700">
              Sensor reading reached
              <span class="font-mono-num font-semibold">{{ dangerValue ?? '100+' }}°C</span>
              (limit 100°C). Check connected hardware immediately.
            </p>
          </div>
        </div>

        <button
          v-if="!dangerMuted && soundEnabled"
          type="button"
          class="inline-flex shrink-0 items-center gap-1.5 self-start rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-100/60 sm:self-center"
          @click="muteDangerAlarm"
        >
          <AppIcon name="volume-x" :size="14" />
          <span>Mute alarm</span>
        </button>
      </div>

      <!-- Live Telemetry Section -->
      <section class="space-y-3">
        <div class="flex items-center justify-between">
          <h3 class="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Live Telemetry
          </h3>
          <span v-if="lastUpdated" class="font-mono-num text-xs text-zinc-400">
            Updated {{ lastUpdated }}
          </span>
        </div>

        <div
          v-if="sensorPins.length === 0"
          class="rounded-2xl border border-dashed border-zinc-200 bg-white px-5 py-8 text-center text-sm text-zinc-500"
        >
          No sensor streams configured for this device.
        </div>

        <div v-else class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="pin in sensorPins"
            :key="pin.pin_name"
            class="rounded-2xl border p-5 transition-colors"
            :class="
              isSensorCritical(pin)
                ? 'border-red-300 bg-red-50/40'
                : 'border-zinc-200/90 bg-white'
            "
          >
            <div class="flex items-center justify-between gap-2">
              <span class="truncate text-xs font-medium text-zinc-500">
                {{ pin.data_streams?.name || pin.pin_name }}
              </span>
              <div
                class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                :class="
                  isSensorCritical(pin)
                    ? 'bg-red-100 text-red-600'
                    : 'bg-zinc-100 text-zinc-600'
                "
              >
                <AppIcon :name="getSensorIcon(pin.data_streams?.tag)" :size="15" />
              </div>
            </div>

            <div class="mt-3 flex items-baseline gap-1">
              <span
                class="font-mono-num text-3xl font-semibold tracking-tight"
                :class="isSensorCritical(pin) ? 'text-red-700' : 'text-zinc-900'"
              >
                {{ formatSensorValue(pin.pin_name) }}
              </span>
              <span
                v-if="getUnit(pin.data_streams?.tag)"
                class="text-sm font-medium"
                :class="isSensorCritical(pin) ? 'text-red-600' : 'text-zinc-400'"
              >
                {{ getUnit(pin.data_streams?.tag) }}
              </span>
            </div>

            <p class="font-mono-num mt-2 text-[11px] text-zinc-400">
              Pin {{ pin.pin_name }}
            </p>
          </div>
        </div>
      </section>

      <!-- Relay Controls Section -->
      <section class="space-y-3">
        <div class="flex items-center justify-between">
          <h3 class="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Relay Controls
          </h3>
          <span class="font-mono-num text-xs text-zinc-400">
            {{ relayPins.filter(p => p.state == '1').length }}/{{ relayPins.length }} active
          </span>
        </div>

        <div
          v-if="relayPins.length === 0"
          class="rounded-2xl border border-dashed border-zinc-200 bg-white px-5 py-8 text-center text-sm text-zinc-500"
        >
          No relay outputs configured for this device.
        </div>

        <div v-else class="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div
            v-for="pin in relayPins"
            :key="pin.pin_name"
            class="flex items-center justify-between gap-4 rounded-2xl border bg-white p-4 transition-colors"
            :class="
              pin.state == '1'
                ? 'border-emerald-200/90'
                : 'border-zinc-200/90'
            "
          >
            <div class="flex min-w-0 items-center gap-3.5">
              <div
                class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors"
                :class="
                  pin.state == '1'
                    ? 'bg-emerald-50 text-emerald-600'
                    : 'bg-zinc-100 text-zinc-400'
                "
              >
                <AppIcon name="power" :size="18" />
              </div>

              <div class="min-w-0">
                <p class="truncate text-sm font-medium text-zinc-900">
                  {{ pin.data_streams?.name || pin.pin_name }}
                </p>
                <p class="font-mono-num mt-0.5 text-xs text-zinc-400">
                  {{ pin.pin_name }}
                </p>
              </div>
            </div>

            <div class="flex shrink-0 items-center gap-3">
              <span
                class="font-mono-num text-xs font-semibold uppercase tracking-wider"
                :class="pin.state == '1' ? 'text-emerald-600' : 'text-zinc-400'"
              >
                {{
                  pendingPins[pin.pin_name] || pin.state === undefined
                    ? '...'
                    : pin.state == '1'
                      ? 'ON'
                      : 'OFF'
                }}
              </span>

              <ToggleSwitch
                :checked="pin.state == '1'"
                :loading="Boolean(pendingPins[pin.pin_name])"
                :label="`Toggle ${pin.data_streams?.name || pin.pin_name}`"
                @toggle="togglePin(pin)"
              />
            </div>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>
