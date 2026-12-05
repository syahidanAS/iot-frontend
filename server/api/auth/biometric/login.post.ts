import {
  consumeChallengeCookie,
  getBindingCookie,
  getBiometricConfig,
  getExpectedRpId,
  getSigningSecret,
  loginBackendWithEnv,
  verifyAssertionSignature,
  verifyAuthenticatorData,
  verifyClientData,
} from '../../../utils/biometric'

interface LoginBody {
  credentialId?: string
  clientDataJSON?: string
  authenticatorData?: string
  signature?: string
}

export default defineEventHandler(async (event) => {
  const { email, password, configured } = getBiometricConfig(event)
  if (!configured) {
    throw createError({
      statusCode: 500,
      statusMessage: 'Biometric credentials are not configured on the server',
    })
  }

  const body = await readBody<LoginBody>(event)
  if (
    !body?.credentialId ||
    !body.clientDataJSON ||
    !body.authenticatorData ||
    !body.signature
  ) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Incomplete WebAuthn assertion payload',
    })
  }

  const secret = getSigningSecret(email, password)
  const expectedRpId = getExpectedRpId(event)
  const challengeState = consumeChallengeCookie(event, secret)

  if (!challengeState || challengeState.rpId !== expectedRpId) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Biometric sign-in session expired. Please try again.',
    })
  }

  const binding = getBindingCookie(event, secret, expectedRpId)
  if (!binding || binding.credId !== body.credentialId) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Biometric credential not registered on this device',
      data: { code: 'BIOMETRIC_NOT_REGISTERED' },
    })
  }

  const clientDataBuf = verifyClientData(
    body.clientDataJSON,
    'webauthn.get',
    challengeState.challenge,
    expectedRpId
  )

  const authDataBuf = verifyAuthenticatorData(body.authenticatorData, expectedRpId)

  const valid = verifyAssertionSignature(
    binding.spki,
    authDataBuf,
    clientDataBuf,
    body.signature
  )

  if (!valid) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Biometric signature verification failed',
    })
  }

  const token = await loginBackendWithEnv(event)
  return { token }
})
