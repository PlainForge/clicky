import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Backpack, Check, Clock, Palette, ShoppingBag, Upload } from "lucide-react";
import { useMain } from "../contexts/MainContext";
import { cosmeticService, friendlyError, userService } from "../lib/firebaseService";
import { DEFAULT_ITEM, findItem, itemsFor, type ShopItem, type Slot } from "../lib/cosmetics";
import { SHOP_BORDERS } from "../lib/borders";
import { multiLeft, POWERUPS, powerupMsLeft } from "../lib/shop";
import { formatDuration } from "../lib/format";
import type { UserDoc } from "../lib/types";
import Avatar from "../components/Avatar";
import PowerupIcon from "../components/PowerupIcon";
import DotDesigner from "../components/DotDesigner";
import { ItemButton, ItemPreview } from "../components/ShopItem";

type Act = (key: string, fn: () => Promise<unknown>, success: string) => Promise<void>;

/** Cosmetic slots in the order they're shown, with the shop tab that sells them. */
const SLOTS: { slot: Slot; title: string }[] = [
    { slot: "dot", title: "White dots" },
    { slot: "red", title: "Red dots" },
    { slot: "bg", title: "Backgrounds" },
    { slot: "cursor", title: "Cursors" },
    { slot: "banner", title: "Banners" },
];

