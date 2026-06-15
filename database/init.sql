-- Ustawienie formatu daty na polski (dzień.miesiąc.rok)
SET datestyle = 'DMY';
CREATE EXTENSION IF NOT EXISTS unaccent;

-- 1. Tabela Cennik
CREATE TABLE cennik (
    id VARCHAR(20) PRIMARY KEY,
    dzial VARCHAR(100),
    rodzaj_uslugi VARCHAR(255),
    podrodzaj_uslugi VARCHAR(255),
    usluga TEXT
);

-- 2. Tabela Pracownicy (T_PRAC)
CREATE TABLE t_prac (
    prac_id INT PRIMARY KEY,
    imie VARCHAR(100),
    nazwisko VARCHAR(100),
    email VARCHAR(100),
    stawka_od DATE,
    stawka_do DATE,
    stawka NUMERIC(10, 2),
    id_stanowiska INT,
    nazwa_stanowiska VARCHAR(150),
    id_jedn INT,
    jednostka VARCHAR(150),
    umowa_od DATE,
    umowa_do DATE,
    przelozony_id VARCHAR(50),
    przelozony_imie VARCHAR(100),
    przelozony_nazwisko VARCHAR(100)
);

-- 3. Tabela przychodowa CRM (dane testowe do obliczania marzy)
CREATE TABLE crm_contracts (
    id SERIAL PRIMARY KEY,
    customer_id INT NOT NULL,
    rodzaj_czynnosci_id VARCHAR(20),
    czynnosc_id VARCHAR(20),
    period_date DATE NOT NULL,
    revenue_gross NUMERIC(12, 2) NOT NULL,
    discount_pct NUMERIC(5, 2) NOT NULL DEFAULT 0
);

