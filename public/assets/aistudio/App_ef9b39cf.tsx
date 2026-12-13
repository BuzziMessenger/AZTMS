import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createClient, SdkRequestError } from "@app/sdk";
import { uploadBlob } from "@app/blobs";
import { api, type DriverOverview, type RoutePoint, type Trip } from "./api";
import logoUrl from "container:///mnt/data/src/assets/b01c5d3d2e42f5f8-image_search_1_azexpress_nl_logo.png?width=320";
import { mountPlaceListMap, mapsDirectionsUrl } from "@meta-ai/artifact-maps/helpers";
import "@meta-ai/artifact-maps/index.css";
import { Calendar, Check, CheckCircle2, ChevronDown, FileText, Languages, Lock, MapPin, MessageSquare, Pencil, Plus, Search, Trash2, TriangleAlert, Truck, Upload, User, X } from "lucide-react";

const client = createClient(api);
type Lang = "nl" | "en" | "de" | "pl" | "ro" | "bg" | "fr" | "es" | "tr" | "uk" | "it" | "ar";
const LANGS: { code: Lang; label: string }[] = [
  { code: "nl", label: "Nederlands" }, { code: "en", label: "English" }, { code: "de", label: "Deutsch" },
  { code: "pl", label: "Polski" }, { code: "ro", label: "Română" }, { code: "bg", label: "Български" },
  { code: "fr", label: "Français" }, { code: "es", label: "Español" }, { code: "tr", label: "Türkçe" },
  { code: "uk", label: "Українська" }, { code: "it", label: "Italiano" }, { code: "ar", label: "العربية" },
];
const LOCALE: Record<Lang, string> = { nl: "nl-NL", en: "en-GB", de: "de-DE", pl: "pl-PL", ro: "ro-RO", bg: "bg-BG", fr: "fr-FR", es: "es-ES", tr: "tr-TR", uk: "uk-UA", it: "it-IT", ar: "ar-EG" };
type Dict = Record<string, Partial<Record<Lang, string>>>;
const D: Dict = {
  login: { nl: "Aanmelden", en: "Sign in", de: "Anmelden", pl: "Zaloguj się", ro: "Autentificare", bg: "Вход", fr: "Connexion", es: "Iniciar sesión", tr: "Giriş yap", uk: "Увійти", it: "Accedi", ar: "تسجيل الدخول" },
  loginDesc: { nl: "Kies hoe je verdergaat. De werkgever ziet de volledige administratie. De chauffeur logt in met alleen zijn naam en ziet alleen zijn eigen ritten, zonder financiële gegevens.", en: "Choose how to continue. The employer sees the full administration. The driver signs in with only their name and sees only their own trips, without financial data.", de: "Wähle, wie du fortfährst. Der Arbeitgeber sieht die gesamte Verwaltung. Der Fahrer meldet sich nur mit seinem Namen an und sieht nur seine eigenen Fahrten, ohne Finanzdaten.", pl: "Wybierz, jak kontynuować. Pracodawca widzi pełną administrację. Kierowca loguje się tylko imieniem i widzi tylko własne kursy, bez danych finansowych.", ro: "Alege cum continui. Angajatorul vede toată administrarea. Șoferul se conectează doar cu numele și vede doar cursele lui, fără date financiare.", bg: "Изберете как да продължите. Работодателят вижда цялата администрация. Шофьорът влиза само с името си и вижда само своите курсове, без финансови данни.", fr: "Choisissez comment continuer. L’employeur voit toute l’administration. Le chauffeur se connecte avec son seul nom et ne voit que ses propres trajets, sans données financières.", es: "Elige cómo continuar. El empleador ve toda la administración. El conductor entra solo con su nombre y ve solo sus viajes, sin datos financieros.", tr: "Nasıl devam edeceğini seç. İşveren tüm yönetimi görür. Sürücü yalnızca adıyla giriş yapar ve yalnızca kendi seferlerini görür, finansal veri olmadan.", uk: "Виберіть, як продовжити. Роботодавець бачить всю адміністрацію. Водій входить лише за ім’ям і бачить тільки свої рейси, без фінансових даних.", it: "Scegli come continuare. Il datore di lavoro vede tutta l’amministrazione. L’autista accede solo con il nome e vede solo i propri viaggi, senza dati finanziari.", ar: "اختر كيفية المتابعة. يرى صاحب العمل الإدارة الكاملة. يسجّل السائق الدخول باسمه فقط ويرى رحلاته فقط، من دون بيانات مالية." },
  driver: { nl: "Chauffeur", en: "Driver", de: "Fahrer", pl: "Kierowca", ro: "Șofer", bg: "Шофьор", fr: "Chauffeur", es: "Conductor", tr: "Sürücü", uk: "Водій", it: "Autista", ar: "السائق" },
  driverDesc: { nl: "Alleen je naam is nodig — je hoeft geen telefoonnummer in te voeren. Je ziet alleen ritten die jij hebt aangemaakt of die aan jou zijn gekoppeld.", en: "Only your name is needed — you do not have to enter a phone number. You only see trips you created or that were assigned to you.", de: "Nur dein Name ist nötig — du musst keine Telefonnummer eingeben. Du siehst nur Fahrten, die du erstellt hast oder die dir zugewiesen wurden.", pl: "Potrzebne jest tylko imię — nie musisz podawać numeru telefonu. Widzisz tylko kursy, które utworzyłeś lub które Ci przypisano.", ro: "Ai nevoie doar de nume — nu trebuie să introduci un număr de telefon. Vezi doar cursele create de tine sau atribuite ție.", bg: "Нужно е само името ви — не е необходимо да въвеждате телефонен номер. Виждате само курсове, които сте създали или са ви възложени.", fr: "Seul votre nom est nécessaire — pas besoin d’entrer un numéro de téléphone. Vous ne voyez que les trajets que vous avez créés ou qui vous ont été attribués.", es: "Solo necesitas tu nombre, no tienes que introducir un teléfono. Solo ves los viajes que creaste o que te asignaron.", tr: "Yalnızca adın gerekli — telefon numarası girmen gerekmez. Yalnızca oluşturduğun veya sana atanan seferleri görürsün.", uk: "Потрібне лише ім’я — номер телефону вводити не треба. Ви бачите лише рейси, які створили або які призначено вам.", it: "Serve solo il nome — non devi inserire un numero di telefono. Vedi solo i viaggi che hai creato o che ti sono stati assegnati.", ar: "الاسم فقط مطلوب — لا حاجة لإدخال رقم هاتف. ترى فقط الرحلات التي أنشأتها أو التي تم تعيينها لك." },
  name: { nl: "Naam", en: "Name", de: "Name", pl: "Imię", ro: "Nume", bg: "Име", fr: "Nom", es: "Nombre", tr: "Ad", uk: "Ім’я", it: "Nome", ar: "الاسم" },
  continueDriver: { nl: "Als chauffeur verder", en: "Continue as driver", de: "Als Fahrer weiter", pl: "Dalej jako kierowca", ro: "Continuă ca șofer", bg: "Продължи като шофьор", fr: "Continuer comme chauffeur", es: "Continuar como conductor", tr: "Sürücü olarak devam et", uk: "Продовжити як водій", it: "Continua come autista", ar: "المتابعة كسائق" },
  employer: { nl: "Werkgever", en: "Employer", de: "Arbeitgeber", pl: "Pracodawca", ro: "Angajator", bg: "Работодател", fr: "Employeur", es: "Empleador", tr: "İşveren", uk: "Роботодавець", it: "Datore di lavoro", ar: "صاحب العمل" },
  employerDesc: { nl: "Volledige administratie: alle ritten, bekeuringen en facturen inzien en afhandelen, en ritten aan chauffeurs koppelen.", en: "Full administration: view and handle all trips, fines and invoices, and assign trips to drivers.", de: "Vollständige Verwaltung: alle Fahrten, Bußgelder und Rechnungen einsehen und bearbeiten sowie Fahrten Fahrern zuweisen.", pl: "Pełna administracja: przeglądaj i obsługuj wszystkie kursy, mandaty i faktury oraz przypisuj kursy kierowcom.", ro: "Administrare completă: vezi și gestionează toate cursele, amenzile și facturile și atribuie curse șoferilor.", bg: "Пълна администрация: преглед и обработка на всички курсове, глоби и фактури и възлагане на курсове на шофьори.", fr: "Administration complète : voir et gérer tous les trajets, amendes et factures, et attribuer des trajets aux chauffeurs.", es: "Administración completa: ver y gestionar todos los viajes, multas y facturas, y asignar viajes a conductores.", tr: "Tam yönetim: tüm seferleri, cezaları ve faturaları görüntüle ve yönet, seferleri sürücülere ata.", uk: "Повна адміністрація: перегляд і обробка всіх рейсів, штрафів і рахунків, призначення рейсів водіям.", it: "Amministrazione completa: visualizza e gestisci tutti i viaggi, le multe e le fatture e assegna i viaggi agli autisti.", ar: "إدارة كاملة: عرض جميع الرحلات والمخالفات والفواتير ومعالجتها، وتعيين الرحلات للسائقين." },
  continueEmployer: { nl: "Als werkgever verder", en: "Continue as employer", de: "Als Arbeitgeber weiter", pl: "Dalej jako pracodawca", ro: "Continuă ca angajator", bg: "Продължи като работодател", fr: "Continuer comme employeur", es: "Continuar como empleador", tr: "İşveren olarak devam et", uk: "Продовжити як роботодавець", it: "Continua come datore di lavoro", ar: "المتابعة كصاحب عمل" },
  employerDenied: { nl: "Geen toegang als werkgever. Alleen de maker van deze app komt hierin, met zijn eigen account van deze app. Een werknemer die hierop tikt, ziet geen ritten, facturen of kaart. Kies ‘Chauffeur’ om met je naam verder te gaan.", en: "No employer access. Only the maker of this app gets in here, with their own account for this app. An employee who taps this sees no trips, invoices or map. Choose ‘Driver’ to continue with your name." },
  employerGateNote: { nl: "De werkgever-toegang wordt gecontroleerd aan je eigen account van deze app. Een werknemer die hierop tikt, wordt tegengehouden en ziet geen enkele rit, factuur of kaart. Er is geen wachtwoord of code die dit opent of die een werknemer kan raden of doorgeven.", en: "Employer access is checked against your own account for this app. An employee who taps this is stopped and sees no trip, invoice or map. There is no password or code that opens this or that an employee could guess or pass on." },
  employerDeniedTitle: { nl: "Geen toegang als werkgever", en: "No employer access" },
  employerNote: { nl: "Alleen de maker van deze app komt hierin, met zijn eigen account van deze app. Een werknemer die hierop tikt, krijgt geen toegang tot ritten, facturen of kaart. Er is geen gedeelde wachtwoordcode die werknemers kunnen raden of doorgeven.", en: "Only the maker of this app gets in here, with their own account for this app. An employee who taps this gets no access to trips, invoices or map. There is no shared password code that employees could guess or pass on.", de: "Du nutzt dein eigenes Konto für diese App. Kein separater Passwortcode nötig.", pl: "Używasz własnego konta tej aplikacji. Nie potrzeba osobnego kodu hasła.", ro: "Folosești propriul cont al acestei aplicații. Nu este nevoie de un cod de parolă separat.", bg: "Използвате собствения си акаунт за това приложение. Не е необходим отделен код за парола.", fr: "Vous utilisez votre propre compte pour cette application. Aucun code de mot de passe séparé n’est nécessaire.", es: "Usas tu propia cuenta de esta app. No necesitas un código de contraseña aparte.", tr: "Bu uygulama için kendi hesabını kullanıyorsun. Ayrı bir şifre kodu gerekmez.", uk: "Ви використовуєте власний обліковий запис цього застосунку. Окремий код пароля не потрібен.", it: "Usi il tuo account per questa app. Non serve un codice password separato.", ar: "تستخدم حسابك الخاص لهذا التطبيق. لا حاجة لرمز كلمة مرور منفصل." },
  earlier: { nl: "Eerdere namen:", en: "Earlier names:", de: "Frühere Namen:", pl: "Wcześniejsze imiona:", ro: "Nume anterioare:", bg: "Предишни имена:", fr: "Noms précédents :", es: "Nombres anteriores:", tr: "Önceki adlar:", uk: "Попередні імена:", it: "Nomi precedenti:", ar: "الأسماء السابقة:" },
  tripsE: { nl: "Ritten", en: "Trips", de: "Fahrten", pl: "Kursy", ro: "Curse", bg: "Курсове", fr: "Trajets", es: "Viajes", tr: "Seferler", uk: "Рейси", it: "Viaggi", ar: "الرحلات" },
  tripsD: { nl: "Mijn ritten", en: "My trips", de: "Meine Fahrten", pl: "Moje kursy", ro: "Cursele mele", bg: "Моите курсове", fr: "Mes trajets", es: "Mis viajes", tr: "Seferlerim", uk: "Мої рейси", it: "I miei viaggi", ar: "رحلاتي" },
  descE: { nl: "Chauffeur, kenteken, opdrachtgever, stops, bekeuringen en factuur horen bij elkaar. Zoek een rit en werk alles in het detail bij.", en: "Driver, licence plate, client, stops, fines and invoice belong together. Find a trip and update everything in the detail.", de: "Fahrer, Kennzeichen, Auftraggeber, Stopps, Bußgelder und Rechnung gehören zusammen. Finde eine Fahrt und aktualisiere alles im Detail.", pl: "Kierowca, numer rejestracyjny, zleceniodawca, przystanki, mandaty i faktura należą do siebie. Znajdź kurs i zaktualizuj wszystko w szczegółach.", ro: "Șoferul, numărul de înmatriculare, clientul, opririle, amenzile și factura merg împreună. Găsește o cursă și actualizează totul în detaliu.", bg: "Шофьорът, регистрационният номер, клиентът, спирките, глобите и фактурата вървят заедно. Намерете курс и актуализирайте всичко в детайлите.", fr: "Chauffeur, plaque, client, arrêts, amendes et facture vont ensemble. Trouvez un trajet et mettez tout à jour dans le détail.", es: "Conductor, matrícula, cliente, paradas, multas y factura van juntos. Busca un viaje y actualiza todo en el detalle.", tr: "Sürücü, plaka, müşteri, duraklar, cezalar ve fatura birlikte. Bir sefer bul ve her şeyi detayda güncelle.", uk: "Водій, номерний знак, клієнт, зупинки, штрафи та рахунок — разом. Знайдіть рейс і оновіть усе в деталях.", it: "Autista, targa, cliente, fermate, multe e fattura stanno insieme. Trova un viaggio e aggiorna tutto nel dettaglio.", ar: "السائق ولوحة الترخيص والعميل والتوقفات والمخالفات والفاتورة معًا. ابحث عن رحلة وحدّث كل شيء في التفاصيل." },
  descD: { nl: "Dit zijn de ritten die voor jou klaarstaan. Vul de opdrachtgever in, voeg stops, opmerkingen en foto’s toe, deel je locatie en vink een rit af als hij klaar is. Vergeet het afvinken niet — dat is belangrijk.", en: "These are the trips waiting for you. Fill in the client, add stops, remarks and photos, share your location and tick a trip off when it is done. Do not forget to tick it off — that is important.", de: "Das sind die Fahrten, die für dich bereitstehen. Trage den Auftraggeber ein, füge Stopps, Bemerkungen und Fotos hinzu, teile deinen Standort und hake eine Fahrt ab, wenn sie fertig ist. Vergiss das Abhaken nicht — das ist wichtig.", pl: "To są kursy czekające na Ciebie. Wpisz zleceniodawcę, dodaj przystanki, uwagi i zdjęcia, udostępnij lokalizację i odhacz kurs, gdy będzie gotowy. Nie zapomnij odhaczyć — to ważne.", ro: "Acestea sunt cursele care te așteaptă. Completează clientul, adaugă opriri, observații și fotografii, distribuie locația și bifează o cursă când este gata. Nu uita să bifezi — este important.", bg: "Това са курсовете, които ви чакат. Попълнете клиента, добавете спирки, бележки и снимки, споделете местоположението си и отметнете курс, когато е готов. Не забравяйте да отбележите — това е важно.", fr: "Voici les trajets qui vous attendent. Renseignez le client, ajoutez arrêts, remarques et photos, partagez votre position et cochez un trajet quand il est terminé. N’oubliez pas de cocher — c’est important.", es: "Estos son los viajes que te esperan. Rellena el cliente, añade paradas, notas y fotos, comparte tu ubicación y marca un viaje cuando esté hecho. No olvides marcarlo, es importante.", tr: "Seni bekleyen seferler bunlar. Müşteriyi yaz, durak, not ve fotoğraf ekle, konumunu paylaş ve bir sefer bitince işaretle. İşaretlemeyi unutma — bu önemli.", uk: "Це рейси, які чекають на вас. Вкажіть клієнта, додайте зупинки, зауваження та фото, поділіться місцем і позначте рейс, коли він готовий. Не забудьте позначити — це важливо.", it: "Questi sono i viaggi che ti aspettano. Inserisci il cliente, aggiungi fermate, note e foto, condividi la posizione e spunta un viaggio quando è finito. Non dimenticare di spuntarlo — è importante.", ar: "هذه الرحلات بانتظارك. املأ العميل، وأضف التوقفات والملاحظات والصور، وشارك موقعك، وضع علامة على الرحلة عند الانتهاء. لا تنسَ وضع العلامة — هذا مهم." },
  newTrip: { nl: "Nieuwe rit · nr.", en: "New trip · no.", de: "Neue Fahrt · Nr.", pl: "Nowy kurs · nr", ro: "Cursă nouă · nr.", bg: "Нов курс · №", fr: "Nouveau trajet · n°", es: "Nuevo viaje · n.º", tr: "Yeni sefer · no.", uk: "Новий рейс · №", it: "Nuovo viaggio · n.", ar: "رحلة جديدة · رقم" },
  openTotal: { nl: "Openstaand in dit overzicht", en: "Outstanding in this overview", de: "Offen in dieser Übersicht", pl: "Do zapłaty w tym przeglądzie", ro: "Restant în această prezentare", bg: "Неплатено в този преглед", fr: "En attente dans cet aperçu", es: "Pendiente en este resumen", tr: "Bu görünümde bekleyen", uk: "Неоплачено в цьому огляді", it: "In sospeso in questa vista", ar: "المعلق في هذه النظرة العامة" },
  toInv: { nl: "Afgehandeld · nog te factureren", en: "Completed · still to invoice", de: "Erledigt · noch zu fakturieren", pl: "Zakończone · do zafakturowania", ro: "Finalizate · de facturat", bg: "Завършени · за фактуриране", fr: "Terminés · à facturer", es: "Terminados · por facturar", tr: "Tamamlandı · faturalandırılacak", uk: "Завершено · ще виставити рахунок", it: "Completati · da fatturare", ar: "مكتملة · بانتظار الفوترة" },
  invOpenC: { nl: "Factuur gemaakt · nog niet verstuurd", en: "Invoice created · not sent yet", de: "Rechnung erstellt · noch nicht gesendet", pl: "Faktura utworzona · jeszcze nie wysłana", ro: "Factură creată · încă netrimisă", bg: "Фактура създадена · още не е изпратена", fr: "Facture créée · pas encore envoyée", es: "Factura creada · aún no enviada", tr: "Fatura oluşturuldu · henüz gönderilmedi", uk: "Рахунок створено · ще не надіслано", it: "Fattura creata · non ancora inviata", ar: "تم إنشاء الفاتورة · لم تُرسل بعد" },
  invSentC: { nl: "Factuur verstuurd", en: "Invoice sent", de: "Rechnung gesendet", pl: "Faktura wysłana", ro: "Factură trimisă", bg: "Фактурата е изпратена", fr: "Facture envoyée", es: "Factura enviada", tr: "Fatura gönderildi", uk: "Рахунок надіслано", it: "Fattura inviata", ar: "تم إرسال الفاتورة" },
  invPaidC: { nl: "Factuur betaald", en: "Invoice paid", de: "Rechnung bezahlt", pl: "Faktura opłacona", ro: "Factură plătită", bg: "Фактурата е платена", fr: "Facture payée", es: "Factura pagada", tr: "Fatura ödendi", uk: "Рахунок оплачено", it: "Fattura pagata", ar: "تم دفع الفاتورة" },
  manage: { nl: "Chauffeurs, kentekens & opdrachtgevers", en: "Drivers, licence plates & clients", de: "Fahrer, Kennzeichen & Auftraggeber", pl: "Kierowcy, tablice i zleceniodawcy", ro: "Șoferi, numere și clienți", bg: "Шофьори, номера и клиенти", fr: "Chauffeurs, plaques & clients", es: "Conductores, matrículas y clientes", tr: "Sürücüler, plakalar ve müşteriler", uk: "Водії, номери та клієнти", it: "Autisti, targhe e clienti", ar: "السائقون ولوحات الترخيص والعملاء" },
  manageDesc: { nl: "Voeg chauffeurs, kentekens en opdrachtgevers toe of verwijder ze uit de lijst. Ritten blijven altijd bewaard.", en: "Add or remove drivers, licence plates and clients from the list. Trips are always kept.", de: "Fahrer, Kennzeichen und Auftraggeber zur Liste hinzufügen oder daraus entfernen. Fahrten bleiben immer erhalten.", pl: "Dodaj lub usuń kierowców, tablice i zleceniodawców z listy. Kursy są zawsze zachowywane.", ro: "Adaugă sau elimină șoferi, numere și clienți din listă. Cursele sunt păstrate întotdeauna.", bg: "Добавяйте или премахвайте шофьори, регистрационни номера и клиенти от списъка. Курсовете винаги се запазват.", fr: "Ajoutez ou supprimez chauffeurs, plaques et clients de la liste. Les trajets sont toujours conservés.", es: "Añade o quita conductores, matrículas y clientes de la lista. Los viajes siempre se conservan.", tr: "Listeye sürücü, plaka ve müşteri ekle veya çıkar. Seferler her zaman saklanır.", uk: "Додавайте або видаляйте водіїв, номерні знаки та клієнтів зі списку. Рейси завжди зберігаються.", it: "Aggiungi o rimuovi autisti, targhe e clienti dall’elenco. I viaggi restano sempre salvati.", ar: "أضف السائقين ولوحات الترخيص والعملاء إلى القائمة أو أزلها. تُحفظ الرحلات دائمًا." },
  addClientH: { nl: "Opdrachtgever toevoegen", en: "Add client", de: "Auftraggeber hinzufügen", pl: "Dodaj zleceniodawcę", ro: "Adaugă client", bg: "Добави клиент", fr: "Ajouter un client", es: "Añadir cliente", tr: "Müşteri ekle", uk: "Додати клієнта", it: "Aggiungi cliente", ar: "إضافة عميل" },
  deleteClientQ: { nl: "Deze opdrachtgever uit de lijst verwijderen?", en: "Remove this client from the list?", de: "Diesen Auftraggeber aus der Liste entfernen?", pl: "Usunąć tego zleceniodawcę z listy?", ro: "Eliminăm acest client din listă?", bg: "Да премахнем ли този клиент от списъка?", fr: "Retirer ce client de la liste ?", es: "¿Quitar este cliente de la lista?", tr: "Bu müşteri listeden çıkarılsın mı?", uk: "Видалити цього клієнта зі списку?", it: "Rimuovere questo cliente dall’elenco?", ar: "إزالة هذا العميل من القائمة؟" },
  deleteClientNote: { nl: "De naam verdwijnt uit de suggesties. Ritten met deze opdrachtgever blijven bewaard.", en: "The name disappears from the suggestions. Trips with this client are kept.", de: "Der Name verschwindet aus den Vorschlägen. Fahrten mit diesem Auftraggeber bleiben erhalten.", pl: "Nazwa zniknie z podpowiedzi. Kursy z tym zleceniodawcą zostaną zachowane.", ro: "Numele dispare din sugestii. Cursele cu acest client sunt păstrate.", bg: "Името изчезва от предложенията. Курсовете с този клиент се запазват.", fr: "Le nom disparaît des suggestions. Les trajets avec ce client sont conservés.", es: "El nombre desaparece de las sugerencias. Los viajes con este cliente se conservan.", tr: "Ad önerilerden kaybolur. Bu müşterili seferler saklanır.", uk: "Ім’я зникне з підказок. Рейси з цим клієнтом зберігаються.", it: "Il nome sparisce dai suggerimenti. I viaggi con questo cliente restano salvati.", ar: "يختفي الاسم من الاقتراحات. تُحفظ الرحلات بهذا العميل." },
  manageBtn: { nl: "Beheren", en: "Manage", de: "Verwalten", pl: "Zarządzaj", ro: "Gestionează", bg: "Управление", fr: "Gérer", es: "Gestionar", tr: "Yönet", uk: "Керувати", it: "Gestisci", ar: "إدارة" },
  closeManage: { nl: "Beheer sluiten", en: "Close management", de: "Verwaltung schließen", pl: "Zamknij zarządzanie", ro: "Închide gestionarea", bg: "Затвори управлението", fr: "Fermer la gestion", es: "Cerrar gestión", tr: "Yönetimi kapat", uk: "Закрити керування", it: "Chiudi gestione", ar: "إغلاق الإدارة" },
  addDriverH: { nl: "Chauffeur toevoegen", en: "Add driver", de: "Fahrer hinzufügen", pl: "Dodaj kierowcę", ro: "Adaugă șofer", bg: "Добави шофьор", fr: "Ajouter un chauffeur", es: "Añadir conductor", tr: "Sürücü ekle", uk: "Додати водія", it: "Aggiungi autista", ar: "إضافة سائق" },
  renameDriverH: { nl: "Naam wijzigen", en: "Change name", de: "Name ändern", pl: "Zmień imię", ro: "Schimbă numele", bg: "Промени името", fr: "Modifier le nom", es: "Cambiar nombre", tr: "Adı değiştir", uk: "Змінити ім’я", it: "Modifica nome", ar: "تغيير الاسم" },
  renameDriverNote: { nl: "De nieuwe naam geldt voor de chauffeur in de lijst én voor alle ritten met de oude naam. Ritten blijven bewaard.", en: "The new name applies to the driver in the list and to all trips with the old name. Trips are kept.", de: "Der neue Name gilt für den Fahrer in der Liste und für alle Fahrten mit dem alten Namen. Fahrten bleiben erhalten.", pl: "Nowe imię dotyczy kierowcy na liście i wszystkich kursów ze starym imieniem. Kursy są zachowane.", ro: "Numele nou se aplică șoferului din listă și tuturor curselor cu numele vechi. Cursele sunt păstrate.", bg: "Новото име важи за шофьора в списъка и за всички курсове със старото име. Курсовете се запазват.", fr: "Le nouveau nom s’applique au chauffeur de la liste et à tous les trajets avec l’ancien nom. Les trajets sont conservés.", es: "El nuevo nombre se aplica al conductor de la lista y a todos los viajes con el nombre anterior. Los viajes se conservan.", tr: "Yeni ad, listedeki sürücü ve eski adlı tüm seferler için geçerlidir. Seferler saklanır.", uk: "Нове ім’я діє для водія зі списку та всіх рейсів зі старим ім’ям. Рейси зберігаються.", it: "Il nuovo nome vale per l’autista nell’elenco e per tutti i viaggi con il vecchio nome. I viaggi restano salvati.", ar: "ينطبق الاسم الجديد على السائق في القائمة وعلى جميع الرحلات بالاسم القديم. تُحفظ الرحلات." },
  newName: { nl: "Nieuwe naam", en: "New name", de: "Neuer Name", pl: "Nowe imię", ro: "Nume nou", bg: "Ново име", fr: "Nouveau nom", es: "Nombre nuevo", tr: "Yeni ad", uk: "Нове ім’я", it: "Nuovo nome", ar: "اسم جديد" },
  editName: { nl: "Naam wijzigen", en: "Change name", de: "Name ändern", pl: "Zmień imię", ro: "Schimbă numele", bg: "Промени името", fr: "Modifier le nom", es: "Cambiar nombre", tr: "Adı değiştir", uk: "Змінити ім’я", it: "Modifica nome", ar: "تغيير الاسم" },
  deleteDriverQ: { nl: "Deze chauffeur uit de lijst verwijderen?", en: "Remove this driver from the list?", de: "Diesen Fahrer aus der Liste entfernen?", pl: "Usunąć tego kierowcę z listy?", ro: "Eliminăm acest șofer din listă?", bg: "Да премахнем ли този шофьор от списъка?", fr: "Retirer ce chauffeur de la liste ?", es: "¿Quitar este conductor de la lista?", tr: "Bu sürücü listeden çıkarılsın mı?", uk: "Видалити цього водія зі списку?", it: "Rimuovere questo autista dall’elenco?", ar: "إزالة هذا السائق من القائمة؟" },
  deleteDriverNote: { nl: "De naam verdwijnt uit de suggesties. Ritten met deze naam blijven bewaard.", en: "The name disappears from the suggestions. Trips with this name are kept.", de: "Der Name verschwindet aus den Vorschlägen. Fahrten mit diesem Namen bleiben erhalten.", pl: "Imię zniknie z podpowiedzi. Kursy z tym imieniem zostaną zachowane.", ro: "Numele dispare din sugestii. Cursele cu acest nume sunt păstrate.", bg: "Името изчезва от предложенията. Курсовете с това име се запазват.", fr: "Le nom disparaît des suggestions. Les trajets avec ce nom sont conservés.", es: "El nombre desaparece de las sugerencias. Los viajes con este nombre se conservan.", tr: "Ad önerilerden kaybolur. Bu adlı seferler saklanır.", uk: "Ім’я зникне з підказок. Рейси з цим ім’ям зберігаються.", it: "Il nome sparisce dai suggerimenti. I viaggi con questo nome restano salvati.", ar: "يختفي الاسم من الاقتراحات. تُحفظ الرحلات بهذا الاسم." },
  typeToFindName: { nl: "Typ een letter om namen te zien — R geeft alle namen die met R beginnen.", en: "Type a letter to see names — R shows every name starting with R.", de: "Tippe einen Buchstaben, um Namen zu sehen — R zeigt alle Namen, die mit R beginnen.", pl: "Wpisz literę, aby zobaczyć imiona — R pokaże wszystkie imiona na R.", ro: "Tastează o literă pentru a vedea numele — R arată toate numele care încep cu R.", bg: "Въведете буква, за да видите имена — R показва всички имена, започващи с R.", fr: "Tapez une lettre pour voir les noms — R affiche tous les noms commençant par R.", es: "Escribe una letra para ver nombres — R muestra todos los nombres que empiezan por R.", tr: "Adları görmek için bir harf yaz — R, R ile başlayan tüm adları gösterir.", uk: "Введіть літеру, щоб побачити імена — R покаже всі імена, що починаються з R.", it: "Digita una lettera per vedere i nomi — R mostra tutti i nomi che iniziano con R.", ar: "اكتب حرفًا لعرض الأسماء — R يعرض كل الأسماء التي تبدأ بـ R." },
  noNameFound: { nl: "Geen naam gevonden met deze letters.", en: "No name found starting with these letters.", de: "Kein Name mit diesen Buchstaben gefunden.", pl: "Nie znaleziono imienia na te litery.", ro: "Niciun nume găsit cu aceste litere.", bg: "Не е намерено име с тези букви.", fr: "Aucun nom trouvé avec ces lettres.", es: "No se encontró ningún nombre con estas letras.", tr: "Bu harflerle ad bulunamadı.", uk: "Імені з цими літерами не знайдено.", it: "Nessun nome trovato con queste lettere.", ar: "لم يتم العثور على اسم بهذه الحروف." },
  chooseName: { nl: "Kies een naam", en: "Choose a name", de: "Name wählen", pl: "Wybierz imię", ro: "Alege un nume", bg: "Изберете име", fr: "Choisir un nom", es: "Elige un nombre", tr: "Ad seç", uk: "Виберіть ім’я", it: "Scegli un nome", ar: "اختر اسمًا" },
  locationTapToStart: { nl: "Tik op ‘Locatie delen aan’ om locatie delen te starten. Je blijft ingelogd op deze pagina.", en: "Tap ‘Share location on’ to start sharing. You stay signed in on this page.", de: "Tippe auf „Standort teilen an“, um das Teilen zu starten. Du bleibst auf dieser Seite angemeldet.", pl: "Dotknij „Włącz udostępnianie lokalizacji”, aby rozpocząć. Pozostaniesz zalogowany na tej stronie.", ro: "Atinge „Pornește distribuirea locației” pentru a începe. Rămâi conectat pe această pagină.", bg: "Докоснете „Включи споделяне на местоположение“, за да започнете. Оставате влезли на тази страница.", fr: "Appuyez sur « Activer le partage de position » pour commencer. Vous restez connecté sur cette page.", es: "Toca «Activar compartir ubicación» para empezar. Seguirás con la sesión iniciada en esta página.", tr: "Başlatmak için «Konum paylaşımını aç»a dokun. Bu sayfada oturumun açık kalır.", uk: "Натисніть «Увімкнути обмін місцем», щоб почати. Ви залишитеся ввійшли на цій сторінці.", it: "Tocca «Attiva condivisione posizione» per iniziare. Resti connesso in questa pagina.", ar: "اضغط على «تشغيل مشاركة الموقع» للبدء. ستبقى مسجّل الدخول في هذه الصفحة." },
  autoLangNote: { nl: "De taal volgt automatisch de taal van je telefoon. Je kunt hem hier ook zelf wijzigen.", en: "The language follows your phone language automatically. You can also change it here.", de: "Die Sprache folgt automatisch der Sprache deines Telefons. Du kannst sie hier auch selbst ändern.", pl: "Język automatycznie dopasowuje się do języka telefonu. Możesz go też zmienić tutaj.", ro: "Limba urmărește automat limba telefonului tău. O poți schimba și aici.", bg: "Езикът следва автоматично езика на телефона ви. Можете да го промените и тук.", fr: "La langue suit automatiquement celle de votre téléphone. Vous pouvez aussi la changer ici.", es: "El idioma sigue automáticamente el del teléfono. También puedes cambiarlo aquí.", tr: "Dil, telefonunun dilini otomatik olarak takip eder. Buradan da değiştirebilirsin.", uk: "Мова автоматично відповідає мові вашого телефону. Ви також можете змінити її тут.", it: "La lingua segue automaticamente quella del telefono. Puoi cambiarla anche qui.", ar: "تتبع اللغة لغة هاتفك تلقائيًا. يمكنك تغييرها هنا أيضًا." },
  phone: { nl: "Telefoon (optioneel, alleen werkgever)", en: "Phone (optional, employer only)", de: "Telefon (optional, nur Arbeitgeber)", pl: "Telefon (opcjonalnie, tylko pracodawca)", ro: "Telefon (opțional, doar angajator)", bg: "Телефон (по желание, само работодател)", fr: "Téléphone (facultatif, employeur uniquement)", es: "Teléfono (opcional, solo empleador)", tr: "Telefon (isteğe bağlı, yalnızca işveren)", uk: "Телефон (необов’язково, лише роботодавець)", it: "Telefono (facoltativo, solo datore di lavoro)", ar: "الهاتف (اختياري، صاحب العمل فقط)" },
  addPlateH: { nl: "Kenteken toevoegen", en: "Add licence plate", de: "Kennzeichen hinzufügen", pl: "Dodaj tablicę", ro: "Adaugă număr de înmatriculare", bg: "Добави регистрационен номер", fr: "Ajouter une plaque", es: "Añadir matrícula", tr: "Plaka ekle", uk: "Додати номерний знак", it: "Aggiungi targa", ar: "إضافة لوحة ترخيص" },
  plate: { nl: "Kenteken", en: "Licence plate", de: "Kennzeichen", pl: "Tablica", ro: "Număr de înmatriculare", bg: "Регистрационен номер", fr: "Plaque", es: "Matrícula", tr: "Plaka", uk: "Номерний знак", it: "Targa", ar: "لوحة الترخيص" },
  completedOver: { nl: "Afgehandelde ritten", en: "Completed trips", de: "Erledigte Fahrten", pl: "Zakończone kursy", ro: "Curse finalizate", bg: "Завършени курсове", fr: "Trajets terminés", es: "Viajes terminados", tr: "Tamamlanan seferler", uk: "Завершені рейси", it: "Viaggi completati", ar: "الرحلات المكتملة" },
  completedDesc: { nl: "Je rit is afgehandeld. Controleer hier de datum — je kunt de datum per rit nog wijzigen.", en: "Your trip is completed. Check the date here — you can still change the date per trip.", de: "Deine Fahrt ist erledigt. Prüfe hier das Datum — du kannst das Datum pro Fahrt noch ändern.", pl: "Twój kurs jest zakończony. Sprawdź tutaj datę — datę kursu można jeszcze zmienić.", ro: "Cursa ta este finalizată. Verifică data aici — poți schimba data pentru fiecare cursă.", bg: "Курсът ви е завършен. Проверете датата тук — все още можете да промените датата на курс.", fr: "Votre trajet est terminé. Vérifiez la date ici — vous pouvez encore modifier la date par trajet.", es: "Tu viaje está terminado. Revisa la fecha aquí: aún puedes cambiar la fecha por viaje.", tr: "Seferin tamamlandı. Tarihi buradan kontrol et — tarihi sefer başına hâlâ değiştirebilirsin.", uk: "Ваш рейс завершено. Перевірте дату тут — дату рейсу ще можна змінити.", it: "Il tuo viaggio è completato. Controlla la data qui — puoi ancora modificare la data per viaggio.", ar: "رحلتك مكتملة. تحقق من التاريخ هنا — لا يزال بإمكانك تغيير التاريخ لكل رحلة." },
  back: { nl: "Terug naar ritten", en: "Back to trips", de: "Zurück zu den Fahrten", pl: "Wróć do kursów", ro: "Înapoi la curse", bg: "Назад към курсовете", fr: "Retour aux trajets", es: "Volver a los viajes", tr: "Seferlere dön", uk: "Назад до рейсів", it: "Torna ai viaggi", ar: "العودة إلى الرحلات" },
  noCompleted: { nl: "Nog geen afgehandelde ritten.", en: "No completed trips yet.", de: "Noch keine erledigten Fahrten.", pl: "Brak zakończonych kursów.", ro: "Nicio cursă finalizată încă.", bg: "Все още няма завършени курсове.", fr: "Aucun trajet terminé pour le moment.", es: "Aún no hay viajes terminados.", tr: "Henüz tamamlanan sefer yok.", uk: "Ще немає завершених рейсів.", it: "Ancora nessun viaggio completato.", ar: "لا توجد رحلات مكتملة بعد." },
  date: { nl: "Datum", en: "Date", de: "Datum", pl: "Data", ro: "Dată", bg: "Дата", fr: "Date", es: "Fecha", tr: "Tarih", uk: "Дата", it: "Data", ar: "التاريخ" },
  searchDriver: { nl: "Chauffeur zoeken", en: "Search driver", de: "Fahrer suchen", pl: "Szukaj kierowcy", ro: "Caută șofer", bg: "Търсене на шофьор", fr: "Rechercher un chauffeur", es: "Buscar conductor", tr: "Sürücü ara", uk: "Шукати водія", it: "Cerca autista", ar: "البحث عن سائق" },
  searchClient: { nl: "Opdrachtgever zoeken", en: "Search client", de: "Auftraggeber suchen", pl: "Szukaj zleceniodawcy", ro: "Caută client", bg: "Търсене на клиент", fr: "Rechercher un client", es: "Buscar cliente", tr: "Müşteri ara", uk: "Шукати клієнта", it: "Cerca cliente", ar: "البحث عن عميل" },
  client: { nl: "Opdrachtgever", en: "Client", de: "Auftraggeber", pl: "Zleceniodawca", ro: "Client", bg: "Клиент", fr: "Client", es: "Cliente", tr: "Müşteri", uk: "Клієнт", it: "Cliente", ar: "العميل" },
  clientPh: { nl: "Bijv. PostNL, DHL", en: "E.g. PostNL, DHL", de: "Z. B. PostNL, DHL", pl: "Np. PostNL, DHL", ro: "Ex. PostNL, DHL", bg: "Напр. PostNL, DHL", fr: "Ex. PostNL, DHL", es: "P. ej. PostNL, DHL", tr: "Örn. PostNL, DHL", uk: "Напр. PostNL, DHL", it: "Es. PostNL, DHL", ar: "مثال: PostNL، DHL" },
  contactPerson: { nl: "Contactpersoon", en: "Contact person", de: "Ansprechpartner", pl: "Osoba kontaktowa", ro: "Persoană de contact", bg: "Лице за контакт", fr: "Personne de contact", es: "Persona de contacto", tr: "İletişim kişisi", uk: "Контактна особа", it: "Persona di contatto", ar: "جهة الاتصال" },
  contactName: { nl: "Naam contactpersoon", en: "Contact person name", de: "Name des Ansprechpartners", pl: "Imię osoby kontaktowej", ro: "Numele persoanei de contact", bg: "Име на лице за контакт", fr: "Nom de la personne de contact", es: "Nombre de la persona de contacto", tr: "İletişim kişisinin adı", uk: "Ім’я контактної особи", it: "Nome della persona di contatto", ar: "اسم جهة الاتصال" },
  contactPhone: { nl: "Telefoonnummer contactpersoon", en: "Contact person phone number", de: "Telefonnummer des Ansprechpartners", pl: "Telefon osoby kontaktowej", ro: "Telefonul persoanei de contact", bg: "Телефон на лице за контакт", fr: "Téléphone de la personne de contact", es: "Teléfono de la persona de contacto", tr: "İletişim kişisinin telefon numarası", uk: "Телефон контактної особи", it: "Telefono della persona di contatto", ar: "رقم هاتف جهة الاتصال" },
  noContact: { nl: "Nog geen contactpersoon", en: "No contact person yet", de: "Noch kein Ansprechpartner", pl: "Brak osoby kontaktowej", ro: "Nicio persoană de contact încă", bg: "Все още няма лице за контакт", fr: "Pas encore de personne de contact", es: "Aún sin persona de contacto", tr: "Henüz iletişim kişisi yok", uk: "Ще немає контактної особи", it: "Ancora nessuna persona di contatto", ar: "لا توجد جهة اتصال بعد" },
  saveContact: { nl: "Contactpersoon opslaan", en: "Save contact person", de: "Ansprechpartner speichern", pl: "Zapisz osobę kontaktową", ro: "Salvează persoana de contact", bg: "Запази лице за контакт", fr: "Enregistrer la personne de contact", es: "Guardar persona de contacto", tr: "İletişim kişisini kaydet", uk: "Зберегти контактну особу", it: "Salva persona di contatto", ar: "حفظ جهة الاتصال" },
  tripF: { nl: "Rit", en: "Trip", de: "Fahrt", pl: "Kurs", ro: "Cursă", bg: "Курс", fr: "Trajet", es: "Viaje", tr: "Sefer", uk: "Рейс", it: "Viaggio", ar: "الرحلة" },
  invoiceF: { nl: "Factuur", en: "Invoice", de: "Rechnung", pl: "Faktura", ro: "Factură", bg: "Фактура", fr: "Facture", es: "Factura", tr: "Fatura", uk: "Рахунок", it: "Fattura", ar: "الفاتورة" },
  all: { nl: "Alle", en: "All", de: "Alle", pl: "Wszystkie", ro: "Toate", bg: "Всички", fr: "Toutes", es: "Todos", tr: "Tümü", uk: "Усі", it: "Tutti", ar: "الكل" },
  open: { nl: "Nog open", en: "Still open", de: "Noch offen", pl: "Wciąż otwarte", ro: "Încă deschisă", bg: "Все още отворен", fr: "Toujours ouvert", es: "Aún abierto", tr: "Hâlâ açık", uk: "Ще відкрито", it: "Ancora aperto", ar: "لا يزال مفتوحًا" },
  done: { nl: "Afgehandeld", en: "Completed", de: "Erledigt", pl: "Zakończony", ro: "Finalizată", bg: "Завършен", fr: "Terminé", es: "Terminado", tr: "Tamamlandı", uk: "Завершено", it: "Completato", ar: "مكتمل" },
  toInvF: { nl: "Afgehandeld · te factureren", en: "Completed · to invoice", de: "Erledigt · zu fakturieren", pl: "Zakończony · do zafakturowania", ro: "Finalizată · de facturat", bg: "Завършен · за фактуриране", fr: "Terminé · à facturer", es: "Terminado · por facturar", tr: "Tamamlandı · faturalandırılacak", uk: "Завершено · виставити рахунок", it: "Completato · da fatturare", ar: "مكتمل · للفوترة" },
  noInv: { nl: "Zonder factuur", en: "Without invoice", de: "Ohne Rechnung", pl: "Bez faktury", ro: "Fără factură", bg: "Без фактура", fr: "Sans facture", es: "Sin factura", tr: "Faturasız", uk: "Без рахунку", it: "Senza fattura", ar: "من دون فاتورة" },
  clear: { nl: "Filters wissen", en: "Clear filters", de: "Filter löschen", pl: "Wyczyść filtry", ro: "Șterge filtrele", bg: "Изчисти филтрите", fr: "Effacer les filtres", es: "Borrar filtros", tr: "Filtreleri temizle", uk: "Очистити фільтри", it: "Cancella filtri", ar: "مسح المرشحات" },
  driversL: { nl: "Chauffeurs:", en: "Drivers:", de: "Fahrer:", pl: "Kierowcy:", ro: "Șoferi:", bg: "Шофьори:", fr: "Chauffeurs :", es: "Conductores:", tr: "Sürücüler:", uk: "Водії:", it: "Autisti:", ar: "السائقون:" },
  clientsL: { nl: "Opdrachtgevers:", en: "Clients:", de: "Auftraggeber:", pl: "Zleceniodawcy:", ro: "Clienți:", bg: "Клиенти:", fr: "Clients :", es: "Clientes:", tr: "Müşteriler:", uk: "Клієнти:", it: "Clienti:", ar: "العملاء:" },
  noTrips: { nl: "Geen ritten gevonden.", en: "No trips found.", de: "Keine Fahrten gefunden.", pl: "Nie znaleziono kursów.", ro: "Nicio cursă găsită.", bg: "Не са намерени курсове.", fr: "Aucun trajet trouvé.", es: "No se encontraron viajes.", tr: "Sefer bulunamadı.", uk: "Рейсів не знайдено.", it: "Nessun viaggio trovato.", ar: "لم يتم العثور على رحلات." },
  noTripsD: { nl: "Er staan geen ritten voor jou klaar.", en: "No trips are waiting for you.", de: "Es stehen keine Fahrten für dich bereit.", pl: "Nie ma kursów czekających na Ciebie.", ro: "Nicio cursă nu te așteaptă.", bg: "Няма курсове, които ви чакат.", fr: "Aucun trajet ne vous attend.", es: "No hay viajes esperándote.", tr: "Seni bekleyen sefer yok.", uk: "Немає рейсів, які чекають на вас.", it: "Nessun viaggio ti sta aspettando.", ar: "لا توجد رحلات بانتظارك." },
  chooseTrip: { nl: "Kies een rit.", en: "Choose a trip.", de: "Wähle eine Fahrt.", pl: "Wybierz kurs.", ro: "Alege o cursă.", bg: "Изберете курс.", fr: "Choisissez un trajet.", es: "Elige un viaje.", tr: "Bir sefer seç.", uk: "Виберіть рейс.", it: "Scegli un viaggio.", ar: "اختر رحلة." },
  chooseTripD: { nl: "Het detail met stops, opmerkingen en vrachtbrieven verschijnt hier.", en: "The detail with stops, remarks and consignment notes appears here.", de: "Das Detail mit Stopps, Bemerkungen und Frachtbriefen erscheint hier.", pl: "Szczegóły z przystankami, uwagami i listami przewozowymi pojawią się tutaj.", ro: "Detaliul cu opriri, observații și scrisori de trăsură apare aici.", bg: "Детайлите със спирки, бележки и товарителници се появяват тук.", fr: "Le détail avec arrêts, remarques et lettres de voiture apparaît ici.", es: "El detalle con paradas, notas y cartas de porte aparece aquí.", tr: "Duraklar, notlar ve irsaliyelerle detay burada görünür.", uk: "Деталі зі зупинками, зауваженнями та накладними з’являться тут.", it: "Il dettaglio con fermate, note e lettere di vettura appare qui.", ar: "تظهر التفاصيل مع التوقفات والملاحظات وبوالص الشحن هنا." },
  linked: { nl: "Gekoppeld aan:", en: "Assigned to:", de: "Zugewiesen an:", pl: "Przypisano do:", ro: "Atribuit lui:", bg: "Възложен на:", fr: "Attribué à :", es: "Asignado a:", tr: "Atanan:", uk: "Призначено:", it: "Assegnato a:", ar: "معيّن إلى:" },
  stillOpen: { nl: "Deze rit staat nog open.", en: "This trip is still open.", de: "Diese Fahrt ist noch offen.", pl: "Ten kurs jest wciąż otwarty.", ro: "Această cursă este încă deschisă.", bg: "Този курс е все още отворен.", fr: "Ce trajet est encore ouvert.", es: "Este viaje sigue abierto.", tr: "Bu sefer hâlâ açık.", uk: "Цей рейс ще відкритий.", it: "Questo viaggio è ancora aperto.", ar: "هذه الرحلة لا تزال مفتوحة." },
  shareOn: { nl: "Locatie delen aan", en: "Share location on", de: "Standort teilen an", pl: "Włącz udostępnianie lokalizacji", ro: "Pornește distribuirea locației", bg: "Включи споделяне на местоположение", fr: "Activer le partage de position", es: "Activar compartir ubicación", tr: "Konum paylaşımını aç", uk: "Увімкнути обмін місцем", it: "Attiva condivisione posizione", ar: "تشغيل مشاركة الموقع" },
  shareOff: { nl: "Locatie delen uit", en: "Share location off", de: "Standort teilen aus", pl: "Wyłącz udostępnianie lokalizacji", ro: "Oprește distribuirea locației", bg: "Изключи споделяне на местоположение", fr: "Désactiver le partage de position", es: "Desactivar compartir ubicación", tr: "Konum paylaşımını kapat", uk: "Вимкнути обмін місцем", it: "Disattiva condivisione posizione", ar: "إيقاف مشاركة الموقع" },
  complete: { nl: "Rit afhandelen", en: "Complete trip", de: "Fahrt erledigen", pl: "Zakończ kurs", ro: "Finalizează cursa", bg: "Завърши курса", fr: "Terminer le trajet", es: "Terminar viaje", tr: "Seferi tamamla", uk: "Завершити рейс", it: "Completa viaggio", ar: "إكمال الرحلة" },
  reopen: { nl: "Weer openzetten", en: "Reopen", de: "Wieder öffnen", pl: "Otwórz ponownie", ro: "Redeschide", bg: "Отвори отново", fr: "Rouvrir", es: "Reabrir", tr: "Yeniden aç", uk: "Відкрити знову", it: "Riapri", ar: "إعادة الفتح" },
  delete: { nl: "Verwijder", en: "Delete", de: "Löschen", pl: "Usuń", ro: "Șterge", bg: "Изтрий", fr: "Supprimer", es: "Eliminar", tr: "Sil", uk: "Видалити", it: "Elimina", ar: "حذف" },
  assign: { nl: "Rit koppelen aan chauffeur", en: "Assign trip to driver", de: "Fahrt Fahrer zuweisen", pl: "Przypisz kurs do kierowcy", ro: "Atribuie cursa unui șofer", bg: "Възложи курс на шофьор", fr: "Attribuer le trajet à un chauffeur", es: "Asignar viaje a conductor", tr: "Seferi sürücüye ata", uk: "Призначити рейс водію", it: "Assegna viaggio a un autista", ar: "تعيين الرحلة لسائق" },
  assignB: { nl: "Koppelen", en: "Assign", de: "Zuweisen", pl: "Przypisz", ro: "Atribuie", bg: "Възложи", fr: "Attribuer", es: "Asignar", tr: "Ata", uk: "Призначити", it: "Assegna", ar: "تعيين" },
  editDetails: { nl: "Ritnummer en chauffeur aanpassen", en: "Edit trip number and driver", de: "Ritnummer und Fahrer bearbeiten", pl: "Edytuj numer kursu i kierowcę", ro: "Editează numărul cursei și șoferul", bg: "Редактирай номера на курса и шофьора", fr: "Modifier le numéro et le chauffeur", es: "Editar número de viaje y conductor", tr: "Sefer numarası ve sürücüyü düzenle", uk: "Редагувати номер рейсу та водія", it: "Modifica numero viaggio e autista", ar: "تعديل رقم الرحلة والسائق" },
  tripNumber: { nl: "Ritnummer", en: "Trip number", de: "Fahrtnummer", pl: "Numer kursu", ro: "Număr cursă", bg: "Номер на курса", fr: "N° de trajet", es: "N.º de viaje", tr: "Sefer numarası", uk: "Номер рейсу", it: "Numero viaggio", ar: "رقم الرحلة" },
  noPlate: { nl: "Geen kenteken", en: "No licence plate", de: "Kein Kennzeichen", pl: "Brak tablicy", ro: "Fără număr de înmatriculare", bg: "Без регистрационен номер", fr: "Pas de plaque", es: "Sin matrícula", tr: "Plaka yok", uk: "Без номерного знака", it: "Nessuna targa", ar: "لا توجد لوحة ترخيص" },
  plateRequired: { nl: "Als werknemer moet je een kenteken invoeren. Kies een kenteken uit de lijst.", en: "As a driver you must enter a licence plate. Choose a plate from the list.", de: "Als Fahrer musst du ein Kennzeichen eingeben. Wähle ein Kennzeichen aus der Liste.", pl: "Jako kierowca musisz wpisać tablicę. Wybierz tablicę z listy.", ro: "Ca șofer trebuie să introduci un număr de înmatriculare. Alege un număr din listă.", bg: "Като шофьор трябва да въведете регистрационен номер. Изберете номер от списъка.", fr: "Comme chauffeur, vous devez saisir une plaque. Choisissez une plaque dans la liste.", es: "Como conductor debes introducir una matrícula. Elige una matrícula de la lista.", tr: "Sürücü olarak bir plaka girmen gerekir. Listeden bir plaka seç.", uk: "Як водій, ви маєте ввести номерний знак. Виберіть знак зі списку.", it: "Come autista devi inserire una targa. Scegli una targa dall’elenco.", ar: "كالسائق يجب إدخال لوحة ترخيص. اختر لوحة من القائمة." },
  plateNotListed: { nl: "Dit kenteken staat niet in de lijst. Kies een kenteken uit de lijst.", en: "This licence plate is not in the list. Choose a plate from the list.", de: "Dieses Kennzeichen steht nicht in der Liste. Wähle ein Kennzeichen aus der Liste.", pl: "Tej tablicy nie ma na liście. Wybierz tablicę z listy.", ro: "Acest număr nu este în listă. Alege un număr din listă.", bg: "Този регистрационен номер не е в списъка. Изберете номер от списъка.", fr: "Cette plaque n’est pas dans la liste. Choisissez une plaque dans la liste.", es: "Esta matrícula no está en la lista. Elige una matrícula de la lista.", tr: "Bu plaka listede yok. Listeden bir plaka seç.", uk: "Цього номерного знака немає в списку. Виберіть знак зі списку.", it: "Questa targa non è nell’elenco. Scegli una targa dall’elenco.", ar: "هذه اللوحة ليست في القائمة. اختر لوحة من القائمة." },
  plateOptional: { nl: "Kenteken is niet verplicht voor de werkgever.", en: "A licence plate is not required for the employer.", de: "Für den Arbeitgeber ist kein Kennzeichen nötig.", pl: "Tablica nie jest wymagana dla pracodawcy.", ro: "Numărul de înmatriculare nu este obligatoriu pentru angajator.", bg: "Регистрационният номер не е задължителен за работодателя.", fr: "La plaque n’est pas obligatoire pour l’employeur.", es: "La matrícula no es obligatoria para el empleador.", tr: "İşveren için plaka zorunlu değil.", uk: "Для роботодавця номерний знак не обов’язковий.", it: "La targa non è obbligatoria per il datore di lavoro.", ar: "لوحة الترخيص ليست مطلوبة لصاحب العمل." },
  unassigned: { nl: "Nog niet gekoppeld", en: "Not assigned yet", de: "Noch nicht zugewiesen", pl: "Jeszcze nie przypisano", ro: "Neatribuit încă", bg: "Все още не е възложен", fr: "Pas encore attribué", es: "Aún sin asignar", tr: "Henüz atanmadı", uk: "Ще не призначено", it: "Non ancora assegnato", ar: "لم يتم التعيين بعد" },
  saveDetails: { nl: "Wijzigingen opslaan", en: "Save changes", de: "Änderungen speichern", pl: "Zapisz zmiany", ro: "Salvează modificările", bg: "Запази промените", fr: "Enregistrer les modifications", es: "Guardar cambios", tr: "Değişiklikleri kaydet", uk: "Зберегти зміни", it: "Salva modifiche", ar: "حفظ التغييرات" },
  sharingOn: { nl: "Locatie delen staat aan voor deze rit. De positie wordt doorlopend bijgewerkt.", en: "Location sharing is on for this trip. The position is updated continuously.", de: "Standortfreigabe ist für diese Fahrt an. Die Position wird laufend aktualisiert.", pl: "Udostępnianie lokalizacji jest włączone dla tego kursu. Pozycja jest aktualizowana na bieżąco.", ro: "Distribuirea locației este pornită pentru această cursă. Poziția este actualizată continuu.", bg: "Споделянето на местоположение е включено за този курс. Позицията се актуализира непрекъснато.", fr: "Le partage de position est activé pour ce trajet. La position est mise à jour en continu.", es: "Compartir ubicación está activado para este viaje. La posición se actualiza continuamente.", tr: "Bu sefer için konum paylaşımı açık. Konum sürekli güncelleniyor.", uk: "Обмін місцем увімкнено для цього рейсу. Місце оновлюється безперервно.", it: "La condivisione della posizione è attiva per questo viaggio. La posizione si aggiorna continuamente.", ar: "مشاركة الموقع مفعّلة لهذه الرحلة. يتم تحديث الموقع باستمرار." },
  autoShare: { nl: "Locatie delen gaat automatisch aan zodra je als chauffeur inlogt. Je hoeft dit niet zelf aan te zetten.", en: "Location sharing turns on automatically as soon as you sign in as a driver. You do not have to turn it on yourself.", de: "Die Standortfreigabe schaltet sich automatisch ein, sobald du dich als Fahrer anmeldest. Du musst sie nicht selbst einschalten.", pl: "Udostępnianie lokalizacji włącza się automatycznie, gdy zalogujesz się jako kierowca. Nie musisz włączać go samodzielnie.", ro: "Distribuirea locației pornește automat de îndată ce te conectezi ca șofer. Nu trebuie să o pornești singur.", bg: "Споделянето на местоположение се включва автоматично веднага щом влезете като шофьор. Не е необходимо да го включвате сами.", fr: "Le partage de position s’active automatiquement dès que vous vous connectez comme chauffeur. Vous n’avez pas à l’activer vous-même.", es: "Compartir ubicación se activa automáticamente en cuanto entras como conductor. No tienes que activarlo tú.", tr: "Konum paylaşımı, sürücü olarak giriş yaptığında otomatik olarak açılır. Kendin açman gerekmez.", uk: "Обмін місцем вмикається автоматично, щойно ви увійдете як водій. Вмикати самостійно не потрібно.", it: "La condivisione della posizione si attiva automaticamente non appena accedi come autista. Non devi attivarla tu.", ar: "تُشغَّل مشاركة الموقع تلقائيًا بمجرد تسجيل دخولك كسائق. لا حاجة لتشغيلها بنفسك." },
  autoShareDenied: { nl: "Locatie kon niet automatisch worden gedeeld. Controleer de locatiemachtiging en zet locatie delen met de knop bij de rit weer aan.", en: "Location could not be shared automatically. Check the location permission and turn location sharing back on with the button on the trip.", de: "Der Standort konnte nicht automatisch geteilt werden. Prüfe die Standortberechtigung und schalte die Standortfreigabe über die Schaltfläche bei der Fahrt wieder ein.", pl: "Nie udało się automatycznie udostępnić lokalizacji. Sprawdź uprawnienia lokalizacji i włącz udostępnianie lokalizacji przyciskiem przy kursie.", ro: "Locația nu a putut fi distribuită automat. Verifică permisiunea de locație și pornește din nou distribuirea locației cu butonul de la cursă.", bg: "Местоположението не можа да бъде споделено автоматично. Проверете разрешението за местоположение и включете отново споделянето на местоположение с бутона при курса.", fr: "La position n’a pas pu être partagée automatiquement. Vérifiez l’autorisation de localisation et réactivez le partage de position avec le bouton du trajet.", es: "No se pudo compartir la ubicación automáticamente. Revisa el permiso de ubicación y vuelve a activar compartir ubicación con el botón del viaje.", tr: "Konum otomatik olarak paylaşılamadı. Konum iznini kontrol et ve konum paylaşımını seferdeki düğmeyle yeniden aç.", uk: "Не вдалося автоматично поділитися місцем. Перевірте дозвіл на місце і знову ввімкніть обмін місцем кнопкою біля рейсу.", it: "Non è stato possibile condividere la posizione automaticamente. Controlla l’autorizzazione alla posizione e riattiva la condivisione della posizione con il pulsante del viaggio.", ar: "تعذّرت مشاركة الموقع تلقائيًا. تحقق من إذن الموقع وأعد تشغيل مشاركة الموقع بزر الرحلة." },
  lastLoc: { nl: "Laatste gedeelde locatie:", en: "Last shared location:", de: "Zuletzt geteilter Standort:", pl: "Ostatnia udostępniona lokalizacja:", ro: "Ultima locație distribuită:", bg: "Последно споделено местоположение:", fr: "Dernière position partagée :", es: "Última ubicación compartida:", tr: "Son paylaşılan konum:", uk: "Останнє спільне місце:", it: "Ultima posizione condivisa:", ar: "آخر موقع تمت مشاركته:" },
  lastLocNote: { nl: "Deze locatie blijft zichtbaar, ook als de chauffeur de pagina sluit.", en: "This location stays visible, even if the driver closes the page.", de: "Dieser Standort bleibt sichtbar, auch wenn der Fahrer die Seite schließt.", pl: "Ta lokalizacja pozostaje widoczna, nawet jeśli kierowca zamknie stronę.", ro: "Această locație rămâne vizibilă, chiar dacă șoferul închide pagina.", bg: "Това местоположение остава видимо, дори ако шофьорът затвори страницата.", fr: "Cette position reste visible, même si le chauffeur ferme la page.", es: "Esta ubicación sigue visible, aunque el conductor cierre la página.", tr: "Bu konum, sürücü sayfayı kapatsa bile görünür kalır.", uk: "Це місце залишається видимим, навіть якщо водій закриє сторінку.", it: "Questa posizione resta visibile anche se l’autista chiude la pagina.", ar: "يبقى هذا الموقع مرئيًا حتى لو أغلق السائق الصفحة." },
  stops: { nl: "Stops", en: "Stops", de: "Stopps", pl: "Przystanki", ro: "Opriri", bg: "Спирки", fr: "Arrêts", es: "Paradas", tr: "Duraklar", uk: "Зупинки", it: "Fermate", ar: "التوقفات" },
  noStops: { nl: "Nog geen stops.", en: "No stops yet.", de: "Noch keine Stopps.", pl: "Brak przystanków.", ro: "Nicio oprire încă.", bg: "Все още няма спирки.", fr: "Aucun arrêt pour le moment.", es: "Aún no hay paradas.", tr: "Henüz durak yok.", uk: "Ще немає зупинок.", it: "Ancora nessuna fermata.", ar: "لا توجد توقفات بعد." },
  newStop: { nl: "Nieuwe stop", en: "New stop", de: "Neuer Stopp", pl: "Nowy przystanek", ro: "Oprire nouă", bg: "Нова спирка", fr: "Nouvel arrêt", es: "Nueva parada", tr: "Yeni durak", uk: "Нова зупинка", it: "Nuova fermata", ar: "توقف جديد" },
  stopNote: { nl: "Opmerking (optioneel)", en: "Remark (optional)", de: "Bemerkung (optional)", pl: "Uwaga (opcjonalnie)", ro: "Observație (opțional)", bg: "Бележка (по желание)", fr: "Remarque (facultative)", es: "Nota (opcional)", tr: "Not (isteğe bağlı)", uk: "Зауваження (необов’язково)", it: "Nota (facoltativa)", ar: "ملاحظة (اختياري)" },
  addStop: { nl: "Stop toevoegen", en: "Add stop", de: "Stopp hinzufügen", pl: "Dodaj przystanek", ro: "Adaugă oprire", bg: "Добави спирка", fr: "Ajouter un arrêt", es: "Añadir parada", tr: "Durak ekle", uk: "Додати зупинку", it: "Aggiungi fermata", ar: "إضافة توقف" },
  comments: { nl: "Opmerkingen", en: "Remarks", de: "Bemerkungen", pl: "Uwagi", ro: "Observații", bg: "Бележки", fr: "Remarques", es: "Notas", tr: "Notlar", uk: "Зауваження", it: "Note", ar: "الملاحظات" },
  noComments: { nl: "Nog geen opmerkingen.", en: "No remarks yet.", de: "Noch keine Bemerkungen.", pl: "Brak uwag.", ro: "Nicio observație încă.", bg: "Все още няма бележки.", fr: "Aucune remarque pour le moment.", es: "Aún no hay notas.", tr: "Henüz not yok.", uk: "Ще немає зауважень.", it: "Ancora nessuna nota.", ar: "لا توجد ملاحظات بعد." },
  newComment: { nl: "Nieuwe opmerking", en: "New remark", de: "Neue Bemerkung", pl: "Nowa uwaga", ro: "Observație nouă", bg: "Нова бележка", fr: "Nouvelle remarque", es: "Nueva nota", tr: "Yeni not", uk: "Нове зауваження", it: "Nuova nota", ar: "ملاحظة جديدة" },
  addComment: { nl: "Opmerking toevoegen", en: "Add remark", de: "Bemerkung hinzufügen", pl: "Dodaj uwagę", ro: "Adaugă observație", bg: "Добави бележка", fr: "Ajouter une remarque", es: "Añadir nota", tr: "Not ekle", uk: "Додати зауваження", it: "Aggiungi nota", ar: "إضافة ملاحظة" },
  fines: { nl: "Bekeuringen", en: "Fines", de: "Bußgelder", pl: "Mandaty", ro: "Amenzi", bg: "Глоби", fr: "Amendes", es: "Multas", tr: "Cezalar", uk: "Штрафи", it: "Multe", ar: "المخالفات" },
  noFines: { nl: "Geen bekeuringen bij deze rit.", en: "No fines for this trip.", de: "Keine Bußgelder für diese Fahrt.", pl: "Brak mandatów dla tego kursu.", ro: "Nicio amendă pentru această cursă.", bg: "Няма глоби за този курс.", fr: "Aucune amende pour ce trajet.", es: "Sin multas para este viaje.", tr: "Bu sefer için ceza yok.", uk: "Немає штрафів за цей рейс.", it: "Nessuna multa per questo viaggio.", ar: "لا توجد مخالفات لهذه الرحلة." },
  totalFines: { nl: "Totaal bekeuringen:", en: "Total fines:", de: "Bußgelder gesamt:", pl: "Mandaty łącznie:", ro: "Total amenzi:", bg: "Общо глоби:", fr: "Total des amendes :", es: "Total multas:", tr: "Toplam cezalar:", uk: "Усього штрафів:", it: "Totale multe:", ar: "إجمالي المخالفات:" },
  fineDesc: { nl: "Omschrijving", en: "Description", de: "Beschreibung", pl: "Opis", ro: "Descriere", bg: "Описание", fr: "Description", es: "Descripción", tr: "Açıklama", uk: "Опис", it: "Descrizione", ar: "الوصف" },
  amount: { nl: "Bedrag (€)", en: "Amount (€)", de: "Betrag (€)", pl: "Kwota (€)", ro: "Sumă (€)", bg: "Сума (€)", fr: "Montant (€)", es: "Importe (€)", tr: "Tutar (€)", uk: "Сума (€)", it: "Importo (€)", ar: "المبلغ (€)" },
  fineDate: { nl: "Datum", en: "Date", de: "Datum", pl: "Data", ro: "Dată", bg: "Дата", fr: "Date", es: "Fecha", tr: "Tarih", uk: "Дата", it: "Data", ar: "التاريخ" },
  addFine: { nl: "Bekeuring toevoegen", en: "Add fine", de: "Bußgeld hinzufügen", pl: "Dodaj mandat", ro: "Adaugă amendă", bg: "Добави глоба", fr: "Ajouter une amende", es: "Añadir multa", tr: "Ceza ekle", uk: "Додати штраф", it: "Aggiungi multa", ar: "إضافة مخالفة" },
  invoiceH: { nl: "Factuur", en: "Invoice", de: "Rechnung", pl: "Faktura", ro: "Factură", bg: "Фактура", fr: "Facture", es: "Factura", tr: "Fatura", uk: "Рахунок", it: "Fattura", ar: "الفاتورة" },
  invNoInv: { nl: "Nog geen factuur.", en: "No invoice yet.", de: "Noch keine Rechnung.", pl: "Brak faktury.", ro: "Nicio factură încă.", bg: "Все още няма фактура.", fr: "Pas encore de facture.", es: "Aún no hay factura.", tr: "Henüz fatura yok.", uk: "Ще немає рахунку.", it: "Ancora nessuna fattura.", ar: "لا توجد فاتورة بعد." },
  saveInv: { nl: "Factuur opslaan", en: "Save invoice", de: "Rechnung speichern", pl: "Zapisz fakturę", ro: "Salvează factura", bg: "Запази фактурата", fr: "Enregistrer la facture", es: "Guardar factura", tr: "Faturayı kaydet", uk: "Зберегти рахунок", it: "Salva fattura", ar: "حفظ الفاتورة" },
  setSent: { nl: "Zet op verstuurd", en: "Mark as sent", de: "Als gesendet markieren", pl: "Oznacz jako wysłaną", ro: "Marchează ca trimisă", bg: "Маркирай като изпратена", fr: "Marquer comme envoyée", es: "Marcar como enviada", tr: "Gönderildi olarak işaretle", uk: "Позначити як надісланий", it: "Segna come inviata", ar: "وضع علامة كمُرسلة" },
  setPaid: { nl: "Zet op betaald", en: "Mark as paid", de: "Als bezahlt markieren", pl: "Oznacz jako opłaconą", ro: "Marchează ca plătită", bg: "Маркирай като платена", fr: "Marquer comme payée", es: "Marcar como pagada", tr: "Ödendi olarak işaretle", uk: "Позначити як оплачений", it: "Segna come pagata", ar: "وضع علامة كمدفوعة" },
  setOpen: { nl: "Zet op open", en: "Mark as open", de: "Als offen markieren", pl: "Oznacz jako otwartą", ro: "Marchează ca deschisă", bg: "Маркирай като отворена", fr: "Marquer comme ouverte", es: "Marcar como abierta", tr: "Açık olarak işaretle", uk: "Позначити як відкритий", it: "Segna come aperta", ar: "وضع علامة كمفتوحة" },
  docs: { nl: "Foto’s / vrachtbrieven", en: "Photos / consignment notes", de: "Fotos / Frachtbriefe", pl: "Zdjęcia / listy przewozowe", ro: "Fotografii / scrisori de trăsură", bg: "Снимки / товарителници", fr: "Photos / lettres de voiture", es: "Fotos / cartas de porte", tr: "Fotoğraflar / irsaliyeler", uk: "Фото / накладні", it: "Foto / lettere di vettura", ar: "الصور / بوالص الشحن" },
  noDocs: { nl: "Nog geen foto of vrachtbrief gekoppeld.", en: "No photo or consignment note attached yet.", de: "Noch kein Foto oder Frachtbrief angehängt.", pl: "Nie załączono jeszcze zdjęcia ani listu przewozowego.", ro: "Nicio fotografie sau scrisoare de trăsură atașată încă.", bg: "Все още няма прикачена снимка или товарителница.", fr: "Aucune photo ni lettre de voiture jointe pour le moment.", es: "Aún no hay foto ni carta de porte adjunta.", tr: "Henüz fotoğraf veya irsaliye eklenmedi.", uk: "Ще не прикріплено фото чи накладну.", it: "Ancora nessuna foto o lettera di vettura allegata.", ar: "لم يتم إرفاق صورة أو بوليصة شحن بعد." },
  chooseFile: { nl: "Foto of bestand kiezen (max. 8 MB)", en: "Choose photo or file (max. 8 MB)", de: "Foto oder Datei wählen (max. 8 MB)", pl: "Wybierz zdjęcie lub plik (maks. 8 MB)", ro: "Alege fotografie sau fișier (max. 8 MB)", bg: "Изберете снимка или файл (макс. 8 MB)", fr: "Choisir une photo ou un fichier (max. 8 Mo)", es: "Elegir foto o archivo (máx. 8 MB)", tr: "Fotoğraf veya dosya seç (en fazla 8 MB)", uk: "Вибрати фото або файл (макс. 8 МБ)", it: "Scegli foto o file (max 8 MB)", ar: "اختر صورة أو ملفًا (بحد أقصى 8 م.ب)" },
  uploading: { nl: "Foto / vrachtbrief uploaden…", en: "Uploading photo / consignment note…", de: "Foto / Frachtbrief wird hochgeladen…", pl: "Przesyłanie zdjęcia / listu przewozowego…", ro: "Se încarcă fotografia / scrisoarea de trăsură…", bg: "Качване на снимка / товарителница…", fr: "Téléversement de la photo / lettre de voiture…", es: "Subiendo foto / carta de porte…", tr: "Fotoğraf / irsaliye yükleniyor…", uk: "Завантаження фото / накладної…", it: "Caricamento foto / lettera di vettura…", ar: "جارٍ تحميل الصورة / بوليصة الشحن…" },
  newTripT: { nl: "Nieuwe rit · nr.", en: "New trip · no.", de: "Neue Fahrt · Nr.", pl: "Nowy kurs · nr", ro: "Cursă nouă · nr.", bg: "Нов курс · №", fr: "Nouveau trajet · n°", es: "Nuevo viaje · n.º", tr: "Yeni sefer · no.", uk: "Новий рейс · №", it: "Nuovo viaggio · n.", ar: "رحلة جديدة · رقم" },
  addTripB: { nl: "toevoegen", en: "Add", de: "hinzufügen", pl: "Dodaj", ro: "Adaugă", bg: "Добави", fr: "Ajouter", es: "Añadir", tr: "Ekle", uk: "Додати", it: "Aggiungi", ar: "إضافة" },
  cancel: { nl: "Annuleren", en: "Cancel", de: "Abbrechen", pl: "Anuluj", ro: "Anulează", bg: "Отказ", fr: "Annuler", es: "Cancelar", tr: "İptal", uk: "Скасувати", it: "Annulla", ar: "إلغاء" },
  completeCheck: { nl: "Rit afgehandeld — vink af als de rit klaar is", en: "Trip completed — tick when the trip is done", de: "Fahrt erledigt — abhaken, wenn die Fahrt fertig ist", pl: "Kurs zakończony — odhacz, gdy kurs będzie gotowy", ro: "Cursă finalizată — bifează când cursa este gata", bg: "Курсът е завършен — отметнете, когато курсът е готов", fr: "Trajet terminé — cochez quand le trajet est terminé", es: "Viaje terminado — marca cuando el viaje esté hecho", tr: "Sefer tamamlandı — sefer bitince işaretle", uk: "Рейс завершено — позначте, коли рейс готовий", it: "Viaggio completato — spunta quando il viaggio è finito", ar: "الرحلة مكتملة — ضع علامة عند انتهاء الرحلة" },
  completeReminder: { nl: "Belangrijk: vergeet deze rit niet af te vinken als hij klaar is. De werkgever ziet dan dat de rit gefactureerd kan worden.", en: "Important: do not forget to tick this trip off when it is done. The employer will then see that the trip can be invoiced.", de: "Wichtig: Vergiss nicht, diese Fahrt abzuhaken, wenn sie fertig ist. Der Arbeitgeber sieht dann, dass die Fahrt fakturiert werden kann.", pl: "Ważne: nie zapomnij odhaczyć tego kursu, gdy będzie gotowy. Pracodawca zobaczy wtedy, że kurs można zafakturować.", ro: "Important: nu uita să bifezi această cursă când este gata. Angajatorul va vedea atunci că cursa poate fi facturată.", bg: "Важно: не забравяйте да отбележите този курс, когато е готов. Работодателят ще види, че курсът може да бъде фактуриран.", fr: "Important : n’oubliez pas de cocher ce trajet quand il est terminé. L’employeur verra alors que le trajet peut être facturé.", es: "Importante: no olvides marcar este viaje cuando esté hecho. El empleador verá entonces que el viaje se puede facturar.", tr: "Önemli: sefer bitince işaretlemeyi unutma. İşveren seferin faturalandırılabileceğini görecektir.", uk: "Важливо: не забудьте позначити цей рейс, коли він готовий. Роботодавець побачить, що рейс можна виставити в рахунок.", it: "Importante: non dimenticare di spuntare questo viaggio quando è finito. Il datore di lavoro vedrà che il viaggio può essere fatturato.", ar: "مهم: لا تنسَ وضع علامة على هذه الرحلة عند الانتهاء. سيرى صاحب العمل عندها أنه يمكن فوترة الرحلة." },
  openTodo: { nl: "Nog af te vinken:", en: "Still to tick off:", de: "Noch abzuhaken:", pl: "Do odhaczenia:", ro: "De bifat:", bg: "За отбелязване:", fr: "À cocher :", es: "Por marcar:", tr: "İşaretlenecek:", uk: "Ще позначити:", it: "Da spuntare:", ar: "ما زال بحاجة إلى وضع علامة:" },
  lang: { nl: "Taal", en: "Language", de: "Sprache", pl: "Język", ro: "Limbă", bg: "Език", fr: "Langue", es: "Idioma", tr: "Dil", uk: "Мова", it: "Lingua", ar: "اللغة" },
  headerSub: { nl: "Centrale administratie · per dag en per rit", en: "Central administration · per day and per trip", de: "Zentrale Verwaltung · pro Tag und Fahrt", pl: "Centralna administracja · na dzień i na kurs", ro: "Administrare centrală · pe zi și pe cursă", bg: "Централна администрация · на ден и на курс", fr: "Administration centrale · par jour et par trajet", es: "Administración central · por día y por viaje", tr: "Merkezi yönetim · gün ve sefer başına", uk: "Центральна адміністрація · на день і на рейс", it: "Amministrazione centrale · per giorno e per viaggio", ar: "إدارة مركزية · لكل يوم ولكل رحلة" },
  logout: { nl: "Uitloggen", en: "Log out", de: "Abmelden", pl: "Wyloguj", ro: "Deconectare", bg: "Изход", fr: "Déconnexion", es: "Cerrar sesión", tr: "Çıkış yap", uk: "Вийти", it: "Esci", ar: "تسجيل الخروج" },
  welcome: { nl: "Welkom,", en: "Welcome,", de: "Willkommen,", pl: "Witaj,", ro: "Bun venit,", bg: "Добре дошли,", fr: "Bienvenue,", es: "Bienvenido,", tr: "Hoş geldin,", uk: "Ласкаво просимо,", it: "Benvenuto,", ar: "مرحبًا،" },
  save: { nl: "Opslaan", en: "Save", de: "Speichern", pl: "Zapisz", ro: "Salvează", bg: "Запази", fr: "Enregistrer", es: "Guardar", tr: "Kaydet", uk: "Зберегти", it: "Salva", ar: "حفظ" },
  yesDelete: { nl: "Ja, verwijder", en: "Yes, delete", de: "Ja, löschen", pl: "Tak, usuń", ro: "Da, șterge", bg: "Да, изтрий", fr: "Oui, supprimer", es: "Sí, eliminar", tr: "Evet, sil", uk: "Так, видалити", it: "Sì, elimina", ar: "نعم، حذف" },
  keep: { nl: "Behouden", en: "Keep", de: "Behalten", pl: "Zachowaj", ro: "Păstrează", bg: "Запази", fr: "Garder", es: "Conservar", tr: "Sakla", uk: "Залишити", it: "Mantieni", ar: "الاحتفاظ" },
  reference: { nl: "Referentie", en: "Reference", de: "Referenz", pl: "Referencja", ro: "Referință", bg: "Референция", fr: "Référence", es: "Referencia", tr: "Referans", uk: "Посилання", it: "Riferimento", ar: "المرجع" },
  statusOpen: { nl: "Open · gemaakt", en: "Open · created", de: "Offen · erstellt", pl: "Otwarta · utworzona", ro: "Deschisă · creată", bg: "Отворена · създадена", fr: "Ouverte · créée", es: "Abierta · creada", tr: "Açık · oluşturuldu", uk: "Відкритий · створений", it: "Aperta · creata", ar: "مفتوحة · تم إنشاؤها" },
  statusSent: { nl: "Verstuurd", en: "Sent", de: "Gesendet", pl: "Wysłana", ro: "Trimisă", bg: "Изпратена", fr: "Envoyée", es: "Enviada", tr: "Gönderildi", uk: "Надіслано", it: "Inviata", ar: "مُرسلة" },
  statusPaid: { nl: "Betaald", en: "Paid", de: "Bezahlt", pl: "Opłacona", ro: "Plătită", bg: "Платена", fr: "Payée", es: "Pagada", tr: "Ödendi", uk: "Оплачено", it: "Pagata", ar: "مدفوعة" },
  of: { nl: "van", en: "of", de: "von", pl: "z", ro: "din", bg: "от", fr: "sur", es: "de", tr: "/", uk: "з", it: "di", ar: "من" },
  noDate: { nl: "Geen datum", en: "No date", de: "Kein Datum", pl: "Brak daty", ro: "Fără dată", bg: "Без дата", fr: "Sans date", es: "Sin fecha", tr: "Tarih yok", uk: "Без дати", it: "Nessuna data", ar: "لا يوجد تاريخ" },
  loading: { nl: "Ritten laden…", en: "Loading trips…", de: "Fahrten werden geladen…", pl: "Ładowanie kursów…", ro: "Se încarcă cursele…", bg: "Зареждане на курсове…", fr: "Chargement des trajets…", es: "Cargando viajes…", tr: "Seferler yükleniyor…", uk: "Завантаження рейсів…", it: "Caricamento viaggi…", ar: "جارٍ تحميل الرحلات…" },
  retry: { nl: "Opnieuw proberen", en: "Try again", de: "Erneut versuchen", pl: "Spróbuj ponownie", ro: "Încearcă din nou", bg: "Опитай отново", fr: "Réessayer", es: "Intentar de nuevo", tr: "Tekrar dene", uk: "Спробуйте знову", it: "Riprova", ar: "حاول مرة أخرى" },
  closeNotice: { nl: "Melding sluiten", en: "Close notice", de: "Meldung schließen", pl: "Zamknij powiadomienie", ro: "Închide notificarea", bg: "Затвори известието", fr: "Fermer la notification", es: "Cerrar aviso", tr: "Bildirimi kapat", uk: "Закрити сповіщення", it: "Chiudi avviso", ar: "إغلاق الإشعار" },
  viewCompleted: { nl: "Overzicht afgehandelde ritten", en: "Completed trips overview", de: "Übersicht erledigte Fahrten", pl: "Przegląd zakończonych kursów", ro: "Prezentare curse finalizate", bg: "Преглед на завършени курсове", fr: "Aperçu des trajets terminés", es: "Resumen de viajes terminados", tr: "Tamamlanan seferlere genel bakış", uk: "Огляд завершених рейсів", it: "Panoramica viaggi completati", ar: "نظرة عامة على الرحلات المكتملة" },
  stop: { nl: "stop", en: "stop", de: "Stopp", pl: "przystanek", ro: "oprire", bg: "спирка", fr: "arrêt", es: "parada", tr: "durak", uk: "зупинка", it: "fermata", ar: "توقف" },
  stopsPl: { nl: "stops", en: "stops", de: "Stopps", pl: "przystanki", ro: "opriri", bg: "спирки", fr: "arrêts", es: "paradas", tr: "durak", uk: "зупинки", it: "fermate", ar: "توقفات" },
  remark: { nl: "opmerking", en: "remark", de: "Bemerkung", pl: "uwaga", ro: "observație", bg: "бележка", fr: "remarque", es: "nota", tr: "not", uk: "зауваження", it: "nota", ar: "ملاحظة" },
  remarks: { nl: "opmerkingen", en: "remarks", de: "Bemerkungen", pl: "uwagi", ro: "observații", bg: "бележки", fr: "remarques", es: "notas", tr: "notlar", uk: "зауваження", it: "note", ar: "ملاحظات" },
  noClient: { nl: "Nog geen opdrachtgever", en: "No client yet", de: "Noch kein Auftraggeber", pl: "Brak zleceniodawcy", ro: "Niciun client încă", bg: "Все още няма клиент", fr: "Pas encore de client", es: "Aún sin cliente", tr: "Henüz müşteri yok", uk: "Ще немає клієнта", it: "Ancora nessun cliente", ar: "لا يوجد عميل بعد" },
  sortLabel: { nl: "Sorteren", en: "Sort", de: "Sortieren", pl: "Sortuj", ro: "Sortează", bg: "Сортиране", fr: "Trier", es: "Ordenar", tr: "Sırala", uk: "Сортувати", it: "Ordina", ar: "ترتيب" },
  filters: { nl: "Zoeken en filteren", en: "Search and filter", de: "Suchen und filtern", pl: "Szukaj i filtruj", ro: "Caută și filtrează", bg: "Търсене и филтриране", fr: "Rechercher et filtrer", es: "Buscar y filtrar", tr: "Ara ve filtrele", uk: "Пошук і фільтр", it: "Cerca e filtra", ar: "البحث والتصفية" },
  hideFilters: { nl: "Filters verbergen", en: "Hide filters", de: "Filter ausblenden", pl: "Ukryj filtry", ro: "Ascunde filtrele", bg: "Скрий филтрите", fr: "Masquer les filtres", es: "Ocultar filtros", tr: "Filtreleri gizle", uk: "Сховати фільтри", it: "Nascondi filtri", ar: "إخفاء المرشحات" },
  showFilters: { nl: "Filters tonen", en: "Show filters", de: "Filter anzeigen", pl: "Pokaż filtry", ro: "Afișează filtrele", bg: "Покажи филтрите", fr: "Afficher les filtres", es: "Mostrar filtros", tr: "Filtreleri göster", uk: "Показати фільтри", it: "Mostra filtri", ar: "إظهار المرشحات" },
  sortDate: { nl: "Datum (nieuwste eerst)", en: "Date (newest first)", de: "Datum (neueste zuerst)", pl: "Data (od najnowszej)", ro: "Dată (cele mai noi mai întâi)", bg: "Дата (най-новите първо)", fr: "Date (plus récentes d’abord)", es: "Fecha (más recientes primero)", tr: "Tarih (en yeniler önce)", uk: "Дата (спочатку нові)", it: "Data (prima le più recenti)", ar: "التاريخ (الأحدث أولًا)" },
  sortDateAsc: { nl: "Datum (oudste eerst)", en: "Date (oldest first)", de: "Datum (älteste zuerst)", pl: "Data (od najstarszej)", ro: "Dată (cele mai vechi mai întâi)", bg: "Дата (най-старите първо)", fr: "Date (plus anciennes d’abord)", es: "Fecha (más antiguas primero)", tr: "Tarih (en eskiler önce)", uk: "Дата (спочатку найстаріші)", it: "Data (prima le meno recenti)", ar: "التاريخ (الأقدم أولًا)" },
  typeToFind: { nl: "Typ om te zoeken — tik op het pijltje om de hele lijst te zien.", en: "Type to search — tap the arrow to see the full list." },
  noMatch: { nl: "Niets gevonden.", en: "Nothing found." },
  sortClientAsc: { nl: "Opdrachtgever (A–Z)", en: "Client (A–Z)", de: "Auftraggeber (A–Z)", pl: "Zleceniodawca (A–Z)", ro: "Client (A–Z)", bg: "Клиент (А–Я)", fr: "Client (A–Z)", es: "Cliente (A–Z)", tr: "Müşteri (A–Z)", uk: "Клієнт (А–Я)", it: "Cliente (A–Z)", ar: "العميل (أ–ي)" },
  sortClientDesc: { nl: "Opdrachtgever (Z–A)", en: "Client (Z–A)", de: "Auftraggeber (Z–A)", pl: "Zleceniodawca (Z–A)", ro: "Client (Z–A)", bg: "Клиент (Я–А)", fr: "Client (Z–A)", es: "Cliente (Z–A)", tr: "Müşteri (Z–A)", uk: "Клієнт (Я–А)", it: "Cliente (Z–A)", ar: "العميل (ي–أ)" },
  sortDriver: { nl: "Chauffeur (A–Z)", en: "Driver (A–Z)", de: "Fahrer (A–Z)", pl: "Kierowca (A–Z)", ro: "Șofer (A–Z)", bg: "Шофьор (А–Я)", fr: "Chauffeur (A–Z)", es: "Conductor (A–Z)", tr: "Sürücü (A–Z)", uk: "Водій (А–Я)", it: "Autista (A–Z)", ar: "السائق (أ–ي)" },
  locForDriver: { nl: "Locatie delen staat aan voor jou. Je hoeft geen rit te kiezen — het loopt voor elke rit, ook zonder rit.", en: "Location sharing is on for you. You do not need to pick a trip — it runs for every trip, even without a trip.", de: "Standortfreigabe ist für dich an. Du musst keine Fahrt wählen — sie läuft für jede Fahrt, auch ohne Fahrt.", pl: "Udostępnianie lokalizacji jest włączone dla Ciebie. Nie musisz wybierać kursu — działa dla każdego kursu, nawet bez kursu.", ro: "Distribuirea locației este pornită pentru tine. Nu trebuie să alegi o cursă — funcționează pentru fiecare cursă, chiar și fără cursă.", bg: "Споделянето на местоположение е включено за вас. Не е нужно да избирате курс — работи за всеки курс, дори без курс.", fr: "Le partage de position est activé pour vous. Pas besoin de choisir un trajet — il fonctionne pour chaque trajet, même sans trajet.", es: "Compartir ubicación está activado para ti. No necesitas elegir un viaje: funciona para cada viaje, incluso sin viaje.", tr: "Konum paylaşımı senin için açık. Sefer seçmen gerekmez — her sefer için çalışır, sefer olmadan bile.", uk: "Обмін місцем увімкнено для вас. Не потрібно вибирати рейс — він працює для кожного рейсу, навіть без рейсу.", it: "La condivisione della posizione è attiva per te. Non devi scegliere un viaggio — funziona per ogni viaggio, anche senza viaggio.", ar: "مشاركة الموقع مفعّلة لك. لا حاجة لاختيار رحلة — تعمل لكل رحلة، حتى من دون رحلة." },
  locOffDriver: { nl: "Locatie delen staat uit. Tik op de knop om het weer aan te zetten.", en: "Location sharing is off. Tap the button to turn it back on.", de: "Standortfreigabe ist aus. Tippe auf die Schaltfläche, um sie wieder einzuschalten.", pl: "Udostępnianie lokalizacji jest wyłączone. Dotknij przycisku, aby je włączyć.", ro: "Distribuirea locației este oprită. Atinge butonul pentru a o porni din nou.", bg: "Споделянето на местоположение е изключено. Докоснете бутона, за да го включите отново.", fr: "Le partage de position est désactivé. Appuyez sur le bouton pour le réactiver.", es: "Compartir ubicación está desactivado. Toca el botón para volver a activarlo.", tr: "Konum paylaşımı kapalı. Yeniden açmak için düğmeye dokun.", uk: "Обмін місцем вимкнено. Натисніть кнопку, щоб знову ввімкнути.", it: "La condivisione della posizione è disattivata. Tocca il pulsante per riattivarla.", ar: "مشاركة الموقع متوقفة. اضغط على الزر لإعادة تشغيلها." },
  locLastSeen: { nl: "Laatst gezien", en: "Last seen", de: "Zuletzt gesehen", pl: "Ostatnio widziano", ro: "Văzut ultima dată", bg: "Последно видян", fr: "Vu pour la dernière fois", es: "Visto por última vez", tr: "Son görüldü", uk: "Останній раз бачили", it: "Ultima volta visto", ar: "آخر ظهور" },
  locNoTripYet: { nl: "Nog geen rit", en: "No trip yet", de: "Noch keine Fahrt", pl: "Brak kursu", ro: "Nicio cursă încă", bg: "Все още няма курс", fr: "Pas encore de trajet", es: "Aún sin viaje", tr: "Henüz sefer yok", uk: "Ще немає рейсу", it: "Ancora nessun viaggio", ar: "لا توجد رحلة بعد" },
  selectedDriver: { nl: "Kies één chauffeur", en: "Choose one driver", de: "Einen Fahrer wählen", pl: "Wybierz jednego kierowcę", ro: "Alege un șofer", bg: "Изберете един шофьор", fr: "Choisir un chauffeur", es: "Elige un conductor", tr: "Bir sürücü seç", uk: "Виберіть одного водія", it: "Scegli un autista", ar: "اختر سائقًا واحدًا" },
  singleDriverNote: { nl: "De kaart toont alle chauffeurs, elke chauffeur één keer: met zijn live locatie of zijn laatst geziene locatie, ongeacht de nauwkeurigheid.", en: "The map shows every driver, each driver once: with their live location or their last seen location, regardless of accuracy." },
  allDriversOnMapNote: { nl: "Elke chauffeur staat maximaal één keer op de kaart. Een chauffeur zonder gedeelde locatie blijft in de lijst staan, zonder pin.", en: "Each driver appears at most once on the map. A driver without a shared location stays in the list, without a pin." },
  noLocationSelected: { nl: "Voor deze chauffeur is nog geen locatie gedeeld.", en: "No location has been shared for this driver yet." },
  locationsH: { nl: "Locaties van chauffeurs", en: "Driver locations", de: "Standorte der Fahrer", pl: "Lokalizacje kierowców", ro: "Locațiile șoferilor", bg: "Местоположения на шофьорите", fr: "Positions des chauffeurs", es: "Ubicaciones de conductores", tr: "Sürücü konumları", uk: "Місця водіїв", it: "Posizioni degli autisti", ar: "مواقع السائقين" },
  locationsDesc: { nl: "Laatste gedeelde locatie per chauffeur.", en: "Last shared location per driver.", de: "Zuletzt geteilter Standort pro Fahrer.", pl: "Ostatnia udostępniona lokalizacja każdego kierowcy.", ro: "Ultima locație distribuită pentru fiecare șofer.", bg: "Последно споделено местоположение за всеки шофьор.", fr: "Dernière position partagée par chauffeur.", es: "Última ubicación compartida por conductor.", tr: "Sürücü başına son paylaşılan konum.", uk: "Останнє спільне місце кожного водія.", it: "Ultima posizione condivisa per autista.", ar: "آخر موقع تمت مشاركته لكل سائق." },
  locationsMapNote: { nl: "Live kaart met de laatst gedeelde locaties.", en: "Live map with the latest shared locations.", de: "Live-Karte mit den zuletzt geteilten Standorten.", pl: "Mapa na żywo z ostatnimi udostępnionymi lokalizacjami.", ro: "Hartă live cu ultimele locații distribuite.", bg: "Карта на живо с последните споделени местоположения.", fr: "Carte en direct avec les dernières positions partagées.", es: "Mapa en vivo con las últimas ubicaciones compartidas.", tr: "Son paylaşılan konumlarla canlı harita.", uk: "Карта наживо з останніми спільними місцями.", it: "Mappa in tempo reale con le ultime posizioni condivise.", ar: "خريطة مباشرة بأحدث المواقع المشتركة." },
  locationsNone: { nl: "Nog geen gedeelde locaties.", en: "No shared locations yet.", de: "Noch keine geteilten Standorte.", pl: "Brak udostępnionych lokalizacji.", ro: "Nicio locație distribuită încă.", bg: "Все още няма споделени местоположения.", fr: "Aucune position partagée pour le moment.", es: "Aún no hay ubicaciones compartidas.", tr: "Henüz paylaşılan konum yok.", uk: "Ще немає спільних місць.", it: "Ancora nessuna posizione condivisa.", ar: "لا توجد مواقع مشتركة بعد." },
  locationsAllNote: { nl: "Deze lijst toont alle aangemelde chauffeurs. Chauffeurs zonder locatie blijven in de lijst staan, zonder pin op de kaart — zij verdwijnen dus niet.", en: "This list shows every registered driver. Drivers without a location stay in the list, without a pin on the map — they do not disappear." },
  locationsOnMap: { nl: "Op de kaart", en: "On the map" },
  locationsWithout: { nl: "Zonder locatie", en: "Without location" },
  locationsNotOnMap: { nl: "Niet op de kaart", en: "Not on the map" },
  locationsSharingOff: { nl: "Locatie delen uit", en: "Location sharing off" },
  locationsSharingOn: { nl: "Locatie delen aan", en: "Location sharing on" },
  mapUnavailable: { nl: "Een kaart is niet beschikbaar.", en: "A map is not available." },
  approximateLoc: { nl: "Approximate location (city-level)", en: "Approximate location (city-level)" },
  locationsNoLoc: { nl: "Geen locatie gedeeld", en: "No location shared", de: "Kein Standort geteilt", pl: "Nie udostępniono lokalizacji", ro: "Nicio locație distribuită", bg: "Няма споделено местоположение", fr: "Aucune position partagée", es: "Sin ubicación compartida", tr: "Konum paylaşılmadı", uk: "Місце не поділено", it: "Nessuna posizione condivisa", ar: "لم تتم مشاركة أي موقع" },
  locationsTrip: { nl: "Rit", en: "Trip", de: "Fahrt", pl: "Kurs", ro: "Cursă", bg: "Курс", fr: "Trajet", es: "Viaje", tr: "Sefer", uk: "Рейс", it: "Viaggio", ar: "الرحلة" },
  locationsLive: { nl: "Live", en: "Live", de: "Live", pl: "Na żywo", ro: "Live", bg: "На живо", fr: "En direct", es: "En vivo", tr: "Canlı", uk: "Наживо", it: "Live", ar: "مباشر" },
  locationsUpdated: { nl: "Laatst vernieuwd", en: "Last refreshed", de: "Zuletzt aktualisiert", pl: "Ostatnio odświeżono", ro: "Ultima actualizare", bg: "Последно обновено", fr: "Dernière actualisation", es: "Última actualización", tr: "Son güncelleme", uk: "Останнє оновлення", it: "Ultimo aggiornamento", ar: "آخر تحديث" },
  locationsRefreshNow: { nl: "Nu vernieuwen", en: "Refresh now", de: "Jetzt aktualisieren", pl: "Odśwież teraz", ro: "Actualizează acum", bg: "Обнови сега", fr: "Actualiser maintenant", es: "Actualizar ahora", tr: "Şimdi yenile", uk: "Оновити зараз", it: "Aggiorna ora", ar: "تحديث الآن" },
  locationsAutoOn: { nl: "Automatisch vernieuwen: aan", en: "Auto-refresh: on", de: "Automatisch aktualisieren: an", pl: "Automatyczne odświeżanie: włączone", ro: "Actualizare automată: pornită", bg: "Автоматично обновяване: включено", fr: "Actualisation auto : activée", es: "Actualización automática: activada", tr: "Otomatik yenileme: açık", uk: "Автооновлення: увімкнено", it: "Aggiornamento automatico: attivo", ar: "التحديث التلقائي: تشغيل" },
  locationsAutoOff: { nl: "Automatisch vernieuwen: uit", en: "Auto-refresh: off", de: "Automatisch aktualisieren: aus", pl: "Automatyczne odświeżanie: wyłączone", ro: "Actualizare automată: oprită", bg: "Автоматично обновяване: изключено", fr: "Actualisation auto : désactivée", es: "Actualización automática: desactivada", tr: "Otomatik yenileme: kapalı", uk: "Автооновлення: вимкнено", it: "Aggiornamento automatico: disattivato", ar: "التحديث التلقائي: إيقاف" },
  locationsJustNow: { nl: "zojuist", en: "just now", de: "gerade eben", pl: "przed chwilą", ro: "chiar acum", bg: "току-що", fr: "à l’instant", es: "ahora mismo", tr: "az önce", uk: "щойно", it: "adesso", ar: "الآن" },
  locationsMinAgo: { nl: "min geleden", en: "min ago", de: "Min.", pl: "min", ro: "min", bg: "мин.", fr: "min", es: "min", tr: "dk", uk: "хв", it: "min", ar: "دقيقة" },
  locationsHourAgo: { nl: "uur geleden", en: "hour ago", de: "Std.", pl: "godz.", ro: "ore", bg: "ч.", fr: "h", es: "h", tr: "sa", uk: "год", it: "ore", ar: "ساعة" },
  plateConfirm: { nl: "Kenteken bevestigen", en: "Confirm licence plate", de: "Kennzeichen bestätigen", pl: "Potwierdź tablicę", ro: "Confirmă numărul", bg: "Потвърди номера", fr: "Confirmer la plaque", es: "Confirmar matrícula", tr: "Plakayı onayla", uk: "Підтвердити номер", it: "Conferma targa", ar: "تأكيد لوحة الترخيص" },
  plateWaiting: { nl: "Wachten op bevestiging van het kenteken door de chauffeur.", en: "Waiting for the driver to confirm the licence plate.", de: "Warten auf die Bestätigung des Kennzeichens durch den Fahrer.", pl: "Oczekiwanie na potwierdzenie tablicy przez kierowcę.", ro: "Se așteaptă confirmarea numărului de către șofer.", bg: "Изчакване шофьорът да потвърди номера.", fr: "En attente de la confirmation de la plaque par le chauffeur.", es: "Esperando a que el conductor confirme la matrícula.", tr: "Sürücünün plakayı onaylaması bekleniyor.", uk: "Очікування підтвердження номера водієм.", it: "In attesa che l’autista confermi la targa.", ar: "بانتظار تأكيد السائق للوحة." },
  plateConfirmedBy: { nl: "Kenteken bevestigd door", en: "Licence plate confirmed by", de: "Kennzeichen bestätigt von", pl: "Tablica potwierdzona przez", ro: "Număr confirmat de", bg: "Номерът е потвърден от", fr: "Plaque confirmée par", es: "Matrícula confirmada por", tr: "Plaka onaylayan", uk: "Номер підтверджено", it: "Targa confermata da", ar: "تم تأكيد اللوحة بواسطة" },
  plateCorrect: { nl: "Klopt het kenteken niet? Pas het hier aan en bevestig het juiste kenteken.", en: "Is the plate wrong? Correct it here and confirm the right plate.", de: "Stimmt das Kennzeichen nicht? Korrigiere es hier und bestätige das richtige Kennzeichen.", pl: "Tablica jest błędna? Popraw ją tutaj i potwierdź właściwą tablicę.", ro: "Numărul este greșit? Corectează-l aici și confirmă numărul corect.", bg: "Номерът грешен ли е? Коригирайте го тук и потвърдете правилния номер.", fr: "La plaque est-elle fausse ? Corrigez-la ici et confirmez la bonne plaque.", es: "¿La matrícula es incorrecta? Corrígela aquí y confirma la correcta.", tr: "Plaka yanlış mı? Burada düzelt ve doğru plakayı onayla.", uk: "Номер неправильний? Виправте його тут і підтвердьте правильний номер.", it: "La targa è sbagliata? Correggila qui e conferma la targa giusta.", ar: "اللوحة غير صحيحة؟ صحّحها هنا وأكّد اللوحة الصحيحة." },
  driverPlate: { nl: "Kenteken van deze chauffeur", en: "This driver's licence plate", de: "Kennzeichen dieses Fahrers", pl: "Tablica tego kierowcy", ro: "Numărul acestui șofer", bg: "Номер на този шофьор", fr: "Plaque de ce chauffeur", es: "Matrícula de este conductor", tr: "Bu sürücünün plakası", uk: "Номер цього водія", it: "Targa di questo autista", ar: "لوحة هذا السائق" },
  routeH: { nl: "Gereden route", en: "Driven route", de: "Gefahrene Route", pl: "Przejechana trasa", ro: "Traseu parcurs", bg: "Изминат маршрут", fr: "Itinéraire parcouru", es: "Ruta recorrida", tr: "Gidilen güzergâh", uk: "Пройдений маршрут", it: "Percorso effettuato", ar: "المسار المقطوع" },
  routeDesc: { nl: "GPS-punten van deze chauffeur op de ritdatum, met tijd en snelheid. De live kaart staat bij Locaties van chauffeurs.", en: "GPS points for this driver on the trip date, with time and speed. The live map is in Driver locations.", de: "GPS-Punkte dieses Fahrers am Fahrtdatum, mit Zeit und Geschwindigkeit. Die Live-Karte ist unter Standorte der Fahrer.", pl: "Punkty GPS tego kierowcy w dniu kursu, z godziną i prędkością. Mapa na żywo jest w lokalizacjach kierowców.", ro: "Puncte GPS pentru acest șofer la data cursei, cu oră și viteză. Harta live este la Locațiile șoferilor.", bg: "GPS точки за този шофьор на датата на курса, с час и скорост. Картата на живо е в Местоположения на шофьорите.", fr: "Points GPS de ce chauffeur à la date du trajet, avec heure et vitesse. La carte en direct est dans Positions des chauffeurs.", es: "Puntos GPS de este conductor en la fecha del viaje, con hora y velocidad. El mapa en vivo está en Ubicaciones de conductores.", tr: "Bu sürücünün sefer tarihindeki GPS noktaları, saat ve hız ile. Canlı harita Sürücü konumlarında.", uk: "Точки GPS цього водія на дату рейсу, з часом і швидкістю. Карта наживо — у Місцях водіїв.", it: "Punti GPS di questo autista nella data del viaggio, con ora e velocità. La mappa live è in Posizioni degli autisti.", ar: "نقاط GPS لهذا السائق في تاريخ الرحلة، مع الوقت والسرعة. الخريطة المباشرة في مواقع السائقين." },
  routeEmpty: { nl: "Nog geen GPS-punten voor deze chauffeur op deze datum.", en: "No GPS points yet for this driver on this date.", de: "Noch keine GPS-Punkte für diesen Fahrer an diesem Datum.", pl: "Brak punktów GPS dla tego kierowcy w tym dniu.", ro: "Nicio punct GPS încă pentru acest șofer la această dată.", bg: "Все още няма GPS точки за този шофьор на тази дата.", fr: "Aucun point GPS pour ce chauffeur à cette date.", es: "Aún no hay puntos GPS para este conductor en esta fecha.", tr: "Bu tarihte bu sürücü için henüz GPS noktası yok.", uk: "Ще немає точок GPS для цього водія на цю дату.", it: "Ancora nessun punto GPS per questo autista in questa data.", ar: "لا توجد نقاط GPS بعد لهذا السائق في هذا التاريخ." },
  routePoint: { nl: "punt", en: "point", de: "Punkt", pl: "punkt", ro: "punct", bg: "точка", fr: "point", es: "punto", tr: "nokta", uk: "точка", it: "punto", ar: "نقطة" },
  routePoints: { nl: "punten", en: "points", de: "Punkte", pl: "punkty", ro: "puncte", bg: "точки", fr: "points", es: "puntos", tr: "nokta", uk: "точок", it: "punti", ar: "نقاط" },
  routeMax: { nl: "Hoogste snelheid", en: "Highest speed", de: "Höchstgeschwindigkeit", pl: "Najwyższa prędkość", ro: "Viteza maximă", bg: "Максимална скорост", fr: "Vitesse maximale", es: "Velocidad máxima", tr: "En yüksek hız", uk: "Найвища швидкість", it: "Velocità massima", ar: "أعلى سرعة" },
  routeDuration: { nl: "Duur", en: "Duration", de: "Dauer", pl: "Czas trwania", ro: "Durată", bg: "Продължителност", fr: "Durée", es: "Duración", tr: "Süre", uk: "Тривалість", it: "Durata", ar: "المدة" },
  routeDistance: { nl: "Afstand", en: "Distance", de: "Entfernung", pl: "Odległość", ro: "Distanță", bg: "Разстояние", fr: "Distance", es: "Distancia", tr: "Mesafe", uk: "Відстань", it: "Distanza", ar: "المسافة" },
  routeAvg: { nl: "Gemiddelde snelheid", en: "Average speed", de: "Durchschnittsgeschwindigkeit", pl: "Średnia prędkość", ro: "Viteză medie", bg: "Средна скорост", fr: "Vitesse moyenne", es: "Velocidad media", tr: "Ortalama hız", uk: "Середня швидкість", it: "Velocità media", ar: "متوسط السرعة" },
  viewRoute: { nl: "Route bekijken", en: "View route", de: "Route ansehen", pl: "Zobacz trasę", ro: "Vezi traseul", bg: "Виж маршрута", fr: "Voir l’itinéraire", es: "Ver ruta", tr: "Güzergâhı gör", uk: "Переглянути маршрут", it: "Vedi percorso", ar: "عرض المسار" },
  noSpeed: { nl: "geen snelheid", en: "no speed", de: "keine Geschwindigkeit", pl: "brak prędkości", ro: "fără viteză", bg: "без скорост", fr: "pas de vitesse", es: "sin velocidad", tr: "hız yok", uk: "без швидкості", it: "nessuna velocità", ar: "لا توجد سرعة" },
  perPerson: { nl: "Per chauffeur", en: "Per driver", de: "Pro Fahrer", pl: "Na kierowcę", ro: "Per șofer", bg: "На шофьор", fr: "Par chauffeur", es: "Por conductor", tr: "Sürücü başına", uk: "На водія", it: "Per autista", ar: "لكل سائق" },
  perPersonDesc: { nl: "Kies een chauffeur om alleen zijn ritten te zien, een nieuwe rit voor hem aan te maken, de datum per rit te wijzigen of een bekeuring toe te voegen.", en: "Choose a driver to see only their trips, create a new trip for them, change the date per trip or add a fine.", de: "Wähle einen Fahrer, um nur seine Fahrten zu sehen, eine neue Fahrt für ihn anzulegen, das Datum pro Fahrt zu ändern oder ein Bußgeld hinzuzufügen.", pl: "Wybierz kierowcę, aby zobaczyć tylko jego kursy, utworzyć dla niego nowy kurs, zmienić datę kursu lub dodać mandat.", ro: "Alege un șofer pentru a vedea doar cursele lui, a crea o cursă nouă pentru el, a schimba data per cursă sau a adăuga o amendă.", bg: "Изберете шофьор, за да видите само неговите курсове, да създадете нов курс за него, да промените датата на курс или да добавите глоба.", fr: "Choisissez un chauffeur pour ne voir que ses trajets, créer un nouveau trajet pour lui, modifier la date par trajet ou ajouter une amende.", es: "Elige un conductor para ver solo sus viajes, crear un viaje nuevo para él, cambiar la fecha por viaje o añadir una multa.", tr: "Yalnızca onun seferlerini görmek, onun için yeni sefer oluşturmak, sefer başına tarihi değiştirmek veya ceza eklemek için bir sürücü seç.", uk: "Виберіть водія, щоб бачити лише його рейси, створити для нього новий рейс, змінити дату рейсу або додати штраф.", it: "Scegli un autista per vedere solo i suoi viaggi, creare un nuovo viaggio per lui, modificare la data per viaggio o aggiungere una multa.", ar: "اختر سائقًا لعرض رحلاته فقط، وإنشاء رحلة جديدة له، وتغيير التاريخ لكل رحلة أو إضافة مخالفة." },
  chooseDriverPerson: { nl: "Kies een chauffeur", en: "Choose a driver", de: "Fahrer wählen", pl: "Wybierz kierowcę", ro: "Alege un șofer", bg: "Изберете шофьор", fr: "Choisir un chauffeur", es: "Elige un conductor", tr: "Sürücü seç", uk: "Виберіть водія", it: "Scegli un autista", ar: "اختر سائقًا" },
  newTripFor: { nl: "Nieuwe rit voor", en: "New trip for", de: "Neue Fahrt für", pl: "Nowy kurs dla", ro: "Cursă nouă pentru", bg: "Нов курс за", fr: "Nouveau trajet pour", es: "Nuevo viaje para", tr: "Yeni sefer:", uk: "Новий рейс для", it: "Nuovo viaggio per", ar: "رحلة جديدة لـ" },
  tripsFor: { nl: "Ritten van", en: "Trips by", de: "Fahrten von", pl: "Kursy kierowcy", ro: "Cursele lui", bg: "Курсове на", fr: "Trajets de", es: "Viajes de", tr: "Seferleri:", uk: "Рейси", it: "Viaggi di", ar: "رحلات" },
  viewTripsFor: { nl: "Ritten bekijken", en: "View trips", de: "Fahrten ansehen", pl: "Zobacz kursy", ro: "Vezi cursele", bg: "Виж курсовете", fr: "Voir les trajets", es: "Ver viajes", tr: "Seferleri gör", uk: "Переглянути рейси", it: "Vedi viaggi", ar: "عرض الرحلات" },
  addFineForTrip: { nl: "Bekeuring toevoegen", en: "Add fine", de: "Bußgeld hinzufügen", pl: "Dodaj mandat", ro: "Adaugă amendă", bg: "Добави глоба", fr: "Ajouter une amende", es: "Añadir multa", tr: "Ceza ekle", uk: "Додати штраф", it: "Aggiungi multa", ar: "إضافة مخالفة" },
  changeDate: { nl: "Datum wijzigen", en: "Change date", de: "Datum ändern", pl: "Zmień datę", ro: "Schimbă data", bg: "Промени датата", fr: "Modifier la date", es: "Cambiar fecha", tr: "Tarihi değiştir", uk: "Змінити дату", it: "Modifica data", ar: "تغيير التاريخ" },
  signatureH: { nl: "Handtekening klant", en: "Customer signature", de: "Kundenunterschrift", pl: "Podpis klienta", ro: "Semnătura clientului", bg: "Подпис на клиента", fr: "Signature du client", es: "Firma del cliente", tr: "Müşteri imzası", uk: "Підпис клієнта", it: "Firma del cliente", ar: "توقيع العميل" },
  signatureDesc: { nl: "Laat de klant hier tekenen met naam en notitie. Bij het opslaan worden de tijd en de GPS-locatie van dat moment automatisch meegestuurd. Je hoeft geen plaats, straat of huisnummer in te vullen.", en: "Have the customer sign here with name and note. Saving automatically also sends the time and GPS location of that moment. You do not have to fill in place, street or house number." },
  signatureName: { nl: "Naam klant", en: "Customer name", de: "Kundenname", pl: "Imię klienta", ro: "Numele clientului", bg: "Име на клиента", fr: "Nom du client", es: "Nombre del cliente", tr: "Müşteri adı", uk: "Ім’я клієнта", it: "Nome cliente", ar: "اسم العميل" },
  signatureNote: { nl: "Notitie bij handtekening (optioneel)", en: "Note with signature (optional)" },
  signaturePlace: { nl: "Plaatsnaam", en: "Place name" },
  signatureStreet: { nl: "Straat", en: "Street" },
  signatureHouse: { nl: "Huisnummer", en: "House number" },
  signatureDraw: { nl: "Laat de klant hier tekenen", en: "Have the customer sign here" },
  signatureClear: { nl: "Handtekening wissen", en: "Clear signature" },
  signatureSave: { nl: "Handtekening opslaan", en: "Save signature" },
  signatureEmpty: { nl: "Laat de klant eerst tekenen.", en: "Have the customer sign first." },
  signatureSaved: { nl: "Handtekening opgeslagen.", en: "Signature saved." },
  signatureSaving: { nl: "Handtekening opslaan…", en: "Saving signature…" },
  signatureNone: { nl: "Nog geen handtekening bij deze rit.", en: "No signature for this trip yet." },
  signatureSignedAt: { nl: "Getekend op", en: "Signed at" },
  signatureGps: { nl: "Locatie bij tekenen", en: "Location at signing" },
  signatureNoGps: { nl: "Geen GPS-locatie bij het tekenen", en: "No GPS location when signing" },
  signatureCount: { nl: "handtekeningen", en: "signatures" },
  liveActivity: { nl: "Live activiteit — handtekeningen & opmerkingen", en: "Live activity — signatures & remarks" },
  liveActivityDesc: { nl: "Zodra een chauffeur een handtekening laat zetten of een opmerking toevoegt, verschijnt die hier automatisch, zonder dat je een rit hoeft te openen.", en: "As soon as a driver has a signature signed or adds a remark, it appears here automatically, without opening a trip." },
  liveActivityNone: { nl: "Nog geen handtekeningen of opmerkingen.", en: "No signatures or remarks yet." },
  liveActivityNew: { nl: "Nieuw", en: "New" },
  liveActivityView: { nl: "Rit bekijken", en: "View trip" },
  liveActivitySig: { nl: "Handtekening", en: "Signature" },
  liveActivityRemark: { nl: "Opmerking", en: "Remark" },
  liveActivitySeen: { nl: "Als gezien markeren", en: "Mark as seen" },
  liveActivityRefresh: { nl: "Nu vernieuwen", en: "Refresh now" },
  gpsOffBanner: { nl: "Locatie delen staat uit. Zet locatie delen aan, zodat de werkgever je live ziet en de klant kan tekenen.", en: "Location sharing is off. Turn location sharing on, so the employer sees you live and the customer can sign." },
  gpsOffForSignature: { nl: "Locatie delen staat nog uit. Zet locatie delen eerst aan en wacht tot de GPS nauwkeurig is — pas dan kan de klant tekenen.", en: "Location sharing is still off. Turn location sharing on first and wait until GPS is accurate — only then can the customer sign." },
  signatureNeedsAddress: { nl: "Vul plaatsnaam, straat en huisnummer in — zonder deze gegevens kan de handtekening niet worden verzonden.", en: "Fill in place name, street and house number — without them the signature cannot be sent." },
  signatureNeedsGps: { nl: "GPS-locatie ontbreekt of is nog onnauwkeurig (meer dan ± 100 m). Wacht tot de GPS beter is en probeer opnieuw.", en: "GPS location is missing or still inaccurate (more than ± 100 m). Wait until GPS improves and try again." },
  signatureGpsWaiting: { nl: "GPS zoekt nog een nauwkeurige positie — de klant kan pas tekenen als de GPS preciezer is dan ± 100 m.", en: "GPS is still looking for an accurate position — the customer can only sign once GPS is more accurate than ± 100 m." },
  signatureAddress: { nl: "Adres bij tekenen", en: "Address at signing" },
  signaturePostcode: { nl: "Postcode", en: "Postcode" },
  signatureTime: { nl: "Tijd", en: "Time" },
  signatureNoAddress: { nl: "Nog geen adres opgeslagen", en: "No address saved" },
  signatureAddAddress: { nl: "Adres aanvullen", en: "Add address" },
  signatureEditAddress: { nl: "Adres wijzigen", en: "Change address" },
  signatureSaveAddress: { nl: "Adres opslaan", en: "Save address" },
  signatureAddressSaved: { nl: "Adres bij handtekening opgeslagen.", en: "Signature address saved." },
  routeEvery5: { nl: "Route op de kaart: om de 5 minuten één stip, met datum en tijdstip erbij. Zo is na afloop precies zichtbaar waar de chauffeur wanneer was.", en: "Route on the map: one dot every 5 minutes, with date and time. So afterwards it is exactly visible where the driver was and when." },
  routeDot: { nl: "routestip", en: "route dot" },
  openTripNotice: { nl: "Er staat een rit voor je open", en: "There is an open trip for you" },
  openTripDesc: { nl: "Vul eerst alle gegevens in en bevestig het kenteken. Daarna start je de rit en ga je naar het ritdetail, net als bij rit starten.", en: "Fill in all details first and confirm the licence plate. Then start the trip and go to the trip detail, just like starting a trip." },
  prepareStart: { nl: "Rit voorbereiden & starten", en: "Prepare & start trip" },
  startTrip: { nl: "Rit starten", en: "Start trip" },
  startTripTitle: { nl: "Rit starten — eerst alles invullen", en: "Start trip — fill in everything first" },
  startTripHint: { nl: "Opdrachtgever, contactpersoon en telefoonnummer zijn verplicht. Met starten bevestig je het kenteken. Locatie delen gaat dan meteen aan.", en: "Client, contact person and phone number are required. Starting confirms the licence plate. Location sharing turns on straight away." },
  addPlateBtn: { nl: "Kenteken toevoegen", en: "Add licence plate" },
  addPlateDriverH: { nl: "Zelf een kenteken toevoegen", en: "Add a licence plate yourself" },
  addPlateDriverDesc: { nl: "Een kenteken dat jij toevoegt, komt in de gedeelde lijst en is daarna ook voor andere chauffeurs zichtbaar.", en: "A plate you add goes into the shared list and is then also visible to other drivers." },
  availablePlates: { nl: "Beschikbare kentekens", en: "Available licence plates" },
  tripStarted: { nl: "Rit gestart — locatie delen staat aan.", en: "Trip started — location sharing is on." },
  notStarted: { nl: "Nog niet gestart", en: "Not started yet" },
  precisionH: { nl: "Waarom is de locatie niet precies?", en: "Why is the location not exact?" },
  precisionText: { nl: "De locatie komt uit de GPS van de telefoon van de chauffeur. Binnen, tussen gebouwen of bij weinig satellieten kan die 50 tot honderden meters afwijken. De app stuurt nu alleen posities door die preciezer zijn dan 100 meter; een onnauwkeurige positie wordt overgeslagen tot de GPS beter is. Bij elke locatie zie je de nauwkeurigheid, bijvoorbeeld ± 18 m.", en: "The location comes from the driver’s phone GPS. Indoors, between buildings or with few satellites it can be off by 50 to hundreds of metres. The app now only forwards positions more accurate than 100 metres; an inaccurate position is skipped until GPS improves. Every location shows its accuracy, e.g. ± 18 m." },
  accuracyLabel: { nl: "Nauwkeurigheid", en: "Accuracy" },
  accuracyWaiting: { nl: "GPS nog onnauwkeurig — positie wordt overgeslagen tot de GPS beter is.", en: "GPS still inaccurate — position is skipped until GPS improves." },
  allDrivers: { nl: "Alle chauffeurs", en: "All drivers", de: "Alle Fahrer", pl: "Wszyscy kierowcy", ro: "Toți șoferii", bg: "Всички шофьори", fr: "Tous les chauffeurs", es: "Todos los conductores", tr: "Tüm sürücüler", uk: "Усі водії", it: "Tutti gli autisti", ar: "جميع السائقين" },
};

