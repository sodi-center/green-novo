import { IonIcon } from "@ionic/react";
import type { ReactNode } from "react";

/**
 * Пустое состояние списка по Ionic-паттерну: иконка, короткий заголовок и
 * объяснение, почему здесь пусто / что пользователь может сделать дальше.
 *
 * compact — для вложенных блоков (например, секции внутри карточки школы),
 * где большая подложка основного empty-state была бы визуально лишней.
 */
export function EmptyState({
  icon,
  title,
  children,
  action,
  compact = false,
}: {
  icon: string;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={compact ? "empty-state empty-state--compact" : "empty-state"} role="status">
      <IonIcon aria-hidden="true" className="empty-state__icon" icon={icon} />
      <h2 className="empty-state__title">{title}</h2>
      {children && <div className="empty-state__text">{children}</div>}
      {action && <div className="empty-state__action">{action}</div>}
    </div>
  );
}
