# Jurnal de utilizare AI în dezvoltarea proiectului

**Proiect:** Sistem de gestiune – Magazin mixt din mediul rural
**Curs:** Baze de date avansate (BD2)
**Asistent AI folosit:** Claude (Anthropic)
**Student:** Chiriloaie Cosmin

AI-ul a fost folosit ca asistent de programare: propuneri de structură, generare de cod, explicații și depanare. Deciziile de domeniu (ce face magazinul, ce reguli are, ce rapoarte contează), alegerea tehnologiilor, testarea în Supabase și verificarea fiecărei etape au fost făcute de mine.

---

## Etapa 0 – Tema

| Ce am cerut | Ce a propus AI-ul | Ce am decis eu |
|---|---|---|
| Idei de proiect pentru o aplicație de gestiune mai complexă decât minimul cerut | Mai multe domenii posibile (bibliotecă, service, magazin) | Am ales un **magazin mixt real dintr-un sat**, ca să modelez reguli reale: vânzare la kg, vânzare „pe caiet” (pe datorie), recepții de marfă |
| Ce tehnologii să folosesc | PostgreSQL + Node.js/Express sau Python | **PostgreSQL pe Supabase** + **Node.js** (văzut la laborator) |

## Etapa 1 – Modelare

| Ce am cerut | Ce a propus AI-ul | Ce am decis eu |
|---|---|---|
| Schema bazei de date pentru magazin | O primă variantă cu **14 tabele** (furnizori, loturi, istoric prețuri, ajustări de stoc etc.) | Prea complexă pentru termen – am redus la **6 tabele** (users, categories, products, customers, sales, sale_items), stocul ca coloană în `products` |
| Extinderea schemei după aprobarea profesorului | Tabele pentru încasări datorii și recepții | Am adăugat `credit_payments` și `stock_receipts` → **8 tabele** |
| Constrângeri corecte | `CHECK` pe prețuri/stoc ≥ 0, `CHECK` că o vânzare pe credit are client, `UNIQUE` pe cod de bare | Am păstrat toate; am verificat în Supabase că inserările invalide sunt respinse |
| Fixtures | Date demo + hash-uri bcrypt pentru cei 3 utilizatori | Am cerut 300 de vânzări pe 45 de zile și 2 produse nevândute, ca să se vadă rezultate în statistici |

## Etapa 2 – CRUD și interfață

| Ce am cerut | Ce a propus AI-ul | Ce am decis eu |
|---|---|---|
| API REST pentru toate entitățile | Rute Express separate pe entitate (`src/routes/*`) | Am păstrat structura |
| Ce se întâmplă cu ștergerea unui produs care are vânzări | Soft delete (`is_active = FALSE`) | Acceptat – istoricul vânzărilor trebuie păstrat |
| Vânzare atomică | Tranzacție cu `SELECT ... FOR UPDATE` pe produse, scădere stoc, inserare bon | Am testat vânzări simultane pe același produs – stocul nu devine negativ |
| Interfață web | Pagini: Dashboard, POS, Produse, Categorii, Recepții, Clienți & Caiet, Rapoarte, Utilizatori | Am ales paginile după fluxul real din magazin |

## Etapa 3 – Autentificare și roluri

| Ce am cerut | Ce a propus AI-ul | Ce am decis eu |
|---|---|---|
| Autentificare explicită | Parole cu **bcrypt**, sesiune cu **JWT** în cookie `HttpOnly` | Acceptat |
| Rolurile | `admin`, `vanzator`, `gestionar` + matrice de permisiuni | Am stabilit eu ce poate face fiecare (ex. doar adminul anulează vânzări) |

## Etapa 4 – Performanță

| Ce am cerut | Ce a propus AI-ul | Ce am decis eu |
|---|---|---|
| Cum demonstrez efectul indecșilor | Schema fără indecși suplimentari + `sql/indexes.sql` separat + script `benchmark.js` cu `EXPLAIN ANALYZE` înainte/după | Am generat 20.000 de vânzări (`seed-scale.js`) ca diferența să fie vizibilă |
| Load test pe API | Script Node cu cereri concurente autentificate, latențe p50/p95 | Am rulat pe Supabase: 0 erori, ~53 req/sec |
| Fixtures automate | Încărcare la pornirea serverului dacă BD e goală | Adăugat `src/db/bootstrap.js` |

## Etapa 5 – Rapoarte

| Ce am cerut | Ce a propus AI-ul | Ce am decis eu |
|---|---|---|
| Export PDF, CSV, Excel | `pdfkit`, `exceljs`, CSV cu BOM UTF-8 pentru diacritice | Am ales cele 4 rapoarte utile pentru proprietar: vânzări, profit pe produs, stoc minim, datorii |

---

## Probleme întâlnite și rezolvate cu ajutorul AI

- **Conexiune Supabase** – erori SSL/pooler; rezolvat cu `ssl: { rejectUnauthorized: false }` și connection string-ul din *Session Pooler*.
- **Diacritice în CSV deschis în Excel** – rezolvat adăugând BOM (`﻿`).
- **Calculul datoriilor** – prima variantă de view dubla sumele la JOIN; rescris cu CTE-uri separate în `v_customer_credit`.

## Ce am învățat

- Diferența dintre `Seq Scan` și `Index Scan` și când un index nu ajută (tabele mici).
- Indecși parțiali (`WHERE payment_method = 'credit'`).
- Tranzacții și blocări la nivel de rând (`FOR UPDATE`).
- Că AI-ul propune adesea mai mult decât e nevoie – trebuie filtrat și verificat.
