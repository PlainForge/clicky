import type { CSSProperties } from "react";
import { designStyle } from "../lib/cosmetics";
import type { UserCustom } from "../lib/types";

interface Props {
    slot: "dot" | "red";
    /** Equipped item id, e.g. "dot:silver" */
    id: string;
    custom: UserCustom;
    className?: string;
    style?: CSSProperties;
}

/**
 * The look of a dot. Fills its parent (the parent controls size and position).
 * Red dots always get a red glow from the stylesheet, whatever the skin.
 */
export default function DotSkin({ slot, id, custom, className = "", style }: Props) {
    const name = id.split(":")[1] ?? "default";
    let skinStyle: CSSProperties = {};
    if (name === "custom") skinStyle = designStyle(custom[slot], slot);
    if (name === "upload") {
        const url = slot === "dot" ? custom.dotUrl : custom.redUrl;
        if (url) skinStyle = { backgroundImage: `url("${url}")`, backgroundSize: "cover", backgroundPosition: "center" };
    }
    return (
        <div
            className={`dot-skin ${slot === "red" ? "red-skin" : "white-skin"} skin-${slot}-${name} ${className}`}
            style={{ ...skinStyle, ...style }}
        />
    );
}
