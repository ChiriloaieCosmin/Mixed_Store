# Sistem de Gestiune – Magazin Mixt din Mediul Rural (Baze de Date Avansate)

Aplicație web completă construită pe **PostgreSQL (Supabase)** și **Node.js / Express** pentru gestiunea unui magazin mixt din mediul rural: vânzări rapide (POS), gestiune stocuri și recepții de marfă, evidență clienți și datorii „pe caiet”, autentificare pe 3 roluri, rapoarte PDF/CSV/Excel și benchmark de performanță.

---

## Structura Proiectului

```text
proiectBD2/
├── schema.sql               # Etapa 1: 8 tabele, 3 view-uri, 4 funcții SQL
├── UTILIZATORI.txt          # Conturile de test pentru cele 3 roluri
├── fixtures.sql             # Etapa 1 & 3: date demo (hash-uri bcrypt reale, 300 vânzări)
├── sql/
│   └── indexes.sql          # Etapa 4: indecși pentru optimizare și EXPLAIN ANALYZE
├── src/
│   ├── server.js            # Pornire server HTTP
│   ├── app.js               # Configurare Express, middleware și rute
│   ├── db/pool.js           # Pool conexiuni PostgreSQL (Supabase SSL) + tranzacții
│   ├── middleware/auth.js   # Verificare JWT și autorizare pe roluri (RBAC)
│   └── routes/              # Endpoint-uri CRUD, POS, Recepții, Clienți, Rapoarte
├── public/                  # Interfața web (Dashboard, POS, Produse, Caiet, Rapoarte)
├── scripts/
│   ├── setup-db.js          # Aplică schema.sql + fixtures.sql în Supabase
│   ├── apply-indexes.js     # Aplică sql/indexes.sql
│   ├── seed-scale.js        # Generează 20.000 vânzări pentru testare de performanță
│   ├── benchmark.js         # Compară EXPLAIN ANALYZE înainte și după indecși
│   └── loadtest.js          # Load test HTTP concurent pe API
├── logs/                    # Log-urile load test-ului (generate de npm run loadtest)
├── tests/app.test.js        # Teste automate Node test runner
├── docs/DOCUMENTATIE.md     # Documentația completă pentru Etapele 0–6
├── docs/AI_LOG.md           # Jurnalul colaborării cu AI pe sesiuni de lucru
└── docs/DECISION_LOG.md     # Deciziile de proiectare argumentate (D-01 … D-13)
```

---

## Configurare și Rulare Rapidă

### 1. Instalare dependențe
```bash
npm install
```

### 2. Configurare Supabase (`.env`)
Copiază fișierul `.env.example` în `.env` și completează `DATABASE_URL` cu Connection String-ul din Supabase (*Project Settings → Database / Connect*):
```bash
cp .env.example .env
```

### 3. Inițializare bază de date (Schema + Fixtures)
**Automat la pornire:** la `npm start`, serverul verifică baza de date și, dacă este goală, rulează singur `schema.sql` + `fixtures.sql` (`src/db/bootstrap.js`). Comportamentul se controlează cu `FIXTURES_ON_START=auto|always|off` în `.env`.

Manual, din terminal:
```bash
npm run db:setup
```
*(Alternativ, poți lipi conținutul din `schema.sql` și apoi `fixtures.sql` direct în **Supabase SQL Editor**.)*

### 4. Pornire aplicație
```bash
npm start
```
Deschide în browser: `http://localhost:3000`

### Conturi de test (Etapa 3)
Lista se găsește și în [`UTILIZATORI.txt`](UTILIZATORI.txt).

| Rol | Utilizator | Parolă | Permisiuni |
|---|---|---|---|
| `admin` | `admin` | `admin123` | Acces complet (inclusiv Utilizatori, Anulare vânzări, Ștergeri) |
| `vanzator` | `vanzator` | `vanzator123` | POS / Casierie, Istoric vânzări, Clienți & încasări pe caiet, Rapoarte |
| `gestionar` | `gestionar` | `gestionar123` | Produse CRUD, Categorii CRUD, Recepții marfă (NIR), Rapoarte |

---

## Etapa 4 – Performanță (Indecși, EXPLAIN ANALYZE și Load Test)

1. Populează date la scară (ex. 20.000 vânzări + 40.000 linii):
```bash
npm run db:scale
```
2. Rulează benchmark-ul comparativ **înainte vs. după** aplicarea `sql/indexes.sql`:
```bash
npm run benchmark
```
3. Cu serverul pornit (`npm start`), rulează testul de încărcare concurent (25 clienți concurenți, 250 cereri):
```bash
npm run loadtest
```

---

## Documentație Completă (Etapele 0–6)

Vezi [docs/DOCUMENTATIE.md](docs/DOCUMENTATIE.md) pentru descrierea detaliată a fiecărei etape din proiect (Tema, Diagrama ER, Descrierea paginilor CRUD, Roluri și Autentificare, Indecși și Load Test, Rapoarte PDF/CSV/Excel).
