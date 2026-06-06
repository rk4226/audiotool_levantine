import { audiotool, type AuthenticatedClient, type SyncedDocument } from "@audiotool/nexus"
import { CLIENT_ID, REDIRECT_URL, SCOPE } from "./config"
import { LevantineEngine } from "./engine"
import { INSTRUMENT_ORDER, INSTRUMENTS, type LevantineInstrumentId } from "./instruments"
import { MAQAMAT, TONICS, type GeneratorConfig } from "./maqam"
import "./style.css"

const PROJECT_KEY = "levantine.projectUrl"

const app = document.querySelector<HTMLDivElement>("#app")!

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  Object.assign(node, props)
  for (const c of children) node.append(typeof c === "string" ? document.createTextNode(c) : c)
  return node
}

async function main() {
  const at = await audiotool({ clientId: CLIENT_ID, redirectUrl: REDIRECT_URL, scope: SCOPE })

  if (at.status === "unauthenticated") {
    renderLogin(at.login, at.error)
    return
  }

  renderApp(at)
}

function renderLogin(login: () => void, error?: Error) {
  app.replaceChildren(
    el("div", { className: "shell" }, [
      el("div", { className: "hero" }, [
        el("div", { className: "hero-badge" }, ["العود · الكمان · الناي · القانون · الرق"]),
        el("h1", {}, ["Levantine Generator"]),
        el("p", { className: "subtitle" }, [
          "Generate a multi-channel Levantine ensemble in a live Audiotool project. ",
          "Oud, Violin, Ney, Qanun and Riq — each on its own player and mixer channel.",
        ]),
        el("button", { className: "btn btn-primary btn-lg", onclick: login }, [
          "Connect Audiotool account",
        ]),
        error
          ? el("p", { className: "error" }, [`Authentication error: ${error.message}`])
          : el("p", { className: "hint" }, [
              "You'll be redirected to accounts.audiotool.com to grant access.",
            ]),
      ]),
    ]),
  )
}

