-- Chapters & Co. fictional demonstration seed, version 1.
-- Review only: this script has not been executed.
-- Run with psql only after explicit approval. It uses one transaction and
-- inserts rows only; it does not alter or delete existing records or schema.
\set ON_ERROR_STOP on

BEGIN;

-- Serialize copies of this seed script. This also makes the notes/biography
-- markers below a safe idempotency key without adding schema objects.
SELECT pg_advisory_xact_lock(762081994);

CREATE TEMP TABLE _seed_categories (
    seed_no INTEGER PRIMARY KEY,
    name TEXT NOT NULL
) ON COMMIT DROP;

INSERT INTO _seed_categories (seed_no, name) VALUES
    (1, 'Literary Fiction'),
    (2, 'Mystery'),
    (3, 'Science Fiction'),
    (4, 'Fantasy'),
    (5, 'History'),
    (6, 'Biography'),
    (7, 'Science & Nature'),
    (8, 'Young Adult');

CREATE TEMP TABLE _seed_authors (
    seed_no INTEGER PRIMARY KEY,
    display_name TEXT NOT NULL,
    biography TEXT NOT NULL
) ON COMMIT DROP;

WITH names AS (
    SELECT
        n AS seed_no,
        (ARRAY[
            'Ada', 'Mira', 'Soren', 'Elian', 'Nia', 'Theo', 'Imani', 'Rowan',
            'Celeste', 'Arlo', 'Freya', 'Kiran', 'Leona', 'Emmett', 'Amara',
            'Jules', 'Talia', 'Dorian', 'Wren', 'Elias', 'Noor', 'Callum',
            'Anika', 'Felix', 'Lyra'
        ])[((n - 1) % 25) + 1] AS first_name,
        (ARRAY[
            'Vale', 'Mercer', 'Solis', 'Arden', 'Bell', 'Finch', 'Marlowe',
            'Ellis', 'Sato', 'Quinn', 'Reyes', 'Hale', 'North', 'Avery',
            'Calder', 'Linden', 'Monroe', 'Rivers', 'Ashford', 'Pike'
        ])[(((n - 1) / 25) + 1)] AS last_name
    FROM generate_series(1, 500) AS series(n)
)
INSERT INTO _seed_authors (seed_no, display_name, biography)
SELECT
    seed_no,
    first_name || ' ' || last_name,
    'CHCO-DEMO-SEED-V1:AUTHOR:' || lpad(seed_no::TEXT, 4, '0') ||
        '. Fictional author for the Chapters & Co. demonstration.'
FROM names;

CREATE TEMP TABLE _seed_members (
    seed_no INTEGER PRIMARY KEY,
    member_number TEXT NOT NULL UNIQUE,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    joined_at TIMESTAMPTZ NOT NULL
) ON COMMIT DROP;

INSERT INTO _seed_members
    (seed_no, member_number, first_name, last_name, email, joined_at)
SELECT
    n,
    'CHCO-DEMO-V1-M-' || lpad(n::TEXT, 4, '0'),
    (ARRAY[
        'Ari', 'Mina', 'Sam', 'Noah', 'Iris', 'Omar', 'Lena', 'Kai', 'Zoe',
        'Evan', 'Maya', 'Ravi', 'Nora', 'Leo', 'Esme', 'Theo', 'Asha', 'Milo',
        'June', 'Ilan', 'Ada', 'Remy', 'Tara', 'Eli', 'Nina'
    ])[((n - 1) % 25) + 1],
    (ARRAY[
        'Brooks', 'Carter', 'Dawson', 'Ellis', 'Foster', 'Grant', 'Hayes',
        'Irwin', 'Jordan', 'Kelly', 'Lane', 'Morgan', 'Nolan', 'Owens',
        'Parker', 'Reed', 'Shaw', 'Turner', 'Vega', 'Wells'
    ])[(((n - 1) / 25) % 20) + 1],
    'chco-demo-v1-member-' || lpad(n::TEXT, 4, '0') || '@example.test',
    (CURRENT_DATE - (1 + ((n * 13) % 2400)))::TIMESTAMPTZ
FROM generate_series(1, 1000) AS series(n);

