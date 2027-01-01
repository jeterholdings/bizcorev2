import test from "node:test";
import assert from "node:assert/strict";
import {
  emailProvider,
  notificationEmailConfigurationErrors,
  officialSender,
} from "../lib/email-config";

test("Resend uses the CEO's address and canonical production task links", () => {
  const settings = emailProvider({ RESEND_API_KEY: "resend-key" })!;
  assert.equal(settings.from, "BizCore <admin@americastaxdr.com>");
  assert.equal(settings.from, officialSender);
  assert.equal(settings.endpoint, "https://api.resend.com/emails");
  assert.equal(settings.origin, "https://bizcorev2.vercel.app");
  assert.equal(settings.key, "resend-key");
  assert.deepEqual(
    notificationEmailConfigurationErrors({
      RESEND_API_KEY: "resend-key",
      CRON_SECRET: "s".repeat(32),
    }),
    [],
  );
});

test("legacy credentials and explicit sender/origin overrides remain supported", () => {
  assert.equal(
    emailProvider({ BIZCORE_EMAIL_API_KEY: "legacy" })!.key,
    "legacy",
  );
  const settings = emailProvider({
    RESEND_API_KEY: "current",
    BIZCORE_EMAIL_API_KEY: "legacy",
    BIZCORE_EMAIL_FROM: "BizCore <admin@example.com>",
    BIZCORE_EMAIL_ORIGIN: "https://staging.example.com",
  })!;
  assert.equal(settings.key, "current");
  assert.equal(settings.from, "BizCore <admin@example.com>");
  assert.equal(settings.origin, "https://staging.example.com");
});

test("production cannot send to the test sink or silently lack delivery credentials", () => {
  const sink = "http://127.0.0.1:4000/emails";
  assert.equal(emailProvider({ BIZCORE_EMAIL_TEST_URL: sink })!.endpoint, sink);
  for (const mode of ["APP_ENV", "VERCEL_ENV", "NODE_ENV"]) {
    assert.equal(
      emailProvider({ [mode]: "production", BIZCORE_EMAIL_TEST_URL: sink }),
      undefined,
    );
    assert.equal(
      emailProvider({
        [mode]: "production",
        RESEND_API_KEY: "key",
        BIZCORE_EMAIL_TEST_URL: sink,
      })!.endpoint,
      "https://api.resend.com/emails",
    );
  }
  assert.ok(
    notificationEmailConfigurationErrors({ APP_ENV: "production" }).some((e) =>
      e.includes("RESEND_API_KEY"),
    ),
  );
  assert.ok(
    notificationEmailConfigurationErrors({ RESEND_API_KEY: "key" }).some((e) =>
      e.includes("CRON_SECRET"),
    ),
  );
  assert.ok(
    notificationEmailConfigurationErrors({
      RESEND_API_KEY: "key",
      CRON_SECRET: "s".repeat(32),
      BIZCORE_EMAIL_TEST_URL: sink,
    }).some((e) => e.includes("Remove")),
  );
});

test("invalid origins and header injection cannot become email settings", () => {
  for (const origin of [
    "http://example.com",
    "https://example.com/path",
    "https://user:password@example.com",
    "https://example.com/?token=secret",
    "invalid",
  ]) {
    assert.equal(
      emailProvider({ RESEND_API_KEY: "key", BIZCORE_EMAIL_ORIGIN: origin }),
      undefined,
    );
  }
  assert.equal(
    emailProvider({
      RESEND_API_KEY: "key",
      BIZCORE_EMAIL_FROM: "BizCore\r\nBcc: other@example.com",
    }),
    undefined,
  );
});
