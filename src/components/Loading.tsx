export default function Loading({ inline = false }: { inline?: boolean }) {
    return (
        <div className={inline ? "loading-inline" : "loading-container"}>
            <div className="loading-dot" />
        </div>
    );
}
