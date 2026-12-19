import { Link } from "@/i18n/navigation";

/**
 * Переключатели сегмента и периода: обычные ссылки, состояние живёт в адресе.
 * Так страница остаётся серверной, а выбор можно переслать или сохранить.
 */
export interface SwitchOption<T extends string> {
  value: T;
  label: string;
  /** Сколько отзывов в этом варианте: показываем, чтобы выбор был осознанным. */
  hint?: string;
  disabled?: boolean;
}

export function MarketSwitch<T extends string>({
  options,
  active,
  hrefOf,
  label,
}: {
  options: SwitchOption<T>[];
  active: T;
  hrefOf: (value: T) => string;
  label: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="px-1 text-[11px] font-bold uppercase tracking-wide text-ink-faint">{label}</span>
      <ul className="flex gap-1 rounded-2xl bg-surface-soft p-1" role="list">
        {options.map((option) => {
          const current = option.value === active;
          const content = (
            <>
              {option.label}
              {option.hint ? (
                <span className={`ml-1.5 text-[11px] font-semibold ${current ? "text-white/70" : "text-ink-faint"}`}>
                  {option.hint}
                </span>
              ) : null}
            </>
          );
          return (
            <li key={option.value}>
              {option.disabled ? (
                <span className="flex cursor-not-allowed items-baseline rounded-xl px-3.5 py-2 text-sm font-bold text-ink-faint opacity-60">
                  {content}
                </span>
              ) : (
                <Link
                  href={hrefOf(option.value)}
                  aria-current={current ? "true" : undefined}
                  className={`pr flex items-baseline rounded-xl px-3.5 py-2 text-sm font-bold transition-colors ${
                    current ? "bg-brand text-white" : "text-ink-soft hover:text-foreground"
                  }`}
                >
                  {content}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
