<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    checked: boolean
    disabled?: boolean
    loading?: boolean
    label: string
  }>(),
  {
    disabled: false,
    loading: false,
  }
)

const emit = defineEmits<{
  toggle: []
}>()
</script>

<template>
  <button
    type="button"
    role="switch"
    :aria-checked="props.checked"
    :aria-label="props.label"
    :disabled="props.disabled || props.loading"
    class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
    :class="props.checked ? 'bg-emerald-600' : 'bg-zinc-200'"
    @click="emit('toggle')"
  >
    <span
      class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition-transform duration-200 ease-out"
      :class="props.checked ? 'translate-x-5' : 'translate-x-0.5'"
    />
  </button>
</template>
