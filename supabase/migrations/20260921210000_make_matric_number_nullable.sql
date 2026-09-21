-- Make matric_number optional/nullable on voters and guest_voters
ALTER TABLE voters ALTER COLUMN matric_number DROP NOT NULL;
ALTER TABLE guest_voters ALTER COLUMN matric_number DROP NOT NULL;