const euro = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" });
const fmtMoney = (cents: number) => euro.format(cents / 100);
function parseDate(value: string) { const [y, m, d] = value.split("-").map(Number); return new Date(y, m - 1, d); }
function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const r = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * r * Math.asin(Math.sqrt(a));
}
function formatDuration(ms: number) {
  if (!Number.isFinite(ms) || ms < 0) return "0 min";
  const totalMin = Math.round(ms / 60000);
  if (totalMin < 60) return `${totalMin} min`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m === 0 ? `${h} u` : `${h} u ${m} min`;
}
function errMessage(e: unknown) { if (e instanceof SdkRequestError) return e.message; return "Er ging iets mis. Probeer het opnieuw."; }
const normPlate = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const normName = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
type Session = { role: "werkgever" | "chauffeur"; name: string; phone: string };
type InvoiceStatus = "open" | "verstuurd" | "betaald";

function NameAutocomplete({ value, onChange, names, placeholder, ariaLabel, hint, emptyText, onSubmit }: { value: string; onChange: (v: string) => void; names: string[]; placeholder: string; ariaLabel: string; hint: string; emptyText: string; onSubmit?: () => void }) {
  // Suggestions render in the normal page flow, never as an absolutely
  // positioned overlay: an overlay was clipped / painted behind the next
  // card on some phones, so typing showed nothing and taps landed on the
  // card underneath. In-flow suggestions always stay visible, push the
  // content below them down instead of sliding over the trips, and every
  // option stays a plain button with onClick.
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const sorted = useMemo(() => [...new Set(names)].sort((a, b) => a.localeCompare(b, "nl-NL")), [names]);
  const q = value.trim().toLowerCase();
  const filtered = q ? sorted.filter((n) => n.toLowerCase().includes(q)) : sorted;
  const hasMatch = filtered.length > 0;
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("touchstart", onDown); };
  }, [open]);
  return (
    <div ref={wrapRef} className="relative">
      <div className="relative">
        <input
          className="field pr-10"
          value={value}
          onChange={(e) => { onChange(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && onSubmit) onSubmit();
            if (e.key === "Escape") setOpen(false);
            if (e.key === "ArrowDown" && filtered[0]) { onChange(filtered[0]); }
          }}
          placeholder={placeholder}
          autoComplete="off"
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-haspopup="listbox"
          role="combobox"
        />
        <button
          type="button"
          aria-label={ariaLabel}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="absolute inset-y-0 right-0 flex min-h-[44px] w-11 items-center justify-center rounded-r-[10px] text-[var(--muted)]"
        >
          <ChevronDown size={18} className={open ? "rotate-180" : ""} />
        </button>
      </div>
      {open && (
        <ul role="listbox" aria-label={ariaLabel} className="mt-1 max-h-64 overflow-y-auto rounded-xl border border-[var(--line)] bg-white shadow-xl">
          {filtered.length === 0 ? (
            <li className="px-3 py-3 text-sm text-[var(--muted)]">{emptyText}</li>
          ) : filtered.map((n) => (
            <li key={n}>
              <button
                type="button"
                role="option"
                aria-selected={n === value}
                onClick={() => { onChange(n); setOpen(false); }}
                className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3 py-3 text-left text-[15px] font-semibold hover:bg-[#f7f4ec]"
              >
                <span className="[overflow-wrap:anywhere]">{n}</span>
                {n === value && <Check size={16} />}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-xs text-[var(--muted)]">{hasMatch ? hint : emptyText}</p>
    </div>
  );
}

function Dropdown({ value, options, onChange, ariaLabel, buttonClassName }: { value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; ariaLabel: string; buttonClassName?: string }) {
  // Same fix as NameAutocomplete: the option list renders in the normal
  // page flow, not as an absolute overlay. Only the header language menu
  // opened before, because every other dropdown sits inside a card /
  // filter block where the absolute list was clipped or painted behind
  // the next card. In-flow options always stay visible, push content down
  // instead of sliding over the trips, and every option is a plain button
  // with onClick and a 44px touch target.
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const current = options.find((o) => o.value === value) ?? options[0];
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("touchstart", onDown); };
  }, [open]);
  return (
    <div ref={wrapRef} className="relative w-full">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((v) => !v)}
        className={`${buttonClassName ?? "field w-full"} flex min-h-[44px] items-center justify-between gap-2 text-left`}
      >
        <span className="min-w-0 truncate">{current?.label ?? value}</span>
        <ChevronDown size={18} className={`shrink-0 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul role="listbox" aria-label={ariaLabel} className="mt-1 max-h-72 overflow-y-auto rounded-xl border border-[var(--line)] bg-white shadow-xl">
          {options.map((o) => (
            <li key={o.value}>
              <button
                type="button"
                role="option"
                aria-selected={o.value === value}
                onClick={() => { onChange(o.value); setOpen(false); }}
                className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3 py-3 text-left text-[15px] font-semibold text-black hover:bg-[#f7f4ec]"
              >
                <span className="[overflow-wrap:anywhere]">{o.label}</span>
                {o.value === value && <Check size={16} />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function detectLang(): Lang {
  try {
    const codes = (typeof navigator !== "undefined" ? [...(navigator.languages ?? []), navigator.language] : []) as string[];
    const supported: Lang[] = ["nl", "en", "de", "pl", "ro", "bg", "fr", "es", "tr", "uk", "it", "ar"];
    for (const raw of codes) {
      const code = String(raw || "").toLowerCase().slice(0, 2) as Lang;
      if ((supported as string[]).includes(code)) return code;
    }
  } catch { /* keep default */ }
  return "nl";
}


function sampleEveryFiveMinutes(points: RoutePoint[]): RoutePoint[] {
  const seen = new Set<number>();
  const sampled: RoutePoint[] = [];
  for (const p of points) {
    const bucket = Math.floor(new Date(p.recordedAt).getTime() / (5 * 60 * 1000));
    if (seen.has(bucket)) continue;
    seen.add(bucket);
    sampled.push(p);
  }
  const last = points[points.length - 1];
  if (last && sampled[sampled.length - 1]?.id !== last.id) sampled.push(last);
  return sampled;
}

function applyPinLabels(container: HTMLElement, labels: string[]) {
  // The bundled map helper numbers every pin (1, 2, 3 …). The employer
  // asked for names on the map, not numbers, so each pin must show its
  // meaningful label (driver name / time). The helper creates the pins
  // in `places` order, so index i belongs to labels[i]. The helper can
  // re-create / re-number its pins after mount (pan, zoom or a new
  // position), so this is called repeatedly by an interval in the map
  // effects below — a one-off replacement is not enough, which is why
  // numbered pins kept coming back in the screenshot.
  // Why the previous fix still showed numbers: it cleared the pin's
  // own text and relied on CSS `.pin::after` reading `data-pin-label`.
  // That pseudo-element did not render on the helper's pins in the
  // live app, so the helper's number stayed visible. Now the name is
  // written directly as the pin's own text (textContent = label) with
  // inline pill styling, so no pseudo-element is needed to see it.
  // The interval keeps overwriting any number the helper writes back.
  const candidates: HTMLElement[] = [];
  const pushUnique = (el: HTMLElement) => { if (!candidates.includes(el)) candidates.push(el); };
  Array.from(container.querySelectorAll(".pin")).forEach((n) => pushUnique(n as HTMLElement));
  // A MapLibre marker wraps the pin: prefer the inner pin, fall back
  // to the marker itself when there is no inner pin element.
  Array.from(container.querySelectorAll(".maplibregl-marker")).forEach((n) => {
    const marker = n as HTMLElement;
    const inner = marker.querySelector(".pin") as HTMLElement | null;
    pushUnique(inner ?? marker);
  });
  if (candidates.length === 0) {
    // Last resort: any leaf element inside the map whose whole text
    // is a small number is almost certainly a helper pin.
    Array.from(container.querySelectorAll("*")).forEach((node) => {
      const el = node as HTMLElement;
      const text = (el.textContent ?? "").trim();
      if (/^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= labels.length && el.children.length === 0) pushUnique(el);
    });
  }
  candidates.forEach((el, i) => {
    const label = labels[i];
    if (!label) return;
    el.classList.add("pin--name");
    el.setAttribute("title", label);
    el.setAttribute("aria-label", label);
    if (el.getAttribute("data-pin-label") !== label) el.setAttribute("data-pin-label", label);
    // Direct text, not a pseudo-element: this is what is actually visible.
    if ((el.textContent ?? "") !== label) el.textContent = label;
    // Inline pill styling, so the name pill does not depend on the
    // helper's stylesheet winning over ours.
    el.style.setProperty("font-size", "13px");
    el.style.setProperty("line-height", "1");
    el.style.setProperty("font-weight", "900");
    el.style.setProperty("color", "#fff");
    el.style.setProperty("background", "var(--accent)");
    el.style.setProperty("border", "2px solid #fff");
    el.style.setProperty("border-radius", "999px");
    el.style.setProperty("box-shadow", "0 2px 8px rgba(0,0,0,.35)");
    el.style.setProperty("padding", "0 10px");
    el.style.setProperty("height", "30px");
    el.style.setProperty("min-width", "0");
    el.style.setProperty("width", "auto");
    el.style.setProperty("max-width", "210px");
    el.style.setProperty("white-space", "nowrap");
    el.style.setProperty("overflow", "hidden");
    el.style.setProperty("text-overflow", "ellipsis");
    el.style.setProperty("display", "flex");
    el.style.setProperty("align-items", "center");
    el.style.setProperty("justify-content", "center");
  });
}

function LiveLocationsMap({ t, fmtDateTime, timeAgo, locations, onSelectTrip, onNewTrip }: { t: (key: string) => string; fmtDateTime: (value: string) => string; timeAgo: (value: string | null) => string; locations: { overview: DriverOverview; trip: Trip | null }[]; onSelectTrip: (tripId: number) => void; onNewTrip: (driverName: string) => void }) {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<(HTMLLIElement | null)[]>([]);
  const [mapUnavailable, setMapUnavailable] = useState(false);
  // The list holds EVERY registered driver, each person exactly once:
  // entries are deduped by normalised name, so the same person (for
  // example Robbin Prins) can never appear twice, even if the name
  // arrives with different capitalisation or spacing. Every driver
  // with a real, shared position gets a pin — never a fixed placeholder,
  // never a city-level guess. Drivers without a position stay in the
  // list with no pin and no Directions link. Accuracy never
  // filters anyone out: an inaccurate position still gets a pin.
  // The map shows ALL located drivers at once, not one chosen driver.
  // The list shows driver NAMES, never a number badge: a number on a
  // row told the employer nothing about who was on the map.
  const deduped = useMemo(() => {
    const byName = new Map<string, { overview: DriverOverview; trip: Trip | null }>();
    for (const entry of locations) {
      const key = entry.overview.driverName.trim().toLowerCase().replace(/\s+/g, " ");
      if (!key) continue;
      const existing = byName.get(key);
      // Prefer the entry that actually has a location: if the first row
      // for a name had no position and a later one did, the driver
      // wrongly looked unlocated and lost his pin.
      if (!existing || (existing.overview.latitude === null && entry.overview.latitude !== null)) byName.set(key, entry);
    }
    return [...byName.values()].sort((a, b) => a.overview.driverName.localeCompare(b.overview.driverName, "nl-NL"));
  }, [locations]);
  const located = useMemo(() => deduped.filter(({ overview }) => overview.latitude !== null && overview.longitude !== null), [deduped]);
  // Internal index into `places` only, so the map helper can link a pin
  // to its row. It is never rendered as a number badge.
  const locatedIndexByName = useMemo(() => {
    const map = new Map<string, number>();
    located.forEach(({ overview }, i) => map.set(overview.driverName.trim().toLowerCase().replace(/\s+/g, " "), i));
    return map;
  }, [located]);
  const places = useMemo(() => located.map(({ overview }) => ({ label: overview.driverName, lat: overview.latitude as number, lng: overview.longitude as number })), [located]);
  const placesKey = JSON.stringify(places);
  // Reset the row refs on every render: the old code kept stale entries
  // when the list shrank, so rows.length never matched places.length and
  // the map silently never remounted — that is how a driver such as Klaas
  // could suddenly disappear from the map while his row stayed in the list.
  rowRefs.current = Array(places.length).fill(null);
  useEffect(() => {
    if (!mapRef.current || places.length === 0) return;
    const rows = rowRefs.current.filter((r): r is HTMLLIElement => r !== null);
    if (rows.length !== places.length) return;
    const map = mountPlaceListMap(mapRef.current, { places, rows }, () => setMapUnavailable(true));
    // Show the driver NAME on each pin, never the helper's 1 / 2 / 3.
    // The helper can (re)create pin nodes after mount, so re-apply on
    // every DOM change inside the map container and shortly after mount.
    const container = mapRef.current;
    const labels = places.map((p) => p.label);
    applyPinLabels(container, labels);
    const observer = new MutationObserver(() => applyPinLabels(container, labels));
    observer.observe(container, { childList: true, subtree: true, characterData: true });
    const retry1 = window.setTimeout(() => applyPinLabels(container, labels), 150);
    const retry2 = window.setTimeout(() => applyPinLabels(container, labels), 600);
    // Keep re-applying while the map is mounted: the helper re-numbers
    // pins on pan/zoom/refresh, and without this the 1 / 2 / 3 came back.
    const relabel = window.setInterval(() => applyPinLabels(container, labels), 300);
    return () => { observer.disconnect(); window.clearTimeout(retry1); window.clearTimeout(retry2); window.clearInterval(relabel); map?.destroy(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placesKey]);
  return (
    <div className="mt-4">
      <p className="text-sm text-[var(--muted)]">{t("singleDriverNote")}</p>
      <p className="mt-1 text-sm font-bold">{located.length} {t("locationsOnMap")} · {deduped.length - located.length} {t("locationsWithout")}</p>
      {places.length > 0 && !mapUnavailable && (
        <div className="live-map-wrap mt-2">
          <div ref={mapRef} className="live-map" />
        </div>
      )}
      {places.length > 0 && mapUnavailable && <p className="mt-2 text-sm text-[var(--muted)]">{t("mapUnavailable")}</p>}
      {places.length === 0 && <p className="mt-2 text-sm text-[var(--muted)]">{t("locationsNone")}</p>}
      <ul className="mt-3 space-y-2">
        {deduped.length === 0 && <li className="text-sm text-[var(--muted)]">{t("locationsNone")}</li>}
        {deduped.map(({ overview, trip }) => {
          const nameKey = overview.driverName.trim().toLowerCase().replace(/\s+/g, " ");
          const locatedIndex = locatedIndexByName.get(nameKey);
          const isLocated = locatedIndex !== undefined && overview.latitude !== null && overview.longitude !== null;
          const isApproximate = isLocated && (overview.accuracyMeters === null || overview.accuracyMeters > 100);
          const ageMs = overview.updatedAt ? Date.now() - new Date(overview.updatedAt).getTime() : NaN;
          const isLive = Number.isFinite(ageMs) && ageMs >= 0 && ageMs < 120000;
          return (
            <li key={nameKey} ref={isLocated && locatedIndex !== undefined ? (el) => { rowRefs.current[locatedIndex] = el; } : undefined} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#f7f4ec] px-3 py-2">
              <div className="min-w-0">
                <p className="font-bold">{!isLocated && <span className="mr-2 inline-flex items-center rounded-full bg-[#ece9e0] px-2 py-0.5 text-xs font-extrabold text-[var(--muted)]">{t("locationsNotOnMap")}</span>}<span className="[overflow-wrap:anywhere]">{overview.driverName}</span></p>
                {isLocated ? (
                  <>
                    <p className="mono mt-1 text-sm font-semibold">{(overview.latitude as number).toFixed(5)}, {(overview.longitude as number).toFixed(5)}{overview.accuracyMeters !== null ? ` · ${t("accuracyLabel")}: ± ${Math.round(overview.accuracyMeters)} m` : ""}</p>
                    {isApproximate && <p className="mt-1 text-sm font-bold text-amber-900">{t("approximateLoc")}</p>}
                  </>
                ) : (
                  <p className="mt-1 text-sm font-bold text-amber-900">{t("locationsSharingOff")} · {t("locationsNoLoc")}</p>
                )}
                <p className="text-sm text-[var(--muted)]">{trip ? <>{t("locationsTrip")} {trip.tripNumber} · <span className="mono uppercase">{trip.plate || t("noPlate")}</span>{trip.client ? ` · ${trip.client}` : ""}</> : t("locNoTripYet")}</p>
                {overview.updatedAt ? <p className="mt-1 text-sm font-bold"><span className={isLive ? "text-emerald-900" : "text-amber-900"}>{isLive ? t("locationsLive") : `${t("locLastSeen")}: ${timeAgo(overview.updatedAt)}`}</span><span className="font-normal text-[var(--muted)]"> · {fmtDateTime(overview.updatedAt)}</span></p> : null}
                {isLocated && <a className="mt-1 inline-block text-sm font-bold underline" href={mapsDirectionsUrl({ label: overview.driverName, lat: overview.latitude as number, lng: overview.longitude as number })} target="_blank" rel="noopener">Directions</a>}
              </div>
              {trip ? <button className="btn btn-ghost shrink-0" onClick={() => onSelectTrip(trip.id)}>{t("locationsTrip")} {trip.tripNumber}</button> : <button className="btn btn-primary shrink-0" onClick={() => onNewTrip(overview.driverName)}><Plus size={16} /> {t("newTripFor")} {overview.driverName}</button>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function RouteMap({ t, fmtDateTime, points }: { t: (key: string) => string; fmtDateTime: (value: string) => string; points: RoutePoint[] }) {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<(HTMLLIElement | null)[]>([]);
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const sampled = useMemo(() => sampleEveryFiveMinutes(points), [points]);
  // fmtDateTime is recreated on every render, so it is deliberately not a
  // dependency here: including it would remount the map on every render.
  const places = useMemo(() => sampled.map((p) => ({ label: fmtDateTime(p.recordedAt), lat: p.latitude, lng: p.longitude })), [sampled]);
  const placesKey = JSON.stringify(places);
  // Same stale-refs fix as the live map: reset on every render so a
  // shorter route still remounts the map instead of silently showing nothing.
  rowRefs.current = Array(places.length).fill(null);
  useEffect(() => {
    if (!mapRef.current || places.length === 0) return;
    const rows = rowRefs.current.filter((r): r is HTMLLIElement => r !== null);
    if (rows.length !== places.length) return;
    const map = mountPlaceListMap(mapRef.current, { places, rows }, () => setMapUnavailable(true));
    // Route pins show the time of the dot (HH:MM), not a 1 / 2 / 3 number:
    // the list already shows the full date + time for the same dot.
    const container = mapRef.current;
    const labels = sampled.map((p) => p.recordedAt.slice(11, 16));
    applyPinLabels(container, labels);
    const observer = new MutationObserver(() => applyPinLabels(container, labels));
    observer.observe(container, { childList: true, subtree: true, characterData: true });
    const retry1 = window.setTimeout(() => applyPinLabels(container, labels), 150);
    const retry2 = window.setTimeout(() => applyPinLabels(container, labels), 600);
    const relabel = window.setInterval(() => applyPinLabels(container, labels), 300);
    return () => { observer.disconnect(); window.clearTimeout(retry1); window.clearTimeout(retry2); window.clearInterval(relabel); map?.destroy(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placesKey]);
  if (sampled.length === 0) return null;
  return (
    <div className="mt-3">
      {!mapUnavailable && (
        <div className="live-map-wrap">
          <div ref={mapRef} className="live-map" />
        </div>
      )}
      {mapUnavailable && <p className="mt-2 text-sm text-[var(--muted)]">{t("mapUnavailable")}</p>}
      <ol className="mt-3 max-h-64 space-y-1 overflow-y-auto">
        {sampled.map((p, i) => (
          <li key={p.id} ref={(el) => { rowRefs.current[i] = el; }} className="flex flex-wrap justify-between gap-2 rounded-lg bg-white px-3 py-1.5 text-sm">
            <span>{fmtDateTime(p.recordedAt)}<span className="mono block text-[var(--muted)]">{p.latitude.toFixed(5)}, {p.longitude.toFixed(5)}</span></span>
            <span className="mono font-semibold">{p.speedKmh === null ? t("noSpeed") : `${p.speedKmh} km/u`}{p.accuracyMeters !== null ? ` · ± ${Math.round(p.accuracyMeters)} m` : ""}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function SignaturePad({ canvasRef, hasStrokeRef, onStroke, clearLabel, drawLabel, disabled }: { canvasRef: { current: HTMLCanvasElement | null }; hasStrokeRef: { current: boolean }; onStroke: () => void; clearLabel: string; drawLabel: string; disabled?: boolean }) {
  const drawingRef = useRef(false);
  const lastRef = useRef<{ x: number; y: number } | null>(null);
  const clear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    hasStrokeRef.current = false;
    onStroke();
  };
  const pos = (e: { clientX: number; clientY: number }) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return { x: (e.clientX - rect.left) * (canvas.width / rect.width), y: (e.clientY - rect.top) * (canvas.height / rect.height) };
  };
  return (
    <div>
      <p className="label">{drawLabel}</p>
      <canvas
        ref={canvasRef}
        width={600}
        height={220}
        aria-label={drawLabel}
        className="h-[140px] w-full touch-none rounded-xl border border-[var(--line)] bg-white"
        onPointerDown={(e) => { if (disabled) return; e.currentTarget.setPointerCapture(e.pointerId); drawingRef.current = true; lastRef.current = pos(e); }}
        onPointerMove={(e) => {
          if (!drawingRef.current) return;
          const canvas = canvasRef.current;
          const ctx = canvas?.getContext("2d");
          const p = pos(e);
          if (!canvas || !ctx || !lastRef.current) return;
          ctx.strokeStyle = "#171713";
          ctx.lineWidth = 4;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          ctx.moveTo(lastRef.current.x, lastRef.current.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          lastRef.current = p;
          hasStrokeRef.current = true;
          onStroke();
        }}
        onPointerUp={() => { drawingRef.current = false; lastRef.current = null; }}
        onPointerCancel={() => { drawingRef.current = false; lastRef.current = null; }}
      />
      <button type="button" className="btn btn-ghost mt-2" onClick={clear} disabled={disabled}>{clearLabel}</button>
    </div>
  );
}

function SignatureImage({ id, authorName, alt }: { id: number; authorName: string; alt: string }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    client.getTripFileUrl({ kind: "signature", id, authorName }).then((r) => { if (!cancelled) setUrl(r.url); }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [id, authorName]);
  if (failed) return <p className="text-sm text-[var(--muted)]">{alt}</p>;
  if (!url) return <p className="text-sm text-[var(--muted)]">…</p>;
  return <img src={url} alt={alt} className="h-20 w-auto max-w-full rounded-lg border border-[var(--line)] bg-white object-contain" />;
}

function SignatureAddress({ sig, isEmployer, t, onSaved }: { sig: import("./api").CustomerSignature; isEmployer: boolean; t: (key: string) => string; onSaved: (updated: import("./api").CustomerSignature) => void }) {
  const [editing, setEditing] = useState(false);
  const [street, setStreet] = useState(sig.street);
  const [houseNumber, setHouseNumber] = useState(sig.houseNumber);
  const [postcode, setPostcode] = useState(sig.postcode);
  const [placeName, setPlaceName] = useState(sig.placeName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const hasAddress = Boolean(sig.street || sig.houseNumber || sig.postcode || sig.placeName);
  const openEdit = () => { setStreet(sig.street); setHouseNumber(sig.houseNumber); setPostcode(sig.postcode); setPlaceName(sig.placeName); setError(""); setEditing(true); };
  const save = async () => {
    setBusy(true); setError("");
    try {
      const updated = await client.updateSignatureAddress({ signatureId: sig.id, street: street.trim(), houseNumber: houseNumber.trim(), postcode: postcode.trim(), placeName: placeName.trim() });
      onSaved(updated);
      setEditing(false);
    } catch (e) { setError(errMessage(e)); } finally { setBusy(false); }
  };
  if (editing) {
    return (
      <div className="mt-1 space-y-2 rounded-xl border border-[var(--line)] bg-[#f7f4ec] p-3">
        <label><span className="label">{t("signatureStreet")}</span><input className="field" value={street} onChange={(e) => setStreet(e.target.value)} /></label>
        <label><span className="label">{t("signatureHouse")}</span><input className="field" value={houseNumber} onChange={(e) => setHouseNumber(e.target.value)} /></label>
        <label><span className="label">{t("signaturePostcode")}</span><input className="field" value={postcode} onChange={(e) => setPostcode(e.target.value)} /></label>
        <label><span className="label">{t("signaturePlace")}</span><input className="field" value={placeName} onChange={(e) => setPlaceName(e.target.value)} /></label>
        {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
        <div className="flex flex-wrap gap-2"><button className="btn btn-primary" onClick={save} disabled={busy}>{t("signatureSaveAddress")}</button><button className="btn btn-ghost" onClick={() => setEditing(false)} disabled={busy}>{t("cancel")}</button></div>
      </div>
    );
  }
  if (!hasAddress) {
    if (!isEmployer) return null;
    return (<div className="mt-1"><p className="text-sm text-[var(--muted)]">{t("signatureNoAddress")}</p><button className="btn btn-ghost mt-2" onClick={openEdit}>{t("signatureAddAddress")}</button></div>);
  }
  return (
    <>
      <dl className="mt-1 space-y-0.5 text-sm">
        {sig.street && <div className="flex flex-wrap gap-x-2"><dt className="w-24 shrink-0 text-[var(--muted)]">{t("signatureStreet")}:</dt><dd className="font-bold [overflow-wrap:anywhere]">{sig.street}</dd></div>}
        {sig.houseNumber && <div className="flex flex-wrap gap-x-2"><dt className="w-24 shrink-0 text-[var(--muted)]">{t("signatureHouse")}:</dt><dd className="font-bold [overflow-wrap:anywhere]">{sig.houseNumber}</dd></div>}
        {sig.postcode && <div className="flex flex-wrap gap-x-2"><dt className="w-24 shrink-0 text-[var(--muted)]">{t("signaturePostcode")}:</dt><dd className="font-bold [overflow-wrap:anywhere]">{sig.postcode}</dd></div>}
        {sig.placeName && <div className="flex flex-wrap gap-x-2"><dt className="w-24 shrink-0 text-[var(--muted)]">{t("signaturePlace")}:</dt><dd className="font-bold [overflow-wrap:anywhere]">{sig.placeName}</dd></div>}
      </dl>
      {isEmployer && <button className="btn btn-ghost mt-1" onClick={openEdit}>{t("signatureEditAddress")}</button>}
    </>
  );
}

export default function App() {
  const [lang, setLang] = useState<Lang>(() => detectLang());
  const t = (key: string) => D[key]?.[lang] ?? D[key]?.en ?? D[key]?.nl ?? key;
  const locale = LOCALE[lang];
  const fmtDate = (value: string) => value ? new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(parseDate(value)) : "";
  const fmtDateTime = (value: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
  const fmtTime = (value: string) => new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(value));
  const timeAgo = (value: string | null) => {
    if (!value) return "";
    const diffMs = Date.now() - new Date(value).getTime();
    if (!Number.isFinite(diffMs) || diffMs < 0) return t("locationsJustNow");
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return t("locationsJustNow");
    if (mins < 60) return `${mins} ${t("locationsMinAgo")}`;
    const hours = Math.floor(mins / 60);
    return `${hours} ${t("locationsHourAgo")}`;
  };
  const invoiceLabel: Record<InvoiceStatus, string> = { open: t("statusOpen"), verstuurd: t("statusSent"), betaald: t("statusPaid") };
  const [session, setSession] = useState<Session | null>(null);
  const [restoringSession, setRestoringSession] = useState(true);
  const [loginName, setLoginName] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [employerDeniedShown, setEmployerDeniedShown] = useState(false);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [hints, setHints] = useState<{ drivers: { name: string; phone: string; plate: string }[]; plates: string[]; clients: string[] }>({ drivers: [], plates: [], clients: [] });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [qDriver, setQDriver] = useState("");
  const [qClient, setQClient] = useState("");
  const [qDate, setQDate] = useState("");
  const [qPlate, setQPlate] = useState("");
  const [qStatus, setQStatus] = useState("alle");
  const [qTripStatus, setQTripStatus] = useState("alle");
  const [sortBy, setSortBy] = useState("datum");
  const [showNew, setShowNew] = useState(false);
  const [showFilters, setShowFilters] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [formError, setFormError] = useState("");
  const [newDriver, setNewDriver] = useState("");
  const [newPlate, setNewPlate] = useState("");
  const [newClient, setNewClient] = useState("");
  const [newContactName, setNewContactName] = useState("");
  const [newContactPhone, setNewContactPhone] = useState("");
  const [newDate, setNewDate] = useState(new Date().toISOString().slice(0, 10));
  const [stopPlace, setStopPlace] = useState("");
  const [stopNote, setStopNote] = useState("");
  const [fineDesc, setFineDesc] = useState("");
  const [fineAmount, setFineAmount] = useState("");
  const [fineDate, setFineDate] = useState("");
  const [invAmount, setInvAmount] = useState("");
  const [invRef, setInvRef] = useState("");
  const [invStatus, setInvStatus] = useState<InvoiceStatus>("open");
  const [commentText, setCommentText] = useState("");
  const [sigCustomer, setSigCustomer] = useState("");
  const [sigNote, setSigNote] = useState("");
  const [sigPlace, setSigPlace] = useState("");
  const [sigStreet, setSigStreet] = useState("");
  const [sigHouse, setSigHouse] = useState("");
  const [sigSaving, setSigSaving] = useState(false);
  const [sigHasStroke, setSigHasStroke] = useState(false);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [gpsSkipped, setGpsSkipped] = useState(false);
  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sigStrokeRef = useRef(false);
  const [editTripNumber, setEditTripNumber] = useState("");
  const [editDriver, setEditDriver] = useState("");
  const [editPlate, setEditPlate] = useState("");
  const [editClient, setEditClient] = useState("");
  const [editContactName, setEditContactName] = useState("");
  const [editContactPhone, setEditContactPhone] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [isSharingLocation, setIsSharingLocation] = useState(false);
  const [sharingError, setSharingError] = useState("");
  const [manageName, setManageName] = useState("");
  const [managePhone, setManagePhone] = useState("");
  const [manageDriverPlate, setManageDriverPlate] = useState("");
  const [editingDriver, setEditingDriver] = useState<string | null>(null);
  const [renameName, setRenameName] = useState("");
  const [renamePhone, setRenamePhone] = useState("");
  const [renamePlate, setRenamePlate] = useState("");
  const [confirmPlateInput, setConfirmPlateInput] = useState("");
  const [showStartTrip, setShowStartTrip] = useState<number | null>(null);
  const [startPlate, setStartPlate] = useState("");
  const [startClient, setStartClient] = useState("");
  const [startContactName, setStartContactName] = useState("");
  const [startContactPhone, setStartContactPhone] = useState("");
  const [startError, setStartError] = useState("");
  const [driverPlateInput, setDriverPlateInput] = useState("");
  const [employerPerson, setEmployerPerson] = useState("");
  const [fineTripId, setFineTripId] = useState<number | null>(null);
  const [personFineDesc, setPersonFineDesc] = useState("");
  const [personFineAmount, setPersonFineAmount] = useState("");
  const [personFineDate, setPersonFineDate] = useState("");
  const [routePoints, setRoutePoints] = useState<RoutePoint[]>([]);
  const [routeLoading, setRouteLoading] = useState(false);
  const [confirmDeleteDriver, setConfirmDeleteDriver] = useState<string | null>(null);
  const [managePlate, setManagePlate] = useState("");
  const [manageClient, setManageClient] = useState("");
  const [confirmDeleteClient, setConfirmDeleteClient] = useState<string | null>(null);
  const [showManage, setShowManage] = useState(false);
  const [showCompletedOverview, setShowCompletedOverview] = useState(false);
  const [liveRefresh, setLiveRefresh] = useState(true);
  const [lastRefreshAt, setLastRefreshAt] = useState<Date | null>(null);
  const [newActivityIds, setNewActivityIds] = useState<string[]>([]);
  const seenActivityRef = useRef<Set<string> | null>(null);
  const [driverLocations, setDriverLocations] = useState<DriverOverview[]>([]);
  const watchIdRef = useRef<number | null>(null);
  const lastPosRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastSentRef = useRef(0);
  const sharingNameRef = useRef("");
  const sessionRef = useRef<Session | null>(null);
  const autoShareAttemptedRef = useRef(false);
  const isEmployer = session?.role === "werkgever";
  const isDriver = session?.role === "chauffeur";
  // GPS is pas “aan” als er ook echt een nauwkeurige fix binnen is: alleen
  // “delen staat aan” is niet genoeg, want dan kan de klant tekenen terwijl
  // er nog geen bruikbare positie is.
  const gpsReady = isSharingLocation && gpsAccuracy !== null && gpsAccuracy <= 100;
  const signatureGated = isDriver && !gpsReady;
  const euroToCents = (value: string) => { const n = Number(value.replace(",", ".")); if (!Number.isFinite(n) || n < 0) return null; return Math.round(n * 100); };

  const load = async (sess: Session | null = session) => {
    setLoading(true); setLoadError("");
    try {
      const driverName = sess?.role === "chauffeur" ? sess.name : undefined;
      const [data, h] = await Promise.all([client.listTrips({ driverName }), client.getDriverHints()]);
      setTrips(data); setHints(h);
      if (sess?.role === "werkgever") { try { setDriverLocations(await client.listDriverOverview()); } catch { /* trips blijven leidend */ } }
      if (data.length && selectedId === null) setSelectedId(data[0].id);
      if (data.length && !data.some((tt) => tt.id === selectedId)) setSelectedId(data[0].id);
      if (!data.length) setSelectedId(null);
    } catch (e) { setLoadError(errMessage(e)); } finally { setLoading(false); }
  };
  // De chauffeurssessie staat op de server, niet alleen in het geheugen:
  // na herladen (bijvoorbeeld rond het locatietoestemmingsvenster) komt de
  // chauffeur terug op zijn ritten in plaats van op het inlogscherm, en
  // locatie delen start daarna vanzelf weer.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let sess: Session | null = null;
      // Een eenmalige netwerkfout bij het herstel mag de chauffeur niet
      // terug naar het inlogscherm sturen: probeer het herstel nog een
      // keer voordat de pagina als uitgelogd wordt getoond.
      for (let attempt = 0; attempt < 2 && !sess; attempt++) {
        try {
          const role = await client.getRole();
          if (!cancelled && role.isOwner) {
            // Antwoord op “Heb je mij een wachtwoord zien invullen?”:
            // nee — er is nooit een wachtwoordveld geweest en er komt
            // ook geen wachtwoordcode. De werkgevertoegang wordt
            // gecontroleerd aan het eigen account waarmee deze app is
            // gemaakt (isOwner op de server). Een werknemer met een
            // ander account komt er dus niet in, ook zonder wachtwoord.
            // De werkgever wordt na een herlaadbeurt bewust NIET
            // automatisch ingelogd: hij staat weer op het aanmeldscherm
            // en moet elke keer zelf op “Als werkgever verder” tikken,
            // waarna de server die account-check opnieuw doet. Pas dan
            // wordt er werkgeverdata geladen — daarvóór laadt de pagina
            // geen enkele rit, factuur of kaart. Alleen een chauffeur
            // met een opgeslagen sessie wordt automatisch teruggezet.
          } else if (!cancelled && role.driverName) {
            sess = { role: "chauffeur", name: role.driverName, phone: "" };
            autoShareAttemptedRef.current = false;
            setSession(sess);
          }
          break;
        } catch {
          if (attempt === 0) await new Promise((r) => setTimeout(r, 800));
        }
      }
      // Zonder sessie (uitgelogd, of werkgever die nog niet op
      // “Als werkgever verder” heeft getikt) geen load(sess): load()
      // zou als maker (isOwner) alle ritten + facturen ophalen, ook
      // al toont de pagina nog het aanmeldscherm. Alleen de namen
      // voor de chauffeurs-login worden geladen.
      if (!cancelled) {
        if (sess) await load(sess);
        else {
          setLoading(true);
          try { setHints(await client.getDriverHints()); setTrips([]); setSelectedId(null); } catch { /* namenlijst mag herstel niet blokkeren */ } finally { setLoading(false); }
        }
      }
      if (!cancelled) setRestoringSession(false);
    })();
    return () => { cancelled = true; };
  }, []);
  // Werkgever ziet nieuwe locaties zonder zelf te verversen: het overzicht
  // haalt elke 15 seconden de laatste gedeelde locaties op.
  useEffect(() => {
    if (!session || session.role !== "werkgever" || !liveRefresh) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const [data, h, locs] = await Promise.all([client.listTrips({}), client.getDriverHints(), client.listDriverOverview()]);
        if (cancelled) return;
        setTrips(data);
        setHints(h);
        setDriverLocations(locs);
        setLastRefreshAt(new Date());
      } catch { /* de bestaande foutmelding in het overzicht blijft leidend */ }
    };
    tick();
    const id = window.setInterval(tick, 15000);
    return () => { cancelled = true; window.clearInterval(id); };
  }, [session, liveRefresh]);
  // Werkgever laadt de live locaties ook één keer, los van auto-refresh.
  useEffect(() => {
    if (!session || session.role !== "werkgever") return;
    let cancelled = false;
    client.listDriverOverview().then((locs) => { if (!cancelled) setDriverLocations(locs); }).catch(() => {});
    return () => { cancelled = true; };
  }, [session]);
  const visibleTrips = useMemo(() => { if (isDriver && session) { const me = normName(session.name); return trips.filter((tt) => normName(tt.driver) === me || normName(tt.assignedDriver) === me); } return trips; }, [trips, isDriver, session]);
  const filtered = useMemo(() => {
    const list = visibleTrips.filter((tt) => {
    if (isEmployer && qDriver && !tt.driver.toLowerCase().includes(qDriver.toLowerCase()) && !tt.assignedDriver.toLowerCase().includes(qDriver.toLowerCase())) return false;
    if (qClient && !(tt.client ?? "").toLowerCase().includes(qClient.toLowerCase())) return false;
    if (qDate && tt.tripDate !== qDate) return false;
    if (qPlate && !normPlate(tt.plate).includes(normPlate(qPlate))) return false;
    if (isEmployer && qStatus === "open" && tt.invoice?.status !== "open") return false;
    if (isEmployer && qStatus === "verstuurd" && tt.invoice?.status !== "verstuurd") return false;
    if (isEmployer && qStatus === "betaald" && tt.invoice?.status !== "betaald") return false;
    if (isEmployer && qStatus === "zonder" && tt.invoice) return false;
    if (qTripStatus === "open" && tt.completedAt) return false;
    if (qTripStatus === "afgehandeld" && !tt.completedAt) return false;
    if (qTripStatus === "te-factureren" && !(tt.completedAt && !tt.invoice)) return false;
    return true;
    });
    const sorted = [...list];
    if (sortBy === "datum-asc") sorted.sort((a, b) => a.tripDate.localeCompare(b.tripDate) || a.tripNumber - b.tripNumber);
    else if (sortBy === "client-asc") sorted.sort((a, b) => (a.client ?? "").localeCompare(b.client ?? "", locale) || b.tripDate.localeCompare(a.tripDate) || b.tripNumber - a.tripNumber);
    else if (sortBy === "client-desc") sorted.sort((a, b) => (b.client ?? "").localeCompare(a.client ?? "", locale) || b.tripDate.localeCompare(a.tripDate) || b.tripNumber - a.tripNumber);
    else if (sortBy === "driver") sorted.sort((a, b) => a.driver.localeCompare(b.driver, locale) || b.tripDate.localeCompare(a.tripDate) || b.tripNumber - a.tripNumber);
    else sorted.sort((a, b) => b.tripDate.localeCompare(a.tripDate) || b.tripNumber - a.tripNumber);
    return sorted;
  }, [visibleTrips, qDriver, qClient, qDate, qPlate, qStatus, qTripStatus, isEmployer, sortBy, locale]);
  const selected = trips.find((tt) => tt.id === selectedId) ?? null;
  const selectedVisible = selected && (!isDriver || !session || normName(selected.driver) === normName(session.name) || normName(selected.assignedDriver) === normName(session.name)) ? selected : null;
  const openTotal = useMemo(() => filtered.reduce((s, tt) => s + (tt.invoice?.status === "open" ? tt.invoice.amountCents : 0), 0), [filtered]);
  const fineTotal = useMemo(() => (selectedVisible ? selectedVisible.fines.reduce((s, f) => s + f.amountCents, 0) : 0), [selectedVisible]);
  const nextTripNumber = useMemo(() => (trips.length ? Math.max(...trips.map((tt) => tt.tripNumber)) + 1 : 940), [trips]);
  const openToDo = useMemo(() => visibleTrips.filter((tt) => !tt.completedAt).length, [visibleTrips]);
  const openTripForDriver = useMemo(() => { if (!isDriver) return null; const open = visibleTrips.filter((tt) => !tt.completedAt && !tt.startedAt).sort((a, b) => a.tripDate.localeCompare(b.tripDate) || a.tripNumber - b.tripNumber); return open[0] ?? null; }, [visibleTrips, isDriver]);
  const employerSummary = useMemo(() => { if (!isEmployer) return null; const completed = trips.filter((tt) => tt.completedAt); return { completed: completed.length, toInvoice: completed.filter((tt) => !tt.invoice).length, open: trips.filter((tt) => tt.invoice?.status === "open").length, sent: trips.filter((tt) => tt.invoice?.status === "verstuurd").length, paid: trips.filter((tt) => tt.invoice?.status === "betaald").length }; }, [trips, isEmployer]);
  const personTrips = useMemo(() => { if (!employerPerson) return []; const me = normName(employerPerson); return trips.filter((tt) => normName(tt.driver) === me || normName(tt.assignedDriver) === me).sort((a, b) => b.tripDate.localeCompare(a.tripDate) || b.tripNumber - a.tripNumber); }, [trips, employerPerson]);
  const personProfile = useMemo(() => hints.drivers.find((d) => normName(d.name) === normName(employerPerson)) ?? null, [hints, employerPerson]);
  const routeStats = useMemo(() => {
    if (routePoints.length === 0) return null;
    let totalKm = 0;
    const cumulative: number[] = [0];
    for (let i = 1; i < routePoints.length; i++) {
      totalKm += haversineKm(routePoints[i - 1].latitude, routePoints[i - 1].longitude, routePoints[i].latitude, routePoints[i].longitude);
      cumulative.push(totalKm);
    }
    const start = new Date(routePoints[0].recordedAt).getTime();
    const end = new Date(routePoints[routePoints.length - 1].recordedAt).getTime();
    const speeds = routePoints.map((p) => p.speedKmh).filter((s): s is number => typeof s === "number" && Number.isFinite(s));
    const max = speeds.length ? Math.max(...speeds) : 0;
    const avg = speeds.length ? speeds.reduce((a, b) => a + b, 0) / speeds.length : 0;
    return { totalKm, cumulative, durationMs: end - start, max, avg, start, end };
  }, [routePoints]);
  const activityItems = useMemo(() => {
    if (!isEmployer) return [];
    type ActivityItem = { key: string; kind: "signature" | "comment"; tripId: number; tripNumber: number; driver: string; at: string; title: string; subtitle: string; signatureId?: number };
    const items: ActivityItem[] = [];
    for (const tt of trips) {
      for (const s of tt.signatures ?? []) {
        const streetHouse = [s.street, s.houseNumber].filter(Boolean).join(" ");
        const postcodePlace = [s.postcode, s.placeName].filter(Boolean).join(" ");
        const address = [streetHouse, postcodePlace].filter(Boolean).join(", ");
        const gpsText = s.latitude !== null && s.longitude !== null ? `GPS: ${s.latitude.toFixed(5)}, ${s.longitude.toFixed(5)}${s.accuracyMeters !== null ? ` (± ${Math.round(s.accuracyMeters)} m)` : ""}` : "";
        const locationText = address ? `${address}${gpsText ? ` · ${gpsText}` : ""}` : gpsText;
        items.push({ key: `sig-${s.id}`, kind: "signature", tripId: tt.id, tripNumber: tt.tripNumber, driver: tt.driver, at: s.signedAt, title: s.customerName, subtitle: `${locationText}${s.note ? ` · ${s.note}` : ""}`, signatureId: s.id });
      }
      for (const c of tt.comments) {
        items.push({ key: `comment-${c.id}`, kind: "comment", tripId: tt.id, tripNumber: tt.tripNumber, driver: tt.driver, at: c.createdAt, title: c.authorName, subtitle: c.text });
      }
    }
    return items.sort((a, b) => b.at.localeCompare(a.at) || b.tripNumber - a.tripNumber).slice(0, 20);
  }, [trips, isEmployer]);
  useEffect(() => {
    if (!isEmployer) { seenActivityRef.current = null; setNewActivityIds([]); return; }
    // Do not mark the existing history as new on first load: only items
    // that arrive in a later refresh (after loading finished once) are new.
    if (loading) return;
    const keys = activityItems.map((a) => a.key);
    if (seenActivityRef.current === null) { seenActivityRef.current = new Set(keys); return; }
    const fresh = keys.filter((k) => !seenActivityRef.current!.has(k));
    if (fresh.length) {
      fresh.forEach((k) => seenActivityRef.current!.add(k));
      setNewActivityIds((prev) => [...fresh.filter((k) => !prev.includes(k)), ...prev].slice(0, 20));
    }
  }, [activityItems, isEmployer, loading]);
  const driverLocationsWithTrip = useMemo(() => {
    // Sorted by name so the list is stable: a driver never jumps in or out
    // of the list when another driver shares a new position.
    return [...driverLocations].sort((a, b) => a.driverName.localeCompare(b.driverName, locale)).map((overview) => {
      const trip = trips.filter((tt) => normName(tt.driver) === normName(overview.driverName) || normName(tt.assignedDriver) === normName(overview.driverName)).sort((a, b) => b.tripDate.localeCompare(a.tripDate) || b.tripNumber - a.tripNumber)[0];
      return { overview, trip: trip ?? null };
    });
  }, [driverLocations, trips, locale]);
  useEffect(() => {
    if (selectedVisible?.invoice) { setInvAmount((selectedVisible.invoice.amountCents / 100).toFixed(2).replace(".", ",")); setInvRef(selectedVisible.invoice.reference); setInvStatus(selectedVisible.invoice.status); } else { setInvAmount(""); setInvRef(""); setInvStatus("open"); }
    setEditTripNumber(selectedVisible ? String(selectedVisible.tripNumber) : ""); setEditDriver(selectedVisible?.assignedDriver ?? selectedVisible?.driver ?? ""); setEditPlate(selectedVisible?.plate ?? ""); setEditClient(selectedVisible?.client ?? ""); setEditContactName(selectedVisible?.contactName ?? ""); setEditContactPhone(selectedVisible?.contactPhone ?? ""); setConfirmDelete(false); setFormError("");
    setSigCustomer(""); setSigNote(""); setSigPlace(""); setSigStreet(""); setSigHouse(""); setSigHasStroke(false); sigStrokeRef.current = false;
    if (sigCanvasRef.current) { const c = sigCanvasRef.current.getContext("2d"); c?.clearRect(0, 0, sigCanvasRef.current.width, sigCanvasRef.current.height); }
    setConfirmPlateInput(selectedVisible?.plate ?? "");
  }, [selectedVisible?.id, selectedVisible?.invoice?.id]);
  useEffect(() => {
    if (!isEmployer || !selectedVisible) { setRoutePoints([]); return; }
    let cancelled = false;
    setRouteLoading(true);
    client.listTripRoute({ driverName: selectedVisible.driver || selectedVisible.assignedDriver, date: selectedVisible.tripDate }).then((pts) => { if (!cancelled) setRoutePoints(pts); }).catch(() => { if (!cancelled) setRoutePoints([]); }).finally(() => { if (!cancelled) setRouteLoading(false); });
    return () => { cancelled = true; };
  }, [isEmployer, selectedVisible?.id]);
  const loginAsEmployer = async () => {
    setLoginError(""); setLoginBusy(true);
    try {
      // Geen wachtwoordveld: de werkgever komt binnen met zijn eigen
      // account van deze app. De server controleert of de beller de maker
      // is (isOwner). Een wachtwoordcode kan dat nooit vervangen en wordt
      // dus nergens gevraagd of gecontroleerd.
      let isOwner = false;
      let lastError: unknown = null;
      let gotAnswer = false;
      for (let attempt = 0; attempt < 2 && !isOwner; attempt++) {
        try {
          const role = await client.getRole();
          gotAnswer = true;
          isOwner = role.isOwner;
        } catch (e) {
          lastError = e;
          if (attempt === 0) await new Promise((r) => setTimeout(r, 800));
        }
      }
      if (!isOwner) {
        // No answer at all (network failed twice) stays a plain error,
        // not a denial. A definitive “not the maker” answer wins over
        // an earlier transient error: the caller is stopped, stays on
        // the login screen, and no trip, invoice or map data is loaded.
        // No password or code can change this — the server checks the
        // caller's own account (isOwner), never a typed secret.
        if (!gotAnswer && lastError) throw lastError;
        setEmployerDeniedShown(true);
        setSession(null);
        setTrips([]);
        setSelectedId(null);
        setLoginError(t("employerDenied"));
        return;
      }
      const sess: Session = { role: "werkgever", name: "Werkgever", phone: "" };
      setEmployerDeniedShown(false);
      setSession(sess);
      try { await client.clearDriverSession({}); } catch { /* werkgever blijft ingelogd */ }
      await load(sess);
    } catch (e) { setLoginError(errMessage(e)); } finally { setLoginBusy(false); }
  };
  const loginAsDriver = async () => { const name = loginName.trim(); if (!name) { setLoginError(t("name")); return; } setLoginError(""); setLoginBusy(true); try { const saved = await client.saveDriverProfile({ name, phone: "" }); const sess: Session = { role: "chauffeur", name: saved.name, phone: saved.phone }; autoShareAttemptedRef.current = false; setSession(sess); const data = await client.listTrips({ driverName: saved.name }); setTrips(data); const h = await client.getDriverHints(); setHints(h); setSelectedId(data[0]?.id ?? null); setNotice(`${t("welcome")} ${saved.name}.`); } catch (e) { setLoginError(errMessage(e)); } finally { setLoginBusy(false); } };
  const stopLocationSharing = () => { if (watchIdRef.current !== null && "geolocation" in navigator) navigator.geolocation.clearWatch(watchIdRef.current); watchIdRef.current = null; setIsSharingLocation(false); setGpsAccuracy(null); setGpsSkipped(false); };
  const logout = async () => { stopLocationSharing(); autoShareAttemptedRef.current = false; setSession(null); try { await client.clearDriverSession({}); } catch { /* uitloggen blijft gelden */ } setLoginName(""); setSelectedId(null); setNotice(""); setFormError(""); setTrips([]); setQDriver(""); setQClient(""); setQDate(""); setQPlate(""); setQStatus("alle"); setQTripStatus("alle"); setShowCompletedOverview(false); try { const h = await client.getDriverHints(); setHints(h); } catch { /* uitloggen blijft gelden, ook als de namenlijst even niet laadt */ } };
  const createTrip = async () => { setFormError(""); const plateValue = newPlate.trim().toUpperCase(); if (isDriver && session && !plateValue) { setFormError(t("plateRequired")); return; } setBusy(true); try { const driver = isDriver && session ? session.name : newDriver.trim(); const tripDate = isDriver ? new Date().toISOString().slice(0, 10) : newDate; const created = await client.createTrip({ driver, plate: plateValue, client: newClient.trim(), contactName: newContactName.trim(), contactPhone: newContactPhone.trim(), tripDate }); const fresh = await client.listTrips({ driverName: isDriver && session ? session.name : undefined }); setTrips(fresh); const h = await client.getDriverHints(); setHints(h); setSelectedId(created.id); setShowNew(false); setNewDriver(""); setNewPlate(""); setNewClient(""); setNewContactName(""); setNewContactPhone(""); setNotice(`Rit ${created.tripNumber} ${t("addTripB")}.`); } catch (e) { setFormError(errMessage(e)); } finally { setBusy(false); } };
  const saveTripDetails = async () => { if (!selectedVisible) return; const tripNumber = Number(editTripNumber); if (!Number.isInteger(tripNumber) || tripNumber < 1) { setFormError(t("tripNumber")); return; } setBusy(true); setFormError(""); try { const updated = await client.updateTripDetails({ tripId: selectedVisible.id, tripNumber, driver: editDriver.trim(), plate: editPlate.trim().toUpperCase() }); setTrips((p) => p.map((tt) => tt.id === updated.id ? updated : tt)); const h = await client.getDriverHints(); setHints(h); setNotice(`Rit ${updated.tripNumber} — ${updated.assignedDriver || t("unassigned")}.`); } catch (e) { setFormError(errMessage(e)); } finally { setBusy(false); } };
  const saveClient = async () => { if (!selectedVisible || !session) return; setBusy(true); setFormError(""); try { const updated = await client.updateTripClient({ tripId: selectedVisible.id, client: editClient.trim(), authorName: session.name }); setTrips((p) => p.map((tt) => tt.id === updated.id ? updated : tt)); const h = await client.getDriverHints(); setHints(h); setNotice(`${t("client")}: ${updated.client || t("noClient")}.`); } catch (e) { setFormError(errMessage(e)); } finally { setBusy(false); } };
  const saveContact = async () => { if (!selectedVisible || !session) return; setBusy(true); setFormError(""); try { const updated = await client.updateTripClient({ tripId: selectedVisible.id, client: editClient.trim(), contactName: editContactName.trim(), contactPhone: editContactPhone.trim(), authorName: session.name }); setTrips((p) => p.map((tt) => tt.id === updated.id ? updated : tt)); setNotice(`${t("contactPerson")}: ${updated.contactName || t("noContact")}${updated.contactPhone ? ` · ${updated.contactPhone}` : ""}.`); } catch (e) { setFormError(errMessage(e)); } finally { setBusy(false); } };
  const toggleCompleted = async (trip?: Trip, completed?: boolean) => { const target = trip ?? selectedVisible; if (!target || !session) return; setBusy(true); setFormError(""); try { const next = completed ?? !target.completedAt; const updated = await client.setTripCompleted({ tripId: target.id, completed: next, authorName: session.name }); setTrips((p) => p.map((tt) => tt.id === updated.id ? updated : tt)); if (next) setShowCompletedOverview(true); setNotice(next ? `Rit ${updated.tripNumber} — ${t("done")}.` : `Rit ${updated.tripNumber} — ${t("open")}.`); } catch (e) { setFormError(errMessage(e)); } finally { setBusy(false); } };
  const addStop = async () => { if (!selectedVisible || !session) return; setFormError(""); setBusy(true); try { const s = await client.addStop({ tripId: selectedVisible.id, place: stopPlace.trim(), note: stopNote.trim(), authorName: session.name }); setTrips((p) => p.map((tt) => tt.id === selectedVisible.id ? { ...tt, stops: [...tt.stops, s] } : tt)); setStopPlace(""); setStopNote(""); setNotice(t("addStop")); } catch (e) { setFormError(errMessage(e)); } finally { setBusy(false); } };
  const addFine = async () => { if (!selectedVisible) return; const cents = euroToCents(fineAmount); if (cents === null) { setFormError(t("amount")); return; } setFormError(""); setBusy(true); try { const f = await client.addFine({ tripId: selectedVisible.id, description: fineDesc.trim(), amountCents: cents, fineDate: fineDate || undefined }); setTrips((p) => p.map((tt) => tt.id === selectedVisible.id ? { ...tt, fines: [...tt.fines, f] } : tt)); setFineDesc(""); setFineAmount(""); setFineDate(""); setNotice(t("addFine")); } catch (e) { setFormError(errMessage(e)); } finally { setBusy(false); } };
  const saveInvoice = async () => { if (!selectedVisible) return; const cents = euroToCents(invAmount); if (cents === null) { setFormError(t("amount")); return; } setFormError(""); setBusy(true); try { const inv = await client.setInvoice({ tripId: selectedVisible.id, amountCents: cents, status: invStatus, reference: invRef.trim() }); setTrips((p) => p.map((tt) => tt.id === selectedVisible.id ? { ...tt, invoice: inv } : tt)); setNotice(t("saveInv")); } catch (e) { setFormError(errMessage(e)); } finally { setBusy(false); } };
  const setInvoiceQuick = async (status: InvoiceStatus) => { if (!selectedVisible?.invoice) return; setBusy(true); try { const inv = await client.setInvoice({ tripId: selectedVisible.id, amountCents: selectedVisible.invoice.amountCents, status, reference: selectedVisible.invoice.reference }); setInvStatus(status); setTrips((p) => p.map((tt) => tt.id === selectedVisible.id ? { ...tt, invoice: inv } : tt)); setNotice(invoiceLabel[status]); } catch (e) { setFormError(errMessage(e)); } finally { setBusy(false); } };
  const addComment = async () => { if (!selectedVisible || !session) return; setFormError(""); setBusy(true); try { const c = await client.addTripComment({ tripId: selectedVisible.id, authorName: session.name, text: commentText.trim() }); setTrips((p) => p.map((tt) => tt.id === selectedVisible.id ? { ...tt, comments: [...tt.comments, c] } : tt)); setCommentText(""); setNotice(t("addComment")); } catch (e) { setFormError(errMessage(e)); } finally { setBusy(false); } };
  const sendLocation = async (lat: number, lng: number, authorName: string, speedKmh?: number, accuracyMeters?: number) => { try { await client.shareDriverLocation({ latitude: lat, longitude: lng, accuracyMeters, speedKmh, authorName }); } catch (e) { setFormError(errMessage(e)); } };
  const saveSignature = async () => {
    if (!selectedVisible || !session) return;
    if (!sigCustomer.trim()) { setFormError(t("signatureName")); return; }
    if (!sigStrokeRef.current) { setFormError(t("signatureEmpty")); return; }
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    setSigSaving(true); setFormError("");
    try {
      // Tijd + locatie van het tekenmoment: een verse GPS-meting met hoge
      // nauwkeurigheid, niet de laatst gedeelde live-positie. Lukt GPS
      // niet, dan wordt de handtekening alsnog opgeslagen zonder coördinaten.
      let gps: { latitude: number | null; longitude: number | null; accuracyMeters: number | null } = { latitude: null, longitude: null, accuracyMeters: null };
      try {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          if (!("geolocation" in navigator)) { reject(new Error("no geolocation")); return; }
          navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
        });
        gps = { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracyMeters: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null };
      } catch { /* zonder GPS wordt de handtekening opgeslagen zonder coördinaten; de werkgever ziet dan “Geen GPS-locatie”. */ }
      // Geen harde GPS-blokkade meer: een onnauwkeurige of ontbrekende
      // GPS-meting mocht de klant nooit meer verhinderen te tekenen.
      // De gemeten nauwkeurigheid wordt meegestuurd, zodat de werkgever
      // bij controle ziet hoe precies de GPS-locatie was.
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("signature");
      const grant = await client.requestTripUpload({ kind: "signature", tripId: selectedVisible.id, size: blob.size, authorName: session.name });
      const receipt = await uploadBlob(grant, blob);
      // Plaats, straat en huisnummer typt de chauffeur niet meer in: de
      // velden zijn onzichtbaar voor de werknemer. De GPS-coördinaten
      // van het tekenmoment zijn de locatie die de werkgever controleert.
      const sig = await client.finalizeSignature({ tripId: selectedVisible.id, customerName: sigCustomer.trim(), note: sigNote.trim(), placeName: "", street: "", houseNumber: "", latitude: gps.latitude, longitude: gps.longitude, accuracyMeters: gps.accuracyMeters, receipt, authorName: session.name });
      setTrips((p) => p.map((tt) => tt.id === selectedVisible.id ? { ...tt, signatures: [...(tt.signatures ?? []), sig] } : tt));
      setSigCustomer(""); setSigNote(""); setSigPlace(""); setSigStreet(""); setSigHouse(""); setSigHasStroke(false); sigStrokeRef.current = false;
      const ctx = canvas.getContext("2d"); ctx?.clearRect(0, 0, canvas.width, canvas.height);
      setNotice(t("signatureSaved"));
    } catch (e) { setFormError(errMessage(e)); } finally { setSigSaving(false); }
  };
  const removeSignature = async (id: number) => { if (!selectedVisible) return; try { await client.deleteTripAttachment({ kind: "signature", id }); setTrips((p) => p.map((tt) => tt.id === selectedVisible.id ? { ...tt, signatures: (tt.signatures ?? []).filter((s) => s.id !== id) } : tt)); } catch (e) { setFormError(errMessage(e)); } };
  const confirmPlate = async () => { if (!selectedVisible || !session) return; setBusy(true); setFormError(""); try { const updated = await client.confirmTripPlate({ tripId: selectedVisible.id, plate: confirmPlateInput.trim() || undefined, authorName: session.name }); setTrips((p) => p.map((tt) => tt.id === updated.id ? updated : tt)); setNotice(`${t("plateConfirm")}: ${updated.plate}.`); } catch (e) { setFormError(errMessage(e)); } finally { setBusy(false); } };
  const openStartTrip = (trip: Trip) => { setStartPlate(trip.plate ?? ""); setStartClient(trip.client ?? ""); setStartContactName(trip.contactName ?? ""); setStartContactPhone(trip.contactPhone ?? ""); setStartError(""); setShowStartTrip(trip.id); };
  const addDriverPlate = async (plateValue?: string) => { const value = (plateValue ?? driverPlateInput).trim().toUpperCase(); if (!value) { setStartError(t("plate")); return; } setBusy(true); setStartError(""); try { const added = await client.managePlate({ action: "add", plate: value }); const h = await client.getDriverHints(); setHints(h); setStartPlate(value); setDriverPlateInput(""); setNotice(`${added.plate} — ${t("addPlateBtn")}.`); } catch (e) { setStartError(errMessage(e)); } finally { setBusy(false); } };
  const doStartTrip = async () => { if (!showStartTrip || !session) return; setBusy(true); setStartError(""); try { const updated = await client.startTrip({ tripId: showStartTrip, plate: startPlate.trim(), client: startClient.trim(), contactName: startContactName.trim(), contactPhone: startContactPhone.trim(), authorName: session.name }); setTrips((p) => p.map((tt) => tt.id === updated.id ? updated : tt)); setSelectedId(updated.id); setShowStartTrip(null); setNotice(t("tripStarted")); document.getElementById("trip-detail")?.scrollIntoView(); startLocationSharing(session.name, true); } catch (e) { setStartError(errMessage(e)); } finally { setBusy(false); } };
  const startLocationSharing = (authorName: string, silent = false) => {
    if (watchIdRef.current !== null) return true;
    if (!("geolocation" in navigator)) { setSharingError(t("autoShareDenied")); return false; }
    setSharingError(""); setFormError(""); sharingNameRef.current = authorName; lastSentRef.current = 0;
    const watchId = navigator.geolocation.watchPosition(async (pos) => {
      const lat = pos.coords.latitude; const lng = pos.coords.longitude; lastPosRef.current = { lat, lng };
      const accuracy = Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null;
      setGpsAccuracy(accuracy);
      // Onnauwkeurige GPS niet doorsturen: een positie met ± 500 m (binnen,
      // tussen gebouwen, weinig satellieten) leek op de kaart een heel
      // andere straat. Alleen posities preciezer dan 100 m gaan door;
      // een slechtere meting wordt overgeslagen tot de GPS beter is.
      if (accuracy !== null && accuracy > 100) { setGpsSkipped(true); return; }
      setGpsSkipped(false);
      const speedKmh = typeof pos.coords.speed === "number" && pos.coords.speed >= 0 ? Math.round(pos.coords.speed * 3.6 * 10) / 10 : undefined;
      // Eerste positie meteen sturen, daarna maximaal elke 15 s: zo is de
      // werkgever live, zonder dat elke GPS-trilling een verzoek stuurt.
      if (Date.now() - lastSentRef.current < 15000 && lastSentRef.current !== 0) return;
      lastSentRef.current = Date.now(); await sendLocation(lat, lng, sharingNameRef.current, speedKmh, accuracy ?? undefined);
    }, (err) => {
      // Alleen bij geweigerde toestemming stoppen: een timeout of tijdelijk
      // geen GPS-signaal mag het delen niet voorgoed uitzetten. watchPosition
      // probeert dan vanzelf opnieuw, zodat de ene chauffeur niet uitvalt
      // terwijl de andere gewoon doorloopt.
      if (err && (err as GeolocationPositionError).code === 1) { setSharingError(t("autoShareDenied")); stopLocationSharing(); }
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 });
    watchIdRef.current = watchId; setIsSharingLocation(true); if (!silent) setNotice(t("sharingOn")); return true;
  };
  const toggleLocationSharing = () => { if (isSharingLocation) { stopLocationSharing(); autoShareAttemptedRef.current = true; setNotice(t("shareOff")); return; } if (!session) return; autoShareAttemptedRef.current = true; startLocationSharing(session.name); };
  // Locatie delen start na inloggen voor elke chauffeur op dezelfde manier,
  // zonder te wachten op een rit of op een geselecteerde rit. Voorheen hing
  // het delen aan de eerste / geselecteerde rit en aan een al gegeven
  // toestemming: een chauffeur zonder rit, met een andere spelling van zijn
  // naam dan op de rit, of op een telefoon zonder Permissions-API kreeg
  // daardoor niets gedeeld, terwijl een andere chauffeur wel deelde.
  // De sessie blijft gewoon staan tijdens de toestemmingsvraag; bij
  // weigeren blijft de chauffeur ingelogd en kan hij het met de knop
  // alsnog aanzetten.
  // Locatie delen start bewust NIET meer vanzelf bij inloggen. De
  // toestemmingsvraag voor locatie die meteen bij inloggen opkwam, gooide
  // de chauffeur op sommige telefoons terug naar het inlogscherm: de
  // pagina werd onderbroken terwijl de sessie nog alleen in het geheugen
  // stond. Delen start nu alleen na een tik van de chauffeur — op
  // “Locatie delen aan” of op “Rit starten” — dus altijd uit een
  // gebruikersactie, en de sessie blijft staan.
  // Locatie delen blijft aan: als het delen ooit stopt (bijvoorbeeld na
  // een geweigerde / verlopen toestemming of een onderbroken GPS-signaal),
  // probeert de chauffeursweergave het elke 30 seconden opnieuw, zonder
  // dat de chauffeur opnieuw hoeft in te loggen of op een knop hoeft te
  // tikken. De sessie zelf wordt daarbij nooit gewist.
  // Geen automatische herstart van locatie delen meer: stilletjes opnieuw
  // om toestemming vragen (ook elke 30 seconden) kon dezelfde
  // onderbreking geven als bij inloggen. Staat delen uit, dan zet de
  // chauffeur het met de knop weer aan.
  useEffect(() => { sessionRef.current = session; }, [session]);
  // Komt de chauffeur terug in de app (bijvoorbeeld na het toestemmingsvenster
  // of na even een andere app), dan gaat locatie delen meteen weer aan.
  // Geen herstart van locatie delen bij terugkomen in de app: ook dat
  // vroeg ongevraagd om toestemming en kon de sessie onderbreken.
  useEffect(() => { const saveLastOnClose = () => { const pos = lastPosRef.current; const name = sharingNameRef.current; if (pos && name) { void client.shareDriverLocation({ latitude: pos.lat, longitude: pos.lng, authorName: name }).catch(() => {}); } }; window.addEventListener("pagehide", saveLastOnClose); window.addEventListener("beforeunload", saveLastOnClose); return () => { window.removeEventListener("pagehide", saveLastOnClose); window.removeEventListener("beforeunload", saveLastOnClose); }; }, []);
  const addManagedDriver = async () => { if (!manageName.trim()) return; setBusy(true); setFormError(""); try { await client.addDriver({ name: manageName.trim(), phone: managePhone.trim(), plate: manageDriverPlate.trim() || undefined }); const h = await client.getDriverHints(); setHints(h); setNotice(`${manageName.trim()} — ${t("addDriverH")}`); setManageName(""); setManagePhone(""); setManageDriverPlate(""); } catch (e) { setFormError(errMessage(e)); } finally { setBusy(false); } };
  const removeManagedDriver = async (name: string) => { setBusy(true); setFormError(""); try { const res = await client.deleteDriver({ name }); setConfirmDeleteDriver(null); await load(session); setNotice(res.deleted ? `${name} — ${t("delete")}.` : `${name} — ${t("noTrips")}`); } catch (e) { setFormError(errMessage(e)); } finally { setBusy(false); } };
  const saveRenameDriver = async () => { if (!editingDriver) return; const newName = renameName.trim(); if (!newName) { setFormError(t("newName")); return; } setBusy(true); setFormError(""); try { const res = await client.renameDriver({ oldName: editingDriver, newName, phone: renamePhone.trim(), plate: renamePlate.trim() || undefined }); setEditingDriver(null); setRenameName(""); setRenamePhone(""); setRenamePlate(""); await load(session); setNotice(`${editingDriver} → ${res.name} (${res.updatedTrips} ${t("tripsE").toLowerCase()}).`); } catch (e) { setFormError(errMessage(e)); } finally { setBusy(false); } };
  const addManagedPlate = async () => { if (!managePlate.trim()) return; setBusy(true); setFormError(""); try { const added = await client.managePlate({ action: "add", plate: managePlate.trim().toUpperCase() }); const h = await client.getDriverHints(); setHints(h); setNotice(`${added.plate} — ${t("addPlateH")}`); setManagePlate(""); } catch (e) { setFormError(errMessage(e)); } finally { setBusy(false); } };
  const removeManagedPlate = async (plate: string) => { setBusy(true); setFormError(""); try { await client.managePlate({ action: "delete", plate }); const h = await client.getDriverHints(); setHints(h); setNotice(`${plate}`); } catch (e) { setFormError(errMessage(e)); } finally { setBusy(false); } };
  const addManagedClient = async () => { if (!manageClient.trim()) return; setBusy(true); setFormError(""); try { const added = await client.manageClient({ action: "add", client: manageClient.trim() }); const h = await client.getDriverHints(); setHints(h); setNotice(`${added.client} — ${t("addClientH")}`); setManageClient(""); } catch (e) { setFormError(errMessage(e)); } finally { setBusy(false); } };
  const removeManagedClient = async (name: string) => { setBusy(true); setFormError(""); try { await client.manageClient({ action: "delete", client: name }); setConfirmDeleteClient(null); const h = await client.getDriverHints(); setHints(h); setNotice(`${name} — ${t("delete")}.`); } catch (e) { setFormError(errMessage(e)); } finally { setBusy(false); } };
  const onFile = async (file: File | undefined) => { if (!file || !selectedVisible || !session) return; if (file.size > 8 * 1024 * 1024) { setFormError("Bestand > 8 MB"); return; } setUploading(true); setFormError(""); try { const grant = await client.requestTripUpload({ kind: "document", tripId: selectedVisible.id, fileName: file.name, contentType: file.type || "application/octet-stream", size: file.size, authorName: session.name }); const receipt = await uploadBlob(grant, file); const doc = await client.finalizeDocument({ tripId: selectedVisible.id, fileName: file.name, contentType: file.type || "application/octet-stream", receipt, authorName: session.name }); setTrips((p) => p.map((tt) => tt.id === selectedVisible.id ? { ...tt, documents: [...tt.documents, doc] } : tt)); setNotice(t("docs")); } catch (e) { setFormError(errMessage(e)); } finally { setUploading(false); } };
  const openDoc = async (id: number) => { if (!session) return; try { const { url } = await client.getTripFileUrl({ kind: "document", id, authorName: session.name }); window.open(url, "_blank", "noopener"); } catch (e) { setFormError(errMessage(e)); } };
  const removeDoc = async (id: number) => { if (!selectedVisible) return; try { await client.deleteTripAttachment({ kind: "document", id }); setTrips((p) => p.map((tt) => tt.id === selectedVisible.id ? { ...tt, documents: tt.documents.filter((d) => d.id !== id) } : tt)); setNotice(t("docs")); } catch (e) { setFormError(errMessage(e)); } };
  const removeStop = async (id: number) => { if (!selectedVisible) return; try { await client.deleteTripItem({ kind: "stop", id }); setTrips((p) => p.map((tt) => tt.id === selectedVisible.id ? { ...tt, stops: tt.stops.filter((s) => s.id !== id) } : tt)); } catch (e) { setFormError(errMessage(e)); } };
  const removeFine = async (id: number) => { if (!selectedVisible) return; try { await client.deleteTripItem({ kind: "fine", id }); setTrips((p) => p.map((tt) => tt.id === selectedVisible.id ? { ...tt, fines: tt.fines.filter((f) => f.id !== id) } : tt)); } catch (e) { setFormError(errMessage(e)); } };
  const removeComment = async (id: number) => { if (!selectedVisible) return; try { await client.deleteTripItem({ kind: "comment", id }); setTrips((p) => p.map((tt) => tt.id === selectedVisible.id ? { ...tt, comments: tt.comments.filter((c) => c.id !== id) } : tt)); } catch (e) { setFormError(errMessage(e)); } };
  const doDeleteTrip = async () => { if (!selectedVisible) return; setBusy(true); try { await client.deleteTrip({ id: selectedVisible.id }); setTrips((p) => p.filter((tt) => tt.id !== selectedVisible.id)); setSelectedId(null); setConfirmDelete(false); setNotice(t("delete")); } catch (e) { setFormError(errMessage(e)); } finally { setBusy(false); } };
  const changeTripDate = async (tripId: number, tripDate: string) => { if (!session || !tripDate) return; setBusy(true); setFormError(""); try { const updated = await client.updateTripDate({ tripId, tripDate, authorName: session.name }); setTrips((p) => p.map((tt) => tt.id === updated.id ? updated : tt)); setNotice(`${t("date")}: ${fmtDate(updated.tripDate)}`); } catch (e) { setFormError(errMessage(e)); } finally { setBusy(false); } };
  const openNew = () => { setNewDriver(isDriver && session ? session.name : ""); setNewPlate(isDriver && session ? (hints.drivers.find((d) => normName(d.name) === normName(session.name))?.plate ?? "") : ""); setNewClient(""); setNewContactName(""); setNewContactPhone(""); setNewDate(new Date().toISOString().slice(0, 10)); setShowNew(true); };
  const openNewForPerson = (person: string) => { setNewDriver(person); setNewPlate(hints.drivers.find((d) => normName(d.name) === normName(person))?.plate ?? ""); setNewClient(""); setNewContactName(""); setNewContactPhone(""); setNewDate(new Date().toISOString().slice(0, 10)); setShowNew(true); };
  const addFineForPersonTrip = async (tripId: number) => { const cents = euroToCents(personFineAmount); if (cents === null) { setFormError(t("amount")); return; } if (!personFineDesc.trim()) { setFormError(t("fineDesc")); return; } setFormError(""); setBusy(true); try { const f = await client.addFine({ tripId, description: personFineDesc.trim(), amountCents: cents, fineDate: personFineDate || undefined }); setTrips((p) => p.map((tt) => tt.id === tripId ? { ...tt, fines: [...tt.fines, f] } : tt)); setPersonFineDesc(""); setPersonFineAmount(""); setPersonFineDate(""); setFineTripId(null); setNotice(t("addFine")); } catch (e) { setFormError(errMessage(e)); } finally { setBusy(false); } };
  const langSelect = (
    <div className="flex w-full items-center gap-2 sm:w-auto"><span className="flex shrink-0 items-center gap-1.5 text-sm font-bold text-zinc-200"><Languages size={18} />{t("lang")}</span><div className="w-full sm:w-auto sm:min-w-[170px]"><Dropdown value={lang} options={LANGS.map((l) => ({ value: l.code, label: l.label }))} onChange={(v) => setLang(v as Lang)} ariaLabel={t("lang")} buttonClassName="min-h-[44px] w-full rounded-xl border border-white/40 bg-white px-3 py-2.5 text-base font-bold text-black" /></div></div>
  );
  return (
    <div data-safe-area-inset-root style={{ boxSizing: "border-box", paddingTop: "var(--safe-area-inset-top)" }} dir={lang === "ar" ? "rtl" : "ltr"} className="min-h-screen overflow-x-clip bg-[var(--paper)] text-[var(--ink)]">
      <header className="bg-[var(--dark)] text-white">
        <div className="mx-auto flex max-w-[1400px] flex-col gap-3 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-3 min-w-0"><img src={logoUrl} alt="AZexpress Transport logo" className="h-11 w-auto shrink-0 rounded-[4px] object-contain" /><div className="min-w-0"><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-zinc-400">AZexpress Transport</p><p className="text-sm text-zinc-300">{t("headerSub")}</p></div></div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">{langSelect}{session && <><span className="rounded-full bg-white/10 px-3 py-2 text-center text-sm font-bold">{isEmployer ? t("employer") : `${t("driver")} · ${session.name}`}</span><button className="btn btn-ghost !text-white !border-white/30 w-full sm:w-auto" onClick={logout}>{t("logout")}</button></>}</div>
        </div>
        <div className="h-1 flex"><span className="flex-1 bg-[#0090d8]" /><span className="flex-1 bg-[#e30613]" /><span className="flex-1 bg-[#009a44]" /></div>
      </header>
      <main className="mx-auto max-w-[1400px] px-4 pb-16 sm:px-6">
        {restoringSession ? <p className="mx-auto max-w-[900px] pt-8 text-[var(--muted)]">{t("loading")}</p> : !session ? (
          <section aria-label={t("login")} className="mx-auto max-w-[900px] pt-8">
            <h1 className="text-[clamp(2rem,5vw,3.2rem)] font-black leading-none tracking-tight">{t("login")}</h1>
            <p className="mt-2 max-w-[620px] text-[15px] text-[var(--muted)]">{t("loginDesc")}</p>

            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <div className="card p-5"><h2 className="text-xl font-black">{t("driver")}</h2><p className="mt-1 text-sm text-[var(--muted)]">{t("driverDesc")}</p><div className="mt-4 space-y-3"><div><span className="label">{t("name")}</span><NameAutocomplete value={loginName} onChange={setLoginName} names={hints.drivers.map((d) => d.name)} placeholder={t("name")} ariaLabel={t("name")} hint={t("typeToFindName")} emptyText={t("noNameFound")} onSubmit={loginAsDriver} /></div><button className="btn btn-primary w-full" onClick={loginAsDriver} disabled={loginBusy || !loginName.trim()}>{t("continueDriver")}</button></div></div>
              <div className="card p-5"><h2 className="text-xl font-black">{t("employer")}</h2><p className="mt-1 text-sm text-[var(--muted)]">{t("employerDesc")}</p><button className="btn btn-dark mt-4 w-full" onClick={loginAsEmployer} disabled={loginBusy} aria-live="polite"><Lock size={17} /> {loginBusy ? t("loading") : t("continueEmployer")}</button>{employerDeniedShown && <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-[var(--danger)]"><strong>{t("employerDeniedTitle")}.</strong> {t("employerDenied")}</p>}<p className="mt-3 flex gap-2 text-sm text-[var(--muted)]"><Lock size={16} className="mt-0.5 shrink-0" /><span>{t("employerGateNote")}</span></p><p className="mt-2 flex gap-2 text-sm text-[var(--muted)]"><Lock size={16} className="mt-0.5 shrink-0" /><span>{t("employerNote")}</span></p></div>
            </div>
            {loginError && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[var(--danger)]">{loginError}</p>}
            {loadError && <p className="mt-3 text-sm text-[var(--danger)]">{loadError}</p>}
          </section>
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-3 pt-6">
              <div><h1 className="text-[clamp(2rem,5vw,3.2rem)] font-black leading-none tracking-tight">{isEmployer ? t("tripsE") : t("tripsD")}</h1><p className="mt-2 max-w-[620px] text-[15px] text-[var(--muted)]">{isEmployer ? t("descE") : t("descD")}</p>
                {openToDo > 0 && <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-amber-100 px-3 py-1 text-sm font-bold text-amber-900"><TriangleAlert size={16} /> {t("openTodo")} {openToDo}</p>}
                {isDriver && <>{!isSharingLocation ? <div role="alert" className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-900"><span className="flex items-center gap-2"><MapPin size={16} className="shrink-0" />{sharingError || t("gpsOffBanner")}</span><button className="btn btn-dark shrink-0" onClick={toggleLocationSharing}><MapPin size={16} /> {t("shareOn")}</button></div> : <p className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-900"><MapPin size={16} className="shrink-0" />{t("locForDriver")}</p>}{isSharingLocation && gpsAccuracy !== null && <p className="mt-2 text-sm font-medium">{t("accuracyLabel")}: ± {gpsAccuracy} m{gpsSkipped ? ` · ${t("accuracyWaiting")}` : ""}</p>}{isSharingLocation && gpsAccuracy !== null && gpsAccuracy > 100 && <p className="mt-1 text-sm font-bold text-amber-900">{t("signatureGpsWaiting")}</p>}</>}
              </div>
              <div className="flex flex-wrap gap-2">{isEmployer && <div className="card px-4 py-3"><p className="text-[11px] font-bold uppercase tracking-widest text-[var(--muted)]">{t("openTotal")}</p><p className="mono text-2xl font-semibold text-[var(--accent-dark)]">{fmtMoney(openTotal)}</p></div>}<button className="btn btn-primary self-center" onClick={openNew}><Plus size={18} /> {t("newTrip")} {nextTripNumber}</button></div>
            </div>
            {isDriver && openTripForDriver && (
              <section aria-label={t("openTripNotice")} className="card mt-5 border-amber-300 bg-amber-50 p-5">
                <h2 className="text-xl font-black">{t("openTripNotice")}: Rit {openTripForDriver.tripNumber} · {fmtDate(openTripForDriver.tripDate)}</h2>
                <p className="mt-1 text-sm text-[var(--muted)]">{t("openTripDesc")}</p>
                <p className="mt-2 text-sm"><strong>{t("client")}:</strong> {openTripForDriver.client || t("noClient")} · <strong>{t("plate")}:</strong> <span className="mono uppercase">{openTripForDriver.plate || t("noPlate")}</span> · {openTripForDriver.plateConfirmed ? `${t("plateConfirmedBy")} ${openTripForDriver.plateConfirmedBy}` : t("plateWaiting")} · {t("notStarted")}</p>
                <div className="mt-3 flex flex-wrap gap-2"><button className="btn btn-primary" onClick={() => openStartTrip(openTripForDriver)}><Truck size={17} /> {t("prepareStart")}</button><button className="btn btn-ghost" onClick={() => { setSelectedId(openTripForDriver.id); document.getElementById("trip-detail")?.scrollIntoView(); }}>{t("chooseTrip")}</button></div>
                <div className="mt-4 border-t border-dashed border-[var(--line)] pt-3"><p className="text-sm font-extrabold">{t("addPlateDriverH")}</p><p className="mt-1 text-sm text-[var(--muted)]">{t("addPlateDriverDesc")}</p><div className="mt-2 flex flex-wrap gap-2"><input className="field !w-auto min-w-[180px] flex-1 uppercase" value={driverPlateInput} onChange={(e) => setDriverPlateInput(e.target.value)} placeholder={t("plate")} aria-label={t("plate")} /><button className="btn btn-dark" onClick={() => addDriverPlate()} disabled={!driverPlateInput.trim() || busy}><Plus size={16} /> {t("addPlateBtn")}</button></div>{hints.plates.length > 0 && <p className="mt-2 text-sm"><strong>{t("availablePlates")}:</strong> <span className="mono uppercase">{hints.plates.join(", ")}</span></p>}</div>
              </section>
            )}
            {isEmployer && employerSummary && (
              <section aria-label="Factuur- en afhandeloverzicht" className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <button className="card px-4 py-3 text-left" onClick={() => { setQTripStatus("te-factureren"); setQStatus("alle"); }}><p className="text-[11px] font-bold uppercase tracking-widest text-[var(--muted)]">{t("toInv")}</p><p className="mono text-2xl font-semibold">{employerSummary.toInvoice}</p><p className="text-xs text-[var(--muted)]">{t("of")} {employerSummary.completed} {t("done").toLowerCase()}</p></button>
                <button className="card px-4 py-3 text-left" onClick={() => { setQStatus("open"); setQTripStatus("alle"); }}><p className="text-[11px] font-bold uppercase tracking-widest text-[var(--muted)]">{t("invOpenC")}</p><p className="mono text-2xl font-semibold">{employerSummary.open}</p><p className="text-xs text-[var(--muted)]">{t("statusOpen")}</p></button>
                <button className="card px-4 py-3 text-left" onClick={() => { setQStatus("verstuurd"); setQTripStatus("alle"); }}><p className="text-[11px] font-bold uppercase tracking-widest text-[var(--muted)]">{t("invSentC")}</p><p className="mono text-2xl font-semibold">{employerSummary.sent}</p><p className="text-xs text-[var(--muted)]">{t("statusSent")}</p></button>
                <button className="card px-4 py-3 text-left" onClick={() => { setQStatus("betaald"); setQTripStatus("alle"); }}><p className="text-[11px] font-bold uppercase tracking-widest text-[var(--muted)]">{t("invPaidC")}</p><p className="mono text-2xl font-semibold">{employerSummary.paid}</p><p className="text-xs text-[var(--muted)]">{t("statusPaid")}</p></button>
              </section>
            )}
            {isEmployer && (
              <section aria-label={t("liveActivity")} className="card mt-5 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="flex flex-wrap items-center gap-2 text-xl font-black">{t("liveActivity")}<span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-extrabold text-emerald-900"><span className="h-2 w-2 rounded-full bg-emerald-600" aria-hidden="true" />{t("locationsLive")}</span>{newActivityIds.length > 0 && <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-xs font-extrabold text-white">{newActivityIds.length} {t("liveActivityNew").toLowerCase()}</span>}</h2>
                    <p className="mt-1 text-sm text-[var(--muted)]">{t("liveActivityDesc")}</p>
                    <p className="mt-1 text-sm text-[var(--muted)]">{liveRefresh ? t("locationsAutoOn") : t("locationsAutoOff")}{lastRefreshAt ? ` · ${t("locationsUpdated")}: ${fmtDateTime(lastRefreshAt.toISOString())}` : ""}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {newActivityIds.length > 0 && <button className="btn btn-ghost" onClick={() => setNewActivityIds([])}>{t("liveActivitySeen")}</button>}
                    <button className="btn btn-ghost" onClick={() => load(session)}>{t("liveActivityRefresh")}</button>
                    <button className="btn btn-ghost" onClick={() => setLiveRefresh((v) => !v)} aria-pressed={liveRefresh}>{liveRefresh ? t("locationsAutoOn") : t("locationsAutoOff")}</button>
                  </div>
                </div>
                {activityItems.length === 0 ? <p className="mt-4 text-sm text-[var(--muted)]">{t("liveActivityNone")}</p> : (
                  <ul className="mt-4 space-y-2">
                    {activityItems.map((item) => {
                      const isNew = newActivityIds.includes(item.key);
                      return (
                        <li key={item.key} className={`rounded-xl px-3 py-3 ${isNew ? "border border-[var(--accent)] bg-[#fff4ec]" : "bg-[#f7f4ec]"}`}>
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <p className="min-w-0 font-bold"><span className="mr-2 rounded-full bg-white px-2 py-0.5 text-xs font-extrabold">{item.kind === "signature" ? t("liveActivitySig") : t("liveActivityRemark")}</span>{isNew && <span className="mr-2 rounded-full bg-[var(--accent)] px-2 py-0.5 text-xs font-extrabold text-white">{t("liveActivityNew")}</span>}<span className="[overflow-wrap:anywhere]">{item.title}</span></p>
                            <span className="text-sm text-[var(--muted)]">{fmtDateTime(item.at)}</span>
                          </div>
                          <p className="mt-1 text-sm [overflow-wrap:anywhere]">{item.subtitle}</p>
                          <p className="mt-1 text-sm text-[var(--muted)]">Rit {item.tripNumber} · {item.driver || t("unassigned")}</p>
                          {item.kind === "signature" && item.signatureId && session && <div className="mt-2"><SignatureImage id={item.signatureId} authorName={session.name} alt={`${t("signatureH")}: ${item.title}`} /></div>}
                          <button className="btn btn-ghost mt-2" onClick={() => { setNewActivityIds((prev) => prev.filter((id) => id !== item.key)); setSelectedId(item.tripId); setShowCompletedOverview(false); document.getElementById("trip-detail")?.scrollIntoView(); }}>{t("liveActivityView")} {item.tripNumber}</button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            )}
            {isEmployer && (
              <section id="per-person" aria-label={t("perPerson")} className="card mt-5 p-5">
                <h2 className="text-xl font-black">{t("perPerson")}</h2><p className="mt-1 text-sm text-[var(--muted)]">{t("perPersonDesc")}</p>
                <div className="mt-4 flex flex-wrap items-end gap-3"><div className="min-w-[220px] flex-1"><span className="label">{t("chooseDriverPerson")}</span><Dropdown value={employerPerson} options={[{ value: "", label: t("allDrivers") }, ...hints.drivers.map((d) => ({ value: d.name, label: `${d.name}${d.plate ? ` · ${d.plate}` : ""}` }))]} onChange={(v) => setEmployerPerson(v)} ariaLabel={t("chooseDriverPerson")} /></div>{employerPerson && <button className="btn btn-primary" onClick={() => openNewForPerson(employerPerson)}><Plus size={17} /> {t("newTripFor")} {employerPerson}</button>}{employerPerson && <button className="btn btn-ghost" onClick={() => { setQDriver(employerPerson); setQTripStatus("alle"); setQStatus("alle"); }}>{t("viewTripsFor")}</button>}</div>
                {employerPerson && (<div className="mt-4"><p className="font-extrabold">{t("tripsFor")} {employerPerson}{personProfile?.plate ? <span className="mono ml-2 font-semibold uppercase">{personProfile.plate}</span> : ""} · {personTrips.length} {personTrips.length === 1 ? t("tripF").toLowerCase() : t("tripsE").toLowerCase()} · {personTrips.filter((tt) => !tt.completedAt).length} {t("open").toLowerCase()} · {personTrips.reduce((s, tt) => s + tt.fines.reduce((a, f) => a + f.amountCents, 0), 0) > 0 ? `${t("totalFines")} ${fmtMoney(personTrips.reduce((s, tt) => s + tt.fines.reduce((a, f) => a + f.amountCents, 0), 0))}` : t("noFines")}</p>
                  {personTrips.length === 0 ? <p className="mt-3 text-sm text-[var(--muted)]">{t("noTrips")}</p> : <ul className="mt-3 space-y-2">{personTrips.map((tt) => (<li key={tt.id} className="rounded-xl bg-[#f7f4ec] px-3 py-3"><div className="flex flex-wrap items-center justify-between gap-3"><button className="min-w-0 text-left font-bold" onClick={() => setSelectedId(tt.id)}>Rit {tt.tripNumber} · <span className="[overflow-wrap:anywhere]">{tt.client || t("noClient")}</span> · <span className="mono uppercase">{tt.plate || t("noPlate")}</span>{tt.plate && (tt.plateConfirmed ? <span className="ml-2 text-xs text-[#0a6a33]">{t("plateConfirmedBy")} {tt.plateConfirmedBy}</span> : <span className="ml-2 text-xs text-amber-900">{t("plateWaiting")}</span>)}</button><span className="flex flex-wrap items-center gap-2"><span className={`pill ${tt.completedAt ? "pill-paid" : "pill-none"}`}>{tt.completedAt ? t("done") : t("open")}</span>{tt.invoice && <span className="pill pill-open">{invoiceLabel[tt.invoice.status]} · {fmtMoney(tt.invoice.amountCents)}</span>}</span></div><div className="mt-3 flex flex-wrap items-end gap-2"><label className="min-w-[170px]"><span className="label">{t("changeDate")}</span><input type="date" className="field" value={tt.tripDate} onChange={(e) => changeTripDate(tt.id, e.target.value)} disabled={busy} /></label><button className="btn btn-ghost" onClick={() => { setSelectedId(tt.id); setFineTripId(fineTripId === tt.id ? null : tt.id); setPersonFineDesc(""); setPersonFineAmount(""); setPersonFineDate(""); }}>{t("addFineForTrip")}</button><button className="btn btn-ghost" onClick={() => { setSelectedId(tt.id); setShowCompletedOverview(false); document.getElementById("trip-detail")?.scrollIntoView(); }}>{t("viewRoute")}</button></div>{fineTripId === tt.id && <div className="mt-3 grid gap-3 border-t border-dashed border-[var(--line)] pt-3 sm:grid-cols-3"><label className="sm:col-span-1"><span className="label">{t("fineDesc")}</span><input className="field" value={personFineDesc} onChange={(e) => setPersonFineDesc(e.target.value)} placeholder={t("fineDesc")} /></label><label><span className="label">{t("amount")}</span><input className="field" inputMode="decimal" value={personFineAmount} onChange={(e) => setPersonFineAmount(e.target.value)} placeholder="0,00" /></label><label><span className="label">{t("fineDate")}</span><input type="date" className="field" value={personFineDate} onChange={(e) => setPersonFineDate(e.target.value)} /></label><div className="flex gap-2 sm:col-span-3"><button className="btn btn-dark" onClick={() => addFineForPersonTrip(tt.id)} disabled={!personFineDesc.trim() || !personFineAmount || busy}>{t("addFineForTrip")}</button><button className="btn btn-ghost" onClick={() => setFineTripId(null)}>{t("cancel")}</button></div></div>}{tt.fines.length > 0 && <p className="mt-2 text-sm"><strong>{t("totalFines")}</strong> <span className="mono">{fmtMoney(tt.fines.reduce((s, f) => s + f.amountCents, 0))}</span> · {tt.fines.map((f) => `${f.description} (${fmtMoney(f.amountCents)})`).join(", ")}</p>}</li>))}</ul>}
                </div>)}
              </section>
            )}
            {isEmployer && (
              <section aria-label={t("manage")} className="card mt-5 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-black">{t("manage")}</h2><p className="mt-1 text-sm text-[var(--muted)]">{t("manageDesc")}</p></div><button className="btn btn-ghost" onClick={() => setShowManage((v) => !v)}>{showManage ? t("closeManage") : t("manageBtn")}</button></div>
                {showManage && (<div className="mt-4 grid gap-6 md:grid-cols-2 lg:grid-cols-3"><div><h3 className="text-base font-extrabold">{t("addDriverH")}</h3><div className="mt-3 space-y-3"><label><span className="label">{t("name")}</span><input className="field" value={manageName} onChange={(e) => setManageName(e.target.value)} placeholder={t("name")} /></label><label><span className="label">{t("phone")}</span><input className="field" type="tel" value={managePhone} onChange={(e) => setManagePhone(e.target.value)} placeholder={t("phone")} /></label><div><span className="label">{t("driverPlate")}</span><NameAutocomplete value={manageDriverPlate} onChange={setManageDriverPlate} names={hints.plates} placeholder={t("plate")} ariaLabel={t("driverPlate")} hint={t("typeToFind")} emptyText={t("noMatch")} /></div><button className="btn btn-dark" onClick={addManagedDriver} disabled={!manageName.trim() || busy}><Plus size={16} /> {t("addDriverH")}</button></div><ul className="mt-4 space-y-2">{hints.drivers.map((d) => (
  <li key={d.name} className="rounded-xl bg-[#f7f4ec] px-3 py-2">
    {editingDriver === d.name ? (
      <div className="space-y-2"><p className="text-sm font-extrabold">{t("renameDriverH")}: <span className="[overflow-wrap:anywhere]">{d.name}</span></p><p className="text-xs text-[var(--muted)]">{t("renameDriverNote")}</p><label><span className="label">{t("newName")}</span><input className="field" value={renameName} onChange={(e) => setRenameName(e.target.value)} placeholder={t("newName")} /></label><label><span className="label">{t("phone")}</span><input className="field" type="tel" value={renamePhone} onChange={(e) => setRenamePhone(e.target.value)} placeholder={t("phone")} /></label><div><span className="label">{t("driverPlate")}</span><NameAutocomplete value={renamePlate} onChange={setRenamePlate} names={hints.plates} placeholder={t("plate")} ariaLabel={t("driverPlate")} hint={t("typeToFind")} emptyText={t("noMatch")} /></div><div className="flex gap-2"><button className="btn btn-dark" onClick={saveRenameDriver} disabled={!renameName.trim() || busy}>{t("save")}</button><button className="btn btn-ghost" onClick={() => { setEditingDriver(null); setRenameName(""); setRenamePhone(""); setRenamePlate(""); }}>{t("cancel")}</button></div></div>
    ) : confirmDeleteDriver === d.name ? (
      <div className="space-y-2"><p className="font-extrabold">{t("deleteDriverQ")}</p><p className="text-sm text-[var(--muted)]">{t("deleteDriverNote")}</p><p className="font-semibold [overflow-wrap:anywhere]">{d.name}</p><div className="flex gap-2"><button className="btn btn-dark" onClick={() => removeManagedDriver(d.name)} disabled={busy}>{t("yesDelete")}</button><button className="btn btn-ghost" onClick={() => setConfirmDeleteDriver(null)}>{t("keep")}</button></div></div>
    ) : (
      <div className="flex items-center justify-between gap-2"><span className="min-w-0"><span className="font-semibold [overflow-wrap:anywhere]">{d.name}</span>{d.phone && <span className="block text-sm text-[var(--muted)]">{d.phone}</span>}{d.plate && <span className="mono block text-sm font-semibold uppercase">{d.plate}</span>}</span><span className="flex shrink-0 gap-1"><button className="p-1 text-[var(--muted)]" onClick={() => { setEmployerPerson(d.name); document.getElementById("per-person")?.scrollIntoView(); }} aria-label={`${t("viewTripsFor")} ${d.name}`} title={t("viewTripsFor")}><Truck size={16} /></button><button className="p-1 text-[var(--muted)]" onClick={() => { setEditingDriver(d.name); setRenameName(d.name); setRenamePhone(d.phone); setRenamePlate(d.plate); setConfirmDeleteDriver(null); }} aria-label={`${t("editName")} ${d.name}`} title={t("editName")}><Pencil size={16} /></button><button className="p-1 text-[var(--muted)]" onClick={() => { setConfirmDeleteDriver(d.name); setEditingDriver(null); }} aria-label={`${t("delete")} ${d.name}`} title={t("delete")}><X size={16} /></button></span></div>
    )}
  </li>
))}</ul></div><div><h3 className="text-base font-extrabold">{t("addPlateH")}</h3><div className="mt-3 space-y-3"><label><span className="label">{t("plate")}</span><input className="field uppercase" value={managePlate} onChange={(e) => setManagePlate(e.target.value)} placeholder={t("plate")} /></label><button className="btn btn-dark" onClick={addManagedPlate} disabled={!managePlate.trim() || busy}><Plus size={16} /> {t("addPlateH")}</button></div><ul className="mt-4 space-y-2">{hints.plates.map((p) => <li key={p} className="flex items-center justify-between gap-2 rounded-xl bg-[#f7f4ec] px-3 py-2"><span className="mono font-semibold uppercase [overflow-wrap:anywhere]">{p}</span><button className="shrink-0 p-1 text-[var(--muted)]" onClick={() => removeManagedPlate(p)} aria-label={`${t("delete")} ${p}`}><X size={16} /></button></li>)}</ul></div><div><h3 className="text-base font-extrabold">{t("addClientH")}</h3><div className="mt-3 space-y-3"><label><span className="label">{t("client")}</span><input className="field" value={manageClient} onChange={(e) => setManageClient(e.target.value)} placeholder={t("clientPh")} onKeyDown={(e) => { if (e.key === "Enter") addManagedClient(); }} /></label><button className="btn btn-dark" onClick={addManagedClient} disabled={!manageClient.trim() || busy}><Plus size={16} /> {t("addClientH")}</button></div><ul className="mt-4 space-y-2">{hints.clients.map((c) => (<li key={c} className="rounded-xl bg-[#f7f4ec] px-3 py-2">{confirmDeleteClient === c ? (<div className="space-y-2"><p className="font-extrabold">{t("deleteClientQ")}</p><p className="text-sm text-[var(--muted)]">{t("deleteClientNote")}</p><p className="font-semibold [overflow-wrap:anywhere]">{c}</p><div className="flex gap-2"><button className="btn btn-dark" onClick={() => removeManagedClient(c)} disabled={busy}>{t("yesDelete")}</button><button className="btn btn-ghost" onClick={() => setConfirmDeleteClient(null)}>{t("keep")}</button></div></div>) : (<div className="flex items-center justify-between gap-2"><span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{c}</span><button className="shrink-0 p-1 text-[var(--muted)]" onClick={() => setConfirmDeleteClient(c)} aria-label={`${t("delete")} ${c}`} title={t("delete")}><X size={16} /></button></div>)}</li>))}</ul></div></div>)}
              </section>
            )}
            {isEmployer && (
              <section aria-label={t("locationsH")} className="card mt-5 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="flex flex-wrap items-center gap-2 text-xl font-black">{t("locationsH")}<span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-extrabold text-emerald-900"><span className="h-2 w-2 rounded-full bg-emerald-600" aria-hidden="true" />{t("locationsLive")}</span></h2><p className="mt-1 text-sm text-[var(--muted)]">{t("locationsDesc")}</p><p className="mt-1 text-sm font-medium">{t("singleDriverNote")}</p><p className="mt-1 text-sm text-[var(--muted)]">{t("locationsMapNote")}</p><div className="mt-2 rounded-xl bg-[#eef6fb] px-3 py-2 text-sm"><p className="font-extrabold">{t("precisionH")}</p><p className="mt-1 text-[var(--muted)]">{t("precisionText")}</p></div>{lastRefreshAt && <p className="mt-1 text-sm text-[var(--muted)]">{t("locationsUpdated")}: {fmtDateTime(lastRefreshAt.toISOString())}</p>}</div><div className="flex flex-wrap gap-2"><button className="btn btn-ghost" onClick={() => load(session)}>{t("locationsRefreshNow")}</button><button className="btn btn-ghost" onClick={() => setLiveRefresh((v) => !v)} aria-pressed={liveRefresh}>{liveRefresh ? t("locationsAutoOn") : t("locationsAutoOff")}</button></div></div>
                <LiveLocationsMap t={t} fmtDateTime={fmtDateTime} timeAgo={timeAgo} locations={driverLocationsWithTrip} onSelectTrip={(tripId) => { setSelectedId(tripId); setShowCompletedOverview(false); }} onNewTrip={(name) => openNewForPerson(name)} />
                {null}
              </section>
            )}
            {notice && <div role="status" className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium"><span>{notice}</span><button className="font-bold" onClick={() => setNotice("")} aria-label={t("closeNotice")}><X size={16} /></button></div>}
            {formError && <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm"><TriangleAlert size={18} className="mt-0.5 shrink-0 text-[var(--danger)]" /> <span className="[overflow-wrap:anywhere]">{formError}</span></div>}
            {showCompletedOverview && (
              <section aria-label={t("completedOver")} className="card mt-5 p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-black">{t("completedOver")}</h2><p className="mt-1 text-sm text-[var(--muted)]">{t("completedDesc")}</p></div><button className="btn btn-ghost" onClick={() => setShowCompletedOverview(false)}>{t("back")}</button></div>
                {visibleTrips.filter((tt) => tt.completedAt).length === 0 ? <p className="mt-4 text-sm text-[var(--muted)]">{t("noCompleted")}</p> : (<ul className="mt-4 space-y-2">{visibleTrips.filter((tt) => tt.completedAt).map((tt) => (<li key={tt.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#f7f4ec] px-3 py-2"><button className="min-w-0 text-left font-bold" onClick={() => { setSelectedId(tt.id); setShowCompletedOverview(false); }}>Rit {tt.tripNumber} · <span className="[overflow-wrap:anywhere]">{tt.driver}</span> · <span className="mono uppercase">{tt.plate}</span>{tt.client ? ` · ${tt.client}` : ""}</button><label className="flex items-center gap-2 text-sm"><span className="text-[var(--muted)]">{t("date")}</span><input type="date" className="field !w-auto" value={tt.tripDate} onChange={(e) => changeTripDate(tt.id, e.target.value)} disabled={busy} /></label></li>))}</ul>)}
              </section>
            )}
            <div className="mt-4 flex flex-wrap gap-2"><button className="btn btn-ghost" onClick={() => setShowCompletedOverview(true)}>{t("viewCompleted")}</button></div>
            <section aria-label={t("filters")} className="mt-5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-extrabold">{t("filters")}</h2><button className="btn btn-ghost !px-3 !py-2 text-sm" onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}>{showFilters ? t("hideFilters") : t("showFilters")} <ChevronDown size={16} className={showFilters ? "rotate-180" : ""} /></button></div>
              {showFilters && (<div className="mt-3 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {isEmployer && <div><span className="label">{t("searchDriver")}</span><NameAutocomplete value={qDriver} onChange={setQDriver} names={hints.drivers.map((d) => d.name)} placeholder={t("searchDriver")} ariaLabel={t("searchDriver")} hint={t("typeToFindName")} emptyText={t("noNameFound")} /></div>}
                <div><span className="label flex items-center gap-1"><Search size={13} className="shrink-0" />{t("searchClient")}</span><NameAutocomplete value={qClient} onChange={setQClient} names={hints.clients} placeholder={t("clientPh")} ariaLabel={t("searchClient")} hint={t("typeToFind")} emptyText={t("noMatch")} /></div>
                <label><span className="label">{t("date")}</span><input type="date" className="field" value={qDate} onChange={(e) => setQDate(e.target.value)} /></label>
                <div><span className="label">{t("plate")}</span><NameAutocomplete value={qPlate} onChange={setQPlate} names={hints.plates} placeholder={t("plate")} ariaLabel={t("plate")} hint={t("typeToFind")} emptyText={t("noMatch")} /></div>
                <div><span className="label">{t("tripF")}</span><Dropdown value={qTripStatus} options={[{ value: "alle", label: `${t("all")} ${t("tripsE").toLowerCase()}` }, { value: "open", label: t("open") }, { value: "afgehandeld", label: t("done") }, { value: "te-factureren", label: t("toInvF") }]} onChange={(v) => setQTripStatus(v)} ariaLabel={t("tripF")} /></div>
                {isEmployer && <div><span className="label">{t("invoiceF")}</span><Dropdown value={qStatus} options={[{ value: "alle", label: `${t("all")} ${t("invoiceF").toLowerCase()}` }, { value: "open", label: t("statusOpen") }, { value: "verstuurd", label: t("statusSent") }, { value: "betaald", label: t("statusPaid") }, { value: "zonder", label: t("noInv") }]} onChange={(v) => setQStatus(v)} ariaLabel={t("invoiceF")} /></div>}
                <div><span className="label">{t("sortLabel")}</span><Dropdown value={sortBy} options={[{ value: "datum", label: t("sortDate") }, { value: "datum-asc", label: t("sortDateAsc") }, { value: "client-asc", label: t("sortClientAsc") }, { value: "client-desc", label: t("sortClientDesc") }, { value: "driver", label: t("sortDriver") }]} onChange={(v) => setSortBy(v)} ariaLabel={t("sortLabel")} /></div>
              </div>
              
              
              {(qDriver || qClient || qDate || qPlate || qStatus !== "alle" || qTripStatus !== "alle") && <button className="mt-3 text-sm font-bold underline" onClick={() => { setQDriver(""); setQClient(""); setQDate(""); setQPlate(""); setQStatus("alle"); setQTripStatus("alle"); setSortBy("datum"); }}>{t("clear")}</button>}
              </div>)}
            </section>
            {loading ? <p className="mt-10 text-center text-[var(--muted)]">{t("loading")}</p> : loadError ? <div className="mt-10 text-center"><p className="text-[var(--danger)]">{loadError}</p><button className="btn btn-dark mt-3" onClick={() => load(session)}>{t("retry")}</button></div> : (
              <div className="mt-5 grid items-start gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
                <section aria-label="Rittenlijst" className="space-y-3">
                  {filtered.length === 0 ? <div className="card p-5"><p className="font-bold">{isDriver ? t("noTripsD") : t("noTrips")}</p><p className="mt-1 text-sm text-[var(--muted)]">{isDriver ? t("noTripsD") : t("noTrips")}</p><button className="btn btn-primary mt-4" onClick={openNew}><Plus size={17} /> {t("newTrip")} {nextTripNumber}</button></div> : filtered.map((tt) => (
                    <div key={tt.id} className={`trip-row flex items-start gap-3 ${selectedId === tt.id ? "active" : ""}`}>
                      <label className="flex shrink-0 flex-col items-center gap-1 pt-1"><input type="checkbox" className="h-6 w-6 accent-[#0a6a33]" checked={!!tt.completedAt} onChange={(e) => toggleCompleted(tt, e.target.checked)} aria-label={`${t("completeCheck")} — Rit ${tt.tripNumber}`} disabled={busy} /><span className="text-[10px] font-bold uppercase text-[var(--muted)]">✓</span></label>
                      <button className="min-w-0 flex-1 text-left" onClick={() => setSelectedId(tt.id)} aria-pressed={selectedId === tt.id}>
                        <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="mono text-xs text-[var(--muted)]">Rit {tt.tripNumber} · {fmtDate(tt.tripDate)}</p><p className="mt-1 truncate text-lg font-extrabold">{tt.driver || t("unassigned")}</p><p className="mono mt-0.5 text-sm font-semibold uppercase">{tt.plate || t("noPlate")}</p>{tt.plate && (tt.plateConfirmed ? <p className="mt-0.5 text-xs font-bold text-[#0a6a33]">{t("plateConfirmedBy")} {tt.plateConfirmedBy}</p> : <p className="mt-0.5 text-xs font-bold text-amber-900">{t("plateWaiting")}</p>)}{tt.client && <p className="mt-1 text-sm font-bold text-[var(--accent-dark)]">{t("client")}: {tt.client}</p>}{(tt.contactName || tt.contactPhone) && <p className="mt-1 text-sm text-[var(--ink)] [overflow-wrap:anywhere]">{t("contactPerson")}: {tt.contactName}{tt.contactName && tt.contactPhone ? " · " : ""}{tt.contactPhone}</p>}{isEmployer && tt.assignedDriver && tt.assignedDriver !== tt.driver && <p className="mt-1 text-sm text-[var(--muted)]">{t("linked")} {tt.assignedDriver}</p>}</div><span className="flex flex-col items-end gap-1">{tt.completedAt ? <span className="pill pill-paid">{t("done")}</span> : <span className="pill pill-none">{t("open")}</span>}{isEmployer && (tt.invoice ? <span className="pill pill-open">{invoiceLabel[tt.invoice.status]}</span> : <span className="pill pill-none">{t("noInv")}</span>)}</span></div>
                        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-[var(--muted)]"><span>{tt.stops.length} {tt.stops.length === 1 ? t("stop") : t("stopsPl")}</span><span>{tt.comments.length} {tt.comments.length === 1 ? t("remark") : t("remarks")}</span><span>{(tt.signatures ?? []).length} {t("signatureCount")}</span><span>{tt.documents.length} {t("docs").toLowerCase()}</span>{isEmployer && <span className="font-semibold text-[var(--ink)]">{tt.invoice ? fmtMoney(tt.invoice.amountCents) : "—"}</span>}</div>
                      </button>
                    </div>
                  ))}
                </section>
                <section id="trip-detail" aria-label="Ritdetail" className="min-w-0">
                  {!selectedVisible ? <div className="card p-6"><p className="font-bold">{t("chooseTrip")}</p><p className="mt-1 text-sm text-[var(--muted)]">{t("chooseTripD")}</p></div> : (
                    <article className="card">
                      <div className="border-b border-[var(--line)] p-5 sm:p-6">
                        <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="mono flex items-center gap-2 text-sm text-[var(--muted)]"><Calendar size={15} /> Rit {selectedVisible.tripNumber} · {fmtDate(selectedVisible.tripDate)}</p><h2 className="mt-2 text-[clamp(1.6rem,4vw,2.4rem)] font-black leading-none [overflow-wrap:anywhere]">{selectedVisible.driver || t("unassigned")}</h2><p className="mono mt-2 text-lg font-semibold uppercase tracking-wide">{selectedVisible.plate || t("noPlate")}</p>
                        {selectedVisible.plate && selectedVisible.plateConfirmed ? <p className="mt-2 inline-flex items-center gap-2 rounded-full bg-[#dcefe2] px-3 py-1 text-sm font-bold text-[#0a6a33]"><CheckCircle2 size={16} /> {t("plateConfirmedBy")} {selectedVisible.plateConfirmedBy}{selectedVisible.plateConfirmedAt ? ` · ${fmtDateTime(selectedVisible.plateConfirmedAt)}` : ""}</p> : isDriver ? (
                          <div className="mt-3 rounded-2xl border border-amber-300 bg-amber-50 p-4"><p className="text-sm font-extrabold">{t("plateConfirm")}</p><p className="mt-1 text-sm text-amber-900">{selectedVisible.plate ? t("plateCorrect") : t("plateRequired")}</p><div className="mt-3"><span className="label">{t("plate")}</span><NameAutocomplete value={confirmPlateInput} onChange={setConfirmPlateInput} names={hints.plates} placeholder={t("plate")} ariaLabel={t("plate")} hint={t("typeToFind")} emptyText={t("noMatch")} /></div><button className="btn btn-dark mt-3" onClick={confirmPlate} disabled={!confirmPlateInput.trim() || busy}><CheckCircle2 size={17} /> {t("plateConfirm")}</button></div>
                        ) : <p className="mt-2 text-sm font-medium text-amber-900">{t("plateWaiting")}</p>}
                        {isEmployer && <label className="mt-4 block max-w-[220px]"><span className="label">{t("changeDate")}</span><input type="date" className="field" value={selectedVisible.tripDate} onChange={(e) => changeTripDate(selectedVisible.id, e.target.value)} disabled={busy} /></label>}<p className="mt-2 text-sm font-bold text-[var(--accent-dark)]">{t("client")}: {selectedVisible.client || t("noClient")}</p><p className="mt-1 text-sm [overflow-wrap:anywhere]"><strong>{t("contactPerson")}:</strong> {selectedVisible.contactName || selectedVisible.contactPhone ? <>{selectedVisible.contactName}{selectedVisible.contactName && selectedVisible.contactPhone ? " · " : ""}{selectedVisible.contactPhone}</> : t("noContact")}</p><p className="mt-2 flex items-center gap-2 text-sm"><User size={15} /> {t("linked")} <strong className="[overflow-wrap:anywhere]">{selectedVisible.assignedDriver || selectedVisible.driver || t("unassigned")}</strong></p>{selectedVisible.completedAt ? <p className="mt-2 inline-flex items-center gap-2 rounded-full bg-[#dcefe2] px-3 py-1 text-sm font-bold text-[#0a6a33]"><CheckCircle2 size={16} /> {t("done")}{selectedVisible.completedBy ? ` · ${selectedVisible.completedBy}` : ""}{selectedVisible.completedAt ? ` · ${fmtDateTime(selectedVisible.completedAt)}` : ""}</p> : <p className="mt-2 text-sm text-[var(--muted)]">{t("stillOpen")}</p>}</div>
                          <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:flex-wrap">{isDriver && <button className={`btn ${isSharingLocation ? "btn-dark" : "btn-ghost"}`} onClick={toggleLocationSharing} disabled={busy}><MapPin size={17} /> {isSharingLocation ? t("shareOff") : t("shareOn")}</button>}<button className={`btn ${selectedVisible.completedAt ? "btn-ghost" : "btn-dark"}`} onClick={() => toggleCompleted()} disabled={busy}><CheckCircle2 size={17} /> {selectedVisible.completedAt ? t("reopen") : t("complete")}</button>{isEmployer && (!confirmDelete ? <button className="btn btn-ghost" onClick={() => setConfirmDelete(true)}><Trash2 size={17} /> {t("delete")}</button> : <span className="flex flex-col gap-2 sm:flex-row"><button className="btn btn-dark" onClick={doDeleteTrip} disabled={busy}>{t("yesDelete")}</button><button className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>{t("keep")}</button></span>)}</div></div>
                        <div className={`mt-4 rounded-2xl border p-4 ${selectedVisible.completedAt ? "border-emerald-200 bg-emerald-50" : "border-amber-300 bg-amber-50"}`}>
                          <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" className="mt-0.5 h-7 w-7 shrink-0 accent-[#0a6a33]" checked={!!selectedVisible.completedAt} onChange={(e) => toggleCompleted(selectedVisible, e.target.checked)} disabled={busy} /><span><span className="block text-base font-extrabold">{t("completeCheck")}</span>{!selectedVisible.completedAt && <span className="mt-1 flex items-start gap-2 text-sm font-medium text-amber-900"><TriangleAlert size={16} className="mt-0.5 shrink-0" />{t("completeReminder")}</span>}</span></label>
                        </div>
                        <div className="mt-4 flex flex-wrap items-end gap-2"><div className="min-w-[220px] flex-1"><span className="label">{t("client")}</span><NameAutocomplete value={editClient} onChange={setEditClient} names={hints.clients} placeholder={t("clientPh")} ariaLabel={t("client")} hint={t("typeToFind")} emptyText={t("noMatch")} /></div><button className="btn btn-dark" onClick={saveClient} disabled={busy}>{t("save")}</button></div>
                        <div className="mt-4 rounded-2xl border border-[var(--line)] bg-[#f7f4ec] p-4"><p className="text-sm font-extrabold">{t("contactPerson")}</p><div className="mt-3 grid gap-3 sm:grid-cols-2"><label><span className="label">{t("contactName")}</span><input className="field" value={editContactName} onChange={(e) => setEditContactName(e.target.value)} placeholder={t("contactName")} autoComplete="off" /></label><label><span className="label">{t("contactPhone")}</span><input className="field" type="tel" value={editContactPhone} onChange={(e) => setEditContactPhone(e.target.value)} placeholder={t("contactPhone")} autoComplete="off" /></label></div><button className="btn btn-dark mt-3" onClick={saveContact} disabled={busy}>{t("saveContact")}</button></div>
                        {isEmployer && <div className="mt-4 rounded-2xl border border-[var(--line)] bg-[#f7f4ec] p-4"><p className="text-sm font-extrabold">{t("editDetails")}</p><div className="mt-3 grid gap-3 sm:grid-cols-3"><label><span className="label">{t("tripNumber")}</span><input className="field" inputMode="numeric" value={editTripNumber} onChange={(e) => setEditTripNumber(e.target.value)} /></label><div><span className="label">{t("driver")}</span><NameAutocomplete value={editDriver} onChange={setEditDriver} names={hints.drivers.map((d) => d.name)} placeholder={t("name")} ariaLabel={t("driver")} hint={t("typeToFindName")} emptyText={t("noNameFound")} /></div><div><span className="label">{t("plate")}</span><NameAutocomplete value={editPlate} onChange={setEditPlate} names={hints.plates} placeholder={t("plate")} ariaLabel={t("plate")} hint={t("typeToFind")} emptyText={t("noMatch")} /></div></div><button className="btn btn-dark mt-3" onClick={saveTripDetails} disabled={busy}>{t("saveDetails")}</button></div>}
                        {isSharingLocation && <p className="mt-4 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-medium">{t("locForDriver")}</p>}
                        {sharingError && <p role="alert" className="mt-3 text-sm text-[var(--danger)]">{sharingError}</p>}
                        {selectedVisible.locationLat !== null && selectedVisible.locationLng !== null && <p className="mt-4 rounded-xl bg-[#eef6fb] px-3 py-2 text-sm"><strong>{t("lastLoc")}</strong> {selectedVisible.locationAt && <span className="text-[var(--muted)]">{timeAgo(selectedVisible.locationAt)} · {fmtDateTime(selectedVisible.locationAt)}</span>}<span className="block text-[var(--muted)]">{t("lastLocNote")}</span></p>}
                      </div>
                      <div className="grid gap-6 p-5 sm:p-6 xl:grid-cols-2">
                        <div><h3 className="flex items-center gap-2 text-base font-extrabold"><Truck size={18} /> {t("stops")}</h3>{selectedVisible.stops.length === 0 ? <p className="mt-3 text-sm text-[var(--muted)]">{t("noStops")}</p> : <ol className="mt-3 space-y-2">{selectedVisible.stops.map((s, i) => <li key={s.id} className="flex items-start justify-between gap-2 rounded-xl bg-[#f7f4ec] px-3 py-2"><span><span className="mono mr-2 text-xs font-bold">{String(i + 1).padStart(2, "0")}</span><span className="font-semibold [overflow-wrap:anywhere]">{s.place}</span>{s.note && <span className="block text-sm text-[var(--muted)] [overflow-wrap:anywhere]">{s.note}</span>}</span>{isEmployer && <button className="shrink-0 p-1 text-[var(--muted)]" onClick={() => removeStop(s.id)} aria-label={`${t("delete")} ${s.place}`}><X size={16} /></button>}</li>)}</ol>}<div className="mt-4 space-y-3 border-t border-dashed border-[var(--line)] pt-4"><label><span className="label">{t("newStop")}</span><input className="field" value={stopPlace} onChange={(e) => setStopPlace(e.target.value)} placeholder={t("newStop")} /></label><input className="field" value={stopNote} onChange={(e) => setStopNote(e.target.value)} placeholder={t("stopNote")} /><button className="btn btn-ghost" onClick={addStop} disabled={!stopPlace.trim() || busy}><Plus size={16} /> {t("addStop")}</button></div></div>
                        <div><h3 className="flex items-center gap-2 text-base font-extrabold"><MessageSquare size={18} /> {t("comments")}</h3>{selectedVisible.comments.length === 0 ? <p className="mt-3 text-sm text-[var(--muted)]">{t("noComments")}</p> : <ul className="mt-3 space-y-2">{selectedVisible.comments.map((c) => <li key={c.id} className="flex items-start justify-between gap-2 rounded-xl bg-[#eef6fb] px-3 py-2"><span><span className="font-semibold [overflow-wrap:anywhere]">{c.authorName}</span><span className="block text-sm [overflow-wrap:anywhere]">{c.text}</span><span className="block text-xs text-[var(--muted)]">{fmtDateTime(c.createdAt)}</span></span>{isEmployer && <button className="shrink-0 p-1 text-[var(--muted)]" onClick={() => removeComment(c.id)} aria-label={t("delete")}><X size={16} /></button>}</li>)}</ul>}<div className="mt-4 space-y-3 border-t border-dashed border-[var(--line)] pt-4"><label><span className="label">{t("newComment")}</span><textarea className="field" rows={2} value={commentText} onChange={(e) => setCommentText(e.target.value)} placeholder={t("newComment")} /></label><button className="btn btn-ghost" onClick={addComment} disabled={!commentText.trim() || busy}><Plus size={16} /> {t("addComment")}</button></div></div>
                        {isEmployer && (<div><h3 className="flex items-center gap-2 text-base font-extrabold"><TriangleAlert size={18} /> {t("fines")}</h3>{selectedVisible.fines.length === 0 ? <p className="mt-3 text-sm text-[var(--muted)]">{t("noFines")}</p> : <ul className="mt-3 space-y-2">{selectedVisible.fines.map((f) => <li key={f.id} className="flex items-start justify-between gap-2 rounded-xl bg-[#fdf0ee] px-3 py-2"><span><span className="font-semibold [overflow-wrap:anywhere]">{f.description}</span><span className="block text-sm text-[var(--muted)]">{f.fineDate ? fmtDate(f.fineDate) : t("noDate")} · <span className="mono font-semibold text-[var(--ink)]">{fmtMoney(f.amountCents)}</span></span></span><button className="shrink-0 p-1 text-[var(--muted)]" onClick={() => removeFine(f.id)} aria-label={`${t("delete")} ${f.description}`}><X size={16} /></button></li>)}</ul>}{selectedVisible.fines.length > 0 && <p className="mt-2 text-sm"><strong>{t("totalFines")}</strong> <span className="mono">{fmtMoney(fineTotal)}</span></p>}<div className="mt-4 grid gap-3 border-t border-dashed border-[var(--line)] pt-4 sm:grid-cols-2"><label className="sm:col-span-2"><span className="label">{t("fineDesc")}</span><input className="field" value={fineDesc} onChange={(e) => setFineDesc(e.target.value)} placeholder={t("fineDesc")} /></label><label><span className="label">{t("amount")}</span><input className="field" inputMode="decimal" value={fineAmount} onChange={(e) => setFineAmount(e.target.value)} placeholder="0,00" /></label><label><span className="label">{t("fineDate")}</span><input type="date" className="field" value={fineDate} onChange={(e) => setFineDate(e.target.value)} /></label><button className="btn btn-ghost sm:col-span-2 justify-self-start" onClick={addFine} disabled={!fineDesc.trim() || !fineAmount || busy}><Plus size={16} /> {t("addFine")}</button></div></div>)}
                        {isEmployer && (<div className="rounded-2xl border border-[var(--line)] bg-[#fffdf8] p-4"><h3 className="flex items-center gap-2 text-base font-extrabold"><FileText size={18} /> {t("invoiceH")}</h3>{selectedVisible.invoice ? <div className="mt-3 flex flex-wrap items-center gap-2"><span className={`pill ${selectedVisible.invoice.status === "betaald" ? "pill-paid" : "pill-open"}`}>{invoiceLabel[selectedVisible.invoice.status]}</span><span className="mono text-xl font-bold">{fmtMoney(selectedVisible.invoice.amountCents)}</span>{selectedVisible.invoice.reference && <span className="text-sm text-[var(--muted)] [overflow-wrap:anywhere]">{selectedVisible.invoice.reference}</span>}</div> : <p className="mt-3 text-sm text-[var(--muted)]">{t("invNoInv")}</p>}<div className="mt-4 space-y-3"><div className="grid gap-3 sm:grid-cols-2"><label><span className="label">{t("amount")}</span><input className="field" inputMode="decimal" value={invAmount} onChange={(e) => setInvAmount(e.target.value)} placeholder="0,00" /></label><label><span className="label">{t("reference")}</span><input className="field" value={invRef} onChange={(e) => setInvRef(e.target.value)} placeholder={t("reference")} /></label></div><div className="flex flex-col gap-2 sm:flex-row" role="group" aria-label={t("invoiceH")}><button className={`btn flex-1 ${invStatus === "open" ? "btn-dark" : "btn-ghost"}`} onClick={() => setInvStatus("open")}>{t("statusOpen")}</button><button className={`btn flex-1 ${invStatus === "verstuurd" ? "btn-dark" : "btn-ghost"}`} onClick={() => setInvStatus("verstuurd")}>{t("statusSent")}</button><button className={`btn flex-1 ${invStatus === "betaald" ? "btn-dark" : "btn-ghost"}`} onClick={() => setInvStatus("betaald")}>{t("statusPaid")}</button></div><div className="flex flex-wrap gap-2"><button className="btn btn-primary" onClick={saveInvoice} disabled={!invAmount || busy}>{t("saveInv")}</button>{selectedVisible.invoice && <><button className="btn btn-ghost" onClick={() => setInvoiceQuick("verstuurd")} disabled={busy || selectedVisible.invoice.status === "verstuurd"}>{t("setSent")}</button><button className="btn btn-ghost" onClick={() => setInvoiceQuick("betaald")} disabled={busy || selectedVisible.invoice.status === "betaald"}>{t("setPaid")}</button><button className="btn btn-ghost" onClick={() => setInvoiceQuick("open")} disabled={busy || selectedVisible.invoice.status === "open"}>{t("setOpen")}</button></>}</div></div></div>)}
                        <div className="rounded-2xl border border-[var(--line)] bg-[#fffdf8] p-4"><h3 className="flex items-center gap-2 text-base font-extrabold"><Upload size={18} /> {t("docs")}</h3>{selectedVisible.documents.length === 0 ? <p className="mt-3 text-sm text-[var(--muted)]">{t("noDocs")}</p> : <ul className="mt-3 space-y-2">{selectedVisible.documents.map((d) => <li key={d.id} className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2"><button className="min-w-0 text-left font-semibold underline [overflow-wrap:anywhere]" onClick={() => openDoc(d.id)}>{d.fileName}</button>{isEmployer && <button className="shrink-0 p-1 text-[var(--muted)]" onClick={() => removeDoc(d.id)} aria-label={`${t("delete")} ${d.fileName}`}><X size={16} /></button>}</li>)}</ul>}<label className="mt-4 block"><span className="label">{t("chooseFile")}</span><input className="field" type="file" accept="image/*,.pdf,.doc,.docx,.xls,.xlsx" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} disabled={uploading} /></label>{uploading && <p className="mt-2 text-sm text-[var(--muted)]">{t("uploading")}</p>}</div>
                        <div className="rounded-2xl border border-[var(--line)] bg-[#fffdf8] p-4"><h3 className="flex items-center gap-2 text-base font-extrabold"><FileText size={18} /> {t("signatureH")}</h3><p className="mt-1 text-sm text-[var(--muted)]">{t("signatureDesc")}</p>{(selectedVisible.signatures ?? []).length === 0 ? <p className="mt-3 text-sm text-[var(--muted)]">{t("signatureNone")}</p> : <ul className="mt-3 space-y-2">{(selectedVisible.signatures ?? []).map((s) => <li key={s.id} className="rounded-xl bg-white px-3 py-2"><p className="font-bold [overflow-wrap:anywhere]">{s.customerName}</p>{s.note && <p className="text-sm [overflow-wrap:anywhere]">{s.note}</p>}<SignatureAddress sig={s} isEmployer={isEmployer} t={t} onSaved={(updated) => { setTrips((p) => p.map((tt) => tt.id === selectedVisible.id ? { ...tt, signatures: (tt.signatures ?? []).map((x) => x.id === updated.id ? updated : x) } : tt)); setNotice(t("signatureAddressSaved")); }} /><dl className="mt-1 space-y-0.5 text-sm"><div className="flex flex-wrap gap-x-2"><dt className="w-24 shrink-0 text-[var(--muted)]">{t("signatureTime")}:</dt><dd className="font-bold">{fmtTime(s.signedAt)}</dd></div><div className="flex flex-wrap gap-x-2"><dt className="w-24 shrink-0 text-[var(--muted)]">{t("date")}:</dt><dd className="font-bold">{fmtDate(s.signedAt.slice(0, 10))}</dd></div></dl>{s.latitude !== null && s.longitude !== null ? <><p className="mono text-sm">{t("signatureGps")}: {s.latitude.toFixed(5)}, {s.longitude.toFixed(5)}{s.accuracyMeters !== null ? ` · ${t("accuracyLabel")}: ± ${Math.round(s.accuracyMeters)} m` : ""}</p><a className="mt-1 inline-block text-sm font-bold underline" href={mapsDirectionsUrl({ label: s.customerName, lat: s.latitude, lng: s.longitude })} target="_blank" rel="noopener">Directions</a></> : <p className="text-sm text-[var(--muted)]">{t("signatureNoGps")}</p>}{session && <SignatureImage id={s.id} authorName={session.name} alt={`${t("signatureH")}: ${s.customerName}`} />}{isEmployer && <button className="mt-1 flex items-center gap-1 text-sm text-[var(--muted)]" onClick={() => removeSignature(s.id)} aria-label={`${t("delete")} ${s.customerName}`}><X size={16} /> {t("delete")}</button>}</li>)}</ul>}<div className="mt-4 space-y-3 border-t border-dashed border-[var(--line)] pt-4"><label><span className="label">{t("signatureName")}</span><input className="field" value={sigCustomer} onChange={(e) => setSigCustomer(e.target.value)} placeholder={t("signatureName")} autoComplete="off" /></label><label><span className="label">{t("signatureNote")}</span><input className="field" value={sigNote} onChange={(e) => setSigNote(e.target.value)} placeholder={t("signatureNote")} /></label>{signatureGated && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-900"><span>{!isSharingLocation ? t("gpsOffBanner") : sharingError || t("signatureGpsWaiting")}</span><button type="button" className="btn btn-dark shrink-0" onClick={toggleLocationSharing}><MapPin size={16} /> {t("shareOn")}</button></div>}<SignaturePad canvasRef={sigCanvasRef} hasStrokeRef={sigStrokeRef} onStroke={() => setSigHasStroke(sigStrokeRef.current)} clearLabel={t("signatureClear")} drawLabel={t("signatureDraw")} /><button className="btn btn-primary" onClick={saveSignature} disabled={!sigCustomer.trim() || !sigHasStroke || sigSaving}>{sigSaving ? t("signatureSaving") : t("signatureSave")}</button></div></div>
                        {isEmployer && (<div className="rounded-2xl border border-[var(--line)] bg-[#fffdf8] p-4"><h3 className="flex items-center gap-2 text-base font-extrabold"><MapPin size={18} /> {t("routeH")}</h3><p className="mt-1 text-sm text-[var(--muted)]">{t("routeDesc")}</p><p className="mt-1 text-sm text-[var(--muted)]">{t("routeEvery5")}</p>{!routeLoading && routePoints.length > 0 && <RouteMap t={t} fmtDateTime={fmtDateTime} points={routePoints} />}{routeLoading ? <p className="mt-3 text-sm text-[var(--muted)]">{t("loading")}</p> : routePoints.length === 0 ? <p className="mt-3 text-sm text-[var(--muted)]">{t("routeEmpty")}</p> : (<><div className="mt-3 rounded-xl bg-white px-3 py-2 text-sm"><p className="font-bold">{routePoints.length} {routePoints.length === 1 ? t("routePoint") : t("routePoints")} · {routePoints[0] && fmtDateTime(routePoints[0].recordedAt)} – {fmtDateTime(routePoints[routePoints.length - 1].recordedAt)}</p><p className="mt-1 text-[var(--muted)]">{t("routeDuration")}: {routeStats ? formatDuration(routeStats.durationMs) : "—"} · {t("routeDistance")}: {routeStats ? `${routeStats.totalKm.toFixed(1)} km` : "—"} · {t("routeMax")}: {routeStats ? `${Math.round(routeStats.max)} km/u` : "—"} · {t("routeAvg")}: {routeStats ? `${Math.round(routeStats.avg)} km/u` : "—"}</p></div><ol className="mt-3 max-h-64 space-y-1 overflow-y-auto">{routePoints.map((p, i) => <li key={p.id} className="flex flex-wrap justify-between gap-2 rounded-lg bg-white px-3 py-1.5 text-sm"><span>{i + 1}. {t("routePoint")} · {fmtDateTime(p.recordedAt)}{i > 0 && routeStats ? ` · +${formatDuration(new Date(p.recordedAt).getTime() - routeStats.start)} · ${(routeStats.cumulative[i] ?? 0).toFixed(1)} km` : ""}<span className="mono block text-[var(--muted)]">{p.latitude.toFixed(5)}, {p.longitude.toFixed(5)}</span></span><span className="mono font-semibold">{p.speedKmh === null ? t("noSpeed") : `${p.speedKmh} km/u`}</span></li>)}</ol></>)}</div>)}
                      </div>
                    </article>
                  )}
                </section>
              </div>
            )}
          </>
        )}
      </main>
      {showStartTrip !== null && session && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 pt-[max(1rem,var(--safe-area-inset-top))] pb-6"><div className="mx-auto flex min-h-full max-w-lg items-center justify-center px-4"><div className="card w-full p-6 shadow-2xl"><div className="flex items-start justify-between gap-3"><div><h2 className="text-2xl font-black">{t("startTripTitle")}</h2><p className="mt-1 text-sm text-[var(--muted)]">Rit {trips.find((tt) => tt.id === showStartTrip)?.tripNumber} · {trips.find((tt) => tt.id === showStartTrip) ? fmtDate(trips.find((tt) => tt.id === showStartTrip)!.tripDate) : ""} · {session.name}</p></div><button className="rounded-full border border-[var(--line)] p-2" onClick={() => setShowStartTrip(null)} aria-label={t("cancel")}><X size={18} /></button></div><p className="mt-3 text-sm text-[var(--muted)]">{t("startTripHint")}</p><div className="mt-5 space-y-4">
          <div><span className="label">{t("plate")}</span><NameAutocomplete value={startPlate} onChange={setStartPlate} names={hints.plates} placeholder={t("plate")} ariaLabel={t("plate")} hint={t("typeToFind")} emptyText={t("noMatch")} />{hints.plates.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{hints.plates.map((p) => (<button key={p} type="button" onClick={() => setStartPlate(p)} aria-pressed={startPlate.trim().toUpperCase() === p.toUpperCase()} className={`mono rounded-full border px-3 py-2 text-sm font-bold uppercase ${startPlate.trim().toUpperCase() === p.toUpperCase() ? "border-[var(--ink)] bg-[var(--ink)] text-white" : "border-[var(--line)] bg-white"}`}>{p}</button>))}</div>}{startPlate.trim() && !hints.plates.some((p) => p.toUpperCase() === startPlate.trim().toUpperCase()) && <button className="btn btn-ghost mt-2" onClick={() => addDriverPlate(startPlate)} disabled={busy}><Plus size={16} /> {startPlate.trim().toUpperCase()} — {t("addPlateBtn")}</button>}</div>
          <div><span className="label">{t("client")}</span><NameAutocomplete value={startClient} onChange={setStartClient} names={hints.clients} placeholder={t("clientPh")} ariaLabel={t("client")} hint={t("typeToFind")} emptyText={t("noMatch")} /></div>
          <div className="grid gap-3 sm:grid-cols-2"><label><span className="label">{t("contactName")}</span><input className="field" value={startContactName} onChange={(e) => setStartContactName(e.target.value)} placeholder={t("contactName")} autoComplete="off" /></label><label><span className="label">{t("contactPhone")}</span><input className="field" type="tel" value={startContactPhone} onChange={(e) => setStartContactPhone(e.target.value)} placeholder={t("contactPhone")} autoComplete="off" /></label></div>
          {startError && <p role="alert" className="text-sm text-[var(--danger)]">{startError}</p>}
          <div className="flex gap-2"><button className="btn btn-primary flex-1" onClick={doStartTrip} disabled={!startPlate.trim() || !startClient.trim() || !startContactName.trim() || !startContactPhone.trim() || busy}><Truck size={17} /> {t("startTrip")}</button><button className="btn btn-ghost" onClick={() => setShowStartTrip(null)}>{t("cancel")}</button></div>
        </div></div></div></div>
      )}
      {showNew && session && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 pt-[max(1rem,var(--safe-area-inset-top))] pb-6"><div className="mx-auto flex min-h-full max-w-lg items-center justify-center px-4"><div className="card w-full p-6 shadow-2xl"><div className="flex items-start justify-between gap-3"><div><h2 className="text-2xl font-black">{t("newTripT")} {nextTripNumber}</h2><p className="mt-1 text-sm text-[var(--muted)]">{t("client")}: {t("clientPh")}</p></div><button className="rounded-full border border-[var(--line)] p-2" onClick={() => setShowNew(false)} aria-label={t("cancel")}><X size={18} /></button></div><div className="mt-5 space-y-4">
          {isEmployer ? <div><span className="label">{t("driver")}</span><NameAutocomplete value={newDriver} onChange={setNewDriver} names={hints.drivers.map((d) => d.name)} placeholder={t("name")} ariaLabel={t("driver")} hint={t("typeToFindName")} emptyText={t("noNameFound")} /></div> : <p className="rounded-xl bg-[#f7f4ec] px-3 py-2 text-sm"><strong>{t("driver")}:</strong> {session.name}</p>}
          <div><span className="label">{t("plate")}</span><NameAutocomplete value={newPlate} onChange={setNewPlate} names={hints.plates} placeholder={t("plate")} ariaLabel={t("plate")} hint={t("typeToFind")} emptyText={t("noMatch")} /></div>{isEmployer ? <p className="text-sm text-[var(--muted)]">{t("plateOptional")}</p> : <p className="text-sm text-[var(--muted)]">{t("plateRequired")}</p>}
          <div><span className="label">{t("client")}</span><NameAutocomplete value={newClient} onChange={setNewClient} names={hints.clients} placeholder={t("clientPh")} ariaLabel={t("client")} hint={t("typeToFind")} emptyText={t("noMatch")} /></div>
          <div><span className="label">{t("contactPerson")}</span><div className="grid gap-3 sm:grid-cols-2"><label><span className="label">{t("contactName")}</span><input className="field" value={newContactName} onChange={(e) => setNewContactName(e.target.value)} placeholder={t("contactName")} autoComplete="off" /></label><label><span className="label">{t("contactPhone")}</span><input className="field" type="tel" value={newContactPhone} onChange={(e) => setNewContactPhone(e.target.value)} placeholder={t("contactPhone")} autoComplete="off" /></label></div></div>
          {isEmployer ? <label><span className="label">{t("date")}</span><input type="date" className="field" value={newDate} onChange={(e) => setNewDate(e.target.value)} /></label> : <p className="rounded-xl bg-[#f7f4ec] px-3 py-2 text-sm"><strong>{t("date")}:</strong> {fmtDate(newDate)}</p>}
          {formError && <p role="alert" className="text-sm text-[var(--danger)]">{formError}</p>}
          <div className="flex gap-2"><button className="btn btn-primary flex-1" onClick={createTrip} disabled={!newDate || busy || (isDriver && !newPlate.trim())}>{t("newTripT")} {nextTripNumber} {t("addTripB")}</button><button className="btn btn-ghost" onClick={() => setShowNew(false)}>{t("cancel")}</button></div>
        </div></div></div></div>
      )}
    </div>
  );
}
