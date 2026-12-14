# Documentație Proiect – Baze de Date Avansate (BD2)
## Sistem de Gestiune pentru un Magazin Mixt din Mediul Rural

---

## Etapa 0 – Tema și Domeniul Problemei

Proiectul modelează și implementează sistemul informatic al unui **magazin mixt din mediul rural** („magazinul din sat”), unde fluxurile zilnice au particularități specifice:
1. **Vânzare rapidă la casă (POS)** atât la bucată (`buc`), cât și cântărit (`kg`, ex. telemea, salam) sau la volum/lungime (`l`, `m`), cu suport pentru coduri de bare sau selecție rapidă pentru produse vrac.
2. **Vânzare „pe caiet” (pe credit)** pentru sătenii cunoscuți: fiecare client are o **limită maximă de credit**, iar vânzările pe credit se pot înregistra doar dacă nu depășesc disponibilul rămas. Ulterior, clientul poate achita parțial sau integral datoria (`credit_payments`).
3. **Gestiunea stocurilor și aprovizionarea**: urmărirea stocului curent, alerte automate pentru produsele aflate sub `min_stock`, respectiv înregistrarea recepțiilor de marfă de la furnizori (`stock_receipts`).
4. **Separarea responsabilităților** între proprietar (`admin`), vânzător la tejghea (`vanzator`) și persoana responsabilă de marfă (`gestionar`).
5. **Analiză și raportare**: identificarea produselor cele mai vândute, a celor mai profitabile, dar și a stocului blocat (produse greu vandabile), cu export PDF, CSV și Excel.

---

## Etapa 1 – Modelare Bază de Date (8 Tabele, Relații, View-uri, Funcții, Fixtures)

Schema definită în `schema.sql` conține **8 tabele relaționale**, **3 view-uri** și **4 funcții SQL**:

```mermaid
erDiagram
    users ||--o{ sales : "inregistreaza"
    users ||--o{ credit_payments : "incaseaza"
    users ||--o{ stock_receipts : "receptioneaza"
    categories ||--o{ products : "contine"
    customers ||--o{ sales : "cumpara_pe_credit"
    customers ||--o{ credit_payments : "achita_datorie"
    sales ||--|{ sale_items : "contine"
    products ||--o{ sale_items : "este_vandut_in"
    products ||--o{ stock_receipts : "intra_prin"

    users {
        serial id PK
        varchar username UK
        varchar password_hash
        varchar full_name
        varchar role "admin | vanzator | gestionar"
        boolean is_active
    }
    categories {
        serial id PK
        varchar name UK
    }
    products {
        serial id PK
        varchar barcode UK
        varchar name
        int category_id FK
        varchar unit "buc | kg | l | m"
        numeric sale_price
        numeric purchase_price
        numeric vat_rate
        numeric stock
        numeric min_stock
        boolean is_active
    }
    customers {
        serial id PK
        varchar name
        varchar phone
        text address
        numeric credit_limit
    }
    sales {
        bigserial id PK
        int customer_id FK "NULL = anonim"
        int user_id FK
        timestamptz sold_at
        varchar payment_method "cash | card | credit"
        varchar status "completed | cancelled"
        numeric total
    }
    sale_items {
        bigserial id PK
        bigint sale_id FK
        int product_id FK
        numeric quantity
        numeric unit_price
        numeric vat_rate
    }
    credit_payments {
        bigserial id PK
        int customer_id FK
        int user_id FK
        numeric amount
        varchar payment_method "cash | card"
        timestamptz paid_at
    }
    stock_receipts {
        bigserial id PK
        int product_id FK
        int user_id FK
        varchar supplier_name
        varchar invoice_no
        numeric quantity
        numeric purchase_price
        timestamptz received_at
    }
```

### View-uri și Funcții SQL
- `v_low_stock`: afișează produsele active cu `stock < min_stock` și deficitul necesar pentru reaprovizionare.
- `v_customer_credit`: calculează prin CTE-uri separate totalul vânzărilor pe credit, totalul încasărilor din `credit_payments`, soldul rămas (`credit_total`) și creditul disponibil (`available_credit`).
- `v_daily_sales_summary`: agregare zilnică a vânzărilor defalcată pe `cash`, `card` și `credit`.
- `product_sales_stats(p_from, p_to)`: statistici pe produs (cantitate, încasări, profit) pe orice interval, incluzând și produsele cu 0 vânzări.
- `top_selling_products(p_days, p_limit)`, `slowest_selling_products(p_days, p_limit)`, `top_revenue_products(p_days, p_limit)`.

