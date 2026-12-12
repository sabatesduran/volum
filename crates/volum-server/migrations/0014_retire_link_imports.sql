-- Keep the original records (including unattached links) in database backups.
-- The snapshot has no live foreign keys, indexes or sync triggers.
CREATE TABLE archived_project_sources AS SELECT * FROM web_sources;
DROP TABLE web_sources;
DELETE FROM sync_changes WHERE entity_type = 'web-source';
DELETE FROM user_overrides
WHERE entity_type = 'app' AND entity_id = 'global' AND key = 'web_import_folder';

-- A saved weight remains editable even without a provider profile.
UPDATE cost_estimates SET source = 'manual' WHERE source = 'web';

-- Preserve existing smart collections with ordinary tag rules. Only create a
-- tag when a stored filter actually needs one, and never reuse a user's tag.
-- Saved searches have a single tag slot, so materialize the intersection
-- when the search already filters on a tag.
CREATE TEMP TABLE source_filter_tags AS
WITH filters(present, previous_tag) AS (
  SELECT 1, NULL FROM collections AS c, json_each(c.rule_json, '$.rules') AS r
  WHERE json_valid(c.rule_json) AND r.value ->> '$.field' = 'webSource'
  UNION
  SELECT query_json ->> '$.hasWebSource', nullif(query_json ->> '$.tagId', '')
  FROM saved_searches
  WHERE json_valid(query_json) AND json_type(query_json, '$.hasWebSource') IN ('true', 'false')
)
SELECT present, previous_tag, lower(hex(randomblob(16))) AS id,
  CASE WHEN present THEN 'Imported models' ELSE 'Other models' END AS name
FROM filters;

INSERT INTO tags (id, name, created_at, updated_at)
SELECT f.id, CASE WHEN f.previous_tag IS NOT NULL OR EXISTS (SELECT 1 FROM tags WHERE name = f.name)
  THEN f.name || ' (' || substr(f.id, 1, 8) || ')' ELSE f.name END,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM source_filter_tags AS f;

INSERT INTO model_tags (model_id, tag_id, added_at)
SELECT m.id, f.id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM source_filter_tags AS f CROSS JOIN models AS m
WHERE (f.previous_tag IS NULL OR EXISTS (
  SELECT 1 FROM model_tags WHERE model_id = m.id AND tag_id = f.previous_tag
)) AND f.present = (m.id IN (
  SELECT model_id FROM archived_project_sources WHERE model_id IS NOT NULL
));

UPDATE collections SET rule_json = json_set(rule_json, '$.rules', json((
  SELECT json_group_array(json(CASE WHEN r.value ->> '$.field' = 'webSource'
    THEN json_object('field', 'tag', 'value', (SELECT id FROM source_filter_tags WHERE present = 1 AND previous_tag IS NULL),
      'operator', CASE WHEN (r.value ->> '$.operator' = 'is') = (r.value ->> '$.value')
        THEN 'is' ELSE 'isNot' END)
    ELSE r.value END))
  FROM json_each(rule_json, '$.rules') AS r
)))
WHERE json_valid(rule_json) AND EXISTS (
  SELECT 1 FROM json_each(rule_json, '$.rules') AS r WHERE r.value ->> '$.field' = 'webSource'
);

UPDATE saved_searches SET query_json = json_remove(
  CASE WHEN json_type(query_json, '$.hasWebSource') IN ('true', 'false')
    THEN json_set(query_json, '$.tagId', (
      SELECT id FROM source_filter_tags WHERE present = (query_json ->> '$.hasWebSource')
        AND previous_tag IS nullif(query_json ->> '$.tagId', '')
    ))
    ELSE query_json END, '$.hasWebSource'
)
WHERE json_valid(query_json) AND json_type(query_json, '$.hasWebSource') IS NOT NULL;
DROP TABLE source_filter_tags;
