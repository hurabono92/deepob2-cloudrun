# deepob2 — Google Cloud Run 배포 가이드

사단법인 깊은순종 홈페이지(deepob2)의 Cloud Run 배포 문서입니다.

- **DB**: [Turso](https://turso.tech) (libSQL, SQLite 스키마 그대로)
- **업로드 파일**: [Cloudflare R2](https://developers.cloudflare.com/r2/) 버킷 `deepob-uploads`
- **컨테이너 실행**: Google Cloud Run

## 현재 배포 좌표

| 항목 | 값 |
|---|---|
| GCP 프로젝트 | `test-eenttn` (프로젝트 번호 `588712501229`) |
| Cloud Run 서비스 | `deepob2` |
| 리전 | `asia-northeast3` |
| URL | https://deepob2-588712501229.asia-northeast3.run.app |
| 이미지 | `asia-northeast3-docker.pkg.dev/test-eenttn/deepob2/app` |
| R2 버킷 | `deepob-uploads` |
| Turso DB | `deepob-db-hurabono92.aws-ap-northeast-1` |

> 프로젝트 이름이 `test`라서 헷갈리지만 이게 운영 프로젝트입니다.
> `gcloud config set project test-eenttn` 으로 맞춰두세요.

> `deepob.or.kr` 도메인은 현재 **Vercel**에 연결되어 있고 Cloud Run에는 매핑되어
> 있지 않습니다. 따라서 아래 재배포 작업은 실서비스 도메인에 영향을 주지 않습니다.

---

## ⚠️ 먼저 읽으세요 — 값이 조용히 깨지는 함정 3가지

PowerShell + gcloud 조합에서 **에러 없이** 값이 오염됩니다. 2026년 8월에 이 셋이
동시에 터져 11일간 사이트 절반이 죽어 있었습니다. 원인을 코드에서 찾다가 시간을
버리지 않도록 반드시 확인하세요.

### 1. `--set-env-vars` 를 공백으로 구분하면 변수가 유실된다

```powershell
# 절대 이렇게 하지 마세요 (공백 구분)
--set-env-vars="A=1 B=2 C=3"
```
→ `A` 의 값이 리터럴 `"1 B=2 C=3"` 이 되고 `B`, `C` 는 **아예 설정되지 않습니다.**
gcloud 는 경고조차 하지 않습니다.

**해결**: 이 저장소의 `deploy-env.yaml` 을 `--env-vars-file` 로 넘기세요.
실수가 구조적으로 불가능해집니다. (`deploy-env.yaml` 은 관리자 해시를 담고 있어
gitignore 되어 있습니다. 없으면 아래 형식으로 새로 만드세요.)

```yaml
R2_ACCOUNT_ID: "..."
R2_BUCKET_NAME: "deepob-uploads"
ADMIN_USERNAME: "..."
ADMIN_PASSWORD_HASH_B64: "..."
```

### 2. `echo "값" | gcloud secrets ... --data-file=-` 는 끝에 CRLF를 붙인다

PowerShell 파이프가 개행을 추가해 시크릿 값이 `값\r\n` 이 됩니다. JWT·URL·API 키에
치명적입니다.

### 3. `>` / `Out-File` 로 만든 파일은 앞에 UTF-8 BOM이 붙는다

BOM(`EF BB BF`)이 R2 서명 키에 붙으면 `AccessDenied` 가 나는데, 원인이 키 자체로
보여서 엉뚱한 곳을 파게 됩니다.

### 시크릿을 깨끗하게 넣는 방법

```powershell
$utf8NoBom = New-Object Text.UTF8Encoding($false)
$tmp = "$env:TEMP\secret.txt"
[IO.File]::WriteAllText($tmp, "여기에-실제-값", $utf8NoBom)   # BOM 없음, 개행 없음
gcloud secrets versions add <시크릿이름> --data-file="$tmp" --project test-eenttn
Remove-Item $tmp -Force
```

### 검증은 눈이 아니라 바이트 수로

BOM/CRLF는 눈에 보이지 않습니다. **기대 길이와 정확히 일치하는지** 확인하세요.

```powershell
$t = "$env:TEMP\check.bin"
gcloud secrets versions access latest --secret=<이름> --project test-eenttn --out-file=$t
([IO.File]::ReadAllBytes($t)).Length    # 기대 길이와 같아야 함
Remove-Item $t -Force
```

기대 길이 참고표:

| 시크릿 | 정상 바이트 수 |
|---|---|
| `deepob2-database-url` | 57 |
| `deepob2-database-auth-token` | 371 (JWT, 발급마다 다름) |
| `deepob2-session-secret` | 44 |
| `deepob2-r2-access-key-id` | 32 |
| `deepob2-r2-secret-access-key` | 64 |

---

## ⚠️ Turso 토큰은 만료 없이 발급하세요

Turso 토큰이 **24시간 만료**로 발급되면 하루 뒤 DB를 쓰는 모든 페이지가 500이
됩니다. 배포는 성공하고 정적 페이지는 정상이라 알아채기 어렵습니다.

**증상**: Cloud Run 로그에
`Error [DriverAdapterError]: SERVER_ERROR: Server returned HTTP status 401`

```bash
turso db tokens create deepob-db --expiration none
```

토큰은 JWT라서 **만료일을 직접 읽어 확인할 수 있습니다**:

```powershell
$payload = $token.Split('.')[1].Replace('-','+').Replace('_','/')
while ($payload.Length % 4) { $payload += '=' }
$claims = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($payload)) | ConvertFrom-Json
[DateTimeOffset]::FromUnixTimeSeconds($claims.exp).UtcDateTime   # 만료 시각
```

`exp - iat == 86400` 이면 24시간 토큰이라는 뜻이니 다시 발급하세요.

---

## 재배포 (평소 작업)

코드를 수정한 뒤 배포하는 절차입니다.

### 1. 이미지 빌드

```powershell
$IMAGE = "asia-northeast3-docker.pkg.dev/test-eenttn/deepob2/app"
gcloud builds submit --config cloudbuild.yaml --substitutions=_IMAGE=$IMAGE --project test-eenttn
```

약 3분 걸립니다. `cloudbuild.yaml` 이 Secret Manager 값을 로그에 노출하지 않고
빌드에 주입합니다.

### 2. Cloud Run 배포

```powershell
$SECRETS = "DATABASE_URL=deepob2-database-url:latest," +
           "DATABASE_AUTH_TOKEN=deepob2-database-auth-token:latest," +
           "SESSION_SECRET=deepob2-session-secret:latest," +
           "R2_ACCESS_KEY_ID=deepob2-r2-access-key-id:latest," +
           "R2_SECRET_ACCESS_KEY=deepob2-r2-secret-access-key:latest"

gcloud run deploy deepob2 `
  --image $IMAGE `
  --region asia-northeast3 `
  --project test-eenttn `
  --allow-unauthenticated `
  --env-vars-file deploy-env.yaml `
  --set-secrets $SECRETS
```

시크릿만 바꿨을 때는 **1단계를 건너뛰고 2단계만** 실행하면 됩니다 (재빌드 불필요).

### 3. 배포 검증

정적 페이지만 보면 안 됩니다. **DB 페이지와 이미지를 따로** 확인하세요.

```powershell
$base = "https://deepob2-588712501229.asia-northeast3.run.app"

# 정적 페이지 (DB 불필요)
foreach ($p in @("/","/admin/login")) {
  try { $r = Invoke-WebRequest "$base$p" -UseBasicParsing; Write-Output "$p -> $($r.StatusCode)" }
  catch { Write-Output "$p -> $($_.Exception.Response.StatusCode.value__)" }
}

# DB 페이지 — 500 이면 Turso 토큰 만료를 의심
foreach ($p in @("/news/album","/news/notice","/about/history")) {
  try { $r = Invoke-WebRequest "$base$p" -UseBasicParsing; Write-Output "$p -> $($r.StatusCode)" }
  catch { Write-Output "$p -> $($_.Exception.Response.StatusCode.value__)" }
}

# R2 이미지 — 없는 키가 404 면 인증 정상, 500 이면 R2 키 문제
try { Invoke-WebRequest "$base/uploads/__nope.jpg" -UseBasicParsing | Out-Null }
catch { Write-Output "없는 키 -> $($_.Exception.Response.StatusCode.value__) (404 기대)" }
```

### 4. 에러 로그 확인

```powershell
$f = 'resource.type="cloud_run_revision" AND resource.labels.service_name="deepob2" AND severity>=ERROR'
gcloud logging read $f --project test-eenttn --limit 20 --format=json --freshness=10m |
  ConvertFrom-Json | ForEach-Object { $_.textPayload }
```

---

## 문제 진단 요약표

| 증상 | 원인 | 조치 |
|---|---|---|
| DB 페이지 500, 로그에 `HTTP status 401` | Turso 토큰 만료 | 만료 없이 재발급 후 시크릿 갱신 + 재배포 |
| 이미지 500, 로그에 `AccessDenied` | R2 키가 틀렸거나 BOM 오염 | 키 확인 후 BOM 없이 시크릿 재등록 |
| 관리자 로그인 실패 | `ADMIN_*` 환경변수 유실 | `--env-vars-file` 로 재배포 |
| 이미지가 next/image 에서 깨짐 | `next.config.ts` 의 `remotePatterns` 에 호스트 누락 | `*.run.app` 항목 확인 |

R2 키가 유효한지 로컬에서 바로 확인하려면:

```powershell
node -e "const {S3Client,ListObjectsV2Command}=require('@aws-sdk/client-s3');(async()=>{const c=new S3Client({region:'auto',endpoint:`https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,credentials:{accessKeyId:process.env.R2_ACCESS_KEY_ID,secretAccessKey:process.env.R2_SECRET_ACCESS_KEY}});try{const r=await c.send(new ListObjectsV2Command({Bucket:process.env.R2_BUCKET_NAME,MaxKeys:3}));console.log('성공, 객체',r.KeyCount)}catch(e){console.log('실패',e.name,e.message)}})()"
```

---

## 최초 구축 (이미 완료된 단계 — 참고용)

새 환경을 처음부터 만들 때만 필요합니다.

### gcloud CLI 설치 및 로그인

```powershell
(New-Object Net.WebClient).DownloadFile("https://dl.google.com/dl/cloudsdk/channels/rapid/GoogleCloudSDKInstaller.exe", "$env:Temp\GoogleCloudSDKInstaller.exe")
& "$env:Temp\GoogleCloudSDKInstaller.exe"
```

```powershell
gcloud auth login
gcloud config set project test-eenttn
gcloud auth application-default login
```

### 필요한 API 활성화

```powershell
gcloud services enable run.googleapis.com cloudbuild.googleapis.com `
  artifactregistry.googleapis.com secretmanager.googleapis.com
```

