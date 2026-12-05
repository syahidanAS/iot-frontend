<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    description?: string
    size?: 'sm' | 'md' | 'lg'
  }>(),
  {
    description: undefined,
    size: 'md',
  }
)

const emit = defineEmits<{
  close: []
}>()

const dialogEl = ref<HTMLDialogElement | null>(null)
const titleId = useId()

const sizeClass = computed(() => {
  switch (props.size) {
    case 'sm':
      return 'max-w-sm'
    case 'lg':
      return 'max-w-xl'
    default:
      return 'max-w-lg'
  }
})

const syncDialogState = (isOpen: boolean) => {
  const el = dialogEl.value
  if (!el) return

  if (isOpen && !el.open) {
    el.showModal()
  } else if (!isOpen && el.open) {
    el.close()
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (import.meta.client) {
      nextTick(() => syncDialogState(isOpen))
    }
  }
)

onMounted(() => {
  if (props.open) {
    syncDialogState(true)
  }
})

const onDialogClick = (event: MouseEvent) => {
  if (event.target === dialogEl.value) {
    emit('close')
  }
}
</script>

<template>
  <dialog
    ref="dialogEl"
    :aria-labelledby="titleId"
    class="app-dialog w-[calc(100%-2rem)]"
    :class="sizeClass"
    @cancel.prevent="emit('close')"
    @click="onDialogClick"
  >
    <div class="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-2xl bg-white">
      <div class="flex items-start justify-between gap-4 border-b border-zinc-100 px-6 py-4">
        <div>
          <h3 :id="titleId" class="text-base font-semibold text-zinc-900">
            {{ props.title }}
          </h3>
          <p v-if="props.description" class="mt-0.5 text-xs text-zinc-500">
            {{ props.description }}
          </p>
        </div>

        <button
          type="button"
          aria-label="Close dialog"
          class="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900"
          @click="emit('close')"
        >
          <AppIcon name="x" :size="18" />
        </button>
      </div>

      <div class="overflow-y-auto px-6 py-5">
        <slot />
      </div>

      <div
        v-if="$slots.footer"
        class="flex items-center justify-end gap-2.5 border-t border-zinc-100 bg-zinc-50/70 px-6 py-3.5"
      >
        <slot name="footer" />
      </div>
    </div>
  </dialog>
</template>
