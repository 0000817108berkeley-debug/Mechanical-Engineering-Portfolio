import { useEffect, useRef, useState } from "react";
import {
  startRegistration,
  browserSupportsWebAuthn,
  type PublicKeyCredentialCreationOptionsJSON,
} from "@simplewebauthn/browser";
import { KeyRound, LogOut } from "lucide-react";
import { authError, authRequest, type HostedSession } from "./hosted-auth";
import { UiText } from "../text/Typography";
import type { CopyKey } from "../text/copy";
import "./hosted-auth.css";

export default function OwnerSecurity({
  session,
  onSessionChange,
  onSignedOut,
}: {
  session: HostedSession;
  onSessionChange: (session: HostedSession) => void;
  onSignedOut: (signedOutSession: HostedSession) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [message, setMessage] = useState("");
  const alive = useRef(false);
  const callbacks = useRef({ onSessionChange, onSignedOut });
  callbacks.current = { onSessionChange, onSignedOut };
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const passkeysSupported = browserSupportsWebAuthn();
  async function perform(action: "register" | "logout") {
    setBusy(true);
    setError(false);
    setMessage(
      action === "register" ? "ownerPasskeyPrompt" : "ownerSigningOut",
    );
    try {
      if (!session.authenticated || !session.csrfToken)
        throw new Error("Please sign in again to continue.");
      if (action === "register") {
        const challenge = await authRequest<{
          id: string;
          options: PublicKeyCredentialCreationOptionsJSON;
        }>("passkey/register/options", {}, session.csrfToken);
        const response = await startRegistration({
          optionsJSON: challenge.options,
        });
        const updated = await authRequest<HostedSession>(
          "passkey/register/verify",
          { id: challenge.id, response },
          session.csrfToken,
        );
        if (alive.current) {
          callbacks.current.onSessionChange(updated);
          setMessage("ownerPasskeyAdded");
        }
      } else {
        await authRequest("logout", {}, session.csrfToken);
        // The server has invalidated this session even if its panel was closed.
        // The parent compares session identity before clearing a newer sign-in.
        callbacks.current.onSignedOut(session);
      }
    } catch (reason) {
      if (alive.current) {
        setError(true);
        setMessage(authError(reason));
      }
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  return (
    <div className="hosted-auth-panel">
      <p>
        <UiText
          name={
            session.hasPasskeys
              ? "ownerPasskeyAvailable"
              : "ownerAddPasskeyIntro"
          }
        />
      </p>
      <p className="hosted-auth-help">
        <UiText name="ownerPasskeyDevicePrompt" />
      </p>
      <button
        type="button"
        disabled={busy || !passkeysSupported}
        onClick={() => void perform("register")}
      >
        <KeyRound size={16} />
        <UiText name="ownerAddPasskey" keepAccessible />
      </button>
      {!passkeysSupported && (
        <p className="hosted-auth-help">
          <UiText name="ownerPasskeysUnsupportedRegistration" />
        </p>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => void perform("logout")}
      >
        <LogOut size={16} />
        <UiText name="ownerSignOut" keepAccessible />
      </button>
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