-- Struktura zgodna ze schema.sql
CREATE TYPE entry_state AS ENUM('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'NEEDS_EDIT');

CREATE TABLE absence (
    id SERIAL PRIMARY KEY,
    user_id TEXT NOT NULL,
    day_from DATE NOT NULL,
    day_to DATE NOT NULL,
    accepted BOOLEAN DEFAULT false NOT NULL,
    created_at TIMESTAMP DEFAULT now() NOT NULL,
    updated_at TIMESTAMP DEFAULT now() NOT NULL
);

CREATE TABLE customer (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL
);

CREATE TABLE entry (
    id SERIAL PRIMARY KEY,
    note TEXT,
    user_id TEXT NOT NULL,
    service_id INTEGER NOT NULL,
    customer_id INTEGER NOT NULL,
    day DATE NOT NULL,
    started_at TIME,
    duration INTERVAL,
    state entry_state DEFAULT 'DRAFT' NOT NULL,
    created_at TIMESTAMP DEFAULT now() NOT NULL,
    updated_at TIMESTAMP DEFAULT now() NOT NULL,
    updated_by TEXT NOT NULL,
    impersonated_by TEXT,
    manager_note TEXT
);

CREATE TABLE entry_history (
    id SERIAL PRIMARY KEY,
    entry_id INTEGER NOT NULL,
    note TEXT,
    service_id INTEGER NOT NULL,
    customer_id INTEGER NOT NULL,
    day DATE NOT NULL,
    started_at TIME,
    duration INTERVAL,
    state entry_state NOT NULL,
    updated_at TIMESTAMP DEFAULT now() NOT NULL,
    updated_by TEXT NOT NULL,
    impersonated_by TEXT,
    manager_note TEXT
);

CREATE TABLE favorite_customer (
    id SERIAL PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE,
    customer_id INTEGER NOT NULL UNIQUE,
    CONSTRAINT user_customer_unique UNIQUE(user_id, customer_id)
);

CREATE TABLE favorite_service (
    id SERIAL PRIMARY KEY,
    user_id TEXT NOT NULL,
    service_id INTEGER NOT NULL
);

CREATE TABLE service (
    id SERIAL PRIMARY KEY,
    parent_id INTEGER,
    name TEXT NOT NULL,
    createdAt TIMESTAMP DEFAULT now(),
    updatedAt TIMESTAMP DEFAULT now(),
    deletedAt TIMESTAMP
);

CREATE TABLE unlocked_day (
    id SERIAL PRIMARY KEY,
    user_id TEXT NOT NULL,
    day DATE NOT NULL,
    created_at TIMESTAMP DEFAULT now() NOT NULL,
    updated_at TIMESTAMP DEFAULT now() NOT NULL
);

CREATE TABLE "user" (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL CONSTRAINT user_email_key UNIQUE,
    email_verified BOOLEAN DEFAULT false NOT NULL,
    image TEXT,
    created_at TIMESTAMP DEFAULT now() NOT NULL,
    updated_at TIMESTAMP DEFAULT now() NOT NULL,
    role TEXT DEFAULT 'user',
    banned BOOLEAN DEFAULT false,
    ban_reason TEXT,
    ban_expires TIMESTAMP
);

-- IMPORT DANYCH
COPY cennik FROM '/tmp/cennik.csv' DELIMITER ';' CSV HEADER;
COPY t_prac FROM '/tmp/t_prac.csv' DELIMITER ';' CSV HEADER;

-- Dodatkowi pracownicy (rozszerzenie danych demo)
WITH branch_defs AS (
    SELECT *
    FROM (VALUES
        (3001, 'Warszawa Centrum', 3),
        (3002, 'Kraków Grzegórzki', 2),
        (3003, 'Gdańsk Oliwa', 2),
        (3004, 'Wrocław Rynek', 2),
        (3005, 'Poznań Grunwald', 2),
        (3006, 'Katowice Śródmieście', 3)
    ) AS t(id_jedn, jednostka, manager_seed)
),
names(nr, imie, nazwisko) AS (
    VALUES
     (1,'Anna','Nowak'),            (2,'Marek','Kowalski'),       (3,'Katarzyna','Wiśniewska'),
     (4,'Piotr','Wójcik'),          (5,'Agnieszka','Kamińska'),   (6,'Tomasz','Lewandowski'),
     (7,'Julia','Zielińska'),       (8,'Paweł','Szymański'),      (9,'Monika','Dąbrowska'),
    (10,'Łukasz','Kozłowski'),      (11,'Ewa','Jankowska'),       (12,'Robert','Mazur'),
    (13,'Magdalena','Wojciechowska'),(14,'Jakub','Kwiatkowski'),  (15,'Joanna','Krawczyk'),
    (16,'Michał','Piotrowski'),     (17,'Marta','Grabowska'),     (18,'Grzegorz','Nowakowski'),
    (19,'Karolina','Pawlak'),       (20,'Krzysztof','Michalski'), (21,'Beata','Zając'),
    (22,'Dariusz','Jabłoński'),     (23,'Patrycja','Wróbel'),     (24,'Rafał','Stępień'),
    (25,'Natalia','Dudek'),         (26,'Sławomir','Adamski'),    (27,'Aleksandra','Baran'),
    (28,'Bartosz','Malinowski'),    (29,'Dominika','Kaczmarek'),  (30,'Marcin','Sikora'),
    (31,'Izabela','Walczak'),       (32,'Sebastian','Kubiak'),    (33,'Sylwia','Zawadzka'),
    (34,'Kamil','Ostrowski'),       (35,'Paulina','Pietrzak'),    (36,'Artur','Sadowski'),
    (37,'Weronika','Rutkowska'),    (38,'Maciej','Tomczak'),      (39,'Kinga','Chmielewska'),
    (40,'Wojciech','Sobczak'),      (41,'Edyta','Błaszczyk'),     (42,'Andrzej','Górski'),
    (43,'Renata','Majewska'),       (44,'Janusz','Kowalczyk'),    (45,'Justyna','Olszewska'),
    (46,'Mariusz','Jakubowski'),    (47,'Małgorzata','Woźniak'),  (48,'Jacek','Witek'),
    (49,'Dorota','Wysocka'),        (50,'Adam','Czarnecki'),      (51,'Barbara','Nowicka'),
    (52,'Radosław','Borkowski'),    (53,'Elżbieta','Duda'),       (54,'Przemysław','Lipski'),
    (55,'Urszula','Murawska'),      (56,'Daniel','Mazurek'),      (57,'Halina','Krajewska'),
    (58,'Filip','Bąk'),             (59,'Zofia','Stasiak'),       (60,'Konrad','Pawłowski'),
    (61,'Danuta','Kwiatkowska'),    (62,'Mirosław','Lewicki'),    (63,'Celina','Błaszczak'),
    (64,'Irena','Jabłońska'),       (65,'Lidia','Lisowska'),      (66,'Krystyna','Ostrowska'),
    (67,'Bożena','Nowacka'),        (68,'Teresa','Piotrowska'),   (69,'Alicja','Górecka'),
    (70,'Milena','Kucharska'),      (71,'Zuzanna','Wierzbicka'),  (72,'Wanda','Bielska'),
    (73,'Jadwiga','Przybylska'),    (74,'Stefan','Nowicki'),      (75,'Hanna','Kłos'),
    (76,'Lena','Krawczyńska'),      (77,'Klaudia','Skowrońska'),  (78,'Nikola','Stępniak'),
    (79,'Oliwia','Zalewska'),       (80,'Martyna','Kowalska'),    (81,'Ewelina','Piórkowska'),
    (82,'Sabina','Mazurska'),       (83,'Emilia','Wieczorek'),    (84,'Adrianna','Wrona'),
    (85,'Gabriela','Biała'),        (86,'Aneta','Czajka'),        (87,'Mateusz','Kasprzak'),
    (88,'Hubert','Dąbrowski'),      (89,'Oskar','Mrózek'),        (90,'Wiktor','Kaźmierczak'),
    (91,'Dominik','Lis'),           (92,'Patryk','Wróblewski'),   (93,'Dawid','Kucharski'),
    (94,'Adrian','Soból'),          (95,'Norbert','Białas'),      (96,'Bartłomiej','Makowski'),
    (97,'Szymon','Gajewski'),       (98,'Igor','Zawadzki'),       (99,'Kacper','Grzesiak'),
   (100,'Damian','Olszewski'),     (101,'Tadeusz','Kochan'),     (102,'Waldemar','Piasecki'),
   (103,'Henryk','Rybak'),         (104,'Stanisław','Ptak'),     (105,'Ryszard','Jankowski'),
   (106,'Edmund','Wojnar'),        (107,'Florian','Siwek'),      (108,'Ignacy','Rybka'),
   (109,'Hieronim','Owczarek'),    (110,'Amelia','Wolska'),      (111,'Oliwer','Marczak'),
   (112,'Aleks','Kuczera'),        (113,'Nadia','Sikorska'),     (114,'Sara','Dziedzic'),
   (115,'Blanka','Orłowska'),      (116,'Antonina','Kula'),      (117,'Wiktoria','Bielecka'),
   (118,'Brunon','Grabowski'),     (119,'Cyprian','Malec'),      (120,'Seweryn','Żuk')
)
INSERT INTO t_prac (
    prac_id,
    imie,
    nazwisko,
    email,
    stawka_od,
    stawka_do,
    stawka,
    id_stanowiska,
    nazwa_stanowiska,
    id_jedn,
    jednostka,
    umowa_od,
    umowa_do,
    przelozony_id,
    przelozony_imie,
    przelozony_nazwisko
)
SELECT
    2000 + gs AS prac_id,
    n.imie,
    n.nazwisko,
    lower(unaccent(n.imie)) || '.' || lower(unaccent(n.nazwisko)) || '@example.com' AS email,
    DATE '2023-01-01' + ((gs % 6) * INTERVAL '1 month') AS stawka_od,
    DATE '2027-12-31' AS stawka_do,
    ROUND((4200 + random() * 5200)::numeric, 2) AS stawka,
    CASE
        WHEN gs % 15 = 0 THEN 1  WHEN gs % 15 = 1 THEN 2  WHEN gs % 15 = 2 THEN 3
        WHEN gs % 15 = 3 THEN 4  WHEN gs % 15 = 4 THEN 5  WHEN gs % 15 = 5 THEN 6
        WHEN gs % 15 = 6 THEN 7  WHEN gs % 15 = 7 THEN 8  WHEN gs % 15 = 8 THEN 9
        WHEN gs % 15 = 9 THEN 10 WHEN gs % 15 = 10 THEN 11 WHEN gs % 15 = 11 THEN 12
        WHEN gs % 15 = 12 THEN 13 WHEN gs % 15 = 13 THEN 14 ELSE 15
    END AS id_stanowiska,
    CASE
        WHEN gs % 15 IN (0, 1, 2, 3, 4) THEN 'Specjalista starszy'
        WHEN gs % 15 IN (5, 6, 7, 8)    THEN 'Specjalista'
        WHEN gs % 15 IN (9, 10, 11)     THEN 'Młodszy specjalista'
        ELSE 'Ekspert'
    END AS nazwa_stanowiska,
    b.id_jedn,
    b.jednostka,
    DATE '2024-01-01' AS umowa_od,
    DATE '2026-12-31' AS umowa_do,
    (2000 + ((gs - 1) % 18) + 1)::text AS przelozony_id,
    CASE b.manager_seed
        WHEN 3 THEN 'Joanna'
        WHEN 2 THEN 'Krzysztof'
        ELSE 'Marek'
    END AS przelozony_imie,
    CASE b.manager_seed
        WHEN 3 THEN 'Wiśniewska'
        WHEN 2 THEN 'Nowak'
        ELSE 'Zieliński'
    END AS przelozony_nazwisko
FROM generate_series(1, 120) AS gs
JOIN names n ON n.nr = gs
CROSS JOIN LATERAL (
    SELECT *
    FROM branch_defs
    ORDER BY id_jedn
    OFFSET ((gs - 1) % 6)
    LIMIT 1
) b;

-- Klienci zgodni ze schematem entry/customer
INSERT INTO customer (id, name)
SELECT
    gs,
    CASE
        WHEN gs % 5 = 0 THEN 'Klient ' || lpad(gs::text, 3, '0') || ' Sp. z o.o.'
        WHEN gs % 5 = 1 THEN 'Firma ' || lpad(gs::text, 3, '0') || ' S.A.'
        WHEN gs % 5 = 2 THEN 'Partner ' || lpad(gs::text, 3, '0') || ' Group'
        WHEN gs % 5 = 3 THEN 'Zaklad ' || lpad(gs::text, 3, '0') || ' Services'
        ELSE 'Klient Korporacyjny ' || lpad(gs::text, 3, '0')
    END
FROM generate_series(1, 100) AS gs;

-- Prosta hierarchia usług ze schema.sql
INSERT INTO service (id, parent_id, name) VALUES
    (1, NULL, 'Obsługa kadrowo-płacowa'),
    (2, 1, 'Administracja kadrowa'),
    (3, 1, 'Naliczanie wynagrodzeń'),
    (4, 1, 'PIT 8C'),
    (5, NULL, 'Systemy'),
    (6, 5, 'Enova'),
    (7, NULL, 'Dodatkowe czynności'),
    (8, 7, 'Testy e2e'),
    (9, 7, 'Eksport dokumentów');

-- Uzytkownicy zgodni ze schema.sql na bazie t_prac
INSERT INTO "user" (
    id,
    name,
    email,
    email_verified,
    image,
    role,
    banned,
    ban_reason,
    ban_expires
)
SELECT
    tp.prac_id::text AS id,
    COALESCE(tp.imie, 'Pracownik') || ' ' || COALESCE(tp.nazwisko, tp.prac_id::text) AS name,
    COALESCE(tp.email, 'pracownik' || tp.prac_id::text || '@example.com') AS email,
    true AS email_verified,
    NULL::text AS image,
    CASE
        WHEN tp.id_stanowiska IN (1, 2) THEN 'manager'
        WHEN tp.id_stanowiska = 3 THEN 'admin'
        ELSE 'user'
    END AS role,
    false AS banned,
    NULL::text AS ban_reason,
    NULL::timestamp AS ban_expires
FROM t_prac tp;

-- Syntheticzne wpisy entry zgodne ze schema.sql
WITH customer_ranges AS (
    SELECT
        id AS customer_id,
        CASE
            WHEN id BETWEEN 1 AND 25 THEN DATE '2024-01-01'
            WHEN id BETWEEN 26 AND 50 THEN DATE '2025-01-01'
            WHEN id BETWEEN 51 AND 75 THEN DATE '2026-01-01'
            ELSE DATE '2025-06-01'
        END AS start_date,
        CASE
            WHEN id BETWEEN 1 AND 25 THEN DATE '2024-12-31'
            WHEN id BETWEEN 26 AND 50 THEN DATE '2025-12-31'
            WHEN id BETWEEN 51 AND 75 THEN DATE '2026-06-30'
            ELSE DATE '2026-06-30'
        END AS end_date
    FROM customer
),
user_pool AS (
    SELECT
        u.id,
        ROW_NUMBER() OVER (ORDER BY u.id) AS rn
    FROM "user" u
),
service_pool AS (
    SELECT
        s.id,
        ROW_NUMBER() OVER (ORDER BY s.id) AS rn
    FROM service s
),
entry_seed AS (
    SELECT
        cr.customer_id,
        d.day::date AS day,
        ROW_NUMBER() OVER (ORDER BY cr.customer_id, d.day) AS seed_rn
    FROM customer_ranges cr
    CROSS JOIN LATERAL generate_series(cr.start_date, cr.end_date, interval '14 days') AS d(day)
),
note_pool AS (
    SELECT
        note,
        ROW_NUMBER() OVER (ORDER BY note) AS rn
    FROM (VALUES
        ('Ewidencja i weryfikacja danych'),
        ('Korekta ZUS i uzgodnienia'),
        ('Obsługa korespondencji z klientem'),
        ('Naliczanie listy płac'),
        ('Analiza odchyleń i kontrola danych'),
        ('Testy e2e oraz walidacja eksportu'),
        ('Eksport dokumentów i archiwizacja'),
        ('Aktualizacja danych w Enova')
    ) AS t(note)
)
INSERT INTO entry (
    note,
    user_id,
    service_id,
    customer_id,
    day,
    started_at,
    duration,
    state,
    updated_by,
    impersonated_by,
    manager_note
)
SELECT
    np.note,
    u.id,
    s.id,
    es.customer_id,
    es.day,
    (time '07:30' + (((es.seed_rn * 17) % 540) || ' minutes')::interval)::time AS started_at,
    make_interval(mins => (30 + ((es.seed_rn * 13) % 390))::int) AS duration,
    CASE
        WHEN es.seed_rn % 20 = 0 THEN 'REJECTED'::entry_state
        WHEN es.seed_rn % 11 = 0 THEN 'NEEDS_EDIT'::entry_state
        WHEN es.seed_rn % 7 = 0 THEN 'SUBMITTED'::entry_state
        WHEN es.seed_rn % 5 = 0 THEN 'DRAFT'::entry_state
        ELSE 'APPROVED'::entry_state
    END AS state,
    u.id AS updated_by,
    CASE WHEN es.seed_rn % 12 = 0 THEN 'system' ELSE NULL END AS impersonated_by,
    CASE WHEN es.seed_rn % 6 = 0 THEN 'Zweryfikowano przez przełożonego' ELSE NULL END AS manager_note
FROM entry_seed es
CROSS JOIN LATERAL (
    SELECT id
    FROM user_pool
    WHERE rn = ((es.seed_rn - 1) % (SELECT COUNT(*) FROM user_pool)) + 1
) u
CROSS JOIN LATERAL (
    SELECT id
    FROM service_pool
    WHERE rn = ((es.seed_rn - 1) % (SELECT COUNT(*) FROM service_pool)) + 1
) s
CROSS JOIN LATERAL (
    SELECT note
    FROM note_pool
    WHERE rn = ((es.seed_rn - 1) % (SELECT COUNT(*) FROM note_pool)) + 1
) np;

-- Historia wpisów do audytu
INSERT INTO entry_history (
    entry_id,
    note,
    service_id,
    customer_id,
    day,
    started_at,
    duration,
    state,
    updated_at,
    updated_by,
    impersonated_by,
    manager_note
)
SELECT
    e.id,
    e.note,
    e.service_id,
    e.customer_id,
    e.day,
    e.started_at,
    e.duration,
    CASE
        WHEN e.state = 'DRAFT' THEN 'SUBMITTED'::entry_state
        ELSE e.state
    END,
    e.updated_at - interval '1 day',
    e.updated_by,
    e.impersonated_by,
    e.manager_note
FROM entry e
WHERE e.id % 3 <> 0;

-- Ulubieni klienci i uslugi - male, ale realistyczne próbki
INSERT INTO favorite_customer (user_id, customer_id)
SELECT
    u.id,
    c.id
FROM (
    SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn
    FROM "user"
    ORDER BY id
    LIMIT 20
) u
JOIN (
    SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn
    FROM customer
    ORDER BY id
    LIMIT 20
) c USING (rn);

INSERT INTO favorite_service (user_id, service_id)
SELECT
    u.id,
    s.id
FROM (
    SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn
    FROM "user"
    ORDER BY id
    LIMIT 20
) u
JOIN (
    SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn
    FROM service
    ORDER BY id
    LIMIT 9
) s ON s.rn = ((u.rn - 1) % 9) + 1;

INSERT INTO unlocked_day (user_id, day)
SELECT
    u.id,
    DATE '2026-01-01' + (((u.rn - 1) % 90)::int)
FROM (
    SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn
    FROM "user"
    ORDER BY id
    LIMIT 30
) u;

INSERT INTO absence (user_id, day_from, day_to, accepted)
SELECT
    u.id,
    DATE '2025-06-01' + (((u.rn - 1) * 7)::int),
    DATE '2025-06-01' + (((u.rn - 1) * 7 + (u.rn % 3) + 1)::int),
    (u.rn % 2 = 0)
FROM (
    SELECT id, ROW_NUMBER() OVER (ORDER BY id) AS rn
    FROM "user"
    ORDER BY id
    LIMIT 20
) u;

-- Dane przychodowe crm_contracts dla 100 nowych klientów
WITH service_map AS (
    SELECT *
    FROM (VALUES
        ('3.1', '3.1.1.1'),
        ('3.1', '3.1.1.2'),
        ('3.1', '3.1.1.3'),
        ('2.1', '2.1.1.3'),
        ('2.1', '2.1.1.4'),
        ('2.2', '2.2.2.1'),
        ('1.1', '1.1.1.2'),
        ('1.1', '1.1.1.3'),
        ('1.2', '1.2.1.4')
    ) AS t(rodzaj_czynnosci_id, czynnosc_id)
),
months AS (
    SELECT generate_series(1, 18) AS month_no
)
INSERT INTO crm_contracts (
    customer_id,
    rodzaj_czynnosci_id,
    czynnosc_id,
    period_date,
    revenue_gross,
    discount_pct
)
SELECT
    c.id AS customer_id,
    sm.rodzaj_czynnosci_id,
    sm.czynnosc_id,
    (
        date_trunc('month', DATE '2025-01-01')
        + ((m.month_no - 1) || ' months')::interval
        + INTERVAL '15 days'
    )::date AS period_date,
    -- Syntetyczne straty: wybrane klienty (id % 10 IN (4, 9)) mają przychód
    -- znacznie poniżej kosztu pracy -> ujemny zysk -> pomarańczowy słupek "Strata".
    CASE
        WHEN c.id % 10 IN (4, 9)
            THEN ROUND((20 + random() * 110)::numeric, 2)
        ELSE ROUND((200 + random() * 1500)::numeric, 2)
    END AS revenue_gross,
    ROUND((random() * 20)::numeric, 2) AS discount_pct
FROM customer c
CROSS JOIN months m
CROSS JOIN LATERAL (
    SELECT *
    FROM service_map
    ORDER BY random()
    LIMIT 1
) sm;
