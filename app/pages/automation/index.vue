<script setup lang="ts">
import { toast } from 'vue-sonner'

interface AutomationRule {
  id: number
  name: string
  active: boolean
  triggerType: 'sensor' | 'time'
  trigger: string
  actionPin: string
  actionOn: boolean
}

const api = useApi()

// =====================
// DATA STATE
// =====================
const automations = ref<AutomationRule[]>([])
const devices = ref<any[]>([])

const loadingDevices = ref(false)
const loadingAutomations = ref(true)
const loadError = ref(false)
const toggling = ref<number | null>(null)
const deleting = ref<number | null>(null)
const saving = ref(false)

// =====================
// MODAL STATE
// =====================
const showCreateModal = ref(false)
const deleteTarget = ref<AutomationRule | null>(null)

// =====================
// FORM STATE
// =====================
const selectedDeviceId = ref<number | string>('')
const form = reactive({
  type: 'sensor' as 'sensor' | 'time',
  name: '',
  sensor: 'temperature',
  operator: '>',
  value: '',
  time: '',
  pin: '',
  actionValue: '1',
})

const touched = reactive({
  device: false,
  name: false,
  value: false,
  time: false,
  pin: false,
})
const formSubmitted = ref(false)

const selectedDevice = computed(() =>
  devices.value.find(d => d.id === selectedDeviceId.value)
)

const availablePins = computed(() =>
  selectedDevice.value?.virtual_pin || []
)

// Pure computed validation (no side effects in template)
const fieldErrors = computed(() => ({
  device: selectedDeviceId.value ? '' : 'Select a target device',
  name: form.name.trim() ? '' : 'Rule name is required',
  value:
    form.type === 'sensor' && form.value === ''
      ? 'Threshold value is required'
      : '',
  time:
    form.type === 'time' && !form.time
      ? 'Schedule time is required'
      : '',
  pin: form.pin ? '' : 'Select a target pin',
}))

const isFormValid = computed(() =>
  Object.values(fieldErrors.value).every(msg => msg === '')
)

const showError = (field: keyof typeof fieldErrors.value) =>
  (touched[field] || formSubmitted.value) ? fieldErrors.value[field] : ''

watch(selectedDeviceId, () => {
  form.pin = ''
  touched.pin = false
})

watch(() => form.type, () => {
  form.value = ''
  form.time = ''
  touched.value = false
  touched.time = false
})

const resetForm = () => {
  form.type = 'sensor'
  form.name = ''
  form.sensor = 'temperature'
  form.operator = '>'
  form.value = ''
  form.time = ''
  form.pin = ''
  form.actionValue = '1'
  touched.device = false
  touched.name = false
  touched.value = false
  touched.time = false
  touched.pin = false
  formSubmitted.value = false
  if (devices.value.length > 0 && !selectedDeviceId.value) {
    selectedDeviceId.value = devices.value[0].id
  }
}

const openCreateModal = () => {
  resetForm()
  showCreateModal.value = true
}

// =====================
// API CALLS
// =====================
const fetchDevices = async () => {
  loadingDevices.value = true
  try {
    const res: any = await api('automation/device-infos')
    devices.value = res?.data || []
    if (devices.value.length > 0 && !selectedDeviceId.value) {
      selectedDeviceId.value = devices.value[0].id
    }
  } catch {
    toast.error('Failed to load devices for automation')
  } finally {
    loadingDevices.value = false
  }
}

const fetchAutomations = async () => {
  loadingAutomations.value = true
  loadError.value = false

  try {
    const res: any = await api('automation')
    automations.value = (res?.data || []).map((item: any) => {
      const condition = item.conditions?.[0]
      const action = item.actions?.[0]
      const isSensor = condition?.type === 'sensor'

      return {
        id: item.id,
        name: item.name,
        active: Boolean(item.is_active),
        triggerType: isSensor ? 'sensor' : 'time',
        trigger: isSensor
          ? `${condition.sensor_tag} ${condition.operator} ${condition.value}`
          : `Time = ${condition?.time || '--:--'}`,
        actionPin: String(action?.target_pin || '-'),
        actionOn: Boolean(action?.value),
      }
    })
  } catch {
    loadError.value = true
    toast.error('Failed to load automation rules')
  } finally {
    loadingAutomations.value = false
  }
}

const toggleAutomation = async (item: AutomationRule) => {
  const oldState = item.active
  item.active = !item.active
  toggling.value = item.id

  try {
    await api(`automation/${item.id}/toggle`, {
      method: 'PATCH',
      body: { state: item.active },
    })
    toast.success(`"${item.name}" ${item.active ? 'enabled' : 'paused'}`)
  } catch {
    item.active = oldState
    toast.error('Failed to update automation state')
  } finally {
    toggling.value = null
  }
}

