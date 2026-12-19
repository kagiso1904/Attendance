const test = require("node:test"),
  assert = require("node:assert/strict");
const { campusContracts, mapCampus } = require("../public/extensions");
test("campus previews exclude extra fields and reject incomplete records", () => {
  for (const [name, , , row] of campusContracts) {
    const sample = mapCampus(name, row);
    assert.deepEqual(mapCampus(name, { ...row, secret: "ignored" }), sample);
    assert.throws(() => mapCampus(name, {}));
  }
  assert.deepEqual(mapCampus("Moodle", { idnumber: " A ", course: "BIO" }), {
    studentRef: "A",
    moduleRef: "BIO",
  });
  assert.throws(() => mapCampus("other", {}));
});
