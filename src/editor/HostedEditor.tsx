import { useState, type ComponentProps } from "react";
import Editor from "./Editor";
import { HostedPortfolioStorage } from "./hosted-storage";

export default function HostedEditor(props: ComponentProps<typeof Editor>) {
  const [storage] = useState(() => new HostedPortfolioStorage());
  return <Editor {...props} storage={storage} />;
}
