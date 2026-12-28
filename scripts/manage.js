const fs = require("node:fs");
const path = require("node:path");
const { db, tx, close } = require("../lib/db");
const { bootstrapAdmin, recoverAdmin } = require("../lib/admin-provisioning");
(async () => {
  const action = process.argv[2];
  if (action === "migrate") {
    await db().query(
      fs.readFileSync(path.join(__dirname, "../db/schema.sql"), "utf8"),
    );
    console.log("Schema installed");
  } else if (action === "admin") {
    await tx((c) => bootstrapAdmin(c, process.env));
    console.log(
      "First administrator created; change initial password at first login",
    );
  } else if (action === "recover-admin") {
    await tx((c) => recoverAdmin(c, process.env));
    console.log(
      "Existing administrator password reset; all prior sessions revoked",
    );
  } else throw Error("Use migrate, admin or recover-admin");
})()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => close());
