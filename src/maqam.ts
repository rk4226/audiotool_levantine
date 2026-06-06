import { Ticks } from "@audiotool/nexus/utils"
import { DRUM, INSTRUMENTS, type LevantineInstrumentId } from "./instruments"

/**
 * Maqam scales, approximated to 12-tone equal temperament.
 *
 * Real maqamat use quarter tones (e.g. the half-flat "sika" third in Rast or
 * Bayati) that cannot be expressed with integer MIDI pitches. Here we use the
 * nearest-semitone approximation so the generator produces sound out of the
 * box. True microtonal tuning could be layered on later via Audiotool's
 * microTuningOctave device or by retuning the project base frequency.
 *
 * Intervals are semitone offsets from the tonic across one octave.
 */
export interface Maqam {
  id: string
  label: string
  /** Semitone steps from the tonic, ascending, within one octave (no octave). */
  intervals: number[]
}

export const MAQAMAT: Maqam[] = [
  { id: "hijaz", label: "Hijaz", intervals: [0, 1, 4, 5, 7, 8, 11] },
  { id: "bayati", label: "Bayati", intervals: [0, 2, 3, 5, 7, 8, 10] },
  { id: "rast", label: "Rast", intervals: [0, 2, 4, 5, 7, 9, 10] },
  { id: "nahawand", label: "Nahawand", intervals: [0, 2, 3, 5, 7, 8, 11] },
  { id: "kurd", label: "Kurd", intervals: [0, 1, 3, 5, 7, 8, 10] },
  { id: "saba", label: "Saba", intervals: [0, 2, 3, 4, 7, 8, 10] },
]

export function getMaqam(id: string): Maqam {
  return MAQAMAT.find((m) => m.id === id) ?? MAQAMAT[0]
}

// Tonic note names -> MIDI pitch class. "D" (62) is the classic maqam tonic.
export const TONICS: { name: string; midi: number }[] = [
  { name: "C", midi: 60 },
  { name: "D", midi: 62 },
  { name: "E", midi: 64 },
  { name: "F", midi: 65 },
  { name: "G", midi: 67 },
  { name: "A", midi: 69 },
  { name: "B", midi: 71 },
]

export interface GeneratorConfig {
  maqamId: string
  tonicMidi: number
  bars: number
  tempoBpm: number
  /** Seed for deterministic generation; change it to get a new variation. */
  seed: number
}

export interface GeneratedNote {
  positionTicks: number
  durationTicks: number
  pitch: number
  velocity: number
}

/** A small, fast, seedable PRNG (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pick<T>(rand: () => number, arr: T[]): T {
  return arr[Math.floor(rand() * arr.length)]
}

/** Build an ascending list of scale pitches spanning `octaves` from a root. */
function scalePitches(rootMidi: number, intervals: number[], octaves: number): number[] {
  const out: number[] = []
  for (let o = 0; o < octaves; o++) {
    for (const iv of intervals) out.push(rootMidi + o * 12 + iv)
  }
  out.push(rootMidi + octaves * 12) // top octave tonic
  return out
}

const BAR = Ticks.SemiBreve // 15360 ticks per 4/4 bar
const BEAT = Ticks.Beat // 3840 ticks per quarter
const SQ = Ticks.SemiQuaver // 960 ticks per sixteenth

/**
 * Generate notes for one instrument across the whole arrangement.
 */
export function generateForInstrument(
  instrumentId: LevantineInstrumentId,
  cfg: GeneratorConfig,
): GeneratedNote[] {
  const def = INSTRUMENTS[instrumentId]
  const maqam = getMaqam(cfg.maqamId)
  const rand = rng(cfg.seed + instrumentId.length * 7919 + hash(instrumentId))

  if (def.kind === "percussion") {
    return generateRiq(cfg, rand)
  }

  const root = cfg.tonicMidi + def.octaveOffset * 12

  switch (def.role) {
    case "lead":
      return generateLead(root, maqam.intervals, cfg, rand)
    case "ornament":
      return generateOrnament(root, maqam.intervals, cfg, rand)
    case "harmony":
    default:
      return instrumentId === "qanun"
        ? generateArpeggio(root, maqam.intervals, cfg, rand)
        : generateComp(root, maqam.intervals, cfg, rand)
  }
}

function hash(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0
  return h >>> 0
}

/** Violin lead: flowing, mostly stepwise melodic line, one phrase per bar. */
function generateLead(
  root: number,
  intervals: number[],
  cfg: GeneratorConfig,
  rand: () => number,
): GeneratedNote[] {
  const notes: GeneratedNote[] = []
  const scale = scalePitches(root, intervals, 2)
  let idx = 0 // index into scale

  for (let bar = 0; bar < cfg.bars; bar++) {
    let t = bar * BAR
    const end = (bar + 1) * BAR
    while (t < end) {
      // Rhythmic value: eighth or quarter, occasionally a held note.
      const dur = pick(rand, [BEAT / 2, BEAT / 2, BEAT, BEAT * (rand() < 0.15 ? 2 : 1)])
      const realDur = Math.min(dur, end - t)
      // Stepwise melodic motion with occasional small leaps.
      const step = pick(rand, [-2, -1, -1, 1, 1, 2, 0])
      idx = Math.max(0, Math.min(scale.length - 1, idx + step))
      const accent = t % BEAT === 0
      notes.push({
        positionTicks: t,
        durationTicks: Math.round(realDur * 0.92),
        pitch: scale[idx],
        velocity: accent ? 0.85 : 0.6 + rand() * 0.15,
      })
      t += realDur
    }
  }
  return notes
}

