import type { ReactNode } from "react";

export function SectionHeading({
  number,
  title,
  description,
  edit,
}: {
  number: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  edit?: ReactNode;
}) {
  return (
    <div className="section-heading">
      <div>
        <span className="section-number mono">{number}</span>
        <h2>{title}</h2>
        {edit}
      </div>
      {description && <p>{description}</p>}
    </div>
  );
}
