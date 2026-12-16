import { UiText, textId, useCopy, useTextStyle } from "../text/Typography";

/** The public form remains disabled; its visible labels follow website text settings. */
export function AdministratorFields() {
  const copy = useCopy();
  const email = useTextStyle(textId("copy", "adminEmailPlaceholder"));
  const password = useTextStyle(textId("copy", "adminPasswordPlaceholder"));
  return (
    <>
      <label>
        <UiText name="email" />
        <input
          type="email"
          data-inline-text-target="copy--adminEmailPlaceholder"
          aria-label={copy("email") || "Email"}
          placeholder={email.hidden ? "" : copy("adminEmailPlaceholder")}
          style={email.style}
          disabled
        />
      </label>
      <label>
        <UiText name="password" />
        <input
          type="password"
          data-inline-text-target="copy--adminPasswordPlaceholder"
          aria-label={copy("password") || "Password"}
          placeholder={password.hidden ? "" : copy("adminPasswordPlaceholder")}
          style={password.style}
          disabled
        />
      </label>
    </>
  );
}
