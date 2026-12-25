-- Clears demo work and sign-ins. Accounts, batches and the grading limit stay.
-- Child tables come first. Every new table belongs here or in the kept list in tests/deploy.spec.ts.
DELETE FROM session;
DELETE FROM verification;
DELETE FROM drafts;
DELETE FROM score_reviews;
DELETE FROM exclusions;
DELETE FROM release_rules;
DELETE FROM grading_charges;
DELETE FROM grading_jobs;
DELETE FROM submissions;
DELETE FROM labs;
