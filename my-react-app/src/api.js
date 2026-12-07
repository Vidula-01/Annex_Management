import { useEffect, useState } from "react";

export async function request(path, method = "GET", body) {
  const res = await fetch("/api/" + path, {
    method,
    credentials: "same-origin",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (
    res.status === 401 &&
    path !== "auth/login" &&
    ![
      "auth/forgot-password",
      "auth/verify-otp",
      "auth/reset-password",
    ].includes(path)
  )
    location.replace("/login");
  if (json?.code === "PASSWORD_CHANGE_REQUIRED")
    location.replace("/change-password");
  if (!res.ok || !json)
    throw Error(
      [
        json?.message || "Unable to connect to the Annex API.",
        ...(json?.errors || []),
      ].join(" – "),
    );
  return json.data;
}

export function useData(path) {
  const [result, setResult] = useState({});
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!path) return;
    let active = true;
    request(path)
      .then((data) => {
        if (active) setResult({ path, data });
      })
      .catch((error) => {
        if (active) setResult({ path, error: error.message });
      });
    return () => {
      active = false;
    };
  }, [path, version]);
  return {
    ...(result.path === path ? result : {}),
    reload: () => setVersion((v) => v + 1),
  };
}

export function useActions() {
  const [notice, setNotice] = useState(null);
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => setNotice(null), 4500);
      return () => clearTimeout(t);
    }
  }, [notice]);
  async function run(task, message, after) {
    try {
      const data = await task();
      if (message)
        setNotice({ message: typeof message === "function" ? message(data) : message });
      after?.(data);
    } catch (e) {
      setNotice({ message: e.message, error: true });
    }
  }
  function submit(path, message, after, method = "POST") {
    return (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const body = Object.fromEntries(new FormData(form));
      const button = e.nativeEvent.submitter;
      if (button) button.disabled = true;
      return run(
        () => request(path, method, body),
        message,
        () => {
          if (method === "POST") form.reset();
          after?.();
        },
      ).finally(() => {
        if (button) button.disabled = false;
      });
    };
  }
  return { notice, run, submit };
}
