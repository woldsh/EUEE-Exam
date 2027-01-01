import { cookies } from "next/headers";
import { isAppLocale, type AppLocale } from "@/lib/language";

export async function getServerLocale(): Promise<AppLocale> {
  const value = (await cookies()).get("euee-language")?.value;
  return isAppLocale(value) ? value : "en";
}
