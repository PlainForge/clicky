import { useMemo } from "react";
import { useMain } from "../contexts/MainContext";
import type { Friendship } from "./types";

export interface FriendInfo {
    uid: string;
    name: string;
    f: Friendship;
}

export type Relation = "none" | "friends" | "sent" | "received";

/** The signed-in player's friends and friend requests. */
export function useFriends() {
    const { userData, friendships } = useMain();
    const me = userData?.uid ?? "";
    return useMemo(() => {
        const info = (f: Friendship): FriendInfo => {
            const theyAreFrom = f.from !== me;
            return { uid: theyAreFrom ? f.from : f.to, name: theyAreFrom ? f.fromName : f.toName, f };
        };
        const friends = friendships.filter(f => f.status === "accepted").map(info)
            .sort((a, b) => a.name.localeCompare(b.name));
        const incoming = friendships.filter(f => f.status === "pending" && f.to === me).map(info);
        const outgoing = friendships.filter(f => f.status === "pending" && f.from === me).map(info);
        const byUid = new Map(friendships.map(f => [info(f).uid, f]));

        const relation = (uid: string): Relation => {
            const f = byUid.get(uid);
            if (!f) return "none";
            if (f.status === "accepted") return "friends";
            if (f.status === "pending") return f.from === me ? "sent" : "received";
            return "none";
        };
        return { friends, incoming, outgoing, relation, friendship: (uid: string) => byUid.get(uid) ?? null };
    }, [friendships, me]);
}
