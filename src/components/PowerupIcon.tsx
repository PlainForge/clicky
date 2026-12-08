import { CirclePlus, Maximize2, Shield, Snail, Snowflake, Sparkles, Zap } from "lucide-react";
import type { PowerupId } from "../lib/shop";

export default function PowerupIcon({ id, size = 22 }: { id: PowerupId; size?: number }) {
    switch (id) {
        case "shield": return <Shield size={size} />;
        case "slow": return <Snail size={size} />;
        case "big": return <Maximize2 size={size} />;
        case "double": return <Sparkles size={size} />;
        case "multi": return <CirclePlus size={size} />;
        case "freeze": return <Snowflake size={size} />;
        case "triple": return <Zap size={size} />;
    }
}
