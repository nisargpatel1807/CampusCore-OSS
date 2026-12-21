const configuredOrigin = process.env.REACT_APP_API_URL?.trim();
export const API_ORIGIN = configuredOrigin
  ? configuredOrigin.replace(/\/+$/, "")
  : process.env.NODE_ENV === "production" ? "" : "http://localhost:5000";
