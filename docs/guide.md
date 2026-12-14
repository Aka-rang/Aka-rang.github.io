# 블로그 관리

저장소 루트에서 작업한다. `docs/`와 `tools/`는 Jekyll 빌드에서 제외된다. 공개 저장소에서는 이 파일들도 열람할 수 있으므로 비밀값, 개인 폴더 경로, 공개 전 자료를 커밋하지 않는다.

## 화면과 데이터

| 위치 | 관리할 내용 |
| --- | --- |
| `_data/navigation.yml`, `_tabs/` | 상단 메뉴와 주요 페이지의 제목, 설명, 공개 경로 |
| `_data/ctf_results.yml` | CTF·워게임 상단의 연간 참가 기록. `events`에 월순으로 `month`, `name`, `result`를 적는다. `detail`은 보충 설명, `group`은 풀이 글의 `ctf_event` 값, `review`는 참가 후기 경로다. `markers`에 등록한 성적은 아이콘으로 표시하고 `label`이 있는 항목은 횟수도 집계한다. |
| `_data/sections.yml`, `_plugins/catalog.rb` | 주분류 이름과 공개 글·프로젝트의 정렬, 활동, 관련 글, 대표 글 선정 |
| `_layouts/`, `_includes/`, `_sass/` | 화면, 공통 요소와 삽화, 반응형·테마 스타일 |
| `assets/js/data/search.json`, `assets/js/catalog.js` | 공개 글 검색과 필터, 대회·분야별 보기 |
| `assets/js/site.js`, `assets/js/reading.js` | 메뉴와 화면 모드, 목차·복사·이미지 확대 |
| `_config.yml`, `_layouts/about.html` | 사이트 정보, 프로필, 연락 경로, 소개와 활동 설명 |

Chirpy의 본문 변환, Rouge 색상, 수식 설정, 피드와 Jekyll SEO·사이트맵·분류 생성을 활용한다. 일반 링크로 문서를 이동하고 각 문서에 필요한 스크립트만 불러온다. 화면은 다크 모드가 기본이며 상단에서 라이트·다크 모드를 선택할 수 있다. 저장된 선택이 있으면 다음 방문에도 유지한다. Live2D는 모든 페이지에서 너비 1280px 이상이고 동작 줄이기가 꺼져 있을 때 표시한다.

## 글 추가

1. [글 양식](templates/post.md)을 `_posts/YYYY-MM-DD-영문-slug.md`로 복사한다. 날짜는 실제 게시 시각과 시간대를 쓴다. 제목, 요약, 주분류, 태그를 채우고 불필요한 주석과 예문을 지운다. 기존 글은 파일명과 permalink를 유지한다.
2. 주분류 `section`은 `research`(보안 연구), `technology`(보안 기술), `ctf`(CTF·워게임), `development`(개발·프로젝트), `activity`(활동·회고) 중 하나다. 미등록 분류도 전체 글에 남는다. `tags`에는 핵심 기술부터 적는다. `categories`는 기존 카테고리 주소를 만드는 별도 값이다.
3. 공부·기수 모음은 `study_collection`과 선택 사항인 `study_category`로 지정한다. 대회는 `ctf_event`에 연도와 대회명을 동일하게 적고 `challenge`, `challenge_category`를 활용한다. 풀이 글은 `section: ctf`로 지정한다. 참가 후기는 `section: activity`와 `ctf_event`를 함께 쓰면 글 탭과 해당 대회 모음에 모두 표시된다. 워게임은 `platform`, `study_problem`, `study_area`, 확인한 경우에만 `study_level`을 쓴다. 일반 활동 필터만 필요하면 `activity`를 쓴다. 원문은 한 파일로 유지한다.
4. 대표 글은 해당 글의 `featured`에 1부터 3까지 순위를 준다. 홈에는 글의 제목, 요약, 주분류와 핵심 태그가 표시된다. 교체할 때는 이전 글의 순위를 지운다. 최근 글에는 같은 `ctf_event`의 편수와 가장 최근 게시일을 표시한다.
5. 이미지와 첨부는 기존 `assets/` 하위 경로를 유지한다. 이미지에는 대체 텍스트를 넣는다. 도식은 `mermaid: true`, 수식은 `math: true`일 때만 외부 렌더러를 불러온다. 목차는 본문의 2·3단계 제목에서 자동으로 만든다. 필요한 경우 `toc: false`로 숨긴다. 내용이 크게 바뀌었을 때만 `last_modified_at`을 직접 기록한다.

