import type { AuthenticatedClient, SyncedDocument } from "@audiotool/nexus"
import type { NexusPreset } from "@audiotool/nexus/api"
import {
  INSTRUMENT_ORDER,
  INSTRUMENTS,
  type LevantineInstrumentId,
} from "./instruments"
import {
  generateForInstrument,
  totalTicks,
  type GeneratorConfig,
} from "./maqam"

/** Bookkeeping for one player/channel we created in the project. */
interface ChannelHandle {
  instrumentId: LevantineInstrumentId
  deviceId: string
  channelId: string
  cableId: string
  trackId: string
  regionId: string
  collectionId: string
}

/**
 * The mixer fader gain range is [0, 1.9952] where 1.0 == 0 dB. We map a UI
 * level of [0, 1] onto [0, 1] so that "1.0" is unity gain and lower values
 * attenuate the channel as it mixes into the master.
 */
function levelToGain(level: number): number {
  return Math.max(0, Math.min(1, level))
}

function clampPan(pan: number): number {
  return Math.max(-1, Math.min(1, pan))
}

export type EngineStatus = (msg: string) => void

export class LevantineEngine {
  private channels = new Map<LevantineInstrumentId, ChannelHandle>()
  private presets = new Map<LevantineInstrumentId, NexusPreset<"gakki">>()

  constructor(
    private readonly client: AuthenticatedClient,
    private readonly nexus: SyncedDocument,
    private readonly onStatus: EngineStatus = () => {},
  ) {}

  get isBuilt(): boolean {
    return this.channels.size > 0
  }

  /** Fetch all GM presets used by the ensemble (network round-trips). */
  private async ensurePresets(): Promise<void> {
    const missing = INSTRUMENT_ORDER.filter((id) => !this.presets.has(id))
    if (missing.length === 0) return

    this.onStatus("Loading instrument soundfonts…")
    await Promise.all(
      missing.map(async (id) => {
        const def = INSTRUMENTS[id]
        const preset =
          def.kind === "percussion"
            ? await this.client.presets.getDrums(def.gmDrums!)
            : await this.client.presets.getInstrument(def.gmInstrument!)
        this.presets.set(id, preset)
      }),
    )
  }

  /**
   * Build the full ensemble: one player (Gakki + mixer channel + note track)
   * per Levantine instrument, with generated notes. Clears any previous build.
   */
  async buildEnsemble(cfg: GeneratorConfig): Promise<void> {
    await this.ensurePresets()
    if (this.isBuilt) await this.clear()

    const length = totalTicks(cfg)

    this.onStatus("Building ensemble in the project…")
    await this.nexus.modify((t) => {
      // Make sure the project can produce sound: there must be a mixer master.
      if (!t.entities.ofTypes("mixerMaster").getOne()) {
        t.create("mixerMaster", { positionX: 0, positionY: 0 })
      }

      // Set the global tempo on the existing config entity, if present.
      const config = t.entities.ofTypes("config").getOne()
      if (config && config.entityType === "config") {
        t.update(config.fields.tempoBpm, cfg.tempoBpm)
      }

      INSTRUMENT_ORDER.forEach((id, index) => {
        const def = INSTRUMENTS[id]
        const preset = this.presets.get(id)!

        // 1. The instrument: a Gakki soundfont player created from a GM preset.
        const device = t.createDeviceFromPreset(preset)
        t.update(device.fields.displayName, def.label)
        t.update(device.fields.positionX, 200)
        t.update(device.fields.positionY, index * 220)

        // 2. A dedicated mixer channel controlling this player's dynamics.
        const channel = t.create("mixerChannel", {
          faderParameters: {
            postGain: levelToGain(def.defaultLevel),
            panning: clampPan(def.defaultPan),
          },
        })

        // 3. Wire the player's audio output into the channel. The channel
        //    output is implicitly summed into the mixer master.
        const cable = t.create("desktopAudioCable", {
          fromSocket: device.fields.audioOutput.location,
          toSocket: channel.fields.audioInput.location,
          colorIndex: index,
        })

        // 4. A note track bound to the player, plus a region + note collection.
        const collection = t.create("noteCollection", {})
        const track = t.create("noteTrack", {
          player: device.location,
          orderAmongTracks: index,
          isEnabled: true,
        })
        const region = t.create("noteRegion", {
          track: track.location,
          collection: collection.location,
          region: {
            positionTicks: 0,
            durationTicks: length,
            loopOffsetTicks: 0,
            loopDurationTicks: length,
            collectionOffsetTicks: 0,
            displayName: def.label,
            colorIndex: index,
          },
        })

        // 5. Generate and write the notes for this instrument.
        for (const n of generateForInstrument(id, cfg)) {
          t.create("note", {
            collection: collection.location,
            positionTicks: n.positionTicks,
            durationTicks: n.durationTicks,
            pitch: n.pitch,
            velocity: n.velocity,
          })
        }

        this.channels.set(id, {
          instrumentId: id,
          deviceId: device.id,
          channelId: channel.id,
          cableId: cable.id,
          trackId: track.id,
          regionId: region.id,
          collectionId: collection.id,
        })
      })
    })
    this.onStatus(`Ensemble ready — ${this.channels.size} players generated.`)
  }

