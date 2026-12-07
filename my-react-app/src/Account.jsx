import { Link, useLocation, useNavigate } from "react-router-dom";
import { useState } from "react";
import { request } from "./api";
export default function Account() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(1);
  const [identifier, setIdentifier] = useState("");
  const [token, setToken] = useState("");
  async function send(e) {
    e.preventDefault();
    const f = e.currentTarget;
    const values = Object.fromEntries(new FormData(f));
    if (values.newPassword !== values.confirm)
      return setMessage("Passwords do not match");
    delete values.confirm;
    setBusy(true);
    setMessage("");
    try {
      switch (f.id) {
        case "f1":
          await request("auth/forgot-password", "POST", {
            identifier: values.identifier.trim(),
          });
          setIdentifier(values.identifier.trim());
          setStep(2);
          break;
        case "f2":
          setToken(
            (
              await request("auth/verify-otp", "POST", {
                identifier,
                otp: values.otp.trim(),
              })
            ).resetToken,
          );
          setStep(3);
          break;
        case "f3":
          await request("auth/reset-password", "POST", {
            resetToken: token,
            newPassword: values.newPassword,
          });
          navigate("/login");
          break;
        default:
          navigate(
            (
              await request(
                f.id === "cp-form" ? "auth/change-password" : "auth/login",
                "POST",
                values,
              )
            ).redirect,
          );
      }
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }
  if (pathname.replace(/\/$/, "") === "/login")
    return (
      <div className="auth-wrap">
        <div className="card auth-card">
          <span
            className="eyebrow"
            style={{
              color: "var(--brand-ink)",
              fontSize: ".72rem",
              fontWeight: "800",
              letterSpacing: ".14em",
            }}
          >
            WELCOME BACK
          </span>
          <h1>Sign in to your account</h1>
          <p className="hint">
            Access your resident or management workspace securely.
          </p>
          <form onSubmit={send} id="login-form" autoComplete="on">
            <label htmlFor="username">Username</label>
            <input
              id="username"
              name="username"
              autoComplete="username"
              required
            />
            <label htmlFor="password">Password</label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
            <p id="msg" className="error" role="alert">
              {message}
            </p>
            <button disabled={busy} className="btn" style={{ width: "100%" }}>
              Log in
            </button>
          </form>
          <p>
            <Link to="/forgot-password">Forgot password?</Link> &middot;{" "}
            <Link to="/">Back to website</Link>
          </p>
          <p className="hint">
            Accounts are created by the annex administrator.
          </p>
        </div>
      </div>
    );
  if (pathname.replace(/\/$/, "") === "/change-password")
    return (
      <div className="auth-wrap">
        <div className="card auth-card">
          <h1>Change password</h1>
          <p className="hint">
            Use at least 10 characters with upper-case, lower-case and a digit.
          </p>
          <form onSubmit={send} id="cp-form">
            <label htmlFor="currentPassword">
              Current (or temporary) password
            </label>
            <input
              id="currentPassword"
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              required
            />
            <label htmlFor="newPassword">New password</label>
            <input
              id="newPassword"
              name="newPassword"
              type="password"
              autoComplete="new-password"
              required
            />
            <label htmlFor="confirm">Confirm new password</label>
            <input
              id="confirm"
              name="confirm"
              type="password"
              autoComplete="new-password"
              required
            />
            <p id="msg" className="error" role="alert">
              {message}
            </p>
            <button disabled={busy} className="btn" style={{ width: "100%" }}>
              Change password
            </button>
          </form>
        </div>
      </div>
    );
  return (
    <div className="auth-wrap">
      <div className="card auth-card">
        <span
          className="eyebrow"
          style={{
            color: "var(--brand-ink)",
            fontSize: ".72rem",
            fontWeight: "800",
            letterSpacing: ".14em",
          }}
        >
          ACCOUNT RECOVERY
        </span>
        <h1>Reset your password</h1>
        <p className="hint">
          Weâ€™ll help you securely regain access to your Annex account.
        </p>
        <form onSubmit={send} id="f1">
          <div id="s1" hidden={step !== 1}>
            <label htmlFor="identifier">Username or registered email</label>
            <input id="identifier" name="identifier" required />
            <p className="hint">
              If an account matches, a 6-digit code is emailed to its registered
              address. If you cannot access that email, ask the administrator
              for a temporary password.
            </p>
            <button disabled={busy} className="btn" style={{ width: "100%" }}>
              Send code
            </button>
          </div>
        </form>
        <form onSubmit={send} id="f2">
          <div id="s2" hidden={step !== 2}>
            <p>
              If the account exists, a code was sent. It expires in 10 minutes.
            </p>
            <label htmlFor="otp">6-digit code</label>
            <input
              id="otp"
              name="otp"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength="6"
              autoComplete="one-time-code"
              required
            />
            <button disabled={busy} className="btn" style={{ width: "100%" }}>
              Verify code
            </button>
          </div>
        </form>
        <form onSubmit={send} id="f3">
          <div id="s3" hidden={step !== 3}>
            <label htmlFor="np">New password</label>
            <input
              id="np"
              name="newPassword"
              type="password"
              autoComplete="new-password"
              required
            />
            <label htmlFor="cf">Confirm new password</label>
            <input
              id="cf"
              name="confirm"
              type="password"
              autoComplete="new-password"
              required
            />
            <button disabled={busy} className="btn" style={{ width: "100%" }}>
              Reset password
            </button>
          </div>
        </form>
        <p id="msg" className="error" role="alert">
          {message}
        </p>
        <p>
          <Link to="/login">Back to login</Link>
        </p>
      </div>
    </div>
  );
}
