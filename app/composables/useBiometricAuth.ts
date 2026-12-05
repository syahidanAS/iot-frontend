import type { IconName } from '~/components/AppIcon.vue'

interface ChallengeResponse {
  challenge: string | null
  rpId: string
  hasBinding: boolean
  credentialId: string | null
  configured: boolean
}

const bufferToBase64Url = (buffer: ArrayBuffer | Uint8Array): string => {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]!)
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

const base64UrlToBuffer = (base64url: string): ArrayBuffer => {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes.buffer
}

const detectBiometricPlatform = (): { label: string; icon: IconName } => {
  if (!import.meta.client) {
    return { label: 'Biometrics', icon: 'fingerprint' }
  }

  const ua = navigator.userAgent || ''
  const platform = (navigator as any).userAgentData?.platform || navigator.platform || ''

  if (/iPhone/i.test(ua)) {
    return { label: 'Face ID', icon: 'scan-face' }
  }

  if (/iPad/i.test(ua) || (/Mac/i.test(platform) && navigator.maxTouchPoints > 1)) {
    return { label: 'Face ID / Touch ID', icon: 'scan-face' }
  }

  if (/Mac/i.test(platform) || /Macintosh/i.test(ua)) {
    return { label: 'Touch ID', icon: 'fingerprint' }
  }

  if (/Windows/i.test(platform) || /Windows/i.test(ua)) {
    return { label: 'Windows Hello', icon: 'fingerprint' }
  }

  return { label: 'Device Biometrics', icon: 'fingerprint' }
}

