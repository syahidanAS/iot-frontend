import {
  generateChallenge,
  getBindingCookie,
  getBiometricConfig,
  getExpectedRpId,
  getSigningSecret,
  setChallengeCookie,
} from '../../../utils/biometric'

export default defineEventHandler((event) => {
  const { email, password, configured } = getBiometricConfig(event)
  const expectedRpId = getExpectedRpId(event)

  if (!configured) {
    return {
      challenge: null,
      rpId: expectedRpId,
      hasBinding: false,
      credentialId: null,
      configured: false,
    }
  }

  const secret = getSigningSecret(email, password)
  const challenge = generateChallenge()

  setChallengeCookie(
    event,
    {
      challenge,
      rpId: expectedRpId,
      exp: Date.now() + 180_000,
    },
    secret
  )

  const binding = getBindingCookie(event, secret, expectedRpId)

  return {
    challenge,
    rpId: expectedRpId,
    hasBinding: Boolean(binding),
    credentialId: binding?.credId ?? null,
    configured: true,
  }
})
