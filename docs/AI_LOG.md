# Jurnal de colaborare cu AI

**Proiect:** Sistem de gestiune – Magazin mixt din mediul rural
**Curs:** Baze de date avansate (BD2)
**Student:** Chiriloaie Cosmin
**Asistent AI:** Claude (Anthropic)

## Cum am lucrat

Am pornit de la un magazin real dintr-un sat, pe care îl cunosc: se vinde la bucată și la kilogram, mulți clienți cumpără „pe caiet” și plătesc la pensie sau la salariu, marfa vine de la mai mulți furnizori, iar proprietarul vrea să știe ce se vinde și ce stă pe raft. Înainte de prima sesiune cu AI-ul aveam deja scrise fluxurile principale (vânzare, recepție, încasare datorie) și lista de rapoarte de care are nevoie proprietarul.

AI-ul l-am folosit ca pe un coleg de programare: eu descriam cerința și regulile magazinului, el propunea o implementare, eu o verificam în Supabase și în browser și ceream modificări. Fiecare sesiune de mai jos are: ce am cerut, ce a propus AI-ul și ce am păstrat sau am schimbat. Deciziile importante sunt argumentate separat în [`DECISION_LOG.md`](DECISION_LOG.md).

---

## Sesiunea 1 – Schema bazei de date (Etapa 1)

**Cerința mea:** schemă PostgreSQL pentru magazin, pornind de la fluxurile descrise: produse cu cod de bare (unele fără, cele la kg), categorii, clienți cu limită de credit, vânzări cu mai multe linii, 3 tipuri de utilizatori.

**Propunerea AI:** o schemă extinsă de ~14 tabele (furnizori, loturi cu dată de expirare, istoric prețuri, ajustări de stoc, roluri ca tabelă separată).

**Ce am decis:** am redus la 6 tabele de bază pentru prima predare (`users`, `categories`, `products`, `customers`, `sales`, `sale_items`). Loturile și istoricul de prețuri nu se folosesc în magazinul real, iar stocul îl țin ca coloană în `products` (vezi D-02, D-03). Am cerut în schimb constrângeri stricte: stoc și prețuri nenegative, unitate de măsură doar din `buc/kg/l/m`, vânzare pe credit doar cu client asociat.

**Verificare:** am rulat schema în Supabase SQL Editor și am încercat inserări invalide (stoc negativ, vânzare pe credit fără client) – toate respinse.

## Sesiunea 2 – Fixtures

**Cerința mea:** date de test realiste: 3 conturi (câte unul pe rol), produse tipice de sat (făină, zahăr, ulei, pâine, lactate, detergent), 4 clienți care cumpără pe caiet și un istoric de vânzări suficient cât să apară ceva în statistici.

**Propunerea AI:** script cu câteva vânzări fixe.

**Ce am decis:** am cerut 300 de vânzări generate pe ultimele 45 de zile, cu metode de plată amestecate, și **2 produse care nu se vând deloc**, ca să pot demonstra raportul „produse care stau pe raft”. Parolele din fixtures sunt hash-uri bcrypt reale, nu text.

## Sesiunea 3 – Extindere la 8 tabele

**Cerința mea:** după aprobarea primei etape, am cerut două fluxuri care lipseau: încasarea datoriilor de pe caiet și intrarea mărfii de la furnizor.

**Propunerea AI:** tabelele `credit_payments` și `stock_receipts`.

**Ce am decis:** am păstrat ambele. Am cerut ca soldul clientului să **nu fie o coloană stocată**, ci calculat (D-05), și ca recepția să actualizeze automat prețul de achiziție al produsului (pentru calculul profitului).

## Sesiunea 4 – API și pagini CRUD (Etapa 2)

**Cerința mea:** API REST în Node.js/Express și o interfață web simplă, cu pagini pe fluxurile din magazin: Casierie, Produse, Categorii, Recepții, Clienți & Caiet, Istoric vânzări, Rapoarte, Utilizatori.

**Propunerea AI:** câte un fișier de rute pe entitate și o aplicație web într-o singură pagină.

**Ce am decis:**
- Produsele care au fost vândute **nu se șterg fizic**, se dezactivează (D-06).
- Vânzările nu se editează și nu se șterg; se **anulează**, cu restaurarea stocului (D-07).
- În POS, căutarea merge și după cod de bare, și după nume (pentru produsele la kg fără cod).

**Verificare:** am parcurs fiecare pagină cu fiecare rol și am verificat în Supabase că datele se modifică corect.

## Sesiunea 5 – Vânzarea atomică și limita de credit

**Cerința mea:** o vânzare trebuie să scadă stocul tuturor produselor de pe bon sau a niciunuia; dacă e pe caiet, nu are voie să depășească limita clientului.

**Propunerea AI:** tranzacție PostgreSQL cu `SELECT ... FOR UPDATE` pe produse și pe client, verificarea stocului și a creditului disponibil din `v_customer_credit`, apoi inserarea bonului.

**Ce am decis:** am păstrat varianta și am adăugat `CHECK (stock >= 0)` ca a doua linie de apărare (D-08).

## Sesiunea 6 – Autentificare și roluri (Etapa 3)

**Cerința mea:** 3 roluri ca în magazin: proprietarul (admin), vânzătoarea de la tejghea și cel care primește marfa.

**Propunerea AI:** bcrypt pentru parole, JWT pentru sesiune, middleware de verificare a rolului.

**Ce am decis:** am stabilit eu matricea de permisiuni – de exemplu, vânzătorul poate încasa datorii dar nu poate șterge clienți, gestionarul nu are acces la casierie, iar anularea unei vânzări o poate face doar proprietarul (D-09, D-10).

## Sesiunea 7 – Indecși și load test (Etapa 4)

**Cerința mea:** să demonstrez cu planuri de execuție că indecșii ajută, nu doar să-i adaug.

**Propunerea AI:** indecși direct în `schema.sql`.

**Ce am decis:** schema rămâne doar cu cheile primare și `UNIQUE`; indecșii sunt într-un fișier separat (`sql/indexes.sql`), iar un script generează 20.000 de vânzări și compară `EXPLAIN ANALYZE` înainte și după (D-11). Pentru load test am cerut să fie pe API, cu cereri autentificate, nu direct pe baza de date (D-12).

**Rezultat:** vânzările din ultimele 7 zile 4,46 ms → 0,15 ms; load test pe Supabase cu 0 erori.

## Sesiunea 8 – Rapoarte (Etapa 5)

**Cerința mea:** cele 4 rapoarte de care are nevoie proprietarul: vânzări pe perioadă, profit pe produs, produse sub stocul minim, datorii pe caiet – în PDF, CSV și Excel.

**Propunerea AI:** `pdfkit` și `exceljs`, plus CSV generat manual.

**Ce am decis:** CSV-ul cu BOM UTF-8, pentru că fără el diacriticele apar greșit când proprietarul îl deschide în Excel.

## Sesiunea 9 – Fixtures automate la pornire

**Cerința mea:** datele de test să fie introduse automat la pornirea serviciului, cum cere enunțul.

**Propunerea AI:** la pornire serverul verifică dacă baza e goală și, dacă da, rulează schema și fixtures.

**Ce am decis:** comportament controlat din `.env` (`auto` / `always` / `off`), ca să nu pierd datele introduse manual la o repornire (D-04).

---

## Concluzie

AI-ul a accelerat mult scrierea codului repetitiv (rute CRUD, export PDF/Excel, scripturi de test), dar a propus de mai multe ori soluții mai complexe decât era nevoie. Modelul de date, regulile de business ale magazinului și verificarea fiecărei etape au rămas responsabilitatea mea.