CREATE TEMP TABLE _seed_books (
    seed_no INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    isbn TEXT NOT NULL UNIQUE,
    subtitle TEXT NOT NULL,
    publisher TEXT NOT NULL,
    publication_year INTEGER NOT NULL,
    language_code TEXT NOT NULL,
    description TEXT NOT NULL,
    total_copies INTEGER NOT NULL,
    author_1_no INTEGER NOT NULL,
    author_2_no INTEGER,
    category_no INTEGER NOT NULL
) ON COMMIT DROP;

WITH raw_books AS (
    SELECT
        n AS seed_no,
        format(
            'The %s %s of %s (Volume %s)',
            (ARRAY['Amber', 'Hidden', 'Quiet', 'Distant', 'Silver', 'Winter', 'Forgotten', 'Green', 'Midnight', 'Paper'])[(n % 10) + 1],
            (ARRAY['Atlas', 'Orchard', 'Library', 'Tide', 'Archive', 'Garden', 'Compass', 'Lantern', 'River', 'Map'])[(((n - 1) / 10) % 10) + 1],
            (ARRAY['the North', 'the Valley', 'the Island', 'the City', 'the Coast', 'the Mountain', 'the Forest', 'the Village', 'the Harbor', 'the Desert'])[(((n - 1) / 100) % 10) + 1],
            (((n - 1) / 1000) + 1)
        ) AS title,
        '978' || lpad(n::TEXT, 9, '0') AS isbn_prefix,
        format('A Chapters & Co. fictional volume in series %s.', (((n - 1) / 1000) + 1)) AS subtitle,
        (ARRAY['Northstar House', 'Willowbridge Press', 'Copper Finch Books', 'Harborlight Editions', 'Juniper & Quill'])[((n - 1) % 5) + 1] AS publisher,
        1950 + (n % 77) AS publication_year,
        'en'::TEXT AS language_code,
        format('Fictional demonstration title %s. Created for Chapters & Co.', lpad(n::TEXT, 4, '0')) AS description,
        2 + ((n * 7) % 5) AS total_copies,
        ((n - 1) % 500) + 1 AS author_1_no,
        CASE WHEN n <= 1000 THEN ((n + 135) % 500) + 1 ELSE NULL END AS author_2_no,
        ((n - 1) % 8) + 1 AS category_no
    FROM generate_series(1, 5000) AS series(n)
), isbn_checks AS (
    SELECT
        raw_books.*,
        (10 - (
            SELECT sum(
                substr(raw_books.isbn_prefix, digit_position, 1)::INTEGER *
                CASE WHEN digit_position % 2 = 1 THEN 1 ELSE 3 END
            ) % 10
            FROM generate_series(1, 12) AS digits(digit_position)
        )) % 10 AS isbn_check_digit
    FROM raw_books
)
INSERT INTO _seed_books
    (seed_no, title, isbn, subtitle, publisher, publication_year,
     language_code, description, total_copies, author_1_no, author_2_no, category_no)
SELECT
    seed_no,
    title,
    isbn_prefix || isbn_check_digit::TEXT,
    subtitle,
    publisher,
    publication_year,
    language_code,
    description,
    total_copies,
    author_1_no,
    author_2_no,
    category_no
FROM isbn_checks;

CREATE TEMP TABLE _seed_loans (
    seed_no INTEGER PRIMARY KEY,
    member_no INTEGER NOT NULL,
    book_no INTEGER NOT NULL,
    borrowed_at TIMESTAMPTZ NOT NULL,
    due_on DATE NOT NULL,
    returned_at TIMESTAMPTZ,
    loan_marker TEXT NOT NULL UNIQUE,
    return_marker TEXT
) ON COMMIT DROP;

WITH numbered AS (
    SELECT
        n AS seed_no,
        CASE
            WHEN n <= 1500 THEN ((n - 1) % 100) + 1
            WHEN n <= 3500 THEN 101 + ((n - 1501) % 400)
            ELSE 501 + ((n - 3501) % 1500)
        END AS book_no,
        ((n - 1) * 37 % 1000) + 1 AS member_no,
        CASE
            WHEN n <= 4250 THEN CURRENT_DATE - (60 + ((n * 19) % 700))
            WHEN n <= 4625 THEN CURRENT_DATE - (((n - 4251) % 30) + 1) - 14
            ELSE CURRENT_DATE + ((n - 4626) % 15) - 14
        END AS borrowed_date,
        CASE
            WHEN n <= 4250 THEN CURRENT_DATE - (60 + ((n * 19) % 700)) + 14
            WHEN n <= 4625 THEN CURRENT_DATE - (((n - 4251) % 30) + 1)
            ELSE CURRENT_DATE + ((n - 4626) % 15)
        END AS due_date
    FROM generate_series(1, 5000) AS series(n)
)
INSERT INTO _seed_loans
    (seed_no, member_no, book_no, borrowed_at, due_on, returned_at, loan_marker, return_marker)
