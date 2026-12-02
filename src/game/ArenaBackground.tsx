import { memo, useEffect, useRef } from "react";

interface Props {
    /** Equipped background id, e.g. "bg:spotlight" */
    id: string;
    uploadUrl?: string;
    /** Element whose pointer movement drives interactive backgrounds (the arena). */
    trackRef?: React.RefObject<HTMLElement | null>;
    /** Static preview (shop thumbnails): no pointer tracking, fewer particles */
    preview?: boolean;
}

/** Background layer for the play area. Sits behind the dots and never takes clicks. */
function ArenaBackground({ id, uploadUrl, trackRef, preview = false }: Props) {
    const name = id.split(":")[1] ?? "default";
    const layerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const pointer = useRef({ x: -9999, y: -9999, inside: false });

    // Pointer tracking for interactive backgrounds
    useEffect(() => {
        const layer = layerRef.current;
        const track = trackRef?.current;
        if (preview || !layer || !track) return;
        const move = (e: PointerEvent) => {
            const r = track.getBoundingClientRect();
            const x = e.clientX - r.left;
            const y = e.clientY - r.top;
            pointer.current = { x, y, inside: true };
            layer.style.setProperty("--mx", `${x}px`);
            layer.style.setProperty("--my", `${y}px`);
            layer.style.setProperty("--px", `${(x / r.width - 0.5).toFixed(3)}`);
            layer.style.setProperty("--py", `${(y / r.height - 0.5).toFixed(3)}`);
        };
        const leave = () => { pointer.current.inside = false; };
        track.addEventListener("pointermove", move);
        track.addEventListener("pointerdown", move);
        track.addEventListener("pointerleave", leave);
        return () => {
            track.removeEventListener("pointermove", move);
            track.removeEventListener("pointerdown", move);
            track.removeEventListener("pointerleave", leave);
        };
    }, [trackRef, preview, name]);

    // Particles: drift slowly and get pushed away from the pointer
    useEffect(() => {
        if (name !== "particles") return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        let w = 0, h = 0, raf = 0;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const resize = () => {
            w = canvas.clientWidth;
            h = canvas.clientHeight;
            canvas.width = w * dpr;
            canvas.height = h * dpr;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        };
        resize();
        const ro = new ResizeObserver(resize);
        ro.observe(canvas);
        const count = preview ? 25 : Math.min(140, Math.round((w * h) / 6000));
        const ps = Array.from({ length: count }, () => ({
            x: Math.random() * w, y: Math.random() * h,
            vx: (Math.random() - 0.5) * 12, vy: (Math.random() - 0.5) * 12,
            r: 0.8 + Math.random() * 1.8,
        }));
        let last = performance.now();
        const tick = (now: number) => {
            const dt = Math.min(0.05, (now - last) / 1000);
            last = now;
            ctx.clearRect(0, 0, w, h);
            ctx.fillStyle = "rgba(255,255,255,0.55)";
            ctx.beginPath();
            const p = pointer.current;
            for (const q of ps) {
                if (p.inside) {
                    const dx = q.x - p.x, dy = q.y - p.y;
                    const d2 = dx * dx + dy * dy;
                    if (d2 < 120 * 120 && d2 > 0.01) {
                        const d = Math.sqrt(d2);
                        const force = (1 - d / 120) * 900;
                        q.vx += (dx / d) * force * dt;
                        q.vy += (dy / d) * force * dt;
                    }
                }
                q.vx *= 0.96; q.vy *= 0.96;
                q.vx += (Math.random() - 0.5) * 4 * dt;
                q.vy += (Math.random() - 0.5) * 4 * dt;
                q.x += q.vx * dt; q.y += q.vy * dt;
                if (q.x < 0) q.x += w; if (q.x > w) q.x -= w;
                if (q.y < 0) q.y += h; if (q.y > h) q.y -= h;
                ctx.moveTo(q.x + q.r, q.y);
                ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2);
            }
            ctx.fill();
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => { cancelAnimationFrame(raf); ro.disconnect(); };
    }, [name, preview]);

    if (name === "default") return null;

    return (
        <div
            ref={layerRef}
            className={`arena-bg bg-${name}`}
            style={name === "upload" && uploadUrl ? { backgroundImage: `linear-gradient(rgba(0,0,0,.35), rgba(0,0,0,.35)), url("${uploadUrl}")` } : undefined}
        >
            {name === "parallax" && (
                <>
                    <div className="parallax-layer l1" />
                    <div className="parallax-layer l2" />
                    <div className="parallax-layer l3" />
                </>
            )}
            {name === "particles" && <canvas ref={canvasRef} className="particles-canvas" />}
        </div>
    );
}

/** Memoized: the play area re-renders on every hit, the background doesn't need to. */
export default memo(ArenaBackground);
