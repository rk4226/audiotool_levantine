# Levantine Generator (Audiotool Nexus)

A browser app that generates a **multi-channel Levantine ensemble** inside a live
Audiotool project using the [Audiotool Nexus SDK](https://developer.audiotool.com/).

Each instrument becomes its own **player / channel**:

```
note track ──► Gakki (soundfont player, loaded with a GM preset)
                    │ audio out
                    ▼
              Mixer channel  ──►  (implicitly summed)  Mixer master
```

You get per-channel control over **dynamics** (the fader that mixes into the
master), pan, and mute, plus a small generative composer driven by **maqam**
scales.

## The ensemble

| Instrument | Role | Audiotool voice (GM preset) |
| --- | --- | --- |
| **Oud** | Harmony / rhythm backbone | `nylon-guitar` (guitar-like, per spec) |
| **Violin** | Lead, high & expressive | `violin` |
| **Ney** | Breathy melodic ornaments | `pan-flute` |
| **Qanun** | Cascading runs & arpeggios | `koto` (plucked zither) |
| **Riq** | Percussion / rhythm | GM `standard-kit` (Dum + tambourine) |

Audiotool's Gakki sampler ships the 128 General MIDI instruments and 8 drum
kits, so each Levantine instrument is mapped to its closest GM voice. These are
easy to swap later for bespoke soundfont presets (`Gakki.soundfontId`).

## Run it

```bash
npm install
npm run dev
```

Then open <http://127.0.0.1:5173/>.

> The dev server intentionally runs on `127.0.0.1:5173` (not `localhost`) because
> the OAuth redirect URI must match exactly.

### Credentials / OAuth

Configured in `src/config.ts`:

- **Client ID:** `d77b065c-0476-4889-9aa0-6331aa588406` (not a secret)
- **Scope:** `project:write`
- **Registered return URL:** `https://192.136.22.6`

The redirect URL sent to the SDK is resolved as:

1. `VITE_REDIRECT_URL` env var if set, otherwise
2. the current origin (`window.location.origin + "/"`).

For local development, add `http://127.0.0.1:5173/` as a redirect URI for the app
at <https://developer.audiotool.com/applications>. To pin a specific redirect URL
instead, create a `.env`:

```
VITE_REDIRECT_URL=https://192.136.22.6/
```

## Using the app

1. **Connect** your Audiotool account.
2. **Project** — paste a project URL from beta.audiotool.com, or click *Create new
   project*.
3. **Composition** — pick a maqam (Hijaz, Bayati, Rast, Nahawand, Kurd, Saba),
   tonic, number of bars, and tempo, then **Generate ensemble**.
4. **Mix** — move the per-channel **Level**, **Pan**, and **mute** controls; they
   update the live project in real time.
5. **Regenerate phrases** rolls a new variation; **Open in Studio** opens the
   project in the Audiotool DAW to hit play.

## How it works (code map)

- `src/config.ts` — client ID, scope, redirect URL resolution.
- `src/instruments.ts` — the 5 Levantine instruments → GM preset mapping + mix defaults.
- `src/maqam.ts` — maqam scales (12-TET approximations) and the note generator
  (lead / ornament / comp / arpeggio / Maqsum drum pattern).
- `src/engine.ts` — `LevantineEngine`: builds the devices, mixer channels, audio
  cables, note tracks/regions/notes, and exposes live mix controls.
- `src/main.ts` — auth flow + UI.

## Notes & extension points

- **Microtonality:** real maqamat use quarter tones. This build approximates to
  the nearest semitone so it plays out of the box. True tuning could be added via
  Audiotool's `microTuningOctave` device or by retuning the project base
  frequency.
- **Regions:** each instrument currently gets a single full-length region. The
  scaffolding (collections/regions) is in place to add per-section regions later.
- **Custom soundfonts:** swap `getInstrument`/`getDrums` for a specific preset
  via `client.presets.get("presets/<uuid>")` and `createDeviceFromPreset`.
```
