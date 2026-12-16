import { Text, useCopy } from "../text/Typography";
import { copyDefaults, type CopyKey } from "../text/copy";
import { textId } from "../text/textIds";

/** Keep original text targets and custom overrides while numbering the current order. */
export function SectionNumber({
  name,
  number,
}: {
  name: CopyKey;
  number: string;
}) {
  const copy = useCopy();
  const value = copy(name, { number });
  return (
    <Text id={textId("copy", name)}>
      {value === copyDefaults[name] ? number : value}
    </Text>
  );
}
