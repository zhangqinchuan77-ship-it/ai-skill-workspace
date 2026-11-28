import assert from "node:assert/strict";
import test from "node:test";
import { planTurn, detectPythonDeps } from "./generate.js";
import { buildHierarchy, parseHierarchy } from "./hierarchy.js";

const ORDER = "An order service that coordinates payment and shipping.";

test("a coordinator and two jobs become nested skills", () => {
  const tree = parseHierarchy(ORDER);
  assert.equal(tree.slug, "order-service");
  assert.deepEqual(tree.children.map((child) => child.slug), ["payment", "shipping"]);
  const plan = planTurn({
    text: ORDER,
    model: "auto",
    interaction: "agent",
    project: { name: "skill-studio", origin: "starter", files: { "SKILL.md": "# old\n" }, meta: { lang: "en" } },
  });
  assert.match(plan.files["order-service/SKILL.md"], /1\. Call Payment/);
  assert.match(plan.files["order-service/SKILL.md"], /2\. Call Shipping/);
  assert.ok(plan.files["order-service/payment/SKILL.md"]);
  assert.ok(plan.files["order-service/payment/scripts/run_payment.py"]);
  assert.ok(plan.files["order-service/shipping/references/shipping.md"]);
  assert.equal(plan.files["package.json"], undefined);
  assert.equal(plan.preview.charts.data.kind, "bar");
  assert.deepEqual(plan.preview.callOrder, ["1. Payment", "2. Shipping"]);
  assert.deepEqual(plan.preview.charts.flow.edges.map((edge) => edge.label), ["1. Payment", "2. Shipping"]);
  assert.match(plan.preview.expectedSample, /Payment/);
  const follow = planTurn({
    text: "Update the payment skill to print the receipt",
    model: "auto",
    interaction: "agent",
    project: { name: "order-service", origin: "generated", files: plan.files, meta: plan.meta, active: "order-service/payment/SKILL.md" },
  });
  assert.equal(follow.files["order-service/shipping/SKILL.md"], plan.files["order-service/shipping/SKILL.md"]);
  assert.notEqual(follow.files["order-service/payment/SKILL.md"], plan.files["order-service/payment/SKILL.md"]);
});

test("a Chinese coordinator nests payment and shipping", () => {
  for (const sentence of [
    "一个订单服务，协调支付和物流",
    "订单服务调用支付和物流",
    "订单服务负责支付和物流",
    "父技能：订单服务，子技能：支付和物流",
  ]) {
    const tree = parseHierarchy(sentence);
    assert.equal(tree.slug, "order-service", sentence);
    assert.deepEqual(tree.children.map((child) => child.slug), ["payment", "shipping"], sentence);
  }
  const built = buildHierarchy("一个订单服务，协调支付和物流");
  assert.match(built.files["order-service/SKILL.md"], /1\. Call 支付/);
  assert.match(built.files["order-service/SKILL.md"], /2\. Call 物流/);
  assert.ok(built.files["order-service/payment/SKILL.md"]);
  assert.ok(built.files["order-service/shipping/scripts/run_shipping.py"]);
  assert.deepEqual(built.meta.charts.flow.edges.map((edge) => edge.label), ["1. 支付", "2. 物流"]);
  const deeper = buildHierarchy("一个订单服务，协调支付和物流。支付协调授权和扣款。");
  assert.ok(deeper.files["order-service/payment/authorize/SKILL.md"]);
  assert.equal(deeper.files["order-service/shipping/authorize/SKILL.md"], undefined);
});

test("a child that coordinates work adds a third level", () => {
  const built = buildHierarchy("An order service that coordinates payment and shipping. Payment coordinates authorize and capture.");
  assert.ok(built.files["order-service/payment/authorize/SKILL.md"]);
  assert.ok(built.files["order-service/payment/capture/assets/layout.txt"]);
  assert.equal(built.files["order-service/shipping/authorize/SKILL.md"], undefined);
  const node = buildHierarchy("An order service that coordinates payment and shipping. Use npm.");
  assert.match(node.files["order-service/package.json"], /"name": "order-service"/);
  const rich = buildHierarchy("An order service that coordinates payment and shipping. Use requests.");
  const python = detectPythonDeps(rich.files);
  assert.deepEqual(python.packages, ["requests"]);
  assert.match(python.command, /pip install requests/);
});