SELECT
    seed_no,
    member_no,
    book_no,
    borrowed_date::TIMESTAMPTZ,
    due_date,
    CASE
        WHEN seed_no <= 4250
        THEN (borrowed_date + (7 + (seed_no % 24)))::TIMESTAMPTZ
        ELSE NULL
    END,
    'CHCO-DEMO-SEED-V1:LOAN:' || lpad(seed_no::TEXT, 5, '0'),
    CASE
        WHEN seed_no <= 4250
        THEN 'CHCO-DEMO-SEED-V1:RETURN:' || lpad(seed_no::TEXT, 5, '0')
        ELSE NULL
    END
FROM numbered;

-- Pre-insertion snapshot: these totals are shown again after seeding.
CREATE TEMP TABLE _seed_pre_counts (
    table_name TEXT PRIMARY KEY,
    row_count BIGINT NOT NULL
) ON COMMIT DROP;

INSERT INTO _seed_pre_counts (table_name, row_count) VALUES
    ('members', (SELECT count(*) FROM public.members)),
    ('authors', (SELECT count(*) FROM public.authors)),
    ('book_categories', (SELECT count(*) FROM public.book_categories)),
    ('books', (SELECT count(*) FROM public.books)),
    ('book_authors', (SELECT count(*) FROM public.book_authors)),
    ('book_category_links', (SELECT count(*) FROM public.book_category_links)),
    ('borrow_records', (SELECT count(*) FROM public.borrow_records)),
    ('return_records', (SELECT count(*) FROM public.return_records));

SELECT 'pre-insertion' AS snapshot, table_name, row_count
FROM _seed_pre_counts
ORDER BY table_name;

SELECT
    (SELECT count(*) FROM public.members
     WHERE member_number LIKE 'CHCO-DEMO-V1-M-%') AS demo_members_before,
    (SELECT count(*) FROM public.authors
     WHERE biography LIKE 'CHCO-DEMO-SEED-V1:AUTHOR:%') AS demo_authors_before,
    (SELECT count(*) FROM public.book_categories AS c
     JOIN _seed_categories AS s ON lower(s.name) = lower(c.name)) AS demo_categories_before,
    (SELECT count(*) FROM public.books AS b
     JOIN _seed_books AS s ON s.isbn = b.isbn AND s.title = b.title) AS demo_books_before,
    (SELECT count(*) FROM public.borrow_records
     WHERE notes LIKE 'CHCO-DEMO-SEED-V1:LOAN:%') AS demo_loans_before,
    (SELECT count(*) FROM public.return_records
     WHERE notes LIKE 'CHCO-DEMO-SEED-V1:RETURN:%') AS demo_returns_before;

CREATE TEMP TABLE _seed_pre_seed_counts (
    seed_kind TEXT PRIMARY KEY,
    row_count BIGINT NOT NULL
) ON COMMIT DROP;

INSERT INTO _seed_pre_seed_counts (seed_kind, row_count) VALUES
    ('loans', (SELECT count(*) FROM public.borrow_records
               WHERE notes LIKE 'CHCO-DEMO-SEED-V1:LOAN:%')),
    ('returns', (SELECT count(*) FROM public.return_records
                 WHERE notes LIKE 'CHCO-DEMO-SEED-V1:RETURN:%'));

-- Abort rather than mistake a natural-key collision for an already-seeded row.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.members AS m
        JOIN _seed_members AS s ON s.member_number = m.member_number
        WHERE m.first_name <> s.first_name
           OR m.last_name <> s.last_name
           OR lower(coalesce(m.email, '')) <> lower(s.email)
    ) THEN
        RAISE EXCEPTION 'Seed member-number collision with different existing data.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.members AS m
        JOIN _seed_members AS s ON lower(m.email) = lower(s.email)
        WHERE m.member_number <> s.member_number
    ) THEN
        RAISE EXCEPTION 'Seed email collision with a different existing member.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.authors AS a
        JOIN _seed_authors AS s ON a.biography = s.biography
        WHERE a.display_name <> s.display_name
    ) THEN
        RAISE EXCEPTION 'Seed author-marker collision with different existing data.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.books AS b
        JOIN _seed_books AS s ON b.isbn = s.isbn
        WHERE b.title <> s.title
    ) THEN
        RAISE EXCEPTION 'Seed ISBN collision with a different existing book.';
    END IF;
