import { useState } from "react";
import { isUploadPath, PrivateUploadImage, readUpload } from "./PrivateUpload";
import { useAccountSession } from "../utils/session";

const unavailable = "Attachment unavailable. Please try again later.";

export default function StudentNoticeAttachment({ url, name, type }) {
  const [error, setError] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const valid = isUploadPath(url);
  const { token } = useAccountSession();
  const image = type?.startsWith("image/");

  const download = async () => {
    setError(false);
    setDownloading(true);
    try {
      const blob = await readUpload(url, token);
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = name || url.split("/").pop();
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    } catch {
      setError(true);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="rounded-xl border bg-gray-50 p-4">
      <p className="mb-2 text-xs font-bold text-gray-700">Attachment</p>
      {valid && image && !error && (
        <PrivateUploadImage path={url} alt={name || "Notice attachment"} onError={() => setError(true)} className="h-auto max-h-80 max-w-full rounded-lg border object-contain" />
      )}
      {valid && !image && (
        <button type="button" onClick={download} disabled={downloading} className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 focus-visible:ring-2 focus-visible:ring-red-600 disabled:opacity-60">
          {downloading ? "Downloading…" : "Download attachment"}
        </button>
      )}
      {name && <p className="mt-2 break-words text-xs text-gray-500">{name}</p>}
      {(error || !valid) && <p role="alert" className="mt-2 text-sm text-red-700">{unavailable}</p>}
    </div>
  );
}