export const useBiometricAuth = () => {
  const checking = ref(true)
  const supported = ref(false)
  const secureContext = ref(true)
  const configured = ref(false)
  const hasBinding = ref(false)
  const authenticating = ref(false)
  const errorMessage = ref('')

  const biometricLabel = ref('Biometrics')
  const biometricIcon = ref<IconName>('fingerprint')

  const cachedChallenge = ref<(ChallengeResponse & { fetchedAt: number }) | null>(null)

  const refreshChallenge = async (): Promise<ChallengeResponse | null> => {
    try {
      const res = await $fetch<ChallengeResponse>('/api/auth/biometric/challenge', {
        method: 'POST',
      })
      cachedChallenge.value = {
        ...res,
        fetchedAt: Date.now(),
      }
      configured.value = res.configured
      hasBinding.value = res.hasBinding
      return res
    } catch {
      return null
    }
  }

  const prepare = async () => {
    if (!import.meta.client) return

    checking.value = true
    errorMessage.value = ''

    const platformInfo = detectBiometricPlatform()
    biometricLabel.value = platformInfo.label
    biometricIcon.value = platformInfo.icon

    secureContext.value = Boolean(window.isSecureContext)

    if (!secureContext.value || !('PublicKeyCredential' in window)) {
      supported.value = false
      checking.value = false
      return
    }

    try {
      const available =
        typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
          ? await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
          : false

      supported.value = available
      if (available) {
        await refreshChallenge()
      }
    } catch {
      supported.value = false
    } finally {
      checking.value = false
    }
  }

  const authenticate = async (): Promise<{ token: string } | null> => {
    if (!import.meta.client || authenticating.value) return null

    authenticating.value = true
    errorMessage.value = ''

    try {
      // Reuse prefetched challenge if fresh (< 120s) to keep WebAuthn inside the direct user tap gesture on iOS Safari
      let active = cachedChallenge.value
      if (!active || !active.challenge || Date.now() - active.fetchedAt > 120_000) {
        const fresh = await refreshChallenge()
        if (fresh) {
          active = { ...fresh, fetchedAt: Date.now() }
        }
      }

      if (!active?.configured || !active.challenge) {
        errorMessage.value = 'Biometric login is not configured on the server.'
        return null
      }

      if (active.hasBinding && active.credentialId) {
        // Authenticate with existing Face ID / Touch ID credential
        const assertion = (await navigator.credentials.get({
          publicKey: {
            challenge: base64UrlToBuffer(active.challenge),
            rpId: active.rpId,
            allowCredentials: [
              {
                id: base64UrlToBuffer(active.credentialId),
                type: 'public-key',
                transports: ['internal'],
              },
            ],
            userVerification: 'required',
            timeout: 60_000,
          },
        })) as PublicKeyCredential | null

        if (!assertion) {
          errorMessage.value = 'Biometric verification was cancelled.'
          return null
        }

        const response = assertion.response as AuthenticatorAssertionResponse
        const res = await $fetch<{ token: string }>('/api/auth/biometric/login', {
          method: 'POST',
          body: {
            credentialId: assertion.id,
            clientDataJSON: bufferToBase64Url(response.clientDataJSON),
            authenticatorData: bufferToBase64Url(response.authenticatorData),
            signature: bufferToBase64Url(response.signature),
          },
        })

        return res
      } else {
        // First-time registration on this device -> binds public key & signs in
        const userId = new Uint8Array(16)
        crypto.getRandomValues(userId)

        const credential = (await navigator.credentials.create({
          publicKey: {
            challenge: base64UrlToBuffer(active.challenge),
            rp: {
              name: 'ARZ Control',
              id: active.rpId,
            },
            user: {
              id: userId,
              name: 'arz-device-owner',
              displayName: 'ARZ Control',
            },
            pubKeyCredParams: [
              { type: 'public-key', alg: -7 },
              { type: 'public-key', alg: -257 },
            ],
            authenticatorSelection: {
              authenticatorAttachment: 'platform',
              residentKey: 'preferred',
              userVerification: 'required',
            },
            attestation: 'none',
            timeout: 60_000,
          },
        })) as PublicKeyCredential | null

        if (!credential) {
          errorMessage.value = 'Biometric setup was cancelled.'
          return null
        }

        const response = credential.response as AuthenticatorAttestationResponse
        if (
          typeof response.getPublicKey !== 'function' ||
          typeof response.getAuthenticatorData !== 'function'
        ) {
          errorMessage.value = 'This browser does not support standard WebAuthn key export.'
          return null
        }

        const spki = response.getPublicKey()
        if (!spki) {
          errorMessage.value = 'Unable to read device biometric public key.'
          return null
        }

        const authData = response.getAuthenticatorData()
        const alg = typeof response.getPublicKeyAlgorithm === 'function'
          ? response.getPublicKeyAlgorithm()
          : -7

        const res = await $fetch<{ token: string; enrolled: boolean }>('/api/auth/biometric/register', {
          method: 'POST',
          body: {
            credentialId: credential.id,
            clientDataJSON: bufferToBase64Url(response.clientDataJSON),
            authenticatorData: bufferToBase64Url(authData),
            publicKeySpki: bufferToBase64Url(spki),
            publicKeyAlg: alg,
          },
        })

        hasBinding.value = true
        return { token: res.token }
      }
    } catch (err: any) {
      if (err?.name === 'NotAllowedError' || err?.name === 'AbortError') {
        errorMessage.value = 'Biometric verification was cancelled or timed out.'
      } else if (err?.data?.data?.code === 'BIOMETRIC_NOT_REGISTERED') {
        hasBinding.value = false
        errorMessage.value = 'Device credential was reset. Tap again to re-register.'
      } else {
        errorMessage.value =
          err?.data?.statusMessage ||
          err?.data?.message ||
          err?.statusMessage ||
          'Biometric sign-in failed. Please try again.'
      }
      return null
    } finally {
      authenticating.value = false
      await refreshChallenge()
    }
  }

  const resetDeviceBiometrics = async () => {
    if (!import.meta.client) return
    errorMessage.value = ''
    try {
      await $fetch('/api/auth/biometric/reset', { method: 'POST' })
      hasBinding.value = false
      await refreshChallenge()
    } catch {
      errorMessage.value = 'Unable to reset biometric credential.'
    }
  }

  return {
    checking,
    supported,
    secureContext,
    configured,
    hasBinding,
    authenticating,
    errorMessage,
    biometricLabel,
    biometricIcon,
    prepare,
    authenticate,
    resetDeviceBiometrics,
  }
}
