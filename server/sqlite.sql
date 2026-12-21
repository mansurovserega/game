PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS account(id INTEGER PRIMARY KEY AUTOINCREMENT,login TEXT UNIQUE NOT NULL,hash TEXT,salt TEXT,name TEXT NOT NULL,gender TEXT NOT NULL,city TEXT DEFAULT '',bio TEXT DEFAULT '',created INTEGER,balance INTEGER NOT NULL DEFAULT 0 CHECK(balance>=0),day INTEGER DEFAULT 0,streak INTEGER DEFAULT 0);
-- Registration numbers stay attached to their original identity.
CREATE TRIGGER IF NOT EXISTS account_identity_fixed BEFORE UPDATE ON account
WHEN NEW.id IS NOT OLD.id OR NEW.login IS NOT OLD.login
BEGIN SELECT RAISE(ABORT,'account identity is permanent'); END;
CREATE TRIGGER IF NOT EXISTS account_no_delete BEFORE DELETE ON account
BEGIN SELECT RAISE(ABORT,'account ID cannot be deleted'); END;
-- REPLACE can implicitly delete a row without firing DELETE triggers.
CREATE TRIGGER IF NOT EXISTS account_no_replace BEFORE INSERT ON account
WHEN EXISTS(SELECT 1 FROM account WHERE id=NEW.id OR login=NEW.login)
BEGIN SELECT RAISE(ABORT,'account identity already exists'); END;
CREATE TRIGGER IF NOT EXISTS account_sequence AFTER INSERT ON account
WHEN NEW.id <> (SELECT MAX(id) FROM account)
  OR NEW.id <> COALESCE((SELECT MAX(id) FROM account WHERE id < NEW.id),0)+1
BEGIN SELECT RAISE(ABORT,'expected next account ID'); END;
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,uid INTEGER REFERENCES account,expires INTEGER);
CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY,uid INTEGER REFERENCES account,amount INTEGER,label TEXT,stamp INTEGER,operation TEXT,UNIQUE(uid,operation));
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY,sender INTEGER REFERENCES account,recipient INTEGER REFERENCES account,body TEXT,stamp INTEGER,seen INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS inbox ON messages(recipient,sender,id);
CREATE TABLE IF NOT EXISTS friends(sender INTEGER REFERENCES account,recipient INTEGER REFERENCES account,PRIMARY KEY(sender,recipient));
CREATE TABLE IF NOT EXISTS alerts(id INTEGER PRIMARY KEY,uid INTEGER REFERENCES account,body TEXT,stamp INTEGER,seen INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY,body TEXT);
CREATE TABLE IF NOT EXISTS room_numbers(n INTEGER PRIMARY KEY AUTOINCREMENT);

CREATE TABLE IF NOT EXISTS onboarding(uid INTEGER PRIMARY KEY REFERENCES account(id), birthday TEXT, tutorial INTEGER NOT NULL DEFAULT 1);

CREATE TABLE IF NOT EXISTS topic_messages(id INTEGER PRIMARY KEY,topic INTEGER NOT NULL CHECK(topic BETWEEN 1 AND 6),sender INTEGER NOT NULL REFERENCES account(id),body TEXT NOT NULL,stamp BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS topic_history ON topic_messages(topic,id);

CREATE TABLE IF NOT EXISTS chat_reports(
 reporter INTEGER NOT NULL REFERENCES account(id),topic INTEGER NOT NULL,
 message_id BIGINT NOT NULL, stamp BIGINT NOT NULL,
 PRIMARY KEY(reporter,topic,message_id)
);
CREATE TABLE IF NOT EXISTS staff(uid INTEGER PRIMARY KEY REFERENCES account(id),level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 4),is_founder INTEGER NOT NULL DEFAULT 0, suspended BIGINT NOT NULL DEFAULT 0, scope INTEGER NOT NULL DEFAULT 0, appointed BIGINT NOT NULL, CHECK(is_founder=0 OR level=4));
CREATE TABLE IF NOT EXISTS staff_log(id TEXT PRIMARY KEY,actor INTEGER NOT NULL,action TEXT NOT NULL,target INTEGER NOT NULL,detail TEXT NOT NULL,stamp BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS staff_cases(id TEXT PRIMARY KEY,kind TEXT NOT NULL,author INTEGER NOT NULL,target INTEGER NOT NULL,assignee INTEGER NOT NULL DEFAULT 0,topic INTEGER NOT NULL DEFAULT -1,message_id BIGINT,body TEXT NOT NULL,stamp BIGINT NOT NULL,closed INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS restrictions(id TEXT PRIMARY KEY,actor INTEGER NOT NULL,target INTEGER NOT NULL,kind TEXT NOT NULL,topic INTEGER NOT NULL,expires BIGINT NOT NULL,reason TEXT NOT NULL,stamp BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS restriction_user ON restrictions(target,expires);
CREATE TABLE IF NOT EXISTS hidden_posts(topic INTEGER NOT NULL,message_id BIGINT NOT NULL,stamp BIGINT NOT NULL,PRIMARY KEY(topic,message_id));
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

CREATE TABLE IF NOT EXISTS staff_numbers(number INTEGER PRIMARY KEY AUTOINCREMENT,uid INTEGER UNIQUE NOT NULL REFERENCES account(id));
INSERT INTO staff_numbers(uid) SELECT uid FROM staff WHERE uid NOT IN (SELECT uid FROM staff_numbers) ORDER BY appointed,uid;
CREATE TABLE IF NOT EXISTS log_roles(entry TEXT PRIMARY KEY REFERENCES staff_log(id),rank INTEGER NOT NULL);

CREATE TRIGGER IF NOT EXISTS number_staff AFTER INSERT ON staff WHEN NOT EXISTS(SELECT 1 FROM staff_numbers WHERE uid=NEW.uid) BEGIN INSERT INTO staff_numbers(uid) VALUES(NEW.uid); END;
CREATE TRIGGER IF NOT EXISTS permanent_staff_number BEFORE UPDATE ON staff_numbers BEGIN SELECT RAISE(ABORT,'Permanent staff number'); END;
CREATE TRIGGER IF NOT EXISTS keep_staff_number BEFORE DELETE ON staff_numbers BEGIN SELECT RAISE(ABORT,'Permanent staff number'); END;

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
