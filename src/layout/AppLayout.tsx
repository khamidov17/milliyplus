import { SidebarProvider } from "../context/SidebarContext";
import { useSidebar } from "../context/useSidebar";
import { Outlet } from "react-router";
import AppHeader from "./AppHeader";
import Backdrop from "./Backdrop";
import AppSidebar, { MobileTabBar } from "./AppSidebar";
import { useMobileTabBar } from "./sidebarNav";
import { DashboardPreviewBanner } from "../components/DashboardPreviewBanner";
import { Suspense, lazy } from "react";
import { useApp } from "../context/useApp";

// The search modal renders question text through KaTeX (~80 KB gzipped). It is
// only mounted while open, so that chunk is no longer on every page's first load.
const SearchModal = lazy(() => import("../components/SearchModal").then((m) => ({ default: m.SearchModal })));

const LayoutContent: React.FC = () => {
  const { isExpanded, isHovered, isMobileOpen } = useSidebar();
  const hasTabBar = useMobileTabBar() !== null;
  const { isSearchOpen } = useApp();

  return (
    <div className="min-h-screen xl:flex">
      <div>
        <AppSidebar />
        <Backdrop />
        {isSearchOpen && (
          <Suspense fallback={null}>
            <SearchModal />
          </Suspense>
        )}
      </div>
      <div
        className={`min-w-0 flex-1 transition-all duration-300 ease-in-out ${
          isExpanded || isHovered ? "lg:ml-[244px]" : "lg:ml-[90px]"
        } ${isMobileOpen ? "ml-0" : ""}`}
      >
        {/* z-30, not TailAdmin's z-99999: every dialog in this app is z-50, so a
            higher header renders on top of its own modals and stays clickable
            through the scrim. Below Backdrop (z-40) and the sidebar (z-50). */}
        <div className="sticky top-0 z-30">
          <DashboardPreviewBanner />
          <AppHeader />
        </div>
        <div className={`mx-auto max-w-(--breakpoint-2xl) p-4 md:p-6 lg:px-10 lg:pt-2 lg:pb-8 ${hasTabBar ? "pb-24" : ""}`}>
          <Outlet />
        </div>
        <MobileTabBar />
      </div>
    </div>
  );
};

const AppLayout: React.FC = () => {
  return (
    <SidebarProvider>
      <LayoutContent />
    </SidebarProvider>
  );
};

export default AppLayout;
