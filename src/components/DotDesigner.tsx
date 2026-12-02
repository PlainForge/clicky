import { useState } from "react";
import { X } from "lucide-react";
import type { DotDesign, DotPattern, DotShadow } from "../lib/cosmetics";
import type { UserCustom } from "../lib/types";
import { cosmeticService, friendlyError } from "../lib/firebaseService";
import DotSkin from "./DotSkin";
import Portal from "./Portal";

const PATTERNS: { id: DotPattern; label: string }[] = [
    { id: "solid", label: "Solid" },
    { id: "gradient", label: "Gradient" },
    { id: "radial", label: "Radial" },
    { id: "stripes", label: "Stripes" },
    { id: "checker", label: "Checker" },
    { id: "dots", label: "Dots" },
];
const BORDER_STYLES: DotDesign["borderStyle"][] = ["solid", "dashed", "dotted", "double"];
const SHADOWS: { id: DotShadow; label: string }[] = [
    { id: "none", label: "None" },
    { id: "soft", label: "Soft" },
    { id: "glow", label: "Glow" },
];

interface Props {
    uid: string;
    slot: "dot" | "red";
    custom: UserCustom;
    onClose: () => void;
    onSaved: () => void;
}

export default function DotDesigner({ uid, slot, custom, onClose, onSaved }: Props) {
    const [d, setD] = useState<DotDesign>(custom[slot]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const set = (patch: Partial<DotDesign>) => setD(x => ({ ...x, ...patch }));
    const preview: UserCustom = { ...custom, [slot]: d };
    const isRed = slot === "red";

    const save = async () => {
        setBusy(true);
        setError("");
        try {
            await cosmeticService.saveDesign(uid, slot, d);
            onSaved();
            onClose();
        } catch (err) {
            setError(friendlyError(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <Portal>
        <div className="modal-backdrop" onClick={onClose}>
            <div className="modal card wide designer" onClick={e => e.stopPropagation()}>
                <button type="button" className="icon-btn modal-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
                <h2>{isRed ? "Red dot designer" : "Dot designer"}</h2>

                <div className="designer-preview">
                    {[22, 44, 80].map(size => (
                        <div key={size} className="designer-dot" style={{ width: size, height: size }}>
                            <DotSkin slot={slot} id={`${slot}:custom`} custom={preview} />
                        </div>
                    ))}
                </div>
                {isRed && <p className="muted small center">The red glow always stays on, so everyone knows which dot to avoid.</p>}

                <div className="designer-grid">
                    <label className="field color-field"><span>Main color</span>
                        <input type="color" value={d.fill} onChange={e => set({ fill: e.target.value })} />
                    </label>
                    <label className="field color-field"><span>Second color</span>
                        <input type="color" value={d.fill2} onChange={e => set({ fill2: e.target.value })} disabled={d.pattern === "solid"} />
                    </label>
                </div>

                <div className="field">
                    <span>Pattern</span>
                    <div className="segmented">
                        {PATTERNS.map(p => (
                            <button key={p.id} type="button" className={d.pattern === p.id ? "active" : ""} onClick={() => set({ pattern: p.id })}>{p.label}</button>
                        ))}
                    </div>
                </div>

                <div className="designer-grid">
                    <label className="field color-field"><span>Border color</span>
                        <input type="color" value={d.borderColor} onChange={e => set({ borderColor: e.target.value })} disabled={d.borderWidth === 0} />
                    </label>
                    <label className="field"><span>Border width · {d.borderWidth}px</span>
                        <input
                            className="volume-slider"
                            type="range" min={0} max={8} value={d.borderWidth}
                            style={{ "--val": `${(d.borderWidth / 8) * 100}%` } as React.CSSProperties}
                            onChange={e => set({ borderWidth: Number(e.target.value) })}
                        />
                    </label>
                </div>

                <div className="field">
                    <span>Border style</span>
                    <div className="segmented">
                        {BORDER_STYLES.map(s => (
                            <button key={s} type="button" disabled={d.borderWidth === 0} className={d.borderStyle === s ? "active" : ""} onClick={() => set({ borderStyle: s })}>
                                {s[0].toUpperCase() + s.slice(1)}
                            </button>
                        ))}
                    </div>
                </div>

                {!isRed && (
                    <div className="designer-grid">
                        <div className="field">
                            <span>Shadow</span>
                            <div className="segmented">
                                {SHADOWS.map(s => (
                                    <button key={s.id} type="button" className={d.shadow === s.id ? "active" : ""} onClick={() => set({ shadow: s.id })}>{s.label}</button>
                                ))}
                            </div>
                        </div>
                        <label className="field color-field"><span>Shadow color</span>
                            <input type="color" value={d.shadowColor} onChange={e => set({ shadowColor: e.target.value })} disabled={d.shadow === "none"} />
                        </label>
                    </div>
                )}

                {error && <p className="error">{error}</p>}
                <div className="modal-buttons">
                    <button className="btn ghost" onClick={onClose}>Cancel</button>
                    <button className="btn primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save & wear"}</button>
                </div>
            </div>
        </div>
        </Portal>
    );
}
