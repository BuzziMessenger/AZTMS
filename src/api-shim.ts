import { collection, doc, getDoc, getDocs } from "firebase/firestore";
import { db } from "./firebase";
const originalFetch = window.fetch.bind(window);
function jsonResponse(data: unknown): Response {
  return new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } });
}
async function handleApi(path: string): Promise<Response | null> {
  if (path.includes("/api/auth/employer-status")) {
    try {
      const snap = await getDoc(doc(db, "settings", "employer"));
      if (snap.exists()) return jsonResponse(snap.data());
    } catch {}
    return jsonResponse({ configured: false, hasPassword: false, employerName: "" });
  }
  if (path.includes("/api/fleet/driver-names")) {
    try {
      const snap = await getDocs(collection(db, "drivers"));
      const names = snap.docs.map((d) => { const data = d.data() as Record<string, unknown>; return (data.name as string) || d.id; });
      return jsonResponse(names);
    } catch { return jsonResponse([]); }
  }
  if (path.includes("/api/fleet/client-names")) {
    try {
      const snap = await getDocs(collection(db, "clients"));
      const names = snap.docs.map((d) => { const data = d.data() as Record<string, unknown>; return (data.name as string) || d.id; });
      return jsonResponse(names);
    } catch { return jsonResponse([]); }
  }
  return null;
}
window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  if (typeof url === "string" && url.includes("/api/")) {
    const handled = await handleApi(url);
    if (handled) return handled;
  }
  return originalFetch(input as RequestInfo, init);
};
export {};