function renderApp(at: AuthenticatedClient) {
  const status = el("div", { className: "statusbar" }, ["Ready."])
  const setStatus = (msg: string) => {
    status.textContent = msg
  }

  let engine: LevantineEngine | null = null
  let nexus: SyncedDocument | null = null

  // ---- Connection panel ---------------------------------------------------
  const projectInput = el("input", {
    className: "input",
    type: "text",
    placeholder: "https://beta.audiotool.com/studio?project=…",
    value: localStorage.getItem(PROJECT_KEY) ?? "",
  })

  const dawLink = el("a", { className: "daw-link hidden", target: "_blank" }, ["Open in Studio ↗"])

  const openBtn = el("button", { className: "btn btn-primary" }, ["Open project"])
  const createBtn = el("button", { className: "btn" }, ["Create new project"])

  const connectionPanel = el("section", { className: "panel" }, [
    el("h2", {}, ["1 · Project"]),
    el("p", { className: "hint" }, [
      "Paste a project URL from beta.audiotool.com, or create a fresh one.",
    ]),
    el("div", { className: "row" }, [projectInput, openBtn, createBtn]),
    dawLink,
  ])

  // ---- Generation controls ------------------------------------------------
  const maqamSelect = el(
    "select",
    { className: "input" },
    MAQAMAT.map((m) => el("option", { value: m.id, textContent: m.label })),
  )
  const tonicSelect = el(
    "select",
    { className: "input" },
    TONICS.map((tn) => el("option", { value: String(tn.midi), textContent: tn.name })),
  )
  tonicSelect.value = "62" // D
  const barsInput = el("input", { className: "input small", type: "number", value: "8", min: "1", max: "64" })
  const tempoInput = el("input", { className: "input small", type: "number", value: "100", min: "40", max: "240" })

  const generateBtn = el("button", { className: "btn btn-primary", disabled: true }, ["Generate ensemble"])
  const regenBtn = el("button", { className: "btn", disabled: true }, ["Regenerate phrases"])
  const clearBtn = el("button", { className: "btn btn-ghost", disabled: true }, ["Clear"])

  const controlsPanel = el("section", { className: "panel disabled", id: "controls" }, [
    el("h2", {}, ["2 · Composition"]),
    el("div", { className: "grid-controls" }, [
      labeled("Maqam (scale)", maqamSelect),
      labeled("Tonic", tonicSelect),
      labeled("Bars", barsInput),
      labeled("Tempo (BPM)", tempoInput),
    ]),
    el("div", { className: "row" }, [generateBtn, regenBtn, clearBtn]),
  ])

  // ---- Channel strips -----------------------------------------------------
  const channelsWrap = el("div", { className: "channels" }, [])
  const channelControls = new Map<LevantineInstrumentId, { level: HTMLInputElement; pan: HTMLInputElement; mute: HTMLInputElement }>()

  for (const id of INSTRUMENT_ORDER) {
    const def = INSTRUMENTS[id]
    const level = el("input", { className: "slider", type: "range", min: "0", max: "100", value: String(Math.round(def.defaultLevel * 100)) })
    const pan = el("input", { className: "slider", type: "range", min: "-100", max: "100", value: String(Math.round(def.defaultPan * 100)) })
    const mute = el("input", { type: "checkbox" })

    const levelVal = el("span", { className: "val" }, [`${Math.round(def.defaultLevel * 100)}`])
    const panVal = el("span", { className: "val" }, [panLabel(def.defaultPan)])

    level.oninput = () => {
      levelVal.textContent = level.value
      void engine?.setLevel(id, Number(level.value) / 100)
    }
    pan.oninput = () => {
      const p = Number(pan.value) / 100
      panVal.textContent = panLabel(p)
      void engine?.setPan(id, p)
    }
    mute.onchange = () => {
      card.classList.toggle("muted", mute.checked)
      void engine?.setMuted(id, mute.checked)
    }

    channelControls.set(id, { level, pan, mute })

    const dot = el("span", { className: "dot" })
    dot.style.background = def.color

    const card = el("div", { className: "channel" }, [
      el("div", { className: "channel-head" }, [
        dot,
        el("div", {}, [
          el("div", { className: "channel-name" }, [def.label]),
          el("div", { className: "channel-blurb" }, [def.blurb]),
        ]),
        el("label", { className: "mute" }, [mute, "mute"]),
      ]),
      el("div", { className: "knob" }, [
        el("div", { className: "knob-label" }, ["Level (dynamics)", levelVal]),
        level,
      ]),
      el("div", { className: "knob" }, [
        el("div", { className: "knob-label" }, ["Pan", panVal]),
        pan,
      ]),
    ])
    // Tag the card with the accent color for styling.
    card.style.setProperty("--accent", def.color)
    channelsWrap.append(card)
  }

  const channelsPanel = el("section", { className: "panel disabled" }, [
    el("h2", {}, ["3 · Mix"]),
    el("p", { className: "hint" }, ["Live faders — each channel mixes into the master."]),
    channelsWrap,
  ])

  // ---- Header -------------------------------------------------------------
  const header = el("header", { className: "topbar" }, [
    el("div", { className: "brand" }, [
      el("span", { className: "brand-mark" }, ["♭"]),
      el("div", {}, [
        el("div", { className: "brand-title" }, ["Levantine Generator"]),
        el("div", { className: "brand-sub" }, ["Audiotool Nexus"]),
      ]),
    ]),
    el("div", { className: "user" }, [
      el("span", {}, [`@${at.userName}`]),
      el("button", { className: "btn btn-ghost", onclick: () => at.logout() }, ["Log out"]),
    ]),
  ])

  app.replaceChildren(
    el("div", { className: "shell app" }, [
      header,
      el("div", { className: "layout" }, [
        el("div", { className: "left" }, [connectionPanel, controlsPanel]),
        channelsPanel,
      ]),
      status,
    ]),
  )

  // ---- Wiring -------------------------------------------------------------
  function readConfig(seed: number): GeneratorConfig {
    return {
      maqamId: maqamSelect.value,
      tonicMidi: Number(tonicSelect.value),
      bars: clampInt(barsInput.value, 1, 64, 8),
      tempoBpm: clampInt(tempoInput.value, 40, 240, 100),
      seed,
    }
  }

  function enableGeneration(on: boolean) {
    controlsPanel.classList.toggle("disabled", !on)
    channelsPanel.classList.toggle("disabled", !on)
    generateBtn.disabled = !on
  }

  async function openProject(target: string) {
    if (!target.trim()) {
      setStatus("Enter a project URL first.")
      return
    }
    try {
      busy(true)
      setStatus("Opening project…")
      if (nexus) await nexus.stop().catch(() => {})
      nexus = await at.open(target.trim())
      await nexus.start()
      localStorage.setItem(PROJECT_KEY, nexus.dawUrl)
      engine = new LevantineEngine(at, nexus, setStatus)
      dawLink.textContent = "Open in Studio ↗"
      ;(dawLink as HTMLAnchorElement).href = nexus.dawUrl
      dawLink.classList.remove("hidden")
      enableGeneration(true)
      setStatus("Project open. Configure the composition and generate.")
    } catch (e) {
      setStatus(`Could not open project: ${errMsg(e)}`)
    } finally {
      busy(false)
    }
  }

  openBtn.onclick = () => void openProject(projectInput.value)

  createBtn.onclick = async () => {
    try {
      busy(true)
      setStatus("Creating a new project…")
      const res = await at.projects.createProject({
        project: { displayName: "Levantine Ensemble" },
      })
      if (res instanceof Error) throw res
      const name = res.project?.name
      if (!name) throw new Error("No project name returned.")
      projectInput.value = name
      await openProject(name)
    } catch (e) {
      setStatus(`Could not create project: ${errMsg(e)}`)
      busy(false)
    }
  }

  let seed = Math.floor(Math.random() * 1e9)

  generateBtn.onclick = async () => {
    if (!engine) return
    try {
      busy(true)
      // Reset live faders to defaults to match a fresh build.
      for (const id of INSTRUMENT_ORDER) {
        const c = channelControls.get(id)!
        c.level.value = String(Math.round(INSTRUMENTS[id].defaultLevel * 100))
        c.level.dispatchEvent(new Event("input"))
        c.pan.value = String(Math.round(INSTRUMENTS[id].defaultPan * 100))
        c.pan.dispatchEvent(new Event("input"))
        c.mute.checked = false
        c.mute.dispatchEvent(new Event("change"))
      }
      await engine.buildEnsemble(readConfig(seed))
      regenBtn.disabled = false
      clearBtn.disabled = false
    } catch (e) {
      setStatus(`Generation failed: ${errMsg(e)}`)
    } finally {
      busy(false)
    }
  }

  regenBtn.onclick = async () => {
    if (!engine) return
    try {
      busy(true)
      seed = Math.floor(Math.random() * 1e9)
      await engine.regenerate(readConfig(seed))
    } catch (e) {
      setStatus(`Regeneration failed: ${errMsg(e)}`)
    } finally {
      busy(false)
    }
  }

  clearBtn.onclick = async () => {
    if (!engine) return
    try {
      busy(true)
      await engine.clear()
      regenBtn.disabled = true
      clearBtn.disabled = true
    } catch (e) {
      setStatus(`Clear failed: ${errMsg(e)}`)
    } finally {
      busy(false)
    }
  }

  function busy(on: boolean) {
    document.body.classList.toggle("busy", on)
    for (const b of [openBtn, createBtn, generateBtn, regenBtn, clearBtn]) {
      ;(b as HTMLButtonElement).classList.toggle("loading", on)
    }
  }
}

function labeled(label: string, control: Node): HTMLElement {
  return el("label", { className: "field" }, [el("span", { className: "field-label" }, [label]), control])
}

function panLabel(p: number): string {
  if (Math.abs(p) < 0.02) return "C"
  const side = p < 0 ? "L" : "R"
  return `${side}${Math.round(Math.abs(p) * 100)}`
}

function clampInt(v: string, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(v))
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

main().catch((e) => {
  app.replaceChildren(
    el("div", { className: "shell" }, [
      el("div", { className: "hero" }, [
        el("h1", {}, ["Something went wrong"]),
        el("p", { className: "error" }, [errMsg(e)]),
      ]),
    ]),
  )
})
