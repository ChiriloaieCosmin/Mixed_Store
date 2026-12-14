# Jurnal de decizii (Decision Log)

**Proiect:** Sistem de gestiune – Magazin mixt din mediul rural (BD2)

Fiecare decizie are: contextul, alternativele luate în calcul, decizia și consecințele. Sesiunile de lucru în care au apărut sunt în [`AI_LOG.md`](AI_LOG.md).

| ID | Decizie | Etapa |
|---|---|---|
| D-01 | PostgreSQL pe Supabase + Node.js/Express | 0 |
| D-02 | 8 tabele în loc de 14 | 1 |
| D-03 | Stocul ca coloană în `products` | 1 |
| D-04 | Fixtures automate la pornire, controlate din `.env` | 1 |
| D-05 | Soldul clientului calculat într-un view, nu stocat | 1 |
| D-06 | Soft delete pentru produsele cu istoric | 2 |
| D-07 | Vânzările se anulează, nu se editează/șterg | 2 |
| D-08 | Vânzare în tranzacție cu `SELECT ... FOR UPDATE` | 2 |
| D-09 | Parole bcrypt + JWT în cookie `HttpOnly` | 3 |
| D-10 | 3 roluri ca valoare `CHECK` în `users` | 3 |
| D-11 | Indecși separați de schemă, măsurați cu `EXPLAIN ANALYZE` | 4 |
| D-12 | Load test pe API, nu pe baza de date | 4 |
| D-13 | CSV cu BOM UTF-8 | 5 |

---

### D-01 – PostgreSQL pe Supabase + Node.js/Express
- **Context:** enunțul cere un singur SGBD relațional, ales de student.
- **Alternative:** MySQL local; PostgreSQL local; PostgreSQL pe Supabase. Backend în Python sau Node.js.
- **Decizie:** PostgreSQL pe Supabase (găzduit gratuit, SQL Editor în browser, aceeași bază accesibilă de oriunde) și Node.js/Express (lucrat la laborator).
- **Consecințe:** pot folosi view-uri, funcții SQL, indecși parțiali și `EXPLAIN ANALYZE`. Latența de rețea spre Supabase se vede în load test.

### D-02 – 8 tabele în loc de 14
- **Context:** prima variantă de schemă avea furnizori, loturi cu expirare, istoric de prețuri, ajustări de stoc.
- **Alternative:** schema completă de 14 tabele; varianta minimă de 6; 6 + 2 extinderi.
- **Decizie:** 6 tabele la Etapa 1, apoi `credit_payments` și `stock_receipts` → 8.
- **Motiv:** magazinul real nu urmărește loturi sau istoric de prețuri; caietul și recepțiile sunt însă fluxuri zilnice.
- **Consecințe:** furnizorul e un câmp text în recepție (`supplier_name`), nu o tabelă separată – acceptabil pentru 3–4 furnizori.

### D-03 – Stocul ca coloană în `products`
- **Alternative:** stocul calculat din recepții minus vânzări; tabelă separată de mișcări de stoc.
- **Decizie:** coloană `stock` actualizată în tranzacție la vânzare, anulare și recepție, cu `CHECK (stock >= 0)`.
- **Motiv:** citirea stocului e cea mai frecventă operație (POS, alerte); calculul din istoric ar fi tot mai lent.
- **Consecințe:** toate modificările de stoc trebuie să treacă prin tranzacții (vezi D-08).

### D-04 – Fixtures automate la pornire
- **Context:** cerința 3: „date de test introduse automat la pornirea serviciului”.
- **Alternative:** script manual (`npm run db:setup`); reîncărcare la fiecare pornire; încărcare doar dacă baza e goală.
- **Decizie:** `src/db/bootstrap.js` rulează înainte de `app.listen()`; modul implicit `auto` încarcă doar dacă `users` lipsește sau e goală; `always` resetează; `off` dezactivează.
- **Consecințe:** aplicația pornește utilizabilă pe o bază nouă, fără să șteargă datele unei baze existente.

