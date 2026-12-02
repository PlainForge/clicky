import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { Check, ChevronLeft, ChevronRight, Clock, Lock, Palette, ShoppingBag, Upload } from "lucide-react";
import { useMain } from "../contexts/MainContext";
import { cosmeticService, friendlyError, ICON_PRICE, shopService, userService } from "../lib/firebaseService";
import { MAX_WHITE_DOTS, MULTI_SLOTS, multiLeft, POWERUPS, powerupMsLeft } from "../lib/shop";
import { SHOP_BORDERS, type BorderPreset } from "../lib/borders";
import { cursorCss, cursorSvgUrl, itemsFor, type ShopItem, type Slot } from "../lib/cosmetics";
import { AVATAR_ICONS, ICON_BACKGROUNDS, ICON_COLORS, encodeAvatarIcon, parseAvatarIcon } from "../lib/avatarIcons";
import { formatDuration } from "../lib/format";
import { useConfirm } from "../lib/useConfirm";
import { useScoreSync } from "../lib/useScoreSync";
import { sound } from "../lib/sound";
import type { UserDoc } from "../lib/types";
import Avatar from "../components/Avatar";
import Points from "../components/Points";
import PowerupIcon from "../components/PowerupIcon";
import DotSkin from "../components/DotSkin";
import DotDesigner from "../components/DotDesigner";
import ArenaBackground from "../game/ArenaBackground";
import ProfileBanner from "../components/ProfileBanner";

type Tab = "powerups" | "icons" | "borders" | "banner" | "cursor" | "dot" | "red" | "bg";
const TABS: { id: Tab; label: string }[] = [
    { id: "powerups", label: "Power-ups" },
    { id: "icons", label: "Icons" },
    { id: "borders", label: "Borders" },
    { id: "banner", label: "Banners" },
    { id: "cursor", label: "Cursors" },
    { id: "dot", label: "Dots" },
    { id: "red", label: "Red dots" },
    { id: "bg", label: "Backgrounds" },
];

type Act = (key: string, fn: () => Promise<unknown>, success: string, purchase?: boolean) => Promise<void>;
type ConfirmBuy = (name: string, price: number, preview?: React.ReactNode) => Promise<boolean>;

