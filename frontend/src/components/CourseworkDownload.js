import { API_ORIGIN } from "../utils/apiOrigin";
import React, { useState } from "react";

export default function CourseworkDownload({ fileUrl, className, children }) {
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState(false);

  const download = async () => {
    setError("");
    setDownloading(true);
    try {
      const response = await fetch(API_ORIGIN + fileUrl, {
        headers: { Authorization: "Bearer " + localStorage.getItem("token") },
        cache: "no-store",
      });
      if (!response.ok) throw new Error();
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = fileUrl.split("/").pop();
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError("Could not download this coursework file.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <>
      <button type="button" className={className} onClick={download} disabled={downloading}>
        {downloading ? "Downloading?" : children}
      </button>
      {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
    </>
  );
}
