interface Props {
    /** Equipped banner id, e.g. "banner:aurora" */
    id: string;
    uploadUrl?: string;
    className?: string;
}

/** Profile banner strip. Its size comes from the parent / className. */
export default function ProfileBanner({ id, uploadUrl, className = "" }: Props) {
    const name = id.split(":")[1] ?? "default";
    const style = name === "upload" && uploadUrl
        ? { backgroundImage: `url("${uploadUrl}")`, backgroundSize: "cover", backgroundPosition: "center" }
        : undefined;
    return (
        <div className={`profile-banner banner-${name} ${className}`} style={style} aria-hidden="true">
            {name === "stars" && <span className="banner-twinkle" />}
            {name === "matrix" && <span className="banner-rain" />}
        </div>
    );
}