END;
$$;

-- Insert parent rows in batches of 500. Conflict clauses only skip rows;
-- existing rows are never updated or deleted.
DO $$
DECLARE
    batch_start INTEGER;
BEGIN
    FOR batch_start IN 1..500 BY 500 LOOP
        INSERT INTO public.authors (display_name, biography)
        SELECT s.display_name, s.biography
        FROM _seed_authors AS s
        WHERE s.seed_no BETWEEN batch_start AND batch_start + 499
          AND NOT EXISTS (
              SELECT 1 FROM public.authors AS a WHERE a.biography = s.biography
          );
    END LOOP;
END;
$$;

DO $$
DECLARE
    batch_start INTEGER;
BEGIN
    FOR batch_start IN 1..1000 BY 500 LOOP
        INSERT INTO public.members
            (member_number, first_name, last_name, email, role, status, joined_at)
        SELECT
            s.member_number, s.first_name, s.last_name, s.email,
            'member', 'active', s.joined_at
        FROM _seed_members AS s
        WHERE s.seed_no BETWEEN batch_start AND batch_start + 499
        ON CONFLICT (member_number) DO NOTHING;
    END LOOP;
END;
$$;

-- Category names have a case-insensitive unique index; reuse matching rows.
INSERT INTO public.book_categories (name, description)
SELECT s.name, 'Chapters & Co. demonstration category.'
FROM _seed_categories AS s
WHERE NOT EXISTS (
    SELECT 1
    FROM public.book_categories AS c
    WHERE lower(c.name) = lower(s.name)
);

DO $$
DECLARE
    batch_start INTEGER;
BEGIN
    FOR batch_start IN 1..5000 BY 500 LOOP
        INSERT INTO public.books
            (isbn, title, subtitle, publisher, publication_year,
             language_code, description, total_copies)
        SELECT
            s.isbn, s.title, s.subtitle, s.publisher, s.publication_year,
            s.language_code, s.description, s.total_copies
        FROM _seed_books AS s
        WHERE s.seed_no BETWEEN batch_start AND batch_start + 499
        ON CONFLICT (isbn) DO NOTHING;
    END LOOP;
END;
$$;

-- Resolve generated identity values from stable seed keys, never fixed IDs.
CREATE TEMP TABLE _seed_author_ids ON COMMIT DROP AS
SELECT s.seed_no, a.author_id
FROM _seed_authors AS s
JOIN public.authors AS a
  ON a.biography = s.biography AND a.display_name = s.display_name;

CREATE TEMP TABLE _seed_member_ids ON COMMIT DROP AS
SELECT s.seed_no, m.member_id
FROM _seed_members AS s
JOIN public.members AS m ON m.member_number = s.member_number;

CREATE TEMP TABLE _seed_category_ids ON COMMIT DROP AS
SELECT s.seed_no, c.category_id
FROM _seed_categories AS s
JOIN public.book_categories AS c ON lower(c.name) = lower(s.name);

CREATE TEMP TABLE _seed_book_ids ON COMMIT DROP AS
SELECT s.seed_no, b.book_id
FROM _seed_books AS s
JOIN public.books AS b ON b.isbn = s.isbn AND b.title = s.title;

DO $$
BEGIN
    IF (SELECT count(*) FROM _seed_author_ids) <> 500
       OR (SELECT count(*) FROM _seed_member_ids) <> 1000
       OR (SELECT count(*) FROM _seed_category_ids) <> 8
       OR (SELECT count(*) FROM _seed_book_ids) <> 5000 THEN
        RAISE EXCEPTION 'A parent seed row could not be resolved; rolling back.';
    END IF;
