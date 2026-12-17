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

// 요금 보호: 정해진 시간 안에 같은 사람(key)이 부를 수 있는 횟수를 센다
export function createRateLimiter(limit: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return function allow(key: string, now: number = Date.now()): boolean {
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
  if (type === "email" && !d.subject.trim()) problems.push("메일 제목이 비어 있어요.");
  return problems;
}
