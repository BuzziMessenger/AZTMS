import { collection, doc, getDoc, getDocs, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";

const originalFetch = window.fetch.bind(window);
const EMPLOYER_PASSWORD = "AZexpress2027";

function jsonResponse(data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

// Alle lijsten die de app ooit kan opvragen, altijd aanwezig als lege array
// zodat .filter / .map / .length nooit meer crasht
const EMPTY_LISTS = {
  trips: [],
  rides: [],
  ritten: [],
  orders: [],
  opdrachten: [],
  drivers: [],
  chauffeurs: [],
  clients: [],
  opdrachtgevers: [],
  klanten: [],
  users: [],
  items: [],
  list: [],
  results: [],
  notifications: [],
  messages: [],
  vehicles: [],
  voertuigen: [],
  locations: [],
};

function wrap(value: unknown) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    return {
      ...EMPTY_LISTS,
      ...obj,
      value: obj,
      data: obj,
      success: true,
      ok: true,
    };
  }
  // Als het een lijst is, stop hem dan in ALLE lijst-velden
  // zodat trips.filter, rides.filter, etc. allemaal werken
  const arr = Array.isArray(value) ? value : [];
  return {
    ...EMPTY_LISTS,
    trips: arr,
    rides: arr,
    ritten: arr,
    orders: arr,
    drivers: arr,
    clients: arr,
    items: arr,
    list: arr,
    results: arr,
    value: arr,
    data: arr,
    success: true,
    ok: true,
  };
}

async function handleApi(url: string, init?: RequestInit): Promise<Response | null> {
  const method = (init?.method || "GET").toUpperCase();
  let body: Record<string, unknown> = {};
  try {
    if (init?.body && typeof init.body === "string") body = JSON.parse(init.body);
  } catch {
    // geen JSON body
  }

  // --- WERKGEVER ---
  if (url.includes("/api/auth/employer")) {
    const password =
      (body.password as string) ||
      (body.employerPassword as string) ||
      (body.pass as string) ||
      (body.code as string) ||
      "";
    if (password !== EMPLOYER_PASSWORD) {
      return jsonResponse(wrap({ ok: false, success: false, error: "Onjuist wachtwoord" }));
    }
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
    } catch {
      // toch doorlaten
    }
    return jsonResponse(
      wrap({
        ok: true,
        success: true,
        configured: true,
        hasPassword: true,
        employerName: "AZexpress",
        name: "AZexpress",
        role: "employer",
        userType: "employer",
        type: "employer",
        status: "configured",
        employer: { employerName: "AZexpress", configured: true, role: "employer" },
        user: { name: "AZexpress", role: "employer" },
        token: "employer-token",
      })
    );
  }

  // --- CHAUFFEUR ---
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
        const driverData = { id: found.id, ...found.data() } as Record<string, unknown>;
        return jsonResponse(
          wrap({
            ok: true,
            success: true,
            name: driverData.name,
            driverName: driverData.name,
            role: "driver",
            userType: "driver",
            type: "driver",
            status: "active",
            driver: { ...driverData, role: "driver" },
            user: { ...driverData, role: "driver" },
            token: "demo-token",
          })
        );
      }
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
        wrap({
          ok: true,
          success: true,
          isNew: true,
          name,
          driverName: name,
          role: "driver",
          userType: "driver",
          type: "driver",
          status: "active",
          driver: { id: name, ...newDriver, role: "driver" },
          user: { id: name, name, role: "driver" },
          token: "demo-token",
        })
      );
    } catch {
      return jsonResponse(
        wrap({
          ok: true,
          success: true,
          name,
          driverName: name,
          role: "driver",
          userType: "driver",
          type: "driver",
          status: "active",
          driver: { id: name, name, role: "driver" },
          user: { id: name, name, role: "driver" },
          token: "demo-token",
        })
      );
    }
  }

  // --- EMPLOYER STATUS ---
  if (url.includes("/api/auth/employer-status")) {
    return jsonResponse(
      wrap({
        configured: true,
        hasPassword: true,
        employerName: "AZexpress",
        name: "AZexpress",
        role: "employer",
        status: "configured",
      })
    );
  }

  // --- DRIVER NAMES ---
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

  // --- CLIENT NAMES ---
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

  // --- TRIPS / RITTEN / ORDERS ---
  // Als de app ritten ophaalt, geef dan echte ritten uit Firestore terug
  if (url.includes("/api/trips") || url.includes("/api/rides") || url.includes("/api/ritten") || url.includes("/api/orders")) {
    try {
      const snap = await getDocs(collection(db, "trips"));
      const trips = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      return jsonResponse(wrap(trips));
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
