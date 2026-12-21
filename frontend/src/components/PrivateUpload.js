import { useEffect, useState } from "react";
import axios from "axios";
import { API_ORIGIN } from "../utils/apiOrigin";
import { useAccountSession } from "../utils/session";

export function isUploadPath(path) {
  return typeof path === "string" && /^\/uploads\/(?:helpdesk-proofs\/)?[a-zA-Z0-9_.-]+$/.test(path);
}

export async function readUpload(path, token, signal) {
  if (!isUploadPath(path)) throw new Error("Invalid attachment path.");
  const { data } = await axios.get(API_ORIGIN + path, {
    headers: { Authorization: `Bearer ${token}` },
    responseType: "blob",
    signal,
  });
  return data;
}

export function PrivateUploadImage({ path, alt, onError, ...props }) {
  const { token } = useAccountSession();
  const [preview, setPreview] = useState(null);
  const [failed, setFailed] = useState(null);
  useEffect(() => {
    if (!path || !token) return;
    const controller = new AbortController();
    let objectUrl;
    readUpload(path, token, controller.signal).then((blob) => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob);
      setPreview({ path, token, objectUrl });
    }).catch(() => {
      if (!controller.signal.aborted) setFailed({ path, token });
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [path, token]);

  useEffect(() => {
    if (failed?.path === path && failed?.token === token) onError?.();
  }, [failed, onError, path, token]);

  if (!preview || preview.path !== path || preview.token !== token) return null;
  return <img src={preview.objectUrl} alt={alt} onError={onError} {...props} />;
}

export function PrivateUploadLink({ path, staffToken, children, className }) {
  const { token } = useAccountSession();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const open = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const blob = await readUpload(path, staffToken || token);
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.click();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return <>
    <button type="button" className={className} onClick={open} disabled={busy}>{children}</button>
    {failed && <p role="alert" className="text-xs text-red-700">Attachment unavailable.</p>}
  </>;
}