END;
$$;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM _seed_loans AS s
        JOIN public.borrow_records AS br ON br.notes = s.loan_marker
        JOIN _seed_member_ids AS m ON m.seed_no = s.member_no
        JOIN _seed_book_ids AS b ON b.seed_no = s.book_no
        WHERE br.member_id <> m.member_id
           OR br.book_id <> b.book_id
    ) THEN
        RAISE EXCEPTION 'Seed loan-marker collision with different existing data.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM _seed_loans AS s
        JOIN public.return_records AS rr ON rr.notes = s.return_marker
        JOIN public.borrow_records AS br ON br.notes = s.loan_marker
        WHERE s.return_marker IS NOT NULL
          AND rr.borrow_record_id <> br.borrow_record_id
    ) THEN
        RAISE EXCEPTION 'Seed return-marker collision with different existing data.';
    END IF;
END;
$$;

CREATE TEMP TABLE _seed_expected_book_authors (
    book_id BIGINT NOT NULL,
    author_id BIGINT NOT NULL,
    author_order SMALLINT NOT NULL,
    PRIMARY KEY (book_id, author_id),
    UNIQUE (book_id, author_order)
) ON COMMIT DROP;

INSERT INTO _seed_expected_book_authors (book_id, author_id, author_order)
SELECT b.book_id, a.author_id, 1
FROM _seed_books AS s
JOIN _seed_book_ids AS b ON b.seed_no = s.seed_no
JOIN _seed_author_ids AS a ON a.seed_no = s.author_1_no
UNION ALL
SELECT b.book_id, a.author_id, 2
FROM _seed_books AS s
JOIN _seed_book_ids AS b ON b.seed_no = s.seed_no
JOIN _seed_author_ids AS a ON a.seed_no = s.author_2_no
WHERE s.author_2_no IS NOT NULL;

CREATE TEMP TABLE _seed_expected_book_categories (
    book_id BIGINT NOT NULL,
    category_id BIGINT NOT NULL,
    PRIMARY KEY (book_id, category_id)
) ON COMMIT DROP;

INSERT INTO _seed_expected_book_categories (book_id, category_id)
SELECT b.book_id, c.category_id
FROM _seed_books AS s
JOIN _seed_book_ids AS b ON b.seed_no = s.seed_no
JOIN _seed_category_ids AS c ON c.seed_no = s.category_no;

DO $$
BEGIN
    IF (SELECT count(*) FROM _seed_expected_book_authors) <> 6000
       OR (SELECT count(*) FROM _seed_expected_book_categories) <> 5000 THEN
        RAISE EXCEPTION 'Seed relationship staging count is incorrect.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM _seed_expected_book_authors AS e
        LEFT JOIN public.books AS b ON b.book_id = e.book_id
        LEFT JOIN public.authors AS a ON a.author_id = e.author_id
        WHERE b.book_id IS NULL OR a.author_id IS NULL
    ) THEN
        RAISE EXCEPTION 'A staged book-author relationship has a missing parent.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM _seed_expected_book_categories AS e
        LEFT JOIN public.books AS b ON b.book_id = e.book_id
        LEFT JOIN public.book_categories AS c ON c.category_id = e.category_id
        WHERE b.book_id IS NULL OR c.category_id IS NULL
    ) THEN
        RAISE EXCEPTION 'A staged book-category relationship has a missing parent.';
    END IF;
END;
$$;

-- Insert relationship rows in book batches; composite keys make reruns safe.
DO $$
DECLARE
    batch_start INTEGER;
BEGIN
    FOR batch_start IN 1..5000 BY 500 LOOP
        INSERT INTO public.book_authors (book_id, author_id, author_order)
        SELECT e.book_id, e.author_id, e.author_order
        FROM _seed_expected_book_authors AS e
        JOIN _seed_book_ids AS b ON b.book_id = e.book_id
        WHERE b.seed_no BETWEEN batch_start AND batch_start + 499
        ON CONFLICT DO NOTHING;

        INSERT INTO public.book_category_links (book_id, category_id)
        SELECT e.book_id, e.category_id
        FROM _seed_expected_book_categories AS e
        JOIN _seed_book_ids AS b ON b.book_id = e.book_id
        WHERE b.seed_no BETWEEN batch_start AND batch_start + 499
        ON CONFLICT DO NOTHING;
    END LOOP;
END;
$$;

-- The loan marker is deterministic. The advisory lock serializes repeated runs;
-- NOT EXISTS avoids duplicate loan rows without changing existing rows.
DO $$
DECLARE
    batch_start INTEGER;
