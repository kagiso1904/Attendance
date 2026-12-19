const fs = require("node:fs");
const path = require("node:path");
const { db, tx } = require("../lib/db");
const { hashPassword } = require("../lib/security");
(async () => {
  const action = process.argv[2];
  if (action === "migrate") {
    await db().query(
      fs.readFileSync(path.join(__dirname, "../db/schema.sql"), "utf8"),
    );
    console.log("Schema installed");
  } else if (action === "admin") {
    const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME, INSTITUTION_NAME } =
      process.env;
    if (!ADMIN_EMAIL || !ADMIN_PASSWORD || !ADMIN_NAME || !INSTITUTION_NAME)
      throw Error("Set all four bootstrap environment variables");
    const hash = await hashPassword(ADMIN_PASSWORD);
    await tx(async (c) => {
      const i = (
        await c.query(
          "INSERT INTO institutions(name) VALUES($1) RETURNING id",
          [INSTITUTION_NAME],
        )
      ).rows[0];
      await c.query(
        "INSERT INTO users(institution_id,email,name,role,password_hash) VALUES($1,$2,$3,'admin',$4)",
        [i.id, ADMIN_EMAIL.trim().toLowerCase(), ADMIN_NAME, hash],
      );
    });
    console.log(
      "Administrator created; change initial password at first login",
    );
  } else throw Error("Use migrate or admin");
})()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => {
    if (process.env.EDUTEND_DATABASE_URL || process.env.DATABASE_URL)
      return db().end();
  });
