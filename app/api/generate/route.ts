import Anthropic from "@anthropic-ai/sdk";
import {
  DOC_LABELS,
  DOC_TYPES,
  LIMITS,
  TARGET_FOCUS,
  TARGETS,
  limitProblems,
  missingRequired,
  type DocType,
  type Draft,
  type ServiceProfile,
  type Target,
} from "@/lib/salesmate";

// API 키는 서버에서만 읽는다 (.env의 ANTHROPIC_API_KEY, NEXT_PUBLIC_ 없이)
const client = new Anthropic();

const DRAFT_SCHEMA = {
  type: "object",
  properties: {
    subject: { type: "string", description: "제안 메일의 제목. 다른 글 종류는 빈 문자열" },
    body: { type: "string", description: "본문. 해시태그는 넣지 않는다" },
    hashtags: {
      type: "array",
      items: { type: "string" },
      description: "SNS 글의 해시태그(# 포함). 다른 글 종류는 빈 배열",
    },
  },
  required: ["subject", "body", "hashtags"],
  additionalProperties: false,
} as const;

function systemPrompt(profile: ServiceProfile, type: DocType, target: Target): string {
  const limit = LIMITS[type];
  const lengthRule =
    type === "email"
      ? `제목 1개와 본문 ${limit.body}자 이내(공백 포함)`
      : type === "sns"
        ? `본문 ${limit.body}자 이내(공백 포함), 해시태그는 hashtags에 ${limit.hashtags}개 이하`
        : `본문 ${limit.body}자 이내(공백 포함)`;

  return `당신은 병원·사무실·학원 정기청소 전문 업체의 영업·마케팅 글을 쓰는 작가입니다.
사장님이 그대로 복사해서 쓸 수 있는 한국어 "${DOC_LABELS[type]}" 초안을 하나 씁니다.

[서비스 정보 - 이 안의 사실만 사용]
- 청소 주기: ${profile.cycle}
- 가격: ${profile.price}
- 지역: ${profile.region}
- 강점: ${profile.strengths || "(없음)"}
- 원하는 말투: ${profile.tone || "정중하고 신뢰감 있게"}

[이번 글의 대상 고객]
${target}

[반드시 지킬 규칙]
1. 가격, 할인, 주기 같은 숫자는 위 서비스 정보나 사용자가 적은 상황에 있는 숫자만 쓴다. 없는 숫자, 기간, 실적, 고객 수는 지어내지 않는다.
2. 분량: ${lengthRule}.
3. ${target} 고객에게 맞는 강조점 "${TARGET_FOCUS[target]}"을 본문에 1번 이상 분명히 넣는다.
4. "국내 최고", "100% 완벽", "업계 1위"처럼 확인할 수 없는 과장 표현은 쓰지 않는다.
5. 고객 이름, 연락처 같은 개인정보 자리는 만들지 않는다. 연락 방법이 필요하면 "문의 주세요" 정도로만 쓴다.`;
}

async function writeDraft(
  profile: ServiceProfile,
  type: DocType,
  target: Target,
  situation: string,
  feedback?: string,
): Promise<{ draft: Draft } | { refusal: true }> {
  const content = feedback
    ? `상황: ${situation}\n\n직전 초안에 문제가 있었어요: ${feedback} 규칙에 맞게 다시 써 주세요.`
    : `상황: ${situation}`;

  const response = await client.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: {
      effort: "medium",
      format: { type: "json_schema", schema: DRAFT_SCHEMA },
    },
    system: systemPrompt(profile, type, target),
    messages: [{ role: "user", content }],
  });

  if (response.stop_reason === "refusal") return { refusal: true };

  const text = response.content
    .map((block) => (block.type === "text" ? block.text : ""))
    .join("");
  const parsed = JSON.parse(text) as Draft;
  return {
    draft: {
      subject: type === "email" ? parsed.subject : "",
      body: parsed.body,
      hashtags: type === "sns" ? parsed.hashtags : [],
    },
  };
}

export async function POST(request: Request) {
  let input: { profile?: ServiceProfile; type?: DocType; target?: Target; situation?: string };
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "요청 형식이 올바르지 않아요." }, { status: 400 });
  }

  // must 1 규칙: 필수 4항목 중 하나라도 비면 글을 쓰지 않고 빠진 항목을 알려 준다
  const missing = missingRequired(input.profile);
  if (missing.length > 0) {
    return Response.json(
      { error: `서비스 정보에서 ${missing.join(", ")} 항목이 비어 있어 글을 쓰지 않았어요.`, missing },
      { status: 400 },
    );
  }
  const profile = input.profile as ServiceProfile;

  const type = input.type;
  if (!type || !DOC_TYPES.includes(type)) {
    return Response.json({ error: "글 종류를 골라 주세요." }, { status: 400 });
  }
  const target = input.target;
  if (!target || !TARGETS.includes(target) || !profile.targets.includes(target)) {
    return Response.json({ error: "등록한 대상 고객 중 하나를 골라 주세요." }, { status: 400 });
  }
  const situation = input.situation?.trim() ?? "";
  if (!situation) {
    return Response.json({ error: "상황을 한 줄 적어 주세요." }, { status: 400 });
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return Response.json(
      { error: "서버에 API 키가 없어요. .env 파일에 ANTHROPIC_API_KEY를 넣고 서버를 다시 켜 주세요." },
      { status: 500 },
    );
  }

  try {
    let result = await writeDraft(profile, type, target, situation);
    if ("refusal" in result) {
      return Response.json({ error: "AI가 이 요청에는 글을 쓰지 않았어요. 상황 문장을 바꿔 다시 시도해 주세요." }, { status: 422 });
    }

    // 분량 규칙을 넘으면 한 번만 다시 쓰게 한다
    let problems = limitProblems(type, result.draft);
    if (problems.length > 0) {
      const retry = await writeDraft(profile, type, target, situation, problems.join(" "));
      if (!("refusal" in retry)) {
        result = retry;
        problems = limitProblems(type, retry.draft);
      }
    }

    return Response.json({ draft: result.draft, warnings: problems });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      return Response.json({ error: "API 키가 올바르지 않아요. .env의 ANTHROPIC_API_KEY를 확인해 주세요." }, { status: 500 });
    }
    if (error instanceof Anthropic.RateLimitError) {
      return Response.json({ error: "요청이 많아 잠시 막혔어요. 조금 뒤에 다시 시도해 주세요." }, { status: 429 });
    }
    if (error instanceof Anthropic.APIError) {
      // 원인을 찾을 수 있게 서버 기록에만 남긴다 (화면에는 짧은 안내만 보여 준다)
      console.error("AI 서비스 오류:", error.status, error.message);
      // 크레딧 부족은 다시 시도해도 안 되므로 해야 할 일을 바로 알려 준다
      if (error.message.includes("credit balance")) {
        return Response.json(
          { error: "AI 사용 크레딧이 부족해요. Claude Console(platform.claude.com)의 Billing에서 크레딧을 충전한 뒤 다시 시도해 주세요." },
          { status: 402 },
        );
      }
      return Response.json({ error: `AI 서비스 오류(${error.status})가 났어요. 잠시 뒤 다시 시도해 주세요.` }, { status: 502 });
    }
    if (error instanceof SyntaxError) {
      return Response.json({ error: "AI 답변을 읽지 못했어요. 다시 시도해 주세요." }, { status: 502 });
    }
    throw error;
  }
}