BEGIN
    FOR batch_start IN 1..5000 BY 500 LOOP
        INSERT INTO public.borrow_records
            (member_id, book_id, borrowed_at, due_on, notes)
        SELECT m.member_id, b.book_id, s.borrowed_at, s.due_on, s.loan_marker
        FROM _seed_loans AS s
        JOIN _seed_member_ids AS m ON m.seed_no = s.member_no
        JOIN _seed_book_ids AS b ON b.seed_no = s.book_no
        WHERE s.seed_no BETWEEN batch_start AND batch_start + 499
          AND NOT EXISTS (
              SELECT 1 FROM public.borrow_records AS br
              WHERE br.notes = s.loan_marker
          );
    END LOOP;
END;
$$;

-- Only the first 4,250 deterministic loans receive returns. The existing
-- UNIQUE(return_records.borrow_record_id) constraint is the final safeguard.
DO $$
DECLARE
    batch_start INTEGER;
BEGIN
    FOR batch_start IN 1..4250 BY 500 LOOP
        INSERT INTO public.return_records
            (borrow_record_id, returned_at, received_by, book_condition, notes)
        SELECT
            br.borrow_record_id,
            s.returned_at,
            NULL,
            CASE WHEN s.seed_no % 25 = 0 THEN 'damaged' ELSE 'good' END,
            s.return_marker
        FROM _seed_loans AS s
        JOIN public.borrow_records AS br ON br.notes = s.loan_marker
        WHERE s.seed_no BETWEEN batch_start AND batch_start + 499
          AND s.returned_at IS NOT NULL
          AND NOT EXISTS (
              SELECT 1 FROM public.return_records AS rr
              WHERE rr.borrow_record_id = br.borrow_record_id
          )
        ON CONFLICT (borrow_record_id) DO NOTHING;
    END LOOP;
END;
$$;

-- Post-insertion total counts (existing rows remain included and preserved).
CREATE TEMP TABLE _seed_post_counts (
    table_name TEXT PRIMARY KEY,
    row_count BIGINT NOT NULL
) ON COMMIT DROP;

INSERT INTO _seed_post_counts (table_name, row_count) VALUES
    ('members', (SELECT count(*) FROM public.members)),
    ('authors', (SELECT count(*) FROM public.authors)),
    ('book_categories', (SELECT count(*) FROM public.book_categories)),
    ('books', (SELECT count(*) FROM public.books)),
    ('book_authors', (SELECT count(*) FROM public.book_authors)),
    ('book_category_links', (SELECT count(*) FROM public.book_category_links)),
    ('borrow_records', (SELECT count(*) FROM public.borrow_records)),
    ('return_records', (SELECT count(*) FROM public.return_records));

SELECT
    p.table_name,
    p.row_count AS rows_before,
    n.row_count AS rows_after,
    n.row_count - p.row_count AS rows_added
FROM _seed_pre_counts AS p
JOIN _seed_post_counts AS n USING (table_name)
ORDER BY p.table_name;

DO $$
DECLARE
    returned_count BIGINT;
    overdue_count BIGINT;
    borrowed_count BIGINT;
    active_count BIGINT;
    loans_before BIGINT;
