const test = require("node:test");
const assert = require("node:assert/strict");
const { readRuntime } = require("../config/runtime");

test("production rejects missing or weak secrets and missing MongoDB URI", () => {
  const NODE_ENV = "production";
  assert.throws(() => readRuntime({ NODE_ENV }), /JWT_SECRET/);
  assert.throws(() => readRuntime({ NODE_ENV, JWT_SECRET: "x".repeat(32) }), /MONGO_URI/);
  assert.throws(() => readRuntime({ NODE_ENV, JWT_SECRET: "campuscore_secret_key_2026" }), /JWT_SECRET/);
});

test("production only permits its explicitly configured HTTPS origins", () => {
  const env = {NODE_ENV:"production", MONGO_URI:"mongodb://127.0.0.1/test", JWT_SECRET:"x".repeat(32)};
  assert.deepEqual([...readRuntime(env).allowedOrigins], []);
  assert.deepEqual([...readRuntime({...env,CORS_ALLOWED_ORIGINS:"https://campus.example"}).allowedOrigins], ["https://campus.example"]);
  assert.throws(() => readRuntime({...env,CORS_ALLOWED_ORIGINS:"https://campus.example/path"}), /exact HTTP origins/);
  assert.throws(() => readRuntime({...env,CORS_ALLOWED_ORIGINS:"http://campus.example"}), /HTTPS/);
});

test("development shares one generated secret within the process and validates its port", () => {
  assert.equal(readRuntime({}).jwtSecret,readRuntime({}).jwtSecret);
  assert.throws(() => readRuntime({PORT:"-1"}), /PORT/);
});
