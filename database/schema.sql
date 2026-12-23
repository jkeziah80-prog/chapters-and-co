-- Library Management & History Assistant
-- PostgreSQL schema reference for Chapters & Co.
-- The existing Neon database has already been provisioned with the library schema.
--
-- Inventory model: each borrow_records row represents one copy of a title.
-- Checkout code should lock the matching books row, read book_availability,
-- and insert the borrow record in the same transaction to prevent concurrent
-- checkouts from oversubscribing the final available copy.
--
-- Security note: authenticate members and librarians in the trusted backend.
-- Do not expose database credentials to browsers or AI model providers. The
-- members.role column is descriptive data and must not be the sole source of
-- authorization for a request.

BEGIN;

CREATE TABLE members (
    member_id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    member_number    TEXT NOT NULL UNIQUE,
    first_name       TEXT NOT NULL,
    last_name        TEXT NOT NULL,
    email            TEXT,
    role             TEXT NOT NULL DEFAULT 'member'
                     CHECK (role IN ('member', 'librarian', 'admin')),
    status           TEXT NOT NULL DEFAULT 'active'
                     CHECK (status IN ('active', 'suspended', 'closed')),
    joined_at        TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (btrim(member_number) <> ''),
    CHECK (btrim(first_name) <> ''),
    CHECK (btrim(last_name) <> ''),
    CHECK (email IS NULL OR btrim(email) <> '')
);

CREATE UNIQUE INDEX uq_members_email_lower
    ON members (lower(email))
    WHERE email IS NOT NULL;


CREATE TABLE authors (
    author_id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    display_name     TEXT NOT NULL CHECK (btrim(display_name) <> ''),
    biography        TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);