### D-05 – Soldul clientului calculat în `v_customer_credit`
- **Alternative:** coloană `balance` în `customers`, actualizată la fiecare vânzare/plată.
- **Decizie:** view care calculează prin CTE-uri separate totalul vânzărilor pe credit și totalul plăților, apoi soldul și creditul disponibil (`limită − sold`).
- **Motiv:** o coloană stocată se poate desincroniza (ex. la anularea unei vânzări); view-ul e mereu corect. CTE-urile separate evită dublarea sumelor la JOIN.
- **Consecințe:** interogarea e mai costisitoare la volum mare → index parțial dedicat (D-11).

### D-06 – Soft delete pentru produse
- **Context:** un produs vândut e referit din `sale_items`.
- **Alternative:** `ON DELETE CASCADE` (pierde istoricul); interzicerea ștergerii.
- **Decizie:** dacă produsul are vânzări sau recepții → `is_active = FALSE`; altfel ștergere fizică.
- **Consecințe:** rapoartele vechi rămân corecte; produsul dispare din POS.

### D-07 – Vânzările se anulează
- **Context:** cerința CRUD pentru toate entitățile.
- **Decizie:** `POST /api/sales/:id/cancel` setează `status = 'cancelled'` și restaurează stocul; nu există update/delete pe bon. Doar adminul poate anula.
- **Motiv:** ca la o casă de marcat reală, un bon emis nu se modifică; se păstrează urma pentru control.
- **Consecințe:** prețul de pe bon e salvat în `sale_items.unit_price`, independent de modificările ulterioare de preț.

### D-08 – Tranzacție cu `SELECT ... FOR UPDATE`
- **Context:** doi vânzători pot vinde același produs în același moment.
- **Decizie:** vânzarea rulează în `BEGIN … COMMIT`; produsele și clientul sunt blocate cu `FOR UPDATE`; se verifică stocul și creditul disponibil; orice eroare → `ROLLBACK`.
- **Consecințe:** fără stoc negativ și fără depășirea limitei de credit; plus `CHECK (stock >= 0)` ca plasă de siguranță.

### D-09 – bcrypt + JWT în cookie `HttpOnly`
- **Alternative:** sesiuni stocate în baza de date; token în `localStorage`.
- **Decizie:** hash bcrypt (cost 10); JWT semnat, valabil 12 ore, în cookie `HttpOnly` + `SameSite=Lax`; acceptat și ca header `Bearer` pentru load test. La fiecare cerere se verifică și că utilizatorul e încă activ.
- **Consecințe:** tokenul nu poate fi citit din JavaScript; un cont dezactivat pierde accesul imediat.

### D-10 – Roluri ca valoare cu `CHECK`
- **Alternative:** tabelă `roles` + tabelă de permisiuni.
- **Decizie:** coloană `role` cu `CHECK (role IN ('admin','vanzator','gestionar'))`; permisiunile pe rute, prin `requireRole(...)`.
- **Motiv:** rolurile sunt fixe pentru un magazin mic; o tabelă de permisiuni ar complica fără folos.

### D-11 – Indecși separați, măsurați
- **Decizie:** `schema.sql` are doar PK și `UNIQUE`; cei 10 indecși sunt în `sql/indexes.sql`. `seed-scale.js` generează 20.000 de vânzări; `benchmark.js` rulează `EXPLAIN ANALYZE` fără și cu indecși.
- **Motiv:** pe 300 de rânduri PostgreSQL alege oricum `Seq Scan` – diferența se vede doar la volum.
- **Indecși notabili:** `sales(sold_at DESC)` pentru filtrele pe perioadă; index parțial `sales(customer_id) WHERE payment_method='credit' AND status='completed'` pentru caiet.
- **Consecințe:** nu am indexat toate coloanele – fiecare index încetinește `INSERT`-urile din POS.

### D-12 – Load test pe API
- **Alternative:** `pgbench` direct pe baza de date.
- **Decizie:** script Node cu clienți concurenți autentificați pe rutele `/api/*`, cu latențe p50/p95/p99 pe endpoint și log salvat în `logs/`.
- **Motiv:** enunțul cere testarea API-ului; măsoară tot lanțul (Express + autentificare + PostgreSQL).

### D-13 – CSV cu BOM UTF-8
- **Context:** proprietarul deschide exporturile în Excel.
- **Decizie:** CSV-ul începe cu `﻿`.
- **Motiv:** fără BOM, Excel afișează greșit diacriticele (ă, ș, ț).
