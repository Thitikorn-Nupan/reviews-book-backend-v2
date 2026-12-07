// Read INSERT data only. Never execute SQL, DDL, USE statements or JavaScript from a dump.
function parseLegacySql(sql) {
  const tables = {};
  const header = /INSERT\s+INTO\s+`?(users|book_types|books|reviews)`?\s*\(([^)]+)\)\s*VALUES\s*/gi;
  let match;
  while ((match = header.exec(sql))) {
    const columns = match[2].split(',').map((column) => column.trim().replace(/`/g, ''));
    const rows = tables[match[1].toLowerCase()] ||= [];
    let i = header.lastIndex;
    const whitespace = () => { while (/\s/.test(sql[i] || '') && i < sql.length) i++; };
    while (i < sql.length) {
      whitespace();
      if (sql[i] === ';') { i++; break; }
      if (sql[i] === ',') { i++; whitespace(); }
      if (sql[i++] !== '(') throw new Error(`Invalid INSERT tuple at offset ${i}`);
      const values = [];
      while (i < sql.length) {
        whitespace();
        if (sql[i] === "'") {
          i++;
          let value = '', closed = false;
          while (i < sql.length) {
            const char = sql[i++];
            if (char === '\\') {
              const escaped = sql[i++];
              value += ({ n: '\n', r: '\r', t: '\t', '0': '\0' })[escaped] ?? escaped;
            } else if (char === "'") {
              if (sql[i] === "'") { value += "'"; i++; }
              else { closed = true; break; }
            } else value += char;
          }
          if (!closed) throw new Error('Unterminated SQL string');
          values.push(value);
        } else {
          const start = i;
          while (i < sql.length && ![',', ')'].includes(sql[i])) i++;
          const literal = sql.slice(start, i).trim();
          if (/^NULL$/i.test(literal)) values.push(null);
          else if (/^-?\d+(\.\d+)?$/.test(literal)) values.push(Number(literal));
          else throw new Error(`Unsupported SQL literal at offset ${start}`);
        }
        whitespace();
        if (sql[i] === ')') { i++; break; }
        if (sql[i++] !== ',') throw new Error(`Invalid value separator at offset ${i}`);
      }
      if (values.length !== columns.length) throw new Error('INSERT column/value mismatch');
      rows.push(Object.fromEntries(columns.map((column, index) => [column, values[index]])));
    }
    header.lastIndex = i;
  }
  for (const table of ['users', 'book_types', 'books', 'reviews']) {
    if (!tables[table]?.length) throw new Error(`Missing INSERT rows for ${table}`);
  }
  return tables;
}
module.exports = { parseLegacySql };
