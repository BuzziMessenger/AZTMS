import { collection, doc, getDoc, getDocs, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";

const originalFetch = window.fetch.bind(window);

// Werkgeverswachtwoord
const EMPLOYER_PASSWORD = "AZexpress2027";

function jsonResponse(data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function wrap(value: unknown) {
  return { value, data: value, success: true, ok: true };
}

async function handleApi(url: string, init?: RequestInit): Promise<Response | null> {
  const method = (init?.method || "GET").toUpperCase();
  let body: Record<string, unknown> = {};
  try {
    if (init?.body && typeof init.body === "string") body = JSON.parse(init.body);
  } catch {
    // geen JSON body
  }

  // --- INLOGGEN WERKGEVER: POST /api/auth/employer ---
  if (url.includes("/api/auth/employer")) {
    const password =
      (body.password as string) ||
      (body.employerPassword as string) ||
      (body.pass as string) ||
      (body.code as string) ||
      "";

    // Verkeerd wachtwoord -> niet inloggen
    if (password !== EMPLOYER_PASSWORD) {
      return jsonResponse(wrap({ ok: false, success: false, error: "Onjuist wachtwoord" }));
    }

    // Wachtwoord klopt -> werkgever automatisch aanmaken als hij nog niet bestaat
    try {
      const ref = doc(db, "settings", "employer");
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          employerName: "AZexpress",
          configured: true,
          hasPassword: true,
          createdAt: serverTimestamp(),
        });
      }
      return jsonResponse(
        wrap({
          ok: true,
          success: true,
          employer: { employerName: "AZexpress", configured: true },
          token: "employer-token",
        })
      );
    } catch {
      // Firestore even niet bereikbaar, maar wachtwoord klopt dus toch doorlaten
      return jsonResponse(
        wrap({
          ok: true,
          success: true,
          employer: { employerName: "AZexpress", configured: true },
          token: "employer-token",
        })
      );
    }
  }

  // --- INLOGGEN CHAUFFEUR: POST /api/auth/driver ---
  if (url.includes("/api/auth/driver")) {
    const rawName =
      (body.driverName as string) ||
      (body.name as string) ||
      (body.driver as string) ||
      (body.username as string) ||
      "";
    const name = rawName.trim();
    if (!name) {
      return jsonResponse(wrap({ ok: false, success: false, error: "Voer een naam in" }));
    }

    try {
      const snap = await getDocs(collection(db, "drivers"));
      const found = snap.docs.find((d) => {
        const data = d.data() as Record<string, unknown>;
        return ((data.name as string) || d.id).toLowerCase() === name.toLowerCase();
      });

      if (found) {
        return jsonResponse(
          wrap({ ok: true, success: true, driver: { id: found.id, ...found.data() }, token: "demo-token" })
        );
      }

      // Bestaat nog niet -> automatisch aanmaken
      const newDriver = {
        name,
        createdAt: serverTimestamp(),
        createdBySelf: true,
        active: true,
        pin: body.pin || null,
        phone: body.phone || null,
      };
      await setDoc(doc(db, "drivers", name), newDriver);

      return jsonResponse(
        wrap({ ok: true, success: true, isNew: true, driver: { id: name, ...newDriver }, token: "demo-token" })
      );
    } catch {
      return jsonResponse(
        wrap({ ok: true, success: true, driver: { id: name, name }, token: "demo-token" })
      );
    }
  }

  // --- GET /api/auth/employer-status ---
  // Nu altijd configured: true, want het wachtwoord staat vast
  if (url.includes("/api/auth/employer-status")) {
    return jsonResponse(
      wrap({ configured: true, hasPassword: true, employerName: "AZexpress" })
    );
  }

  // --- GET /api/fleet/driver-names ---
  if (url.includes("/api/fleet/driver-names")) {
    try {
      const snap = await getDocs(collection(db, "drivers"));
      const names = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return (data.name as string) || d.id;
      });
      return jsonResponse(wrap(names));
    } catch {
      return jsonResponse(wrap([]));
    }
  }

  // --- GET /api/fleet/client-names ---
  if (url.includes("/api/fleet/client-names")) {
    try {
      const snap = await getDocs(collection(db, "clients"));
      const names = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return (data.name as string) || d.id;
      });
      return jsonResponse(wrap(names));
    } catch {
      return jsonResponse(wrap([]));
    }
  }

  // --- ALLE ANDERE /api/... ---
  if (url.includes("/api/")) {
    if (method === "POST") {
      return jsonResponse(wrap({ ok: true, success: true, ...body }));
    }
    return jsonResponse(wrap([]));
  }

  return null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(window as any).fetch = async (input: any, init?: RequestInit): Promise<Response> => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input?.url;
  if (typeof url === "string" && url.includes("/api/")) {
    const handled = await handleApi(url, init);
    if (handled) return handled;
  }
  return originalFetch(input, init);
};

export {};