### Artifact Registry 저장소

```powershell
gcloud artifacts repositories create deepob2 --repository-format=docker --location=asia-northeast3
```

### Turso DB 준비

```bash
curl -sSfL https://get.tur.so/install.sh | bash
turso auth login
turso db create deepob-db --location nrt        # nrt = 도쿄
turso db show deepob-db --url                   # → DATABASE_URL
turso db tokens create deepob-db --expiration none   # → DATABASE_AUTH_TOKEN
```

마이그레이션 적용:

```bash
DATABASE_URL="libsql://..." DATABASE_AUTH_TOKEN="..." npx prisma migrate deploy
```

### 관리자 로그인 값

```bash
# SESSION_SECRET (44자 base64)
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"

# ADMIN_PASSWORD_HASH_B64
node -e "require('bcryptjs').hash('원하는비밀번호',10).then(h=>console.log(Buffer.from(h).toString('base64')))"
```

### Cloudflare R2 버킷

Cloudflare 대시보드 → R2 → 버킷 생성 → API 토큰 발급으로
`R2_ACCOUNT_ID`(32자), `R2_ACCESS_KEY_ID`(32자), `R2_SECRET_ACCESS_KEY`(64자)를 얻습니다.

### Secret Manager 등록

위 "시크릿을 깨끗하게 넣는 방법"을 따라 5개를 등록합니다
(`create` 는 최초 1회, 이후는 `versions add`):

