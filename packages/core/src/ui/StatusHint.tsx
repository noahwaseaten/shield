"use client";

import { STATUS_URL } from "../brand";
import { useI18n } from "../i18n/client";

/** One line under a "could not load" message that points to the status page. */
export function StatusHint({ className = "pt-3" }: { className?: string }) {
  const { t } = useI18n();
  return (
    <p className={`text-[14px] leading-snug text-muted ${className}`}>
      {t("Ако проблемът остава, виж ", "If it keeps happening, check ")}
      <a href={STATUS_URL} target="_blank" rel="noreferrer" className="font-medium text-accent underline underline-offset-2">
        {t("страницата със статус", "the status page")}
      </a>
      .
    </p>
  );
}
