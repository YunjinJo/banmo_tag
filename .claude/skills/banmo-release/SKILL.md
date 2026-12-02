---
name: banmo-release
description: banmo_tag 새 버전 릴리스 — 버전 올리기 PR, 검사·CI 확인 후 merge, 배포 zip 빌드(크롬·파이어폭스), GitHub Release 게시까지 한 번에 진행합니다. 사용자가 "릴리스 해줘", "버전 X.Y.Z 로 올려줘", "배포하자"라고 할 때만 사용합니다. Chrome 웹 스토어·Mozilla AMO 업로드는 사용자가 직접 합니다.
disable-model-invocation: true
---

# banmo_tag 릴리스

사용자가 릴리스를 요청하면 **PR → merge → GitHub Release 게시**까지 중간에 묻지 않고 진행합니다 (사용자가 정한 규칙).
아래 "멈추는 경우"에 해당할 때만 멈추고 알립니다. 사용자가 요청하지 않았는데 릴리스를 시작하지 않습니다.
Chrome 웹 스토어·Mozilla AMO 업로드는 하지 않습니다 (사용자가 직접).

## 멈추는 경우 (merge·게시하지 않고 보고)

- `docs/CHANGELOG.md` 의 `[Unreleased]` 가 비어 있음
- 로컬 검사(`npm run check`, `scripts\build.ps1`, `npm run test:firefox`)나 PR 의 CI 가 하나라도 실패 (고칠 수 있으면 고친 뒤 처음부터 다시 확인)
- PR 을 깨끗하게 merge 할 수 없음 (충돌 등)
- 태그 `vX.Y.Z` 나 같은 버전의 Release 가 이미 있음, 또는 새 버전이 지금 버전보다 크지 않음

## 1. 버전 정하기

- 사용자가 말한 버전을 씁니다. 말하지 않았으면 `[Unreleased]` 내용으로 정하고, 정한 버전과 이유를 한 줄로 알린 뒤 진행합니다.
  - 새 기능(Added) 있음 → 부 버전 (1.6.0 → 1.7.0), 버그 수정·변경만 → 수정 버전 (1.6.0 → 1.6.1)
  - 주 버전(1.x → 2.0.0)은 사용자가 말할 때만 올립니다.
- 이미 있는지 확인: `git ls-remote --tags origin vX.Y.Z`, `gh release view vX.Y.Z` (없어야 함)

## 2. 버전 올리기 PR (/banmo-pr 절차)

```powershell
git checkout main; git pull -q origin main; git checkout -b release/vX.Y.Z
npm run bump -- X.Y.Z
```

- `[Unreleased]` 내용이 `## [vX.Y.Z] - 날짜` 로 옮겨졌는지 확인하고 문장을 다듬습니다.
- `npm run check`, `scripts\build.ps1`, `npm run test:firefox` 모두 통과 확인.
- 테스트 결과 기록: `npm run test:report -- --firefox --write` → `docs/TEST_RESULTS.md` 맨 위에 `## [vX.Y.Z]` 결과가 들어갑니다. 수동 확인 표(M-xx)는 비워 두고 보고할 때 사용자에게 채워 달라고 안내합니다 (직접 확인하지 않은 결과를 채우지 않음).
- 커밋·push → PR ("vX.Y.Z 릴리스 준비") → `gh pr checks <번호> --watch` 로 CI 확인.

## 3. merge

- 조건: 로컬 검사와 CI 가 모두 통과, `gh pr view <번호> --json mergeable` 이 `MERGEABLE`.
- main 이 그 사이 바뀌었는지는 **merge 바로 앞에서 main 을 다시 받아** 확인합니다(`origin/main` 은 받아 오기 전까지 바뀌지 않음). 바뀌었으면 release 브랜치에 main 을 합쳐 push 하고, 로컬 검사·CI 를 다시 확인한 뒤 이 단계를 처음부터 합니다.
- 이 릴리스 PR 만 merge 합니다. 열려 있는 다른 PR 은 건드리지 않습니다 (사용자가 merge).

