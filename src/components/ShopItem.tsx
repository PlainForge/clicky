import { Check, Lock, Upload } from "lucide-react";
import { cursorCss, cursorSvgUrl, type ShopItem } from "../lib/cosmetics";
import type { UserDoc } from "../lib/types";
import DotSkin from "./DotSkin";
import ArenaBackground from "../game/ArenaBackground";
import ProfileBanner from "./ProfileBanner";

/** Thumbnail of a shop cosmetic (shop and inventory). */
export function ItemPreview({ item, user, size }: { item: ShopItem; user: UserDoc; size: number }) {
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

/** Buy / Equip / Equipped button for a shop item. */
export function ItemButton({ owned, equipped, price, points, busy, onBuy, onEquip }: {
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
