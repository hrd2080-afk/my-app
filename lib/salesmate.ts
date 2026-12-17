// 화면(브라우저)과 서버 API가 함께 쓰는 정의와 규칙

export const TARGETS = ["병원", "사무실", "학원"] as const;
export type Target = (typeof TARGETS)[number];

export const DOC_TYPES = ["email", "sns", "intro"] as const;
export type DocType = (typeof DOC_TYPES)[number];

export const DOC_LABELS: Record<DocType, string> = {
  email: "제안 메일",
  sns: "SNS 홍보 글",
  intro: "서비스 소개 문구",
};

// PRD 5번 must 2의 분량 규칙
export const LIMITS: Record<DocType, { body: number; hashtags: number }> = {
  email: { body: 600, hashtags: 0 },
  sns: { body: 300, hashtags: 5 },
  intro: { body: 150, hashtags: 0 },
};

// PRD 5번 must 2의 대상별 강조점
export const TARGET_FOCUS: Record<Target, string> = {
  병원: "위생·감염 관리",
  사무실: "업무 시간 외 청소",
  학원: "수업 일정에 맞춘 시간",
};

// 강조점이 글에 들어갔는지 확인할 때 찾는 낱말 (하나라도 있으면 들어간 것으로 본다)
export const FOCUS_KEYWORDS: Record<Target, string[]> = {
  병원: ["위생", "감염"],
  사무실: ["업무 시간 외", "업무시간 외", "퇴근 후", "업무 전", "출근 전"],
  학원: ["수업 일정", "수업 시간", "수업에"],
};

// PRD 5번 must 2: 확인할 수 없는 과장 표현
export const HYPE_WORDS = ["최고", "최초", "1위", "100%", "완벽", "무조건", "보장"];

export type ServiceProfile = {
  cycle: string; // 청소 주기 (필수)
  price: string; // 가격 (필수)
  region: string; // 지역 (필수)
  targets: Target[]; // 대상 고객 (필수)
  strengths: string; // 강점 (선택)
  tone: string; // 원하는 말투 (선택)
};

export const EMPTY_PROFILE: ServiceProfile = {
  cycle: "",
  price: "",
  region: "",
  targets: [],
  strengths: "",
  tone: "",
};

export type Draft = {
  subject: string;
  body: string;
  hashtags: string[];
};

// 어떤 모양의 값이 들어와도 안전한 서비스 정보로 바꾼다
// (글자가 아닌 값은 빈칸으로, 대상 고객은 병원·사무실·학원만 남긴다)
export function cleanProfile(raw: unknown): ServiceProfile {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  const targets = Array.isArray(r.targets) ? r.targets : [];
  return {
    cycle: text(r.cycle),
    price: text(r.price),
    region: text(r.region),
    targets: TARGETS.filter((t) => targets.includes(t)),
    strengths: text(r.strengths),
    tone: text(r.tone),
  };
}

export type DraftRequest = { profile: ServiceProfile; type: DocType; target: Target; situation: string };
export type RequestCheck =
  | { ok: true; value: DraftRequest }
  | { ok: false; error: string; missing?: string[] };

// 서버가 받은 요청을 검사한다. 통과하면 정리된 값을, 아니면 사람이 읽을 안내 문장을 돌려준다
export function checkRequest(input: unknown): RequestCheck {
  const r = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const profile = cleanProfile(r.profile);

  // must 1 규칙: 필수 4항목 중 하나라도 비면 글을 쓰지 않고 빠진 항목을 알려 준다
  const missing = missingRequired(profile);
  if (missing.length > 0) {
    return { ok: false, error: `서비스 정보에서 ${missing.join(", ")} 항목이 비어 있어 글을 쓰지 않았어요.`, missing };
  }
  const type = r.type as DocType;
  if (!DOC_TYPES.includes(type)) return { ok: false, error: "글 종류를 골라 주세요." };
  const target = r.target as Target;
  if (!profile.targets.includes(target)) return { ok: false, error: "등록한 대상 고객 중 하나를 골라 주세요." };
  const situation = typeof r.situation === "string" ? r.situation.trim() : "";
  if (!situation) return { ok: false, error: "상황을 한 줄 적어 주세요." };
  const tooLong = tooLongInputs(profile, situation);
  if (tooLong.length > 0) {
    return { ok: false, error: `${tooLong.join(", ")} 글자 수 제한을 넘었어요. 줄여서 다시 시도해 주세요.` };
  }
  return { ok: true, value: { profile, type, target, situation } };
}

// PRD 5번 must 1의 규칙: 필수 4항목 중 빠진 항목의 이름을 돌려준다
export function missingRequired(p: Partial<ServiceProfile> | undefined): string[] {
  const missing: string[] = [];
  if (!p?.cycle?.trim()) missing.push("청소 주기");
  if (!p?.price?.trim()) missing.push("가격");
  if (!p?.region?.trim()) missing.push("지역");
  if (!Array.isArray(p?.targets) || p.targets.length === 0) missing.push("대상 고객");
  return missing;
}

// 요금 보호: 입력 칸마다 받을 수 있는 최대 글자 수 (아주 긴 글을 AI로 보내지 못하게 막는다)
export const INPUT_MAX = {
  cycle: 100,
  price: 100,
  region: 100,
  strengths: 300,
  tone: 100,
  situation: 200,
} as const;

