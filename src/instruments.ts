import type { GmDrumSlug, GmInstrumentSlug } from "@audiotool/nexus/api"

/**
 * The Levantine ensemble. Each entry becomes one "player" / channel in the
 * generated arrangement:
 *
 *   note track  ──►  Gakki (soundfont player, loaded with a GM preset)
 *                         │ audio out
 *                         ▼
 *                    Mixer channel  ──►  (implicitly)  Mixer master
 *
 * Audiotool's Gakki sampler ships the 128 General MIDI melodic instruments plus
 * 8 GM drum kits. There are no dedicated Middle-Eastern soundfonts in the GM
 * set, so each Levantine instrument is mapped to its closest GM voice. These can
 * be swapped later for bespoke soundfont presets (Gakki.soundfontId) or true
 * maqam tuning via a microTuningOctave device.
 */

export type LevantineInstrumentId = "oud" | "violin" | "ney" | "qanun" | "riq"

export type InstrumentRole = "lead" | "harmony" | "ornament" | "rhythm"

export interface InstrumentDef {
  id: LevantineInstrumentId
  /** Display name shown in the UI and used as the device displayName. */
  label: string
  /** A short blurb shown in the UI. */
  blurb: string
  /** Whether this is a pitched (melodic) instrument or percussion. */
  kind: "melodic" | "percussion"
  /** GM melodic preset slug (for kind === "melodic"). */
  gmInstrument?: GmInstrumentSlug
  /** GM drum-kit slug (for kind === "percussion"). */
  gmDrums?: GmDrumSlug
  /** Musical role, which drives how phrases are generated. */
  role: InstrumentRole
  /** Octave transposition (in octaves) applied on top of the tonic. */
  octaveOffset: number
  /** Default mix level [0, 1] -> mixer channel fader gain. */
  defaultLevel: number
  /** Default stereo pan [-1, 1]. */
  defaultPan: number
  /** Accent color used in the UI. */
  color: string
}

export const INSTRUMENTS: Record<LevantineInstrumentId, InstrumentDef> = {
  oud: {
    id: "oud",
    label: "Oud",
    blurb: "Fretless lute · the harmonic & rhythmic backbone (nylon guitar voice)",
    kind: "melodic",
    gmInstrument: "nylon-guitar",
    role: "harmony",
    octaveOffset: 0,
    defaultLevel: 0.82,
    defaultPan: -0.35,
    color: "#c9892f",
  },
  violin: {
    id: "violin",
    label: "Violin",
    blurb: "Bowed strings · the lead voice, high & expressive",
    kind: "melodic",
    gmInstrument: "violin",
    role: "lead",
    octaveOffset: 1,
    defaultLevel: 0.72,
    defaultPan: 0.3,
    color: "#d6536d",
  },
  ney: {
    id: "ney",
    label: "Ney",
    blurb: "End-blown reed flute · breathy melodic ornaments (pan flute voice)",
    kind: "melodic",
    gmInstrument: "pan-flute",
    role: "ornament",
    octaveOffset: 1,
    defaultLevel: 0.6,
    defaultPan: 0.0,
    color: "#4ea1a1",
  },
  qanun: {
    id: "qanun",
    label: "Qanun",
    blurb: "Plucked zither · cascading runs & arpeggios (koto voice)",
    kind: "melodic",
    gmInstrument: "koto",
    role: "harmony",
    octaveOffset: 0,
    defaultLevel: 0.66,
    defaultPan: 0.5,
    color: "#8e6fc4",
  },
  riq: {
    id: "riq",
    label: "Riq",
    blurb: "Tambourine · the rhythmic engine (GM standard kit)",
    kind: "percussion",
    gmDrums: "standard-kit",
    role: "rhythm",
    octaveOffset: 0,
    defaultLevel: 0.7,
    defaultPan: 0.0,
    color: "#6b8f3a",
  },
}

export const INSTRUMENT_ORDER: LevantineInstrumentId[] = [
  "oud",
  "violin",
  "ney",
  "qanun",
  "riq",
]

// GM drum note numbers used by the Riq pattern (GM percussion map).
export const DRUM = {
  bassDrum: 36, // "Dum" – deep stroke
  acousticSnare: 38,
  tambourine: 54, // "Tek" – tambourine jingle, the heart of the riq
  closedHat: 42, // crisp finger taps / fills
  openHat: 46,
} as const
