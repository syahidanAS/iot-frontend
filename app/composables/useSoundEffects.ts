let sharedAudioCtx: AudioContext | null = null
let masterGainNode: GainNode | null = null
let audioUnlocked = false

const getAudioContext = (): { ctx: AudioContext; master: GainNode } | null => {
  if (!import.meta.client) return null

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext

  if (!AudioCtx) return null

  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx()
    masterGainNode = sharedAudioCtx.createGain()
    masterGainNode.gain.setValueAtTime(0.85, sharedAudioCtx.currentTime)
    masterGainNode.connect(sharedAudioCtx.destination)
  }

  if (!masterGainNode) return null
  return { ctx: sharedAudioCtx, master: masterGainNode }
}

const createNoiseBuffer = (ctx: AudioContext, durationSec: number): AudioBuffer => {
  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * durationSec))
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate)
  const channel = buffer.getChannelData(0)
  for (let i = 0; i < sampleCount; i++) {
    // Exponentially decaying white noise for clean mechanical transient
    const decay = 1 - i / sampleCount
    channel[i] = (Math.random() * 2 - 1) * decay * decay
  }
  return buffer
}

export const useSoundEffects = () => {
  let alarmInterval: ReturnType<typeof setInterval> | null = null
  let alarmGateGain: GainNode | null = null

  const unlock = async () => {
    const audio = getAudioContext()
    if (!audio) return

    const { ctx } = audio
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume()
      }

      if (!audioUnlocked) {
        // 1-sample silent buffer ensures hardware audio unlocks inside iOS Safari tap gesture
        const silent = ctx.createBuffer(1, 1, 22050)
        const src = ctx.createBufferSource()
        src.buffer = silent
        src.connect(ctx.destination)
        src.start(0)
        audioUnlocked = true
      }
    } catch {
      // Ignore browser autoplay restrictions
    }
  }

  const ensureReady = (): { ctx: AudioContext; master: GainNode } | null => {
    const audio = getAudioContext()
    if (!audio) return null

    if (audio.ctx.state === 'suspended') {
      audio.ctx.resume().catch(() => {})
    }

    return audio
  }

  const triggerTactileClick = (
    ctx: AudioContext,
    destination: AudioNode,
    startTime: number,
    centerFreq: number,
    q: number,
    gainLevel: number
  ) => {
    const noiseSource = ctx.createBufferSource()
    noiseSource.buffer = createNoiseBuffer(ctx, 0.016)

    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(centerFreq, startTime)
    filter.Q.setValueAtTime(q, startTime)

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, startTime)
    gain.gain.linearRampToValueAtTime(gainLevel, startTime + 0.0015)
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.015)

    noiseSource.connect(filter)
    filter.connect(gain)
    gain.connect(destination)

    noiseSource.start(startTime)
    noiseSource.stop(startTime + 0.016)
  }

  const triggerTone = (
    ctx: AudioContext,
    destination: AudioNode,
    options: {
      startTime: number
      freq: number
      duration: number
      peakGain: number
      type?: OscillatorType
      attack?: number
      cutoffFreq?: number
      overtoneFreq?: number
      overtoneGain?: number
    }
  ) => {
    const {
      startTime,
      freq,
      duration,
      peakGain,
      type = 'sine',
      attack = 0.006,
      cutoffFreq = 4200,
      overtoneFreq,
      overtoneGain = 0.03,
    } = options

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(cutoffFreq, startTime)

    const env = ctx.createGain()
    env.gain.setValueAtTime(0.0001, startTime)
    env.gain.linearRampToValueAtTime(peakGain, startTime + attack)
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration)

    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.setValueAtTime(freq, startTime)
    osc.connect(filter)

    if (overtoneFreq) {
      const overtone = ctx.createOscillator()
      const subGain = ctx.createGain()
      overtone.type = 'triangle'
      overtone.frequency.setValueAtTime(overtoneFreq, startTime)
      subGain.gain.setValueAtTime(overtoneGain / peakGain, startTime)
      overtone.connect(subGain)
      subGain.connect(filter)
      overtone.start(startTime)
      overtone.stop(startTime + duration + 0.01)
    }

    filter.connect(env)
    env.connect(destination)

    osc.start(startTime)
    osc.stop(startTime + duration + 0.01)
  }

  /**
   * Relay ON: Crisp tactile micro-click followed by a warm ascending fifth chime (C6 -> G6).
   */
  const playPowerOn = () => {
    const audio = ensureReady()
    if (!audio) return
    const { ctx, master } = audio
    const now = ctx.currentTime

    // 1. Subtle physical relay click + low pitch pop
    triggerTactileClick(ctx, master, now, 1800, 2.2, 0.065)

    const popOsc = ctx.createOscillator()
    const popGain = ctx.createGain()
    popOsc.type = 'sine'
    popOsc.frequency.setValueAtTime(1100, now)
    popOsc.frequency.exponentialRampToValueAtTime(520, now + 0.018)
    popGain.gain.setValueAtTime(0.05, now)
    popGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.018)
    popOsc.connect(popGain)
    popGain.connect(master)
    popOsc.start(now)
    popOsc.stop(now + 0.02)

    // 2. Warm ascending chime (C6 -> G6)
    triggerTone(ctx, master, {
      startTime: now + 0.006,
      freq: 1046.5,
      duration: 0.14,
      peakGain: 0.13,
      overtoneFreq: 2093,
      overtoneGain: 0.02,
      cutoffFreq: 4200,
    })

    triggerTone(ctx, master, {
      startTime: now + 0.054,
      freq: 1568,
      duration: 0.19,
      peakGain: 0.16,
      overtoneFreq: 3136,
      overtoneGain: 0.022,
      cutoffFreq: 4200,
    })
  }

  /**
   * Relay OFF: Soft tactile release followed by a calm descending fifth interval (G5 -> C5).
   */
  const playPowerOff = () => {
    const audio = ensureReady()
    if (!audio) return
    const { ctx, master } = audio
    const now = ctx.currentTime

    // 1. Lower-pitched tactile release click
    triggerTactileClick(ctx, master, now, 1200, 1.8, 0.05)

    // 2. Calm descending interval (G5 -> C5)
    triggerTone(ctx, master, {
      startTime: now + 0.005,
      freq: 784,
      duration: 0.12,
      peakGain: 0.12,
      cutoffFreq: 3400,
    })

    triggerTone(ctx, master, {
      startTime: now + 0.048,
      freq: 523.25,
      duration: 0.165,
      peakGain: 0.13,
      cutoffFreq: 3000,
    })
  }

  const playDangerCycle = () => {
    const audio = ensureReady()
    if (!audio || !alarmGateGain) return
    const { ctx } = audio
    const now = ctx.currentTime

    // Two composed harmonic pulses (A5 + subtle E6 overtone)
    for (const offset of [0, 0.19]) {
      triggerTone(ctx, alarmGateGain, {
        startTime: now + offset,
        freq: 880,
        duration: 0.14,
        peakGain: 0.2,
        attack: 0.01,
        cutoffFreq: 3200,
        overtoneFreq: 1318.5,
        overtoneGain: 0.045,
      })
    }
  }

  /**
   * High Temperature Alarm: Refined double-pulse safety chime repeating every 1.8s.
   */
  const startDangerAlarm = () => {
    if (alarmInterval) return
    const audio = ensureReady()
    if (!audio) return
    const { ctx, master } = audio

    alarmGateGain = ctx.createGain()
    alarmGateGain.gain.setValueAtTime(1, ctx.currentTime)
    alarmGateGain.connect(master)

    playDangerCycle()
    alarmInterval = setInterval(() => {
      playDangerCycle()
    }, 1800)
  }

  const stopDangerAlarm = () => {
    if (alarmInterval) {
      clearInterval(alarmInterval)
      alarmInterval = null
    }

    if (alarmGateGain && sharedAudioCtx) {
      const gate = alarmGateGain
      alarmGateGain = null
      const now = sharedAudioCtx.currentTime
      try {
        gate.gain.cancelScheduledValues(now)
        gate.gain.setValueAtTime(gate.gain.value, now)
        gate.gain.exponentialRampToValueAtTime(0.0001, now + 0.03)
        setTimeout(() => {
          try {
            gate.disconnect()
          } catch {
            // Ignore already disconnected node
          }
        }, 45)
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  const dispose = () => {
    stopDangerAlarm()
  }

  return {
    unlock,
    playPowerOn,
    playPowerOff,
    startDangerAlarm,
    stopDangerAlarm,
    dispose,
  }
}