### Date inițiale (`fixtures.sql`)
Fixtures-urile sunt introduse **automat la pornirea serviciului**: `src/server.js` apelează `bootstrapDatabase()` (`src/db/bootstrap.js`) înainte de `app.listen()`. Dacă tabela `users` nu există sau este goală, se rulează `schema.sql` + `fixtures.sql`; dacă există deja date, nu se modifică nimic. Variabila `FIXTURES_ON_START` (`auto` / `always` / `off`) controlează comportamentul.

- **3 utilizatori** cu rolurile `admin`, `vanzator`, `gestionar` și hash-uri `bcrypt` reale.
- **6 categorii** și **15 produse** (incluzând produse la kg fără cod de bare și 2 produse nevândute pentru testarea `slowest_selling_products`).
- **4 clienți** cu limite de credit, **5 recepții de marfă**, **300 de vânzări** distribuite pe ultimele 45 de zile și **4 încasări pe caiet**.

---

## Etapa 2 – Operații CRUD și Descrierea Paginilor

Aplicația web (`public/`) comunică cu API-ul REST Express (`/api/*`) și acoperă toate operațiile CRUD, plus tranzacții atomice PostgreSQL:

| Pagină | Rută UI | Funcționalitate și Operații CRUD |
|---|---|---|
| **Autentificare** | `/login` | Formular de conectare (utilizator + parolă). Conturile de test pentru cele 3 roluri sunt în `UTILIZATORI.txt`. |
| **Dashboard** | `Dashboard` | KPI-uri (încasări azi/30 zile, datorii pe caiet, alerte stoc minim) + tabele din funcțiile PostgreSQL (`top_selling_products`, `top_revenue_products`, `slowest_selling_products`, `v_low_stock`). |
| **Casierie (POS)** | `Casierie (POS)` | Căutare produs după nume/cod bare, coș dinamic (`buc`/`kg`), selecție plată (`cash`, `card`, `credit`), validare limită credit client și scădere atomică a stocului cu `SELECT ... FOR UPDATE`. |
| **Istoric Vânzări** | `Istoric Vânzări` | Listare bonuri, vizualizare detalii (`sale_items`), anulare vânzare cu restaurarea automată a stocului în tranzacție (`admin`). |
| **Produse** | `Produse` | **Create / Read / Update / Delete** (arhivare automată `is_active = FALSE` dacă produsul are istoric de vânzări), filtrare după categorie, cod bare și stoc critic. |
| **Categorii** | `Categorii` | **Create / Read / Update / Delete** categorii cu numărare produse active. |
| **Recepții Marfă** | `Recepții Marfă` | Înregistrare intrări de marfă (`stock_receipts`) cu creștere atomică a stocului și actualizare `purchase_price`, plus ștergere cu reversare stoc (`admin`). |
| **Clienți & Caiet** | `Clienți & Caiet` | **Create / Read / Update / Delete** clienți, vizualizare sold din `v_customer_credit`, înregistrare încasare datorie (`credit_payments`) și istoric complet pe client. |
| **Rapoarte Export** | `Rapoarte Export` | Generare și descărcare instantă în formate **PDF**, **Excel (.xlsx)** și **CSV** pe interval selectabil. |
| **Utilizatori** | `Utilizatori` | **Create / Read / Update / Delete** conturi, schimbare rol, resetare parolă, activare/dezactivare (`admin`). |

---

## Etapa 3 – Autentificare și Roluri (RBAC)

- Parolele sunt stocate exclusiv ca hash-uri **bcrypt** (`bcryptjs`, cost 10) în coloana `users.password_hash`.
- La autentificare (`POST /api/auth/login`), serverul verifică hash-ul și emite un **JWT** semnat, transmis într-un cookie `HttpOnly` (`bd2_token`) și disponibil și ca `Bearer` token pentru clienți API/load test.
- Middleware-ul `requireAuth` verifică validitatea token-ului și starea `is_active = TRUE` în baza de date la fiecare cerere; `requireRole(...)` aplică matricea de permisiuni:

| Modul / Acțiune | `admin` | `vanzator` | `gestionar` |
|---|---|---|---|
| Dashboard & Rapoarte (PDF/CSV/Excel) | Da | Da | Da |
| Casierie (POS) – creare vânzare | Da | Da | Nu |
| Anulare vânzare (restaurare stoc) | Da | Nu | Nu |
| Clienți CRUD & Încasare datorii | Da (inclusiv Delete) | Da (fără Delete) | Nu |
| Produse & Categorii CRUD | Da | Doar citire Produse | Da |
| Recepții Marfă (`stock_receipts`) | Da (inclusiv Delete) | Nu | Da (fără Delete) |
| Administrare Utilizatori (`/api/users`) | Da | Nu | Nu |

---

## Etapa 4 – Performanță (Indecși, `EXPLAIN ANALYZE`, Load Test)