const saveAutomation = async () => {
  formSubmitted.value = true
  if (!isFormValid.value) return

  saving.value = true

  const conditions =
    form.type === 'sensor'
      ? [{
          type: 'sensor',
          sensor_tag: form.sensor,
          operator: form.operator,
          value: form.value,
        }]
      : [{
          type: 'time',
          time: form.time,
        }]

  const payload = {
    device_id: selectedDeviceId.value,
    name: form.name.trim(),
    conditions,
    actions: [{
      target_pin: form.pin,
      value: Number(form.actionValue),
    }],
  }

  try {
    await api('automation', {
      method: 'POST',
      body: payload,
    })

    toast.success('Automation rule created')
    showCreateModal.value = false
    resetForm()
    await fetchAutomations()
  } catch {
    toast.error('Failed to save automation rule')
  } finally {
    saving.value = false
  }
}

const confirmDelete = async () => {
  const target = deleteTarget.value
  if (!target) return

  const backup = [...automations.value]
  automations.value = automations.value.filter(a => a.id !== target.id)
  deleting.value = target.id
  deleteTarget.value = null

  try {
    await api(`automation/${target.id}`, {
      method: 'DELETE',
    })
    toast.success(`Deleted "${target.name}"`)
  } catch {
    automations.value = backup
    toast.error('Failed to delete automation rule')
  } finally {
    deleting.value = null
  }
}

onMounted(() => {
  fetchDevices()
  fetchAutomations()
})
</script>