const INPUT_LABELS: Record<keyof typeof INPUT_MAX, string> = {
  cycle: "청소 주기",
  price: "가격",
  region: "지역",
  strengths: "강점",
  tone: "원하는 말투",
  situation: "상황",
};

// 글자 수 제한을 넘은 입력 칸 이름을 돌려준다
export function tooLongInputs(p: Partial<ServiceProfile>, situation: string): string[] {
  const values: Record<keyof typeof INPUT_MAX, unknown> = { ...p, situation } as never;
  return (Object.keys(INPUT_MAX) as (keyof typeof INPUT_MAX)[])
    .filter((key) => typeof values[key] === "string" && [...(values[key] as string)].length > INPUT_MAX[key])
    .map((key) => `${INPUT_LABELS[key]}(${INPUT_MAX[key]}자)`);
}

// 요금 보호: 접속 비밀번호 확인 결과
// - 배포본(required=true)은 비밀번호가 설정돼 있지 않으면 아예 막는다 (설정을 잊어도 열리지 않게)
// - 내 컴퓨터 개발 서버는 .env에 APP_PASSCODE를 넣었을 때만 확인한다
export type PasscodeResult = "ok" | "not-configured" | "wrong";
export function checkPasscode(expected: string | undefined, given: string | null, required: boolean): PasscodeResult {
  const secret = expected?.trim() ?? "";
  if (!secret) return required ? "not-configured" : "ok";
  const input = given?.trim() ?? "";
  // 글자를 하나씩 끝까지 비교해, 응답 시간으로 비밀번호를 짐작하지 못하게 한다
  let diff = secret.length ^ input.length;
  for (let i = 0; i < secret.length; i++) {
    diff |= secret.charCodeAt(i) ^ (input.charCodeAt(i) || 0);
  }
  return diff === 0 ? "ok" : "wrong";
}

// 요금 보호: 정해진 시간 안에 같은 사람(key)이 부를 수 있는 횟수를 센다
// maxKeys: 기억하는 사람 수의 상한 (가짜 주소를 계속 바꿔 보내 메모리가 끝없이 늘지 않게)
export function createRateLimiter(limit: number, windowMs: number, maxKeys = 5000) {
  const hits = new Map<string, number[]>();
  return function allow(key: string, now: number = Date.now()): boolean {
    if (!hits.has(key) && hits.size >= maxKeys) {
      // 시간이 지난 기록부터 지우고, 그래도 가득 차 있으면 가장 오래된 사람부터 지운다
      for (const [k, times] of hits) {
        if (times.every((t) => now - t >= windowMs)) hits.delete(k);
      }
      while (hits.size >= maxKeys) hits.delete(hits.keys().next().value as string);
    }
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= limit) {
      hits.set(key, recent);
      return false;
    }
    recent.push(now);
    hits.set(key, recent);
    return true;
  };
}

// 분량 규칙을 넘은 부분을 사람이 읽을 문장으로 돌려준다
export function limitProblems(type: DocType, d: Draft): string[] {
  const limit = LIMITS[type];
  const problems: string[] = [];
  const length = [...d.body].length;
  if (length > limit.body) problems.push(`본문이 ${length}자로, ${limit.body}자 제한을 넘었어요.`);
  if (d.hashtags.length > limit.hashtags) {
    problems.push(`해시태그가 ${d.hashtags.length}개로, ${limit.hashtags}개 제한을 넘었어요.`);
  }
  // 해시태그는 hashtags 칸에만, 모두 #으로 시작해야 개수를 정확히 셀 수 있다
  if (/#[^\s#]+/.test(d.body)) problems.push("본문에 해시태그가 섞여 있어요. 해시태그는 본문과 따로 적어야 해요.");
  if (d.hashtags.some((h) => !h.trim().startsWith("#"))) problems.push("#이 빠진 해시태그가 있어요.");
  if (type === "email" && !d.subject.trim()) problems.push("메일 제목이 비어 있어요.");
  return problems;
}

// PRD 5번 must 2의 내용 규칙: 지어낸 숫자, 과장 표현, 대상별 강조점 빠짐을 찾아 문장으로 돌려준다
// 숫자는 서비스 정보나 사용자가 적은 상황에 있는 것만 허용한다
export function contentProblems(
  d: Draft,
  profile: ServiceProfile,
  situation: string,
  target: Target,
): string[] {
  const problems: string[] = [];
  const text = [d.subject, d.body, ...d.hashtags].join("\n");

  const given = [profile.cycle, profile.price, profile.region, profile.strengths, profile.tone, situation].join("\n");
  const allowed = new Set(given.match(/\d+/g) ?? []);
  const invented = [...new Set(text.match(/\d+/g) ?? [])].filter((n) => !allowed.has(n));
  if (invented.length > 0) {
    problems.push(`서비스 정보나 상황에 없는 숫자(${invented.join(", ")})가 들어 있어요.`);
  }

  const hype = HYPE_WORDS.filter((w) => text.includes(w));
  if (hype.length > 0) problems.push(`과장 표현(${hype.join(", ")})이 들어 있어요.`);

  if (!FOCUS_KEYWORDS[target].some((k) => text.includes(k))) {
    problems.push(`${target} 고객에게 맞는 강조점("${TARGET_FOCUS[target]}")이 빠졌어요.`);
  }
  return problems;
}