```powershell
git fetch -q origin main
$checkedMain = git rev-parse origin/main
git merge-base --is-ancestor $checkedMain HEAD; if (-not $?) { "main 이 바뀜 → main 합치고 다시 확인" }
gh pr merge <번호> --repo YunjinJo/banmo_tag --merge
gh pr view <번호> --repo YunjinJo/banmo_tag --json mergeCommit --jq .mergeCommit.oid
git fetch -q origin main; git rev-parse "<merge SHA>^1"   # $checkedMain 과 같아야 함
```

- merge 방식은 지금까지와 같은 merge commit 입니다. 브랜치는 지우지 않습니다.
- 위에서 얻은 merge 커밋 SHA 를 이후 단계에서 씁니다.
- merge 커밋의 첫 부모가 `$checkedMain` 과 다르면(확인과 merge 사이에 다른 PR 이 들어옴), merge 커밋에는 release 브랜치에서 검사하지 않은 변경이 섞여 있습니다. 이때는 main 에서 그 merge 커밋으로 도는 CI(`gh run list --repo YunjinJo/banmo_tag --branch main --commit <merge SHA>`)가 통과한 뒤에 게시합니다. 실패하면 게시하지 않고 알립니다.

## 4. 배포 zip 과 릴리스 본문

```powershell
git checkout main; git pull -q origin main
git rev-parse HEAD   # merge SHA 와 같은지 확인 (다르면 git checkout <merge SHA> 에서 빌드)
powershell -ExecutionPolicy Bypass -File scripts\build.ps1
```

- 결과: `dist\banmo_tag-vX.Y.Z-chrome.zip`, `dist\banmo_tag-vX.Y.Z-firefox.zip`
- zip 확인: 경로가 모두 `/`, 두 zip 의 `manifest.json` 버전이 X.Y.Z, 크롬은 `background.service_worker`, 파이어폭스는 `background.scripts`.
- 릴리스 본문을 `dist\banmo_tag-vX.Y.Z-release-notes.md` 에 씁니다 (`dist/` 는 git 에서 제외됨). 형식은 v1.8.0 부터 같은 세 부분:
  1. `## 이번 버전의 주요 내용` — 사용자 관점 요약 3~5줄
  2. `## 설치 파일` — 표: `-chrome.zip` = 크롬, 엣지, 웨일 등 크롬 계열 / `-firefox.zip` = 파이어폭스 140 이상. 아래에 "두 파일은 `manifest.json` 만 다르고 기능은 같습니다."
  3. `## 전체 변경 내역` — CHANGELOG 의 vX.Y.Z 항목 내용

## 5. GitHub Release 게시

```powershell
gh release create vX.Y.Z --repo YunjinJo/banmo_tag --target <merge SHA> --title "banmo_tag vX.Y.Z" --notes-file dist\banmo_tag-vX.Y.Z-release-notes.md dist\banmo_tag-vX.Y.Z-chrome.zip dist\banmo_tag-vX.Y.Z-firefox.zip
```

- `--target` 은 `main` 이 아니라 merge SHA 로 고정합니다 (그 사이 main 에 들어온 다른 변경이 섞이지 않게).
- 게시 후 확인: `gh release view vX.Y.Z --json isDraft,isPrerelease,assets` (draft·prerelease 아님, zip 두 개 `uploaded`), `git fetch --tags; git rev-list -n 1 vX.Y.Z` 가 merge SHA.

## 6. 보고

- PR 링크와 CI 결과, merge SHA, Release 링크, 첨부 파일.
- 사용자에게 남은 일:
  - [ ] `docs/TEST_RESULTS.md` 의 vX.Y.Z 수동 확인 표(M-xx) 채우기
  - [ ] **Chrome 웹 스토어** (쓰는 경우): 개발자 대시보드에서 `-chrome.zip` 업로드, 변경 사항 입력. 권한(storage, scripting, x.com 접근) 사용 이유가 그대로인지, 개인정보 항목이 `docs/PRIVACY.md` 와 맞는지
  - [ ] **Mozilla AMO** (쓰는 경우): addons.mozilla.org 개발자 허브에서 `-firefox.zip` 업로드 (목록 비공개 "unlisted" 가능). `web-ext lint` 0건(`npm run lint:firefox`), 데이터 수집 신고(`data_collection_permissions: none`) 유지
  - [ ] 크롬 `chrome://extensions` 새로고침 / 파이어폭스에서 새 버전 동작 확인
