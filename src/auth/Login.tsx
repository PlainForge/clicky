import { useState } from "react";
import logo from "../assets/clicky-logo.svg";
import { authService, friendlyError } from "../lib/firebaseService";

type Mode = "signin" | "signup" | "reset";

export default function Login() {
    const [mode, setMode] = useState<Mode>("signin");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [name, setName] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [info, setInfo] = useState("");

    const run = async (fn: () => Promise<unknown>) => {
        setError("");
        setInfo("");
        setBusy(true);
        try {
            await fn();
        } catch (err) {
            setError(friendlyError(err));
        } finally {
            setBusy(false);
        }
    };

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        if (mode === "signin") run(() => authService.signInWithEmail(email, password));
        if (mode === "signup") run(() => authService.signUpWithEmail(email, password, name));
        if (mode === "reset") run(async () => {
            await authService.resetPassword(email);
            setInfo("Check your inbox for a password reset link.");
        });
    };

    return (
        <div className="login-page">
            <div className="login-card card">
                <div className="login-logo"><img src={logo} alt="Clicky" className="login-logo-img" width={96} height={96} /></div>
                <h1 className="title-main">Clicky</h1>
                <p className="title-sub">by PlainForge</p>

                {mode !== "reset" && (
                    <div className="tabs small">
                        <button className={mode === "signin" ? "tab active" : "tab"} onClick={() => setMode("signin")}>Sign in</button>
                        <button className={mode === "signup" ? "tab active" : "tab"} onClick={() => setMode("signup")}>Create account</button>
                    </div>
                )}

                <form onSubmit={submit} className="login-form">
                    {mode === "signup" && (
                        <label className="field">
                            <span>Display name</span>
                            <input value={name} onChange={e => setName(e.target.value)} maxLength={30} required autoComplete="nickname" />
                        </label>
                    )}
                    <label className="field">
                        <span>Email</span>
                        <input type="email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" />
                    </label>
                    {mode !== "reset" && (
                        <label className="field">
                            <span>Password</span>
                            <input
                                type="password"
                                value={password}
                                onChange={e => setPassword(e.target.value)}
                                required
                                minLength={6}
                                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                            />
                        </label>
                    )}
                    {error && <p className="error">{error}</p>}
                    {info && <p className="info">{info}</p>}
                    <button className="btn primary" disabled={busy}>
                        {mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}
                    </button>
                </form>

                {mode === "signin" && <button className="link-btn" onClick={() => setMode("reset")}>Forgot password?</button>}
                {mode === "reset" && <button className="link-btn" onClick={() => setMode("signin")}>Back to sign in</button>}

                <div className="divider"><span>or</span></div>
                <button className="btn google" disabled={busy} onClick={() => run(() => authService.signInWithGoogle())}>
                    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                        <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/>
                        <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
                        <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
                        <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/>
                    </svg>
                    Continue with Google
                </button>
            </div>
        </div>
    );
}