<template>
  <div class="space-y-6">
    <!-- Header -->
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <div class="flex items-center gap-2.5">
          <h2 class="text-lg font-semibold tracking-tight text-zinc-900">
            Automation
          </h2>
          <span
            v-if="!loadingAutomations && !loadError"
            class="font-mono-num rounded-full border border-zinc-200 bg-white px-2 py-0.5 text-xs font-medium text-zinc-600"
          >
            {{ automations.length }}
          </span>
        </div>
        <p class="mt-0.5 text-sm text-zinc-500">
          Trigger relay actions automatically from sensor thresholds or schedules
        </p>
      </div>

      <button
        type="button"
        class="inline-flex items-center gap-1.5 self-start rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 focus-visible:ring-offset-2"
        @click="openCreateModal"
      >
        <AppIcon name="plus" :size="16" />
        <span>New rule</span>
      </button>
    </div>

    <!-- Loading Skeleton -->
    <div v-if="loadingAutomations" class="space-y-3">
      <div
        v-for="i in 3"
        :key="i"
        class="flex items-center justify-between rounded-2xl border border-zinc-200/90 bg-white p-5"
      >
        <div class="flex items-center gap-3.5">
          <div class="skeleton-shimmer h-10 w-10 rounded-xl" />
          <div class="space-y-2">
            <div class="skeleton-shimmer h-4 w-40" />
            <div class="skeleton-shimmer h-3 w-56" />
          </div>
        </div>
        <div class="flex items-center gap-3">
          <div class="skeleton-shimmer h-6 w-11 rounded-full" />
          <div class="skeleton-shimmer h-8 w-8 rounded-lg" />
        </div>
      </div>
    </div>

    <!-- Error State -->
    <div
      v-else-if="loadError"
      class="flex flex-col items-center justify-center rounded-2xl border border-zinc-200 bg-white px-6 py-14 text-center"
    >
      <div class="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-red-50 text-red-600">
        <AppIcon name="alert-triangle" :size="18" />
      </div>
      <p class="text-sm font-medium text-zinc-900">
        Unable to load automation rules
      </p>
      <button
        type="button"
        class="mt-4 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800"
        @click="fetchAutomations"
      >
        Retry
      </button>
    </div>

    <!-- Empty State -->
    <div
      v-else-if="automations.length === 0"
      class="flex flex-col items-center justify-center rounded-2xl border border-zinc-200 bg-white px-6 py-14 text-center"
    >
      <div class="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-zinc-100 text-zinc-500">
        <AppIcon name="sliders" :size="18" />
      </div>
      <p class="text-sm font-medium text-zinc-900">
        No automation rules yet
      </p>
      <p class="mt-1 max-w-sm text-xs text-zinc-500">
        Create your first rule to control pins automatically when sensor values change or on a daily schedule.
      </p>
      <button
        type="button"
        class="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800"
        @click="openCreateModal"
      >
        <AppIcon name="plus" :size="15" />
        <span>Create rule</span>
      </button>
    </div>

    <!-- Rules List -->
    <div v-else class="space-y-3">
      <div
        v-for="item in automations"
        :key="item.id"
        class="flex flex-col gap-4 rounded-2xl border border-zinc-200/90 bg-white p-5 sm:flex-row sm:items-center sm:justify-between"
      >
        <div class="flex min-w-0 items-start gap-3.5">
          <div
            class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-200/80 bg-zinc-50 text-zinc-600"
          >
            <AppIcon
              :name="item.triggerType === 'sensor' ? 'thermometer' : 'clock'"
              :size="17"
            />
          </div>

          <div class="min-w-0">
            <p class="truncate text-sm font-semibold text-zinc-900">
              {{ item.name }}
            </p>

            <div class="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <span class="font-mono-num inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-zinc-700">
                <span class="font-sans text-[10px] font-semibold uppercase tracking-wider text-zinc-400">IF</span>
                {{ item.trigger }}
              </span>

              <span class="text-zinc-300" aria-hidden="true">/</span>

              <span class="font-mono-num inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-zinc-700">
                <span class="font-sans text-[10px] font-semibold uppercase tracking-wider text-zinc-400">THEN</span>
                {{ item.actionPin }}
                <span
                  class="font-semibold"
                  :class="item.actionOn ? 'text-emerald-600' : 'text-zinc-500'"
                >
                  {{ item.actionOn ? 'ON' : 'OFF' }}
                </span>
              </span>
            </div>
          </div>
        </div>

        <div class="flex items-center justify-between gap-4 border-t border-zinc-100 pt-3 sm:border-t-0 sm:pt-0">
          <div class="flex items-center gap-2.5">
            <span
              class="text-xs font-medium"
              :class="item.active ? 'text-emerald-600' : 'text-zinc-400'"
            >
              {{ item.active ? 'Active' : 'Paused' }}
            </span>

            <ToggleSwitch
              :checked="item.active"
              :loading="toggling === item.id"
              :label="`Toggle rule ${item.name}`"
              @toggle="toggleAutomation(item)"
            />
          </div>

          <button
            type="button"
            :disabled="deleting === item.id"
            :aria-label="`Delete rule ${item.name}`"
            class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 disabled:opacity-50"
            @click="deleteTarget = item"
          >
            <AppIcon name="trash" :size="16" />
          </button>
        </div>
      </div>
    </div>

    <!-- Create Rule Dialog -->
    <BaseDialog
      :open="showCreateModal"
      title="New Automation Rule"
      description="Define a trigger condition and the pin action to execute."
      size="md"
      @close="showCreateModal = false"
    >
      <form id="create-rule-form" class="space-y-4" @submit.prevent="saveAutomation">
        <!-- Rule Name -->
        <div>
          <label for="rule-name" class="mb-1.5 block text-xs font-medium text-zinc-700">
            Rule name
          </label>
          <input
            id="rule-name"
            v-model="form.name"
            type="text"
            placeholder="e.g. Cool server room above 32°C"
            class="block w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-base text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 sm:text-sm"
            @blur="touched.name = true"
          />
          <p v-if="showError('name')" class="mt-1 text-xs text-red-600">
            {{ showError('name') }}
          </p>
        </div>

        <!-- Target Device -->
        <div>
          <label for="rule-device" class="mb-1.5 block text-xs font-medium text-zinc-700">
            Device
          </label>
          <div
            v-if="loadingDevices"
            class="skeleton-shimmer h-9 w-full rounded-xl"
          />
          <select
            v-else
            id="rule-device"
            v-model="selectedDeviceId"
            class="block w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-base text-zinc-900 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 sm:text-sm"
            @blur="touched.device = true"
          >
            <option disabled value="">
              Select a device
            </option>
            <option v-for="d in devices" :key="d.id" :value="d.id">
              {{ d.device_name }}
            </option>
          </select>
          <p v-if="showError('device')" class="mt-1 text-xs text-red-600">
            {{ showError('device') }}
          </p>
        </div>

        <!-- Trigger Type Segmented Control -->
        <div>
          <span class="mb-1.5 block text-xs font-medium text-zinc-700">
            Trigger type
          </span>
          <div class="grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-200 bg-zinc-100/80 p-1">
            <button
              type="button"
              class="inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors"
              :class="
                form.type === 'sensor'
                  ? 'bg-white text-zinc-900 shadow-sm'
                  : 'text-zinc-600 hover:text-zinc-900'
              "
              @click="form.type = 'sensor'"
            >
              <AppIcon name="thermometer" :size="14" />
              <span>Sensor threshold</span>
            </button>

            <button
              type="button"
              class="inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors"
              :class="
                form.type === 'time'
                  ? 'bg-white text-zinc-900 shadow-sm'
                  : 'text-zinc-600 hover:text-zinc-900'
              "
              @click="form.type = 'time'"
            >
              <AppIcon name="clock" :size="14" />
              <span>Schedule time</span>
            </button>
          </div>
        </div>

        <!-- Sensor Condition -->
        <div v-if="form.type === 'sensor'">
          <span class="mb-1.5 block text-xs font-medium text-zinc-700">
            Condition
          </span>
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <select
              v-model="form.sensor"
              aria-label="Sensor metric"
              class="block w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-base text-zinc-900 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 sm:text-sm"
            >
              <option value="temperature">Temperature</option>
              <option value="humidity">Humidity</option>
              <option value="pressure">Pressure</option>
            </select>

            <select
              v-model="form.operator"
              aria-label="Comparison operator"
              class="block w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-base text-zinc-900 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 sm:text-sm"
            >
              <option value=">">Greater than (&gt;)</option>
              <option value="<">Less than (&lt;)</option>
              <option value="=">Equals (=)</option>
            </select>

            <input
              v-model="form.value"
              type="number"
              step="any"
              aria-label="Threshold value"
              placeholder="Value"
              class="font-mono-num block w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-base text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 sm:text-sm"
              @blur="touched.value = true"
            />
          </div>
          <p v-if="showError('value')" class="mt-1 text-xs text-red-600">
            {{ showError('value') }}
          </p>
        </div>

        <!-- Time Condition -->
        <div v-else>
          <label for="rule-time" class="mb-1.5 block text-xs font-medium text-zinc-700">
            Trigger time
          </label>
          <input
            id="rule-time"
            v-model="form.time"
            type="time"
            class="font-mono-num block w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-base text-zinc-900 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 sm:text-sm"
            @blur="touched.time = true"
          />
          <p v-if="showError('time')" class="mt-1 text-xs text-red-600">
            {{ showError('time') }}
          </p>
        </div>

        <!-- Target Pin & Action -->
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label for="rule-pin" class="mb-1.5 block text-xs font-medium text-zinc-700">
              Target pin
            </label>
            <select
              id="rule-pin"
              v-model="form.pin"
              class="block w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-base text-zinc-900 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 sm:text-sm"
              @blur="touched.pin = true"
            >
              <option disabled value="">
                Select pin
              </option>
              <option v-for="pin in availablePins" :key="pin.id" :value="pin.pin_name">
                {{ pin.pin_name }} — {{ pin.data_streams?.name }}
              </option>
            </select>
            <p v-if="showError('pin')" class="mt-1 text-xs text-red-600">
              {{ showError('pin') }}
            </p>
          </div>

          <div>
            <span class="mb-1.5 block text-xs font-medium text-zinc-700">
              Target state
            </span>
            <div class="grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-200 bg-zinc-100/80 p-1">
              <button
                type="button"
                class="rounded-lg py-1.5 text-xs font-medium transition-colors"
                :class="
                  form.actionValue === '1'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-zinc-600 hover:text-zinc-900'
                "
                @click="form.actionValue = '1'"
              >
                Turn ON
              </button>
              <button
                type="button"
                class="rounded-lg py-1.5 text-xs font-medium transition-colors"
                :class="
                  form.actionValue === '0'
                    ? 'bg-zinc-900 text-white shadow-sm'
                    : 'text-zinc-600 hover:text-zinc-900'
                "
                @click="form.actionValue = '0'"
              >
                Turn OFF
              </button>
            </div>
          </div>
        </div>
      </form>

      <template #footer>
        <button
          type="button"
          class="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50"
          @click="showCreateModal = false"
        >
          Cancel
        </button>
        <button
          type="submit"
          form="create-rule-form"
          :disabled="saving || !isFormValid"
          class="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <AppIcon v-if="saving" name="loader" :size="15" class="animate-spin" />
          <span>{{ saving ? 'Saving...' : 'Save rule' }}</span>
        </button>
      </template>
    </BaseDialog>

    <!-- Delete Confirmation Dialog -->
    <BaseDialog
      :open="Boolean(deleteTarget)"
      title="Delete Automation Rule"
      description="This action cannot be undone."
      size="sm"
      @close="deleteTarget = null"
    >
      <p class="text-sm text-zinc-600">
        Are you sure you want to remove
        <span class="font-semibold text-zinc-900">{{ deleteTarget?.name }}</span>?
      </p>

      <template #footer>
        <button
          type="button"
          class="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50"
          @click="deleteTarget = null"
        >
          Cancel
        </button>
        <button
          type="button"
          class="rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700"
          @click="confirmDelete"
        >
          Delete
        </button>
      </template>
    </BaseDialog>
  </div>
</template>