  /** Re-roll the melodic/rhythmic content for every channel, keeping the mixer. */
  async regenerate(cfg: GeneratorConfig): Promise<void> {
    if (!this.isBuilt) {
      await this.buildEnsemble(cfg)
      return
    }
    this.onStatus("Regenerating phrases…")
    await this.nexus.modify((t) => {
      const config = t.entities.ofTypes("config").getOne()
      if (config && config.entityType === "config") {
        t.update(config.fields.tempoBpm, cfg.tempoBpm)
      }

      for (const handle of this.channels.values()) {
        // Remove existing notes in this channel's collection.
        const existing = t.entities
          .ofTypes("note")
          .pointingTo.entities(handle.collectionId)
          .get()
        for (const note of existing) t.remove(note)

        // Write fresh notes.
        const collectionLoc = t.entities
          .ofTypes("noteCollection")
          .mustGetEntity(handle.collectionId).location
        for (const n of generateForInstrument(handle.instrumentId, cfg)) {
          t.create("note", {
            collection: collectionLoc,
            positionTicks: n.positionTicks,
            durationTicks: n.durationTicks,
            pitch: n.pitch,
            velocity: n.velocity,
          })
        }
      }
    })
    this.onStatus("New variation generated.")
  }

  /** Update a channel's level (mix into master) in real time. */
  async setLevel(id: LevantineInstrumentId, level: number): Promise<void> {
    const handle = this.channels.get(id)
    if (!handle) return
    await this.nexus.modify((t) => {
      const ch = t.entities
        .ofTypes("mixerChannel")
        .getEntityAs(handle.channelId, "mixerChannel")
      if (!ch) return
      t.update(ch.fields.faderParameters.fields.postGain, levelToGain(level))
    })
  }

  /** Update a channel's stereo pan in real time. */
  async setPan(id: LevantineInstrumentId, pan: number): Promise<void> {
    const handle = this.channels.get(id)
    if (!handle) return
    await this.nexus.modify((t) => {
      const ch = t.entities
        .ofTypes("mixerChannel")
        .getEntityAs(handle.channelId, "mixerChannel")
      if (!ch) return
      t.update(ch.fields.faderParameters.fields.panning, clampPan(pan))
    })
  }

  /** Mute / unmute a channel. */
  async setMuted(id: LevantineInstrumentId, muted: boolean): Promise<void> {
    const handle = this.channels.get(id)
    if (!handle) return
    await this.nexus.modify((t) => {
      const ch = t.entities
        .ofTypes("mixerChannel")
        .getEntityAs(handle.channelId, "mixerChannel")
      if (!ch) return
      t.update(ch.fields.faderParameters.fields.isMuted, muted)
    })
  }

  /** Remove everything this engine created from the project. */
  async clear(): Promise<void> {
    if (!this.isBuilt) return
    const handles = [...this.channels.values()]
    await this.nexus.modify((t) => {
      for (const h of handles) {
        for (const id of [
          h.regionId,
          h.trackId,
          h.cableId,
          h.collectionId,
          h.channelId,
          h.deviceId,
        ]) {
          const entity = t.entities.getEntity(id)
          if (entity) t.removeWithDependencies(entity)
        }
      }
    })
    this.channels.clear()
    this.onStatus("Cleared generated ensemble.")
  }
}