/** Ney ornament: sparse, breathy long tones and grace notes high in the scale. */
function generateOrnament(
  root: number,
  intervals: number[],
  cfg: GeneratorConfig,
  rand: () => number,
): GeneratedNote[] {
  const notes: GeneratedNote[] = []
  const scale = scalePitches(root, intervals, 2)

  for (let bar = 0; bar < cfg.bars; bar++) {
    // Play roughly on 2 out of 3 bars for breathing space.
    if (rand() < 0.34) continue
    const startBeat = pick(rand, [0, 1, 2])
    let t = bar * BAR + startBeat * BEAT
    let idx = Math.floor(scale.length * (0.45 + rand() * 0.4))
    const phraseLen = pick(rand, [2, 3, 4])
    for (let n = 0; n < phraseLen && t < (bar + 1) * BAR; n++) {
      const dur = pick(rand, [BEAT, BEAT, BEAT * 2])
      const realDur = Math.min(dur, (bar + 1) * BAR - t)
      idx = Math.max(0, Math.min(scale.length - 1, idx + pick(rand, [-1, 0, 1])))
      notes.push({
        positionTicks: t,
        durationTicks: Math.round(realDur * 0.96),
        pitch: scale[idx],
        velocity: 0.45 + rand() * 0.2,
      })
      t += realDur
    }
  }
  return notes
}

/** Oud comp: low-register dyads/roots on the maqam, rhythmic plucks. */
function generateComp(
  root: number,
  intervals: number[],
  cfg: GeneratorConfig,
  rand: () => number,
): GeneratedNote[] {
  const notes: GeneratedNote[] = []
  // Degrees of the maqam emphasised by the oud (root, fourth, fifth).
  const degrees = [0, 3, 4, 0]

  for (let bar = 0; bar < cfg.bars; bar++) {
    const pattern = [0, BEAT, BEAT * 1.5, BEAT * 2, BEAT * 3, BEAT * 3.5]
    for (const off of pattern) {
      if (rand() < 0.25) continue
      const deg = pick(rand, degrees)
      const pitch = root + intervals[deg % intervals.length] + (deg >= intervals.length ? 12 : 0)
      const isRoot = deg === 0
      notes.push({
        positionTicks: bar * BAR + Math.round(off),
        durationTicks: Math.round(BEAT * 0.6),
        pitch,
        velocity: off % BEAT === 0 ? 0.8 : 0.55 + rand() * 0.15,
      })
      // Add a fifth above the root strokes for body.
      if (isRoot && rand() < 0.6) {
        notes.push({
          positionTicks: bar * BAR + Math.round(off),
          durationTicks: Math.round(BEAT * 0.6),
          pitch: pitch + intervals[4],
          velocity: 0.5,
        })
      }
    }
  }
  return notes
}

/** Qanun arpeggio: fast sixteenth-note runs cascading up and down the maqam. */
function generateArpeggio(
  root: number,
  intervals: number[],
  cfg: GeneratorConfig,
  rand: () => number,
): GeneratedNote[] {
  const notes: GeneratedNote[] = []
  const scale = scalePitches(root, intervals, 2)
  let idx = 0
  let dir = 1

  for (let bar = 0; bar < cfg.bars; bar++) {
    // Qanun sits out occasionally to leave room.
    if (rand() < 0.2) continue
    const steps = BAR / SQ // sixteenths in the bar
    for (let s = 0; s < steps; s++) {
      if (rand() < 0.25) continue // rests create the rolling feel
      idx += dir
      if (idx >= scale.length - 1) {
        idx = scale.length - 1
        dir = -1
      } else if (idx <= 0) {
        idx = 0
        dir = 1
      }
      notes.push({
        positionTicks: bar * BAR + s * SQ,
        durationTicks: Math.round(SQ * 0.9),
        pitch: scale[idx],
        velocity: 0.4 + (s % 4 === 0 ? 0.3 : 0.1) + rand() * 0.1,
      })
    }
  }
  return notes
}

/**
 * Riq rhythm: a Maqsum-flavoured pattern, the most common Levantine rhythm.
 * Dum (D) = deep bass stroke, Tek (T) = tambourine jingle.
 *
 * Maqsum (per bar, in eighths):  D  T  -  T  D  -  T  -
 */
function generateRiq(cfg: GeneratorConfig, rand: () => number): GeneratedNote[] {
  const notes: GeneratedNote[] = []
  const EIGHTH = BEAT / 2
  // 8 eighth-note slots per 4/4 bar.
  const maqsum: ("D" | "T" | "-")[] = ["D", "T", "-", "T", "D", "-", "T", "-"]

  for (let bar = 0; bar < cfg.bars; bar++) {
    for (let slot = 0; slot < maqsum.length; slot++) {
      const hit = maqsum[slot]
      const t = bar * BAR + slot * EIGHTH
      if (hit === "D") {
        notes.push({ positionTicks: t, durationTicks: SQ, pitch: DRUM.bassDrum, velocity: 0.9 })
      } else if (hit === "T") {
        notes.push({ positionTicks: t, durationTicks: SQ, pitch: DRUM.tambourine, velocity: 0.75 })
      }
      // Light sixteenth-note jingle fills between strokes for the riq shimmer.
      if (hit !== "D" && rand() < 0.4) {
        notes.push({
          positionTicks: t + EIGHTH / 2,
          durationTicks: SQ / 2,
          pitch: DRUM.closedHat,
          velocity: 0.35 + rand() * 0.15,
        })
      }
    }
    // Occasional bar-ending tambourine flourish.
    if (rand() < 0.3) {
      notes.push({
        positionTicks: (bar + 1) * BAR - EIGHTH,
        durationTicks: SQ,
        pitch: DRUM.tambourine,
        velocity: 0.6,
      })
    }
  }
  return notes
}

export function totalTicks(cfg: GeneratorConfig): number {
  return cfg.bars * BAR
}
