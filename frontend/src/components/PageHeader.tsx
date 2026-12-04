import type { ReactNode } from "react";

/** 页面标题区：标题、说明和右侧操作。 */
export default function PageHeader({
  title,
  description,
  extra,
}: {
  title: string;
  description?: string;
  extra?: ReactNode;
}) {
  return (
    <header className="clf-page-header">
      <div>
        <h1 className="clf-page-title">{title}</h1>
        {description && <p className="clf-page-desc">{description}</p>}
      </div>
      {extra && <div className="clf-page-extra">{extra}</div>}
    </header>
  );
}
