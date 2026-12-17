// PRD 5번 규칙을 검사하는 함수의 핵심 동작 테스트 (AI는 부르지 않는다)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EMPTY_PROFILE,
  checkPasscode,
  checkRequest,
  contentProblems,
  createRateLimiter,
  limitProblems,
  missingRequired,
  tooLongInputs,
  type ServiceProfile,
} from "./salesmate.ts";

const fullProfile: ServiceProfile = {
  ...EMPTY_PROFILE,
  cycle: "주 2회",
  price: "30평 기준 월 45만 원부터",
  region: "서울 강남·서초",
  targets: ["병원"],
};

test("must 1: 필수 4항목이 모두 있으면 빠진 항목이 없다", () => {
  assert.deepEqual(missingRequired(fullProfile), []);
});

test("must 1: 비어 있거나 공백뿐인 필수 항목을 모두 찾아낸다", () => {
  assert.deepEqual(missingRequired({ ...fullProfile, price: "   ", targets: [] }), ["가격", "대상 고객"]);
  assert.deepEqual(missingRequired(undefined), ["청소 주기", "가격", "지역", "대상 고객"]);
});

test("must 2: SNS 글은 본문 300자와 해시태그 5개까지 통과한다", () => {
  const draft = { subject: "", body: "가".repeat(300), hashtags: ["#1", "#2", "#3", "#4", "#5"] };
  assert.deepEqual(limitProblems("sns", draft), []);
});

test("must 2: SNS 글이 301자이거나 해시태그가 6개면 문제로 잡는다", () => {
  const draft = { subject: "", body: "가".repeat(301), hashtags: ["#1", "#2", "#3", "#4", "#5", "#6"] };
  assert.equal(limitProblems("sns", draft).length, 2);
});

test("must 2: 제안 메일은 제목이 없거나 본문이 600자를 넘으면 문제로 잡는다", () => {
  assert.deepEqual(limitProblems("email", { subject: "제목", body: "가".repeat(600), hashtags: [] }), []);
  assert.equal(limitProblems("email", { subject: " ", body: "가".repeat(601), hashtags: [] }).length, 2);
});

test("must 2: 소개 문구는 150자를 넘으면 문제로 잡는다 (이모지도 한 글자로 센다)", () => {
  assert.deepEqual(limitProblems("intro", { subject: "", body: "😀".repeat(150), hashtags: [] }), []);
  assert.equal(limitProblems("intro", { subject: "", body: "가".repeat(151), hashtags: [] }).length, 1);
});

test("요금 보호: 상황 200자는 통과, 201자와 긴 강점은 막는다", () => {
  assert.deepEqual(tooLongInputs(fullProfile, "가".repeat(200)), []);
  assert.deepEqual(tooLongInputs({ ...fullProfile, strengths: "나".repeat(301) }, "가".repeat(201)), [
    "강점(300자)",
    "상황(200자)",
  ]);
});

test("요금 보호: 10분에 10번까지만 허용하고, 시간이 지나면 다시 허용한다", () => {
  const allow = createRateLimiter(10, 10 * 60 * 1000);
  for (let i = 0; i < 10; i++) assert.equal(allow("a", 0), true);
  assert.equal(allow("a", 1000), false);
  assert.equal(allow("b", 1000), true);
  assert.equal(allow("a", 10 * 60 * 1000), true);
});
test("내용 규칙: 정보·상황의 숫자와 강조점만 쓰면 통과", () => {
  const d = { subject: "", body: "주 2회, 30평 기준 월 45만 원부터. 첫 달 10% 할인, 위생 관리까지.", hashtags: [] };
  assert.deepEqual(contentProblems(d, fullProfile, "첫 달 10% 할인", "병원"), []);
});

test("내용 규칙: 지어낸 숫자·과장 표현·강조점 빠짐을 모두 잡는다", () => {
  const d = { subject: "", body: "고객 500곳이 선택한 업계 1위 청소", hashtags: [] };
  const problems = contentProblems(d, fullProfile, "개원 준비", "학원");
  assert.equal(problems.length, 3);
  assert.match(problems[0], /500/);
});
test("요청 검사: 등록하지 않은 대상과 빈 상황은 막고, 정상 요청은 통과", () => {
  const base = { profile: fullProfile, type: "sns", target: "병원", situation: "개원 준비" };
  assert.equal(checkRequest(base).ok, true);
  assert.deepEqual(checkRequest({ ...base, target: "학원" }), { ok: false, error: "등록한 대상 고객 중 하나를 골라 주세요." });
  assert.deepEqual(checkRequest({ ...base, situation: "   " }), { ok: false, error: "상황을 한 줄 적어 주세요." });
});

test("요청 검사: 글자가 아닌 값이 와도 서버가 멈추지 않고 빈 항목으로 안내", () => {
  const result = checkRequest({ profile: { cycle: 123, price: null, region: "서울", targets: "병원" }, type: "sns" });
  assert.equal(result.ok, false);
  assert.deepEqual(!result.ok && result.missing, ["청소 주기", "가격", "대상 고객"]);
});

test("해시태그 규칙: 본문에 섞인 해시태그와 #이 빠진 해시태그를 잡는다", () => {
  const problems = limitProblems("sns", { subject: "", body: "깨끗한 병원 #병원청소", hashtags: ["정기청소"] });
  assert.equal(problems.length, 2);
});
test("접속 비밀번호: 배포본은 설정이 없으면 막고, 맞을 때만 통과", () => {
  assert.equal(checkPasscode(undefined, "아무거나", true), "not-configured");
  assert.equal(checkPasscode("", null, false), "ok");
  assert.equal(checkPasscode("clean-2026", "clean-2026", true), "ok");
  assert.equal(checkPasscode("clean-2026", "clean-2025", true), "wrong");
  assert.equal(checkPasscode("clean-2026", null, false), "wrong");
  assert.equal(checkPasscode("clean-2026", "clean-20261", true), "wrong");
});

test("요금 보호: 가짜 주소를 계속 바꿔도 기억하는 사람 수는 상한을 넘지 않는다", () => {
  const allow = createRateLimiter(1, 60_000, 3);
  for (let i = 0; i < 100; i++) assert.equal(allow(`가짜${i}`, 0), true);
  // 상한 3명만 기억하므로, 가장 최근 사람은 여전히 막힌다
  assert.equal(allow("가짜99", 0), false);
});