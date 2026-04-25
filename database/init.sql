-- Ustawienie formatu daty na polski (dzień.miesiąc.rok)
SET datestyle = 'DMY';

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

-- 3. Tabela Timesheety
CREATE TABLE timesheety (
    prac_id INT,
    jedn_id INT,
    customer_id INT,
    rodzaj_czynnosci_id VARCHAR(20),
    rodzaj_czynnosci_nazwa TEXT,
    rodzaj_podczynnosci_id VARCHAR(20),
    rodzaj_podczynnosci_nazwa TEXT,
    czynnosc_id VARCHAR(20),
    czynnosc_nazwa TEXT,
    data DATE,
    czas_zadania_h VARCHAR(20) -- Importujemy jako tekst ze względu na przecinek (np. 1,5), potem można to skonwertować
);

-- 4. Tabela przychodowa CRM (dane testowe do obliczania marzy)
CREATE TABLE crm_contracts (
    id SERIAL PRIMARY KEY,
    customer_id INT NOT NULL,
    rodzaj_czynnosci_id VARCHAR(20),
    czynnosc_id VARCHAR(20),
    period_date DATE NOT NULL,
    revenue_gross NUMERIC(12, 2) NOT NULL,
    discount_pct NUMERIC(5, 2) NOT NULL DEFAULT 0
);

-- IMPORT DANYCH
COPY cennik FROM '/tmp/cennik.csv' DELIMITER ';' CSV HEADER;
COPY t_prac FROM '/tmp/t_prac.csv' DELIMITER ';' CSV HEADER;

-- timesheet.csv ma 4 puste kolumny techniczne na koncu, wiec ladujemy go przez staging
CREATE TABLE timesheety_import (
    prac_id INT,
    jedn_id INT,
    customer_id INT,
    rodzaj_czynnosci_id VARCHAR(20),
    rodzaj_czynnosci_nazwa TEXT,
    rodzaj_podczynnosci_id VARCHAR(20),
    rodzaj_podczynnosci_nazwa TEXT,
    czynnosc_id VARCHAR(20),
    czynnosc_nazwa TEXT,
    data DATE,
    czas_zadania_h VARCHAR(20),
    extra_1 TEXT,
    extra_2 TEXT,
    extra_3 TEXT,
    extra_4 TEXT
);

COPY timesheety_import FROM '/tmp/timesheet.csv' DELIMITER ';' CSV HEADER;

INSERT INTO timesheety (
    prac_id,
    jedn_id,
    customer_id,
    rodzaj_czynnosci_id,
    rodzaj_czynnosci_nazwa,
    rodzaj_podczynnosci_id,
    rodzaj_podczynnosci_nazwa,
    czynnosc_id,
    czynnosc_nazwa,
    data,
    czas_zadania_h
)
SELECT
    prac_id,
    jedn_id,
    customer_id,
    rodzaj_czynnosci_id,
    rodzaj_czynnosci_nazwa,
    rodzaj_podczynnosci_id,
    rodzaj_podczynnosci_nazwa,
    czynnosc_id,
    czynnosc_nazwa,
    data,
    czas_zadania_h
FROM timesheety_import;

DROP TABLE timesheety_import;

-- SFABRYKOWANE DANE PRZYCHODOWE CRM (MVP demo)
INSERT INTO crm_contracts (customer_id, rodzaj_czynnosci_id, czynnosc_id, period_date, revenue_gross, discount_pct) VALUES
    (111111, '3.1', '3.1.1.1', '26.03.2026', 650, 5),
    (111111, '3.1', '3.1.1.2', '26.03.2026', 420, 10),
    (111111, '3.1', '3.1.1.3', '26.03.2026', 280, 0),
    (133333, '2.1', '2.1.1.3', '26.03.2026', 500, 0),
    (133333, '2.1', '2.1.1.4', '26.03.2026', 480, 5),
    (133333, '2.2', '2.2.2.1', '26.03.2026', 350, 10),
    (155555, '1.1', '1.1.1.2', '26.03.2026', 260, 0),
    (155555, '1.1', '1.1.1.3', '26.03.2026', 260, 0),
    (155555, '1.2', '1.2.1.4', '26.03.2026', 1150, 15);

-- Opcjonalna konwersja czasu pracy z "1,5" na format liczbowy 1.5
-- ALTER TABLE timesheety ALTER COLUMN czas_zadania_h TYPE NUMERIC(10,2) USING REPLACE(czas_zadania_h, ',', '.')::NUMERIC;
