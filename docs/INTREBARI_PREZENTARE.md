# Întrebări posibile la susținere – și răspunsuri scurte

## Fixtures și model de date

**Ce face fixtures?**
Introduce automat date de test în baza de date ca aplicația să poată fi folosită imediat: 3 utilizatori (câte unul pe rol), 6 categorii, 15 produse, 4 clienți, 5 recepții, 300 de vânzări pe ultimele 45 de zile. La `npm start`, `src/db/bootstrap.js` verifică dacă tabela `users` e goală; dacă da, rulează `schema.sql` + `fixtures.sql`. Dacă există deja date, nu le atinge.

**De ce sunt parolele din fixtures hash-uri și nu text?**
Pentru că și în fixtures parolele se stochează ca în producție – doar hash bcrypt. La login se compară parola introdusă cu hash-ul (`bcrypt.compare`).

**Câte tabele ai și care sunt relațiile?**
8: `users`, `categories`, `products`, `customers`, `sales`, `sale_items`, `credit_payments`, `stock_receipts`. Produs → categorie (N:1), vânzare → client (opțional) și → vânzător, vânzare → linii (1:N), linie → produs. `sale_items` e tabela de legătură N:M dintre vânzări și produse.

**Dă-mi exemplu de constrângere.**
`CHECK (stock >= 0)` – stocul nu poate fi negativ. `CHECK (payment_method <> 'credit' OR customer_id IS NOT NULL)` – nu poți vinde pe caiet fără client. `UNIQUE` pe codul de bare.

**De ce `unit_price` e și în `sale_items`, nu doar în `products`?**
Prețul se poate schimba; pe bon trebuie să rămână prețul din momentul vânzării.

**Ce e un view? Dă exemplu.**
O interogare salvată. `v_low_stock` arată produsele sub stocul minim; `v_customer_credit` calculează datoria fiecărui client (vânzări pe credit minus încasări).

## CRUD

**Ce se întâmplă dacă ștergi un produs care a fost vândut?**
Nu se șterge fizic (ar strica istoricul / cheia străină); se face `is_active = FALSE` (soft delete).

**De ce vânzările nu au Update/Delete?**
Un bon emis nu se modifică – se **anulează** (status `cancelled`) și stocul se restaurează. Așa se păstrează istoricul, ca la o casă de marcat reală. Doar adminul poate anula.

**Cum te asiguri că stocul nu devine negativ dacă doi vânzători vând același produs în același timp?**
Vânzarea rulează într-o tranzacție (`BEGIN … COMMIT`, `ROLLBACK` la eroare), iar produsele sunt blocate cu `SELECT … FOR UPDATE`. A doua tranzacție așteaptă până se termină prima. Plus `CHECK (stock >= 0)` ca plasă de siguranță.

## Autentificare și roluri

**Cum stochezi parolele?**
Hash bcrypt (cost 10) în `users.password_hash`. Niciodată în clar.

**Sesiuni sau tokenuri?**
Token JWT semnat, trimis în cookie `HttpOnly` (nu poate fi citit din JavaScript) și acceptat și ca `Authorization: Bearer` (pentru load test). Expiră după 12 ore.

**Cum funcționează rolurile?**
Middleware `requireAuth` verifică tokenul și că userul e activ; `requireRole('admin', ...)` verifică rolul pe fiecare rută. Rol greșit → HTTP 403.

**Ce diferență e între 401 și 403?**
401 = nu ești autentificat. 403 = ești autentificat, dar nu ai voie.

## Indecși și performanță

**Ce e un index?**
O structură (de obicei B-tree) care permite găsirea rândurilor fără să citești toată tabela.

**Ce e `EXPLAIN ANALYZE`?**
Arată planul de execuție ales de PostgreSQL și timpul real. Înainte de indecși apare `Seq Scan` (citește toată tabela), după apare `Index Scan`.

**Cum ai făcut comparația înainte/după?**
`npm run db:scale` adaugă 20.000 de vânzări, `npm run benchmark` șterge indecșii, măsoară, aplică `sql/indexes.sql`, măsoară din nou. Ex.: vânzările din ultimele 7 zile 4.46 ms → 0.15 ms (~29x).

**Ce e un index parțial?**
Index doar pe o parte din rânduri: `idx_sales_customer_credit` indexează doar vânzările pe credit finalizate – mai mic și mai rapid pentru calculul datoriilor.

**De ce nu pui index pe toate coloanele?**
Indecșii ocupă spațiu și încetinesc `INSERT`/`UPDATE` (trebuie actualizați și ei). Pe tabele mici PostgreSQL alege oricum `Seq Scan`.

**Ce e load test-ul și ce ai măsurat?**
Trimit multe cereri HTTP simultane la API (ex. 25 de clienți, 250 de cereri) cu un token valid și măsor throughput (cereri/secundă), erori și latențe p50/p95/p99. Rezultatul se salvează în `logs/`.

**Ce înseamnă p95?**
95% din cereri au răspuns mai repede de valoarea asta.

**De ce latența pe Supabase e mai mare decât local?**
Fiecare interogare trece prin rețea până la serverul Supabase (Frankfurt) – timpul de rețea domină, nu interogarea.

## Rapoarte

**Cum generezi rapoartele?**
`GET /api/reports/export?type=...&format=pdf|csv|xlsx`. Datele vin din view-uri/funcții SQL; PDF cu `pdfkit`, Excel cu `exceljs`, CSV manual cu BOM UTF-8 ca să apară diacriticele corect în Excel.

## Generale

**De ce PostgreSQL?**
Relațional, gratuit, suport bun pentru tranzacții, view-uri, funcții, indecși parțiali; Supabase îl oferă găzduit.

**Ai folosit AI?**
Da, ca asistent – vezi `docs/AI_LOG.md`. Deciziile de domeniu și verificarea au fost ale mele.
