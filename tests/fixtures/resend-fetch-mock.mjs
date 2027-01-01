// Loaded only by the production notification test's child process.
const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = input instanceof Request ? input.url : String(input);
  if (url === "https://api.resend.com/emails") {
    if (!process.env.NOTIFICATION_TEST_RESEND_URL)
      throw new Error("Test Resend receiver is missing");
    return realFetch(process.env.NOTIFICATION_TEST_RESEND_URL, init);
  }
  return realFetch(input, init);
};
