/** Dot movement shared by the main game and the arcade. */

export interface Arena { w: number; h: number; min: number; max: number }

export interface DotState {
    x: number; y: number;
    vx: number; vy: number;
    size: number;
    phase: number;
    pulseSpeed: number;
    nextTurn: number;
    /** Size before the Big dot power-up (points are based on this) */
    base: number;
}

export const newDot = (): DotState => ({ x: 200, y: 200, vx: 1, vy: 1, size: 40, base: 40, phase: 0, pulseSpeed: 2, nextTurn: 0 });

export interface Point { x: number; y: number }

/**
 * Put a dot somewhere random with a random heading.
 * For fairness it avoids the given points (the other dot, and where the player's
 * finger/cursor is) so a dot never appears right under you.
 */
export function place(st: DotState, a: Arena, avoid: (Point | null)[] = []) {
    const pad = a.max / 2 + 4;
    const minGap = a.max * 1.5;
    for (let i = 0; i < 20; i++) {
        st.x = pad + Math.random() * Math.max(1, a.w - pad * 2);
        st.y = pad + Math.random() * Math.max(1, a.h - pad * 2);
        if (avoid.every(p => !p || Math.hypot(st.x - p.x, st.y - p.y) > minGap)) break;
    }
    const speed = Math.min(a.w, a.h) * (0.15 + Math.random() * 0.25);
    const angle = Math.random() * Math.PI * 2;
    st.vx = Math.cos(angle) * speed;
    st.vy = Math.sin(angle) * speed;
    st.phase = Math.random() * Math.PI * 2;
    st.pulseSpeed = 1.5 + Math.random() * 2.5;
}

/** Advance a dot by one frame: wander, pulse size, bounce off walls. */
export function step(st: DotState, a: Arena, dt: number, now: number, speedMul = 1, scale = 1) {
    if (now > st.nextTurn) {
        const minDim = Math.min(a.w, a.h);
        const speed = Math.hypot(st.vx, st.vy) || 100;
        const angle = Math.atan2(st.vy, st.vx) + (Math.random() - 0.5) * Math.PI * 0.9;
        const newSpeed = Math.min(minDim * 0.5, Math.max(minDim * 0.12, speed * (0.8 + Math.random() * 0.5)));
        st.vx = Math.cos(angle) * newSpeed;
        st.vy = Math.sin(angle) * newSpeed;
        st.nextTurn = now + 600 + Math.random() * 1800;
    }
    st.phase += dt * st.pulseSpeed;
    st.base = a.min + (a.max - a.min) * (0.5 + 0.5 * Math.sin(st.phase));
    st.size = st.base * scale;
    st.x += st.vx * dt * speedMul;
    st.y += st.vy * dt * speedMul;
    const r = st.size / 2;
    if (st.x < r) { st.x = r; st.vx = Math.abs(st.vx); }
    if (st.x > a.w - r) { st.x = a.w - r; st.vx = -Math.abs(st.vx); }
    if (st.y < r) { st.y = r; st.vy = Math.abs(st.vy); }
    if (st.y > a.h - r) { st.y = a.h - r; st.vy = -Math.abs(st.vy); }
}

/** Bounce two dots off each other (equal mass, elastic) if they overlap. */
export function collide(a: DotState, b: DotState) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy) || 0.001;
    const minDist = (a.size + b.size) / 2;
    if (dist >= minDist) return;
    const nx = dx / dist;
    const ny = dy / dist;
    // push them apart so they no longer overlap
    const push = (minDist - dist) / 2;
    a.x -= nx * push; a.y -= ny * push;
    b.x += nx * push; b.y += ny * push;
    // swap the velocity components along the collision normal (only if moving toward each other)
    const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (rel <= 0) return;
    a.vx -= rel * nx; a.vy -= rel * ny;
    b.vx += rel * nx; b.vy += rel * ny;
}

export function render(el: HTMLDivElement | null, st: DotState) {
    if (!el) return;
    const r = st.size / 2;
    el.style.width = `${st.size}px`;
    el.style.height = `${st.size}px`;
    el.style.transform = `translate3d(${st.x - r}px, ${st.y - r}px, 0)`;
}
