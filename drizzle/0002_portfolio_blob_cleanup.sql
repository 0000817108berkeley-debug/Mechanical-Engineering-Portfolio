CREATE TABLE portfolio_blob_cleanup (
  object_key TEXT PRIMARY KEY,
  delete_after INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX portfolio_blob_cleanup_due ON portfolio_blob_cleanup(delete_after, object_key);
--> statement-breakpoint
-- Record retirement in the same transaction as the revision-checked pointer
-- replacement. Keep old documents readable for at least one full day.
CREATE TRIGGER queue_replaced_portfolio_blob
AFTER UPDATE OF json ON portfolio_data
WHEN json_type(OLD.json, '$.__portfolioBlob') = 'text'
  AND json_extract(OLD.json, '$.__portfolioBlob') IS NOT json_extract(NEW.json, '$.__portfolioBlob')
BEGIN
  INSERT INTO portfolio_blob_cleanup(object_key, delete_after)
  VALUES(json_extract(OLD.json, '$.__portfolioBlob'), unixepoch() + 86400)
  ON CONFLICT(object_key) DO UPDATE SET
    delete_after = MAX(portfolio_blob_cleanup.delete_after, excluded.delete_after);
END;