export default function Shop() {
    const { userData } = useMain();
    const { pending } = useScoreSync();
    const [params, setParams] = useSearchParams();
    const tab = (TABS.some(t => t.id === params.get("tab")) ? params.get("tab") : "powerups") as Tab;
    const [busy, setBusy] = useState<string | null>(null);
    const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
    const [designing, setDesigning] = useState<"dot" | "red" | null>(null);
    const [confirmDialog, ask] = useConfirm();
    const tabsRef = useRef<HTMLDivElement>(null);
    const tabIndex = TABS.findIndex(t => t.id === tab);

    // Keep the selected tab visible in the scrollable tab row
    useEffect(() => {
        const row = tabsRef.current;
        const active = row?.querySelector<HTMLElement>(".shop-tab.active");
        if (!row || !active) return;
        // scroll only the tab row (not the page) so the selected tab sits in the middle
        row.scrollTo({ left: active.offsetLeft - (row.clientWidth - active.offsetWidth) / 2, behavior: "smooth" });
    }, [tab]);

    if (!userData) return null;

    const goTo = (i: number) => {
        const next = TABS[Math.min(TABS.length - 1, Math.max(0, i))];
        setMsg(null);
        setParams({ tab: next.id }, { replace: true });
    };

    const act: Act = async (key, fn, success, purchase = false) => {
        setBusy(key);
        setMsg(null);
        try {
            await fn();
            if (purchase) sound.purchase();
            setMsg({ text: success, error: false });
        } catch (err) {
            setMsg({ text: friendlyError(err), error: true });
        } finally {
            setBusy(null);
        }
    };

    const confirmBuy: ConfirmBuy = (name, price, preview) => ask({
        title: `Buy ${name}?`,
        message: (
            <>
                {preview && <div className="confirm-preview">{preview}</div>}
                <p>This costs <b>{price.toLocaleString()} points</b>. You'll have <b>{(userData.points - price).toLocaleString()}</b> left.</p>
            </>
        ),
        confirmLabel: "Buy",
        danger: false,
    });

    return (
        <div className="page shop">
            <div className="shop-head">
                <h1 className="page-title"><ShoppingBag size={26} /> Shop</h1>
                <div className="shop-balance">
                    <span className="muted small">Your points</span>
                    <b><Points value={userData.points} interactive={false} /></b>
                </div>
            </div>

            <div className="shop-tabs-wrap">
                <button
                    className="shop-tab-arrow"
                    onClick={() => goTo(tabIndex - 1)}
                    disabled={tabIndex <= 0}
                    aria-label={tabIndex > 0 ? `Previous: ${TABS[tabIndex - 1].label}` : "Previous tab"}
                    title={tabIndex > 0 ? TABS[tabIndex - 1].label : undefined}
                >
                    <ChevronLeft size={18} />
                </button>
                <div ref={tabsRef} className="shop-tabs" role="tablist">
                    {TABS.map((t, i) => (
                        <button
                            key={t.id}
                            role="tab"
                            aria-selected={tab === t.id}
                            className={`shop-tab ${tab === t.id ? "active" : ""}`}
                            onClick={() => goTo(i)}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>
                <button
                    className="shop-tab-arrow"
                    onClick={() => goTo(tabIndex + 1)}
                    disabled={tabIndex >= TABS.length - 1}
                    aria-label={tabIndex < TABS.length - 1 ? `Next: ${TABS[tabIndex + 1].label}` : "Next tab"}
                    title={tabIndex < TABS.length - 1 ? TABS[tabIndex + 1].label : undefined}
                >
                    <ChevronRight size={18} />
                </button>
            </div>

            {pending > 0 && <p className="muted small">Saving your latest clicks… your balance will update in a moment.</p>}
            {msg && <p className={msg.error ? "error" : "info"}>{msg.text}</p>}

            <div key={tab} className="tab-panel">
            {tab === "powerups" && <PowerupsTab user={userData} busy={busy} act={act} />}
            {tab === "icons" && <IconsTab user={userData} busy={busy} act={act} />}
            {tab === "borders" && <BordersTab user={userData} busy={busy} act={act} confirmBuy={confirmBuy} />}
            {(tab === "cursor" || tab === "dot" || tab === "red" || tab === "bg" || tab === "banner") && (
                <CosmeticsTab key={tab} slot={tab} user={userData} busy={busy} act={act} confirmBuy={confirmBuy} onDesign={setDesigning} />
            )}
            </div>

            {designing && (
                <DotDesigner
                    uid={userData.uid}
                    slot={designing}
                    custom={userData.custom}
                    onClose={() => setDesigning(null)}
                    onSaved={() => setMsg({ text: "Design saved and equipped.", error: false })}
                />
            )}
            {confirmDialog}
        </div>
    );
}

/* ------------------------------------------------------------------ */

function PowerupsTab({ user, busy, act }: { user: UserDoc; busy: string | null; act: Act }) {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const t = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(t);
    }, []);
    return (
        <section>
            <p className="muted small">Each lasts 1 minute. Buy again to add another minute, so they stack. Extra dots stack up to 5 white dots, each with its own minute.</p>
            <div className="powerup-grid">
                {POWERUPS.map(p => {
                    const left = powerupMsLeft(user, p.id, now);
                    const isMulti = p.id === "multi";
                    const extra = isMulti ? multiLeft(user, now).length : 0;
                    const full = isMulti && extra >= MULTI_SLOTS.length;
                    return (
                        <div key={p.id} className={`card powerup-card ${left > 0 ? "active" : ""} ${p.id === "double" ? "premium" : ""}`}>
                            <div className="powerup-top">
                                <span className="powerup-icon"><PowerupIcon id={p.id} /></span>
                                {left > 0 && <span className="chip"><Clock size={12} /> {formatDuration(left)}</span>}
                                {isMulti && <span className="chip">{1 + extra}/{MAX_WHITE_DOTS} dots</span>}
                            </div>
                            <b>{p.name}</b>
                            <p className="muted small">{p.description}</p>
                            <button
                                className="btn primary small"
                                disabled={user.points < p.price || busy === p.id || full}
                                onClick={() => act(p.id, () => shopService.buyPowerup(user, p.id),
                                    isMulti ? `Extra dot added! ${2 + extra} white dots for 1 minute.` : `${p.name} ${left > 0 ? "extended" : "activated"}! +1 minute.`, true)}
                            >
                                {busy === p.id ? "Buying…" : full ? "Max 5 dots" : <>{isMulti ? (extra ? "+1 dot" : "Buy") : left > 0 ? "+1 min" : "Buy"} · {p.price.toLocaleString()}</>}
                            </button>
                        </div>
                    );
                })}
            </div>
        </section>
    );
}

/* ------------------------------------------------------------------ */

function IconsTab({ user, busy, act }: { user: UserDoc; busy: string | null; act: Act }) {
    const current = parseAvatarIcon(user.avatarIcon);
    const [icon, setIcon] = useState(current?.icon ?? "cat");
    const [color, setColor] = useState(current?.color ?? ICON_COLORS[0]);
    const [bg, setBg] = useState(current?.bg ?? ICON_BACKGROUNDS[0]);
    const value = encodeAvatarIcon({ icon, color, bg });
    const wearing = !user.avatarUrl && user.avatarIcon === value;
    const isNew = value !== user.avatarIcon;

    return (
        <section>
            <p className="muted small">
                Use an icon as your profile picture instead of a photo or your initials. Changing to a new icon costs <b>{ICON_PRICE} points</b>.
                You can still upload a photo from your profile.
            </p>
            <div className="card icon-builder">
                <div className="icon-builder-preview">
                    <Avatar name={user.displayName} icon={value} border={user.border} size={96} />
                    <button
                        className="btn primary"
                        disabled={wearing || busy === "icon" || (isNew && user.points < ICON_PRICE)}
                        onClick={() => act("icon", () => userService.setAvatarIcon(user, value), "Profile icon updated!", isNew)}
                    >
                        {wearing ? <><Check size={16} /> Using this icon</>
                            : busy === "icon" ? "Saving…"
                            : isNew ? `Use this icon · ${ICON_PRICE} pts` : "Use this icon"}
                    </button>
                    {user.avatarIcon && (
                        <button
                            className="btn ghost small"
                            disabled={busy === "icon"}
                            onClick={() => act("icon", () => userService.updateProfileFields(user.uid, { avatarIcon: "" }), "Icon removed.")}
                        >
                            Remove icon
                        </button>
                    )}
                </div>
                <div className="icon-builder-options">
                    <div className="field">
                        <span>Icon</span>
                        <div className="icon-grid">
                            {Object.entries(AVATAR_ICONS).map(([id, Icon]) => (
                                <button key={id} type="button" className={`icon-choice ${icon === id ? "selected" : ""}`} onClick={() => setIcon(id)} aria-label={id} title={id}>
                                    <Icon size={20} />
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="field">
                        <span>Icon color</span>
                        <div className="swatches">
                            {ICON_COLORS.map(c => (
                                <button key={c} type="button" className={`swatch ${color === c ? "selected" : ""}`} style={{ background: c }} onClick={() => setColor(c)} aria-label={c} />
                            ))}
                            <input type="color" className="swatch-custom" value={color} onChange={e => setColor(e.target.value)} aria-label="Custom icon color" />
                        </div>
                    </div>
                    <div className="field">
                        <span>Background</span>
                        <div className="swatches">
                            {ICON_BACKGROUNDS.map(c => (
                                <button key={c} type="button" className={`swatch ${bg === c ? "selected" : ""}`} style={{ background: c }} onClick={() => setBg(c)} aria-label={c} />
                            ))}
                            <input type="color" className="swatch-custom" value={bg} onChange={e => setBg(e.target.value)} aria-label="Custom background color" />
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}

/* ------------------------------------------------------------------ */

function BordersTab({ user, busy, act, confirmBuy }: { user: UserDoc; busy: string | null; act: Act; confirmBuy: ConfirmBuy }) {
    const buy = async (b: BorderPreset) => {
        const ok = await confirmBuy(`${b.name} border`, b.price!,
            <Avatar url={user.avatarUrl} icon={user.avatarIcon} name={user.displayName} border={b.id} size={72} />);
        if (ok) await act(b.id, () => shopService.buyBorder(user, b.id), `${b.name} border bought!`, true);
    };
    return (
        <section>
            <p className="muted small">Show off on your profile and the leaderboards. Once bought, they're yours forever.</p>
            <div className="shop-item-grid">
                {SHOP_BORDERS.map(b => (
                    <div key={b.id} className={`card shop-item ${user.ownedBorders.includes(b.id) ? "owned" : ""}`}>
                        <div className="shop-item-preview">
                            <Avatar url={user.avatarUrl} icon={user.avatarIcon} name={user.displayName} border={b.id} size={64} />
                        </div>
                        <b className="shop-item-name">{b.name}</b>
                        <div className="shop-item-actions">
                            <ItemButton
                                owned={user.ownedBorders.includes(b.id)}
                                equipped={user.border === b.id}
                                price={b.price!}
                                points={user.points}
                                busy={busy === b.id}
                                onBuy={() => buy(b)}
                                onEquip={() => act(b.id, () => userService.updateProfileFields(user.uid, { border: b.id }), `${b.name} equipped.`)}
                            />
                        </div>
                    </div>
                ))}
            </div>
        </section>
    );
}

/* ------------------------------------------------------------------ */

const SLOT_INTRO: Record<Slot, string> = {
    cursor: "Your cursor in the play area. (Phones and tablets don't show a cursor.) Hover a tile to try it.",
    dot: "How the white dot looks. Points stay the same whatever it looks like.",
    red: "How the red dot looks. It always keeps a red glow so you know to avoid it.",
    bg: "The background of the play area.",
    banner: "The banner across the top of your profile.",
};

function CosmeticsTab({ slot, user, busy, act, confirmBuy, onDesign }: {
    slot: Slot; user: UserDoc; busy: string | null; act: Act; confirmBuy: ConfirmBuy;
    onDesign: (s: "dot" | "red") => void;
}) {
    const fileRef = useRef<HTMLInputElement>(null);
    const uploadUrl = user.custom[`${slot}Url` as const];

    const buy = async (it: ShopItem) => {
        const ok = await confirmBuy(it.name, it.price, <ItemPreview item={it} user={user} size={88} />);
        if (ok) await act(it.id, () => cosmeticService.buy(user, it.id), `${it.name} bought!`, true);
    };

    const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;
        await act(`${slot}:upload`, () => cosmeticService.upload(user.uid, slot, file), "Uploaded and equipped!");
    };

    return (
        <section>
            <p className="muted small">{SLOT_INTRO[slot]}</p>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
            <div className="shop-item-grid">
                {itemsFor(slot).map(it => {
                    const owned = it.price === 0 || user.ownedItems.includes(it.id);
                    const equipped = user.equipped[slot] === it.id;
                    // an upload item can only be worn once an image has been uploaded
                    const showMainButton = !(owned && it.kind === "upload" && !uploadUrl);
                    return (
                        <div key={it.id} className={`card shop-item ${owned ? "owned" : ""} ${it.kind !== "preset" ? "special" : ""}`}>
                            <div className="shop-item-preview"><ItemPreview item={it} user={user} size={64} /></div>
                            <b className="shop-item-name">{it.name}</b>
                            {/* fixed-height area so every card lines up, with or without a description/tag */}
                            <div className="shop-item-body">
                                {it.description && <p className="muted small shop-item-desc" title={it.description}>{it.description}</p>}
                                {(it.interactive || it.animated) && <span className="tag">{it.interactive ? "Interactive" : "Animated"}</span>}
                            </div>

                            <div className="shop-item-actions">
                            {owned && it.kind === "custom" && (
                                <button className="btn small" onClick={() => onDesign(slot as "dot" | "red")}><Palette size={14} /> Customize</button>
                            )}
                            {owned && it.kind === "upload" && (
                                <button className="btn small" disabled={busy === it.id} onClick={() => fileRef.current?.click()}>
                                    <Upload size={14} /> {busy === it.id ? "Uploading…" : uploadUrl ? "Change image" : "Upload image"}
                                </button>
                            )}
                            {showMainButton && (
                                <ItemButton
                                    owned={owned}
                                    equipped={equipped}
                                    price={it.price}
                                    points={user.points}
                                    busy={busy === it.id}
                                    onBuy={() => buy(it)}
                                    onEquip={() => act(it.id, () => cosmeticService.equip(user.uid, slot, it.id), `${it.name} equipped.`)}
                                />
                            )}
                            </div>
                        </div>
                    );
                })}
            </div>
        </section>
    );
}

function ItemPreview({ item, user, size }: { item: ShopItem; user: UserDoc; size: number }) {
    const name = item.id.split(":")[1];
    if (item.slot === "dot" || item.slot === "red") {
        const missingUpload = name === "upload" && !(item.slot === "dot" ? user.custom.dotUrl : user.custom.redUrl);
        return (
            <div className="preview-stage" style={{ width: size * 1.6, height: size }}>
                <div className="preview-dot" style={{ width: size * 0.55, height: size * 0.55 }}>
                    <DotSkin slot={item.slot} id={item.id} custom={user.custom} />
                </div>
                {missingUpload && <Upload className="preview-hint" size={18} />}
            </div>
        );
    }
    if (item.slot === "banner") {
        return (
            <div className="preview-stage" style={{ width: size * 1.6, height: size }}>
                <ProfileBanner id={item.id} uploadUrl={user.custom.bannerUrl} className="banner-fill" />
                {name === "upload" && !user.custom.bannerUrl && <Upload className="preview-hint" size={18} />}
            </div>
        );
    }
    if (item.slot === "bg") {
        return (
            <div className="preview-stage" style={{ width: size * 1.6, height: size }}>
                <ArenaBackground id={item.id} uploadUrl={user.custom.bgUrl} preview />
                {name === "upload" && !user.custom.bgUrl && <Upload className="preview-hint" size={18} />}
            </div>
        );
    }
    const img = name === "upload" ? user.custom.cursorUrl : cursorSvgUrl(name);
    return (
        <div className="preview-stage cursor-preview" style={{ width: size * 1.6, height: size, cursor: cursorCss(item.id, user.custom.cursorUrl) }}>
            {img ? <img src={img} alt="" width={32} height={32} draggable={false} /> : name === "upload" ? <Upload size={18} /> : <span className="muted small">Standard</span>}
        </div>
    );
}

function ItemButton({ owned, equipped, price, points, busy, onBuy, onEquip }: {
    owned: boolean; equipped: boolean; price: number; points: number; busy: boolean;
    onBuy: () => void; onEquip: () => void;
}) {
    if (equipped) return <span className="chip equipped-chip"><Check size={12} /> Equipped</span>;
    if (owned) return <button className="btn small" disabled={busy} onClick={onEquip}>Equip</button>;
    const afford = points >= price;
    return (
        <button className="btn primary small" disabled={!afford || busy} onClick={onBuy} title={afford ? "" : "Not enough points"}>
            {!afford && <Lock size={12} />} {busy ? "Buying…" : price.toLocaleString()}
        </button>
    );
}
