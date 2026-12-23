-- Individual member credentials for the Chapters & Co. demonstration.
-- Apply once after inspecting the target database. Passwords are never stored
-- here; password_hash contains a salted scrypt verifier only.
CREATE TABLE public.member_auth_credentials (
    member_id       BIGINT PRIMARY KEY
                    REFERENCES public.members (member_id),
    password_hash   TEXT NOT NULL
                    CHECK (password_hash LIKE 'scrypt$%'),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
