import { createPortal } from "react-dom";

/**
 * Renders popups straight into <body>, outside the scrolling page area.
 * On iOS (especially home-screen apps) a fixed popup inside a scrolling element
 * can be clipped by it, hiding its bottom buttons behind the tab bar.
 */
export default function Portal({ children }: { children: React.ReactNode }) {
    return createPortal(children, document.body);
}
