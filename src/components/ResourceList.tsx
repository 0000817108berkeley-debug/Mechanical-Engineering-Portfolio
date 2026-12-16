import { FieldText, UiText } from "../text/Typography";
import { ArrowUpRight, FileText } from "lucide-react";
import type { Resource } from "../types";
import { MetadataSeparator } from "./MetadataSeparator";

export function ResourceList({
  resources,
  onOpen,
}: {
  resources: Resource[];
  onOpen: (resource: Resource) => void;
}) {
  return (
    <div className="resource-list">
      {resources.length ? (
        resources.map((resource) => (
          <button
            key={resource.id}
            className="resource-row"
            onClick={() => onOpen(resource)}
          >
            <FileText size={22} />
            <span>
              <strong>
                <FieldText
                  object={resource}
                  field="title"
                  keepAccessible
                  accessibleFallback="Open document"
                />
              </strong>
              <span className="mono">
                <FieldText object={resource} field="category" />
                <MetadataSeparator />
                <FieldText object={resource} field="kind">
                  {resource.kind.toUpperCase()}
                </FieldText>
                {resource.sample && (
                  <>
                    <MetadataSeparator />
                    <UiText name="sampleResource" />
                  </>
                )}
              </span>
            </span>
            <ArrowUpRight size={18} />
          </button>
        ))
      ) : (
        <p className="muted">
          <UiText name="materialsWillBeAddedHere" />
        </p>
      )}
    </div>
  );
}