CREATE TABLE book_categories (
    category_id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name             TEXT NOT NULL CHECK (btrim(name) <> ''),
    description      TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX uq_book_categories_name_lower
    ON book_categories (lower(name));


CREATE TABLE books (
    book_id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    isbn             TEXT UNIQUE,
    title            TEXT NOT NULL CHECK (btrim(title) <> ''),
    subtitle         TEXT,
    publisher        TEXT,
    publication_year INTEGER
                     CHECK (publication_year IS NULL
                            OR publication_year BETWEEN 1 AND 9999),
    language_code    TEXT,
    description      TEXT,
    total_copies     INTEGER NOT NULL DEFAULT 0
                     CHECK (total_copies >= 0),
    search_vector    TSVECTOR GENERATED ALWAYS AS (
        setweight(
            to_tsvector('english'::REGCONFIG, coalesce(title, '')),
            'A'
        )
        ||
        setweight(
            to_tsvector('english'::REGCONFIG, coalesce(subtitle, '')),
            'B'
        )
        ||
        setweight(
            to_tsvector('english'::REGCONFIG, coalesce(description, '')),
            'C'
        )
    ) STORED,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (
        isbn IS NULL
        OR isbn ~ '^(97[89][0-9]{10}|[0-9]{9}[0-9X])$'
    )
);

CREATE INDEX ix_books_title_lower
    ON books (lower(title));

CREATE INDEX ix_books_search_vector
    ON books USING GIN (search_vector);


CREATE TABLE book_authors (
    book_id          BIGINT NOT NULL
                     REFERENCES books (book_id) ON DELETE RESTRICT,
    author_id        BIGINT NOT NULL
                     REFERENCES authors (author_id) ON DELETE RESTRICT,
    author_order     SMALLINT NOT NULL DEFAULT 1 CHECK (author_order > 0),
    PRIMARY KEY (book_id, author_id),
    UNIQUE (book_id, author_order)
);

CREATE INDEX ix_book_authors_author_id
    ON book_authors (author_id);


CREATE TABLE book_category_links (
    book_id          BIGINT NOT NULL
                     REFERENCES books (book_id) ON DELETE RESTRICT,
    category_id      BIGINT NOT NULL
                     REFERENCES book_categories (category_id)
                     ON DELETE RESTRICT,
    PRIMARY KEY (book_id, category_id)
);

CREATE INDEX ix_book_category_links_category_id
    ON book_category_links (category_id);


CREATE TABLE borrow_records (
    borrow_record_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    member_id        BIGINT NOT NULL
                     REFERENCES members (member_id) ON DELETE RESTRICT,
    book_id          BIGINT NOT NULL
                     REFERENCES books (book_id) ON DELETE RESTRICT,
    borrowed_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    due_on           DATE NOT NULL,
    notes            TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX ix_borrow_records_member_history
    ON borrow_records (member_id, borrowed_at DESC);

CREATE INDEX ix_borrow_records_book_history
    ON borrow_records (book_id, borrowed_at DESC);

CREATE INDEX ix_borrow_records_due_on
    ON borrow_records (due_on);


CREATE TABLE return_records (
    return_record_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    borrow_record_id BIGINT NOT NULL UNIQUE
                     REFERENCES borrow_records (borrow_record_id)
                     ON DELETE RESTRICT,
    returned_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    received_by      BIGINT
                     REFERENCES members (member_id) ON DELETE SET NULL,
    book_condition   TEXT NOT NULL DEFAULT 'good'
                     CHECK (book_condition IN ('good', 'damaged')),
    notes            TEXT
);

CREATE INDEX ix_return_records_returned_at
    ON return_records (returned_at DESC);


-- Loan state is derived from return activity and the due date, so overdue
-- status naturally changes over time without a scheduled status update.
CREATE VIEW borrow_record_status AS
SELECT
    br.borrow_record_id,
    br.member_id,
    br.book_id,
    br.borrowed_at,
    br.due_on,
    rr.returned_at,
    CASE
        WHEN rr.return_record_id IS NOT NULL THEN 'returned'
        WHEN br.due_on < CURRENT_DATE THEN 'overdue'
        ELSE 'borrowed'
    END AS return_status,
    (rr.return_record_id IS NULL AND br.due_on < CURRENT_DATE) AS is_overdue
FROM borrow_records AS br
LEFT JOIN return_records AS rr
    ON rr.borrow_record_id = br.borrow_record_id;


-- A borrow row represents one physical copy. A return record closes that
-- borrowing and makes one copy available again.
CREATE VIEW book_availability AS
WITH active_loans AS (
    SELECT
        br.book_id,
        COUNT(*) AS active_borrowings
    FROM borrow_records AS br
    LEFT JOIN return_records AS rr
        ON rr.borrow_record_id = br.borrow_record_id
    WHERE rr.return_record_id IS NULL
    GROUP BY br.book_id
)
SELECT
    b.book_id,
    b.title,
    b.total_copies,
    COALESCE(al.active_borrowings, 0) AS active_borrowings,
    (COALESCE(al.active_borrowings, 0) > b.total_copies) AS over_capacity,
    GREATEST(
        b.total_copies - COALESCE(al.active_borrowings, 0),
        0
    ) AS available_copies
FROM books AS b
LEFT JOIN active_loans AS al
    ON al.book_id = b.book_id;


-- Summary for librarian dashboards, popular-book ranking, and overdue review.
CREATE VIEW book_borrowing_statistics AS
SELECT
    b.book_id,
    b.title,
    COUNT(br.borrow_record_id) AS total_borrows,
    COUNT(br.borrow_record_id)
        FILTER (WHERE br.borrowed_at >= CURRENT_DATE - 30)
        AS borrows_last_30_days,
    COUNT(br.borrow_record_id)
        FILTER (WHERE rr.return_record_id IS NULL)
        AS currently_on_loan,
    COUNT(br.borrow_record_id)
        FILTER (
            WHERE rr.return_record_id IS NULL
              AND br.due_on < CURRENT_DATE
        ) AS overdue_loans
FROM books AS b
LEFT JOIN borrow_records AS br
    ON br.book_id = b.book_id
LEFT JOIN return_records AS rr
    ON rr.borrow_record_id = br.borrow_record_id
GROUP BY b.book_id, b.title;

COMMIT;
