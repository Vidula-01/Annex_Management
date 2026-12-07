import { Navigate } from "react-router-dom";
import { useData } from "./api";

export function Feedback({ notice, errors = [] }) {
  return (
    <>
      {errors.filter(Boolean).map((message, i) => (
        <p className="error" role="alert" key={i}>
          {message}
        </p>
      ))}
      {notice && (
        <div className={"toast " + (notice.error ? "err" : "ok")} role="status">
          {notice.message}
        </div>
      )}
    </>
  );
}

export function PageSkeleton({ label = "Loading…" }) {
  return (
    <div className="page-skeleton" role="status" aria-label={label}>
      <div className="skel-line lg" />
      <div className="skel-line" />
      <div className="skel-grid">
        <div className="stat-skeleton" />
        <div className="stat-skeleton" />
        <div className="stat-skeleton" />
      </div>
    </div>
  );
}

export { Sidebar } from "./Portal";

export function Session({ role, Page }) {
  const { data, error } = useData("auth/me");
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <PageSkeleton label="Loading account…" />;
  const { user } = data;
  if (role && user.role !== role) {
    return <Navigate to="/login" replace />;
  }
  if (role && user.mustChangePassword) {
    return <Navigate to="/change-password" replace />;
  }
  return <Page user={user} />;
}

export function Cells({ row, fields }) {
  return fields
    .split(" ")
    .map((field) => <td key={field}>{row[field] ?? "—"}</td>);
}
