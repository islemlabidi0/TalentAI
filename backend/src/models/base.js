import { query } from '../db.js';

// Common operations. Only the listed columns can be written or filtered on.
export function model(table, key, columns) {
  const pick = (data) => Object.entries(data).filter(([k, v]) => columns.includes(k) && v !== undefined);
  // JSON columns need a string; pg would send a JS array as a PostgreSQL array
  const value = (v) => (v !== null && typeof v === 'object' && !(v instanceof Date) ? JSON.stringify(v) : v);
  const one = async (sql, params) => (await query(sql, params)).rows[0] ?? null;

  return {
    findById: (id) => one(`SELECT * FROM ${table} WHERE ${key} = $1`, [id]),

    async findAll(where = {}) {
      const fields = pick(where);
      // refuse an unknown filter instead of returning every row
      if (fields.length !== Object.keys(where).length) throw new Error(`Invalid filter on ${table}`);
      const filter = fields.map(([k], i) => `${k} = $${i + 1}`).join(' AND ');
      const sql = `SELECT * FROM ${table} ${filter && `WHERE ${filter}`} ORDER BY ${key}`;
      return (await query(sql, fields.map(([, v]) => v))).rows;
    },

    create(data) {
      const fields = pick(data);
      const names = fields.map(([k]) => k).join(', ');
      const marks = fields.map((_, i) => `$${i + 1}`).join(', ');
      return one(`INSERT INTO ${table} (${names}) VALUES (${marks}) RETURNING *`,
        fields.map(([, v]) => value(v)));
    },

    update(id, data) {
      const fields = pick(data);
      if (!fields.length) return this.findById(id);
      const set = fields.map(([k], i) => `${k} = $${i + 1}`).join(', ');
      return one(`UPDATE ${table} SET ${set} WHERE ${key} = $${fields.length + 1} RETURNING *`,
        [...fields.map(([, v]) => value(v)), id]);
    },

    remove: (id) => one(`DELETE FROM ${table} WHERE ${key} = $1 RETURNING *`, [id]),
  };
}
