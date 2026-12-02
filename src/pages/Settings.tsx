import { useSyncExternalStore } from "react";
import { ExternalLink, Globe, LogOut, Maximize2, Play, Settings as SettingsIcon, Volume2, VolumeX } from "lucide-react";
import { authService } from "../lib/firebaseService";
import { sound, SOUND_KINDS } from "../lib/sound";
import { GAME_SIZE_MAX, gameSize, useGameSize, useGameSizeMin } from "../lib/gameSize";

/** Shrink the play area (main game and arcade). Each side has a minimum. */
function GameSizeSettings() {
    const size = useGameSize();
    // phones can't shrink as far as big screens
    const min = useGameSizeMin();
    const fill = (v: number) => `${((v - min) / (GAME_SIZE_MAX - min)) * 100}%`;
    const slider = (key: "width" | "height", label: string) => (
        <div className="settings-row">
            <div className="settings-text"><b>{label}</b></div>
            <div className="volume">
                <input
                    className="volume-slider"
                    type="range"
                    min={min}
                    max={GAME_SIZE_MAX}
                    step={5}
                    value={size[key]}
                    style={{ "--val": fill(size[key]) } as React.CSSProperties}
                    onChange={e => gameSize.set({ [key]: Number(e.target.value) })}
                    aria-label={`Play area ${label.toLowerCase()}`}
                />
                <span className="volume-value">{size[key]}%</span>
            </div>
        </div>
    );
    const changed = size.width !== GAME_SIZE_MAX || size.height !== GAME_SIZE_MAX;
    return (
        <section className="card settings-card">
            <div className="settings-row settings-master">
                <span className="settings-icon"><Maximize2 size={20} /></span>
                <div className="settings-text">
                    <b>Play area size</b>
                    <span className="muted small">Make the game area smaller (down to {min}% on this screen; bigger screens can go smaller). Used in the game and the arcade.</span>
                </div>
            </div>
            <div className="size-preview" aria-hidden>
                <div className="size-preview-area" style={{ width: `${size.width}%`, height: `${size.height}%` }}>
                    <span className="size-preview-dot" />
                </div>
            </div>
            {slider("width", "Width")}
            {slider("height", "Height")}
            <div className="settings-footer">
                <button className="btn ghost small" disabled={!changed} onClick={() => gameSize.reset()}>Full size</button>
            </div>
        </section>
    );
}

function Toggle({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label={label}
            disabled={disabled}
            className={`toggle ${on ? "on" : ""}`}
            onClick={() => onChange(!on)}
        >
            <span className="toggle-knob" />
        </button>
    );
}

export default function Settings() {
    const s = useSyncExternalStore(sound.subscribe, sound.getSettings);

    return (
        <div className="page">
            <h1 className="page-title settings-title"><SettingsIcon size={26} /> Settings</h1>

            <section className="card settings-card">
                <div className="settings-row settings-master">
                    <span className="settings-icon">{s.enabled ? <Volume2 size={20} /> : <VolumeX size={20} />}</span>
                    <div className="settings-text">
                        <b>Sound</b>
                        <span className="muted small">Turn every sound on or off.</span>
                    </div>
                    <Toggle on={s.enabled} onChange={v => sound.setEnabled(v)} label="All sounds" />
                </div>

                <div className={`settings-row ${s.enabled ? "" : "disabled"}`}>
                    <div className="settings-text">
                        <b>Volume</b>
                    </div>
                    <div className="volume">
                        <input
                            className="volume-slider"
                            type="range"
                            min={0}
                            max={100}
                            value={Math.round(s.volume * 100)}
                            style={{ "--val": `${Math.round(s.volume * 100)}%` } as React.CSSProperties}
                            disabled={!s.enabled}
                            onChange={e => sound.setVolume(Number(e.target.value) / 100)}
                            onPointerUp={() => sound.preview("hit")}
                            onKeyUp={() => sound.preview("hit")}
                            aria-label="Volume"
                        />
                        <span className="volume-value">{Math.round(s.volume * 100)}%</span>
                    </div>
                </div>
            </section>

            <section className="card settings-card">
                <h2>Sounds</h2>
                {SOUND_KINDS.map(k => {
                    const on = s.kinds[k.kind];
                    return (
                        <div key={k.kind} className={`settings-row ${s.enabled ? "" : "disabled"}`}>
                            <div className="settings-text">
                                <b>{k.label}</b>
                                <span className="muted small">{k.description}</span>
                            </div>
                            <button
                                className="icon-btn"
                                title="Preview"
                                aria-label={`Preview ${k.label}`}
                                disabled={!s.enabled || !on}
                                onClick={() => sound.preview(k.kind)}
                            >
                                <Play size={14} />
                            </button>
                            <Toggle
                                on={on}
                                disabled={!s.enabled}
                                label={k.label}
                                onChange={v => {
                                    sound.setKind(k.kind, v);
                                    if (v) sound.preview(k.kind);
                                }}
                            />
                        </div>
                    );
                })}
                <div className="settings-footer">
                    <button className="btn ghost small" onClick={() => sound.reset()}>Reset to defaults</button>
                </div>
            </section>
            <GameSizeSettings />
            <p className="muted small center">Settings are saved on this device.</p>

            <section className="card settings-card">
                <div className="settings-row">
                    <div className="settings-text">
                        <b>Account</b>
                        <span className="muted small">Sign out of Clicky on this device.</span>
                    </div>
                    <button className="btn small" onClick={() => authService.logout()}><LogOut size={14} /> Log out</button>
                </div>
            </section>

            <section className="card settings-card">
                <a
                    className="settings-row settings-link-row"
                    href="https://plainforge.vercel.app"
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    <span className="settings-icon"><Globe size={20} /></span>
                    <div className="settings-text">
                        <b>PlainForge</b>
                        <span className="muted small">Visit our website: plainforge.vercel.app</span>
                    </div>
                    <ExternalLink size={16} className="muted" />
                </a>
            </section>
        </div>
    );
}
