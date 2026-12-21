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
CREATE TABLE IF NOT EXISTS staff(uid INTEGER PRIMARY KEY REFERENCES account(id),level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 4),is_founder INTEGER NOT NULL DEFAULT 0, suspended BIGINT NOT NULL DEFAULT 0, scope INTEGER NOT NULL DEFAULT 0, appointed BIGINT NOT NULL, CHECK(is_founder=0 OR level=4));
CREATE TABLE IF NOT EXISTS staff_log(id TEXT PRIMARY KEY,actor INTEGER NOT NULL,action TEXT NOT NULL,target INTEGER NOT NULL,detail TEXT NOT NULL,stamp BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS staff_cases(id TEXT PRIMARY KEY,kind TEXT NOT NULL,author INTEGER NOT NULL,target INTEGER NOT NULL,assignee INTEGER NOT NULL DEFAULT 0,topic INTEGER NOT NULL DEFAULT -1,message_id BIGINT,body TEXT NOT NULL,stamp BIGINT NOT NULL,closed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS restrictions(id TEXT PRIMARY KEY,actor INTEGER NOT NULL,target INTEGER NOT NULL,kind TEXT NOT NULL,topic INTEGER NOT NULL,expires BIGINT NOT NULL,reason TEXT NOT NULL,stamp BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS restriction_user ON restrictions(target,expires);
CREATE TABLE IF NOT EXISTS hidden_posts(topic INTEGER NOT NULL,message_id BIGINT NOT NULL,stamp BIGINT NOT NULL,PRIMARY KEY(topic,message_id));
INSERT INTO staff_cases(id,kind,author,target,topic,message_id,body,stamp)
SELECT 'report-'||r.reporter||'-'||r.topic||'-'||r.message_id,'report',r.reporter,COALESCE(m.sender,t.sender),r.topic,r.message_id,COALESCE(r.reason,'Жалоба'),r.stamp
FROM chat_reports r LEFT JOIN messages m ON r.topic=0 AND m.id=r.message_id AND m.recipient IS NULL LEFT JOIN topic_messages t ON t.topic=r.topic AND t.id=r.message_id WHERE COALESCE(m.sender,t.sender) IS NOT NULL AND NOT EXISTS(SELECT 1 FROM staff_cases c WHERE c.kind='report' AND c.author=r.reporter AND c.topic=r.topic AND c.message_id=r.message_id) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS staff_migrations(name TEXT PRIMARY KEY);
WITH initial AS (INSERT INTO staff_migrations VALUES ('orbita-founder') ON CONFLICT DO NOTHING RETURNING name)
INSERT INTO staff(uid,level,is_founder,appointed) SELECT id,4,1,EXTRACT(EPOCH FROM now())*1000 FROM account,initial WHERE id=1 ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION orbita.protect_founder() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.is_founder=1 THEN RAISE EXCEPTION 'protected founder'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS protect_founder ON staff;
CREATE TRIGGER protect_founder BEFORE UPDATE OR DELETE ON staff FOR EACH ROW EXECUTE FUNCTION orbita.protect_founder();
CREATE TABLE IF NOT EXISTS profile_data(uid INTEGER PRIMARY KEY REFERENCES account(id),photo TEXT,color TEXT,cover TEXT,online_ms BIGINT NOT NULL DEFAULT 0,last_seen BIGINT,inviter INTEGER REFERENCES account(id));
CREATE TABLE IF NOT EXISTS profile_edges(sender INTEGER REFERENCES account(id),recipient INTEGER REFERENCES account(id),kind TEXT NOT NULL,PRIMARY KEY(sender,recipient,kind),CHECK(sender<>recipient));
CREATE TABLE IF NOT EXISTS relationships(lo INTEGER REFERENCES account(id),hi INTEGER REFERENCES account(id),status TEXT,started BIGINT,proposer INTEGER,proposal TEXT,level INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(lo,hi),CHECK(lo<hi));
CREATE TABLE IF NOT EXISTS game_events(event_id TEXT,uid INTEGER REFERENCES account(id),metric INTEGER,amount INTEGER NOT NULL,PRIMARY KEY(event_id,uid,metric));
CREATE INDEX IF NOT EXISTS game_totals ON game_events(uid,metric);
CREATE TABLE IF NOT EXISTS missions(code TEXT PRIMARY KEY,category TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS mission_progress(uid INTEGER REFERENCES account(id),code TEXT REFERENCES missions(code),PRIMARY KEY(uid,code));

CREATE TABLE IF NOT EXISTS preferences(uid INTEGER PRIMARY KEY REFERENCES account(id),messages TEXT DEFAULT 'all',presence TEXT DEFAULT 'all',invites TEXT DEFAULT 'friends',sounds INTEGER DEFAULT 1,city_id INTEGER);
CREATE TABLE IF NOT EXISTS interests(sender INTEGER REFERENCES account(id),recipient INTEGER REFERENCES account(id),first_at BIGINT,last_at BIGINT,PRIMARY KEY(sender,recipient));
CREATE TABLE IF NOT EXISTS pictures(pic TEXT PRIMARY KEY,uid INTEGER REFERENCES account(id),slot INTEGER,wide INTEGER,original BYTEA,preview BYTEA,crop TEXT,created BIGINT,UNIQUE(uid,slot));
CREATE INDEX IF NOT EXISTS picture_owner ON pictures(uid);

CREATE TABLE IF NOT EXISTS app_controls(setting TEXT PRIMARY KEY,paused INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS staff_numbers(number SERIAL PRIMARY KEY,uid INTEGER UNIQUE NOT NULL REFERENCES account(id));
INSERT INTO staff_numbers(uid) SELECT uid FROM staff WHERE uid NOT IN (SELECT uid FROM staff_numbers) ORDER BY appointed,uid;
CREATE TABLE IF NOT EXISTS log_roles(entry TEXT PRIMARY KEY REFERENCES staff_log(id),rank INTEGER NOT NULL);

CREATE OR REPLACE FUNCTION orbita.allocate_staff_number() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
IF NOT EXISTS(SELECT 1 FROM orbita.staff_numbers WHERE uid=NEW.uid) THEN INSERT INTO orbita.staff_numbers(uid) VALUES(NEW.uid); END IF;
RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS number_staff ON staff;
CREATE TRIGGER number_staff AFTER INSERT ON staff FOR EACH ROW EXECUTE FUNCTION orbita.allocate_staff_number();
CREATE OR REPLACE FUNCTION orbita.lock_staff_number() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Permanent staff number'; END $$;
DROP TRIGGER IF EXISTS permanent_staff_number ON staff_numbers;
CREATE TRIGGER permanent_staff_number BEFORE UPDATE OR DELETE ON staff_numbers FOR EACH ROW EXECUTE FUNCTION orbita.lock_staff_number();

CREATE TABLE IF NOT EXISTS chat_migrations(name TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS chat_prefs(uid INTEGER REFERENCES account(id),topic INTEGER,last_read BIGINT DEFAULT 0,favorite INTEGER DEFAULT 0,muted INTEGER DEFAULT 0,PRIMARY KEY(uid,topic));
CREATE TABLE IF NOT EXISTS chat_reactions(topic INTEGER,message_id BIGINT,uid INTEGER REFERENCES account(id),emoji TEXT,PRIMARY KEY(topic,message_id,uid));
CREATE TABLE IF NOT EXISTS chat_pins(topic INTEGER PRIMARY KEY,message_id BIGINT);

CREATE TABLE IF NOT EXISTS arrows_games(
 id TEXT PRIMARY KEY, started BIGINT NOT NULL, status TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS arrows_participants(
 game TEXT REFERENCES arrows_games(id), uid INTEGER REFERENCES account(id),
 seat INTEGER NOT NULL, PRIMARY KEY(game,uid)
);
CREATE TABLE IF NOT EXISTS arrows_selections(
 game TEXT REFERENCES arrows_games(id), sender INTEGER, recipient INTEGER,
 PRIMARY KEY(game,sender,recipient)
);
ALTER TABLE arrows_selections ADD COLUMN IF NOT EXISTS quantity INTEGER NOT NULL DEFAULT 1 CHECK(quantity BETWEEN 1 AND 10);
CREATE TABLE IF NOT EXISTS arrows_matches(
 game TEXT REFERENCES arrows_games(id), a INTEGER, b INTEGER, PRIMARY KEY(game,a,b)
);
CREATE TABLE IF NOT EXISTS arrows_ratings(
 game TEXT REFERENCES arrows_games(id), sender INTEGER, recipient INTEGER,
 stars INTEGER CHECK(stars BETWEEN 1 AND 5), PRIMARY KEY(game,sender,recipient)
);
CREATE TABLE IF NOT EXISTS arrows_rewards(
 game TEXT REFERENCES arrows_games(id), sender INTEGER, recipient INTEGER,
 points INTEGER CHECK(points IN (0,25,50,75,100)), PRIMARY KEY(game,sender,recipient)
);
CREATE TABLE IF NOT EXISTS arrows_statistics(
 uid INTEGER PRIMARY KEY REFERENCES account(id), played INTEGER NOT NULL,
 sent INTEGER NOT NULL, received INTEGER NOT NULL, mutual INTEGER NOT NULL, sympathy BIGINT NOT NULL
);
