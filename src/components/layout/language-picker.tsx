"use client";

import { useLanguage } from "@/components/providers/language-provider";
import { isAppLocale } from "@/lib/language";

export function LanguagePicker() {
  const { locale, setLocale, t } = useLanguage();

  return (
    <label className="language-picker">
      <span className="sr-only">{t("Language")}</span>
      <select
        aria-label={t("Language")}
        value={locale}
        onChange={(event) => {
          if (isAppLocale(event.target.value)) setLocale(event.target.value);
        }}
      >
        <option value="en">English</option>
        <option value="am">አማርኛ</option>
        <option value="om">Afaan Oromoo</option>
      </select>
    </label>
  );
}