/** Everything you've bought in the shop, ready to equip. */
export default function Inventory() {
    const { userData } = useMain();
    const [busy, setBusy] = useState<string | null>(null);
    const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
    const [designing, setDesigning] = useState<"dot" | "red" | null>(null);

    if (!userData) return null;

    const act: Act = async (key, fn, success) => {
        setBusy(key);
        setMsg(null);
        try {
            await fn();
            setMsg({ text: success, error: false });
        } catch (err) {
            setMsg({ text: friendlyError(err), error: true });
        } finally {
            setBusy(null);
        }
    };

    const ownedItems = userData.ownedItems.map(findItem).filter((it): it is ShopItem => !!it);
    const ownedBorders = SHOP_BORDERS.filter(b => userData.ownedBorders.includes(b.id));
    const spent = ownedItems.reduce((n, it) => n + it.price, 0) + ownedBorders.reduce((n, b) => n + (b.price ?? 0), 0);

    return (
        <div className="page inventory">
            <h1 className="page-title"><Backpack size={26} /> Inventory</h1>

            <div className="inventory-summary">
                <div className="card inventory-stat"><span className="muted small">Items owned</span><b>{(ownedItems.length + ownedBorders.length).toLocaleString()}</b></div>
                <div className="card inventory-stat"><span className="muted small">Points spent</span><b>{spent.toLocaleString()}</b></div>
            </div>

            {msg && <p className={msg.error ? "error" : "info"}>{msg.text}</p>}

            <ActivePowerups user={userData} />

            <section className="inventory-section">
                <div className="inventory-section-head">
                    <h2>Borders</h2>
                    <Link to="/shop?tab=borders" className="btn ghost small"><ShoppingBag size={14} /> Shop</Link>
                </div>
                {ownedBorders.length === 0 ? (
                    <Empty text="No borders bought yet." tab="borders" />
                ) : (
                    <div className="shop-item-grid">
                        {ownedBorders.map(b => (
                            <div key={b.id} className="card shop-item owned">
                                <div className="shop-item-preview">
                                    <Avatar url={userData.avatarUrl} icon={userData.avatarIcon} name={userData.displayName} border={b.id} size={64} />
                                </div>
                                <b className="shop-item-name">{b.name}</b>
                                <div className="shop-item-actions">
                                    <ItemButton
                                        owned
                                        equipped={userData.border === b.id}
                                        price={0}
                                        points={userData.points}
                                        busy={busy === `border:${b.id}`}
                                        onBuy={() => {}}
                                        onEquip={() => act(`border:${b.id}`, () => userService.updateProfileFields(userData.uid, { border: b.id }), `${b.name} border equipped.`)}
                                    />
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </section>

            {SLOTS.map(({ slot, title }) => (
                <SlotSection
                    key={slot}
                    slot={slot}
                    title={title}
                    user={userData}
                    owned={ownedItems.filter(it => it.slot === slot)}
                    busy={busy}
                    act={act}
                    onDesign={setDesigning}
                />
            ))}

            {designing && (
                <DotDesigner
                    uid={userData.uid}
                    slot={designing}
                    custom={userData.custom}
                    onClose={() => setDesigning(null)}
                    onSaved={() => setMsg({ text: "Design saved and equipped.", error: false })}
                />
            )}
        </div>
    );
}

function Empty({ text, tab }: { text: string; tab: string }) {
    return (
        <div className="card inventory-empty">
            <span className="muted small">{text}</span>
            <Link to={`/shop?tab=${tab}`} className="btn small"><ShoppingBag size={14} /> Browse the shop</Link>
        </div>
    );
}

function ActivePowerups({ user }: { user: UserDoc }) {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const t = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(t);
    }, []);
    const active = POWERUPS.map(p => ({ p, left: powerupMsLeft(user, p.id, now) })).filter(x => x.left > 0);
    return (
        <section className="inventory-section">
            <div className="inventory-section-head">
                <h2>Active power-ups</h2>
                <Link to="/shop?tab=powerups" className="btn ghost small"><ShoppingBag size={14} /> Shop</Link>
            </div>
            {active.length === 0 ? (
                <p className="muted small">None running. Power-ups start as soon as you buy them and last a minute each.</p>
            ) : (
                <div className="inventory-active">
                    {active.map(({ p, left }) => (
                        <span key={p.id} className="chip">
                            <PowerupIcon id={p.id} size={14} />
                            {p.id === "multi" ? `${p.name} ×${multiLeft(user, now).length}` : p.name}
                            <Clock size={12} /> {formatDuration(left)}
                        </span>
                    ))}
                </div>
            )}
        </section>
    );
}

function SlotSection({ slot, title, user, owned, busy, act, onDesign }: {
    slot: Slot; title: string; user: UserDoc; owned: ShopItem[]; busy: string | null; act: Act;
    onDesign: (s: "dot" | "red") => void;
}) {
    const fileRef = useRef<HTMLInputElement>(null);
    const uploadUrl = user.custom[`${slot}Url` as const];
    const tab = slot;
    // the free default is always there, so you can switch back to it
    const items = [itemsFor(slot).find(it => it.id === DEFAULT_ITEM[slot])!, ...owned];

    const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;
        await act(`${slot}:upload`, () => cosmeticService.upload(user.uid, slot, file), "Uploaded and equipped!");
    };

    return (
        <section className="inventory-section">
            <div className="inventory-section-head">
                <h2>{title}</h2>
                <Link to={`/shop?tab=${tab}`} className="btn ghost small"><ShoppingBag size={14} /> Shop</Link>
            </div>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
            {owned.length === 0 && <Empty text={`No ${title.toLowerCase()} bought yet.`} tab={tab} />}
            <div className="shop-item-grid">
                {items.map(it => {
                    const equipped = user.equipped[slot] === it.id;
                    const needsUpload = it.kind === "upload" && !uploadUrl;
                    return (
                        <div key={it.id} className={`card shop-item owned ${it.kind !== "preset" ? "special" : ""}`}>
                            <div className="shop-item-preview"><ItemPreview item={it} user={user} size={64} /></div>
                            <b className="shop-item-name">{it.name}</b>
                            <div className="shop-item-actions">
                                {it.kind === "custom" && (
                                    <button className="btn small" onClick={() => onDesign(slot as "dot" | "red")}><Palette size={14} /> Customize</button>
                                )}
                                {it.kind === "upload" && (
                                    <button className="btn small" disabled={busy === it.id} onClick={() => fileRef.current?.click()}>
                                        <Upload size={14} /> {busy === it.id ? "Uploading…" : uploadUrl ? "Change image" : "Upload image"}
                                    </button>
                                )}
                                {equipped ? (
                                    <span className="chip equipped-chip"><Check size={12} /> Equipped</span>
                                ) : !needsUpload && (
                                    <ItemButton
                                        owned
                                        equipped={false}
                                        price={0}
                                        points={user.points}
                                        busy={busy === it.id}
                                        onBuy={() => {}}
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
