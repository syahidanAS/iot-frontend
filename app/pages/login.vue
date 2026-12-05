<script setup lang="ts">
definePageMeta({
  layout: 'auth',
})

const config = useRuntimeConfig()
const tokenCookie = useCookie<string | null>('token', {
  sameSite: 'lax',
  path: '/',
})
const authUser = useAuthUser()

const {
  supported: biometricSupported,
  secureContext,
  configured: biometricConfigured,
  hasBinding,
  authenticating: biometricLoading,
  errorMessage: biometricError,
  biometricLabel,
  biometricIcon,
  prepare: prepareBiometrics,
  authenticate: authenticateBiometrics,
  resetDeviceBiometrics,
} = useBiometricAuth()

const email = ref('')
const password = ref('')
const showPassword = ref(false)
const loading = ref(false)
const errorMsg = ref('')

const emailId = useId()
const passwordId = useId()

const showBiometricSection = computed(
  () => biometricSupported.value && biometricConfigured.value
)

const displayError = computed(() => biometricError.value || errorMsg.value)

const handleBiometricLogin = async () => {
  errorMsg.value = ''
  const result = await authenticateBiometrics()
  if (!result?.token) return

  tokenCookie.value = result.token
  authUser.value = null
  await navigateTo('/device')
}

const login = async () => {
  if (loading.value || biometricLoading.value) return
  loading.value = true
  errorMsg.value = ''

  try {
    const res: any = await $fetch('login', {
      baseURL: config.public.apiBase,
      method: 'POST',
      body: {
        email: email.value.trim(),
        password: password.value,
      },
    })

    tokenCookie.value = res.token
    authUser.value = null
    await navigateTo('/device')
  } catch {
    errorMsg.value = 'Invalid email or password. Please try again.'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  prepareBiometrics()
})
</script>

<template>
  <div>
    <!-- Brand Header -->
    <div class="mb-8 text-center">
      <div class="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-900 text-white shadow-sm">
        <AppIcon name="cpu" :size="20" />
      </div>
      <h1 class="text-xl font-semibold tracking-tight text-zinc-900">
        Sign in to ARZ Control
      </h1>
      <p class="mt-1.5 text-sm text-zinc-500">
        Monitor sensors and control connected devices
      </p>
    </div>

    <!-- Form Card -->
    <div class="rounded-2xl border border-zinc-200/90 bg-white p-6 shadow-sm sm:p-8">
      <div
        v-if="displayError"
        role="alert"
        class="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
      >
        <AppIcon name="alert-triangle" :size="16" class="mt-0.5 shrink-0 text-red-600" />
        <span>{{ displayError }}</span>
      </div>

      <!-- Device Biometric Login -->
      <div v-if="showBiometricSection" class="mb-6">
        <button
          type="button"
          :disabled="biometricLoading || loading"
          class="inline-flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          @click="handleBiometricLogin"
        >
          <AppIcon
            v-if="biometricLoading"
            name="loader"
            :size="18"
            class="animate-spin"
          />
          <AppIcon
            v-else
            :name="biometricIcon"
            :size="18"
          />
          <span>
            {{ biometricLoading ? 'Verifying...' : `Sign in with ${biometricLabel}` }}
          </span>
        </button>

        <div class="mt-2.5 text-center">
          <p v-if="!hasBinding" class="text-xs text-zinc-400">
            First tap registers {{ biometricLabel }} on this device
          </p>
          <button
            v-else
            type="button"
            class="text-xs text-zinc-400 underline-offset-2 transition-colors hover:text-zinc-700 hover:underline"
            @click="resetDeviceBiometrics"
          >
            Reset {{ biometricLabel }} on this device
          </button>
        </div>

        <div class="relative my-6">
          <div class="absolute inset-0 flex items-center" aria-hidden="true">
            <div class="w-full border-t border-zinc-200" />
          </div>
          <div class="relative flex justify-center text-xs">
            <span class="bg-white px-2.5 text-zinc-400">
              or continue with email
            </span>
          </div>
        </div>
      </div>

      <!-- Non-HTTPS Notice -->
      <div
        v-else-if="!secureContext"
        class="mb-5 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-center text-xs text-zinc-500"
      >
        Biometric sign-in requires an HTTPS connection
      </div>

      <form class="space-y-4" @submit.prevent="login">
        <div>
          <label :for="emailId" class="mb-1.5 block text-sm font-medium text-zinc-700">
            Email
          </label>
          <input
            :id="emailId"
            v-model="email"
            type="email"
            name="email"
            autocomplete="email"
            required
            placeholder="name@company.com"
            class="block w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-base text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 sm:text-sm"
          />
        </div>

        <div>
          <label :for="passwordId" class="mb-1.5 block text-sm font-medium text-zinc-700">
            Password
          </label>
          <div class="relative">
            <input
              :id="passwordId"
              v-model="password"
              :type="showPassword ? 'text' : 'password'"
              name="password"
              autocomplete="current-password"
              required
              placeholder="Enter your password"
              class="block w-full rounded-xl border border-zinc-200 bg-white py-2.5 pl-3.5 pr-11 text-base text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 sm:text-sm"
            />
            <button
              type="button"
              :aria-label="showPassword ? 'Hide password' : 'Show password'"
              class="absolute inset-y-0 right-0 flex items-center px-3 text-zinc-400 transition-colors hover:text-zinc-700 focus-visible:outline-none focus-visible:text-zinc-900"
              @click="showPassword = !showPassword"
            >
              <AppIcon :name="showPassword ? 'eye-off' : 'eye'" :size="17" />
            </button>
          </div>
        </div>

        <button
          type="submit"
          :disabled="loading || biometricLoading"
          class="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          :class="
            showBiometricSection
              ? 'border border-zinc-200 bg-white text-zinc-900 hover:bg-zinc-50'
              : 'bg-zinc-900 text-white hover:bg-zinc-800'
          "
        >
          <AppIcon v-if="loading" name="loader" :size="16" class="animate-spin" />
          <span>{{ loading ? 'Signing in...' : 'Sign in with password' }}</span>
        </button>
      </form>
    </div>
  </div>
</template>
