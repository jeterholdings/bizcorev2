export const officialSender = "BizCore <admin@americastaxdr.com>";
export const productionEmailOrigin = "https://bizcorev2.vercel.app";

/** Server-only Resend configuration shared by transactional and campaign email. */
export function emailProvider(
  env: Readonly<Record<string, string | undefined>> = process.env,
) {
  const sink = env.BIZCORE_EMAIL_TEST_URL;
  const localTest = Boolean(
    sink &&
    env.APP_ENV !== "production" &&
    env.VERCEL_ENV !== "production" &&
    env.NODE_ENV !== "production" &&
    /^http:\/\/127\.0\.0\.1:\d+\/emails$/.test(sink),
  );
  const key = env.RESEND_API_KEY?.trim() || env.BIZCORE_EMAIL_API_KEY?.trim();
  const from = env.BIZCORE_EMAIL_FROM?.trim() || officialSender;
  const footer =
    env.BIZCORE_EMAIL_FOOTER?.trim() || "BizCore · Business, connected.";
  const rawOrigin =
    env.BIZCORE_EMAIL_ORIGIN?.trim() ||
    env.BIZCORE_PUBLIC_ORIGIN?.trim() ||
    env.APP_URL?.trim() ||
    (localTest ? "http://127.0.0.1:3000" : productionEmailOrigin);
  let origin: URL;
  try {
    origin = new URL(rawOrigin);
  } catch {
    return;
  }
  if (
    origin.username ||
    origin.password ||
    origin.search ||
    origin.hash ||
    origin.pathname !== "/" ||
    (!localTest && (!key || origin.protocol !== "https:")) ||
    !/^(?:[^<>\r\n]+ <)?[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>?$/.test(from)
  )
    return;
  return {
    endpoint: localTest ? sink! : "https://api.resend.com/emails",
    key,
    from,
    footer,
    origin: origin.origin,
  };
}

export function notificationEmailConfigurationErrors(
  env: Readonly<Record<string, string | undefined>> = process.env,
) {
  const errors: string[] = [];
  if (!(env.RESEND_API_KEY?.trim() || env.BIZCORE_EMAIL_API_KEY?.trim()))
    errors.push(
      "Set RESEND_API_KEY (or the legacy BIZCORE_EMAIL_API_KEY) for Resend delivery",
    );
  if (!emailProvider({ ...env, BIZCORE_EMAIL_TEST_URL: undefined }))
    errors.push("Configure a valid sender and public HTTPS email origin");
  if ((env.CRON_SECRET ?? "").length < 24)
    errors.push(
      "Set CRON_SECRET to at least 24 characters for notification retries",
    );
  if (env.BIZCORE_EMAIL_TEST_URL)
    errors.push("Remove BIZCORE_EMAIL_TEST_URL from production");
  return errors;
}
