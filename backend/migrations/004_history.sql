-- El histórico se lee por grupos.
CREATE INDEX ops_group ON ops(user_id, json_extract(body, '$.group'));
