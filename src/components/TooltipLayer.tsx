import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Portal from "./Portal";

type Pos = "top" | "bottom" | "right";

interface Tip {
    text: string;
    rect: DOMRect;
    pos: Pos;
}

const GAP = 8;
const EDGE = 6;

/**
 * Custom tooltips for the whole app. Any element with `data-tip="…"` (or a plain
 * `title`) shows a styled tooltip on mouse hover. `data-tip-pos="right" | "bottom"`
 * picks the side (default: above, or below when there's no room).
 *
 * A `title` is taken off the element while hovered, so the browser's own tooltip
 * doesn't show as well, and put back afterwards (React keeps owning the attribute).
 * Touch screens don't hover, so they get nothing here.
 */
export default function TooltipLayer() {
    const [tip, setTip] = useState<Tip | null>(null);
    const boxRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        let timer = 0;
        let current: HTMLElement | null = null;
        let savedTitle: string | null = null;

        const restore = () => {
            if (current && savedTitle !== null && !current.hasAttribute("title")) current.setAttribute("title", savedTitle);
            savedTitle = null;
        };
        const hide = () => {
            window.clearTimeout(timer);
            restore();
            current = null;
            setTip(null);
        };

        const over = (e: PointerEvent) => {
            if (e.pointerType !== "mouse") return;
            const target = e.target instanceof Element ? e.target : null;
            const el = target?.closest<HTMLElement>("[data-tip], [title]") ?? null;
            if (el === current) return;
            hide();
            if (!el) return;

            const title = el.getAttribute("title");
            if (title !== null) {
                savedTitle = title;
                el.removeAttribute("title");
            }
            const text = el.dataset.tip || title;
            current = el;
            if (!text) return;
            const pos = (el.dataset.tipPos as Pos | undefined) ?? "top";
            // menu icons answer quickly; everything else waits a moment so tooltips don't flicker
            timer = window.setTimeout(() => {
                if (current !== el || !el.isConnected) return;
                setTip({ text, rect: el.getBoundingClientRect(), pos });
            }, pos === "right" ? 120 : 450);
        };

        const leaveWindow = (e: PointerEvent) => { if (!e.relatedTarget) hide(); };

        document.addEventListener("pointerover", over);
        document.addEventListener("pointerout", leaveWindow);
        document.addEventListener("pointerdown", hide, true);
        document.addEventListener("keydown", hide, true);
        window.addEventListener("scroll", hide, true);
        window.addEventListener("blur", hide);
        return () => {
            hide();
            document.removeEventListener("pointerover", over);
            document.removeEventListener("pointerout", leaveWindow);
            document.removeEventListener("pointerdown", hide, true);
            document.removeEventListener("keydown", hide, true);
            window.removeEventListener("scroll", hide, true);
            window.removeEventListener("blur", hide);
        };
    }, []);

    // Place it next to the element, kept inside the screen
    useLayoutEffect(() => {
        const box = boxRef.current;
        if (!tip || !box) return;
        const { rect: r } = tip;
        const w = box.offsetWidth;
        const h = box.offsetHeight;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        let pos = tip.pos;
        if (pos === "right" && r.right + GAP + w > vw - EDGE) pos = "top";
        if (pos === "top" && r.top - GAP - h < EDGE) pos = "bottom";
        if (pos === "bottom" && r.bottom + GAP + h > vh - EDGE) pos = "top";

        let x: number, y: number;
        if (pos === "right") {
            x = r.right + GAP;
            y = r.top + r.height / 2 - h / 2;
        } else {
            x = r.left + r.width / 2 - w / 2;
            y = pos === "top" ? r.top - GAP - h : r.bottom + GAP;
        }
        x = Math.min(vw - w - EDGE, Math.max(EDGE, x));
        y = Math.min(vh - h - EDGE, Math.max(EDGE, y));
        box.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
        box.dataset.side = pos;
        box.style.visibility = "visible";
    }, [tip]);

    if (!tip) return null;
    return (
        <Portal>
            <div ref={boxRef} className="tooltip" role="tooltip" style={{ visibility: "hidden" }}>
                {tip.text}
            </div>
        </Portal>
    );
}
