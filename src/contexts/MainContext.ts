import { createContext, useContext } from 'react';
import type { User } from 'firebase/auth';
import type { Challenge, Friendship, UserDoc } from '../lib/types';

export interface MainContextType {
    user: User | null;
    userData: UserDoc | null;
    isAdmin: boolean;
    loading: boolean;
    challenges: Challenge[];
    /** Every friendship doc this player is in (pending, accepted, declined) */
    friendships: Friendship[];
}

export const MainContext = createContext<MainContextType | null>(null);

export function useMain(): MainContextType {
    const ctx = useContext(MainContext);
    if (!ctx) throw new Error("useMain must be used inside MainProvider");
    return ctx;
}
