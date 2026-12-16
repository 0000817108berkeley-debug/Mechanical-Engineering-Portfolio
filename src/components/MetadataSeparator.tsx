import { UiText } from "../text/Typography";
import "../styles/metadata-separator.css";

/** CSS follows rendered text, including fields removed by typography settings. */
export function MetadataSeparator({
  kind = "dot",
}: {
  kind?: "dot" | "slash";
}) {
  return (
    <span className="metadata-separator">
      {" "}
      <UiText name={kind === "slash" ? "metadataSlash" : "metadataDot"} />{" "}
    </span>
  );
}
