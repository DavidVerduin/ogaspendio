-- La categoría de cada movimiento pasa a ser una lista de tags, también en el histórico. Las funciones están en db.js.
UPDATE ops SET conflicts = CASE WHEN conflicts IS NULL THEN NULL ELSE subir_choques(body, conflicts) END, body = subir_op(body);
UPDATE records SET body = subir_registro(body), entity = CASE entity WHEN 'category' THEN 'tag' ELSE entity END;