BEGIN
    IF (SELECT count(*) FROM public.members
        WHERE member_number LIKE 'CHCO-DEMO-V1-M-%') <> 1000 THEN
        RAISE EXCEPTION 'Post-check failed: expected 1,000 deterministic demo members.';
    END IF;

    IF (SELECT count(*) FROM public.authors
        WHERE biography LIKE 'CHCO-DEMO-SEED-V1:AUTHOR:%') <> 500 THEN
        RAISE EXCEPTION 'Post-check failed: expected 500 deterministic demo authors.';
    END IF;

    IF (SELECT count(*) FROM public.book_categories AS c
        JOIN _seed_categories AS s ON lower(s.name) = lower(c.name)) <> 8 THEN
        RAISE EXCEPTION 'Post-check failed: expected all 8 demo categories.';
    END IF;

    IF (SELECT count(*) FROM public.books AS b
        JOIN _seed_books AS s ON s.isbn = b.isbn AND s.title = b.title) <> 5000 THEN
        RAISE EXCEPTION 'Post-check failed: expected 5,000 deterministic demo books.';
    END IF;

    IF (SELECT count(*) FROM _seed_expected_book_authors AS e
        JOIN public.book_authors AS ba
          ON ba.book_id = e.book_id
         AND ba.author_id = e.author_id
         AND ba.author_order = e.author_order) <> 6000 THEN
        RAISE EXCEPTION 'Post-check failed: expected 6,000 valid book-author links.';
    END IF;

    IF (SELECT count(*) FROM _seed_expected_book_categories AS e
        JOIN public.book_category_links AS bcl
          ON bcl.book_id = e.book_id AND bcl.category_id = e.category_id) <> 5000 THEN
        RAISE EXCEPTION 'Post-check failed: expected 5,000 valid book-category links.';
    END IF;

    IF (SELECT count(*) FROM public.borrow_records
        WHERE notes LIKE 'CHCO-DEMO-SEED-V1:LOAN:%') <> 5000 THEN
        RAISE EXCEPTION 'Post-check failed: expected 5,000 deterministic demo loans.';
    END IF;

    IF (SELECT count(*) FROM public.return_records
        WHERE notes LIKE 'CHCO-DEMO-SEED-V1:RETURN:%') <> 4250 THEN
        RAISE EXCEPTION 'Post-check failed: expected 4,250 deterministic demo returns.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.borrow_records AS br
        JOIN _seed_loans AS s ON s.loan_marker = br.notes
        WHERE br.due_on <= br.borrowed_at::DATE
    ) THEN
        RAISE EXCEPTION 'Post-check failed: a demo due date does not follow its borrowing date.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.return_records AS rr
        JOIN public.borrow_records AS br ON br.borrow_record_id = rr.borrow_record_id
        JOIN _seed_loans AS s ON s.return_marker = rr.notes
        WHERE rr.returned_at < br.borrowed_at
    ) THEN
        RAISE EXCEPTION 'Post-check failed: a demo return predates its borrowing.';
    END IF;

    SELECT
        count(*) FILTER (WHERE s.return_status = 'returned'),
        count(*) FILTER (WHERE s.return_status = 'overdue'),
        count(*) FILTER (WHERE s.return_status = 'borrowed')
    INTO returned_count, overdue_count, borrowed_count
    FROM public.borrow_record_status AS s
    JOIN public.borrow_records AS br ON br.borrow_record_id = s.borrow_record_id
    WHERE br.notes LIKE 'CHCO-DEMO-SEED-V1:LOAN:%';

    active_count := overdue_count + borrowed_count;
    SELECT row_count INTO loans_before
    FROM _seed_pre_seed_counts
    WHERE seed_kind = 'loans';

    IF returned_count <> 4250 OR active_count <> 750 THEN
        RAISE EXCEPTION
            'Post-check failed: expected 4,250 returned and 750 active loans; got % returned and % active.',
            returned_count, active_count;
    END IF;

    IF loans_before = 0 AND (overdue_count <> 375 OR borrowed_count <> 375) THEN
        RAISE EXCEPTION
            'First-run status check failed: expected 375 overdue and 375 active-not-overdue loans; got % and %.',
            overdue_count, borrowed_count;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.book_availability AS av
        JOIN _seed_book_ids AS s ON s.book_id = av.book_id
        WHERE av.over_capacity
           OR av.available_copies < 0
           OR av.active_borrowings > av.total_copies
    ) THEN
        RAISE EXCEPTION 'Post-check failed: demo book availability is inconsistent.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.borrow_records AS br
        JOIN _seed_loans AS s ON s.loan_marker = br.notes
        LEFT JOIN public.members AS m ON m.member_id = br.member_id
        LEFT JOIN public.books AS b ON b.book_id = br.book_id
        WHERE m.member_id IS NULL OR b.book_id IS NULL
    ) THEN
        RAISE EXCEPTION 'Post-check failed: demo loan foreign-key relationship is missing.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.return_records AS rr
        JOIN _seed_loans AS s ON s.return_marker = rr.notes
        LEFT JOIN public.borrow_records AS br ON br.borrow_record_id = rr.borrow_record_id
        WHERE br.borrow_record_id IS NULL
    ) THEN
        RAISE EXCEPTION 'Post-check failed: demo return foreign-key relationship is missing.';
    END IF;
END;
$$;

SELECT 'post-insertion' AS snapshot, table_name, row_count
FROM _seed_post_counts
ORDER BY table_name;

COMMIT;
