-- PharmaCare MVP schema (4 tables)
-- Written for SQLite. Same structure as the Stage 2 ER design.

PRAGMA foreign_keys = ON;

DROP TABLE IF EXISTS Stock_Movements;
DROP TABLE IF EXISTS Dispensing_Orders;
DROP TABLE IF EXISTS Medications;
DROP TABLE IF EXISTS Users;

CREATE TABLE Users (
    user_id        INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name      VARCHAR(100) NOT NULL,
    username       VARCHAR(50)  NOT NULL UNIQUE,
    password_hash  VARCHAR(255) NOT NULL,
    role           VARCHAR(20)  NOT NULL CHECK (role IN ('Admin', 'Pharmacist')),
    is_active      BOOLEAN      NOT NULL DEFAULT 1
);

CREATE TABLE Medications (
    medication_id  INTEGER PRIMARY KEY AUTOINCREMENT,
    code           VARCHAR(30)  NOT NULL UNIQUE,
    name           VARCHAR(120) NOT NULL,
    strength       VARCHAR(50)  NOT NULL,
    batch_number   VARCHAR(50)  NOT NULL,
    expiry_date    DATE         NOT NULL,
    quantity       INTEGER      NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    reorder_level  INTEGER      NOT NULL DEFAULT 0 CHECK (reorder_level >= 0)
);

CREATE INDEX idx_medications_name ON Medications(name);

CREATE TABLE Dispensing_Orders (
    order_id       INTEGER PRIMARY KEY AUTOINCREMENT,
    medication_id  INTEGER  NOT NULL,
    user_id        INTEGER  NOT NULL,
    quantity       INTEGER  NOT NULL CHECK (quantity > 0),
    dispensed_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (medication_id) REFERENCES Medications(medication_id) ON DELETE RESTRICT,
    FOREIGN KEY (user_id)       REFERENCES Users(user_id)             ON DELETE RESTRICT
);

CREATE INDEX idx_orders_medication ON Dispensing_Orders(medication_id);
CREATE INDEX idx_orders_user       ON Dispensing_Orders(user_id);

CREATE TABLE Stock_Movements (
    movement_id    INTEGER PRIMARY KEY AUTOINCREMENT,
    medication_id  INTEGER  NOT NULL,
    user_id        INTEGER  NOT NULL,
    order_id       INTEGER  UNIQUE,              -- only filled for OUT movements
    movement_type  VARCHAR(10) NOT NULL CHECK (movement_type IN ('IN', 'ADJUST', 'OUT')),
    -- ADJUST can be negative (e.g. damaged items), IN and OUT are always positive
    quantity       INTEGER  NOT NULL CHECK (quantity <> 0 AND (quantity > 0 OR movement_type = 'ADJUST')),
    movement_date  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (medication_id) REFERENCES Medications(medication_id)  ON DELETE RESTRICT,
    FOREIGN KEY (user_id)       REFERENCES Users(user_id)              ON DELETE RESTRICT,
    FOREIGN KEY (order_id)      REFERENCES Dispensing_Orders(order_id) ON DELETE RESTRICT
);

CREATE INDEX idx_movements_medication ON Stock_Movements(medication_id);
CREATE INDEX idx_movements_user       ON Stock_Movements(user_id);
