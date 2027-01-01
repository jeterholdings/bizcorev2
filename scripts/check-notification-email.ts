import nextEnv from "@next/env";
import {
  emailProvider,
  notificationEmailConfigurationErrors,
} from "../lib/email-config";

nextEnv.loadEnvConfig(process.cwd());
const errors = notificationEmailConfigurationErrors(process.env);
if (errors.length) {
  for (const error of errors) console.error(error);
  process.exitCode = 1;
} else {
  const settings = emailProvider()!;
  console.log(
    `Resend notification configuration ready: ${settings.from}; links: ${settings.origin}`,
  );
  if (process.argv.includes("--send-test")) {
    // Resend's synthetic delivered address; never email a real workspace member.
    const response = await fetch(settings.endpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(12000),
      headers: {
        Authorization: `Bearer ${settings.key}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `notification-readiness/${crypto.randomUUID()}`,
      },
      body: JSON.stringify({
        from: settings.from,
        to: ["delivered@resend.dev"],
        subject: "BizCore notification readiness check",
        text: "Production notification sender verification.",
      }),
    });
    if (!response.ok) {
      console.error(
        `Resend rejected the notification readiness check (HTTP ${response.status}). Check the key permissions and verified sender domain.`,
      );
      process.exitCode = 1;
    } else {
      const result = await response.json();
      if (typeof result.id !== "string" || !result.id)
        throw new Error("Resend did not return an email reference");
      console.log(
        `Resend accepted the synthetic notification test: ${result.id}`,
      );
    }
  }
}
