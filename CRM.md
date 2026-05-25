# HRK CRM — Struktura Bazy Danych

**PostgreSQL 17** + **pgvector** (dla embeddings RAG)

---

## Schemat — Główne Tabele

### Tier 1: Core
- **`companies`** (PK: `id` UUID)
  - Podmioty gospodarcze (NIP, REGON, KRS, adres, dane kontaktowe)

### Tier 2: People & Organization
- **`users`** (PK: `id` UUID)
  - Konta wewnętrzne synchronizowane z AD
  - `login` (unique), `email`, `first_name`, `last_name`, `role`, `is_active`
  - Brak haseł — auth przez AD

- **`customers`** (PK: `id` UUID, FK: `company_id`)
  - Klienci CRM (nazwa, adres, kontakt)
  - `account_manager_id` → `users.id` (którzy menedżer obsługuje)

- **`contact_persons`** (PK: `id` UUID, FK: `customer_id`)
  - Osoby kontaktowe klientów (imię, nazwisko, email, telefon, rola)

### Tier 3: Services & Contracts
- **`service_groups`** (PK: `id` UUID, self-FK: `parent_id`)
  - Hierarchiczne grupy usług (np. Payroll → Payroll Consulting)

- **`services`** (PK: `id` UUID, FK: `group_id`)
  - Konkretne usługi (kod, nazwa, opis, cena)

- **`contracts`** (PK: `id` UUID, FK: `customer_id`, `company_id`)
  - Umowy z klientami
  - `status` (active|paused|ended), `billing_cycle`, `start_date`, `end_date`

- **`contract_services`** (PK: `id` UUID, FK: `contract_id`, `service_id`)
  - Połączenie umowy z konkretnymi usługami (m2m)
  - `billing_frequency`, `quantity`, `unit_price`

- **`contract_amendments`** (PK: `id` UUID, FK: `contract_id`)
  - Zmiany/aneksy do umów
  - `status` (draft|pending|approved|applied)

### Tier 4: Business Operations
- **`valorizations`** (PK: `id` UUID, FK: `contract_id`)
  - Wyceny/sprawozdania (okresy rozliczeniowe, indeksy, KPI)
  - `period_start`, `period_end`, `status` (pending|approved|invoiced)

- **`customer_relation_scores`** (PK: `id` UUID, FK: `customer_id`)
  - Periodic health scores (KPI)
  - `score_date`, `score_value` (0.00–1.00), `score_label`, `calculated_by` (ai|manual)

### Tier 5: Communication & Content
- **`notes`** (PK: `id` UUID, FK: `customer_id` | `contract_id`)
  - Notatki (content, type: internal|customer_visible)
  - `created_by` → `users.id`, `created_at`

- **`alerts`** (PK: `id` UUID, FK: `customer_id` | `contract_id`)
  - Alerty dla menedżerów (deadline, action required itp.)
  - `type` (deadline|action_required|reevaluation), `status` (open|resolved)

- **`attachments`** (PK: `id` UUID, FK: `customer_id` | `contract_id`, optional: `company_id`)
  - Pliki/dokumenty przesłane
  - `s3_key`, `file_name`, `file_size`, `mime_type`, `uploaded_by`

- **`document_chunks`** (PK: `id` UUID, FK: `attachment_id`)
  - Tekst wyekstrahowany z PDF (OCR) + embedding
  - `content` (TEXT), `embedding` (pgvector — 768-dim)
  - Dla RAG: znalezienie relevantnych fragmentów w asystencie

- **`document_generations`** (PK: `id` UUID, FK: `contract_id`)
  - Dokumenty wygenerowane przez system
  - `document_type`, `status`, `content`

### Tier 6: Activity & Audit
- **`activity_logs`** (PK: `id` UUID)
  - Dziennik zmian (kto, co, kiedy)
  - `user_id` → `users.id`, `entity_type`, `entity_id`, `action` (created|updated|deleted), `changes`

- **`audit_logs`** (PK: `id` UUID)
  - Szczegóły wszystkich akcji w systemie
  - `user_id`, `action`, `table_name`, `record_id`, `old_values`, `new_values`

- **`gus_snapshots`** (PK: `id` UUID, FK: `company_id`)
  - Cache danych z rejestru GUS (REGON)
  - `snapshot_date`, `data` (JSONB)

---

## Klucze & Indeksy

- **PK**: wszystko to UUID + default=uuid.uuid4
- **Soft delete**: `deleted_at` (nullable timestamp)
- **Audit trails**: `created_at`, `updated_at` (automaty via trigger)
- **JSONB columns**: `additional_data`, `changes` (elastyczne pola)
- **Indeksy**: na FK, `created_at`, `status`, `score_date`

---

## Relacje — Diagram ASCII

```
┌─────────────┐
│  companies  │
└──────┬──────┘
       │
       ├─→ customers (account_manager → users)
       │   ├─→ contact_persons
       │   ├─→ contracts
       │   │   ├─→ contract_services → services
       │   │   │   └─→ service_groups
       │   │   ├─→ contract_amendments
       │   │   ├─→ valorizations
       │   │   └─→ document_generations
       │   ├─→ alerts
       │   ├─→ notes
       │   ├─→ attachments
       │   │   └─→ document_chunks (embeddings)
       │   └─→ customer_relation_scores
       │
       ├─→ gus_snapshots
       │
       └─→ users (internal)

activity_logs, audit_logs (track everything)
```

---

## Migracje

- Alembic (`backend/alembic/versions/`)
- Główna: `dda74663e6ba_feat_initial_crm_schema_mvp_alf_39.py`
- Nowe zmiany: `make makemigration MSG="your message"`

---

## Notatki Techniczne

- **Async ORM**: SQLAlchemy 2.0 + asyncpg driver
- **DAL**: Repository pattern (`src/app/repo/`)
- **Enums**: normalizowane na `enum.Enum` + PostgreSQL native enum
- **Transactions**: auto-commit per request (FastAPI dependency)
- **Extensions**: `pgvector` (dla embeddings), `uuid-ossp`