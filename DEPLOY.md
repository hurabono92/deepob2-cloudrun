# deepob2 — Google Cloud Run 배포 가이드

이 문서는 deepob2(사단법인 깊은순종 홈페이지)를 Vercel에서 Google Cloud Run으로
옮기기 위한 단계별 가이드입니다. 순서대로 따라 하면 됩니다.

- DB: SQLite 스키마 그대로, 파일 저장소만 [Turso](https://turso.tech)(무료 티어)로 교체
- 업로드 이미지: Google Cloud Storage 버킷(무료 티어 5GB)
- 컨테이너 실행: Google Cloud Run(무료 티어)

월 비용은 방문자가 아주 많아지지 않는 한 **$0**으로 유지됩니다.

---

## 0. 준비물

- Google 계정 (Gmail 등)
- [Google Cloud 콘솔](https://console.cloud.google.com)에서 프로젝트 생성 + 결제 계정 연결
  (무료 티어 한도 내에서는 청구되지 않지만, 카드 등록 자체는 필요합니다)

---

## 1. gcloud CLI 설치 (Windows)

PowerShell에서:

```powershell
# 설치 프로그램 다운로드 후 실행 (안내에 따라 진행)
(New-Object Net.WebClient).DownloadFile("https://dl.google.com/dl/cloudsdk/channels/rapid/GoogleCloudSDKInstaller.exe", "$env:Temp\GoogleCloudSDKInstaller.exe")
& "$env:Temp\GoogleCloudSDKInstaller.exe"
```

설치가 끝나면 새 터미널을 열고 확인합니다.

```powershell
gcloud version
```

## 2. 로그인 및 프로젝트 설정

```powershell
gcloud auth login
gcloud projects create deepob2-site --name "deepob2"
gcloud config set project deepob2-site
gcloud auth application-default login
```

이미 만들어 둔 프로젝트가 있다면 `projects create`는 건너뛰고 `config set project <기존-프로젝트-ID>`만 실행하세요.

## 3. 필요한 API 활성화

```powershell
gcloud services enable `
  run.googleapis.com `
  cloudbuild.googleapis.com `
  artifactregistry.googleapis.com `
  storage.googleapis.com `
  secretmanager.googleapis.com
```

---

## 4. Turso(DB) 준비

Git Bash에서:

```bash
curl -sSfL https://get.tur.so/install.sh | bash
turso auth login
turso db create deepob2 --location nrt   # nrt = 도쿄, 한국에서 가장 가까운 리전
turso db show deepob2 --url              # → DATABASE_URL 값
turso db tokens create deepob2           # → DATABASE_AUTH_TOKEN 값
```

두 값을 잠시 메모해 둡니다 (다음 단계에서 바로 사용).

### 마이그레이션 적용

로컬 `deepob2` 폴더에서:

```bash
DATABASE_URL="libsql://<위에서-받은-url>" \
DATABASE_AUTH_TOKEN="<위에서-받은-token>" \
npx prisma migrate deploy
```

### (선택) 초기 데이터 시드

```bash
DATABASE_URL="libsql://..." DATABASE_AUTH_TOKEN="..." npx tsx prisma/seed.ts
```

> 참고: 시드 스크립트의 앨범 게시판 항목은 예전에 로컬 `public/uploads`에
> 실제로 올라와 있던 파일명(UUID)을 그대로 참조합니다. 새 환경에서는 그
> 파일들이 없으므로 앨범 썸네일은 깨져 보일 수 있습니다 — 필요하면 관리자
> 페이지에서 사진을 다시 올려 교체하면 됩니다.

---

## 5. 관리자 로그인 값 준비

```bash
# 랜덤 시크릿
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
# → SESSION_SECRET 값

# 관리자 비밀번호 해시 (원하는 비밀번호로 교체)
cd deepob2
node -e "require('bcryptjs').hash('원하는비밀번호', 10).then(h => console.log(Buffer.from(h).toString('base64')))"
# → ADMIN_PASSWORD_HASH_B64 값
```

`ADMIN_USERNAME`은 원하는 아이디 문자열을 그대로 사용하면 됩니다.

---

## 6. Google Cloud Storage 버킷 (업로드 이미지)

```powershell
gcloud storage buckets create gs://deepob2-uploads `
  --location=asia-northeast3 `
  --uniform-bucket-level-access

# 버킷을 공개 읽기로 (업로드된 사진을 웹에서 바로 보여주기 위함)
gcloud storage buckets add-iam-policy-binding gs://deepob2-uploads `
  --member=allUsers --role=roles/storage.objectViewer
```

> 조직 정책에 "공개 액세스 방지(Public access prevention)"가 걸려 있으면
> 위 명령이 거부됩니다. 개인 Google 계정으로 만든 프로젝트라면 보통 문제
> 없습니다.

버킷 이름(`deepob2-uploads`)은 전역적으로 고유해야 하므로 이미 사용 중이면
다른 이름으로 바꾸세요.

---

## 7. Secret Manager에 비밀값 등록

```powershell
echo "libsql://<url>" | gcloud secrets create deepob2-database-url --data-file=-
echo "<turso-token>" | gcloud secrets create deepob2-database-auth-token --data-file=-
echo "<session-secret>" | gcloud secrets create deepob2-session-secret --data-file=-
```

Cloud Build와 Cloud Run이 이 시크릿을 읽을 수 있도록 권한을 부여합니다
(`PROJECT_NUMBER`는 `gcloud projects describe deepob2-site --format="value(projectNumber)"`로 확인):

```powershell
$PN = gcloud projects describe deepob2-site --format="value(projectNumber)"

foreach ($secret in "deepob2-database-url","deepob2-database-auth-token","deepob2-session-secret") {
  gcloud secrets add-iam-policy-binding $secret `
    --member="serviceAccount:$PN@cloudbuild.gserviceaccount.com" `
    --role="roles/secretmanager.secretAccessor"
  gcloud secrets add-iam-policy-binding $secret `
    --member="serviceAccount:$PN-compute@developer.gserviceaccount.com" `
    --role="roles/secretmanager.secretAccessor"
}
```

Cloud Run이 버킷에 업로드할 수 있도록 권한도 부여합니다:

```powershell
gcloud storage buckets add-iam-policy-binding gs://deepob2-uploads `
  --member="serviceAccount:$PN-compute@developer.gserviceaccount.com" `
  --role=roles/storage.objectAdmin
```

---

## 8. Artifact Registry 저장소 생성

```powershell
gcloud artifacts repositories create deepob2 `
  --repository-format=docker `
  --location=asia-northeast3
```

---

## 9. 이미지 빌드 (Cloud Build)

`deepob2` 폴더 루트에서:

```powershell
$IMAGE = "asia-northeast3-docker.pkg.dev/deepob2-site/deepob2/app"

gcloud builds submit --config cloudbuild.yaml --substitutions=_IMAGE=$IMAGE
```

이 저장소에는 이미 `cloudbuild.yaml`이 포함되어 있어 Secret Manager의
값을 안전하게 빌드에 주입합니다 (로그에 노출되지 않음).

---

## 10. Cloud Run 배포

```powershell
gcloud run deploy deepob2 `
  --image $IMAGE `
  --region asia-northeast3 `
  --allow-unauthenticated `
  --set-env-vars="GCS_BUCKET_NAME=deepob2-uploads,ADMIN_USERNAME=admin,ADMIN_PASSWORD_HASH_B64=<5단계에서-만든-값>" `
  --set-secrets="DATABASE_URL=deepob2-database-url:latest,DATABASE_AUTH_TOKEN=deepob2-database-auth-token:latest,SESSION_SECRET=deepob2-session-secret:latest"
```

배포가 끝나면 `https://deepob2-xxxxx-an.a.run.app` 형태의 URL이 출력됩니다.
접속해서 확인하세요.

---

## 11. 이후 재배포

코드를 수정한 뒤에는 9번, 10번 명령을 다시 실행하면 됩니다. 정적으로 굳는
페이지(예: `/about/history`)는 이 재배포 시점의 DB 내용을 기준으로
다시 생성됩니다.

---

## 12. (선택) 커스텀 도메인 연결

기존에 쓰던 도메인(예: `www.deepob.or.kr`)을 그대로 쓰려면:

```powershell
gcloud run domain-mappings create --service deepob2 --domain www.deepob.or.kr --region asia-northeast3
```

안내에 따라 DNS에 CNAME/A 레코드를 추가하면 됩니다. 이 단계를 밟기 전까지는
Vercel의 기존 사이트가 도메인을 그대로 서비스하니 안전합니다.
