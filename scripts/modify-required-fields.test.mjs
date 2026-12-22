import assert from "node:assert/strict";
import test from "node:test";

import {
  buildModifyRequestParams,
  getHiddenValueParamKeys,
  getHiddenValuePlaceholder,
  getModifyFieldError,
  isEmptyModifyValue,
  MODIFY_HIDDEN_VALUE_HINT,
} from "../app/(dashboard)/instances/modifyRequiredFields.ts";

const param = (overrides = {}) => ({
  key: "dbPassword",
  displayName: "Database password",
  type: "PASSWORD",
  required: true,
  custom: true,
  modifiable: true,
  ...overrides,
});

test("uses the agreed hint copy", () => {
  assert.equal(MODIFY_HIDDEN_VALUE_HINT, "The current value stays the same unless you change it.");
});

test("isEmptyModifyValue treats 0 and false as values", () => {
  assert.equal(isEmptyModifyValue(0), false);
  assert.equal(isEmptyModifyValue(false), false);
  assert.equal(isEmptyModifyValue("x"), false);
  assert.equal(isEmptyModifyValue(["a"]), false);
  assert.equal(isEmptyModifyValue(""), true);
  assert.equal(isEmptyModifyValue(null), true);
  assert.equal(isEmptyModifyValue(undefined), true);
  assert.equal(isEmptyModifyValue([]), true);
});

test("getHiddenValueParamKeys finds required, modifiable, custom keys that DESCRIBE does not export", () => {
  const apis = [
    { verb: "CREATE", outputParameters: [] },
    { verb: "DESCRIBE", outputParameters: [{ key: "clusterName" }] },
  ];
  const modifiable = [
    param(),
    param({ key: "clusterName", type: "STRING" }),
    param({ key: "notes", type: "STRING", required: false }),
    param({ key: "builtIn", custom: false }),
    param({ key: "frozen", modifiable: false }),
  ];
  assert.deepEqual([...getHiddenValueParamKeys(apis, modifiable)], ["dbPassword"]);
});

test("getHiddenValueParamKeys is empty without a DESCRIBE API", () => {
  assert.equal(getHiddenValueParamKeys(undefined, [param()]).size, 0);
  assert.equal(getHiddenValueParamKeys([{ verb: "CREATE", outputParameters: [] }], [param()]).size, 0);
});

test("getHiddenValuePlaceholder uses bullets for secrets and plain copy otherwise", () => {
  assert.equal(getHiddenValuePlaceholder("PASSWORD"), "••••••••");
  assert.equal(getHiddenValuePlaceholder("password"), "••••••••");
  assert.equal(getHiddenValuePlaceholder("SECRET"), "••••••••");
  assert.equal(getHiddenValuePlaceholder("STRING"), "Unchanged");
  assert.equal(getHiddenValuePlaceholder("FLOAT64"), "Unchanged");
  assert.equal(getHiddenValuePlaceholder(undefined), "Unchanged");
});

test("getModifyFieldError blocks clearing a required field that had a value", () => {
  assert.equal(getModifyFieldError(param({ type: "STRING" }), "", "old"), "Database password is required");
  assert.equal(getModifyFieldError(param({ type: "STRING" }), undefined, "old"), "Database password is required");
  assert.equal(getModifyFieldError(param({ type: "STRING" }), [], ["a"]), "Database password is required");
  assert.equal(
    getModifyFieldError(param({ type: "STRING", displayName: undefined }), "", "old"),
    "dbPassword is required"
  );
});

test("getModifyFieldError lets an empty required field stay empty when it never had a value", () => {
  // Decision CP-2: a required field that never showed a value must not block Save.
  assert.equal(getModifyFieldError(param(), "", undefined), undefined);
  assert.equal(getModifyFieldError(param(), undefined, ""), undefined);
});

