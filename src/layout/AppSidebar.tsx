import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { ChevronsLeft, ChevronsRight, Eye, Plus, X } from "lucide-react";

import { ChevronDownIcon } from "../icons";
import { useSidebar } from "../context/useSidebar";
import SidebarWidget from "./SidebarWidget";
import { useApp } from "../context/useApp";
import { useIsB2C } from "../hooks/useProductMode";
import { useWrongQuestionCount } from "../hooks/useRegiston";
import { buildNav, TAB_BAR_LABELS, useMobileTabBar, type NavItem } from "./sidebarNav";

const StudentSubjectManagerModal = lazy(() =>
  import("../components/StudentSubjectManagerModal").then((m) => ({ default: m.StudentSubjectManagerModal })),
);

type MenuType = "main" | "others" | "bottom";


const AppSidebar: React.FC = () => {
  const { isExpanded, isMobileOpen, isHovered, setIsHovered, toggleSidebar } = useSidebar();
  const location = useLocation();
  const navigate = useNavigate();
  const {
    userRole,
    realUserRole,
    isDashboardPreview,
    enterDashboardPreview,
    exitDashboardPreview,
  } = useApp();
  const isB2C = useIsB2C();
  const isStudentNav = isB2C || userRole === "student";
  const wrongQuestionCount = useWrongQuestionCount(isStudentNav);
  const { main: navItems, others: othersItems, bottom: bottomItems, showAddSubjects } = useMemo(
    () => buildNav(userRole, isB2C, wrongQuestionCount),
    [userRole, isB2C, wrongQuestionCount],
  );
  const [isSubjectModalOpen, setIsSubjectModalOpen] = useState(false);
  const [isPreviewMenuOpen, setIsPreviewMenuOpen] = useState(false);
  const previewMenuRef = useRef<HTMLDivElement | null>(null);

  const [openSubmenu, setOpenSubmenu] = useState<{
    type: MenuType;
    index: number;
  } | null>(null);
  const [subMenuHeight, setSubMenuHeight] = useState<Record<string, number>>(
    {}
  );
  const subMenuRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // const isActive = (path: string) => location.pathname === path;
  const isActive = useCallback(
    (path: string) => location.pathname === path,
    [location.pathname]
  );

  useEffect(() => {
    let submenuMatched = false;
    ["main", "others"].forEach((menuType) => {
      const items = menuType === "main" ? navItems : othersItems;
      items.forEach((nav, index) => {
        if (nav.subItems) {
          nav.subItems.forEach((subItem) => {
            if (isActive(subItem.path)) {
              setOpenSubmenu({
                type: menuType as MenuType,
                index,
              });
              submenuMatched = true;
            }
          });
        }
      });
    });

    if (!submenuMatched) {
      setOpenSubmenu(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sync the open submenu on navigation only; re-running when the nav list changes (e.g. the mistakes badge count) would collapse a submenu the user opened
  }, [location, isActive]);

  useEffect(() => {
    if (openSubmenu !== null) {
      const key = `${openSubmenu.type}-${openSubmenu.index}`;
      if (subMenuRefs.current[key]) {
        setSubMenuHeight((prevHeights) => ({
          ...prevHeights,
          [key]: subMenuRefs.current[key]?.scrollHeight || 0,
        }));
      }
    }
  }, [openSubmenu]);

  useEffect(() => {
    if (!isPreviewMenuOpen) return;

    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!previewMenuRef.current?.contains(event.target as Node)) {
        setIsPreviewMenuOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsPreviewMenuOpen(false);
    };

    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isPreviewMenuOpen]);

  const handleSubmenuToggle = (index: number, menuType: MenuType) => {
    setOpenSubmenu((prevOpenSubmenu) => {
      if (
        prevOpenSubmenu &&
        prevOpenSubmenu.type === menuType &&
        prevOpenSubmenu.index === index
      ) {
        return null;
      }
      return { type: menuType, index };
    });
  };

  const showLabels = isExpanded || isHovered || isMobileOpen;

  const itemClass = (active: boolean) =>
    `group flex h-[50px] w-full items-center gap-3.5 rounded-2xl text-[15px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-500 ${
      active
        ? "neu-inset-sm font-semibold text-brand-900 dark:bg-white/5 dark:text-white"
        : "font-medium text-gray-600 hover:text-brand-900 dark:text-gray-300 dark:hover:bg-white/5 dark:hover:text-white"
    } ${showLabels ? "justify-start px-4" : "justify-center px-4 lg:px-0"}`;

  const iconClass = "flex shrink-0 items-center justify-center [&_svg]:size-5";

  const renderMenuItems = (items: NavItem[], menuType: MenuType) => (
    <ul className="flex flex-col gap-2.5">
      {items.map((nav, index) => {
        const submenuOpen = openSubmenu?.type === menuType && openSubmenu?.index === index;
        return (
          <li key={nav.name}>
            {nav.subItems ? (
              <button type="button" onClick={() => handleSubmenuToggle(index, menuType)} className={itemClass(false)}>
                <span className={iconClass}>{nav.icon}</span>
                {showLabels && <span className="truncate">{nav.name}</span>}
                {showLabels && (
                  <ChevronDownIcon
                    className={`ml-auto h-5 w-5 transition-transform duration-200 ${submenuOpen ? "rotate-180 text-brand-500" : ""}`}
                  />
                )}
              </button>
            ) : (
              nav.path && (
                <Link
                  to={nav.path}
                  aria-current={isActive(nav.path) ? "page" : undefined}
                  className={itemClass(isActive(nav.path))}
                  title={showLabels ? undefined : nav.name}
                >
                  <span className={`${iconClass} relative ${isActive(nav.path) ? "text-brand-500 dark:text-brand-400" : ""}`}>
                    {nav.icon}
                    {!showLabels && nav.badge !== undefined && nav.badge > 0 && (
                      <span aria-hidden="true" className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-error-500 ring-2 ring-[#E6EBF1] dark:ring-gray-900" />
                    )}
                  </span>
                  {showLabels && <span className="min-w-0 flex-1 truncate">{nav.name}</span>}
                  {showLabels && nav.badge !== undefined && nav.badge > 0 && (
                    <span className="neu-inset-sm flex h-6 min-w-[30px] items-center justify-center rounded-xl px-1.5 text-xs font-bold text-error-700 dark:bg-error-500/15 dark:text-error-400">
                      {nav.badge}
                    </span>
                  )}
                  {showLabels && isActive(nav.path) && (
                    <span aria-hidden="true" className="h-[7px] w-[7px] shrink-0 rounded-full bg-success-500" />
                  )}
                </Link>
              )
            )}
            {nav.subItems && showLabels && (
              <div
                ref={(el) => {
                  subMenuRefs.current[`${menuType}-${index}`] = el;
                }}
                className="overflow-hidden transition-all duration-300"
                style={{ height: submenuOpen ? `${subMenuHeight[`${menuType}-${index}`]}px` : "0px" }}
              >
                <ul className="mt-1 ml-9 space-y-1">
                  {nav.subItems.map((subItem) => (
                    <li key={subItem.name}>
                      <Link
                        to={subItem.path}
                        className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                          isActive(subItem.path)
                            ? "neu-inset-sm text-brand-900 dark:bg-brand-500/15 dark:text-white"
                            : "text-gray-600 hover:text-brand-900 dark:text-gray-300 dark:hover:bg-white/5"
                        }`}
                      >
                        {subItem.name}
                        <span className="ml-auto flex items-center gap-1">
                          {subItem.new && (
                            <span className="neu-inset-sm rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
                              new
                            </span>
                          )}
                          {subItem.pro && (
                            <span className="neu-inset-sm rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
                              pro
                            </span>
                          )}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <aside
      className={`fixed top-0 left-0 z-50 mt-16 flex h-[calc(100dvh-4rem)] flex-col neu-surface px-4 text-gray-900 transition-all duration-300 ease-in-out dark:border-r dark:border-gray-800 dark:bg-gray-900 lg:mt-0 lg:h-screen
        ${isExpanded || isMobileOpen || isHovered ? "w-[244px]" : "w-[90px]"}
        ${isMobileOpen ? "translate-x-0" : "-translate-x-full"}
        lg:translate-x-0`}
      onMouseEnter={() => !isExpanded && setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div
        className={`hidden gap-2 pt-7 pb-7 lg:flex ${
          showLabels ? "items-center justify-between pl-3" : "flex-col items-center justify-center"
        }`}
      >
        {/* Product wordmark. TailAdmin's own logo files shipped with the
            template and must never appear in the product. */}
        <Link to="/" className="flex min-w-0 items-center gap-2.5" aria-label="Milliy Sertifikat bosh sahifasi">
          <span className="neu-raised-sm flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] dark:bg-white/5">
            <LogoMark className="h-[26px] w-[26px]" />
          </span>
          {showLabels && (
            <span className="font-display text-[14px] leading-[1.15] font-semibold text-brand-900 dark:text-white">
              Milliy Sertifikat
            </span>
          )}
        </Link>
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label={isExpanded ? "Yon panelni yig'ish" : "Yon panelni ochish"}
          title={isExpanded ? "Yon panelni yig'ish" : "Yon panelni ochish"}
          aria-expanded={isExpanded}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-gray-500 transition-colors hover:text-brand-900 focus-visible:outline-2 focus-visible:outline-brand-500 dark:text-gray-500 dark:hover:bg-white/5 dark:hover:text-gray-200"
        >
          {isExpanded ? (
            <ChevronsLeft aria-hidden="true" className="h-4 w-4" />
          ) : (
            <ChevronsRight aria-hidden="true" className="h-4 w-4" />
          )}
        </button>
      </div>
      {/* -mx-4 px-4: the scroll box clips box-shadows, so it spans the full
          sidebar width and the raised items keep their soft edge. */}
      <div className="-mx-4 flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-4 no-scrollbar lg:pt-0">
        <nav aria-label="Asosiy menyu" className="mb-6 flex flex-col gap-4">
          {renderMenuItems(navItems, "main")}
          {othersItems.length > 0 && (
            <div>
              {showLabels ? (
                <p className="mb-2 px-4 text-xs font-medium uppercase tracking-wide text-gray-500">Boshqalar</p>
              ) : (
                <div aria-hidden="true" className="mx-auto mb-2 h-px w-7 rounded-full bg-gray-300 dark:bg-gray-800" />
              )}
              {renderMenuItems(othersItems, "others")}
            </div>
          )}
        </nav>
        {(bottomItems.length > 0 || showAddSubjects) && (
          <div className="mt-auto mb-4 flex flex-col gap-2.5">
            {bottomItems.length > 0 && renderMenuItems(bottomItems, "bottom")}
            {showAddSubjects && (
              <button
                type="button"
                onClick={() => setIsSubjectModalOpen(true)}
                title={showLabels ? undefined : "Fan qo'shish"}
                className={`mt-1 flex h-11 w-full items-center rounded-2xl neu-raised-sm text-[15px] font-medium text-gray-600 transition-colors hover:text-brand-600 active:neu-inset-sm focus-visible:outline-2 focus-visible:outline-brand-500 dark:border-[1.5px] dark:border-dashed dark:border-gray-700 dark:text-gray-300 dark:hover:border-brand-400 dark:hover:text-brand-300 ${
                  showLabels ? "justify-start gap-3.5 px-4" : "justify-center px-2"
                }`}
              >
                <Plus aria-hidden="true" className="h-[18px] w-[18px] shrink-0" />
                {showLabels && <span className="truncate">Fan qo'shish</span>}
              </button>
            )}
          </div>
        )}
        {!isB2C && realUserRole === "superadmin" && (
          <div ref={previewMenuRef} className="relative mt-auto pb-4 pt-2">
            {isPreviewMenuOpen && (
              <div
                id="dashboard-preview-menu"
                aria-label="Dashboard andozasini tanlash"
                className={`absolute bottom-full z-50 mb-2 rounded-2xl neu-raised p-1.5 dark:border dark:border-gray-800 dark:bg-gray-900 ${
                  showLabels ? "left-0 right-0" : "left-0 w-56"
                }`}
              >
                {([
                  ["student", "O'quvchi (B2C)"],
                  ["teacher", "O'qituvchi (B2B)"],
                  ["center_admin", "Markaz admini (B2B)"],
                ] as const).map(([role, label]) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => {
                      enterDashboardPreview(role);
                      setIsPreviewMenuOpen(false);
                      navigate("/");
                    }}
                    className="w-full rounded-xl px-3 py-2.5 text-left text-sm font-medium text-gray-700 transition-colors hover:text-brand-900 active:neu-inset-sm focus-visible:outline-2 focus-visible:outline-brand-500 dark:text-gray-200 dark:hover:bg-brand-500/15 dark:hover:text-white"
                  >
                    {label}
                  </button>
                ))}
                {isDashboardPreview && (
                  <>
                    <div className="my-1 border-t border-gray-300 dark:border-gray-800" />
                    <button
                      type="button"
                      onClick={() => {
                        exitDashboardPreview();
                        setIsPreviewMenuOpen(false);
                        navigate("/");
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-gray-700 transition-colors hover:text-brand-900 active:neu-inset-sm focus-visible:outline-2 focus-visible:outline-brand-500 dark:text-gray-200 dark:hover:bg-gray-800"
                    >
                      <X aria-hidden="true" className="h-4 w-4" />
                      Superadminga qaytish
                    </button>
                  </>
                )}
              </div>
            )}
            <button
              type="button"
              aria-controls="dashboard-preview-menu"
              aria-expanded={isPreviewMenuOpen}
              aria-label="Dashboard andozasini ko'rish"
              onClick={() => setIsPreviewMenuOpen((open) => !open)}
              className={`flex h-11 w-full items-center rounded-2xl neu-raised-sm text-brand-900 transition-colors hover:text-brand-600 active:neu-inset-sm aria-expanded:neu-inset-sm focus-visible:outline-2 focus-visible:outline-brand-500 dark:border-[1.5px] dark:border-gray-800 dark:bg-white/5 dark:text-gray-200 dark:hover:bg-white/10 ${
                showLabels ? "justify-between gap-3 px-3.5" : "justify-center px-2"
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <Eye aria-hidden="true" className="h-[18px] w-[18px] shrink-0" />
                {showLabels && (
                  <span className="truncate text-sm font-semibold">
                    {isDashboardPreview ? "Andozani almashtirish" : "Andoza ko'rish"}
                  </span>
                )}
              </span>
              {showLabels && (
                <ChevronDownIcon
                  aria-hidden="true"
                  className={`h-4 w-4 shrink-0 transition-transform ${isPreviewMenuOpen ? "rotate-180" : ""}`}
                />
              )}
            </button>
          </div>
        )}
      </div>
      <SidebarWidget collapsed={!showLabels} />
      {showAddSubjects && (
        <Suspense fallback={null}>
          <StudentSubjectManagerModal
            isOpen={isSubjectModalOpen}
            onClose={() => setIsSubjectModalOpen(false)}
          />
        </Suspense>
      )}
    </aside>
  );
};

/** The Registon mark: a Lojuvard eight-point star with a Firuza centre. */
export function LogoMark({ className = "h-[30px] w-[30px]" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`shrink-0 text-brand-900 dark:text-white ${className}`}>
      <path d="M5 5h14v14H5z" fill="currentColor" />
      <path d="M12 2.1L21.9 12 12 21.9 2.1 12z" fill="currentColor" />
      <circle cx="12" cy="12" r="3.2" fill="#0C9C94" />
    </svg>
  );
}

export function MobileTabBar() {
  const items = useMobileTabBar();
  const { pathname } = useLocation();
  if (!items) return null;
  return (
    <nav
      aria-label="Asosiy bo'limlar"
      className="fixed inset-x-0 bottom-0 z-30 neu-surface px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] shadow-[0_-8px_20px_-6px_#C3CCD7] dark:border-t dark:border-gray-800 dark:bg-gray-900 dark:shadow-none md:hidden"
    >
      <ul className="flex gap-1">
        {items.map((item) => {
          const active = pathname === item.path;
          return (
            <li key={item.path} className="flex-1">
              <Link
                to={item.path!}
                aria-current={active ? "page" : undefined}
                className={`flex h-14 flex-col items-center justify-center gap-1 rounded-2xl text-xs [&_svg]:size-[22px] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-500 ${
                  active ? "neu-inset-sm font-semibold text-brand-900 [&_svg]:text-brand-500 dark:bg-white/5 dark:text-white dark:[&_svg]:text-brand-400" : "font-medium text-gray-600 active:neu-inset-sm dark:text-gray-300"
                }`}
              >
                {item.icon}
                <span className="truncate">{TAB_BAR_LABELS[item.path!]}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export default AppSidebar;
