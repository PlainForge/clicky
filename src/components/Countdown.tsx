import { useEffect, useState } from "react";
import { formatDuration } from "../lib/format";

export default function Countdown({ to }: { to: number }) {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const t = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(t);
    }, []);
    const left = to - now;
    return <span className="countdown">{left > 0 ? formatDuration(left) : "Ending…"}</span>;
}
