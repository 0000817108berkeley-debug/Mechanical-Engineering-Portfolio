import { UiText, FieldText } from "../text/Typography";
import { ArrowUpRight } from "lucide-react";
import type { PortfolioData } from "../types";
import { SectionHeading } from "../components/SectionHeading";
import { CopyButton } from "../components/CopyButton";
import type { SectionEditingProps } from "./types";

interface ContactSectionProps extends SectionEditingProps {
  number?: string;
  data: Pick<PortfolioData, "contact">;
  onExternal: (name: string, url: string) => void;
}

export function ContactSection({
  data,
  samples,
  editButton,
  onExternal,
  number = "06",
}: ContactSectionProps) {
  const email = data.contact.email.trim();
  const phone = data.contact.phone.trim();
  const telephone = phone.replace(/[^+0-9]/g, "");
  const hasTelephone = /[0-9]/.test(telephone);
  const linkedin = data.contact.linkedin.trim();
  const youtube = data.contact.youtube.trim();
  const hasChannels = !!(email || phone || linkedin || youtube);
  return (
    <section id="contact" className="section contact">
      <SectionHeading
        number={<UiText name="contactSectionNumber" values={{ number }} />}
        title={<UiText name="contact" />}
        edit={editButton("contact")}
      />
      {(!data.contact.sample || samples) && hasChannels ? (
        <>
          <ul className="contact-list">
            {email && (
              <li>
                <span>
                  <UiText name="email" />
                </span>
                <a href={`mailto:${email}`} aria-label={email}>
                  <FieldText object={data.contact} field="email" />
                </a>
                <CopyButton value={email} name="email" />
              </li>
            )}
            {phone && (
              <li>
                <span>
                  <UiText name="phone" />
                </span>
                {hasTelephone ? (
                  <a href={`tel:${telephone}`}>
                    <FieldText
                      object={data.contact}
                      field="phone"
                      keepAccessible
                    />
                  </a>
                ) : (
                  <span className="contact-value">
                    <FieldText object={data.contact} field="phone" />
                  </span>
                )}
                <CopyButton value={phone} name="phone number" />
              </li>
            )}
            {linkedin && (
              <li>
                <span>
                  <UiText name="linkedin" />
                </span>
                <button onClick={() => onExternal("LinkedIn", linkedin)}>
                  <UiText name="viewProfile" keepAccessible />{" "}
                  <ArrowUpRight size={14} />
                </button>
              </li>
            )}
            {youtube && (
              <li>
                <span>
                  <UiText name="youtube" />
                </span>
                <button onClick={() => onExternal("YouTube", youtube)}>
                  <UiText name="viewChannel" keepAccessible />{" "}
                  <ArrowUpRight size={14} />
                </button>
              </li>
            )}
          </ul>
          {data.contact.sample && (
            <p className="sample-contact mono">
              <UiText name="sampleContactDetailsReplaceBeforeSharing" />
            </p>
          )}
        </>
      ) : (
        <p className="muted">
          <UiText name="contactDetailsComingSoon" />
        </p>
      )}
    </section>
  );
}
