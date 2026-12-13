// @ts-nocheck
import { collection, addDoc, getDocs, query, orderBy, updateDoc, doc, deleteDoc, where, setDoc, getDoc, serverTimestamp } from "firebase/firestore";
import { firestoreDb, firebaseConfigMissing } from "./firebase";
function mustDb(){ if (firebaseConfigMissing || !firestoreDb) throw new Error("Firebase is nog niet gekoppeld. Vul de 6 VITE_FIREBASE_ Secrets in GitHub in (Settings > Secrets > Actions) en wacht tot Actions groen is. Daarna harde refresh: Ctrl+F5."); return firestoreDb; }
function clean(o){ const out={}; for (const k of Object.keys(o||{})){ const v=o[k]; if (v!==undefined) out[k]=v; } return out; }
function toTrip(id, d){ return { id, tripNumber: d.tripNumber||"", client: d.client||"", tripDate: d.tripDate||"", tripType: d.tripType||"Dagrit", driver: d.driver||"", assignedDriver: d.assignedDriver||d.driver||"", plate: d.plate||"", scheduledStart: d.scheduledStart||"", scheduledEnd: d.scheduledEnd||"", status: d.status||"scheduled", startedAt: d.startedAt||null, totalDurationMs: d.totalDurationMs||0, stops: d.stops||[], comments: d.comments||[], fines: d.fines||[], signatures: d.signatures||[], invoiceAmountCents: d.invoiceAmountCents ?? null, invoiceStatus: d.invoiceStatus||"open", createdAt: d.createdAt||null }; }
export async function listTrips(){ const db=mustDb(); const snap=await getDocs(query(collection(db,"trips"), orderBy("tripDate","desc"))); return snap.docs.map(x=>toTrip(x.id, x.data())); }
export async function fetchFleetHints(){ const db=mustDb(); const [d,p,c,t]=await Promise.all([getDocs(collection(db,"drivers")),getDocs(collection(db,"plates")),getDocs(collection(db,"clients")),getDocs(collection(db,"trips"))]); const drivers=d.docs.map(x=>x.data().name||x.id).filter(Boolean); const plates=p.docs.map(x=>x.data().plate||x.id).filter(Boolean); const clients=c.docs.map(x=>x.data().name||x.id).filter(Boolean); let max=0; t.docs.forEach(x=>{ const n=parseInt(String(x.data().tripNumber||"0"),10); if(!isNaN(n)&&n>max) max=n; }); return { drivers, plates, clients, nextTripNumber: max+1 }; }
export async function listLoginDriverNames(){ try{ const h=await fetchFleetHints(); return h.drivers; }catch{ return []; } }
export async function listLoginClientNames(){ try{ const h=await fetchFleetHints(); return h.clients; }catch{ return []; } }
export async function ensureDriverExists(name){ const db=mustDb(); const n=(name||"").trim(); if(!n) return; const snap=await getDocs(query(collection(db,"drivers"), where("name","==",n))); if(snap.empty) await addDoc(collection(db,"drivers"), { name:n, createdAt: serverTimestamp() }); }
export async function ensureClientExists(name){ const db=mustDb(); const n=(name||"").trim(); if(!n) return; const snap=await getDocs(query(collection(db,"clients"), where("name","==",n))); if(snap.empty) await addDoc(collection(db,"clients"), { name:n, createdAt: serverTimestamp() }); }
export async function ensurePlateExists(plate){ const db=mustDb(); const p=(plate||"").trim().toUpperCase(); if(!p) return; const snap=await getDocs(query(collection(db,"plates"), where("plate","==",p))); if(snap.empty) await addDoc(collection(db,"plates"), { plate:p, createdAt: serverTimestamp() }); }
export async function loginEmployerWithPassword(pass){ if((pass||"").trim()!=="AZexpress2027") throw new Error("Wachtwoord klopt niet."); return { role:"werkgever", name:"Werkgever", token:"employer" }; }
export async function loginDriverByName(name, _a, _t){ const n=(name||"").trim(); if(!n) throw new Error("Vul je naam in."); await ensureDriverExists(n); return { role:"chauffeur", name:n, token:"driver:"+n }; }
export async function loginCustomerWithCode(name, code){ const n=(name||"").trim(); if(!n) throw new Error("Vul je bedrijfsnaam in."); return { role:"klant", name:n, token:"customer:"+n }; }
export async function getEmployerAuthStatus(){ return { hasPassword:true, authenticated:false }; }
export async function setupEmployerPassword(_p){ return true; }
export async function createTrip(input){ const db=mustDb(); const ref=await addDoc(collection(db,"trips"), clean({ tripNumber: input.tripNumber||"", client: input.client||"", tripDate: input.tripDate||new Date().toISOString().slice(0,10), tripType: input.tripType||"Dagrit", driver: input.driver||"", assignedDriver: input.driver||"", plate: (input.plate||"").toUpperCase(), scheduledStart: input.scheduledStart||"", scheduledEnd: input.scheduledEnd||"", status:"scheduled", totalDurationMs:0, stops:[], comments:[], fines:[], signatures:[], invoiceAmountCents:null, invoiceStatus:"open", createdAt: serverTimestamp() })); return { id: ref.id }; }
export async function startTrip(id, extra){ const db=mustDb(); const ref=doc(db,"trips",id); const cur=await getDoc(ref); const d=cur.data()||{}; if(d.status==="in_progress") return { alreadyStarted:true }; await updateDoc(ref, clean({ status:"in_progress", plate: extra?.plate||d.plate||"", client: extra?.client||d.client||"", startedAt: new Date().toISOString() })); return { alreadyStarted:false }; }
export async function setTripLoaded(id){ await updateDoc(doc(mustDb(),"trips",id), { status:"loaded" }); }
export async function setTripPaused(id){ await updateDoc(doc(mustDb(),"trips",id), { status:"paused" }); }
export async function setTripCompleted(id){ await updateDoc(doc(mustDb(),"trips",id), { status:"completed", completedAt: new Date().toISOString() }); }
export async function deleteTrip(id){ await deleteDoc(doc(mustDb(),"trips",id)); }
async function appendArray(id, field, item){ const db=mustDb(); const ref=doc(db,"trips",id); const cur=await getDoc(ref); const arr=[...(cur.data()?.[field]||[]), item]; await updateDoc(ref, { [field]: arr }); }
async function removeFromArray(id, field, itemId){ const db=mustDb(); const ref=doc(db,"trips",id); const cur=await getDoc(ref); const arr=(cur.data()?.[field]||[]).filter(x=>x.id!==itemId); await updateDoc(ref, { [field]: arr }); }
const uid=()=> Math.random().toString(36).slice(2,10)+Date.now().toString(36);
export async function addStop(id, text){ await appendArray(id,"stops",{ id:uid(), text, createdAt:new Date().toISOString() }); }
export async function deleteStop(id, sid){ await removeFromArray(id,"stops",sid); }
export async function addComment(id, text, author){ await appendArray(id,"comments",{ id:uid(), text, authorName: author||"Onbekend", createdAt:new Date().toISOString() }); }
export async function deleteComment(id, cid){ await removeFromArray(id,"comments",cid); }
export async function addFine(id, cents, reason){ await appendArray(id,"fines",{ id:uid(), amountCents:cents, reason:reason||"Boete", createdAt:new Date().toISOString() }); }
export async function deleteFine(id, fid){ await removeFromArray(id,"fines",fid); }
export async function setInvoice(id, cents, status){ await updateDoc(doc(mustDb(),"trips",id), { invoiceAmountCents:cents, invoiceStatus:status||"open" }); }
export async function addSignature(id, sig){ await appendArray(id,"signatures",{ id:uid(), ...sig, signedAt: sig.signedAt||new Date().toISOString() }); }
export async function deleteSignature(id, sid){ await removeFromArray(id,"signatures",sid); }
export async function updateSignatureAddress(tripId, sigId, addr){ const db=mustDb(); const ref=doc(db,"trips",tripId); const cur=await getDoc(ref); const arr=(cur.data()?.signatures||[]).map(s=> s.id===sigId ? {...s, ...addr} : s); await updateDoc(ref,{ signatures: arr }); }
export async function resolveSignatureAddress(tripId, sigId){ return {}; }
export async function updateTripClient(id, v){ await updateDoc(doc(mustDb(),"trips",id), { client:v||"" }); }
export async function updateTripDate(id, v){ if(v) await updateDoc(doc(mustDb(),"trips",id), { tripDate:v }); }
export async function updateTripDetails(id, o){ await updateDoc(doc(mustDb(),"trips",id), clean(o)); }
export async function updateTripSchedule(id, s, e){ await updateDoc(doc(mustDb(),"trips",id), { scheduledStart:s||"", scheduledEnd:e||"" }); }
export async function confirmTripPlate(id, plate){ await updateDoc(doc(mustDb(),"trips",id), { plate:(plate||"").toUpperCase() }); }
export async function addManagedDriver(name){ await ensureDriverExists(name); }
export async function deleteManagedDriver(name){ const db=mustDb(); const snap=await getDocs(query(collection(db,"drivers"), where("name","==",name))); for(const d of snap.docs) await deleteDoc(d.ref); }
export async function renameManagedDriver(oldName, newName){ await ensureDriverExists(newName); await deleteManagedDriver(oldName); }
export async function deletePlate(plate){ const db=mustDb(); const snap=await getDocs(query(collection(db,"plates"), where("plate","==",plate))); for(const d of snap.docs) await deleteDoc(d.ref); }
export async function deleteClient(name){ const db=mustDb(); const snap=await getDocs(query(collection(db,"clients"), where("name","==",name))); for(const d of snap.docs) await deleteDoc(d.ref); }
export async function setClientAccessCode(_n,_c){ return true; }
export async function listTripRoute(_id){ return []; }
export async function listDriverOverview(driverNames){ const db=mustDb(); const out=[]; for(const name of (driverNames||[])){ try{ const snap=await getDocs(query(collection(db,"driver_locations"), where("driverName","==",name))); let best=null; snap.docs.forEach(d=>{ const v=d.data(); if(!best||String(v.updatedAt||"")>String(best.updatedAt||"")) best=v; }); out.push({ driverName:name, latitude: best?.latitude ?? null, longitude: best?.longitude ?? null, lastSeenAt: best?.updatedAt||null, plate: best?.plate||"" }); }catch{ out.push({ driverName:name, latitude:null, longitude:null, lastSeenAt:null, plate:"" }); } } return out; }
export async function shareDriverLocation(_token, lat, lng, speed, heading){ const db=mustDb(); const name=String(_token||"").replace(/^driver:/,"")||"Onbekend"; const id="loc_"+name.replace(/[^A-Za-z0-9]+/g,"_"); await setDoc(doc(db,"driver_locations",id), { driverName:name, latitude:lat, longitude:lng, speed: speed??null, heading: heading??null, updatedAt: new Date().toISOString() }, { merge:true }); }
export async function seedSampleData(){ await createTrip({ client:"Voorbeeld Klant", tripDate:new Date().toISOString().slice(0,10), tripType:"Dagrit", driver:"Robbin Prins", plate:"", scheduledStart:"08:00", scheduledEnd:"17:00" }); }
export function setApiToken(_t){}
export function getVapidPublicKey(){ return ""; }
export async function subscribePush(_s){ return true; }
export async function sendTestPush(){ return true; }
export async function addTripDocument(id, docu){ await appendArray(id,"documents",{ id:uid(), ...docu }); }
export async function deleteTripDocument(id, did){ await removeFromArray(id,"documents",did); }
export async function fetchNextTripNumber(){ try{ const h=await fetchFleetHints(); return h.nextTripNumber; }catch{ return 1; } }
