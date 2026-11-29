import { AVATAR_ICONS, parseAvatarIcon } from "../lib/avatarIcons";

interface Props {
    url?: string;
    /** Free profile icon, "icon:#fg:#bg" */
    icon?: string;
    name?: string;
    border?: string;
    size?: number;
}

/** Profile picture: uploaded photo, else chosen icon, else initials. */
export default function Avatar({ url, icon, name = "?", border = "none", size = 40 }: Props) {
    const initials = name.trim().split(/\s+/).map(s => s[0]).slice(0, 2).join("").toUpperCase() || "?";
    const ic = !url ? parseAvatarIcon(icon) : null;
    const Icon = ic ? AVATAR_ICONS[ic.icon] : null;
    return (
        <span
            className={`avatar border-${border}`}
            style={{ width: size, height: size, fontSize: size * 0.4 }}
        >
            {url ? (
                <img src={url} alt={name} referrerPolicy="no-referrer" draggable={false} />
            ) : Icon && ic ? (
                <span className="avatar-initials avatar-icon" style={{ background: ic.bg, color: ic.color }}>
                    <Icon size={Math.round(size * 0.5)} strokeWidth={2} />
                </span>
            ) : (
                <span className="avatar-initials">{initials}</span>
            )}
        </span>
    );
}