### Strategia de indexare (`sql/indexes.sql`)
`schema.sql` păstrează intenționat doar indecșii impliciți (`PRIMARY KEY` și `UNIQUE`) pentru a putea demonstra impactul optimizării. În `sql/indexes.sql` sunt definiți **10 indecși țintiți**:
- `idx_sales_sold_at` (`sales(sold_at DESC)`) — elimină `Seq Scan` la filtrările pe intervale de timp.
- `idx_sales_customer_credit` (index parțial pe `sales(customer_id) WHERE payment_method = 'credit' AND status = 'completed'`) — accelerează `v_customer_credit`.
- `idx_sale_items_sale_id` și `idx_sale_items_product_id` — accelerează join-urile pentru detalii bon și funcția `product_sales_stats()`.
- `idx_products_category_id` și `idx_products_active_low_stock` (index parțial) — pentru filtrări în catalog și `v_low_stock`.
- `idx_credit_payments_customer_id`, `idx_stock_receipts_product_id`, `idx_stock_receipts_received_at`, `idx_sales_user_id`.

### Metodologie verificare
1. **Generare volum mare**: `npm run db:scale` adaugă 20.000 de vânzări și 40.000 de linii `sale_items`.
2. **Comparație `EXPLAIN (ANALYZE, FORMAT JSON)`**: `npm run benchmark` măsoară timpii de execuție și tipul nodurilor din plan (`Seq Scan` vs `Index Scan` / `Nested Loop`) înainte și după `sql/indexes.sql`.
3. **Load Test HTTP**: `npm run loadtest` simulează cereri concurente autentificate pe rutele `/api/products`, `/api/reports/dashboard`, `/api/sales` și `/api/customers`, raportând throughput (`req/sec`), rata de erori, codurile HTTP, latențele `min / medie / p50 / p95 / p99 / max` (global și pe fiecare endpoint) și o histogramă a latențelor. Rezultatul se salvează automat în `logs/loadtest_<data>.txt`.

### Rezultate măsurate pe Supabase (20.300 vânzări, 40.600 linii `sale_items`)

| Interogare | Înainte de indecși | După `sql/indexes.sql` | Accelerare |
|---|---|---|---|
| `Q1: Vanzari ultimele 7 zile` | `4.462 ms` (`Limit`) | `0.154 ms` (`Limit`) | **28.97x** |
| `Q2: Detalii bonuri + linii (JOIN)` | `10.529 ms` (`Hash Join`) | `0.642 ms` (`Nested Loop`) | **16.40x** |
| `Q3: Datorii clienti pe caiet (v_customer_credit)` | `2.803 ms` (`Sort`) | `1.612 ms` (`Sort`) | **1.74x** |
| `Q4: Top produse (product_sales_stats 30 zile)` | `15.831 ms` (`Limit`) | `11.200 ms` (`Limit`) | **1.41x** |

**Load Test HTTP concurent (`15` clienți concurenți, `120` cereri spre Supabase):**
- Erori HTTP: **0** (`0%`)
- Durată totală: **2258.5 ms**
- Throughput: **53.13 req/sec**
- Latență: `min = 127.2 ms`, `p50 = 202.7 ms`, `p95 = 708.1 ms`, `max = 871.8 ms`

---

## Etapa 5 – Rapoarte (PDF, CSV și Excel)

Endpoint-ul `GET /api/reports/export?type=...&format=...&days=...` suportă 4 rapoarte de business, fiecare exportabil în **3 formate**:
- **PDF** (`pdfkit`) — layout landscape A4 cu antet colorat, aliniere numerică la dreapta și paginare automată.
- **Excel `.xlsx`** (`exceljs`) — foaie formatată cu antet colorat, lățimi de coloane ajustate și aliniere numerică.
- **CSV** — codificat UTF-8 cu BOM (`\uFEFF`) pentru compatibilitate imediată cu Microsoft Excel și diacritice românești.

Tipuri de rapoarte disponibile:
1. `sales` – Raport vânzări pe perioadă
2. `products` – Performanță și profitabilitate produse (`product_sales_stats`)
3. `low_stock` – Alerte stoc minim (`v_low_stock`)
4. `credits` – Situație clienți și datorii pe caiet (`v_customer_credit`)

---

## Etapa 6 – Susținere Finală (Checklist Prezentare)

1. Prezentare schemă și date în **Supabase** (8 tabele, `v_low_stock`, `v_customer_credit`, funcții SQL).
2. Demo aplicație web:
   - Autentificare ca `gestionar` → adăugare recepție marfă + verificare creștere stoc.
   - Autentificare ca `vanzator` → vânzare în POS (inclusiv „pe caiet” cu verificare limită credit) + încasare datorie client.
   - Autentificare ca `admin` → anulare vânzare (cu restaurare stoc), gestionare utilizatori, descărcare raport PDF & Excel.
3. Rulare `npm run benchmark` și `npm run loadtest` pentru demonstrarea Etapei 4.
