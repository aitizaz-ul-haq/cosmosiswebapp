
import { useEffect, useId, useMemo, useState } from "react";
import { UiText, useTranslation } from "@/app/context/LanguageContext";
import DashboardShellIcon from "./dashboardshellicon";

// Consecutive menu items that share a `group` key are rendered as one collapsible dropdown.
function buildEntries(menu) {
  const entries = [];
  menu.forEach((item) => {
    const last = entries[entries.length - 1];
    if (item.group && last?.group === item.group) last.items.push(item);
    else if (item.group) entries.push({ group: item.group, items: [item] });
    else entries.push({ item });
  });
  return entries;
}

export default function DashboardSidebarMenuContainer({ config, activeMenu, setActiveMenu, collapsed }) {
  const { t: tUi } = useTranslation();
  const baseId = useId();
  const menu = useMemo(() => config?.sidebar?.menu || [], [config]);
  const groups = config?.sidebar?.groups || {};
  const entries = useMemo(() => buildEntries(menu), [menu]);
  const activeGroup = menu.find((item) => item.key === activeMenu)?.group;
  const [openGroup, setOpenGroup] = useState(activeGroup || null);

  // Opening a page (from the sidebar, search or Help) reveals its dropdown and closes the others;
  // a page outside every dropdown closes them all.
  useEffect(() => {
    setOpenGroup(activeGroup || null);
  }, [activeGroup]);

  // Accordion: only one dropdown is open at a time.
  const toggleGroup = (key) => setOpenGroup((current) => (current === key ? null : key));

  const renderItem = (item, nested = false) => (
    <button type="button" className={`menu-options${nested ? " is-nested" : ""} ${activeMenu === item.key ? "active" : ""}`} key={item.key} onClick={() => { if (!nested) setOpenGroup(null); setActiveMenu?.(item.key); }} data-log-title={`Menu: ${item.label}`} aria-current={activeMenu === item.key ? "page" : undefined} title={collapsed ? tUi(item.label) : undefined}>
      <DashboardShellIcon name={item.icon || (item.key === "onboarding" ? "companies" : item.key)} size={nested ? 22 : 24} />
      <span className="menu-options-label"><UiText text={item.label} /></span>
    </button>
  );

  return (
    <nav className="dashboard-sidebar-menu-container" aria-label={tUi("Dashboard navigation")}>
      {entries.map((entry) => {
        if (!entry.group) return renderItem(entry.item);
        const meta = groups[entry.group] || { label: entry.group, icon: entry.group };
        const open = openGroup === entry.group;
        const hasActive = entry.items.some((item) => item.key === activeMenu);
        const panelId = `${baseId}-${entry.group}`;
        return (
          <div className={`menu-group${open ? " is-open" : ""}`} key={entry.group}>
            <button type="button" className={`menu-options menu-group-header${hasActive ? " has-active" : ""}`} onClick={() => toggleGroup(entry.group)} aria-expanded={open} aria-controls={panelId} data-log-title={`Menu group: ${meta.label}`} title={collapsed ? tUi(meta.label) : undefined}>
              <DashboardShellIcon name={meta.icon} size={24} />
              <span className="menu-options-label"><UiText text={meta.label} /></span>
              <DashboardShellIcon name="chevron" size={18} className="menu-group-chevron" />
            </button>
            <div className="menu-group-items" id={panelId}><div className="menu-group-items-list">{entry.items.map((item) => renderItem(item, true))}</div></div>
          </div>
        );
      })}
    </nav>
  );
}
