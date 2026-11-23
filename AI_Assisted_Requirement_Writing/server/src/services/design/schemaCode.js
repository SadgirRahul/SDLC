/*
 * Data model JSON → database schema code, generated deterministically.
 *   SQL engines  → CREATE TABLE statements (PostgreSQL or MySQL dialect)
 *   MongoDB etc. → Mongoose schema definitions
 */

const snake = (s = "") =>
  String(s)
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .toLowerCase() || "item";

const pascal = (s = "") =>
  String(s)
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join("") || "Item";

const camel = (s = "") => {
  const p = pascal(s);
  return p.charAt(0).toLowerCase() + p.slice(1);
};

const isMySql = (engine = "") => /mysql|maria/i.test(engine);

const sqlType = (type, mysql) =>
  ({
    string: "VARCHAR(255)",
    text: "TEXT",
    int: "INTEGER",
    decimal: "DECIMAL(10,2)",
    boolean: "BOOLEAN",
    date: "DATE",
    datetime: mysql ? "DATETIME" : "TIMESTAMP",
    uuid: mysql ? "CHAR(36)" : "UUID",
    json: mysql ? "JSON" : "JSONB",
    enum: "VARCHAR(50)",
    objectid: "VARCHAR(24)",
  })[type] || "VARCHAR(255)";

/** Order tables so referenced tables are created first (cycles fall back to input order). */
const orderByDependencies = (entities) => {
  const byName = new Map(entities.map((e) => [e.name.toLowerCase(), e]));
  const done = new Set();
  const out = [];
  const visit = (e, stack = new Set()) => {
    const key = e.name.toLowerCase();
    if (done.has(key) || stack.has(key)) return;
    stack.add(key);
    e.fields.forEach((f) => {
      const target = f.fk && byName.get(String(f.fk).split(".")[0].toLowerCase());
      if (target && target !== e) visit(target, stack);
    });
    done.add(key);
    out.push(e);
  };
  entities.forEach((e) => visit(e));
  return out;
};

const toSql = (dataModel, engine) => {
  const mysql = isMySql(engine);
  const quote = (id) => (mysql ? `\`${id}\`` : `"${id}"`);
  const known = new Set(dataModel.entities.map((e) => e.name.toLowerCase()));
  const header = `-- ${engine || "SQL"} schema generated from the approved design\n`;

  const tables = orderByDependencies(dataModel.entities).map((e) => {
    const cols = [];
    const constraints = [];
    const pks = e.fields.filter((f) => f.pk).map((f) => quote(snake(f.name)));

    e.fields.forEach((f) => {
      const parts = [quote(snake(f.name)), sqlType(f.type, mysql)];
      if (f.required || f.pk) parts.push("NOT NULL");
      if (f.unique && !f.pk) parts.push("UNIQUE");
      cols.push(`  ${parts.join(" ")}`);
      if (f.fk) {
        const [table, column = "id"] = String(f.fk).split(".");
        if (known.has(table.toLowerCase())) {
          constraints.push(`  FOREIGN KEY (${quote(snake(f.name))}) REFERENCES ${quote(snake(table))}(${quote(snake(column))})`);
        }
      }
    });
    if (pks.length) constraints.unshift(`  PRIMARY KEY (${pks.join(", ")})`);
    const comment = e.description ? `-- ${e.description.replace(/\n/g, " ")}\n` : "";
    return `${comment}CREATE TABLE ${quote(snake(e.name))} (\n${[...cols, ...constraints].join(",\n")}\n);`;
  });

  return header + "\n" + tables.join("\n\n") + "\n";
};

const mongooseType = (type) =>
  ({
    string: "String",
    text: "String",
    enum: "String",
    uuid: "String",
    int: "Number",
    decimal: "Number",
    boolean: "Boolean",
    date: "Date",
    datetime: "Date",
    json: "Schema.Types.Mixed",
    objectid: "Schema.Types.ObjectId",
  })[type] || "String";

const toMongoose = (dataModel, engine) => {
  const blocks = dataModel.entities.map((e) => {
    const hasTimestamps = e.fields.some((f) => /^(createdAt|updatedAt)$/i.test(f.name));
    const lines = e.fields
      .filter((f) => !(f.pk && /^_?id$/i.test(f.name))) // MongoDB provides _id
      .filter((f) => !(hasTimestamps && /^(createdAt|updatedAt)$/i.test(f.name)))
      .map((f) => {
        const opts = [];
        if (f.fk) {
          opts.push("type: Schema.Types.ObjectId", `ref: "${pascal(String(f.fk).split(".")[0])}"`);
        } else {
          opts.push(`type: ${mongooseType(f.type)}`);
        }
        if (f.required) opts.push("required: true");
        if (f.unique) opts.push("unique: true");
        return `  ${camel(f.name)}: { ${opts.join(", ")} },`;
      });
    const name = pascal(e.name);
    const comment = e.description ? `// ${e.description.replace(/\n/g, " ")}\n` : "";
    return `${comment}const ${name}Schema = new Schema(\n  {\n${lines.map((l) => `  ${l}`).join("\n")}\n  },\n  { timestamps: ${hasTimestamps} }\n);\nconst ${name} = mongoose.model("${name}", ${name}Schema);`;
  });
  return `// ${engine || "MongoDB"} schema (Mongoose) generated from the approved design\nconst mongoose = require("mongoose");\nconst { Schema } = mongoose;\n\n${blocks.join("\n\n")}\n`;
};

/** @returns {{ language: "sql" | "javascript", code: string }} */
const schemaCode = (dataModel, database = {}) =>
  database.type === "nosql"
    ? { language: "javascript", code: toMongoose(dataModel, database.engine) }
    : { language: "sql", code: toSql(dataModel, database.engine) };

module.exports = { schemaCode, snake };
