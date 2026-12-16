import { useEffect, useId, useRef, useState } from "react";
import {
  startAuthentication,
  browserSupportsWebAuthn,
  type PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser";
import { KeyRound, LogIn } from "lucide-react";
import { authError, authRequest, type HostedSession } from "./hosted-auth";
import { UiText } from "../text/Typography";
import type { CopyKey } from "../text/copy";
import "./hosted-auth.css";
export type { HostedSession } from "./hosted-auth";

export default function HostedLogin({
  onAuthenticated,
  initialSession,
}: {
  onAuthenticated: (session: HostedSession) => void;
  initialSession?: HostedSession;
}) {
  const [session, setSession] = useState(initialSession);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const alive = useRef(false);
  const complete = useRef(onAuthenticated);
  complete.current = onAuthenticated;
  const usernameId = useId(),
    passwordId = useId();
  const passkeysSupported = browserSupportsWebAuthn();
  useEffect(() => {
    alive.current = true;
    const request = initialSession
      ? Promise.resolve(initialSession)
      : authRequest<HostedSession>("session");
    request
      .then((current) => {
        if (alive.current) {
          setSession(current);
          if (current.authenticated) complete.current(current);
        }
      })
      .catch((reason) => {
        if (alive.current) {
          setError(true);
          setMessage(authError(reason));
        }
      });
    return () => {
      alive.current = false;
    };
  }, [initialSession]);
  async function signIn(method: "password" | "passkey") {
    setBusy(true);
    setError(false);
    setMessage(method === "passkey" ? "ownerPasskeyPrompt" : "ownerSigningIn");
    try {
      let authenticated: HostedSession;
      if (method === "password")
        authenticated = await authRequest<HostedSession>("login", {
          username,
          password,
        });
      else {
        const challenge = await authRequest<{
          id: string;
          options: PublicKeyCredentialRequestOptionsJSON;
        }>("passkey/auth/options", {});
        const response = await startAuthentication({
          optionsJSON: challenge.options,
        });
        authenticated = await authRequest<HostedSession>(
          "passkey/auth/verify",
          { id: challenge.id, response },
        );
      }
      if (!authenticated.authenticated)
        throw new Error("Sign-in could not be completed. Please try again.");
      if (alive.current) {
        setPassword("");
        setMessage("ownerSignedIn");
        complete.current(authenticated);
      }
    } catch (reason) {
      if (alive.current) {
        setError(true);
        setMessage(authError(reason));
        setPassword("");
      }
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  return (
    <div className="hosted-auth-panel">
      <p>
        <UiText name="ownerSignInIntro" />
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void signIn("password");
        }}
      >
        <fieldset disabled={busy}>
          <label htmlFor={usernameId}>
            <UiText name="ownerUsername" keepAccessible />
          </label>
          <input
            id={usernameId}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
          <label htmlFor={passwordId}>
            <UiText name="ownerPassword" keepAccessible />
          </label>
          <input
            id={passwordId}
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <button type="submit" className="hosted-auth-primary">
            <LogIn size={16} />
            <UiText name="ownerSignIn" keepAccessible />
          </button>
        </fieldset>
      </form>
      <button
        type="button"
        disabled={busy || !passkeysSupported || session?.hasPasskeys === false}
        onClick={() => void signIn("passkey")}
      >
        <KeyRound size={16} />
        <UiText name="ownerSignInWithPasskey" keepAccessible />
      </button>
      {!passkeysSupported ? (
        <p className="hosted-auth-help">
          <UiText name="ownerPasskeysUnsupported" />
        </p>
      ) : (
        session?.hasPasskeys === false && (
          <p className="hosted-auth-help">
            <UiText name="ownerFirstPasskeyHint" />
          </p>
        )
      )}
      {message && (
        <p
          className={error ? "hosted-auth-error" : "hosted-auth-help"}
          role={error ? "alert" : "status"}
        >
          {error ? message : <UiText name={message as CopyKey} />}
        </p>
      )}
    </div>
  );
}