test("getModifyFieldError ignores optional fields and treats 0 and false as values", () => {
  assert.equal(getModifyFieldError(param({ required: false, type: "STRING" }), "", "old"), undefined);
  assert.equal(getModifyFieldError(param({ type: "NUMBER" }), 0, 5), undefined);
  assert.equal(getModifyFieldError(param({ type: "NUMBER" }), "0", 5), undefined);
  assert.equal(getModifyFieldError(param({ type: "BOOLEAN" }), false, true), undefined);
});

test("getModifyFieldError reports malformed numbers", () => {
  const number = param({ key: "replicas", displayName: "Replicas", type: "NUMBER" });
  const float = param({ key: "cpu", displayName: "CPU", type: "FLOAT64", required: false });
  assert.equal(getModifyFieldError(number, "", undefined, true), "Enter a valid number");
  assert.equal(getModifyFieldError(number, "abc", 1), "Enter a valid number");
  assert.equal(getModifyFieldError(float, "abc", 1), "Enter a valid number");
  assert.equal(getModifyFieldError({ ...float, type: "float64" }, "abc", 1), "Enter a valid number");
  assert.equal(getModifyFieldError(float, "1.5", 1), undefined);
  assert.equal(getModifyFieldError(float, 1.5, 1), undefined);
  assert.equal(getModifyFieldError(param({ type: "STRING" }), "abc", 1), undefined);
});

const schema = [
  { key: "replicas", type: "NUMBER" },
  { key: "cpu", type: "FLOAT64" },
  { key: "backups", type: "BOOLEAN" },
  { key: "config", type: "ANY" },
  { key: "notes", type: "STRING" },
  { key: "adminEmail", type: "STRING" },
  { key: "dbPassword", type: "PASSWORD" },
];

test("buildModifyRequestParams sends only changed keys", () => {
  const result = buildModifyRequestParams(
    { notes: "same", adminEmail: "new@example.com" },
    { notes: "same", adminEmail: "old@example.com" },
    schema
  );
  assert.deepEqual(result, { adminEmail: "new@example.com" });
});

test("buildModifyRequestParams never sends a hidden field that was typed and deleted", () => {
  const result = buildModifyRequestParams(
    { adminEmail: "", dbPassword: "", config: undefined, notes: "x" },
    { notes: "y" },
    schema
  );
  // Decision CP-2: the empty adminEmail and dbPassword must not be sent.
  assert.deepEqual(result, { notes: "x" });
  assert.equal("adminEmail" in result, false);
  assert.equal("dbPassword" in result, false);
});

test("buildModifyRequestParams keeps a cleared field that had a value (the inline rule blocks it first)", () => {
  assert.deepEqual(buildModifyRequestParams({ adminEmail: "" }, { adminEmail: "old@example.com" }, schema), {
    adminEmail: "",
  });
});

test("buildModifyRequestParams converts typed values", () => {
  const result = buildModifyRequestParams(
    { replicas: "3", cpu: "1.5", backups: "true", config: { a: 1 } },
    { replicas: 1, cpu: 1, backups: false, config: "{}" },
    schema
  );
  assert.deepEqual(result, { replicas: 3, cpu: 1.5, backups: true, config: '{"a":1}' });
  assert.deepEqual(buildModifyRequestParams({ backups: "false" }, { backups: true }, schema), { backups: false });
});

test("buildModifyRequestParams sends a changed 0 and does not drop it as empty", () => {
  assert.deepEqual(buildModifyRequestParams({ replicas: "0" }, { replicas: 4 }, schema), { replicas: 0 });
  assert.deepEqual(buildModifyRequestParams({ replicas: "0" }, {}, schema), { replicas: 0 });
});

test("buildModifyRequestParams leaves an unparseable float64 unconverted for the caller to reject", () => {
  assert.deepEqual(buildModifyRequestParams({ cpu: "abc" }, { cpu: 1 }, schema), { cpu: "abc" });
});

test("buildModifyRequestParams passes keys outside the schema through unchanged", () => {
  assert.deepEqual(buildModifyRequestParams({ other: "v" }, {}, schema), { other: "v" });
});
