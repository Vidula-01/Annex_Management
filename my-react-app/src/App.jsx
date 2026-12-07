import { lazy, Suspense, useEffect } from "react";
import { Routes, Route, Link, useLocation } from "react-router-dom";
import { Session, PageSkeleton } from "./Shared";
import PublicSite from "./PublicSite";

// Split admin, resident, and auth bundles so public visitors never download workspace code.
const Account = lazy(() => import("./Account"));
const Dashboard = lazy(() => import("./Dashboard"));
const Operations = lazy(() => import("./Operations"));
const Rooms = lazy(() => import("./Rooms"));
const Residents = lazy(() => import("./Residents"));
const Profile = lazy(() => import("./Profile"));
const Services = lazy(() => import("./Services"));

const routes = {
  "/admin/stays": ["Check-in & out", Rooms, "admin"],
  "/admin/payments": ["Payments", Operations, "admin"],
  "/admin/complaints": ["Complaints", Operations, "admin"],
  "/admin/notices": ["Notices", Operations, "admin"],
  "/admin/requests": ["Requests", Operations, "admin"],
  "/admin/settings": ["Settings", Operations, "admin"],
  "/admin/messages": ["Messages", Operations, "admin"],
  "/admin/reports": ["Reports", Operations, "admin"],
  "/resident/payments": ["Payments", Services, "resident"],
  "/resident/complaints": ["Complaints", Services, "resident"],
  "/resident/requests": ["Requests", Services, "resident"],
  "/resident/notices": ["Notices", Services, "resident"],

  "/change-password": ["Change password", Account, ""],
  "/facilities": ["Facilities | Annex", PublicSite, ""],
  "/login": ["Login", Account, ""],
  "/about": ["About | Annex", PublicSite, ""],
  "/forgot-password": ["Forgot password", Account, ""],
  "/contact": ["Contact | Annex", PublicSite, ""],
  "/": ["Welcome | Annex Living", PublicSite, ""],
  "/rooms": ["Rooms | Annex", PublicSite, ""],
  "/rooms/:id": ["Room details | Annex", PublicSite, ""],
  "/gallery": ["Gallery | Annex", PublicSite, ""],
  "/resident/dashboard": ["Resident dashboard", Profile, "resident"],
  "/resident/services": ["Resident services", Services, "resident"],
  "/admin/dashboard": ["Admin dashboard | Annex", Dashboard, "admin"],
  "/admin/residents": ["Residents", Residents, "admin"],
  "/admin/rooms": ["Rooms and beds", Rooms, "admin"],
  "/admin/operations": ["Annex operations", Operations, "admin"],
};

export default function App() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Routes>
        {Object.entries(routes).map(([path, [title, Page, role]]) => (
          <Route
            key={path}
            path={path}
            caseSensitive
            element={
              <>
                <title>{title}</title>
                {role || path === "/change-password" ? (
                  <Session key={path} role={role} Page={Page} />
                ) : (
                  <Page key={path} />
                )}
              </>
            }
          />
        ))}
        <Route
          path="*"
          element={
            <main className="section">
              <title>Page not found</title>
              <h1>Page not found</h1>
              <Link to="/">Home</Link>
            </main>
          }
        />
      </Routes>
    </Suspense>
  );
}