```
deepob2-database-url
deepob2-database-auth-token
deepob2-session-secret
deepob2-r2-access-key-id
deepob2-r2-secret-access-key
```

Cloud Build 와 Cloud Run 이 읽을 수 있도록 권한을 부여합니다:

```powershell
$PN = gcloud projects describe test-eenttn --format="value(projectNumber)"
foreach ($s in "deepob2-database-url","deepob2-database-auth-token","deepob2-session-secret","deepob2-r2-access-key-id","deepob2-r2-secret-access-key") {
  gcloud secrets add-iam-policy-binding $s --member="serviceAccount:$PN@cloudbuild.gserviceaccount.com" --role="roles/secretmanager.secretAccessor" --project test-eenttn
  gcloud secrets add-iam-policy-binding $s --member="serviceAccount:$PN-compute@developer.gserviceaccount.com" --role="roles/secretmanager.secretAccessor" --project test-eenttn
}
```

---

## (선택) 커스텀 도메인 연결

`deepob.or.kr` 을 Vercel에서 Cloud Run으로 옮기려면:

```powershell
gcloud run domain-mappings create --service deepob2 --domain www.deepob.or.kr --region asia-northeast3 --project test-eenttn
```

안내에 따라 DNS 레코드를 추가합니다. **옮기기 전에 위 "배포 검증"을 통과했는지
반드시 확인하세요** — DB 페이지 500 상태로 도메인을 옮기면 실서비스가 깨집니다.
