ALTER TABLE loans
  ADD COLUMN borrower_id integer REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN issued_by_id integer REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN issued_by_name varchar(120);

CREATE INDEX loans_borrower_id ON loans (borrower_id) WHERE borrower_id IS NOT NULL;
CREATE INDEX loans_issued_by_id ON loans (issued_by_id) WHERE issued_by_id IS NOT NULL;
