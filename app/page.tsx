import { connection } from "next/server";
import { availableDemoAccounts } from "@/lib/demo-sign-in";
import App from "./workspace";

export default async function Page() {
  await connection();
  return <App demoAccounts={availableDemoAccounts()} />;
}
