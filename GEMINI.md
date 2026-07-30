# deepob2 — 사단법인 깊은순종 홈페이지 (Cloud Run 배포판 = 실제 운영 사이트)

이 문서는 클로드 코드로 진행하던 작업을 제미나이 CLI로 이어받을 수 있도록 정리한 인수인계 문서입니다. 2026-07-30 기준.

## 큰 그림

- **이 저장소가 실제 운영 도메인(`https://deepob.or.kr`, `https://www.deepob.or.kr`)에 연결된 진짜 운영 서비스입니다.**
- 같은 앱이 Vercel(`deepob.vercel.app`)에도 배포되어 있음 — 로컬 경로 `D:\Users\큰은혜\Desktop\사단법인 깊은순종 홈피`, GitHub `deepob2-vercel`. **두 배포가 같은 Turso DB, 같은 Cloudflare R2 버킷을 공유**하므로 어느 쪽 관리자 페이지에서 글/사진을 수정해도 양쪽에 다 반영됩니다 (홈페이지는 60초 캐시라 반영까지 최대 1분 정도 걸릴 수 있음).
- 배포는 GitHub push와 무관하게 수동입니다 — `git push` 후 반드시 아래 빌드+배포 명령을 따로 실행해야 실제 사이트에 반영됩니다.

## 배포 명령 (Windows Git Bash 기준)

```
export CLOUDSDK_PYTHON="/c/gcloud/google-cloud-sdk/platform/bundledpython/python.exe"

gcloud builds submit --config cloudbuild.yaml \
  --substitutions=_IMAGE=asia-northeast3-docker.pkg.dev/test-eenttn/deepob2/app \
  --project test-eenttn

gcloud run deploy deepob2 \
  --image asia-northeast3-docker.pkg.dev/test-eenttn/deepob2/app \
  --region asia-northeast1 --project test-eenttn
```

**주의: Cloud Run 서비스 리전은 `asia-northeast1`(도쿄)입니다, `asia-northeast3`(서울)이 아닙니다.** 커스텀 도메인 매핑(`domain-mappings`) 기능이 서울 리전에서는 지원 안 돼서 도쿄로 재배포했던 이력이 있습니다. Artifact Registry 이미지 저장 경로만 서울(`asia-northeast3-docker.pkg.dev`)을 그대로 씁니다 — 혼동 주의.

`CLOUDSDK_PYTHON` 환경변수 없이 `gcloud` 실행하면 "Python was not found" 에러가 남 (Windows/Git Bash 환경 이슈, 매번 새 터미널에서 다시 export 필요).

## GCP 리소스

- 프로젝트: `test-eenttn`
- Cloud Run 서비스: `deepob2` (리전 `asia-northeast1`)
- Artifact Registry: `asia-northeast3-docker.pkg.dev/test-eenttn/deepob2/app`
- Secret Manager: `deepob2-database-url`, `deepob2-database-auth-token`, `deepob2-session-secret`, `deepob2-r2-access-key-id`, `deepob2-r2-secret-access-key`
- 예산 알림 월 ₩5,000 기준, Cloud Run 최대 인스턴스 3개 제한 (비영리단체라 비용 민감 — 유료 상향 제안 전 항상 무료 티어 대안부터 검토할 것)

## 도메인 / DNS

- 도메인 `deepob.or.kr`은 **후이즈(whois.co.kr)에 등록**되어 있고(연 27,500원), 네임서버만 Cloudflare로 옮김(`daniella.ns.cloudflare.com`, `santino.ns.cloudflare.com`) — DNS 관리는 무료.
- Cloudflare Zone도 R2와 같은 **gmail 계정**(`hurabono92@gmail.com`) 소속.
- DNS 레코드: 루트 도메인은 Google 고정 anycast IP로 A/AAAA 레코드 4개씩, `www`는 CNAME `ghs.googlehosted.com` 하나. **전부 프록시 끔(DNS 전용)** 상태여야 함 — Cloudflare 프록시를 켜면 Google 인증서 발급이 깨짐.
- 인증서 상태 확인: `gcloud beta run domain-mappings describe --domain deepob.or.kr --region asia-northeast1 --project test-eenttn --format="yaml(status.conditions)"`

