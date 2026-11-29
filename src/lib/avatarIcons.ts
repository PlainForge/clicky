import {
    Anchor, Bird, Bot, Cat, Cloud, Coffee, Crown, Dog, Fish, Flame, Gamepad2, Gem, Ghost, Heart, Leaf,
    Moon, Music, Pizza, Rabbit, Rocket, Shield, Skull, Smile, Snowflake, Star, Sun, Sword, Target, Trophy, Zap,
    type LucideIcon,
} from "lucide-react";

/** Free profile icons (picked in the shop). */
export const AVATAR_ICONS: Record<string, LucideIcon> = {
    cat: Cat, dog: Dog, rabbit: Rabbit, bird: Bird, fish: Fish, ghost: Ghost, skull: Skull, bot: Bot,
    rocket: Rocket, star: Star, heart: Heart, zap: Zap, flame: Flame, crown: Crown, gem: Gem, trophy: Trophy,
    music: Music, gamepad: Gamepad2, sword: Sword, shield: Shield, target: Target, anchor: Anchor,
    leaf: Leaf, sun: Sun, moon: Moon, cloud: Cloud, snowflake: Snowflake, coffee: Coffee, pizza: Pizza, smile: Smile,
};

export const ICON_COLORS = [
    "#ffffff", "#d4d4d4", "#737373", "#1a1a1a",
    "#ff5c5c", "#ff9f43", "#ffd43b", "#51cf66", "#20c997", "#4dabf7", "#748ffc", "#b197fc", "#f783ac",
];

export const ICON_BACKGROUNDS = [
    "#2e2e2e", "#1a1a1a", "#4a4a4a", "#e5e5e5",
    "#7a1f1f", "#7a4a12", "#6b5a0a", "#1f5e2c", "#0f5547", "#14466e", "#2c3778", "#4b3779", "#6e2549",
];

export interface AvatarIconValue { icon: string; color: string; bg: string }

/** Stored as one string on the user doc: "icon:#fg:#bg" */
export function parseAvatarIcon(v: string | undefined): AvatarIconValue | null {
    if (!v) return null;
    const [icon, color, bg] = v.split(":");
    if (!AVATAR_ICONS[icon]) return null;
    return { icon, color: color || "#ffffff", bg: bg || "#2e2e2e" };
}

export function encodeAvatarIcon(v: AvatarIconValue): string {
    return `${v.icon}:${v.color}:${v.bg}`;
}
