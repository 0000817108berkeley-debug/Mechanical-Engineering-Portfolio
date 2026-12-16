import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { UiText, useCopy } from "../text/Typography";

export function CopyButton({ value, name }: { value: string; name: string }) {
  const copy = useCopy();
  const [status, setStatus] = useState<"copied" | "copyFailure" | null>(null);
  if (!value.trim()) return null;
  return (
    <>
      <button
        className="icon-button"
        aria-label={copy("copyField", { name }) || `Copy ${name}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setStatus("copied");
          } catch {
            setStatus("copyFailure");
          }
          setTimeout(() => setStatus(null), 2200);
        }}
      >
        {status === "copied" ? <Check size={14} /> : <Copy size={14} />}
      </button>
      <span className="copy-status" aria-live="polite">
        {status && <UiText name={status} keepAccessible />}
      </span>
    </>
  );
}
