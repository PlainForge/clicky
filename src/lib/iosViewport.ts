/**
 * iOS (Safari and home-screen apps) helpers.
 *
 * 1. Exposes the *visible* screen area as CSS variables (--vvh, --vv-top). When the
 *    keyboard opens, iOS shrinks only the visual viewport, so popups sized with these
 *    stay above the keyboard and their Save buttons can still be reached.
 * 2. After the keyboard closes, iOS can leave the page scrolled a little. The app
 *    never scrolls the page itself (only the content area), so that leftover scroll just
 *    makes taps land in the wrong place. Put it back.
 */
export function installViewportFixes() {
    const vv = window.visualViewport;
    const root = document.documentElement;

    const update = () => {
        if (!vv) return;
        root.style.setProperty("--vvh", `${Math.round(vv.height)}px`);
        root.style.setProperty("--vv-top", `${Math.round(vv.offsetTop)}px`);
    };

    const resetScroll = () => {
        const el = document.activeElement;
        const typing = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
        if (!typing && (window.scrollY !== 0 || window.scrollX !== 0)) window.scrollTo(0, 0);
    };

    update();
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    // keyboard closed (focus left a text field)
    document.addEventListener("focusout", () => window.setTimeout(() => { resetScroll(); update(); }, 120));
    window.addEventListener("orientationchange", () => window.setTimeout(() => { resetScroll(); update(); }, 300));
}