예약일 이전의 글, `published: false`인 글과 `_drafts/`는 일반 production 출력에서 제외된다. 공개 전에는 초안·미래 글 표시 옵션 없이 검사한다.

## 프로젝트와 소개

[프로젝트 양식](templates/project.md)을 `_projects/slug.md`로 복사하면 경로는 `/projects/slug/`가 된다. 공개할 항목만 채우고 예문·빈 절을 지운다. 공개 시 `published: false`를 제거한다. `featured: true`인 프로젝트는 `order` 오름차순으로 최대 두 개까지 홈에도 표시된다.

- 프로젝트 사진은 `image`와 `image_alt`로 지정한다. 본문에서 사진을 직접 배치할 때는 `image_in_body: true`로 설정하면 상세 화면에 한 번만 나온다.
- `resources`에 확인한 저장소, 발표, 시연이나 회고의 `label`과 `url`을 적는다. 첫 항목은 요약 카드에서도 연결된다.
- `related_posts`에는 관련 글의 실제 경로를 마지막 슬래시까지 포함해 적는다. 프로젝트와 글 양쪽에서 자동으로 연결된다.
- IDS의 역할과 시연 범위는 2026년 12월 최종 발표자료를, 구현과 두 영상원 시험 수치는 [프로젝트 저장소](https://github.com/Aka-rang/IDS-Factory-Monitor)를 기준으로 정리했다. 팀원은 맡은 일로만 표기한다. HACTOR를 프로젝트로 등록할 때도 기여 범위와 산출물을 먼저 확인한다. 이메일이나 이력서는 공개할 주소를 확인한 경우에만 소개에 추가한다.

## 로컬 미리보기와 검사

CI와 같은 Ruby 3.4, Bundler 환경에서 실행한다. 아래는 PowerShell 기준이다.

```powershell
bundle install
bundle exec jekyll serve --host 127.0.0.1 --port 4000
```

[로컬 홈](http://127.0.0.1:4000/)에서 확인한다. 설정·플러그인 변경 시 서버를 재시작한다. 서버 종료 후 다음 명령으로 배포용 출력을 검사한다.

```powershell
$env:JEKYLL_ENV = 'production'
bundle exec jekyll build -d _site
bundle exec htmlproofer _site --disable-external --ignore-urls '/^http:\/\/127.0.0.1/,/^http:\/\/0.0.0.0/,/^http:\/\/localhost/'
bundle exec ruby tools/check-site.rb _site
```

내부 링크와 앵커, 실제 글 출력과 검색·목록의 누락 및 중복, 피드·사이트맵 형식, 관리 경로 제외를 확인한다. 화면을 바꿨다면 작은 화면에서 메뉴와 목차, 긴 표·코드, 검색 후 초기화와 뒤로 가기도 확인한다. `main` 또는 `master`에 푸시하면 기존 Pages 워크플로가 배포를 시작할 수 있다.

## 기존 링크

- 글은 `/posts/:title/`을 유지한다. `/study/`, `/writeups/`, `/categories/`, `/tags/`, `/archives/` 및 기존 분류별 링크도 유지한다.
- 기존 jekyll-paginate는 루트의 HTML 한 곳에만 적용한다. `/page2/` 이후에는 기존 페이지별 글을 보여준다.
- `/blog/`의 목록과 검색·필터에는 풀이 글을 제외한 일반 글과 참가 후기가 나온다. 상단의 전체 글 검색(`/search/`)은 풀이를 포함한 모든 공개 글을 대상으로 한다. 두 화면 모두 해당 목록에 먼저 검색·필터·정렬을 적용하고 10편씩 보여준다. 본문 인덱스는 검색할 때만 요청하며, 읽지 못하면 목록 정보로 검색한다.