### PC에서 예전 사이트가 보일 때 (자주 발생)
통신사 DNS 캐시가 예전 IP(`211.169.73.104`, 애니라인 호스팅)를 물고 있어서 생기는 문제입니다. PC 재부팅으로는 안 고쳐지고, 아래 중 하나로 해결:
- 공유기(ipTIME 등) 관리자 페이지 → 고급설정 → 네트워크 관리 → 내부 네트워크 설정 → "내부 DNS 주소"를 `8.8.8.8` / `1.1.1.1`로 수동 지정 (공유기 하나로 연결된 모든 기기에 한번에 적용됨, 추천)
- 또는 각 PC에서 관리자 권한 PowerShell로: `Set-DnsClientServerAddress -InterfaceIndex <이더넷 인덱스> -ServerAddresses ("8.8.8.8","1.1.1.1"); Clear-DnsClientCache`

## R2 (사진 저장소) — 계정 헷갈리지 말 것

Cloudflare 계정이 **두 개** 있습니다:
- `hurabono92@gmail.com` (Account ID `76e79667f8078a80559c86a949193757`) — **실제 운영 데이터가 여기 있음.** 버킷: `deepob-uploads`.
- `hurabono92@naver.com` (Account ID `1f1ea47f2beaf6c0634ba58b3ea8d795`) — 같은 이름의 빈 버킷이 있어서 헷갈리기 쉬움. `wrangler` CLI가 이 계정으로 로그인되어 있으니 `wrangler r2 bucket list` 결과를 믿지 말 것.

`.dockerignore`에 `public/uploads/*` + `!public/uploads/seed-*.jpg` 예외가 있음 — seed 이미지가 안 보이면 여기부터 확인.

## DB (Turso)

- "딥옵-DB"를 Vercel과 Cloud Run이 공유. **`prisma/seed.ts`는 절대 실행 금지** (전체 삭제 후 재생성 스크립트).
- Windows용 Turso 공식 CLI 없음 → `app.turso.tech` 웹 대시보드로 관리, 또는 `@libsql/client`로 직접 스크립트 작성해서 조회/수정 가능 (이 저장소의 `node_modules`에 이미 설치되어 있음).

## 관리자 로그인

아이디: `deepob`. 비밀번호는 bcrypt 해시라 복구 불가 — 잊어버리면 DB의 `AdminAccount` 테이블(id=1)에 새 해시를 직접 써서 재설정(되찾기가 아니라 바꾸기). 예시 스크립트:
```js
const bcrypt = require("bcryptjs");
const { createClient } = require("@libsql/client");
const client = createClient({ url: TURSO_DATABASE_URL, authToken: TURSO_AUTH_TOKEN });
const hash = await bcrypt.hash("새비밀번호", 10);
await client.execute({
  sql: 'INSERT INTO AdminAccount (id, username, passwordHash, updatedAt) VALUES (1, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET username=excluded.username, passwordHash=excluded.passwordHash, updatedAt=excluded.updatedAt',
  args: ["deepob", hash, new Date().toISOString()],
});
```

## 남은 할 일 (급하지 않음)

- DNS 편집용 Cloudflare API 토큰(`cfut_...`)은 도메인 작업 다 끝났으니 폐기 권장 — 아직 안 했으면 지울 것.
- 예전 GCS 버킷(`deepob2-uploads`), 예전 테스트 Turso DB(`deepob2-cloudrun`), 예전 서울 리전 Cloud Run 서비스는 정리 안 됨 (비용 미미, 급하지 않음).
- Vercel 배포를 계속 유지할지는 사용자가 나중에 결정 예정 (DB/R2가 독립 서비스라 Vercel을 내려도 데이터엔 영향 없음).
