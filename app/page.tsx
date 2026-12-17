"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  DOC_LABELS,
  DOC_TYPES,
  EMPTY_PROFILE,
  cleanProfile,
  INPUT_MAX,
  LIMITS,
  TARGETS,
  missingRequired,
  type DocType,
  type Draft,
  type ServiceProfile,
  type Target,
} from "@/lib/salesmate";

const STORAGE_KEY = "salesmate.profile";
const STORAGE_EVENT = "salesmate-profile-saved";
// 접속 비밀번호도 이 브라우저에만 기억해 두고, 글을 만들 때 서버로 함께 보낸다
const PASSCODE_KEY = "salesmate.passcode";

const inputClass =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:focus:border-zinc-100";

// 저장해 둔 서비스 정보 읽기 (이 브라우저의 localStorage에만 저장)
function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(STORAGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(STORAGE_EVENT, onChange);
  };
}

function parseProfile(raw: string | null): ServiceProfile | null {
  if (!raw) return null;
  try {
    // 브라우저에 저장된 값이 이상한 모양이어도 안전한 값으로 바꿔 쓴다
    return cleanProfile(JSON.parse(raw));
  } catch {
    return null;
  }
}

export default function Home() {
  const savedRaw = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(STORAGE_KEY),
    () => null,
  );
  const saved = useMemo(() => parseProfile(savedRaw), [savedRaw]);
  const passcode =
    useSyncExternalStore(subscribe, () => localStorage.getItem(PASSCODE_KEY), () => null) ?? "";

  function updatePasscode(value: string) {
    localStorage.setItem(PASSCODE_KEY, value);
    window.dispatchEvent(new Event(STORAGE_EVENT));
  }
  // 입력 중인 값. 아직 손대지 않았으면 저장된 값을 보여 준다
  const [edits, setEdits] = useState<ServiceProfile | null>(null);
  const profile = edits ?? saved ?? EMPTY_PROFILE;
  const [savedNote, setSavedNote] = useState("");

  const [type, setType] = useState<DocType>("sns");
  const [target, setTarget] = useState<Target | "">("");
  const [situation, setSituation] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  // 해시태그는 띄어쓰기로 나눈 글자 그대로 고칠 수 있게 따로 둔다
  const [hashtagText, setHashtagText] = useState("");
  // 결과 칸의 분량 안내는, 글 종류를 나중에 바꿔도 초안을 만든 종류 기준으로 보여 준다
  const [draftType, setDraftType] = useState<DocType>("sns");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [copied, setCopied] = useState<"" | "ok" | "fail">("");

  const savedTargets = saved?.targets ?? [];
  // 고른 대상이 저장된 대상에 없으면 저장된 첫 번째 대상을 쓴다
  const activeTarget: Target | "" =
    target && savedTargets.includes(target) ? target : (savedTargets[0] ?? "");

  const missingNow = missingRequired(profile);
  // 고친 내용을 아직 저장하지 않았는지 (저장하지 않으면 초안은 예전 정보로 쓰이기 때문)
  const unsaved = edits !== null && JSON.stringify(edits) !== JSON.stringify(saved ?? EMPTY_PROFILE);
  const missingSaved = missingRequired(saved ?? undefined);

  function update<K extends keyof ServiceProfile>(key: K, value: ServiceProfile[K]) {
    setEdits({ ...profile, [key]: value });
    setSavedNote("");
  }

  function toggleTarget(t: Target) {
    const next = profile.targets.includes(t)
      ? profile.targets.filter((x) => x !== t)
      : [...profile.targets, t];
    update("targets", TARGETS.filter((x) => next.includes(x)));
  }

  function saveProfile() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    window.dispatchEvent(new Event(STORAGE_EVENT));
    setEdits(null);
    setSavedNote(
      missingNow.length === 0
        ? "저장했어요."
        : `저장했어요. 다만 ${missingNow.join(", ")} 항목이 비어 있어서 아직 글을 쓸 수 없어요.`,
    );
  }

  async function generate() {
    setError("");
    setDraft(null);
    setWarnings([]);
    setCopied("");

    if (unsaved) {
      setError("서비스 정보를 고친 내용이 아직 저장되지 않았어요. 위의 '저장'을 먼저 눌러 주세요.");
      return;
    }
    // must 1 규칙: 필수 항목이 비어 있으면 글을 쓰지 않고 빠진 항목을 알려 준다
    if (missingSaved.length > 0) {
      setError(`서비스 정보에서 ${missingSaved.join(", ")} 항목을 먼저 채우고 저장해 주세요.`);
      return;
    }
    if (!situation.trim()) {
      setError("상황을 한 줄 적어 주세요.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-app-passcode": passcode },
        body: JSON.stringify({ profile: saved, type, target: activeTarget, situation }),
      });
      // 서버가 정해진 형식(JSON)이 아닌 답을 주면 연결 문제가 아니라 서버 오류로 안내한다
      const data = await res.json().catch(() => null);
      if (!data) {
        setError(`서버에서 예상하지 못한 오류(${res.status})가 났어요. 잠시 뒤 다시 시도해 주세요.`);
      } else if (!res.ok) {
        setError(data.error ?? "글을 만들지 못했어요.");
      } else {
        setDraft(data.draft);
        setHashtagText(data.draft.hashtags.join(" "));
        setDraftType(type);
        setWarnings(data.warnings ?? []);
      }
    } catch {
      setError("서버에 연결하지 못했어요. 개발 서버가 켜져 있는지 확인해 주세요.");
    } finally {
      setLoading(false);
    }
  }

  function draftText(d: Draft): string {
    const parts: string[] = [];
    if (d.subject) parts.push(`제목: ${d.subject}`);
    parts.push(d.body);
    if (d.hashtags.length > 0) parts.push(d.hashtags.join(" "));
    return parts.join("\n\n");
  }

  // 결과 칸에서 고친 내용을 반영한 초안 (복사와 글자 수는 이 값 기준)
  const editedDraft: Draft | null = draft
    ? { ...draft, hashtags: hashtagText.split(/\s+/).filter(Boolean) }
    : null;

  // 결과 칸에서 직접 고치면 바로 반영하고, "복사했어요" 표시는 다시 "복사"로 돌린다
  function editDraft(change: Partial<Draft>) {
    if (!draft) return;
    setDraft({ ...draft, ...change });
    setCopied("");
  }

  async function copyDraft() {
    if (!editedDraft) return;
    // 브라우저가 복사를 막는 경우도 있어서, 실패하면 직접 복사하라고 알려 준다
    try {
      await navigator.clipboard.writeText(draftText(editedDraft));
      setCopied("ok");
    } catch {
      setCopied("fail");
    }
  }

  const limit = LIMITS[type];
  const bodyLength = draft ? [...draft.body].length : 0;
  const draftLimit = LIMITS[draftType];

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10">
      <header className="mb-8">
        <h1 className="text-2xl font-bold">세일즈메이트</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          병원·사무실·학원 정기청소 홍보 글 초안을 만들어 드려요.
        </p>
      </header>

      {/* must 1. 서비스 정보 등록 */}
      <section className="mb-8 rounded-2xl border border-zinc-200 p-5 dark:border-zinc-800">
        <h2 className="text-lg font-semibold">1. 서비스 정보 등록</h2>
        <p className="mt-1 text-xs text-zinc-500">
          처음 한 번만 저장해 두면 돼요. <span className="text-red-600">*</span> 표시는 필수예요.
          이 브라우저에만 저장되니 개인정보는 적지 마세요.
        </p>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="font-medium">청소 주기 <span className="text-red-600">*</span></span>
            <input className={`${inputClass} mt-1`} placeholder="예: 주 2회 / 매일 야간" maxLength={INPUT_MAX.cycle}
              value={profile.cycle} onChange={(e) => update("cycle", e.target.value)} />
          </label>
          <label className="block text-sm">
            <span className="font-medium">가격 <span className="text-red-600">*</span></span>
            <input className={`${inputClass} mt-1`} placeholder="예: 30평 기준 월 45만 원부터" maxLength={INPUT_MAX.price}
              value={profile.price} onChange={(e) => update("price", e.target.value)} />
          </label>
          <label className="block text-sm">
            <span className="font-medium">지역 <span className="text-red-600">*</span></span>
            <input className={`${inputClass} mt-1`} placeholder="예: 서울 강남·서초" maxLength={INPUT_MAX.region}
              value={profile.region} onChange={(e) => update("region", e.target.value)} />
          </label>
          <fieldset className="text-sm">
            <legend className="font-medium">대상 고객 <span className="text-red-600">*</span></legend>
            <div className="mt-2 flex gap-2">
              {TARGETS.map((t) => (
                <button key={t} type="button" onClick={() => toggleTarget(t)}
                  className={`rounded-full border px-4 py-1.5 ${profile.targets.includes(t)
                    ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                    : "border-zinc-300 dark:border-zinc-700"}`}>
                  {t}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="block text-sm sm:col-span-2">
            <span className="font-medium">강점</span>
            <textarea className={`${inputClass} mt-1`} rows={2}
              placeholder="예: 의료기관 청소 경력 직원 배치, 청소 후 점검표 사진 전달" maxLength={INPUT_MAX.strengths}
              value={profile.strengths} onChange={(e) => update("strengths", e.target.value)} />
          </label>
          <label className="block text-sm sm:col-span-2">
            <span className="font-medium">원하는 말투</span>
            <input className={`${inputClass} mt-1`} placeholder="예: 정중하고 신뢰감 있게" maxLength={INPUT_MAX.tone}
              value={profile.tone} onChange={(e) => update("tone", e.target.value)} />
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={saveProfile}
            className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900">
            저장
          </button>
          {savedNote && <span className="text-sm text-zinc-600 dark:text-zinc-400">{savedNote}</span>}
          {unsaved && <span className="text-sm text-amber-700 dark:text-amber-400">고친 내용이 아직 저장되지 않았어요.</span>}
        </div>
      </section>

      {/* must 2. 글 종류별 초안 작성 */}
      <section className="rounded-2xl border border-zinc-200 p-5 dark:border-zinc-800">
        <h2 className="text-lg font-semibold">2. 초안 작성</h2>

        <label className="mt-3 block text-sm">
          <span className="font-medium">접속 비밀번호</span>
          <input type="password" autoComplete="current-password" className={`${inputClass} mt-1 max-w-xs`}
            value={passcode} onChange={(e) => updatePasscode(e.target.value)} />
          <span className="mt-1 block text-xs text-zinc-500">
            배포 주소에서 AI를 쓰려면 필요해요. 이 브라우저에만 기억돼요.
          </span>
        </label>

        {missingSaved.length > 0 && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200">
            저장된 서비스 정보에 {missingSaved.join(", ")} 항목이 없어서 아직 글을 쓸 수 없어요.
          </p>
        )}

        <div className="mt-4 space-y-4">
          <div className="text-sm">
            <span className="font-medium">글 종류</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {DOC_TYPES.map((d) => (
                <button key={d} type="button" onClick={() => setType(d)}
                  className={`rounded-full border px-4 py-1.5 ${type === d
                    ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                    : "border-zinc-300 dark:border-zinc-700"}`}>
                  {DOC_LABELS[d]}
                </button>
              ))}
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              분량: 본문 {limit.body}자 이내
              {type === "sns" && `, 해시태그 ${limit.hashtags}개 이하`}
              {type === "email" && ", 제목 1개"}
            </p>
          </div>

          <div className="text-sm">
            <span className="font-medium">이번 글의 대상</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {savedTargets.length === 0 && <span className="text-zinc-500">먼저 대상 고객을 저장해 주세요.</span>}
              {savedTargets.map((t) => (
                <button key={t} type="button" onClick={() => setTarget(t)}
                  className={`rounded-full border px-4 py-1.5 ${activeTarget === t
                    ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                    : "border-zinc-300 dark:border-zinc-700"}`}>
                  {t}
                </button>
              ))}
            </div>
          </div>

          <label className="block text-sm">
            <span className="font-medium">상황 한 줄</span>
            <input className={`${inputClass} mt-1`} placeholder="예: 개원 준비 중인 치과 대상, 첫 달 무료 점검" maxLength={INPUT_MAX.situation}
              value={situation} onChange={(e) => setSituation(e.target.value)}
              onKeyDown={(e) => {
                // 한글 입력 중(글자 조합 중)의 Enter는 무시해서 AI가 두 번 불리지 않게 한다
                if (e.key === "Enter" && !e.nativeEvent.isComposing && !loading) generate();
              }} />
            <span className="mt-1 block text-xs text-zinc-500">고객 이름이나 연락처는 적지 마세요. 내용이 AI 서비스로 전송돼요.</span>
          </label>

          <button type="button" onClick={generate} disabled={loading}
            className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900">
            {loading ? "작성 중…" : "초안 만들기"}
          </button>
        </div>

        {error && (
          <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-200">{error}</p>
        )}

        {draft && editedDraft && (
          <div className="mt-5 rounded-xl bg-zinc-50 p-4 dark:bg-zinc-900">
            {/* PRD 4번 흐름 "확인 후 필요한 부분만 수정 → 복사": 결과 칸에서 바로 고친 뒤 복사한다 */}
            <p className="mb-3 text-xs text-zinc-500">고칠 부분이 있으면 여기서 바로 고친 뒤 복사하세요.</p>
            {draftType === "email" && (
              <label className="mb-3 block text-sm">
                <span className="font-semibold">제목</span>
                <input className={`${inputClass} mt-1`} value={draft.subject}
                  onChange={(e) => editDraft({ subject: e.target.value })} />
              </label>
            )}
            <label className="block text-sm">
              <span className="font-semibold">본문</span>
              <textarea className={`${inputClass} mt-1 leading-6`}
                rows={Math.max(6, draft.body.split("\n").length + 2)}
                value={draft.body} onChange={(e) => editDraft({ body: e.target.value })} />
            </label>
            {draftType === "sns" && (
              <label className="mt-3 block text-sm">
                <span className="font-semibold">해시태그</span>
                <input className={`${inputClass} mt-1 text-blue-700 dark:text-blue-300`} value={hashtagText}
                  onChange={(e) => { setHashtagText(e.target.value); setCopied(""); }} />
              </label>
            )}
            <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-zinc-500">
              <span className={bodyLength > draftLimit.body ? "font-semibold text-red-600" : ""}>
                본문 {bodyLength}/{draftLimit.body}자
              </span>
              {draftType === "sns" && (
                <span className={editedDraft.hashtags.length > draftLimit.hashtags ? "font-semibold text-red-600" : ""}>
                  해시태그 {editedDraft.hashtags.length}/{draftLimit.hashtags}개
                </span>
              )}
              <button type="button" onClick={copyDraft}
                className="ml-auto rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-900 hover:bg-white dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800">
                {copied === "ok" ? "복사했어요" : copied === "fail" ? "복사가 막혔어요. 글을 직접 선택해 복사해 주세요" : "복사"}
              </button>
            </div>
            {warnings.length > 0 && (
              <ul className="mt-3 list-disc pl-5 text-xs text-amber-700 dark:text-amber-300">
                {warnings.map((w) => <li key={w}>{w} 붙여 넣기 전에 다듬어 주세요.</li>)}
              </ul>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
