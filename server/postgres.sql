CREATE SCHEMA IF NOT EXISTS orbita;
REVOKE ALL ON SCHEMA orbita FROM PUBLIC;
SET LOCAL search_path TO orbita, pg_catalog;
CREATE TABLE IF NOT EXISTS account (
 id INTEGER PRIMARY KEY,login TEXT UNIQUE NOT NULL,hash TEXT,salt TEXT,
 name TEXT NOT NULL,gender TEXT NOT NULL,city TEXT DEFAULT '',bio TEXT DEFAULT '',
 created BIGINT,balance INTEGER NOT NULL DEFAULT 0 CHECK(balance>=0),
 day INTEGER DEFAULT 0,streak INTEGER DEFAULT 0
);
-- A transactional counter avoids gaps when a registration rolls back.
CREATE TABLE IF NOT EXISTS registration_counter(singleton BOOLEAN PRIMARY KEY CHECK(singleton),last_id INTEGER NOT NULL);
INSERT INTO registration_counter SELECT true,COALESCE(MAX(id),0) FROM account ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION orbita.guard_identity() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP = 'INSERT' THEN
   IF NEW.id IS NOT NULL THEN RAISE EXCEPTION 'expected next account ID'; END IF;
   UPDATE orbita.registration_counter SET last_id=last_id+1 WHERE singleton RETURNING last_id INTO NEW.id;
 ELSIF TG_OP = 'DELETE' OR TG_OP = 'TRUNCATE' THEN
   RAISE EXCEPTION 'account ID cannot be deleted';
 ELSIF NEW.id IS DISTINCT FROM OLD.id OR NEW.login IS DISTINCT FROM OLD.login THEN
   RAISE EXCEPTION 'account identity is permanent';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS identity_fixed ON account;
CREATE TRIGGER identity_fixed BEFORE INSERT OR UPDATE OR DELETE ON account FOR EACH ROW EXECUTE FUNCTION orbita.guard_identity();
DROP TRIGGER IF EXISTS no_truncate ON account;
CREATE TRIGGER no_truncate BEFORE TRUNCATE ON account FOR EACH STATEMENT EXECUTE FUNCTION orbita.guard_identity();
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,uid INTEGER REFERENCES account,expires BIGINT);
CREATE TABLE IF NOT EXISTS ledger(id BIGSERIAL PRIMARY KEY,uid INTEGER REFERENCES account,amount INTEGER,label TEXT,stamp BIGINT,operation TEXT,UNIQUE(uid,operation));
CREATE TABLE IF NOT EXISTS messages(id BIGSERIAL PRIMARY KEY,sender INTEGER REFERENCES account,recipient INTEGER REFERENCES account,body TEXT,stamp BIGINT,seen INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS inbox ON messages(recipient,sender,id);
CREATE TABLE IF NOT EXISTS friends(sender INTEGER REFERENCES account,recipient INTEGER REFERENCES account,PRIMARY KEY(sender,recipient));
CREATE TABLE IF NOT EXISTS alerts(id BIGSERIAL PRIMARY KEY,uid INTEGER REFERENCES account,body TEXT,stamp BIGINT,seen INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS alerts_uid ON alerts(uid,id);
CREATE INDEX IF NOT EXISTS ledger_uid ON ledger(uid,id);
CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY,body TEXT);
CREATE TABLE IF NOT EXISTS room_numbers(n BIGSERIAL PRIMARY KEY);

CREATE TABLE IF NOT EXISTS onboarding(uid INTEGER PRIMARY KEY REFERENCES account(id), birthday TEXT, tutorial INTEGER NOT NULL DEFAULT 1);

CREATE TABLE IF NOT EXISTS topic_messages(id BIGSERIAL PRIMARY KEY,topic INTEGER NOT NULL CHECK(topic BETWEEN 1 AND 6),sender INTEGER NOT NULL REFERENCES account(id),body TEXT NOT NULL,stamp BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS topic_history ON topic_messages(topic,id);

CREATE TABLE IF NOT EXISTS chat_reports(
 reporter INTEGER NOT NULL REFERENCES account(id),topic INTEGER NOT NULL,
 message_id BIGINT NOT NULL, stamp BIGINT NOT NULL,
 PRIMARY KEY(reporter,topic,message_id)
);
ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to INTEGER REFERENCES account(id);
ALTER TABLE topic_messages ADD COLUMN IF NOT EXISTS reply_to INTEGER REFERENCES account(id);

ALTER TABLE chat_reports ADD COLUMN IF NOT EXISTS reason TEXT;
